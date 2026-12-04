import Link from "next/link";
import { ArrowRight, MapPin, Package } from "lucide-react";
import { requireRider, VEHICLE_LABEL } from "@/lib/riders";
import { activeAssignment, availableDeliveries } from "@/lib/deliveries";
import { riderEarningsSummary } from "@/lib/rider-payouts";
import { VEHICLE_NAME } from "@/lib/delivery-rules";
import { formatNaira } from "@/lib/money";
import { ApprovalBadge, ApprovalNotice } from "@/components/approval";
import { AcceptButton, LocationSharer } from "@/components/forms/rider-delivery-forms";
import { OnlineToggle } from "@/components/forms/rider-forms";
import { Card, EmptyState, LinkButton, Page, SectionTitle, StatTile, cx } from "@/components/ui";
import { RiderPhoto } from "@/components/rider-photo";
import { riderActivity } from "@/lib/dashboards";
import { cashLimitKobo } from "@/lib/rider-wallet";
import { formatDateTime } from "@/lib/time";
import { WelcomePanel } from "@/components/welcome-panel";
import { PushToggle } from "@/components/push-toggle";
import { vapidPublicKey } from "@/lib/push";

export default async function RiderDashboard({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const { user, rider } = await requireRider();
  const { welcome } = await searchParams;
  const working = rider.status === "APPROVED" && rider.isOnline;
  const [active, jobs, earnings, activity, limitKobo] = await Promise.all([
    activeAssignment(rider.id),
    working ? availableDeliveries(rider) : Promise.resolve([]),
    riderEarningsSummary(rider.id),
    riderActivity(rider.id),
    cashLimitKobo(),
  ]);
  const owed = Math.max(0, -rider.walletBalanceKobo);

  return (
    <Page>
      <div className="flex items-center gap-3 rounded-2xl bg-brand-900 p-4 text-white shadow-md">
        <RiderPhoto url={rider.photoUrl} name={user.firstName} />
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold tracking-wider text-accent-400 uppercase">SubNet rider</p>
          <h1 className="truncate text-lg font-black">
            {user.firstName} {user.lastName}
          </h1>
          <p className="text-xs text-brand-200">
            {VEHICLE_LABEL[rider.vehicleType]} · {rider.plateNumber}
          </p>
        </div>
        <ApprovalBadge status={rider.status} />
      </div>

      {welcome && rider.status === "PENDING" ? (
        <WelcomePanel
          title="Registration received — your rider account is ready"
          intro="You're signed in. Here's what happens next."
          steps={[
            { title: "We review your details", body: "We check you and your vehicle. You'll get a notification here once you're approved." },
            { title: "Go online", body: "After approval, switch to online whenever you're ready to work." },
            { title: "Accept deliveries", body: "Jobs your vehicle can carry appear here with what you'll earn. Tap to accept." },
          ]}
        />
      ) : (
        <ApprovalNotice status={rider.status} reason={rider.statusReason} kind="rider" />
      )}

      {!rider.photoUrl && (
        <Link href="/rider/vehicle" className="block rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
          <span className="font-bold">Add your photo.</span> Stores check it before handing over orders →
        </Link>
      )}

      <Card className={cx("space-y-2", rider.isOnline ? "border-brand-500 ring-1 ring-brand-500" : "")}>
        <OnlineToggle online={rider.isOnline} canGoOnline={rider.status === "APPROVED"} />
        {working && <LocationSharer />}
        {rider.status === "APPROVED" && <PushToggle publicKey={vapidPublicKey()} />}
      </Card>

      {rider.cashBlockedAt && (
        <Link href="/rider/wallet" className="block rounded-2xl bg-red-600 p-4 text-white">
          <p className="font-extrabold">Account paused: pay in your collected cash</p>
          <p className="text-sm text-red-100">
            You&apos;re holding {formatNaira(-rider.walletBalanceKobo)}. Transfer it to your SubNet account to take deliveries again →
          </p>
        </Link>
      )}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <StatTile label="Earned today" value={formatNaira(activity.todayKobo)} tone="green" hint={`${activity.todayCount} deliver${activity.todayCount === 1 ? "y" : "ies"}`} />
        <StatTile label="This week" value={formatNaira(activity.weekKobo)} tone="blue" hint={`${activity.weekCount} deliveries`} />
        <Link href="/rider/earnings">
          <StatTile label="Waiting to be paid" value={formatNaira(earnings.eligibleKobo)} hint={earnings.pendingKobo ? `+ ${formatNaira(earnings.pendingKobo)} in progress` : "Your next payout"} />
        </Link>
        <Link href="/rider/wallet">
          <StatTile label="Cash you hold" value={formatNaira(owed)} tone={rider.cashBlockedAt ? "red" : owed ? "yellow" : "gray"} hint={`Limit ${formatNaira(limitKobo)}`} />
        </Link>
      </div>
      {owed > 0 && (
        <div className="h-2 overflow-hidden rounded-full bg-gray-200" role="img" aria-label={`Holding ${Math.round((owed / Math.max(1, limitKobo)) * 100)}% of your cash limit`}>
          <div className={cx("h-full rounded-full", owed >= limitKobo ? "bg-red-600" : owed >= limitKobo * 0.75 ? "bg-amber-500" : "bg-brand-600")} style={{ width: `${Math.min(100, (owed / Math.max(1, limitKobo)) * 100)}%` }} />
        </div>
      )}

      {active && (
        <Link href={`/rider/deliveries/${active.id}`} className="flex items-center justify-between gap-3 rounded-2xl bg-accent-400 p-4 text-brand-950">
          <span>
            <span className="block text-xs font-bold uppercase">Current delivery</span>
            <span className="block font-mono text-lg font-black">{active.order.number}</span>
            <span className="text-sm">{active.status === "ASSIGNED"
                ? `Collect from ${active.order.supermarket.name}`
                : active.status === "FAILED"
                  ? `Return it to ${active.order.supermarket.name}`
                  : `Deliver to ${active.order.deliveryAddress}`}</span>
          </span>
          <ArrowRight className="h-6 w-6 shrink-0" aria-hidden />
        </Link>
      )}

      {working && !active && (
        <section>
          <SectionTitle>Deliveries you can take</SectionTitle>
          {jobs.length === 0 ? (
            <EmptyState icon={<Package className="h-8 w-8" />} title="No deliveries waiting">
              We&apos;ll notify you when a supermarket confirms a delivery your vehicle can carry.
            </EmptyState>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {jobs.map(({ order: o, earningKobo, toStoreKm }) => (
                <li key={o.id}>
                  <Card className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold">{o.supermarket.name}</p>
                        <p className="flex items-center gap-1 text-xs text-gray-500">
                          <MapPin className="h-3.5 w-3.5" aria-hidden /> {o.supermarket.area ?? o.supermarket.address}
                          {toStoreKm !== null && ` · ${toStoreKm} km from you`}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-lg font-black text-brand-800">{formatNaira(earningKobo)}</p>
                        <p className="text-[11px] text-gray-500">you earn</p>
                      </div>
                    </div>
                    <p className="text-sm text-gray-600">
                      {o.deliveryDistanceKm} km to the customer · {o._count.items} item{o._count.items === 1 ? "" : "s"} · {VEHICLE_NAME[o.requiredVehicle ?? "MOTORCYCLE"]}
                      {o.status === "READY_FOR_PICKUP" ? " · packed and ready" : " · being packed"}
                    </p>
                    {o.paymentMethod === "CASH_ON_DELIVERY" && (
                      <p className="rounded-lg bg-amber-50 px-2 py-1 text-xs font-bold text-amber-900">Cash order: collect {formatNaira(o.totalKobo)} from the customer</p>
                    )}
                    <AcceptButton orderId={o.id} />
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {activity.recent.length > 0 && (
        <Card className="space-y-2">
          <SectionTitle>Recent deliveries</SectionTitle>
          <ul className="divide-y divide-gray-100">
            {activity.recent.map((j) => (
              <li key={j.id}>
                <Link href={`/rider/deliveries/${j.id}`} className="flex items-center gap-3 py-2 text-sm hover:bg-gray-50">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">
                      <span className="font-mono">{j.order.number}</span> · {j.order.supermarket.name}
                    </span>
                    <span className="block truncate text-xs text-gray-500">
                      {formatDateTime(j.deliveredAt ?? j.assignedAt)}
                      {j.order.paymentMethod === "CASH_ON_DELIVERY" ? " · cash order" : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className={cx("block font-bold tabular-nums", j.earningStatus === "VOID" ? "text-gray-400 line-through" : "text-brand-800")}>{formatNaira(j.riderEarningKobo)}</span>
                    <span className="text-[11px] text-gray-500">{j.status === "DELIVERED" ? "Delivered" : j.status === "FAILED" ? "Returned" : "Cancelled"}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        <LinkButton href="/rider/wallet" variant="secondary" size="sm">
          Cash wallet
        </LinkButton>
        <LinkButton href="/rider/earnings" variant="secondary" size="sm">
          Earnings &amp; payouts
        </LinkButton>
        <LinkButton href="/rider/vehicle" variant="secondary" size="sm">
          Profile &amp; vehicle
        </LinkButton>
      </div>
    </Page>
  );
}
