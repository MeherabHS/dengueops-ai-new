import Link from "next/link";
import { PROJECT_TITLE, SECONDARY_NAV_LINKS } from "@/lib/constants";

export default function Footer() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 text-sm sm:px-6 md:grid-cols-[1fr_auto] lg:px-8">
        <div className="max-w-xl">
          <p className="font-semibold text-primary">{PROJECT_TITLE}</p>
          <p className="mt-1 text-secondary">
            Research prototype for governed dengue forecasting in Dhaka. Forecasts are advisory and need review by qualified
            public-health staff before any real-world use. Not for clinical decisions.
          </p>
        </div>
        <nav aria-label="Secondary navigation">
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            {SECONDARY_NAV_LINKS.map((link) => (
              <li key={link.href}><Link href={link.href} className="text-secondary hover:text-primary hover:underline">{link.label}</Link></li>
            ))}
          </ul>
        </nav>
        <p className="text-xs text-muted md:col-span-2">© {new Date().getFullYear()} {PROJECT_TITLE}. Research and educational use.</p>
      </div>
    </footer>
  );
}
