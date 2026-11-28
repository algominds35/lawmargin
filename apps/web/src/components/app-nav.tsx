"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const links = [
  { href: "/app", label: "Overview" },
  { href: "/app/settings/clio", label: "Clio" },
  { href: "/app/sync", label: "Sync" },
  { href: "/app/policy", label: "Policy" },
  { href: "/app/reports", label: "Reports" },
];

export function AppNav({ orgName }: { orgName?: string | null }) {
  const pathname = usePathname();
  return (
    <header className="border-b border-slate-200/80 bg-white/70 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
        <div className="flex items-center gap-6">
          <Link href="/app" className="font-serif text-xl font-semibold text-brand">
            LawMargin
          </Link>
          <nav className="hidden gap-1 md:flex">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100",
                  pathname === l.href && "bg-slate-100 font-medium text-slate-900",
                )}
              >
                {l.label}
              </Link>
            ))}
          </nav>
        </div>
        <p className="truncate text-sm text-slate-500">{orgName}</p>
      </div>
    </header>
  );
}
