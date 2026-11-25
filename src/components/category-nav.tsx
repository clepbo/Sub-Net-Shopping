"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, LayoutGrid } from "lucide-react";
import { cx } from "./ui";

type NavCategory = { slug: string; name: string; children: { slug: string }[] };

/** The desktop category bar, with the category you're browsing highlighted. */
export function CategoryNav({ categories }: { categories: NavCategory[] }) {
  const pathname = usePathname();
  const slug = pathname.match(/^\/categories\/([^/]+)/)?.[1];
  // A subcategory lights up its parent in the bar.
  const active = slug ? categories.find((c) => c.slug === slug || c.children.some((s) => s.slug === slug))?.slug : undefined;
  const allActive = pathname === "/categories";
  const activeRef = useRef<HTMLAnchorElement>(null);

  // Bring the highlighted category into view when the bar scrolls sideways.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [active]);

  return (
    <nav className="hidden bg-brand-800 lg:block" aria-label="Categories">
      <ul className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 text-sm [scrollbar-width:thin]">
        <li>
          <Link
            href="/categories"
            aria-current={allActive ? "page" : undefined}
            className={cx(
              "flex items-center gap-1.5 border-b-[3px] py-2 pr-3 font-bold whitespace-nowrap",
              allActive ? "border-accent-400 text-white" : "border-transparent text-accent-400 hover:text-white",
            )}
          >
            <LayoutGrid className="h-4 w-4" aria-hidden /> All categories <ChevronDown className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </li>
        {categories.map((c) => {
          const on = c.slug === active;
          return (
            <li key={c.slug}>
              <Link
                ref={on ? activeRef : undefined}
                href={`/categories/${c.slug}`}
                aria-current={on ? "page" : undefined}
                className={cx(
                  "block border-b-[3px] px-3 py-2 whitespace-nowrap transition-colors",
                  on ? "border-accent-400 bg-brand-950/40 font-bold text-white" : "border-transparent text-brand-100 hover:bg-brand-700 hover:text-white",
                )}
              >
                {c.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
