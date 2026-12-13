import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = "unit-cron-secret";

const state = {
  linkFindMany: vi.fn(async (..._args: unknown[]): Promise<unknown[]> => []),
  notificationCreate: vi.fn(async (..._args: unknown[]) => ({})),
  userFindUnique: vi.fn(async (..._args: unknown[]) => ({ email: "owner@linkscope.test" })),
  enrichLink: vi.fn(async (..._args: unknown[]) => null as unknown),
  sendMail: vi.fn(async (..._args: unknown[]) => undefined),
  sessionDeleteMany: vi.fn(async (..._args: unknown[]) => ({ count: 2 })),
  tokenDeleteMany: vi.fn(async (..._args: unknown[]) => ({ count: 1 })),
  rateLimitDeleteMany: vi.fn(async (..._args: unknown[]) => ({ count: 4 })),
  statCount: vi.fn(async (..._args: unknown[]) => 9),
};

vi.mock("@/lib/env", () => ({ env: { CRON_SECRET: SECRET }, blockedHosts: [] }));

vi.mock("@/lib/db", () => ({
  db: {
    link: { findMany: (...args: unknown[]) => state.linkFindMany(...args) },
    notification: { create: (...args: unknown[]) => state.notificationCreate(...args) },
    user: { findUnique: (...args: unknown[]) => state.userFindUnique(...args) },
    session: { deleteMany: (...args: unknown[]) => state.sessionDeleteMany(...args) },
    token: { deleteMany: (...args: unknown[]) => state.tokenDeleteMany(...args) },
    rateLimit: { deleteMany: (...args: unknown[]) => state.rateLimitDeleteMany(...args) },
    linkDailyStat: { count: (...args: unknown[]) => state.statCount(...args) },
  },
}));

vi.mock("@/lib/links", () => ({ enrichLink: (...args: unknown[]) => state.enrichLink(...args) }));

vi.mock("@/lib/mail", () => ({
  sendMail: (...args: unknown[]) => state.sendMail(...args),
  brokenLinkEmail: () => ({ subject: "Broken", text: "It is broken." }),
}));

type Handler = (request: Request) => Promise<Response>;

let healthGet: Handler;
let healthPost: Handler;
let rollupGet: Handler;
let rollupPost: Handler;

beforeAll(async () => {
  const health = await import("@/app/api/cron/health/route");
  const rollup = await import("@/app/api/cron/rollup/route");
  healthGet = health.GET as Handler;
  healthPost = health.POST as Handler;
  rollupGet = rollup.GET as Handler;
  rollupPost = rollup.POST as Handler;
});

beforeEach(() => {
  vi.clearAllMocks();
  state.linkFindMany.mockResolvedValue([]);
  state.enrichLink.mockResolvedValue(null);
});

function cronRequest(method: string, authorization?: string): Request {
  return new Request("http://localhost/api/cron/health", {
    method,
    headers: authorization ? { authorization } : {},
  });
}

describe("cron authorization", () => {
  it("refuses a GET with no Authorization header", async () => {
    const response = await healthGet(cronRequest("GET"));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthorized" });
  });

  it("refuses a wrong secret without touching the database", async () => {
    const response = await healthGet(cronRequest("GET", "Bearer nope"));
    expect(response.status).toBe(401);
    expect(state.linkFindMany).not.toHaveBeenCalled();
  });

  it("refuses a correct secret with the wrong scheme", async () => {
    const response = await healthGet(cronRequest("GET", `Basic ${SECRET}`));
    expect(response.status).toBe(401);
  });

  it("refuses rollup without the secret", async () => {
    const response = await rollupGet(cronRequest("GET"));
    expect(response.status).toBe(401);
    expect(state.sessionDeleteMany).not.toHaveBeenCalled();
  });
});

describe("cron sweep", () => {
  it("answers the GET request Vercel's scheduler sends", async () => {
    const response = await healthGet(cronRequest("GET", `Bearer ${SECRET}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ checked: 0, broken: 0 });
  });

  it("still answers a manual POST run", async () => {
    const response = await healthPost(cronRequest("POST", `Bearer ${SECRET}`));
    expect(response.status).toBe(200);
  });

  it("reports the health it measured and alerts on a link that just broke", async () => {
    state.linkFindMany.mockResolvedValue([
      {
        id: "link_1",
        title: "Docs",
        destination: "https://example.com/docs",
        health: "HEALTHY",
        userId: "user_1",
      },
    ]);
    state.enrichLink.mockResolvedValue({
      id: "link_1",
      health: "BROKEN",
      healthReason: "The page no longer exists.",
      title: "Docs",
      destination: "https://example.com/docs",
      lastStatusCode: 404,
    });

    const response = await healthGet(cronRequest("GET", `Bearer ${SECRET}`));
    const body = (await response.json()) as { checked: number; broken: number; results: unknown[] };

    expect(body.checked).toBe(1);
    expect(body.broken).toBe(1);
    expect(body.results).toEqual([{ id: "link_1", health: "BROKEN" }]);
    expect(state.notificationCreate).toHaveBeenCalledTimes(1);
    expect(state.sendMail).toHaveBeenCalledTimes(1);
  });

  it("does not alert twice for a link that was already broken", async () => {
    state.linkFindMany.mockResolvedValue([
      {
        id: "link_2",
        title: "Old",
        destination: "https://example.com/old",
        health: "BROKEN",
        userId: "user_1",
      },
    ]);
    state.enrichLink.mockResolvedValue({
      id: "link_2",
      health: "BROKEN",
      healthReason: null,
      title: "Old",
      destination: "https://example.com/old",
      lastStatusCode: 404,
    });

    const body = (await (await healthGet(cronRequest("GET", `Bearer ${SECRET}`))).json()) as {
      broken: number;
    };

    expect(body.broken).toBe(0);
    expect(state.notificationCreate).not.toHaveBeenCalled();
  });

  it("keeps going when one link cannot be checked", async () => {
    state.linkFindMany.mockResolvedValue([
      { id: "a", title: null, destination: "https://a.example", health: "UNKNOWN", userId: "u" },
      { id: "b", title: null, destination: "https://b.example", health: "UNKNOWN", userId: "u" },
    ]);
    state.enrichLink
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce({ id: "b", health: "HEALTHY" });

    const body = (await (await healthGet(cronRequest("GET", `Bearer ${SECRET}`))).json()) as {
      checked: number;
      results: unknown[];
    };

    expect(body.checked).toBe(1);
    expect(body.results).toEqual([{ id: "b", health: "HEALTHY" }]);
  });
});

describe("cron rollup", () => {
  it("prunes expired rows and reports what it removed", async () => {
    const response = await rollupGet(cronRequest("GET", `Bearer ${SECRET}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      prunedSessions: 2,
      prunedTokens: 1,
      prunedRateLimits: 4,
      statRows: 9,
    });
  });

  it("accepts a manual POST too", async () => {
    const response = await rollupPost(cronRequest("POST", `Bearer ${SECRET}`));
    expect(response.status).toBe(200);
  });
});
