import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";

export const metadata = { title: "Archive" };

const ITEMS = [
  { href: "/archive/assessment", title: "Classic model assessment", text: "The earlier assessment, decision and assignment workflow. Its records stay reproducible." },
  { href: "/archive/evidence", title: "Classic evidence", text: "Model assignment, classic assessments, outcome monitoring and degradation evidence from the earlier workflow." },
  { href: "/forecast/run", title: "Operational quick forecast", text: "One-run forecasts with the assigned model of the synthetic demonstration deployment." },
  { href: "/benchmark", title: "Synthetic benchmark", text: "Deterministic synthetic benchmark used to develop and test the pipeline. Not real-world evidence." },
];

export default function ArchivePage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Archive" description="Earlier workflows and synthetic demonstrations, kept so that past records stay reproducible. New work uses Forecasting." />
      <ul className="grid gap-3">
        {ITEMS.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="block rounded-md border border-border bg-surface p-5 hover:border-border-strong">
              <p className="font-semibold text-accent">{item.title}</p>
              <p className="mt-1 text-sm text-secondary">{item.text}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
