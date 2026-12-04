import "server-only";
// Figures for the supermarket and rider home dashboards.
import { db } from "./db";
import { lagosTimeToday } from "./time";
import { COMPLETED_STATUSES } from "./order-rules";

const DAY = 24 * 3600_000;

/** Midnight (Lagos) of the day `daysAgo` days before today. */
export function lagosMidnight(now: Date, daysAgo = 0) {
  return new Date(lagosTimeToday(now, "00:00").getTime() - daysAgo * DAY);
}

/** Sales of completed orders per day for the last `days` days (oldest first), the store's share. */
export async function storeSalesByDay(supermarketId: string, days = 7, now = new Date()) {
  const since = lagosMidnight(now, days - 1);
  const orders = await db.order.findMany({
    where: { supermarketId, status: { in: COMPLETED_STATUSES }, OR: [{ collectedAt: { gte: since } }, { deliveredAt: { gte: since } }] },
    select: { subtotalKobo: true, commissionKobo: true, collectedAt: true, deliveredAt: true },
  });
  const buckets = Array.from({ length: days }, (_, i) => ({ start: lagosMidnight(now, days - 1 - i), kobo: 0, orders: 0 }));
  for (const o of orders) {
    const at = (o.collectedAt ?? o.deliveredAt)!;
    const b = [...buckets].reverse().find((x) => at >= x.start);
    if (b) {
      b.kobo += o.subtotalKobo - o.commissionKobo;
      b.orders++;
    }
  }
  return buckets;
}

/** Orders waiting on the store, oldest first. */
export function ordersToHandle(supermarketId: string) {
  return db.order.findMany({
    where: { supermarketId, status: { in: ["PLACED", "CONFIRMED", "READY_FOR_PICKUP", "DELIVERY_FAILED"] } },
    orderBy: [{ placedAt: "asc" }],
    take: 8,
    select: {
      id: true,
      number: true,
      status: true,
      fulfilment: true,
      paymentMethod: true,
      totalKobo: true,
      placedAt: true,
      pickupAt: true,
      customer: { select: { firstName: true } },
      _count: { select: { items: true } },
    },
  });
}

/** Items running low or out, worst first. */
export function stockAlerts(supermarketId: string, take = 6) {
  return db.inventory.findMany({
    where: { supermarketId, availability: { in: ["OUT_OF_STOCK", "LOW_STOCK"] } },
    orderBy: [{ stockQuantity: { sort: "asc", nulls: "last" } }, { updatedAt: "desc" }],
    take,
    select: { id: true, stockQuantity: true, availability: true, product: { select: { name: true } } },
  });
}

/** A rider's deliveries and earnings today, this week, and their recent jobs. */
export async function riderActivity(riderId: string, now = new Date()) {
  const today = lagosMidnight(now);
  const week = lagosMidnight(now, 6);
  const [todayJobs, weekJobs, recent] = await Promise.all([
    db.deliveryAssignment.aggregate({ where: { riderId, status: "DELIVERED", deliveredAt: { gte: today } }, _sum: { riderEarningKobo: true }, _count: true }),
    db.deliveryAssignment.aggregate({ where: { riderId, status: "DELIVERED", deliveredAt: { gte: week } }, _sum: { riderEarningKobo: true }, _count: true }),
    db.deliveryAssignment.findMany({
      where: { riderId, status: { in: ["DELIVERED", "FAILED", "CANCELLED"] } },
      orderBy: { assignedAt: "desc" },
      take: 5,
      select: {
        id: true,
        status: true,
        riderEarningKobo: true,
        earningStatus: true,
        deliveredAt: true,
        assignedAt: true,
        order: { select: { number: true, deliveryAddress: true, paymentMethod: true, supermarket: { select: { name: true } } } },
      },
    }),
  ]);
  return {
    todayKobo: todayJobs._sum.riderEarningKobo ?? 0,
    todayCount: todayJobs._count,
    weekKobo: weekJobs._sum.riderEarningKobo ?? 0,
    weekCount: weekJobs._count,
    recent,
  };
}
