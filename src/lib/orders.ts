import "server-only";
// Checkout and order changes. Every rule is enforced here on the server:
// prices and stock come from the database at checkout, stock is reserved
// atomically, and status changes follow order-rules.ts.
import { randomBytes, randomInt } from "node:crypto";
import { db } from "./db";
import { computeAvailability } from "./availability";
import { deliveryBlocker, pickupBlocker } from "./cart";
import { canCarry, deliveryQuote, VEHICLE_NAME } from "./delivery-rules";
import { VISIBLE_AVAILABILITY } from "./inventory";
import { formatNaira } from "./money";
import { recordCashCollected } from "./rider-wallet";
import { marginKobo } from "./pricing-math";
import {
  ACTIVE_STATUSES,
  canAdjustItems,
  canTransition,
  commissionOn,
  newOrderNumber,
  orderTotals,
  ORDER_STATUS_LABEL,
  type OrderActor,
  customerAtFault,
  DELIVERY_FAILURE_LABEL,
  failedDeliveryRefund,
  type DeliveryFailure,
} from "./order-rules";
import { deliveryRates, getSettings } from "./settings";
import { describePickupTime, findSlot, pickupSlots, REMINDER_LEAD_MINUTES } from "./pickup-slots";
import { announceNewOrder, notifyStoreStaff } from "./order-notify";
import { releaseStock, reserveStock, StockError } from "./stock";
import { refundOrderBalance } from "./payments";
import { queuePush } from "./push";
import { queueSms } from "./sms";
import { onlinePaymentsAvailable } from "./payments/gateway";
import { Prisma } from "@/generated/prisma/client";
import type { Fulfilment, OrderStatus, PaymentMethod, VehicleType } from "@/generated/prisma/enums";

type Tx = Prisma.TransactionClient;

/**
 * SubNet's share of an order's product sales. Items priced by markup carry
 * their shelf price, and SubNet keeps the difference; older listings without
 * one fall back to the commission percentage.
 */
export function orderCommission(items: { unitPriceKobo: number; shelfPriceKobo: number | null; quantity: number }[], subtotalKobo: number, commissionPercent: number) {
  if (items.length > 0 && items.every((i) => i.shelfPriceKobo !== null)) {
    const kobo = marginKobo(items);
    return { kobo, percent: subtotalKobo > 0 ? Math.round((kobo / subtotalKobo) * 10_000) / 100 : 0 };
  }
  return { kobo: commissionOn(subtotalKobo, commissionPercent), percent: commissionPercent };
}

export const MAX_ORDERS_PER_HOUR = 15;

export class OrderError extends Error {}

/** A 6-digit PIN not used by another open order at this store, and a QR token. */
async function pickupCredentials(tx: Tx, supermarketId: string) {
  for (;;) {
    const pin = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const clash = await tx.order.findFirst({ where: { supermarketId, pickupPin: pin, status: { in: ACTIVE_STATUSES } }, select: { id: true } });
    if (!clash) return { pickupPin: pin, pickupToken: randomBytes(24).toString("base64url") };
  }
}

/**
 * Turns the customer's cart lines for one supermarket into an order.
 * Re-submitting the same checkoutKey returns the first order. Online
 * orders wait for payment before the store sees them.
 */
export async function placeOrder(opts: {
  customerId: string;
  supermarketId: string;
  checkoutKey: string;
  note: string | null;
  paymentMethod?: PaymentMethod;
  fulfilment?: Fulfilment;
  /** A saved CustomerAddress, required for delivery. */
  addressId?: string | null;
  /** Chosen pickup slot (ISO). Defaults to the earliest one on offer. */
  pickupAt?: string | null;
  now?: Date;
}) {
  const { customerId, supermarketId, checkoutKey } = opts;
  const paymentMethod = opts.paymentMethod ?? "PAY_AT_STORE";
  const fulfilment = opts.fulfilment ?? "PICKUP";
  const existing = await db.order.findUnique({ where: { checkoutKey }, select: { id: true, customerId: true } });
  if (existing) {
    if (existing.customerId !== customerId) throw new OrderError("This checkout has expired. Please try again.");
    return existing.id;
  }
  // A cap on orders per customer per hour stops scripted orders (and the SMS each one sends).
  const recent = await db.order.count({ where: { customerId, placedAt: { gte: new Date(Date.now() - 3600_000) } } });
  if (recent >= MAX_ORDERS_PER_HOUR) throw new OrderError("You've placed a lot of orders in the last hour. Please wait a little before placing another.");
  if (paymentMethod === "ONLINE" && !onlinePaymentsAvailable()) throw new OrderError("Online payment isn't available right now. Choose pay at the store.");
  if (fulfilment === "DELIVERY" && paymentMethod === "PAY_AT_STORE") throw new OrderError("Delivery orders are paid online or in cash to the rider.");
  if (fulfilment === "PICKUP" && paymentMethod === "CASH_ON_DELIVERY") throw new OrderError("Cash on delivery is only for delivery orders.");

  const store = await db.supermarket.findUnique({ where: { id: supermarketId }, include: { hours: true } });
  if (!store || store.status !== "APPROVED") throw new OrderError("This supermarket isn't available on SubNet right now.");
  const now = opts.now ?? new Date();
  const blocker = fulfilment === "DELIVERY" ? deliveryBlocker(computeAvailability(store, now)) : pickupBlocker(store, now);
  if (blocker) throw new OrderError(blocker);
  let pickupAt: Date | null = null;
  if (fulfilment === "PICKUP") {
    const slots = pickupSlots(store, now);
    const slot = opts.pickupAt ? findSlot(slots, opts.pickupAt) : slots[0].slots[0];
    if (!slot) throw new OrderError("That pickup time is no longer available. Please choose another time.");
    pickupAt = new Date(slot.iso);
  }
  const address =
    fulfilment === "DELIVERY" && opts.addressId ? await db.customerAddress.findFirst({ where: { id: opts.addressId, userId: customerId } }) : null;
  if (fulfilment === "DELIVERY" && !address) throw new OrderError("Choose a delivery address.");

  const lines = await db.cartItem.findMany({
    where: { userId: customerId, inventory: { supermarketId } },
    include: { inventory: { include: { product: true } } },
    orderBy: { createdAt: "asc" },
  });
  if (lines.length === 0) throw new OrderError("Your cart has no items from this supermarket.");
  for (const l of lines) {
    if (!VISIBLE_AVAILABILITY.includes(l.inventory.availability) || l.inventory.availability === "OUT_OF_STOCK") {
      throw new OrderError(`“${l.inventory.product.name}” is no longer available. Remove it to continue.`);
    }
  }

  const items = lines.map((l) => ({
    inventoryId: l.inventoryId,
    productId: l.inventory.productId,
    name: l.inventory.product.name,
    unit: l.inventory.product.unit,
    sku: l.inventory.sku,
    unitPriceKobo: l.inventory.priceKobo,
    shelfPriceKobo: l.inventory.shelfPriceKobo,
    requestedQuantity: l.quantity,
    quantity: l.quantity,
    lineTotalKobo: l.inventory.priceKobo * l.quantity,
  }));
  let delivery: {
    deliveryAddress: string;
    deliveryLandmark: string | null;
    deliveryPhone: string;
    deliveryLat: number;
    deliveryLng: number;
    deliveryDistanceKm: number;
    requiredVehicle: VehicleType;
  } | null = null;
  let deliveryFeeKobo = 0;
  if (address) {
    const quote = deliveryQuote({
      from: store.latitude !== null && store.longitude !== null ? { lat: store.latitude, lng: store.longitude } : null,
      to: { lat: address.latitude, lng: address.longitude },
      items: lines.map((l) => ({ isBulky: l.inventory.product.isBulky, quantity: l.quantity })),
      rates: await deliveryRates(),
    });
    if (!quote.ok) throw new OrderError(quote.reason);
    deliveryFeeKobo = quote.feeKobo;
    delivery = {
      deliveryAddress: address.address,
      deliveryLandmark: address.landmark,
      deliveryPhone: address.phone,
      deliveryLat: address.latitude,
      deliveryLng: address.longitude,
      deliveryDistanceKm: quote.distanceKm,
      requiredVehicle: quote.vehicle,
    };
  }
  const totals = orderTotals(items, deliveryFeeKobo);
  const settings = await getSettings();
  if (paymentMethod === "CASH_ON_DELIVERY") {
    if (settings.cashOnDeliveryEnabled !== "1") throw new OrderError("Cash on delivery isn't available right now. Please pay online.");
    const maxKobo = Math.round(Number(settings.cashOnDeliveryMaxOrder) * 100);
    if (maxKobo > 0 && totals.totalKobo > maxKobo) {
      throw new OrderError(`Orders over ${formatNaira(maxKobo)} must be paid online.`);
    }
  }
  const commission = orderCommission(items, totals.subtotalKobo, Number(settings.supermarketCommissionPercent) || 0);

  let number = newOrderNumber();
  while (await db.order.findUnique({ where: { number }, select: { id: true } })) number = newOrderNumber();

  let staffToPush: string[] = [];
  try {
    const id = await db.$transaction(async (tx) => {
      const reserved: boolean[] = [];
      for (const item of items) reserved.push(await reserveStock(tx, item.inventoryId, item.quantity, item.name));
      const status: OrderStatus = paymentMethod === "ONLINE" ? "AWAITING_PAYMENT" : "PLACED";
      const order = await tx.order.create({
        data: {
          number,
          customerId,
          supermarketId,
          checkoutKey,
          customerNote: opts.note,
          status,
          paymentMethod,
          fulfilment,
          ...delivery,
          pickupAt,
          // No reminder needed when the pickup is less than the reminder lead time away.
          pickupReminderSentAt: pickupAt && pickupAt.getTime() - now.getTime() <= REMINDER_LEAD_MINUTES * 60_000 ? now : null,
          ...totals,
          commissionPercent: commission.percent,
          commissionKobo: commission.kobo,
          ...(await pickupCredentials(tx, supermarketId)),
          items: { create: items.map((item, i) => ({ ...item, stockReserved: reserved[i] })) },
          events: { create: { status, actorId: customerId } },
        },
      });
      await tx.cartItem.deleteMany({ where: { userId: customerId, inventory: { supermarketId } } });
      if (paymentMethod !== "ONLINE") {
        await tx.notification.create({
          data: {
            userId: customerId,
            title: `Order ${number} placed`,
            body:
              paymentMethod === "CASH_ON_DELIVERY"
                ? `${store.name} will confirm your order shortly. Have ${formatNaira(totals.totalKobo)} ready to pay the rider in cash.`
                : `${store.name} will confirm your order shortly. Pick up ${pickupAt ? describePickupTime(pickupAt, now) : "when it's ready"} and pay at the store.`,
          },
        });
        staffToPush = await announceNewOrder(tx, order, items.length);
      }
      return order.id;
    });
    queuePush(staffToPush, {
      title: `New order ${number}`,
      body: fulfilment === "DELIVERY" ? "A new cash-on-delivery order is waiting. Confirm it from your Orders page." : "A new pickup order is waiting. Confirm it from your Orders page.",
      url: `/merchant/orders/${id}`,
    });
    return id;
  } catch (err) {
    if (err instanceof StockError) throw new OrderError(err.message);
    // A double-submit that lost the race to the first one.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const order = await db.order.findUnique({ where: { checkoutKey }, select: { id: true, customerId: true } });
      if (order?.customerId === customerId) return order.id;
    }
    throw err;
  }
}

const TIMESTAMP: Partial<Record<OrderStatus, "confirmedAt" | "readyAt" | "collectedAt" | "cancelledAt" | "outForDeliveryAt" | "deliveredAt" | "deliveryFailedAt">> = {
  CONFIRMED: "confirmedAt",
  DELIVERY_FAILED: "deliveryFailedAt",
  READY_FOR_PICKUP: "readyAt",
  OUT_FOR_DELIVERY: "outForDeliveryAt",
  DELIVERED: "deliveredAt",
  COLLECTED: "collectedAt",
  CANCELLED: "cancelledAt",
};

const CUSTOMER_MESSAGE: Partial<Record<OrderStatus, string>> = {
  CONFIRMED: "The supermarket has confirmed your order and is preparing it.",
  READY_FOR_PICKUP: "Your order is ready. Show your pickup QR code or PIN at the pickup point.",
  COLLECTED: "Thanks for shopping with SubNet! Your receipt is on the order page.",
  OUT_FOR_DELIVERY: "Your rider has picked up your order and is on the way. Track them on the order page and give them your PIN when they arrive.",
  DELIVERED: "Your order has been delivered. Thanks for shopping with SubNet!",
};

const DELIVERY_CUSTOMER_MESSAGE: Partial<Record<OrderStatus, string>> = {
  CONFIRMED: "The supermarket has confirmed your order. We're finding a rider.",
  READY_FOR_PICKUP: "Your order is packed and waiting for the rider.",
};

/**
 * Moves an order to a new status. The order is locked and its status
 * re-checked inside the transaction so two staff can't act on it at once.
 * Cancelling a paid online order refunds what was paid.
 */
export async function changeOrderStatus(opts: {
  orderId: string;
  actor: OrderActor;
  actorId: string | null;
  to: OrderStatus;
  reason?: string | null;
  /** For DELIVERY_FAILED: why the rider couldn't hand it over. */
  failure?: { reason: DeliveryFailure; note?: string | null };
}) {
  const { orderId, actor, actorId, to } = opts;
  if (to === "CANCELLED" && actor !== "CUSTOMER" && !opts.reason) throw new OrderError("Give the customer a reason for cancelling");
  if (to === "DELIVERY_FAILED" && !opts.failure) throw new OrderError("Say why the delivery couldn't be completed");
  let refundKobo: number | undefined;
  const afterCommit: (() => void)[] = [];

  let ridersToPush: string[] = [];
  const order = await db.$transaction(async (tx) => {
    // Row lock so concurrent changes run one after the other.
    await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, supermarket: { select: { name: true } } } });
    if (!canTransition(actor, order.status, to, order.fulfilment)) {
      throw new OrderError(`This order is already ${ORDER_STATUS_LABEL[order.status].toLowerCase()}`);
    }
    if (to === "CANCELLED") {
      for (const item of order.items) if (item.stockReserved) await releaseStock(tx, item.inventoryId, item.quantity);
    }
    const stamp = TIMESTAMP[to];
    const paidNow = (to === "COLLECTED" && order.paymentMethod === "PAY_AT_STORE") || (to === "DELIVERED" && order.paymentMethod === "CASH_ON_DELIVERY");
    await tx.order.update({
      where: { id: orderId },
      data: {
        status: to,
        ...(stamp ? { [stamp]: new Date() } : {}),
        ...(paidNow ? { paymentStatus: "PAID" as const, paidAt: new Date() } : {}),
        // Only store and system cancellations record a reason; the customer knows why they cancelled.
        ...(to === "CANCELLED" ? { cancelReason: actor === "CUSTOMER" ? null : opts.reason } : {}),
        ...(to === "DELIVERY_FAILED" ? { deliveryFailReason: opts.failure!.reason, deliveryFailNote: opts.failure!.note || null } : {}),
      },
    });
    const returned = to === "CANCELLED" && order.status === "DELIVERY_FAILED";
    if (returned) refundKobo = failedDeliveryRefund(order, order.deliveryFailReason);
    const note =
      to === "CANCELLED"
        ? actor === "CUSTOMER"
          ? "Cancelled by the customer"
          : actor === "SYSTEM"
            ? opts.reason
            : `Cancelled by the supermarket: ${opts.reason}`
        : to === "COLLECTED"
          ? paidNow
            ? "Pickup code verified · paid at the store · collected"
            : "Pickup code verified · collected"
          : to === "OUT_FOR_DELIVERY"
            ? "Rider picked up the order"
            : to === "DELIVERED"
              ? order.paymentMethod === "CASH_ON_DELIVERY"
                ? "Delivered · customer PIN verified · cash collected by the rider"
                : "Delivered · customer PIN verified"
              : to === "DELIVERY_FAILED"
                ? `Delivery failed: ${DELIVERY_FAILURE_LABEL[opts.failure!.reason]}${opts.failure!.note ? ` (${opts.failure!.note})` : ""}. Rider returning the order to the store.`
                : returned
                  ? `Returned to the store and closed: ${opts.reason}`
                  : to === "READY_FOR_PICKUP" && order.fulfilment === "DELIVERY"
                    ? "Packed and waiting for the rider"
                    : null;
    await tx.orderEvent.create({ data: { orderId, status: to, actorId, note } });

    if (returned) {
      // The rider made the trip: they're paid when the customer was at fault.
      await tx.deliveryAssignment.updateMany({
        where: { orderId },
        data: { earningStatus: customerAtFault(order.deliveryFailReason) ? "ELIGIBLE" : "VOID" },
      });
    } else if (to === "CANCELLED") {
      // A rider who had accepted the delivery loses the job, and its earning.
      const assignment = await tx.deliveryAssignment.findUnique({ where: { orderId }, include: { rider: true } });
      if (assignment && assignment.status !== "CANCELLED") {
        await tx.deliveryAssignment.update({ where: { id: assignment.id }, data: { status: "CANCELLED", earningStatus: "VOID", cancelledAt: new Date() } });
        await tx.notification.create({ data: { userId: assignment.rider.userId, title: `Delivery ${order.number} cancelled`, body: "The order was cancelled, so you don't need to collect it." } });
      }
    }
    if (to === "CONFIRMED" && order.fulfilment === "DELIVERY") ridersToPush = await notifyRidersOfJob(tx, order);
    // Keep the rider's job in step with the order, in the same transaction.
    if (to === "OUT_FOR_DELIVERY") {
      await tx.deliveryAssignment.update({ where: { orderId }, data: { status: "PICKED_UP", pickedUpAt: new Date() } });
    }
    if (to === "DELIVERY_FAILED") {
      await tx.deliveryAssignment.update({ where: { orderId }, data: { status: "FAILED" } });
      await notifyStoreStaff(
        tx,
        order.supermarketId,
        `Delivery failed: ${order.number}`,
        `The rider couldn't deliver (${DELIVERY_FAILURE_LABEL[opts.failure!.reason].toLowerCase()}) and is bringing the order back. Check the items and confirm the return on the order page.`,
      );
    }
    if (to === "DELIVERED") {
      // Earnings become payable only once the delivery is completed (PRD §16).
      const a = await tx.deliveryAssignment.update({ where: { orderId }, data: { status: "DELIVERED", deliveredAt: new Date(), earningStatus: "ELIGIBLE" } });
      // Cash on delivery: the rider now holds the money and owes it to SubNet.
      if (order.paymentMethod === "CASH_ON_DELIVERY") afterCommit.push(await recordCashCollected(tx, order, a.riderId));
    }

    if (actor === "STORE" || actor === "RIDER") {
      const message = (order.fulfilment === "DELIVERY" && DELIVERY_CUSTOMER_MESSAGE[to]) || CUSTOMER_MESSAGE[to];
      const body =
        to === "DELIVERY_FAILED"
          ? customerAtFault(opts.failure!.reason)
            ? `Your rider couldn't deliver: ${DELIVERY_FAILURE_LABEL[opts.failure!.reason].toLowerCase()}. The order is going back to ${order.supermarket.name}; you'll be refunded for the items (the delivery fee isn't refundable).`
            : `Sorry, your rider couldn't complete the delivery. The order is going back to ${order.supermarket.name} and you'll get a full refund.`
          : returned
            ? `${order.supermarket.name} has your order back. ${order.paymentMethod === "ONLINE" && order.paymentStatus === "PAID" ? "Your refund is on its way." : ""}`.trim()
            : to === "CANCELLED"
              ? `${order.supermarket.name} cancelled your order. Reason: ${opts.reason}`
              : message;
      if (body) {
        const title = `Order ${order.number}: ${ORDER_STATUS_LABEL[to].toLowerCase()}`;
        await tx.notification.create({ data: { userId: order.customerId, title, body } });
        // The moments that need action get an SMS too.
        const smsWorthy = to === "OUT_FOR_DELIVERY" || to === "DELIVERY_FAILED" || to === "CANCELLED" || (to === "READY_FOR_PICKUP" && order.fulfilment === "PICKUP");
        if (smsWorthy) {
          const pin = to === "OUT_FOR_DELIVERY" ? ` Your delivery PIN is ${order.pickupPin}.` : to === "READY_FOR_PICKUP" ? ` Pickup PIN: ${order.pickupPin}.` : "";
          afterCommit.push(() => queueSms({ userIds: [order.customerId] }, `SubNet: ${title}. ${body}${pin}`));
        }
      }
    } else if (actor === "CUSTOMER" && order.status !== "AWAITING_PAYMENT") {
      await notifyStoreStaff(tx, order.supermarketId, `Order ${order.number} cancelled`, "The customer cancelled this order.");
    } else if (actor === "SYSTEM" && to === "CANCELLED") {
      await tx.notification.create({ data: { userId: order.customerId, title: `Order ${order.number} cancelled`, body: opts.reason ?? "Your order was cancelled." } });
    }
    return order;
  });

  if (to === "CANCELLED" && order.paymentStatus === "PAID" && order.paymentMethod === "ONLINE") {
    await refundOrderBalance(orderId, `Order ${order.number} cancelled`, refundKobo);
  }
  afterCommit.forEach((fn) => fn());
  queuePush(ridersToPush, { title: `New delivery ${order.number}`, body: "Open your dashboard to accept it.", url: "/rider" });
  const pushText: Partial<Record<OrderStatus, string>> = {
    READY_FOR_PICKUP: order.fulfilment === "DELIVERY" ? "" : "Your order is ready. Show your QR code or PIN at the pickup point.",
    OUT_FOR_DELIVERY: "Your rider is on the way. Have your delivery PIN ready.",
    DELIVERED: "Your order has been delivered. Thanks for shopping with SubNet!",
    CANCELLED: actor === "CUSTOMER" ? "" : `Your order was cancelled. ${opts.reason ?? ""}`.trim(),
  };
  if (pushText[to]) queuePush([order.customerId], { title: `Order ${order.number}`, body: pushText[to]!, url: `/orders/${orderId}` });
  return order;
}

/** Tells online, approved riders whose vehicle is big enough about a new delivery job. */
async function notifyRidersOfJob(tx: Tx, order: { number: string; requiredVehicle: VehicleType | null }) {
  const required = order.requiredVehicle ?? "MOTORCYCLE";
  const riders = await tx.rider.findMany({
    // Riders paused for unremitted cash aren't offered new jobs.
    where: { status: "APPROVED", isOnline: true, cashBlockedAt: null, user: { status: "ACTIVE" } },
    select: { userId: true, vehicleType: true },
  });
  const eligible = riders.filter((r) => canCarry(r.vehicleType, required));
  if (eligible.length) {
    await tx.notification.createMany({
      data: eligible.map((r) => ({
        userId: r.userId,
        title: `New delivery ${order.number}`,
        body: `${VEHICLE_NAME[required]} or larger. Open your dashboard to accept it.`,
      })),
    });
  }
  return eligible.map((r) => r.userId);
}

/**
 * Lets the store supply fewer of an item than requested (e.g. it ran out)
 * before confirming. Reserved stock is returned, totals and commission are
 * recalculated, and a paid online order is refunded the difference.
 */
export async function adjustOrderItem(opts: { supermarketId: string; orderItemId: string; quantity: number; actorId: string }) {
  const result = await db.$transaction(async (tx) => {
    const item = await tx.orderItem.findUnique({ where: { id: opts.orderItemId }, include: { order: true } });
    if (!item || item.order.supermarketId !== opts.supermarketId) throw new OrderError("Item not found");
    await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${item.orderId} FOR UPDATE`;
    const order = await tx.order.findUniqueOrThrow({ where: { id: item.orderId }, include: { items: true } });
    if (!canAdjustItems(order.status)) throw new OrderError("Items can only be changed before the order is confirmed");
    if (!Number.isInteger(opts.quantity) || opts.quantity < 0 || opts.quantity > item.requestedQuantity) {
      throw new OrderError(`Choose between 0 and ${item.requestedQuantity}`);
    }
    if (opts.quantity === item.quantity) return { order, refundKobo: 0 };
    const remaining = order.items.reduce((n, i) => n + (i.id === item.id ? opts.quantity : i.quantity), 0);
    if (remaining === 0) throw new OrderError("Every item would be removed. Cancel the order instead.");

    if (item.stockReserved && opts.quantity < item.quantity) await releaseStock(tx, item.inventoryId, item.quantity - opts.quantity);
    if (item.stockReserved && opts.quantity > item.quantity && item.inventoryId) {
      try {
        await reserveStock(tx, item.inventoryId, opts.quantity - item.quantity, item.name);
      } catch (err) {
        if (err instanceof StockError) throw new OrderError(err.message);
        throw err;
      }
    }
    await tx.orderItem.update({ where: { id: item.id }, data: { quantity: opts.quantity, lineTotalKobo: item.unitPriceKobo * opts.quantity } });
    const items = order.items.map((i) => (i.id === item.id ? { ...i, quantity: opts.quantity } : i));
    const totals = orderTotals(items, order.deliveryFeeKobo);
    await tx.order.update({
      where: { id: order.id },
      data: { ...totals, commissionKobo: orderCommission(items, totals.subtotalKobo, order.commissionPercent).kobo },
    });
    const note = opts.quantity === 0 ? `Removed ${item.name} (unavailable)` : `${item.name}: ${item.quantity} → ${opts.quantity}`;
    await tx.orderEvent.create({ data: { orderId: order.id, status: order.status, actorId: opts.actorId, note } });
    const refundKobo = order.paymentStatus === "PAID" && order.paymentMethod === "ONLINE" ? Math.max(0, order.totalKobo - totals.totalKobo) : 0;
    await tx.notification.create({
      data: {
        userId: order.customerId,
        title: `Order ${order.number} updated`,
        body: `The supermarket changed your order: ${note}.${refundKobo ? " The difference is being refunded to you." : ""} Your new total is on the order page.`,
      },
    });
    return { order, refundKobo };
  });
  if (result.refundKobo > 0) await refundOrderBalance(result.order.id, `Item change on order ${result.order.number}`, result.refundKobo);
  queuePush([result.order.customerId], {
    title: `Order ${result.order.number} updated`,
    body: "The supermarket changed an item on your order. See the details and your new total.",
    url: `/orders/${result.order.id}`,
  });
  return result.order;
}
