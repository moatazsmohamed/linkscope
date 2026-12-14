import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createLink, updateLink } from "@/lib/links";
import { hashPassword } from "@/lib/auth/password";

/**
 * Cross-tenant rules for collections, against the real Postgres the CI
 * container provides. The route handlers read the session through
 * `requireUser`, so the mock below hands them whichever user the test is
 * acting as, and the rules themselves run unchanged.
 */
const session = vi.hoisted(() => ({ userId: "" }));

vi.mock("@/lib/auth/guards", () => ({
  requireUser: async () => ({
    user: {
      id: session.userId,
      email: "collections-it@linkscope.test",
      name: "Collections IT",
      avatarUrl: null,
      role: "USER" as const,
      timezone: "UTC",
    },
    sessionId: "collections-it-session",
  }),
  requireAdmin: async () => {
    throw new Error("requireAdmin is not used in this suite");
  },
}));

const { DELETE } = await import("@/app/api/v1/collections/[id]/route");
const { GET } = await import("@/app/api/v1/collections/route");

const db = new PrismaClient();
const stamp = Date.now();
let ownerId = "";
let strangerId = "";

async function makeUser(label: string): Promise<string> {
  const user = await db.user.create({
    data: {
      email: `${label}-${stamp}@linkscope.test`,
      name: `${label} user`,
      passwordHash: await hashPassword("IntegrationTest1!"),
    },
  });
  return user.id;
}

async function makeCollection(userId: string, name: string): Promise<string> {
  const collection = await db.collection.create({ data: { userId, name } });
  return collection.id;
}

function deleteUrl(collectionId: string, reassignTo?: string): Request {
  const query = reassignTo ? `?reassignTo=${reassignTo}` : "";
  return new Request(`http://localhost/api/v1/collections/${collectionId}${query}`, {
    method: "DELETE",
  });
}

beforeAll(async () => {
  ownerId = await makeUser("collections-owner");
  strangerId = await makeUser("collections-stranger");
});

afterAll(async () => {
  await db.user.deleteMany({ where: { id: { in: [ownerId, strangerId] } } }).catch(() => undefined);
  await db.$disconnect();
});

describe("a link cannot be filed in someone else's collection", () => {
  it("refuses the update and leaves the link where it was", async () => {
    const strangerCollection = await makeCollection(strangerId, "stranger shelf");
    const link = await createLink(ownerId, { url: "https://example.com/filing" });

    await expect(
      updateLink(ownerId, link.id, { collectionId: strangerCollection }),
    ).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });

    const stored = await db.link.findUniqueOrThrow({ where: { id: link.id } });
    expect(stored.collectionId).toBeNull();
  });

  it("still files a link in the user's own collection", async () => {
    const ownCollection = await makeCollection(ownerId, "own shelf");
    const link = await createLink(ownerId, { url: "https://example.com/own-filing" });

    const updated = await updateLink(ownerId, link.id, { collectionId: ownCollection });
    expect(updated.collectionId).toBe(ownCollection);
  });
});

describe("deleting a collection with reassignTo", () => {
  it("refuses a replacement collection that belongs to someone else", async () => {
    const mine = await makeCollection(ownerId, "mine to delete");
    const strangerCollection = await makeCollection(strangerId, "not yours");
    const link = await createLink(ownerId, { url: "https://example.com/reassign" });
    await updateLink(ownerId, link.id, { collectionId: mine });

    session.userId = ownerId;
    const response = await DELETE(deleteUrl(mine, strangerCollection), {
      params: Promise.resolve({ id: mine }),
    });

    expect(response.status).toBe(404);
    const stored = await db.link.findUniqueOrThrow({ where: { id: link.id } });
    expect(stored.collectionId).toBe(mine);
    const collection = await db.collection.findUniqueOrThrow({ where: { id: mine } });
    expect(collection.deletedAt).toBeNull();
  });

  it("refuses reassigning a collection into itself", async () => {
    const mine = await makeCollection(ownerId, "self move");

    session.userId = ownerId;
    const response = await DELETE(deleteUrl(mine, mine), { params: Promise.resolve({ id: mine }) });

    expect(response.status).toBe(400);
    const collection = await db.collection.findUniqueOrThrow({ where: { id: mine } });
    expect(collection.deletedAt).toBeNull();
  });

  it("moves the links to another of the user's collections", async () => {
    const from = await makeCollection(ownerId, "from shelf");
    const to = await makeCollection(ownerId, "to shelf");
    const link = await createLink(ownerId, { url: "https://example.com/move-me" });
    await updateLink(ownerId, link.id, { collectionId: from });

    session.userId = ownerId;
    const response = await DELETE(deleteUrl(from, to), { params: Promise.resolve({ id: from }) });

    expect(response.status).toBe(204);
    const stored = await db.link.findUniqueOrThrow({ where: { id: link.id } });
    expect(stored.collectionId).toBe(to);
  });
});

describe("collection counts", () => {
  it("counts only the acting user's links", async () => {
    const shared = await makeCollection(ownerId, "counted shelf");
    const ownLink = await createLink(ownerId, { url: "https://example.com/counted" });
    await updateLink(ownerId, ownLink.id, { collectionId: shared });

    // A row that predates the ownership check: someone else's link pointing at
    // this collection. It must not be counted in the owner's list.
    const stray = await createLink(strangerId, { url: "https://example.com/stray" });
    await db.link.update({ where: { id: stray.id }, data: { collectionId: shared } });

    session.userId = ownerId;
    const response = await GET();
    const body = (await response.json()) as {
      data: Array<{ id: string; linkCount: number }>;
    };
    const row = body.data.find((entry) => entry.id === shared);

    expect(row?.linkCount).toBe(1);
  });
});
