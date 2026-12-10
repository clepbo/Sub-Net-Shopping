"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV, isActive, type NavRole } from "./nav-config";
import { cx } from "./ui";

/**
 * Phone tab bar, styled like a native app's: the active tab gets a pill
 * behind its icon, and a badge can show counts (cart items, unread).
 * Hidden on desktop, where headers and sidebars take over.
 */
export function BottomNav({ role, badges }: { role: NavRole; badges?: Record<string, number> }) {
  const pathname = usePathname();
  const items = NAV[role].filter((i) => !i.desktopOnly);
  return (
    <nav
      className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white/95 shadow-[0_-4px_16px_rgba(0,0,0,0.05)] backdrop-blur lg:hidden print:hidden"
      aria-label="Main"
    >
      <ul className="mx-auto flex max-w-xl">
        {items.map((item) => {
          const active = isActive(pathname, item);
          const Icon = item.icon;
          const badge = badges?.[item.href] ?? 0;
          return (
            <li key={item.href} className="min-w-0 flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 pt-1.5 pb-1 text-[11px] font-semibold transition-colors",
                  active ? "text-brand-800" : "text-gray-500 active:text-gray-800",
                )}
              >
                <span className={cx("relative flex h-7 w-14 items-center justify-center rounded-full transition-colors", active && "bg-brand-100")}>
                  <Icon className={cx("h-5 w-5", active && "stroke-[2.5]")} aria-hidden />
                  {badge > 0 && (
                    <span className="absolute -top-1 right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-400 px-1 text-[10px] leading-none font-bold text-brand-950">
                      {badge > 99 ? "99+" : badge}
                      <span className="sr-only"> items</span>
                    </span>
                  )}
                </span>
                <span className="max-w-full truncate px-1">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
