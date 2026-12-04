import "server-only";
import { deriveAvailability, listingStatusOf } from "./inventory";
import type { Prisma } from "@/generated/prisma/client";
import type { StockReason } from "@/generated/prisma/enums";

type Tx = Prisma.TransactionClient;

export class StockError extends Error {}

/** Takes `quantity` from tracked stock; false when stock isn't tracked. Throws if too little is left. */
export async function reserveStock(tx: Tx, inventoryId: string, quantity: number, name: string): Promise<boolean> {
  const listing = await tx.inventory.findUniqueOrThrow({ where: { id: inventoryId }, select: { stockQuantity: true } });
  if (listing.stockQuantity === null) return false;
  // Conditional decrement: two checkouts racing for the last items can't both succeed.
  const updated = await tx.inventory.updateMany({
    where: { id: inventoryId, stockQuantity: { gte: quantity } },
    data: { stockQuantity: { decrement: quantity } },
  });
  if (updated.count === 0) throw new StockError(`Not enough “${name}” left in stock`);
  const after = await refreshAvailability(tx, inventoryId);
  await tx.stockMovement.create({ data: { inventoryId, change: -quantity, quantityAfter: after ?? 0, reason: "ONLINE_ORDER" } });
  return true;
}

export async function releaseStock(tx: Tx, inventoryId: string | null, quantity: number) {
  if (!inventoryId || quantity <= 0) return;
  const updated = await tx.inventory.updateMany({
    where: { id: inventoryId, stockQuantity: { not: null } },
    data: { stockQuantity: { increment: quantity } },
  });
  if (updated.count) {
    const after = await refreshAvailability(tx, inventoryId);
    await tx.stockMovement.create({ data: { inventoryId, change: quantity, quantityAfter: after ?? 0, reason: "ORDER_RETURNED" } });
  }
}

export const STOCK_REASON_LABEL: Record<StockReason, string> = {
  RESTOCK: "Restocked",
  SOLD_IN_STORE: "Sold in store",
  DAMAGED: "Damaged / expired",
  COUNT: "Stock count",
  ONLINE_ORDER: "SubNet order",
  ORDER_RETURNED: "Back from a cancelled order",
  OTHER: "Other",
};

/**
 * A manual stock change: add or remove units, or set the counted quantity.
 * Removing more than is left is refused. A listing that didn't track stock
 * starts tracking it. Every change is logged.
 */
export async function adjustStock(
  tx: Tx,
  input: { inventoryId: string; mode: "add" | "remove" | "set"; quantity: number; reason: StockReason; userId: string | null; note?: string | null },
) {
  const { inventoryId, mode, quantity } = input;
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 100_000) throw new StockError("Enter a whole number");
  await tx.$queryRaw`SELECT 1 FROM "Inventory" WHERE "id" = ${inventoryId} FOR UPDATE`;
  const l = await tx.inventory.findUniqueOrThrow({ where: { id: inventoryId }, select: { stockQuantity: true } });
  const current = l.stockQuantity ?? 0;
  const next = mode === "set" ? quantity : mode === "add" ? current + quantity : current - quantity;
  if (next < 0) throw new StockError(`Only ${current} left to remove`);
  const change = next - (l.stockQuantity ?? 0);
  if (change === 0 && l.stockQuantity !== null) return next;
  await tx.inventory.update({ where: { id: inventoryId }, data: { stockQuantity: next, source: "MANUAL", lastSyncedAt: new Date() } });
  await refreshAvailability(tx, inventoryId);
  await tx.stockMovement.create({
    data: { inventoryId, change, quantityAfter: next, reason: input.reason, note: input.note || null, userId: input.userId },
  });
  return next;
}

/** Keeps in/low/out-of-stock in step with the quantity, respecting "hidden". Returns the quantity. */
async function refreshAvailability(tx: Tx, inventoryId: string) {
  const l = await tx.inventory.findUniqueOrThrow({ where: { id: inventoryId }, select: { availability: true, stockQuantity: true } });
  const status = listingStatusOf(l.availability) === "HIDDEN" ? "HIDDEN" : "AVAILABLE";
  await tx.inventory.update({ where: { id: inventoryId }, data: { availability: deriveAvailability(status, l.stockQuantity) } });
  return l.stockQuantity;
}
