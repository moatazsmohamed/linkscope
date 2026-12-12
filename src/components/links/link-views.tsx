"use client";

import { useState } from "react";
import { api } from "@/lib/api-client";
import { formatNumber, formatRelative, healthNote, healthStyle, hostOf } from "@/lib/format";

type Tag = { id: string; name: string; color: string };
type Collection = { id: string; name: string; color: string };
export type LinkRow = {
  id: string;
  slug: string;
  shortUrl: string;
  destination: string;
  domain: string;
  title: string | null;
  description: string | null;
  health: string;
  healthReason: string | null;
  metadataStatus: string;
  lastStatusCode: number | null;
  lastResponseTimeMs: number | null;
  lastCheckedAt: string | null;
  isFavorite: boolean;
  clickCount: number;
  uniqueClickCount: number;
  createdAt: string;
  collectionId: string | null;
  tags: Tag[];
};

export function LinkFormCard(props: {
  url: string;
  setUrl: (v: string) => void;
  title: string;
  setTitle: (v: string) => void;
  tagsInput: string;
  setTagsInput: (v: string) => void;
  collectionId: string;
  setCollectionId: (v: string) => void;
  collections: Collection[];
  creating: boolean;
  formError: string | null;
  onSubmit: (event: React.FormEvent) => void;
}) {
  return (
    <form onSubmit={props.onSubmit} className="card p-4">
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label className="label" htmlFor="url">
            URL
          </label>
          <input
            id="url"
            className="input"
            placeholder="https://example.com/article"
            value={props.url}
            onChange={(e) => props.setUrl(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="label" htmlFor="title">
            Title <span className="font-normal">(optional)</span>
          </label>
          <input
            id="title"
            className="input"
            placeholder="Read from the page when empty"
            value={props.title}
            onChange={(e) => props.setTitle(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="tags">
            Tags <span className="font-normal">(comma separated)</span>
          </label>
          <input
            id="tags"
            className="input"
            placeholder="docs, frontend"
            value={props.tagsInput}
            onChange={(e) => props.setTagsInput(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="collection">
            Collection
          </label>
          <select
            id="collection"
            className="input"
            value={props.collectionId}
            onChange={(e) => props.setCollectionId(e.target.value)}
          >
            <option value="">No collection</option>
            {props.collections.map((collection) => (
              <option key={collection.id} value={collection.id}>
                {collection.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {props.formError && (
        <p role="alert" className="mt-3 text-sm" style={{ color: "var(--danger)" }}>
          {props.formError}
        </p>
      )}

      <div className="mt-3 flex justify-end">
        <button type="submit" className="btn btn-primary" disabled={props.creating}>
          {props.creating ? "Adding and reading the page..." : "Add link"}
        </button>
      </div>
    </form>
  );
}

type CheckRow = {
  id: string;
  checkedAt: string;
  result: string;
  statusCode: number | null;
  responseTimeMs: number | null;
  error: string | null;
};

/**
 * The technical side of a link lives here and nowhere else: the row above stays
 * in plain language, and the raw text from the last checks only appears once
 * somebody opens this.
 */
function LinkDetails({ link }: { link: LinkRow }) {
  const [checks, setChecks] = useState<CheckRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    if (checks || error) return;
    try {
      setChecks(await api<CheckRow[]>(`/api/v1/links/${link.id}/checks?take=5`));
    } catch {
      setError("Could not load the check history.");
    }
  }

  return (
    <details
      className="mt-2 text-xs text-muted"
      onToggle={(event) => {
        if ((event.currentTarget as HTMLDetailsElement).open) void load();
      }}
    >
      <summary className="cursor-pointer select-none">Details</summary>
      <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
        <div>
          <dt className="text-[11px] uppercase tracking-wide">Last status</dt>
          <dd>{link.lastStatusCode ?? "no answer"}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide">Response</dt>
          <dd>{link.lastResponseTimeMs != null ? `${link.lastResponseTimeMs} ms` : "unknown"}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide">Checked</dt>
          <dd>{formatRelative(link.lastCheckedAt)}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide">Metadata</dt>
          <dd>{link.metadataStatus.toLowerCase()}</dd>
        </div>
      </dl>
      {error && <p className="mt-2">{error}</p>}
      {checks && checks.length > 0 && (
        <div className="mt-2">
          <p className="font-medium">Recent checks</p>
          <ul className="mt-1 space-y-0.5">
            {checks.map((check) => (
              <li key={check.id} className="break-words">
                {formatRelative(check.checkedAt)} · {check.result.toLowerCase().replace("_", " ")} ·{" "}
                {check.statusCode ?? "no answer"}
                {check.responseTimeMs != null ? ` · ${check.responseTimeMs} ms` : ""}
                {check.error ? ` · ${check.error}` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
    </details>
  );
}

export function LinkFilters(props: {
  query: string;
  setQuery: (v: string) => void;
  health: string;
  setHealth: (v: string) => void;
  collectionId: string;
  setCollectionId: (v: string) => void;
  collections: Collection[];
  sort: string;
  setSort: (v: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        className="input max-w-xs"
        placeholder="Search title, URL, note or code"
        value={props.query}
        onChange={(e) => props.setQuery(e.target.value)}
        aria-label="Search links"
      />
      <select
        className="input max-w-[11rem]"
        value={props.health}
        onChange={(e) => props.setHealth(e.target.value)}
        aria-label="Filter by health"
      >
        <option value="all">Any health</option>
        <option value="HEALTHY">Healthy</option>
        <option value="BROKEN">Broken</option>
        <option value="BLOCKED">Blocks bots</option>
        <option value="RATE_LIMITED">Rate limited</option>
        <option value="UNREACHABLE">Unreachable</option>
      </select>
      <select
        className="input max-w-[11rem]"
        value={props.collectionId}
        onChange={(e) => props.setCollectionId(e.target.value)}
        aria-label="Filter by collection"
      >
        <option value="">All collections</option>
        {props.collections.map((collection) => (
          <option key={collection.id} value={collection.id}>
            {collection.name}
          </option>
        ))}
      </select>
      <select
        className="input max-w-[10rem]"
        value={props.sort}
        onChange={(e) => props.setSort(e.target.value)}
        aria-label="Sort links"
      >
        <option value="createdAt">Newest first</option>
        <option value="clicks">Most clicked</option>
        <option value="title">Title A-Z</option>
      </select>
    </div>
  );
}

export function LinkList(props: {
  loading: boolean;
  error: string | null;
  empty: boolean;
  noMatches: boolean;
  links: LinkRow[];
  onDelete: (id: string) => void;
  onCheck: (id: string) => void;
  onFavorite: (link: LinkRow) => void;
  onRetry: () => void;
}) {
  if (props.loading) {
    return (
      <div className="space-y-2" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="card h-24 animate-pulse" style={{ opacity: 0.6 }} />
        ))}
      </div>
    );
  }

  if (props.error) {
    return (
      <div className="card p-5">
        <p className="text-sm" style={{ color: "var(--danger)" }}>
          {props.error}
        </p>
        <button type="button" className="btn btn-ghost mt-3" onClick={props.onRetry}>
          Try again
        </button>
      </div>
    );
  }

  if (props.empty) {
    return (
      <div className="card p-8 text-center">
        <p className="font-medium">No links yet</p>
        <p className="mt-1 text-sm text-muted">
          Paste a URL above. LinkScope reads the page, shortens it and starts watching it.
        </p>
      </div>
    );
  }

  if (props.noMatches) {
    return (
      <div className="card p-8 text-center">
        <p className="font-medium">Nothing matches those filters</p>
        <p className="mt-1 text-sm text-muted">Try a different search or health filter.</p>
      </div>
    );
  }

  return (
    <ul className="space-y-2">
      {props.links.map((link) => {
        const style = healthStyle[link.health] ?? healthStyle.UNKNOWN!;
        return (
          <li key={link.id} className="card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => props.onFavorite(link)}
                    aria-label={link.isFavorite ? "Remove from favourites" : "Add to favourites"}
                    style={{ color: link.isFavorite ? "var(--warning)" : "var(--muted)" }}
                  >
                    <svg
                      aria-hidden
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill={link.isFavorite ? "currentColor" : "none"}
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    >
                      <path d="M12 3.6l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.5 9.8l5.9-.9z" />
                    </svg>
                  </button>
                  <p className="truncate font-medium">{link.title ?? hostOf(link.destination)}</p>
                  <span
                    className="badge"
                    style={{ color: style.color, background: style.background }}
                  >
                    {style.label}
                  </span>
                </div>
                <p className="mt-1 truncate text-xs text-muted">{link.destination}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                  <a href={link.shortUrl} target="_blank" rel="noreferrer" className="underline">
                    /s/{link.slug}
                  </a>
                  <span>{formatNumber(link.clickCount)} clicks</span>
                  <span>{formatNumber(link.uniqueClickCount)} unique</span>
                  <span>{formatRelative(link.createdAt)}</span>
                  {link.tags.map((tag) => (
                    <span
                      key={tag.id}
                      className="badge"
                      style={{ background: "var(--surface-2)", color: "var(--muted)" }}
                    >
                      {tag.name}
                    </span>
                  ))}
                </div>
                {link.health !== "HEALTHY" && (
                  <p className="mt-1 text-xs" style={{ color: "var(--warning)" }}>
                    {link.healthReason ?? healthNote[link.health] ?? ""}
                  </p>
                )}
                <LinkDetails link={link} />
              </div>

              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => void navigator.clipboard?.writeText(link.shortUrl)}
                >
                  Copy
                </button>
                <a
                  className="btn btn-ghost"
                  href={`/api/v1/links/${link.id}/qr?format=png&size=512`}
                  target="_blank"
                  rel="noreferrer"
                >
                  QR
                </a>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => props.onCheck(link.id)}
                >
                  Check
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => props.onDelete(link.id)}
                >
                  Delete
                </button>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
