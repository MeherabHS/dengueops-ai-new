"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { clsx } from "clsx";
import { NAV_LINKS, PUBLIC_NAV_LINKS } from "@/lib/constants";
import ThemeToggle from "./ThemeToggle";

function isActive(pathname: string, href: string) {
  return pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
}

export default function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  useEffect(() => {
    let active = true;
    fetch("/api/auth/sign-in", { cache: "no-store" })
      .then((response) => response.json())
      .then((value: { authenticated?: boolean }) => { if (active) setAuthenticated(value.authenticated === true); })
      .catch(() => { if (active) setAuthenticated(false); });
    return () => { active = false; };
  }, [pathname]);
  const links = authenticated ? NAV_LINKS : PUBLIC_NAV_LINKS;
  async function signOut() {
    await fetch("/api/auth/sign-out", { method: "POST" });
    window.location.assign("/dashboard");
  }
  const account = authenticated
    ? <button type="button" onClick={signOut} className="h-9 rounded-md border border-border px-3 text-sm font-medium text-secondary hover:bg-surface-muted hover:text-primary">Sign out</button>
    : <Link href="/sign-in" className="inline-flex h-9 items-center rounded-md bg-accent px-3 text-sm font-semibold text-on-accent hover:bg-accent-strong">Sign in</Link>;

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-surface/80 backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2 rounded-md" aria-label="DengueOps AI home">
          <Image src="/logo-mark-64.png" alt="" width={30} height={30} priority className="h-[30px] w-[30px]" />
          <span className="flex items-center gap-1.5 text-base font-semibold tracking-tight text-primary">
            DengueOps<span className="brand-badge rounded-md px-1.5 py-px text-[0.8rem] font-bold leading-5">AI</span>
          </span>
          <span className="hidden border-l border-border pl-2 text-sm text-muted sm:inline">Dhaka</span>
        </Link>
        <nav aria-label="Primary navigation" className="hidden h-full items-stretch gap-1 md:flex">
          {links.map((link) => {
            const active = isActive(pathname, link.href);
            return (
              <Link key={link.href} href={link.href} aria-current={active ? "page" : undefined}
                className={clsx("flex items-center border-b-2 px-3 text-sm font-medium transition-colors",
                  active ? "border-accent text-primary" : "border-transparent text-secondary hover:text-primary")}>
                {link.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto hidden items-center gap-2 md:flex">
          <span className="hidden text-xs text-muted lg:inline">Research prototype</span>
          <ThemeToggle />
          {account}
        </div>
        <div className="ml-auto flex items-center gap-2 md:hidden">
          <ThemeToggle />
          <button type="button" className="inline-flex h-9 w-9 items-center justify-center rounded-md text-secondary hover:bg-surface-muted"
            onClick={() => setMobileOpen((open) => !open)} aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileOpen} aria-controls="mobile-primary-navigation">
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {mobileOpen ? (
        <div id="mobile-primary-navigation" className="border-t border-border bg-surface px-4 pb-4 md:hidden">
          <nav aria-label="Mobile primary navigation" className="flex flex-col pt-2">
            {links.map((link) => {
              const active = isActive(pathname, link.href);
              return (
                <Link key={link.href} href={link.href} aria-current={active ? "page" : undefined} onClick={() => setMobileOpen(false)}
                  className={clsx("border-l-2 px-3 py-2.5 text-sm font-medium", active ? "border-accent text-primary" : "border-transparent text-secondary")}>
                  {link.label}
                </Link>
              );
            })}
          </nav>
          <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
            <span className="text-xs text-muted">Research prototype</span>
            {account}
          </div>
        </div>
      ) : null}
    </header>
  );
}
