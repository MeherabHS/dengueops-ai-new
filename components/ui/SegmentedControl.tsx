"use client";

import { useRef } from "react";
import { clsx } from "clsx";

/** iOS-style segmented control used as an accessible tab list (arrow keys move between tabs). */
export default function SegmentedControl<T extends string>({ label, options, value, onChange, idPrefix }: {
  label: string; options: Array<{ value: T; label: string }>; value: T; onChange: (value: T) => void; idPrefix: string;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const index = options.findIndex((o) => o.value === value);
  const move = (next: number) => {
    const target = (next + options.length) % options.length;
    onChange(options[target].value);
    refs.current[target]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-[10px] bg-surface-muted p-0.5 ring-1 ring-border">
      {options.map((option, i) => {
        const selected = option.value === value;
        return (
          <button key={option.value} ref={(el) => { refs.current[i] = el; }} type="button" role="tab" id={`${idPrefix}-tab-${option.value}`}
            aria-selected={selected} aria-controls={`${idPrefix}-panel-${option.value}`} tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") { e.preventDefault(); move(index + 1); }
              if (e.key === "ArrowLeft") { e.preventDefault(); move(index - 1); }
            }}
            className={clsx("whitespace-nowrap rounded-[8px] px-3.5 py-1.5 text-sm font-medium transition-all duration-200",
              selected ? "bg-surface text-primary shadow-sm ring-1 ring-border" : "text-secondary hover:text-primary")}>
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
