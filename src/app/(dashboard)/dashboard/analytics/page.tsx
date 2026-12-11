"use client";

import { useCallback, useEffect, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, errorMessage } from "@/lib/api-client";
import { formatNumber } from "@/lib/format";

type Overview = {
  links: number;
  broken: number;
  clicks: number;
  uniques: number;
  bots: number;
  changePct: number | null;
  days: number;
};
type Point = { date: string; clicks: number; uniques: number };
type TopLink = {
  id: string;
  slug: string;
  title: string | null;
  destination: string;
  clickCount: number;
  share: number;
};
type Breakdown = { value: string; count: number };

const RANGES = ["7d", "30d", "90d"] as const;
const DIMENSIONS = [
  { key: "country", label: "Country" },
  { key: "device", label: "Device" },
  { key: "browser", label: "Browser" },
  { key: "referrerHost", label: "Referrer" },
] as const;

export default function AnalyticsPage() {
  const [range, setRange] = useState<(typeof RANGES)[number]>("30d");
  const [dimension, setDimension] = useState<(typeof DIMENSIONS)[number]["key"]>("country");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [series, setSeries] = useState<Point[]>([]);
  const [top, setTop] = useState<TopLink[]>([]);
  const [breakdown, setBreakdown] = useState<Breakdown[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [o, s, t, b] = await Promise.all([
        api<Overview>(`/api/v1/analytics/overview?range=${range}`),
        api<Point[]>(`/api/v1/analytics/timeseries?range=${range}`),
        api<TopLink[]>("/api/v1/analytics/top-links?limit=5"),
        api<Breakdown[]>(`/api/v1/analytics/breakdown?dimension=${dimension}&range=${range}`),
      ]);
      setOverview(o);
      setSeries(s);
      setTop(t);
      setBreakdown(b);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [range, dimension]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
          <p className="text-sm text-muted">
            Clicks, unique visitors and where they came from. No IP addresses stored.
          </p>
        </div>
        <div className="flex gap-1">
          {RANGES.map((option) => (
            <button
              key={option}
              type="button"
              className="btn"
              style={
                range === option
                  ? { background: "var(--accent-soft)", color: "var(--accent)" }
                  : { color: "var(--muted)" }
              }
              onClick={() => setRange(option)}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="card p-4 text-sm" style={{ color: "var(--danger)" }}>
          {error}
        </div>
      )}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Clicks", value: overview ? formatNumber(overview.clicks) : "-" },
          { label: "Unique visitors", value: overview ? formatNumber(overview.uniques) : "-" },
          {
            label: "vs previous period",
            value:
              overview === null || overview.changePct === null
                ? "-"
                : `${overview.changePct > 0 ? "+" : ""}${overview.changePct}%`,
          },
          { label: "Broken links", value: overview ? formatNumber(overview.broken) : "-" },
        ].map((stat) => (
          <div key={stat.label} className="card p-4">
            <p className="text-xs uppercase tracking-wide text-muted">{stat.label}</p>
            <p className="mt-2 text-2xl font-semibold">{stat.value}</p>
          </div>
        ))}
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
          Clicks over time
        </h2>
        <div className="mt-4 h-64">
          {loading ? (
            <div
              className="h-full animate-pulse rounded-lg"
              style={{ background: "var(--surface-2)" }}
            />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
                <defs>
                  <linearGradient id="clicksFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11 }}
                  stroke="var(--muted)"
                  tickFormatter={(value: string) => value.slice(5)}
                />
                <YAxis tick={{ fontSize: 11 }} stroke="var(--muted)" allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="clicks"
                  stroke="var(--accent)"
                  strokeWidth={2}
                  fill="url(#clicksFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Top links</h2>
          <ul className="mt-4 space-y-3">
            {top.length === 0 && <li className="text-sm text-muted">No clicks recorded yet.</li>}
            {top.map((link) => (
              <li key={link.id}>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="truncate">{link.title ?? link.destination}</span>
                  <span className="shrink-0 text-muted">
                    {formatNumber(link.clickCount)} · {link.share}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 rounded-full" style={{ background: "var(--surface-2)" }}>
                  <div
                    className="h-1.5 rounded-full"
                    style={{ width: `${Math.min(100, link.share)}%`, background: "var(--accent)" }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Breakdown</h2>
            <select
              className="input max-w-[9rem]"
              value={dimension}
              onChange={(e) => setDimension(e.target.value as typeof dimension)}
              aria-label="Breakdown dimension"
            >
              {DIMENSIONS.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <ul className="mt-4 space-y-2 text-sm">
            {breakdown.length === 0 && <li className="text-muted">No data for this period.</li>}
            {breakdown.map((row) => (
              <li key={row.value} className="flex items-center justify-between gap-3">
                <span className="truncate">{row.value}</span>
                <span className="text-muted">{formatNumber(row.count)}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
