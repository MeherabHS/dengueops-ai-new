"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

type Theme = "system" | "light" | "dark";
const KEY = "dengueops-theme";
const NEXT: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };
const LABEL: Record<Theme, string> = { system: "System theme", light: "Light theme", dark: "Dark theme" };

function apply(theme: Theme) {
  const root = document.documentElement;
  if (theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);
}

/** Cycles system → light → dark. The choice is a per-browser convenience; the page renders correctly without it. */
export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const stored = localStorage.getItem(KEY);
        if (stored === "light" || stored === "dark") setTheme(stored);
      } catch {
        // Storage unavailable: keep the system theme.
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  const choose = () => {
    const next = NEXT[theme];
    setTheme(next);
    apply(next);
    try {
      if (next === "system") localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, next);
    } catch {
      // Storage unavailable: the choice lasts for this page view.
    }
  };
  const Icon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;
  return (
    <button type="button" onClick={choose} title={`${LABEL[theme]} (click to change)`} aria-label={`${LABEL[theme]}. Change theme`}
      className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border text-secondary hover:bg-surface-muted hover:text-primary">
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

export const THEME_BOOT_SCRIPT = `try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;
