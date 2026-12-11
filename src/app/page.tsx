import Link from "next/link";
import { ThemeToggle } from "@/components/ui/theme-toggle";

const features = [
  {
    title: "Every link, one shelf",
    body: "Collections, tags, notes and favourites, with search and filters that stay fast as the list grows.",
  },
  {
    title: "Metadata, extracted",
    body: "Title, description, preview image, site name and favicon pulled from the page itself, with a documented fallback chain.",
  },
  {
    title: "Health that is watched",
    body: "Every link carries a check history. HEAD first, GET fallback, redirect chains followed and classified.",
  },
  {
    title: "Analytics without trackers",
    body: "Clicks, unique visitors, top links and breakdowns by country, device and referrer. No IP addresses stored.",
  },
  {
    title: "Short links and QR",
    body: "A stable short URL per link plus a downloadable QR code in SVG or PNG.",
  },
  {
    title: "Admin control",
    body: "User management, platform statistics, abuse reports and an audit log of every admin action.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className="grid h-8 w-8 place-items-center rounded-lg text-sm font-bold"
            style={{ background: "var(--accent)", color: "#04120f" }}
          >
            LS
          </span>
          <span className="text-lg font-semibold tracking-tight">LinkScope</span>
        </div>
        <nav className="flex items-center gap-2">
          <ThemeToggle compact />
          <Link href="/login" className="btn btn-ghost">
            Sign in
          </Link>
          <Link href="/register" className="btn btn-primary">
            Create account
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-5">
        <section className="py-16 sm:py-24">
          <p className="badge mb-5" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>
            Link intelligence, not just shortening
          </p>
          <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">
            Know what every link you share is doing.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-muted">
            LinkScope saves a link, reads the page it points to, shortens it, checks whether it
            still works, and shows you who clicked it. One dashboard, real data, no trackers.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/register" className="btn btn-primary px-5 py-3">
              Start free
            </Link>
            <Link href="/login" className="btn btn-ghost px-5 py-3">
              I have an account
            </Link>
          </div>
        </section>

        <section className="grid gap-4 pb-20 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <article key={feature.title} className="card p-5">
              <h2 className="text-base font-semibold">{feature.title}</h2>
              <p className="mt-2 text-sm text-muted">{feature.body}</p>
            </article>
          ))}
        </section>
      </main>

      <footer className="border-t py-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
          <span>LinkScope · built for the Software Team Challenge, December 2026</span>
          <span>Next.js · Prisma · PostgreSQL</span>
        </div>
      </footer>
    </div>
  );
}
