import { clsx } from "clsx";

type StatusVariant = "ok" | "warning" | "critical" | "neutral" | "info";

interface StatusPillProps {
  label: string;
  variant?: StatusVariant;
  size?: "sm" | "md";
  className?: string;
}

const dots: Record<StatusVariant, string> = {
  ok: "bg-success",
  warning: "bg-warning",
  critical: "bg-destructive",
  neutral: "bg-text-muted",
  info: "bg-accent",
};

/** Status as plain text with a small coloured dot (no capsule). */
export default function StatusPill({ label, variant = "neutral", size = "md", className }: StatusPillProps) {
  return (
    <span className={clsx("inline-flex items-center gap-1.5 font-medium text-primary", size === "sm" ? "text-xs" : "text-sm", className)}>
      <span className={clsx("shrink-0 rounded-full", size === "sm" ? "h-1.5 w-1.5" : "h-2 w-2", dots[variant])} aria-hidden="true" />
      {label}
    </span>
  );
}
