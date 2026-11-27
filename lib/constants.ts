import type { NavLink, ScenarioKey } from "./types";

export const PROJECT_TITLE = "DengueOps AI";
export const PROJECT_SUBTITLE =
  "Governed, evidence-bound dengue forecasting and preparedness research platform for Dhaka";
export const TARGET_CITY = "Dhaka";

// ─── Risk level palette ────────────────────────────────────────────────────
// Tailwind class strings (bg, text, border)
// ─── Scenario display ──────────────────────────────────────────────────────
export const SCENARIO_LABELS: Record<ScenarioKey, string> = {
  best_case: "Planning Low",
  expected_case: "Planning Base",
  worst_case: "Planning High",
};

export const SCENARIO_COLORS: Record<ScenarioKey, string> = {
  best_case: "#10b981",
  expected_case: "#0ea5e9",
  worst_case: "#ef4444",
};

// ─── Navigation ───────────────────────────────────────────────────────────
export const NAV_LINKS: NavLink[] = [
  { href: "/dashboard", label: "Overview" },
  { href: "/forecast", label: "Forecasting" },
  { href: "/validation", label: "Evidence" },
  { href: "/preparedness", label: "Preparedness" },
  { href: "/vector-surveillance", label: "Vector surveillance" },
];

export const PUBLIC_NAV_LINKS: NavLink[] = [
  { href: "/dashboard", label: "Overview" },
  { href: "/preparedness", label: "Preparedness" },
  { href: "/methodology", label: "Methodology" },
];

export const SECONDARY_NAV_LINKS: NavLink[] = [
  { href: "/methodology", label: "Methodology" },
  { href: "/tuning", label: "Tuning" },
  { href: "/assumptions", label: "Assumptions" },
  { href: "/ethics", label: "Ethics" },
  { href: "/about", label: "About" },
  { href: "/benchmark", label: "Synthetic benchmark" },
  { href: "/archive", label: "Archive" },
];

// ─── Chart / brand palette ─────────────────────────────────────────────────
export const BRAND = {
  navy: "var(--text-primary)",
  navyMid: "var(--navy-mid)",
  cyan: "var(--accent)",
  cyanLight: "var(--focus)",
  slate: "var(--text-secondary)",
  slateLight: "var(--surface-muted)",
  white: "var(--text-primary)",
  alertRed: "var(--destructive)",
  alertOrange: "var(--warning)",
  alertYellow: "var(--warning)",
  success: "var(--success)",
};

export const CHART_COLORS = {
  observed: "var(--chart-observed)",
  forecast: "var(--chart-forecast)",
  range: "var(--chart-range)",
  grid: "var(--border-subtle)",
  muted: "var(--text-secondary)",
};

// ─── SDH thresholds (days) ─────────────────────────────────────────────────
export const SDH_CRITICAL_THRESHOLD = 7;
export const SDH_WARNING_THRESHOLD = 14;

// ─── Bed-gap threshold ─────────────────────────────────────────────────────
export const BED_GAP_WARNING = 0;
