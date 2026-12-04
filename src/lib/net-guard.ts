import "server-only";
// Guards server-side fetches of user-supplied URLs (SSRF): https only, and the
// host must resolve to public addresses, checked again on every redirect.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** True for loopback, private, link-local, CGNAT, multicast and other non-public ranges. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === "::" || v === "::1") return true;
    if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(v);
  }
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

export class UnsafeUrlError extends Error {}

export async function assertPublicHttpsUrl(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError("Enter a full link starting with https://");
  }
  if (url.protocol !== "https:") throw new UnsafeUrlError("The link must start with https://");
  if (url.username || url.password) throw new UnsafeUrlError("Links can't contain a username or password");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) throw new UnsafeUrlError("Use a public web address, not an IP");
  const addresses = await lookup(host, { all: true }).catch(() => []);
  if (addresses.length === 0) throw new UnsafeUrlError("That web address can't be found");
  if (addresses.some((a) => isPrivateAddress(a.address))) throw new UnsafeUrlError("Use a public web address");
  return url;
}

/** Fetches a user-supplied URL safely: checks it and each redirect (up to 3), with a size cap. */
export async function safeFetchText(raw: string, opts: { maxBytes: number; timeoutMs: number }) {
  let url = await assertPublicHttpsUrl(raw);
  for (let hop = 0; hop <= 3; hop++) {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(opts.timeoutMs), cache: "no-store" });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = await assertPublicHttpsUrl(new URL(res.headers.get("location")!, url).toString());
      continue;
    }
    if (!res.ok) throw new Error(`The feed returned HTTP ${res.status}`);
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > opts.maxBytes) throw new Error("The feed is too large");
    const reader = res.body?.getReader();
    if (!reader) return "";
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > opts.maxBytes) {
        await reader.cancel();
        throw new Error("The feed is too large");
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString("utf8");
  }
  throw new Error("The feed redirects too many times");
}
