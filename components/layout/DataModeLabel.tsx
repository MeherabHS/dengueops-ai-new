import StatusBadge from "@/components/ui/StatusBadge";

export type DataMode = "synthetic_benchmark" | "runtime_evidence" | "real_retrospective";

const LABELS: Record<DataMode, { label: string; variant: "info" | "warning" | "success"; detail: string }> = {
  synthetic_benchmark: {
    label: "Synthetic benchmark data",
    variant: "warning",
    detail: "Deterministic synthetic data bundled for demonstration. Not real surveillance and not current authority.",
  },
  runtime_evidence: {
    label: "Runtime evidence",
    variant: "info",
    detail: "Committed, hash-verified runtime evidence. Each result states whether its source is synthetic or real retrospective data.",
  },
  real_retrospective: {
    label: "Real retrospective DGHS data",
    variant: "success",
    detail: "Real retrospective surveillance for Dhaka Division, with the limitations stated in its scope record.",
  },
};

/** One consistent statement of where a page's data comes from. */
export default function DataModeLabel({ mode }: { mode: DataMode }) {
  const entry = LABELS[mode];
  return (
    <span className="inline-flex items-center gap-2" title={entry.detail}>
      <StatusBadge label={entry.label} variant={entry.variant} />
      <span className="sr-only">{entry.detail}</span>
    </span>
  );
}
