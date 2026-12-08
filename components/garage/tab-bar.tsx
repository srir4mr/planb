"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bike, Gauge, PlusCircle, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/garage/i18n/use-t";

const TABS = [
  { href: "/garage", key: "nav.home", icon: Gauge, match: (p: string) => p === "/garage" },
  { href: "/garage/bikes", key: "nav.bikes", icon: Bike, match: (p: string) => p.startsWith("/garage/bikes") },
  { href: "/garage/log", key: "nav.log", icon: PlusCircle, match: (p: string) => p.startsWith("/garage/log") },
  { href: "/garage/settings", key: "nav.settings", icon: Settings, match: (p: string) => p.startsWith("/garage/settings") || p.startsWith("/garage/upgrade") },
] as const;

export function TabBar() {
  const pathname = usePathname() ?? "";
  const { t } = useT();
  if (pathname.startsWith("/garage/onboarding") || pathname.startsWith("/garage/privacy")) return null;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border-hair bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
      <ul className="mx-auto flex max-w-md">
        {TABS.map(({ href, key, icon: Icon, match }) => {
          const active = match(pathname);
          return (
            <li key={href} className="flex-1">
              <Link href={href} className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium", active ? "text-accent" : "text-foreground-muted")}>
                <Icon className="h-5 w-5" />
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
