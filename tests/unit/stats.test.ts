import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const aggregate = vi.fn();
const count = vi.fn();
const groupBy = vi.fn();

vi.mock("@/lib/db", () => ({
  db: {
    linkDailyStat: {
      aggregate: (...args: unknown[]) => aggregate(...args),
      groupBy: (...args: unknown[]) => groupBy(...args),
    },
    link: { count: (...args: unknown[]) => count(...args) },
  },
}));

import { overview, rangeToDays, timeseries } from "@/lib/stats";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-05-10T12:00:00Z"));
  aggregate.mockReset();
  count.mockReset();
  groupBy.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("range parsing", () => {
  it("maps the three ranges the UI offers", () => {
    expect(rangeToDays("7d")).toBe(7);
    expect(rangeToDays("30d")).toBe(30);
    expect(rangeToDays("90d")).toBe(90);
  });

  it("falls back to 30 days for anything else", () => {
    expect(rangeToDays(null)).toBe(30);
    expect(rangeToDays("all")).toBe(30);
    expect(rangeToDays("-5")).toBe(30);
  });
});

describe("timeseries", () => {
  it("returns one point per day, including days with no clicks", async () => {
    groupBy.mockResolvedValue([
      { date: new Date("2026-05-08T00:00:00Z"), _sum: { clicks: 3, uniqueVisitors: 2 } },
      { date: new Date("2026-05-10T00:00:00Z"), _sum: { clicks: 5, uniqueVisitors: 4 } },
    ]);

    const series = await timeseries("user_1", 3);

    expect(series.map((point) => point.date)).toEqual(["2026-05-08", "2026-05-09", "2026-05-10"]);
    expect(series[0]).toEqual({ date: "2026-05-08", clicks: 3, uniques: 2 });
    expect(series[1]).toEqual({ date: "2026-05-09", clicks: 0, uniques: 0 });
    expect(series[2]).toEqual({ date: "2026-05-10", clicks: 5, uniques: 4 });
  });

  it("fills a gap where the aggregate returns no rows at all", async () => {
    groupBy.mockResolvedValue([]);
    const series = await timeseries("user_1", 7);
    expect(series).toHaveLength(7);
    expect(series.every((point) => point.clicks === 0)).toBe(true);
  });
});

describe("overview", () => {
  it("compares the window with the one before it", async () => {
    aggregate
      .mockResolvedValueOnce({ _sum: { clicks: 150, uniqueVisitors: 90, bots: 10 } })
      .mockResolvedValueOnce({ _sum: { clicks: 100 } });
    count.mockResolvedValueOnce(12).mockResolvedValueOnce(2);

    const result = await overview("user_1", 30);

    expect(result).toMatchObject({
      links: 12,
      broken: 2,
      clicks: 150,
      uniques: 90,
      bots: 10,
      previousClicks: 100,
      changePct: 50,
      days: 30,
    });
  });

  it("reports no percentage when the previous window had no clicks", async () => {
    aggregate
      .mockResolvedValueOnce({ _sum: { clicks: 4, uniqueVisitors: 4, bots: 0 } })
      .mockResolvedValueOnce({ _sum: { clicks: null } });
    count.mockResolvedValue(1);

    const result = await overview("user_1", 7);
    expect(result.changePct).toBeNull();
    expect(result.previousClicks).toBe(0);
  });

  it("treats missing sums as zero rather than NaN", async () => {
    aggregate.mockResolvedValue({ _sum: {} });
    count.mockResolvedValue(0);
    const result = await overview("user_1", 30);
    expect(result.clicks).toBe(0);
    expect(result.uniques).toBe(0);
  });
});
