"use client";

import { ImageInput } from "../image-input";
import { useActionState, useState } from "react";
import { updatePosIntegration, updateSchedule, updateStoreProfile, uploadLogo, uploadStorefront } from "@/app/actions/merchant";
import { formatNigerianPhone } from "@/lib/phone";
import { DAY_NAMES, formatClock } from "@/lib/time";
import type { ActionState } from "@/lib/action-state";
import { Field, FormMessage, Select, SubmitButton, TextArea, useKeepValuesSubmit } from "../form";
import { LocationFields } from "./register-forms";
import { cx } from "../ui";

type Profile = {
  name: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  area: string | null;
  latitude: number | null;
  longitude: number | null;
  registrationNumber: string | null;
  description: string | null;
};

export function StoreProfileForm({ store, disabled }: { store: Profile; disabled: boolean }) {
  const [state, action] = useActionState(updateStoreProfile, {});
  return (
    <form action={action} className="space-y-4" noValidate>
      <fieldset disabled={disabled} className="space-y-4">
        <Field label="Supermarket name" name="name" defaultValue={store.name} state={state} />
        <Field label="Contact person" name="contactName" defaultValue={store.contactName} state={state} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Business phone" name="phone" type="tel" defaultValue={formatNigerianPhone(store.phone)} state={state} />
          <Field label="Business email" name="email" type="email" defaultValue={store.email} state={state} />
        </div>
        <Field label="Address" name="address" defaultValue={store.address} state={state} />
        <Field label="Area" name="area" defaultValue={store.area ?? ""} placeholder="e.g. GRA" state={state} />
        <LocationFields state={state} defaults={{ latitude: store.latitude, longitude: store.longitude }} />
        <Field label="CAC registration number" name="registrationNumber" defaultValue={store.registrationNumber ?? ""} state={state} />
        <TextArea label="About the supermarket" name="description" defaultValue={store.description ?? ""} state={state} />
        <SubmitButton>Save profile</SubmitButton>
      </fieldset>
      <FormMessage state={state} />
    </form>
  );
}

export function StorefrontForm({ disabled, current }: { disabled: boolean; current: string | null }) {
  const [state, action] = useActionState(uploadStorefront, {});
  const submit = useKeepValuesSubmit(action);
  return (
    <form onSubmit={submit.onSubmit} className="space-y-3">
      <fieldset disabled={disabled} className="space-y-3">
        <ImageInput
          name="storefront"
          label="Store-front photo"
          camera
          shape="wide"
          required
          current={current}
          hint="Taken from the street, with your sign visible. Shown on your store page."
        />
        <SubmitButton variant="secondary" size="sm" pending={submit.pending} pendingText="Uploading…">
          {current ? "Replace photo" : "Upload photo"}
        </SubmitButton>
      </fieldset>
      <FormMessage state={state} />
    </form>
  );
}

export function LogoForm({ disabled }: { disabled: boolean }) {
  const [state, action] = useActionState(uploadLogo, {});
  return (
    <form action={action} className="space-y-3">
      <fieldset disabled={disabled} className="space-y-3">
        <ImageInput name="logo" label="Logo" required hint="A square image works best." />
        <SubmitButton variant="secondary" size="sm" pendingText="Uploading…">
          Upload logo
        </SubmitButton>
      </fieldset>
      <FormMessage state={state} />
    </form>
  );
}

export function PosForm({
  pos,
  disabled,
}: {
  pos: { posProvider: string | null; posHasApi: boolean | null; posIntegrationNotes: string | null };
  disabled: boolean;
}) {
  const [state, action] = useActionState(updatePosIntegration, {});
  return (
    <form action={action} className="space-y-4" noValidate>
      <fieldset disabled={disabled} className="space-y-4">
        <Field
          label="POS / inventory system"
          name="posProvider"
          defaultValue={pos.posProvider ?? ""}
          placeholder="e.g. Odoo, QuickBooks POS, custom"
          state={state}
        />
        <Select
          label="Does it offer an API?"
          name="posHasApi"
          defaultValue={pos.posHasApi === null ? "unknown" : pos.posHasApi ? "yes" : "no"}
          options={[
            { value: "unknown", label: "Not sure" },
            { value: "yes", label: "Yes" },
            { value: "no", label: "No" },
          ]}
          state={state}
        />
        <TextArea
          label="Notes for our integration team"
          name="posIntegrationNotes"
          defaultValue={pos.posIntegrationNotes ?? ""}
          hint="Vendor contact, export options, whether it stores barcodes and images…"
          state={state}
        />
        <SubmitButton variant="secondary">Save POS details</SubmitButton>
      </fieldset>
      <FormMessage state={state} />
    </form>
  );
}

type Schedule = {
  hours: { dayOfWeek: number; isOpen: boolean; opensAt: string | null; closesAt: string | null }[];
  lastOrderTime: string | null;
  pickupEnabled: boolean;
  pickupStart: string | null;
  pickupEnd: string | null;
  deliveryEnabled: boolean;
  deliveryStart: string | null;
  deliveryEnd: string | null;
  lastDeliveryOrderTime: string | null;
  pickupPrepMinutes: number;
};

function TimeInput({ name, label, defaultValue, state }: { name: string; label: string; defaultValue: string | null; state: ActionState }) {
  return (
    <label className="block text-xs font-semibold text-gray-700">
      {label}
      <input
        type="time"
        name={name}
        defaultValue={state.values?.[name] ?? defaultValue ?? ""}
        className="mt-1 block w-full rounded-xl border border-gray-300 px-2 py-2 text-sm"
      />
    </label>
  );
}


function Switch({ name, checked, onChange, label }: { name: string; checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2">
      <input type="checkbox" name={name} checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden
        className="relative h-6 w-11 shrink-0 rounded-full bg-gray-300 transition peer-checked:bg-brand-700 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-600/40 after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5"
      />
      <span className="text-sm font-bold text-gray-900">{label}</span>
    </label>
  );
}

const hhmm = (v: string | null | undefined) => (v ? formatClock(v) : null);

/** Opening hours, plus when pickup and delivery run, in plain sections. */
export function ScheduleForm({ schedule, disabled, setup = false }: { schedule: Schedule; disabled: boolean; setup?: boolean }) {
  const [state, action] = useActionState(updateSchedule, {});
  const submit = useKeepValuesSubmit(action);
  const err = (name: string) => state.fieldErrors?.[name];
  const order = [1, 2, 3, 4, 5, 6, 0];
  const initial = Object.fromEntries(
    order.map((d) => {
      const h = schedule.hours.find((x) => x.dayOfWeek === d);
      return [d, { open: h?.isOpen ?? false, opens: h?.opensAt ?? "08:00", closes: h?.closesAt ?? "21:00" }];
    }),
  ) as Record<number, { open: boolean; opens: string; closes: string }>;
  const [days, setDays] = useState(initial);
  const [pickup, setPickup] = useState(schedule.pickupEnabled);
  const [delivery, setDelivery] = useState(schedule.deliveryEnabled);
  const [deliveryFrom, setDeliveryFrom] = useState(schedule.deliveryStart ?? "");
  const [deliveryTo, setDeliveryTo] = useState(schedule.deliveryEnd ?? "");
  const [lastDelivery, setLastDelivery] = useState(schedule.lastDeliveryOrderTime ?? "");

  const setDay = (d: number, patch: Partial<(typeof days)[number]>) => setDays((all) => ({ ...all, [d]: { ...all[d], ...patch } }));
  const copyToAll = (d: number) =>
    setDays((all) => Object.fromEntries(order.map((x) => [x, all[x].open ? { ...all[x], opens: all[d].opens, closes: all[d].closes } : all[x]])) as typeof all);
  const firstOpen = order.find((d) => days[d].open);

  const deliverySummary = !delivery
    ? "Delivery is off. Customers can only pick up."
    : `Delivery runs ${deliveryFrom && deliveryTo ? `${hhmm(deliveryFrom)} – ${hhmm(deliveryTo)}` : "whenever the store is open"} on open days${
        lastDelivery ? `, last delivery order ${hhmm(lastDelivery)}` : ""
      }.`;

  return (
    <form onSubmit={submit.onSubmit} className="space-y-6" noValidate>
      <fieldset disabled={disabled} className="space-y-6">
        <section className="space-y-3">
          <div>
            <h2 className="text-base font-extrabold text-gray-900">1. When is your store open?</h2>
            <p className="text-xs text-gray-500">Switch a day off if you&apos;re closed. All times are Benin City time.</p>
          </div>
          <ul className="space-y-2">
            {order.map((d) => {
              const day = days[d];
              return (
                <li key={d} className={cx("rounded-xl border p-2.5", err(`day${d}`) ? "border-red-400 bg-red-50" : day.open ? "border-gray-200" : "border-gray-100 bg-gray-50")}>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="w-32 shrink-0">
                      <Switch name={`day${d}.isOpen`} checked={day.open} onChange={(open) => setDay(d, { open })} label={DAY_NAMES[d]} />
                    </div>
                    {day.open ? (
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <input
                          type="time"
                          name={`day${d}.opensAt`}
                          aria-label={`${DAY_NAMES[d]} opening time`}
                          value={day.opens}
                          onChange={(e) => setDay(d, { opens: e.target.value })}
                          className="w-0 min-w-0 flex-1 rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
                        />
                        <span className="text-xs text-gray-500">to</span>
                        <input
                          type="time"
                          name={`day${d}.closesAt`}
                          aria-label={`${DAY_NAMES[d]} closing time`}
                          value={day.closes}
                          onChange={(e) => setDay(d, { closes: e.target.value })}
                          className="w-0 min-w-0 flex-1 rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
                        />
                      </div>
                    ) : (
                      <span className="text-sm text-gray-500">Closed all day</span>
                    )}
                    {d === firstOpen && (
                      <button type="button" onClick={() => copyToAll(d)} className="text-xs font-bold whitespace-nowrap text-brand-700 underline">
                        Use for all open days
                      </button>
                    )}
                  </div>
                  {err(`day${d}`) && <p className="mt-1 text-xs font-medium text-red-600">{err(`day${d}`)}</p>}
                </li>
              );
            })}
          </ul>
          <div className="max-w-56">
            <TimeInput name="lastOrderTime" label="Stop taking orders at (optional)" defaultValue={schedule.lastOrderTime} state={state} />
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-gray-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-gray-900">2. Pickup from your store</h2>
            <Switch name="pickupEnabled" checked={pickup} onChange={setPickup} label={pickup ? "On" : "Off"} />
          </div>
          {pickup ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <TimeInput name="pickupStart" label="Pickup from" defaultValue={schedule.pickupStart} state={state} />
                <TimeInput name="pickupEnd" label="Pickup until" defaultValue={schedule.pickupEnd} state={state} />
              </div>
              {err("pickupStart") ? (
                <p className="text-xs font-medium text-red-600">{err("pickupStart")}</p>
              ) : (
                <p className="text-xs text-gray-500">Leave blank to allow pickup whenever the store is open.</p>
              )}
              <label className="block max-w-64 text-xs font-semibold text-gray-700">
                Time needed to prepare an order
                <select
                  name="pickupPrepMinutes"
                  defaultValue={String(schedule.pickupPrepMinutes)}
                  className="mt-1 block w-full rounded-xl border border-gray-300 bg-white px-2 py-2 text-sm"
                >
                  {[15, 30, 45, 60, 90, 120, 180].map((m) => (
                    <option key={m} value={m}>
                      {m < 60 ? `${m} minutes` : `${m / 60} hour${m === 60 ? "" : "s"}`}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block font-normal text-gray-500">The earliest pickup time customers can choose is this far ahead.</span>
              </label>
            </>
          ) : (
            <>
              <input type="hidden" name="pickupStart" value={schedule.pickupStart ?? ""} />
              <input type="hidden" name="pickupEnd" value={schedule.pickupEnd ?? ""} />
              <input type="hidden" name="pickupPrepMinutes" value={schedule.pickupPrepMinutes} />
              <p className="text-sm text-gray-500">Pickup is off. Customers can&apos;t reserve and collect.</p>
            </>
          )}
        </section>

        <section className={cx("space-y-3 rounded-2xl border p-4", delivery ? "border-brand-200 bg-brand-50/40" : "border-gray-200")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-gray-900">3. Delivery to customers</h2>
            <Switch name="deliveryEnabled" checked={delivery} onChange={setDelivery} label={delivery ? "On" : "Off"} />
          </div>
          {delivery && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-gray-700">
                  Delivery opens
                  <input type="time" name="deliveryStart" value={deliveryFrom} onChange={(e) => setDeliveryFrom(e.target.value)} className="mt-1 block w-full rounded-xl border border-gray-300 bg-white px-2 py-2 text-sm" />
                </label>
                <label className="block text-xs font-semibold text-gray-700">
                  Delivery closes
                  <input type="time" name="deliveryEnd" value={deliveryTo} onChange={(e) => setDeliveryTo(e.target.value)} className="mt-1 block w-full rounded-xl border border-gray-300 bg-white px-2 py-2 text-sm" />
                </label>
              </div>
              {err("deliveryStart") && <p className="text-xs font-medium text-red-600">{err("deliveryStart")}</p>}
              <label className="block max-w-56 text-xs font-semibold text-gray-700">
                Last delivery order (optional)
                <input type="time" name="lastDeliveryOrderTime" value={lastDelivery} onChange={(e) => setLastDelivery(e.target.value)} className="mt-1 block w-full rounded-xl border border-gray-300 bg-white px-2 py-2 text-sm" />
              </label>
            </>
          )}
          {!delivery && (
            <>
              <input type="hidden" name="deliveryStart" value={deliveryFrom} />
              <input type="hidden" name="deliveryEnd" value={deliveryTo} />
              <input type="hidden" name="lastDeliveryOrderTime" value={lastDelivery} />
            </>
          )}
          <p className={cx("text-sm", delivery ? "font-semibold text-brand-900" : "text-gray-500")}>{deliverySummary}</p>
        </section>

        {setup && <input type="hidden" name="finishSetup" value="1" />}
        <SubmitButton className="w-full" pending={submit.pending}>
          {setup ? "Save hours and open my dashboard" : "Save hours"}
        </SubmitButton>
      </fieldset>
      <FormMessage state={state} />
    </form>
  );
}
