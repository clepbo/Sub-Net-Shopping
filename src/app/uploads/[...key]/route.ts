import { readFile } from "node:fs/promises";
import path from "node:path";
import { PRIVATE_BLOB_PREFIX, readPrivateBlob, UPLOAD_ROOT } from "@/lib/storage";
import { db } from "@/lib/db";

const CONTENT_TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

// Serves files written by the local or database storage drivers. Keys are
// random UUIDs, so responses can be cached forever.
export async function GET(_req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params;
  // Images in a private Vercel Blob store.
  if (key[0] === PRIVATE_BLOB_PREFIX.slice(0, -1) && key.length > 1) {
    const blob = await readPrivateBlob(key.slice(1).join("/")).catch(() => null);
    if (!blob) return new Response("Not found", { status: 404 });
    return new Response(blob.stream, {
      headers: { "Content-Type": blob.contentType, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
    });
  }
  const file = path.resolve(/*turbopackIgnore: true*/ UPLOAD_ROOT, ...key);
  const type = CONTENT_TYPES[path.extname(file).toLowerCase()];
  if (!file.startsWith(UPLOAD_ROOT + path.sep) || !type) return new Response("Not found", { status: 404 });
  try {
    const data = await readFile(file);
    return new Response(data, {
      headers: {
        "Content-Type": type,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    // Not on disk: it may have been stored in the database.
    const stored = await db.storedFile.findUnique({ where: { key: key.join("/") } }).catch(() => null);
    if (!stored) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(stored.data), {
      headers: {
        "Content-Type": stored.contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
}
