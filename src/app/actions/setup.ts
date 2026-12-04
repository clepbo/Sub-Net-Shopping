"use server";

import { redirect } from "next/navigation";
import { createSession } from "@/lib/session";
import { formValues, type ActionState } from "@/lib/action-state";
import { fieldErrors, firstAdminSetup } from "@/lib/validation";
import { createFirstAdmin, setupCodeMatches, setupOpen, SetupClosedError } from "@/lib/setup";
import { clientIp, lockedFor, recordAttempt } from "@/lib/throttle";
import { db } from "@/lib/db";

export async function setupFirstAdmin(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const values = formValues(formData);
  delete values.code;
  if (!(await setupOpen())) return { error: "Setup is closed. Sign in instead." };
  const ip = await clientIp();
  const wait = await lockedFor("setup", "setup", ip);
  if (wait) return { error: `Too many wrong codes. Try again in ${wait} minute${wait === 1 ? "" : "s"}.`, values };

  const parsed = firstAdminSetup.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const d = parsed.data;
  if (!setupCodeMatches(d.code)) {
    await recordAttempt("setup", "setup", ip, false);
    return { fieldErrors: { code: "That setup code isn't right. Copy it again from Vercel." }, values };
  }
  const taken = await db.user.findFirst({ where: { OR: [{ email: d.email }, { phone: d.phone }] }, select: { email: true } });
  if (taken) {
    return { fieldErrors: taken.email === d.email ? { email: "This email already has an account. Use another one for the admin." } : { phone: "This phone number already has an account." }, values };
  }

  let admin;
  try {
    admin = await createFirstAdmin({ firstName: d.firstName, lastName: d.lastName, email: d.email, phone: d.phone, password: d.password });
  } catch (err) {
    if (err instanceof SetupClosedError) return { error: "An admin was just created. Sign in instead." };
    throw err;
  }
  await createSession({ uid: admin.id, role: admin.role, ver: admin.sessionVersion });
  redirect("/admin?setup=1");
}
