import "server-only";
import { randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  signSession,
  verifySession,
  type SessionPayload,
} from "./session-token";

/**
 * Signs the user in on this device: records a server-side session and sets
 * the cookie that points to it. Any session this browser already had is ended.
 */
export async function createSession(payload: Omit<SessionPayload, "sid">) {
  const { db } = await import("./db");
  const jar = await cookies();
  const previous = await verifySession(jar.get(SESSION_COOKIE)?.value);
  if (previous?.sid) await db.userSession.updateMany({ where: { id: previous.sid, revokedAt: null }, data: { revokedAt: new Date() } });
  const sid = randomBytes(24).toString("base64url");
  const ua = (await headers()).get("user-agent")?.slice(0, 200) ?? null;
  await db.userSession.create({
    data: { id: sid, userId: payload.uid, expiresAt: new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000), userAgent: ua },
  });
  const token = await signSession({ ...payload, sid });
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function readSession() {
  return verifySession((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Signs out this device: the session is revoked on the server, so a copied cookie stops working too. */
export async function destroySession() {
  const jar = await cookies();
  const session = await verifySession(jar.get(SESSION_COOKIE)?.value);
  if (session?.sid) {
    const { db } = await import("./db");
    await db.userSession.updateMany({ where: { id: session.sid, revokedAt: null }, data: { revokedAt: new Date() } });
  }
  jar.delete(SESSION_COOKIE);
}
