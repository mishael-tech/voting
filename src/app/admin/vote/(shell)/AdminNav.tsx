"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/Icon";
import { cn } from "@/components/ui";

const TABS: { href: string; label: string; icon: IconName }[] = [
  { href: "/admin/vote", label: "Overview", icon: "home" },
  { href: "/admin/vote/categories", label: "Categories", icon: "list" },
  { href: "/admin/vote/codes", label: "Codes", icon: "ticket" },
  { href: "/admin/vote/results", label: "Results", icon: "chart" },
  { href: "/admin/vote/settings", label: "Settings", icon: "cog" },
];

function isActive(path: string, href: string) {
  return href === "/admin/vote" ? path === href : path.startsWith(href);
}

export function SideNav() {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="space-y-1">
      {TABS.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={isActive(path, t.href) ? "page" : undefined}
          className={cn(
            "flex min-h-11 items-center gap-3 rounded-xl px-3 font-semibold",
            isActive(path, t.href) ? "bg-accent text-accent-ink" : "text-fg hover:bg-surface-2",
          )}
        >
          <Icon name={t.icon} />
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function BottomTabs() {
  const path = usePathname();
  return (
    <nav
      aria-label="Admin"
      className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur md:hidden"
    >
      <ul className="grid grid-cols-5">
        {TABS.map((t) => {
          const active = isActive(path, t.href);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold",
                  active ? "text-ring" : "text-muted",
                )}
              >
                <Icon name={t.icon} className={cn("h-6 w-6", active && "stroke-[2.5]")} />
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
