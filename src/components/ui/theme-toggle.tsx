"use client";

import { useEffect, useState } from "react";

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [dark, setDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("ls-theme", next ? "dark" : "light");
    } catch {
      /* storage can be blocked; the class change still applies */
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="btn btn-ghost"
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      title={dark ? "Light theme" : "Dark theme"}
    >
      <span aria-hidden>{mounted && dark ? "☀" : "☾"}</span>
      {!compact && <span>{mounted && dark ? "Light" : "Dark"}</span>}
    </button>
  );
}
