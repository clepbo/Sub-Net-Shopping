import type { Metadata } from "next";
import { requireRider } from "@/lib/riders";
import { RiderPhotoForm, VehicleForm } from "@/components/forms/rider-forms";
import { Card, Page, PageTitle } from "@/components/ui";

export const metadata: Metadata = { title: "Vehicle" };

export default async function RiderVehiclePage() {
  const { rider } = await requireRider();
  return (
    <Page>
      <PageTitle eyebrow="Rider" title="Profile & vehicle" subtitle="Your photo and vehicle. Deliveries are matched to the vehicle you ride." />
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <RiderPhotoForm field="photo" current={rider.photoUrl} />
        </Card>
        <Card>
          <RiderPhotoForm field="vehiclePhoto" current={rider.vehiclePhotoUrl} />
        </Card>
      </div>
      <Card>
        <VehicleForm
          disabled={rider.status === "SUSPENDED"}
          vehicle={{
            vehicleType: rider.vehicleType,
            plateNumber: rider.plateNumber,
            vehicleMake: rider.vehicleMake,
            vehicleColor: rider.vehicleColor,
            driversLicense: rider.driversLicense,
          }}
        />
      </Card>
    </Page>
  );
}
