"use client";

import { useEffect, useState, type ReactNode } from "react";
import SegmentedControl from "@/components/ui/SegmentedControl";

export type PageSection = { id: string; label: string; content: ReactNode };

/** Splits a long page into tabbed sections; the selected tab is kept in the URL hash so it can be linked. */
export default function PageTabs({ label, sections }: { label: string; sections: PageSection[] }) {
  const [active, setActive] = useState(sections[0]?.id ?? "");
  useEffect(() => {
    const timer = setTimeout(() => {
      const fromHash = window.location.hash.slice(1);
      if (sections.some((s) => s.id === fromHash)) setActive(fromHash);
    }, 0);
    return () => clearTimeout(timer);
  }, [sections]);
  const choose = (id: string) => {
    setActive(id);
    try { window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#${id}`); } catch { /* optional */ }
  };
  const current = sections.find((s) => s.id === active) ?? sections[0];
  return (
    <div className="grid gap-6">
      <div className="sticky top-16 z-10 min-w-0 max-w-full overflow-x-auto py-1">
        <SegmentedControl label={label} idPrefix="page" options={sections.map((s) => ({ value: s.id, label: s.label }))} value={current.id} onChange={choose} />
      </div>
      <div key={current.id} role="tabpanel" id={`page-panel-${current.id}`} aria-labelledby={`page-tab-${current.id}`} className="panel-in min-w-0">
        {current.content}
      </div>
    </div>
  );
}
