// Single source of truth = <html data-theme> + localStorage "theme".
// ThemeToggle (and the inline script in index.html) write the same attribute/key; this
// provider observes the attribute so every consumer stays in sync no matter who changed it.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const KEY = "theme";
const ThemeContext = createContext(null);

const systemTheme = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";

const readTheme = () => {
  try {
    const stored = localStorage.getItem(KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch { /* storage blocked */ }
  return systemTheme();
};

const currentTheme = () => {
  const attr = typeof document !== "undefined" && document.documentElement.getAttribute("data-theme");
  return attr === "dark" || attr === "light" ? attr : readTheme();
};

const THEME_COLORS = { light: "#f5f7fa", dark: "#08101c" };

const apply = (theme, persist) => {
  const root = document.documentElement;
  if (root.getAttribute("data-theme") !== theme) root.setAttribute("data-theme", theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", THEME_COLORS[theme]);
  if (persist) {
    try { localStorage.setItem(KEY, theme); } catch { /* ignore */ }
  }
};

export const ThemeProvider = ({ children }) => {
  const [theme, setThemeState] = useState(currentTheme);

  // Follow external changes (ThemeToggle, other tabs, OS when user has no explicit choice).
  useEffect(() => {
    apply(theme, false);
    const mo = new MutationObserver(() => {
      const t = currentTheme();
      apply(t, false);
      setThemeState(t);
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    const onStorage = (e) => {
      if (e.key === KEY && (e.newValue === "light" || e.newValue === "dark")) apply(e.newValue, false);
    };
    window.addEventListener("storage", onStorage);

    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const onSystem = () => {
      let stored = null;
      try { stored = localStorage.getItem(KEY); } catch { /* ignore */ }
      if (!stored) apply(systemTheme(), false);
    };
    mq?.addEventListener?.("change", onSystem);

    return () => {
      mo.disconnect();
      window.removeEventListener("storage", onStorage);
      mq?.removeEventListener?.("change", onSystem);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setTheme = useCallback((t) => apply(t === "dark" ? "dark" : "light", true), []);
  const toggleTheme = useCallback(() => apply(currentTheme() === "dark" ? "light" : "dark", true), []);

  const value = useMemo(() => ({ theme, setTheme, toggleTheme, isDark: theme === "dark" }), [theme, setTheme, toggleTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within a ThemeProvider");
  return context;
};
