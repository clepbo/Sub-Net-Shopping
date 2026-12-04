"use client";

import { useActionState, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { adjustStockAction, stockCountAction } from "@/app/actions/products";
import { setInventoryModeAction } from "@/app/actions/merchant";
import { FormMessage, SubmitButton } from "../form";
import { buttonClass, cx } from "../ui";

/** −1 / +1 stock buttons for the products list: a sale at the till, or one more on the shelf. */
export function StockStepper({ inventoryId, quantity, name }: { inventoryId: string; quantity: number | null; name: string }) {
  const [state, action] = useActionState(adjustStockAction, {});
  const btn = "flex h-8 w-8 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 hover:border-brand-600 disabled:opacity-40";
  return (
    <form action={action} className="flex items-center gap-1" aria-label={`Stock for ${name}`}>
      <input type="hidden" name="inventoryId" value={inventoryId} />
      <input type="hidden" name="quantity" value="1" />
      <button name="mode" value="remove" className={btn} disabled={!quantity} aria-label={`Sold one ${name} in store`} title="Sold 1 in store">
        <Minus className="h-4 w-4" aria-hidden />
      </button>
      <span className="w-10 text-center text-sm font-bold tabular-nums" aria-live="polite">
        {quantity ?? "∞"}
      </span>
      <button name="mode" value="add" className={btn} aria-label={`Add one ${name} to stock`} title="Restocked 1">
        <Plus className="h-4 w-4" aria-hidden />
      </button>
      {state.error && <span className="ml-1 text-[11px] text-red-600">{state.error}</span>}
    </form>
  );
}

const REASONS = {
  add: [{ value: "RESTOCK", label: "New stock arrived" }, { value: "OTHER", label: "Other" }],
  remove: [
    { value: "SOLD_IN_STORE", label: "Sold in the store" },
    { value: "DAMAGED", label: "Damaged or expired" },
    { value: "OTHER", label: "Other" },
  ],
} as const;

/** Full stock form for a product page: add, remove with a reason, or set a counted number. */
export function StockAdjustForm({ inventoryId, quantity }: { inventoryId: string; quantity: number | null }) {
  const [state, action] = useActionState(adjustStockAction, {});
  const [mode, setMode] = useState<"add" | "remove" | "set">("add");
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="inventoryId" value={inventoryId} />
      <input type="hidden" name="mode" value={mode} />
      <p className="text-sm">
        In stock now: <span className="text-lg font-black tabular-nums">{quantity ?? "not tracked"}</span>
      </p>
      <div className="flex rounded-xl border border-gray-200 p-1 text-sm font-bold" role="tablist">
        {(
          [
            ["add", "Add stock"],
            ["remove", "Remove"],
            ["set", "Set count"],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={cx("flex-1 rounded-lg px-2 py-1.5", mode === m ? "bg-brand-700 text-white" : "text-gray-700 hover:bg-gray-50")}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block text-xs font-semibold text-gray-700">
          {mode === "set" ? "Counted on the shelf" : "How many"}
          <input name="quantity" inputMode="numeric" required className="mt-1 block w-28 rounded-xl border border-gray-300 px-3 py-2 text-sm" />
        </label>
        {mode !== "set" && (
          <label className="block flex-1 text-xs font-semibold text-gray-700">
            Why
            <select name="reason" className="mt-1 block w-full rounded-xl border border-gray-300 bg-white px-2 py-2 text-sm">
              {REASONS[mode].map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <SubmitButton size="md" pendingText="Saving…">
          Save
        </SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

/** A shelf count of many products at once. */
export function StockCountForm({ items }: { items: { id: string; name: string; unit: string | null; sku: string; stockQuantity: number | null }[] }) {
  const [state, action] = useActionState(stockCountAction, {});
  return (
    <form action={action} className="space-y-4">
      <FormMessage state={state} />
      <ul className="divide-y divide-gray-100">
        {items.map((i) => (
          <li key={i.id} className="flex items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{i.name}</p>
              <p className="text-xs text-gray-500">
                SKU {i.sku}
                {i.unit && ` · ${i.unit}`} · now {i.stockQuantity ?? "not tracked"}
              </p>
            </div>
            <input
              name={`count_${i.id}`}
              inputMode="numeric"
              placeholder={i.stockQuantity === null ? "—" : String(i.stockQuantity)}
              aria-label={`Counted quantity of ${i.name}`}
              className="w-24 rounded-xl border border-gray-300 px-3 py-2 text-right text-sm tabular-nums"
            />
          </li>
        ))}
      </ul>
      <div className="sticky bottom-20 z-10 rounded-2xl bg-white/90 py-2 backdrop-blur lg:bottom-4">
        <SubmitButton className="w-full" pendingText="Saving count…">
          Save count
        </SubmitButton>
        <p className="mt-1 text-center text-xs text-gray-500">Only the boxes you fill in are changed.</p>
      </div>
    </form>
  );
}

export function InventoryModeForm({ mode, disabled }: { mode: "MANUAL" | "POS"; disabled: boolean }) {
  const [state, action] = useActionState(setInventoryModeAction, {});
  const option = (value: "MANUAL" | "POS", title: string, body: string) => (
    <label className={cx("flex cursor-pointer gap-3 rounded-xl border p-3", mode === value ? "border-brand-600 bg-brand-50" : "border-gray-200")}>
      <input type="radio" name="inventoryMode" value={value} defaultChecked={mode === value} className="mt-1 h-4 w-4 accent-brand-700" />
      <span>
        <span className="block text-sm font-bold">{title}</span>
        <span className="text-xs text-gray-600">{body}</span>
      </span>
    </label>
  );
  return (
    <form action={action} className="space-y-3">
      <fieldset disabled={disabled} className="space-y-2">
        {option("MANUAL", "On SubNet (no POS needed)", "Add products here and update stock with the + and − buttons or a quick shelf count. SubNet keeps a record of every change.")}
        {option("POS", "From my POS system", "Import a spreadsheet from your POS, or connect it so prices and stock update automatically.")}
      </fieldset>
      <button disabled={disabled} className={buttonClass("secondary", "sm")}>
        Save
      </button>
      <FormMessage state={state} />
    </form>
  );
}
