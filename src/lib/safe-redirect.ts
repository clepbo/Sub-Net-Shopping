/**
 * A same-site path for `?next=`-style redirects, or null. Rejects anything a
 * browser could read as another site: "//evil.com", "/\\evil.com", and
 * control characters or backslashes anywhere.
 */
export function safeRedirectPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 500) return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return null;
  return value;
}
