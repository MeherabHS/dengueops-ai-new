import type { ReactNode } from "react";

/** Plain page header used on every page: title, one-line description, optional actions. */
export default function PageHeader({ title, description, actions, note }: { title: string; description?: ReactNode; actions?: ReactNode; note?: ReactNode }) {
  return (
    <header className="mb-8 border-b border-border pb-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-3xl">
          <h1 className="text-2xl font-semibold text-primary sm:text-3xl">{title}</h1>
          {description ? <p className="mt-2 text-secondary">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      {note ? <div className="mt-4 text-sm text-secondary">{note}</div> : null}
    </header>
  );
}

/** Notice shown on archived workflows kept for reproducibility of earlier records. */
export function ArchivedNotice({ children }: { children?: ReactNode }) {
  return (
    <div role="note" className="mb-6 rounded-md border border-border bg-surface-muted p-4 text-sm text-secondary">
      <p className="font-semibold text-primary">Archived workflow</p>
      <p className="mt-1">{children ?? "Kept so earlier records stay reproducible. New work uses the Forecasting workflow."}</p>
    </div>
  );
}
