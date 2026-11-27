"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/** Collapsible section for the synthetic demonstration deployment, closed by default so the real forecast leads. */
export default function DemoSection({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section aria-labelledby="demo-heading" className="grid gap-5">
      <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="max-w-2xl">
          <h2 id="demo-heading" className="text-lg font-semibold text-primary">Demonstration deployment</h2>
          <p className="mt-1 text-sm text-secondary">
            A complete example of the operational dashboard, built on bundled synthetic data: forecast, model monitoring and
            hospital preparedness. Use it to see how the operational view works; it is not real surveillance.
          </p>
        </div>
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls="demo-content"
          className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-primary hover:bg-surface-muted">
          {open ? "Hide demonstration" : "Show demonstration"}
          <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
      </div>
      <div id="demo-content" hidden={!open} className={open ? "panel-in grid gap-8" : undefined}>{children}</div>
    </section>
  );
}
