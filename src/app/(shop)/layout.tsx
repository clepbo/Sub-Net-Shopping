import { after } from "next/server";
import { runBackgroundJobsThrottled } from "@/lib/jobs";
import { getCurrentUser } from "@/lib/auth";
import { cartCount } from "@/lib/cart";
import { cartOwner } from "@/lib/cart-owner";
import { BottomNav } from "@/components/bottom-nav";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const [user, owner] = await Promise.all([getCurrentUser(), cartOwner()]);
  const inCart = owner && owner !== "not-a-shopper" ? await cartCount(owner) : 0;
  // Expires unpaid orders and sends pickup reminders, at most once a minute.
  after(runBackgroundJobsThrottled);
  return (
    <div className="flex min-h-dvh flex-col bg-gray-50">
      <SiteHeader />
      <main className="mx-auto w-full max-w-7xl flex-1 pb-6 lg:pb-0">{children}</main>
      <div className="pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0">
        <SiteFooter />
      </div>
      <BottomNav role={user && user.status === "ACTIVE" ? user.role : "GUEST"} badges={{ "/cart": inCart }} />
    </div>
  );
}
