"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiClientError, errorMessage } from "@/lib/api-client";
import { useToast } from "@/components/ui/toast";
import { formatNumber } from "@/lib/format";
import { LinkFilters, LinkFormCard, LinkList, type LinkRow } from "@/components/links/link-views";

type Tag = { id: string; name: string; color: string };
type Collection = { id: string; name: string; color: string };


export default function LinksPage() {
  const { toast } = useToast();
  const [links, setLinks] = useState<LinkRow[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [health, setHealth] = useState<string>("all");
  const [collectionId, setCollectionId] = useState("");
  const [sort, setSort] = useState("createdAt");

  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [newCollectionId, setNewCollectionId] = useState("");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ perPage: "50", sort });
      if (query) params.set("q", query);
      if (health !== "all") params.set("health", health);
      if (collectionId) params.set("collectionId", collectionId);
      const [list, cols] = await Promise.all([
        api<LinkRow[]>(`/api/v1/links?${params.toString()}`),
        api<Collection[]>("/api/v1/collections"),
      ]);
      setLinks(list);
      setCollections(cols);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [query, health, collectionId, sort]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onCreate(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    setCreating(true);
    try {
      const created = await api<LinkRow>("/api/v1/links", {
        method: "POST",
        body: JSON.stringify({
          url,
          title: title || undefined,
          collectionId: newCollectionId || undefined,
          tags: tagsInput
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      });
      setLinks((prev) => [created, ...prev]);
      setUrl("");
      setTitle("");
      setTagsInput("");
      setNewCollectionId("");
      toast("Link added", "success");
    } catch (err) {
      if (err instanceof ApiClientError) setFormError(err.fieldError("url") ?? err.message);
      else setFormError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  async function onDelete(id: string) {
    if (!confirm("Delete this link? The short URL stops working.")) return;
    try {
      await api(`/api/v1/links/${id}`, { method: "DELETE" });
      setLinks((prev) => prev.filter((link) => link.id !== id));
      toast("Link deleted", "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  async function onCheck(id: string) {
    try {
      const updated = await api<LinkRow>(`/api/v1/links/${id}/check`, { method: "POST" });
      setLinks((prev) => prev.map((link) => (link.id === id ? updated : link)));
      toast(`Checked: ${updated.health.toLowerCase().replace("_", " ")}`, "info");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  async function onFavorite(link: LinkRow) {
    try {
      const updated = await api<LinkRow>(`/api/v1/links/${link.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isFavorite: !link.isFavorite }),
      });
      setLinks((prev) => prev.map((row) => (row.id === link.id ? updated : row)));
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  const empty = !loading && links.length === 0 && !query && health === "all" && !collectionId;
  const noMatches = !loading && links.length === 0 && !empty;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Links</h1>
        <p className="text-sm text-muted">
          {formatNumber(links.length)} shown · {formatNumber(links.reduce((s, l) => s + l.clickCount, 0))} clicks
        </p>
      </div>
      <LinkFormCard
        url={url}
        setUrl={setUrl}
        title={title}
        setTitle={setTitle}
        tagsInput={tagsInput}
        setTagsInput={setTagsInput}
        collectionId={newCollectionId}
        setCollectionId={setNewCollectionId}
        collections={collections}
        creating={creating}
        formError={formError}
        onSubmit={onCreate}
      />
      <LinkFilters
        query={query}
        setQuery={setQuery}
        health={health}
        setHealth={setHealth}
        collectionId={collectionId}
        setCollectionId={setCollectionId}
        collections={collections}
        sort={sort}
        setSort={setSort}
      />
      <LinkList
        loading={loading}
        error={error}
        empty={empty}
        noMatches={noMatches}
        links={links}
        onDelete={onDelete}
        onCheck={onCheck}
        onFavorite={onFavorite}
        onRetry={load}
      />
    </div>
  );
}
