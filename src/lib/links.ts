import { db } from "@/lib/db";
import { ApiError } from "@/lib/http";
import { UnsafeUrlError, parseUserUrl, resolvePublicTarget } from "@/lib/safe-fetch";
import { extractMetadata } from "@/lib/metadata";
import { checkLink } from "@/lib/health";
import { generateSlug, shortUrl, validateCustomSlug } from "@/lib/slugs";

export type LinkDTO = {
  id: string;
  slug: string;
  shortUrl: string;
  destination: string;
  domain: string;
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  faviconUrl: string | null;
  siteName: string | null;
  status: string;
  isFavorite: boolean;
  note: string | null;
  metadataStatus: string;
  health: string;
  healthReason: string | null;
  lastStatusCode: number | null;
  lastResponseTimeMs: number | null;
  lastCheckedAt: Date | null;
  clickCount: number;
  uniqueClickCount: number;
  createdAt: Date;
  collectionId: string | null;
  tags: Array<{ id: string; name: string; color: string }>;
};

type LinkRow = {
  id: string;
  slug: string;
  destination: string;
  domain: string;
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  faviconUrl: string | null;
  siteName: string | null;
  status: string;
  isFavorite: boolean;
  note: string | null;
  metadataStatus: string;
  health: string;
  healthReason: string | null;
  lastStatusCode: number | null;
  lastResponseTimeMs: number | null;
  lastCheckedAt: Date | null;
  clickCount: number;
  uniqueClickCount: number;
  createdAt: Date;
  collectionId: string | null;
  tags?: Array<{ tag: { id: string; name: string; color: string } }>;
};

export function toDTO(link: LinkRow): LinkDTO {
  return {
    id: link.id,
    slug: link.slug,
    shortUrl: shortUrl(link.slug),
    destination: link.destination,
    domain: link.domain,
    title: link.title,
    description: link.description,
    imageUrl: link.imageUrl,
    faviconUrl: link.faviconUrl,
    siteName: link.siteName,
    status: link.status,
    isFavorite: link.isFavorite,
    note: link.note,
    metadataStatus: link.metadataStatus,
    health: link.health,
    healthReason: link.healthReason,
    lastStatusCode: link.lastStatusCode,
    lastResponseTimeMs: link.lastResponseTimeMs,
    lastCheckedAt: link.lastCheckedAt,
    clickCount: link.clickCount,
    uniqueClickCount: link.uniqueClickCount,
    createdAt: link.createdAt,
    collectionId: link.collectionId,
    tags: (link.tags ?? []).map((entry) => entry.tag),
  };
}

/** Turns an SSRF refusal into the documented API error. */
export function toUrlError(error: unknown): never {
  if (error instanceof UnsafeUrlError) {
    throw new ApiError(422, "URL_NOT_ALLOWED", error.message, [
      { path: "url", message: error.message, reason: error.reason },
    ]);
  }
  throw error;
}

export async function uniqueSlug(requested?: string): Promise<string> {
  if (requested) {
    const problem = validateCustomSlug(requested);
    if (problem) {
      throw new ApiError(422, "VALIDATION_FAILED", problem, [{ path: "slug", message: problem }]);
    }
    const slug = requested.trim().toLowerCase();
    const taken = await db.link.findUnique({ where: { slug } });
    if (taken) throw ApiError.conflict("That short code is already taken.");
    return slug;
  }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const slug = generateSlug();
    const taken = await db.link.findUnique({ where: { slug } });
    if (!taken) return slug;
  }
  throw new ApiError(500, "INTERNAL", "Could not allocate a short code, try again.");
}

async function connectTags(userId: string, names: string[]): Promise<string[]> {
  const ids = new Set<string>();
  for (const raw of names) {
    const name = raw.trim().toLowerCase();
    if (!name) continue;
    const tag = await db.tag.upsert({
      where: { userId_name: { userId, name } },
      create: { userId, name },
      update: {},
    });
    ids.add(tag.id);
  }
  return [...ids];
}

const includeTags = { tags: { include: { tag: true } } } as const;

export async function getLinkForUser(userId: string, id: string) {
  const link = await db.link.findFirst({
    where: { id, userId, deletedAt: null },
    include: includeTags,
  });
  if (!link) throw ApiError.notFound("That link does not exist.");
  return toDTO(link);
}

export async function createLink(
  userId: string,
  input: {
    url: string;
    title?: string;
    collectionId?: string | null;
    tags?: string[];
    note?: string | null;
    slug?: string;
  },
) {
  let parsed: URL;
  try {
    parsed = parseUserUrl(input.url);
  } catch (error) {
    toUrlError(error);
  }

  // Syntax checks are not enough: a literal private address, or a hostname that
  // resolves into private space, must be refused before anything is stored.
  await resolvePublicTarget(parsed).catch((error: unknown) => toUrlError(error));

  if (input.collectionId) {
    const collection = await db.collection.findFirst({
      where: { id: input.collectionId, userId, deletedAt: null },
    });
    if (!collection) throw ApiError.notFound("That collection does not exist.");
  }

  const slug = await uniqueSlug(input.slug);
  const tagIds = await connectTags(userId, input.tags ?? []);

  const link = await db.link.create({
    data: {
      userId,
      slug,
      destination: parsed.toString(),
      domain: parsed.hostname,
      title: input.title?.trim() || null,
      note: input.note ?? null,
      collectionId: input.collectionId ?? null,
      nextCheckAt: new Date(),
      tags: { create: tagIds.map((tagId) => ({ tagId })) },
    },
    include: includeTags,
  });

  return toDTO(link);
}

/** Fetches metadata and probes the URL, then stores what came back. Never throws. */
export async function enrichLink(linkId: string) {
  const link = await db.link.findUnique({ where: { id: linkId } });
  if (!link) return null;

  const [meta, probe] = await Promise.all([
    extractMetadata(link.destination).catch(() => null),
    checkLink(link.destination),
  ]);

  const backoffHours = probe.health === "HEALTHY" ? 24 : 6 * 2 ** Math.min(4, link.consecutiveFailures);

  const updated = await db.link.update({
    where: { id: linkId },
    data: {
      ...(meta
        ? {
            title: link.title ?? meta.title,
            description: meta.description,
            imageUrl: meta.imageUrl,
            faviconUrl: meta.faviconUrl,
            siteName: meta.siteName,
            metadataStatus: "READY",
            metadataError: null,
          }
        : { metadataStatus: "FAILED", metadataError: "Could not read that page." }),
      health: probe.health,
      healthReason: probe.reason,
      lastStatusCode: probe.statusCode,
      lastResponseTimeMs: probe.responseTimeMs,
      lastCheckedAt: new Date(),
      consecutiveFailures: probe.health === "HEALTHY" ? 0 : link.consecutiveFailures + 1,
      nextCheckAt: new Date(Date.now() + backoffHours * 3600 * 1000),
      checks: {
        create: {
          method: probe.method,
          result: probe.health,
          statusCode: probe.statusCode,
          responseTimeMs: probe.responseTimeMs,
          finalUrl: probe.finalUrl,
          redirectChain: probe.redirects,
          error: probe.detail ?? probe.reason,
        },
      },
    },
    include: includeTags,
  });

  return toDTO(updated);
}

export type ListParams = {
  q?: string;
  collectionId?: string;
  tag?: string;
  status?: string;
  health?: string;
  favorite?: boolean;
  sort?: "createdAt" | "clicks" | "title";
  order?: "asc" | "desc";
  page: number;
  perPage: number;
};

export async function listLinks(userId: string, params: ListParams) {
  const where = {
    userId,
    deletedAt: null,
    ...(params.collectionId ? { collectionId: params.collectionId } : {}),
    ...(params.status ? { status: params.status as "ACTIVE" } : {}),
    ...(params.health ? { health: params.health as "HEALTHY" } : {}),
    ...(params.favorite ? { isFavorite: true } : {}),
    ...(params.tag ? { tags: { some: { tag: { name: params.tag.toLowerCase() } } } } : {}),
    ...(params.q
      ? {
          OR: [
            { title: { contains: params.q, mode: "insensitive" as const } },
            { destination: { contains: params.q, mode: "insensitive" as const } },
            { note: { contains: params.q, mode: "insensitive" as const } },
            { slug: { contains: params.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const orderBy =
    params.sort === "clicks"
      ? { clickCount: params.order ?? "desc" }
      : params.sort === "title"
        ? { title: params.order ?? "asc" }
        : { createdAt: params.order ?? "desc" };

  const [total, rows] = await Promise.all([
    db.link.count({ where }),
    db.link.findMany({
      where,
      orderBy,
      skip: (params.page - 1) * params.perPage,
      take: params.perPage,
      include: includeTags,
    }),
  ]);

  return {
    items: rows.map(toDTO),
    total,
    page: params.page,
    perPage: params.perPage,
    hasMore: params.page * params.perPage < total,
  };
}

export async function updateLink(
  userId: string,
  id: string,
  input: {
    title?: string | null;
    description?: string | null;
    collectionId?: string | null;
    note?: string | null;
    status?: "ACTIVE" | "PAUSED" | "ARCHIVED";
    isFavorite?: boolean;
    slug?: string;
    tags?: string[];
  },
) {
  const existing = await db.link.findFirst({ where: { id, userId, deletedAt: null } });
  if (!existing) throw ApiError.notFound("That link does not exist.");

  // A collection id from the request proves nothing on its own: without this
  // check a link can be filed inside another user's collection, where it shows
  // up in their list and their counts.
  if (input.collectionId) {
    const collection = await db.collection.findFirst({
      where: { id: input.collectionId, userId, deletedAt: null },
    });
    if (!collection) throw ApiError.notFound("That collection does not exist.");
  }

  const slug =
    input.slug && input.slug !== existing.slug ? await uniqueSlug(input.slug) : existing.slug;

  if (input.tags) {
    const tagIds = await connectTags(userId, input.tags);
    await db.linkTag.deleteMany({ where: { linkId: id } });
    if (tagIds.length > 0) {
      await db.linkTag.createMany({ data: tagIds.map((tagId) => ({ linkId: id, tagId })) });
    }
  }

  const updated = await db.link.update({
    where: { id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.collectionId !== undefined ? { collectionId: input.collectionId } : {}),
      ...(input.note !== undefined ? { note: input.note } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.isFavorite !== undefined ? { isFavorite: input.isFavorite } : {}),
      slug,
    },
    include: includeTags,
  });

  return toDTO(updated);
}

export async function softDeleteLink(userId: string, id: string) {
  const result = await db.link.updateMany({
    where: { id, userId, deletedAt: null },
    data: { deletedAt: new Date(), status: "ARCHIVED" },
  });
  if (result.count === 0) throw ApiError.notFound("That link does not exist.");
}

export async function restoreLink(userId: string, id: string) {
  const result = await db.link.updateMany({
    where: { id, userId, deletedAt: { not: null } },
    data: { deletedAt: null, status: "ACTIVE" },
  });
  if (result.count === 0) throw ApiError.notFound("That link does not exist.");
  return getLinkForUser(userId, id);
}

export async function linkHistory(userId: string, id: string, take = 20) {
  const link = await db.link.findFirst({ where: { id, userId } });
  if (!link) throw ApiError.notFound("That link does not exist.");
  return db.linkCheck.findMany({
    where: { linkId: id },
    orderBy: { checkedAt: "desc" },
    take,
    select: {
      id: true,
      checkedAt: true,
      method: true,
      result: true,
      statusCode: true,
      responseTimeMs: true,
      finalUrl: true,
      error: true,
    },
  });
}
