"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/api-client";
import { useToast } from "@/components/ui/toast";
import { formatNumber } from "@/lib/format";

type Collection = {
  id: string;
  name: string;
  description: string | null;
  color: string;
  isFavorite: boolean;
  linkCount: number;
};

export default function CollectionsPage() {
  const { toast } = useToast();
  const [collections, setCollections] = useState<Collection[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState("#14b8a6");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setCollections(await api<Collection[]>("/api/v1/collections"));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onCreate(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const created = await api<Collection>("/api/v1/collections", {
        method: "POST",
        body: JSON.stringify({ name, description: description || undefined, color }),
      });
      setCollections((prev) => [...prev, created]);
      setName("");
      setDescription("");
      toast("Collection created", "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: string) {
    if (!confirm("Delete this collection? Its links are kept, without a collection.")) return;
    try {
      await api(`/api/v1/collections/${id}`, { method: "DELETE" });
      setCollections((prev) => prev.filter((collection) => collection.id !== id));
      toast("Collection deleted", "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Collections</h1>
        <p className="text-sm text-muted">Group links by project, client or topic.</p>
      </div>

      <form onSubmit={onCreate} className="card p-4">
        <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto_auto]">
          <div>
            <label className="label" htmlFor="name">
              Name
            </label>
            <input
              id="name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Engineering"
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="description">
              Description <span className="font-normal">(optional)</span>
            </label>
            <input
              id="description"
              className="input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Docs and references"
            />
          </div>
          <div>
            <label className="label" htmlFor="color">
              Colour
            </label>
            <input
              id="color"
              className="input h-[38px] w-16 p-1"
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
            />
          </div>
          <div className="flex items-end">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Saving..." : "Add"}
            </button>
          </div>
        </div>
      </form>

      {error && (
        <div className="card p-4 text-sm" style={{ color: "var(--danger)" }}>
          {error}
        </div>
      )}

      {loading ? (
        <div className="card h-24 animate-pulse" />
      ) : collections.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="font-medium">No collections yet</p>
          <p className="mt-1 text-sm text-muted">Create one above to start grouping links.</p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {collections.map((collection) => (
            <li key={collection.id} className="card p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className="h-3 w-3 rounded-full"
                    style={{ background: collection.color }}
                  />
                  <p className="font-medium">{collection.name}</p>
                </div>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => onDelete(collection.id)}
                >
                  Delete
                </button>
              </div>
              {collection.description && (
                <p className="mt-2 text-sm text-muted">{collection.description}</p>
              )}
              <p className="mt-3 text-xs text-muted">
                {formatNumber(collection.linkCount)} link{collection.linkCount === 1 ? "" : "s"}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
