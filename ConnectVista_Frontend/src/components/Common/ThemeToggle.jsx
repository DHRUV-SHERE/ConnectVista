import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

/**
 * Theme handling that works with or without <ThemeProvider>.
 * Uses the same storage key ("theme") and attribute (<html data-theme>) as
 * ThemeContext, so both stay in sync.
 */
const KEY = "theme";

const readTheme = () => {
  try {
    const stored = localStorage.getItem(KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    /* storage blocked */
  }
  return typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
};

export const applyStoredTheme = () => {
  if (typeof document === "undefined") return "light";
  const t = readTheme();
  document.documentElement.setAttribute("data-theme", t);
  return t;
};

// Apply as early as this module is evaluated (auth + public pages import it).
applyStoredTheme();

export default function ThemeToggle({ className = "" }) {
  const [theme, setTheme] = useState(() =>
    typeof document === "undefined"
      ? "light"
      : document.documentElement.getAttribute("data-theme") || readTheme()
  );

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  const dark = theme === "dark";
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      className={`grid size-10 place-items-center rounded-control text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink cursor-pointer ${className}`}
    >
      {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  );
}
