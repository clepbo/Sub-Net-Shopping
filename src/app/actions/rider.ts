"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRider } from "@/lib/riders";
import { acceptDelivery, activeAssignment, completeDelivery, failDelivery, markPickedUp, recordLocation, releaseDelivery } from "@/lib/deliveries";
import type { DeliveryFailure } from "@/lib/order-rules";
import { OrderError } from "@/lib/orders";
import { redirect } from "next/navigation";
import { logActivity } from "@/lib/activity";
import { deleteStoredFile, storeImage } from "@/lib/storage";
import { ensureVirtualAccount } from "@/lib/rider-wallet";
import { formValues, type ActionState } from "@/lib/action-state";
import { fieldErrors, vehicleDetails } from "@/lib/validation";

export async function setOnline(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user, rider } = await requireRider();
  const online = formData.get("online") === "true";
  // Only approved riders can take deliveries, so only they can go online.
  if (online && rider.status !== "APPROVED") return { error: "You can go online once your account is approved." };
  if (!online && (await activeAssignment(rider.id))) return { error: "Finish your current delivery before going offline." };
  await db.rider.update({
    where: { id: rider.id },
    data: { isOnline: online, ...(online ? { lastOnlineAt: new Date() } : {}) },
  });
  await logActivity({ actorId: user.id, action: online ? "rider.online" : "rider.offline", targetType: "rider", targetId: rider.id });
  revalidatePath("/rider");
  return { ok: online ? "You're online" : "You're offline" };
}

export async function updateVehicle(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user, rider } = await requireRider();
  const values = formValues(formData);
  if (rider.status === "SUSPENDED") return { error: "Your rider account is suspended.", values };
  const parsed = vehicleDetails.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  await db.rider.update({ where: { id: rider.id }, data: parsed.data });
  await logActivity({ actorId: user.id, action: "rider.vehicle_updated", targetType: "rider", targetId: rider.id });
  revalidatePath("/rider", "layout");
  return { ok: "Vehicle details saved", values };
}

async function riderStep(fn: () => Promise<unknown>, ok: string): Promise<ActionState> {
  try {
    await fn();
  } catch (err) {
    if (err instanceof OrderError) return { error: err.message };
    throw err;
  }
  revalidatePath("/rider", "layout");
  return { ok };
}

export async function acceptDeliveryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { rider } = await requireRider();
  let assignmentId: string;
  try {
    assignmentId = (await acceptDelivery(rider, String(formData.get("orderId") ?? ""))).id;
  } catch (err) {
    if (err instanceof OrderError) return { error: err.message };
    throw err;
  }
  revalidatePath("/rider", "layout");
  redirect(`/rider/deliveries/${assignmentId}`);
}

export async function releaseDeliveryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { rider } = await requireRider();
  const result = await riderStep(() => releaseDelivery(rider, String(formData.get("assignmentId") ?? "")), "Delivery handed back");
  if (result.error) return result;
  redirect("/rider");
}

export async function pickedUpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { rider } = await requireRider();
  return riderStep(() => markPickedUp(rider, String(formData.get("assignmentId") ?? "")), "Picked up. Head to the customer.");
}

export async function completeDeliveryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { rider } = await requireRider();
  return riderStep(
    () => completeDelivery(rider, String(formData.get("assignmentId") ?? ""), String(formData.get("pin") ?? "")),
    "Delivered! Your earning is now payable.",
  );
}

export async function failDeliveryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { rider } = await requireRider();
  const note = String(formData.get("note") ?? "").trim().slice(0, 300) || null;
  return riderStep(
    () => failDelivery(rider, String(formData.get("assignmentId") ?? ""), String(formData.get("reason") ?? "") as DeliveryFailure, note),
    "Reported. Take the order back to the store.",
  );
}

/** Called from the rider's phone every few seconds while online. */
export async function shareLocation(lat: number, lng: number) {
  const { rider } = await requireRider();
  if (rider.status !== "APPROVED" || !rider.isOnline) return;
  await recordLocation(rider, lat, lng);
}

/** Creates the rider's personal account number for paying in collected cash. */
export async function getVirtualAccountAction(): Promise<ActionState> {
  const { rider } = await requireRider();
  try {
    const r = await ensureVirtualAccount(rider.id);
    if (!r?.virtualAccountNumber) return { error: "Account numbers aren't available yet. Pay cash in at the SubNet office for now." };
  } catch (err) {
    console.error("virtual account failed", err);
    return { error: "We couldn't create your account number right now. Please try again later." };
  }
  revalidatePath("/rider", "layout");
  return { ok: "Your account number is ready" };
}

/** Uploads or replaces the rider's face or vehicle photo. */
export async function uploadRiderPhoto(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user, rider } = await requireRider();
  const field = formData.get("field") === "vehiclePhoto" ? "vehiclePhoto" : "photo";
  const file = formData.get(field);
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a photo to upload" };
  let url: string;
  try {
    url = (await storeImage(file, "riders")).url;
  } catch (err) {
    console.error("rider photo upload failed", err);
    return { error: err instanceof Error && !/ENOENT|EROFS|EACCES/.test(err.message) ? err.message : "We couldn't save that photo. Please try again." };
  }
  const column = field === "photo" ? "photoUrl" : "vehiclePhotoUrl";
  await db.rider.update({ where: { id: rider.id }, data: { [column]: url } });
  if (rider[column]) await deleteStoredFile(rider[column]!).catch(() => {});
  await logActivity({ actorId: user.id, action: `rider.${field}_updated`, targetType: "rider", targetId: rider.id });
  revalidatePath("/rider", "layout");
  return { ok: field === "photo" ? "Photo updated" : "Vehicle photo updated" };
}
