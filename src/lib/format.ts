export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "never";
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(
    date,
  );
}

export function formatRelative(value: Date | string | null | undefined): string {
  if (!value) return "never";
  const date = typeof value === "string" ? new Date(value) : value;
  const minutes = Math.round((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  return formatDate(date);
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/**
 * One plain sentence per status, for the row. The technical text lives in the
 * details view, never here.
 */
export const healthNote: Record<string, string> = {
  HEALTHY: "",
  BROKEN: "The page does not open any more.",
  BLOCKED: "This site blocks automated checks. It may still work in a browser.",
  RATE_LIMITED: "This site asked us to slow down. We will try again later.",
  UNREACHABLE: "We could not reach this site.",
  UNKNOWN: "Not checked yet.",
};

export const healthStyle: Record<string, { label: string; color: string; background: string }> = {
  HEALTHY: {
    label: "Healthy",
    color: "var(--success)",
    background: "color-mix(in srgb, var(--success) 14%, transparent)",
  },
  BROKEN: {
    label: "Broken",
    color: "var(--danger)",
    background: "color-mix(in srgb, var(--danger) 14%, transparent)",
  },
  BLOCKED: {
    label: "Blocks bots",
    color: "var(--warning)",
    background: "color-mix(in srgb, var(--warning) 14%, transparent)",
  },
  RATE_LIMITED: {
    label: "Rate limited",
    color: "var(--warning)",
    background: "color-mix(in srgb, var(--warning) 14%, transparent)",
  },
  UNREACHABLE: {
    label: "Unreachable",
    color: "var(--danger)",
    background: "color-mix(in srgb, var(--danger) 14%, transparent)",
  },
  UNKNOWN: { label: "Not checked", color: "var(--muted)", background: "var(--surface-2)" },
};
