import { PrismaClient } from "@prisma/client";
import { randomBytes, scrypt as scryptCb } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb) as (p: string, s: Buffer, l: number) => Promise<Buffer>;
const db = new PrismaClient();

async function hash(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await scrypt(password.normalize("NFKC"), salt, 64);
  return `scrypt$16384$8$1$${salt.toString("hex")}$${derived.toString("hex")}`;
}

const LINKS = [
  {
    slug: "nextjs-docs",
    destination: "https://nextjs.org/docs",
    title: "Next.js Docs",
    description: "The React framework for the web: routing, rendering, data fetching.",
    siteName: "Next.js",
    domain: "nextjs.org",
    collection: "Engineering",
    tags: ["docs", "frontend"],
  },
  {
    slug: "prisma-orm",
    destination: "https://www.prisma.io/docs",
    title: "Prisma Documentation",
    description: "Type-safe database access for TypeScript and Node.js.",
    siteName: "Prisma",
    domain: "www.prisma.io",
    collection: "Engineering",
    tags: ["docs", "database"],
  },
  {
    slug: "owasp-ssrf",
    destination: "https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html",
    title: "SSRF Prevention Cheat Sheet",
    description: "How to defend a server that fetches user-supplied URLs.",
    siteName: "OWASP",
    domain: "cheatsheetseries.owasp.org",
    collection: "Security",
    tags: ["security", "docs"],
  },
  {
    slug: "neon-pricing",
    destination: "https://neon.com/pricing",
    title: "Neon Pricing",
    description: "Serverless Postgres plans and free tier limits.",
    siteName: "Neon",
    domain: "neon.com",
    collection: "Engineering",
    tags: ["database", "pricing"],
  },
  {
    slug: "vercel-limits",
    destination: "https://vercel.com/docs/limits",
    title: "Vercel Limits",
    description: "Deployment, function and cron limits per plan.",
    siteName: "Vercel",
    domain: "vercel.com",
    collection: "Engineering",
    tags: ["deploy"],
  },
  {
    slug: "dub-links",
    destination: "https://dub.co/",
    title: "Dub - Link Attribution Platform",
    description: "Short links, conversion tracking and partner programs.",
    siteName: "Dub",
    domain: "dub.co",
    collection: "Research",
    tags: ["competitor"],
  },
];

async function main() {
  const adminEmail = process.env.SEED_ADMIN_EMAIL;
  const demoEmail = process.env.SEED_DEMO_EMAIL;
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const demoPassword = process.env.SEED_DEMO_PASSWORD;
  if (!adminEmail || !demoEmail || !adminPassword || !demoPassword) throw new Error('SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, SEED_DEMO_EMAIL and SEED_DEMO_PASSWORD are required to seed');

  await db.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      name: "Moataz (admin)",
      role: "ADMIN",
      passwordHash: await hash(adminPassword),
      emailVerifiedAt: new Date(),
    },
  });

  const demo = await db.user.upsert({
    where: { email: demoEmail },
    update: {},
    create: {
      email: demoEmail,
      name: "Demo user",
      passwordHash: await hash(demoPassword),
      emailVerifiedAt: new Date(),
    },
  });

  const collectionSeeds = [
    { name: "Engineering", color: "#14b8a6" },
    { name: "Security", color: "#f59e0b" },
    { name: "Research", color: "#6366f1" },
  ];

  for (const collection of collectionSeeds) {
    await db.collection.upsert({
      where: { userId_name: { userId: demo.id, name: collection.name } },
      update: {},
      create: { userId: demo.id, name: collection.name, color: collection.color },
    });
  }

  const collections = await db.collection.findMany({ where: { userId: demo.id } });
  const collectionByName = new Map(collections.map((c) => [c.name, c.id]));

  for (const [index, link] of LINKS.entries()) {
    const broken = index === LINKS.length - 1;
    const created = await db.link.upsert({
      where: { slug: link.slug },
      update: {},
      create: {
        userId: demo.id,
        slug: link.slug,
        destination: link.destination,
        domain: link.domain,
        title: link.title,
        description: link.description,
        siteName: link.siteName,
        collectionId: collectionByName.get(link.collection) ?? null,
        metadataStatus: "READY",
        health: broken ? "BROKEN" : "HEALTHY",
        healthReason: broken ? "Page returned 404." : null,
        lastStatusCode: broken ? 404 : 200,
        lastResponseTimeMs: 120 + index * 15,
        lastCheckedAt: new Date(),
        nextCheckAt: new Date(Date.now() + 24 * 3600 * 1000),
      },
    });

    for (const tagName of link.tags) {
      const tag = await db.tag.upsert({
        where: { userId_name: { userId: demo.id, name: tagName } },
        update: {},
        create: { userId: demo.id, name: tagName },
      });
      await db.linkTag.upsert({
        where: { linkId_tagId: { linkId: created.id, tagId: tag.id } },
        update: {},
        create: { linkId: created.id, tagId: tag.id },
      });
    }

    const existing = await db.click.count({ where: { linkId: created.id } });
    if (existing > 0) continue;

    let totalClicks = 0;
    let totalUniques = 0;
    const countries = ["EG", "SA", "AE", "US", "DE"];
    const devices = ["desktop", "mobile", "tablet"];

    for (let offset = 89; offset >= 0; offset -= 1) {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() - offset);

      const base = 2 + ((index + 1) * 3) % 7;
      const clicks = Math.max(0, Math.round(Math.sin((89 - offset) / 6) * 2) + base);
      if (clicks === 0) continue;

      const uniques = Math.max(1, Math.round(clicks * 0.7));
      totalClicks += clicks;
      totalUniques += uniques;

      await db.linkDailyStat.upsert({
        where: { linkId_date: { linkId: created.id, date } },
        update: {},
        create: { linkId: created.id, date, clicks, uniqueVisitors: uniques, bots: 0 },
      });

      await db.click.createMany({
        data: Array.from({ length: Math.min(clicks, 6) }, (_, i) => ({
          linkId: created.id,
          occurredAt: new Date(date.getTime() + (i + 1) * 3600 * 1000),
          visitorHash: `seed-${created.id.slice(-6)}-${offset}-${i}`,
          isUnique: i === 0,
          isBot: false,
          country: countries[(offset + i) % countries.length]!,
          device: devices[(offset + i) % devices.length]!,
          browser: i % 2 === 0 ? "Chrome" : "Safari",
          os: "Other",
          referrerHost: i % 3 === 0 ? "google.com" : null,
        })),
      });
    }

    await db.link.update({
      where: { id: created.id },
      data: { clickCount: totalClicks, uniqueClickCount: totalUniques },
    });
  }

  console.log("Seed complete");
  console.log(`  admin: ${adminEmail} / AdminDemo123!`);
  console.log(`  user : ${demoEmail} / DemoUser123!`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
