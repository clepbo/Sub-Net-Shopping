import Link from "next/link";
import { LogoMark } from "./logo";

const COLUMNS: { title: string; links: [string, string][] }[] = [
  { title: "Shop", links: [["Supermarkets", "/"], ["All categories", "/categories"], ["All products", "/products"], ["Search", "/search"]] },
  { title: "Supermarkets", links: [["Sell on SubNet", "/register/supermarket"], ["Merchant sign in", "/login"]] },
  { title: "Riders", links: [["Deliver with SubNet", "/register/rider"], ["Rider sign in", "/login"]] },
  { title: "Help", links: [["Terms of Service", "/terms"], ["Privacy Policy", "/privacy"], ["Refund Policy", "/refunds"]] },
];

export function SiteFooter() {
  return (
    <footer className="mt-10 bg-brand-950 text-brand-100">
      {/* Phones: a short strip, like an app's about row */}
      <nav aria-label="Footer" className="flex flex-wrap justify-center gap-x-4 gap-y-1 px-4 pt-5 text-sm lg:hidden">
        {[["Sell on SubNet", "/register/supermarket"], ["Deliver with SubNet", "/register/rider"], ["Terms", "/terms"], ["Privacy", "/privacy"], ["Refunds", "/refunds"]].map(([label, href]) => (
          <Link key={href} href={href} className="inline-flex min-h-9 items-center hover:text-white">
            {label}
          </Link>
        ))}
      </nav>
      <div className="mx-auto hidden max-w-7xl gap-8 px-4 py-10 lg:grid lg:grid-cols-5">
        <div className="space-y-3">
          <Link href="/" className="flex items-center gap-2 text-white">
            <LogoMark className="h-8 w-8" />
            <span className="font-extrabold">
              SubNet <span className="text-accent-400">Shopping</span>
            </span>
          </Link>
          <p className="text-sm text-brand-200">Shop verified supermarkets across Benin City. Compare prices, see what&apos;s in stock and find the nearest store.</p>
        </div>
        {COLUMNS.map((col) => (
          <div key={col.title}>
            <h2 className="mb-3 text-xs font-bold tracking-wider text-white uppercase">{col.title}</h2>
            <ul className="space-y-2 text-sm">
              {col.links.map(([label, href]) => (
                <li key={label}>
                  <Link href={href} className="hover:text-white">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="border-t border-brand-900 px-4 py-4 text-center text-xs text-brand-300">
        © {new Date().getFullYear()} SubNet Shopping · Benin City, Edo State, Nigeria
      </p>
    </footer>
  );
}
