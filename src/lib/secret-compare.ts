import { createHash, timingSafeEqual } from "node:crypto";

/** "Bearer <secret>" check in constant time; false when the secret isn't configured. */
export function bearerMatches(header: string | null, secret: string | undefined) {
  if (!secret || secret.length < 16 || !header?.startsWith("Bearer ")) return false;
  // Hashing first gives equal-length inputs, so the comparison can't leak the length.
  const a = createHash("sha256").update(header.slice(7)).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}
