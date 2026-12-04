import "server-only";
// One-time setup: creates the first admin from the browser. It only works while
// SETUP_CODE is set (16+ characters) and no admin exists yet, so it switches
// itself off as soon as it has been used.
import { timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { hashPassword } from "./password";

export const MIN_SETUP_CODE = 16;

function configuredCode() {
  const code = process.env.SETUP_CODE?.trim();
  return code && code.length >= MIN_SETUP_CODE ? code : null;
}

/** Whether /setup should be shown at all. */
export async function setupOpen() {
  return (await setupState()) === "open";
}

/**
 * Why setup is or isn't available. Once an admin exists it's simply "closed"
 * (the page then 404s); before that, the page explains what's missing.
 */
export async function setupState(): Promise<"open" | "reset" | "closed" | "no-code" | "short-code"> {
  const raw = process.env.SETUP_CODE?.trim();
  const valid = Boolean(raw && raw.length >= MIN_SETUP_CODE);
  if ((await db.user.count({ where: { role: "ADMIN" } })) > 0) {
    // With an admin already there, a set code allows resetting an admin's password instead.
    return valid ? "reset" : "closed";
  }
  if (!raw) return "no-code";
  if (!valid) return "short-code";
  return "open";
}

/** Sets a new password on an existing admin and signs out their other sessions. Null if no such admin. */
export async function resetAdminPassword(email: string, password: string) {
  const admin = await db.user.findFirst({ where: { email, role: "ADMIN" } });
  if (!admin) return null;
  const updated = await db.user.update({
    where: { id: admin.id },
    data: { passwordHash: await hashPassword(password), status: "ACTIVE", sessionVersion: { increment: 1 } },
  });
  await db.authAttempt.deleteMany({ where: { kind: "login", identifier: { in: [admin.email, admin.phone] } } });
  await db.activityLog.create({ data: { actorId: admin.id, action: "admin.password_reset_via_setup", targetType: "user", targetId: admin.id, details: email } });
  return updated;
}

export function setupCodeMatches(given: string) {
  const code = configuredCode();
  if (!code) return false;
  const a = Buffer.from(given.trim());
  const b = Buffer.from(code);
  return a.length === b.length && timingSafeEqual(a, b);
}

export class SetupClosedError extends Error {}

/**
 * Creates the first admin. A transaction-scoped lock and a re-check mean two
 * people submitting at once can't both create one.
 */
export async function createFirstAdmin(input: { firstName: string; lastName: string; email: string; phone: string; password: string }) {
  const passwordHash = await hashPassword(input.password);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(424242)`;
    if ((await tx.user.count({ where: { role: "ADMIN" } })) > 0) throw new SetupClosedError("An admin already exists");
    const admin = await tx.user.create({
      data: { role: "ADMIN", firstName: input.firstName, lastName: input.lastName, email: input.email, phone: input.phone, passwordHash },
    });
    await tx.activityLog.create({ data: { actorId: admin.id, action: "admin.created_via_setup", targetType: "user", targetId: admin.id, details: input.email } });
    return admin;
  });
}
