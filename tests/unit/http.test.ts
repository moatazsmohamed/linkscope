import { describe, expect, it, vi } from "vitest";
import { ZodError, z } from "zod";
import { ApiError, created, fail, list, noContent, ok, pagination } from "@/lib/http";

describe("success envelope", () => {
  it("wraps data with a request id", async () => {
    const response = ok({ hello: "world" });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: unknown; meta: { requestId: string } };
    expect(body.data).toEqual({ hello: "world" });
    expect(body.meta.requestId).toMatch(/^req_[a-z0-9]+$/);
  });

  it("uses 201 for a created resource", async () => {
    const response = created({ id: "link_1" });
    expect(response.status).toBe(201);
    expect(((await response.json()) as { data: unknown }).data).toEqual({ id: "link_1" });
  });

  it("sends no body with 204", async () => {
    const response = noContent();
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
  });

  it("adds pagination to a list", async () => {
    const response = list([{ id: "a" }], { page: 2, perPage: 20, total: 41, hasMore: true });
    const body = (await response.json()) as {
      data: unknown[];
      meta: { page: number; perPage: number; total: number; hasMore: boolean; requestId: string };
    };
    expect(body.data).toHaveLength(1);
    expect(body.meta).toMatchObject({ page: 2, perPage: 20, total: 41, hasMore: true });
    expect(body.meta.requestId).toBeTruthy();
  });
});

describe("error envelope", () => {
  it("keeps the status and code of a thrown ApiError", async () => {
    const response = fail(ApiError.forbidden("Admins only."));
    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("FORBIDDEN");
    expect(body.error.message).toBe("Admins only.");
  });

  it("names the reason a URL was refused", async () => {
    const response = fail(
      new ApiError(422, "URL_NOT_ALLOWED", "That address is inside a private network.", [
        { path: "url", reason: "private_address" },
      ]),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { details: Array<{ reason: string }> } };
    expect(body.error.details[0]?.reason).toBe("private_address");
  });

  it("turns a Zod failure into 422 with the field paths", async () => {
    const schema = z.object({ email: z.string().email() });
    const parsed = schema.safeParse({ email: "nope" });
    const response = fail(parsed.success ? new Error("should not parse") : parsed.error);
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { code: string; details: Array<{ path: string }> } };
    expect(body.error.code).toBe("VALIDATION_FAILED");
    expect(body.error.details[0]?.path).toBe("email");
  });

  it("turns a ZodError instance into 422 as well", async () => {
    const error = new ZodError([{ code: "custom", path: ["password"], message: "Too short." }]);
    const response = fail(error);
    expect(response.status).toBe(422);
  });

  it("hides an unexpected failure behind 500 without leaking the message", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = fail(new Error("connect ECONNREFUSED 10.0.0.5:5432"));
    expect(response.status).toBe(500);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("INTERNAL");
    expect(body.error.message).not.toContain("10.0.0.5");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("pagination", () => {
  it("defaults to page 1 and the page size the endpoint asked for", () => {
    expect(pagination(new URL("http://localhost/links"))).toEqual({
      page: 1,
      perPage: 20,
      skip: 0,
      take: 20,
    });
  });

  it("clamps a page below 1 and a page size above the cap", () => {
    expect(pagination(new URL("http://localhost/links?page=-3&perPage=5000")).page).toBe(1);
    expect(pagination(new URL("http://localhost/links?perPage=5000")).perPage).toBe(100);
  });

  it("ignores a page size that is not a number", () => {
    expect(pagination(new URL("http://localhost/links?perPage=abc&page=3"))).toMatchObject({
      page: 3,
      perPage: 20,
      skip: 40,
    });
  });
});
