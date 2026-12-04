import type { Metadata } from "next";
import Form from "next/form";
import { db } from "@/lib/db";
import { requireMerchantStore } from "@/lib/supermarkets";
import { StockCountForm } from "@/components/forms/stock-forms";
import { Card, EmptyState, Page, PageTitle } from "@/components/ui";

export const metadata: Metadata = { title: "Stock count" };

/** Count the shelf and type the numbers in: the quickest way to keep manual stock right. */
export default async function StockCountPage({ searchParams }: { searchParams: Promise<{ q?: string; low?: string }> }) {
  const { store } = await requireMerchantStore();
  const { q = "", low } = await searchParams;
  const term = q.trim().slice(0, 80);
  const items = await db.inventory.findMany({
    where: {
      supermarketId: store.id,
      availability: { not: "UNAVAILABLE" },
      ...(low ? { availability: { in: ["LOW_STOCK", "OUT_OF_STOCK"] } } : {}),
      ...(term ? { OR: [{ sku: { contains: term, mode: "insensitive" } }, { product: { name: { contains: term, mode: "insensitive" } } }] } : {}),
    },
    orderBy: { product: { name: "asc" } },
    take: 300,
    select: { id: true, sku: true, stockQuantity: true, product: { select: { name: true, unit: true } } },
  });
  return (
    <Page className="max-w-3xl">
      <PageTitle
        eyebrow="Products"
        title="Stock count"
        subtitle="Walk the shelves and type in how many of each you have. Leave a box empty to keep its number. Every change is saved in each product's history."
      />
      <Form action="/merchant/products/stock" className="flex flex-wrap gap-2">
        <input name="q" type="search" defaultValue={term} placeholder="Find a product" className="h-10 min-w-0 flex-1 rounded-xl border border-gray-300 bg-white px-3 text-sm" />
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" name="low" value="1" defaultChecked={Boolean(low)} className="h-4 w-4 accent-brand-700" /> Low or out of stock only
        </label>
        <button className="h-10 rounded-xl bg-brand-800 px-4 text-sm font-bold text-white">Show</button>
      </Form>
      <Card>
        {items.length === 0 ? (
          <EmptyState title="No products to count" />
        ) : (
          <StockCountForm items={items.map((i) => ({ id: i.id, sku: i.sku, stockQuantity: i.stockQuantity, name: i.product.name, unit: i.product.unit }))} />
        )}
      </Card>
    </Page>
  );
}
