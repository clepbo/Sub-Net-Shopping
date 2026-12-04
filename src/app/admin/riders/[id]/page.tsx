import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { VEHICLE_LABEL } from "@/lib/riders";
import { formatNigerianPhone } from "@/lib/phone";
import { formatDateTime } from "@/lib/time";
import { ApprovalBadge } from "@/components/approval";
import { DecisionForm } from "@/components/forms/admin-forms";
import { Card, DefinitionList, Notice, Page, SectionTitle } from "@/components/ui";
import { RiderPhoto } from "@/components/rider-photo";
import { RecordRemittanceForm } from "@/components/forms/wallet-forms";
import { formatNaira } from "@/lib/money";

export const metadata: Metadata = { title: "Rider" };

export default async function AdminRiderDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("ADMIN");
  const rider = await db.rider.findUnique({
    where: { id: (await params).id },
    include: { user: true, walletEntries: { orderBy: { createdAt: "desc" }, take: 20 } },
  });
  if (!rider) notFound();

  return (
    <Page>
      <div className="flex items-center gap-4">
        <RiderPhoto url={rider.photoUrl} name={rider.user.firstName} size="lg" />
        <div className="space-y-1">
          <h1 className="text-xl font-extrabold">
            {rider.user.firstName} {rider.user.lastName}
          </h1>
          <ApprovalBadge status={rider.status} />
        </div>
      </div>
      {rider.vehiclePhotoUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- uploaded at runtime
        <img src={rider.vehiclePhotoUrl} alt="Vehicle" className="h-48 w-full rounded-2xl object-cover sm:w-96" />
      )}
      {rider.statusReason && (
        <Notice tone="red" title="Reason on record">
          {rider.statusReason}
        </Notice>
      )}
      <Card>
        <SectionTitle>Decision</SectionTitle>
        <DecisionForm kind="rider" id={rider.id} status={rider.status} />
      </Card>
      <Card>
        <SectionTitle>Rider</SectionTitle>
        <DefinitionList
          items={[
            ["Phone", <a key="p" href={`tel:${rider.user.phone}`} className="underline">{formatNigerianPhone(rider.user.phone)}</a>],
            ["Email", rider.user.email],
            ["Account", rider.user.status === "ACTIVE" ? "Active" : "Suspended"],
            ["Online", rider.isOnline ? "Yes" : "No"],
            ["Registered", formatDateTime(rider.createdAt)],
            ["Approved", rider.approvedAt ? formatDateTime(rider.approvedAt) : null],
          ]}
        />
      </Card>
      <Card className="space-y-3">
        <SectionTitle>Cash wallet</SectionTitle>
        <DefinitionList
          items={[
            ["Cash owed", formatNaira(Math.max(0, -rider.walletBalanceKobo))],
            ["Status", rider.cashBlockedAt ? `Paused since ${formatDateTime(rider.cashBlockedAt)}` : "Can take jobs"],
            ["Virtual account", rider.virtualAccountNumber ? `${rider.virtualAccountNumber} · ${rider.virtualAccountBank}` : "Not created"],
            ["Payout bank", rider.bankAccountNumber ? `${rider.bankName} ••••${rider.bankAccountNumber.slice(-4)} · ${rider.bankAccountName}` : "Not added"],
          ]}
        />
        {rider.walletEntries.length > 0 && (
          <ul className="divide-y divide-gray-100 text-sm">
            {rider.walletEntries.map((e) => (
              <li key={e.id} className="flex justify-between gap-2 py-1.5">
                <span className="min-w-0 truncate">
                  {e.note ?? e.type} <span className="text-xs text-gray-500">· {formatDateTime(e.createdAt)}</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">
                  {e.amountKobo < 0 ? "−" : "+"}
                  {formatNaira(Math.abs(e.amountKobo))}
                </span>
              </li>
            ))}
          </ul>
        )}
        <RecordRemittanceForm riderId={rider.id} />
      </Card>
      <Card>
        <SectionTitle>Vehicle</SectionTitle>
        <DefinitionList
          items={[
            ["Type", VEHICLE_LABEL[rider.vehicleType]],
            ["Plate number", rider.plateNumber],
            ["Make / model", rider.vehicleMake],
            ["Colour", rider.vehicleColor],
            ["Driver's licence", rider.driversLicense],
          ]}
        />
      </Card>
    </Page>
  );
}
