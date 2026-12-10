/* eslint-disable @next/next/no-img-element -- store photos are uploaded at runtime */
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, ArrowRight, Bike, CheckCircle2, Circle, ClipboardList, ExternalLink, Package, ShoppingBag, Store } from "lucide-react";
import { availabilityOf, requireMerchantStore } from "@/lib/supermarkets";
import { inventoryCounts } from "@/lib/merchant-products";
import { orderCounts } from "@/lib/merchant-orders";
import { unsettledSummary } from "@/lib/settlements";
import { ordersToHandle, stockAlerts, storeSalesByDay } from "@/lib/dashboards";
import { statusLabel } from "@/lib/order-rules";
import { formatNaira } from "@/lib/money";
import { formatClock, formatInstant, lagosClock } from "@/lib/time";
import { describePickupTime } from "@/lib/pickup-slots";
import { ApprovalBadge, ApprovalNotice } from "@/components/approval";
import { ServiceBadges, StoreStateBadge } from "@/components/store-status";
import { ClosureControl, PauseControl } from "@/components/forms/merchant-controls";
import { StockStepper } from "@/components/forms/stock-forms";
import { OrderStatusBadge } from "@/components/order-ui";
import { Card, LinkButton, Notice, Page, SectionTitle, StatTile, cx } from "@/components/ui";
import { WelcomePanel } from "@/components/welcome-panel";
import { PushToggle } from "@/components/push-toggle";
import { vapidPublicKey } from "@/lib/push";

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default async function MerchantDashboard({ searchParams }: { searchParams: Promise<{ welcome?: string; manager?: string }> }) {
  const { store, staffRole } = await requireMerchantStore();
  const manager = staffRole === "MANAGER";
  // Newly approved: opening hours come first.
  if (manager && store.status === "APPROVED" && !store.onboardedAt) redirect("/merchant/setup");
  const { welcome, manager: managerOnlyHit } = await searchParams;
  const now = new Date();
  const a = availabilityOf(store, now);
  const active = (d: Date | null) => (d && d > now ? formatInstant(d) : null);
  const editable = manager && store.status !== "SUSPENDED";
  const manual = store.inventoryMode === "MANUAL";

  const [counts, orders, queue, alerts, sales, wallet] = await Promise.all([
    inventoryCounts(store.id),
    orderCounts(store.id),
    ordersToHandle(store.id),
    stockAlerts(store.id),
    storeSalesByDay(store.id, 7, now),
    manager ? unsettledSummary(store.id) : Promise.resolve(null),
  ]);
  const today = sales[sales.length - 1];
  const week = sales.reduce((n, d) => n + d.kobo, 0);
  const peak = Math.max(1, ...sales.map((d) => d.kobo));
  const todayHours = store.hours.find((h) => h.dayOfWeek === lagosClock(now).dayOfWeek);

  const checklist: [string, boolean, string][] = [
    ["Add a store-front photo", Boolean(store.storefrontUrl), "/merchant/profile"],
    ["Add your logo", Boolean(store.logoUrl), "/merchant/profile"],
    ["Pin your store on the map", store.latitude !== null && store.longitude !== null, "/merchant/profile"],
    ["Set opening and delivery hours", store.hours.some((h) => h.isOpen), "/merchant/hours"],
    ["Add your products", counts.total > 0, "/merchant/products/new"],
    ["Add your bank account for payouts", Boolean(store.bankAccountNumber), "/merchant/profile#bank"],
  ];
  const setupLeft = checklist.filter(([, done]) => !done).length;

  return (
    <Page>
      {/* Store header */}
      <div className="overflow-hidden rounded-2xl bg-brand-950 text-white shadow-md">
        {store.storefrontUrl && <img src={store.storefrontUrl} alt="" className="h-24 w-full object-cover opacity-60 sm:h-32" />}
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="text-[10px] font-bold tracking-wider text-accent-400 uppercase">Merchant portal</p>
            <h1 className="truncate text-xl font-black">{store.name}</h1>
            <p className="truncate text-xs text-gray-300">
              {todayHours?.isOpen && todayHours.opensAt && todayHours.closesAt
                ? `Today ${formatClock(todayHours.opensAt)} – ${formatClock(todayHours.closesAt)}`
                : "Closed today"}
              {" · "}
              {store.deliveryEnabled ? "Delivery on" : "Delivery off"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StoreStateBadge availability={a} />
            <ApprovalBadge status={store.status} />
          </div>
        </div>
      </div>

      {managerOnlyHit && (
        <Notice tone="yellow" title="That page is for store managers">
          Ask your manager if you need something changed there.
        </Notice>
      )}
      {welcome && store.status === "APPROVED" ? (
        <WelcomePanel
          title="You're live on SubNet"
          intro={`Your hours are saved. Customers can now find ${store.name}.`}
          steps={[
            {
              title: "Add your products",
              body: manual ? "Add them one by one with a photo, price and how many you have. No POS needed." : "Add them one by one or import a spreadsheet from your POS.",
              href: "/merchant/products/new",
            },
            { title: "Add your store-front photo and map pin", body: "Helps customers trust and find you.", href: "/merchant/profile" },
            { title: "Turn on order alerts", body: "Get a notification on this device whenever an order comes in." },
          ]}
        />
      ) : (
        <ApprovalNotice status={store.status} reason={store.statusReason} kind="supermarket" />
      )}

      {/* Today at a glance */}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <StatTile label="Sales today" value={formatNaira(today.kobo)} tone="green" hint={`${today.orders} order${today.orders === 1 ? "" : "s"} completed`} />
        <StatTile label="To handle" value={orders.PLACED + orders.CONFIRMED + orders.READY_FOR_PICKUP + orders.DELIVERY_FAILED} tone={orders.PLACED ? "yellow" : "gray"} hint={`${orders.PLACED} new`} />
        {wallet ? (
          <Link href="/merchant/earnings">
            <StatTile label="Paid tonight at 10 PM" value={formatNaira(Math.max(0, wallet.payableKobo))} tone="blue" hint="Your pending balance" />
          </Link>
        ) : (
          <StatTile label="Last 7 days" value={formatNaira(week)} tone="blue" />
        )}
        <Link href="/merchant/products?status=LOW_STOCK">
          <StatTile label="Low or out of stock" value={counts.lowStock + counts.outOfStock} tone={counts.lowStock + counts.outOfStock ? "red" : "gray"} hint={`of ${counts.total} products`} />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <div className="space-y-5">
          {/* Orders queue */}
          <Card className="space-y-3">
            <SectionTitle
              action={
                <Link href="/merchant/orders" className="text-xs font-bold text-brand-700">
                  All orders
                </Link>
              }
            >
              Orders to handle
            </SectionTitle>
            <PushToggle publicKey={vapidPublicKey()} />
            {queue.length === 0 ? (
              <p className="flex items-center gap-2 rounded-xl bg-gray-50 p-3 text-sm text-gray-600">
                <CheckCircle2 className="h-4 w-4 text-brand-600" aria-hidden /> All caught up. New orders appear here.
              </p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {queue.map((o) => (
                  <li key={o.id}>
                    <Link href={`/merchant/orders/${o.id}`} className="flex items-center gap-3 py-2.5 hover:bg-gray-50">
                      <span className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", o.fulfilment === "DELIVERY" ? "bg-sky-50 text-sky-700" : "bg-brand-50 text-brand-700")}>
                        {o.fulfilment === "DELIVERY" ? <Bike className="h-5 w-5" aria-hidden /> : <ShoppingBag className="h-5 w-5" aria-hidden />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold">
                          <span className="font-mono">{o.number}</span> · {o.customer.firstName} · {o._count.items} item{o._count.items === 1 ? "" : "s"}
                        </span>
                        <span className="block truncate text-xs text-gray-500">
                          {o.pickupAt ? `Pickup ${describePickupTime(o.pickupAt, now)}` : o.fulfilment === "DELIVERY" ? "Delivery" : "Pickup"}
                          {o.paymentMethod === "CASH_ON_DELIVERY" ? " · cash on delivery" : o.paymentMethod === "PAY_AT_STORE" ? " · pays at store" : " · paid online"}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <OrderStatusBadge status={o.status} fulfilment={o.fulfilment} />
                        <span className="text-xs font-bold tabular-nums">{formatNaira(o.totalKobo)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <Link href="/merchant/orders?tab=new" className="rounded-xl bg-amber-50 p-2 font-bold text-amber-900">
                {orders.PLACED} new
              </Link>
              <Link href="/merchant/orders?tab=preparing" className="rounded-xl bg-sky-50 p-2 font-bold text-sky-900">
                {orders.CONFIRMED} preparing
              </Link>
              <Link href="/merchant/orders?tab=ready" className="rounded-xl bg-brand-50 p-2 font-bold text-brand-900">
                {orders.READY_FOR_PICKUP} {statusLabel("READY_FOR_PICKUP", "PICKUP").toLowerCase()}
              </Link>
            </div>
          </Card>

          {/* Sales chart */}
          <Card className="space-y-3">
            <SectionTitle
              action={
                manager && (
                  <Link href="/merchant/earnings" className="text-xs font-bold text-brand-700">
                    Earnings
                  </Link>
                )
              }
            >
              Your sales, last 7 days
            </SectionTitle>
            <p className="text-2xl font-black text-brand-900">{formatNaira(week)}</p>
            <div className="flex h-32 items-end gap-2" role="img" aria-label="Sales per day for the last 7 days">
              {sales.map((d, i) => (
                <div key={d.start.toISOString()} className="flex flex-1 flex-col items-center gap-1">
                  <div
                    className={cx("w-full rounded-t-md", i === sales.length - 1 ? "bg-accent-400" : "bg-brand-600")}
                    style={{ height: `${Math.max(4, (d.kobo / peak) * 100)}%` }}
                    title={`${formatNaira(d.kobo)} · ${d.orders} orders`}
                  />
                  <span className="text-[10px] text-gray-500">{i === sales.length - 1 ? "Today" : DAY_SHORT[lagosClock(new Date(d.start.getTime() + 3600_000)).dayOfWeek]}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-500">Your share of completed orders (what you receive).</p>
          </Card>
        </div>

        <div className="space-y-5">
          {/* Stock */}
          <Card className="space-y-3">
            <SectionTitle
              action={
                <Link href="/merchant/products" className="text-xs font-bold text-brand-700">
                  Products
                </Link>
              }
            >
              Stock to watch
            </SectionTitle>
            {counts.total === 0 ? (
              <div className="space-y-2 text-sm text-gray-600">
                <p>{manual ? "Add your products with a price and how many you have; no POS needed." : "Add products or import them from your POS."}</p>
                <LinkButton href="/merchant/products/new" size="sm">
                  <Package className="h-4 w-4" aria-hidden /> Add a product
                </LinkButton>
              </div>
            ) : alerts.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-gray-600">
                <CheckCircle2 className="h-4 w-4 text-brand-600" aria-hidden /> Nothing running low.
              </p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {alerts.map((i) => (
                  <li key={i.id} className="flex items-center gap-2 py-2">
                    <AlertTriangle className={cx("h-4 w-4 shrink-0", i.availability === "OUT_OF_STOCK" ? "text-red-600" : "text-amber-600")} aria-hidden />
                    <Link href={`/merchant/products/${i.id}`} className="min-w-0 flex-1 truncate text-sm font-semibold hover:underline">
                      {i.product.name}
                    </Link>
                    {manual ? <StockStepper inventoryId={i.id} quantity={i.stockQuantity} name={i.product.name} /> : <span className="text-sm font-bold">{i.stockQuantity ?? 0}</span>}
                  </li>
                ))}
              </ul>
            )}
            {manual && counts.total > 0 && (
              <Link href="/merchant/products/stock" className="flex items-center gap-1.5 text-sm font-bold text-brand-700">
                <ClipboardList className="h-4 w-4" aria-hidden /> Do a quick stock count <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            )}
          </Card>

          {/* Live controls */}
          <Card className="space-y-3">
            <SectionTitle
              action={
                store.status === "APPROVED" && (
                  <Link href={`/stores/${store.id}`} className="flex items-center gap-1 text-xs font-bold text-brand-700">
                    View my store <ExternalLink className="h-3 w-3" aria-hidden />
                  </Link>
                )
              }
            >
              What customers see now
            </SectionTitle>
            <ServiceBadges availability={a} />
            {editable && (
              <div className="space-y-5 divide-y divide-gray-100 [&>*:not(:first-child)]:pt-5">
                <ClosureControl closed={store.temporarilyClosed} note={store.closureNote} />
                <PauseControl service="delivery" offered={store.deliveryEnabled} pausedUntilLabel={active(store.deliveryPausedUntil)} />
                <PauseControl service="pickup" offered={store.pickupEnabled} pausedUntilLabel={active(store.pickupPausedUntil)} />
              </div>
            )}
            {manager && (
              <Link href="/merchant/hours" className="flex items-center gap-1.5 text-sm font-bold text-brand-700">
                <Store className="h-4 w-4" aria-hidden /> Change opening and delivery hours <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            )}
          </Card>

          {/* Setup */}
          {manager && setupLeft > 0 && (
            <Card>
              <SectionTitle>
                Finish setting up ({checklist.length - setupLeft}/{checklist.length})
              </SectionTitle>
              <ul className="space-y-1">
                {checklist.map(([label, done, href]) => (
                  <li key={label}>
                    <Link href={href} className="flex items-center gap-2 rounded-xl px-1 py-1.5 text-sm hover:bg-gray-50">
                      {done ? <CheckCircle2 className="h-5 w-5 text-brand-600" aria-label="Done" /> : <Circle className="h-5 w-5 text-gray-300" aria-label="To do" />}
                      <span className={done ? "text-gray-500 line-through" : "font-medium text-gray-900"}>{label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </Page>
  );
}
