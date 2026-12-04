// Integration tests for manual stock changes (uses DATABASE_URL; skipped without it).
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const enabled = Boolean(process.env.DATABASE_URL);

describe.skipIf(!enabled)("manual stock (database)", async () => {
  const { db } = await import("../db");
  const { adjustStock, StockError } = await import("../stock");
  const tag = `k${Date.now()}`;
  let inv = "";

  beforeAll(async () => {
    const owner = await db.user.create({ data: { role: "SUPERMARKET", firstName: "O", lastName: "T", email: `o@${tag}.test`, phone: `+23486${String(Date.now()).slice(-8)}`, passwordHash: "x" } });
    const store = await db.supermarket.create({ data: { ownerId: owner.id, name: `${tag} Mart`, contactName: "O", phone: "+2348000000000", email: `s@${tag}.test`, address: "1 Road", status: "APPROVED" } });
    const p = await db.product.create({ data: { name: `${tag} Beans` } });
    inv = (await db.inventory.create({ data: { supermarketId: store.id, productId: p.id, sku: "B", priceKobo: 1000, stockQuantity: null } })).id;
  });
  afterAll(async () => {
    await db.supermarket.deleteMany({ where: { name: `${tag} Mart` } });
    await db.product.deleteMany({ where: { name: { startsWith: tag } } });
    await db.user.deleteMany({ where: { email: { endsWith: `@${tag}.test` } } });
  });

  const run = (mode: "add" | "remove" | "set", quantity: number, reason: "RESTOCK" | "SOLD_IN_STORE" | "COUNT" | "DAMAGED") =>
    db.$transaction((tx) => adjustStock(tx, { inventoryId: inv, mode, quantity, reason, userId: null }));

  it("starts tracking stock on the first restock, and keeps availability in step", async () => {
    expect(await run("add", 3, "RESTOCK")).toBe(3);
    expect((await db.inventory.findUniqueOrThrow({ where: { id: inv } })).availability).toBe("LOW_STOCK");
    expect(await run("add", 10, "RESTOCK")).toBe(13);
    expect((await db.inventory.findUniqueOrThrow({ where: { id: inv } })).availability).toBe("IN_STOCK");
  });

  it("records sales and refuses to go below zero", async () => {
    expect(await run("remove", 13, "SOLD_IN_STORE")).toBe(0);
    expect((await db.inventory.findUniqueOrThrow({ where: { id: inv } })).availability).toBe("OUT_OF_STOCK");
    await expect(run("remove", 1, "SOLD_IN_STORE")).rejects.toBeInstanceOf(StockError);
  });

  it("sets a counted number and keeps a full history", async () => {
    expect(await run("set", 7, "COUNT")).toBe(7);
    const history = await db.stockMovement.findMany({ where: { inventoryId: inv }, orderBy: { createdAt: "asc" } });
    expect(history.map((h) => [h.reason, h.change, h.quantityAfter])).toEqual([
      ["RESTOCK", 3, 3],
      ["RESTOCK", 10, 13],
      ["SOLD_IN_STORE", -13, 0],
      ["COUNT", 7, 7],
    ]);
  });

  it("serialises two tills selling the last item at once", async () => {
    await run("set", 1, "COUNT");
    const results = await Promise.allSettled([run("remove", 1, "SOLD_IN_STORE"), run("remove", 1, "SOLD_IN_STORE")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await db.inventory.findUniqueOrThrow({ where: { id: inv } })).stockQuantity).toBe(0);
  });
});
