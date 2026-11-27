import { clsx } from "clsx";
import type { ReactNode } from "react";

type Variant = "success" | "warning" | "destructive" | "info" | "neutral";
const dots: Record<Variant, string> = {
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
  info: "bg-accent",
  neutral: "bg-text-muted",
};

/** Status as plain text with a small coloured dot. The text always carries the meaning; colour only supports it. */
export default function StatusBadge({ label, children, variant = "neutral", className }: { label?: string; children?: ReactNode; variant?: Variant; className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-1.5 text-sm text-secondary", className)}>
      <span className={clsx("h-2 w-2 shrink-0 rounded-full", dots[variant])} aria-hidden="true" />
      {children ?? label}
    </span>
  );
}
