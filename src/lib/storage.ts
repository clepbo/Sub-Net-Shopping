import "server-only";
// File storage for logos and product images (PRD §8: images live in
// storage, the database keeps only the URL and key).
//
// - "blob": Vercel Blob. Chosen automatically when BLOB_READ_WRITE_TOKEN is
//   set, which is how it runs on Vercel (the filesystem there is read-only).
// - "database": keeps the image in Postgres (StoredFile). The automatic
//   choice on Vercel when Blob isn't connected, so uploads work out of the box.
// - "local": writes to UPLOAD_DIR (default ./uploads). For development and
//   single-server hosting.
// "database" and "local" files are served by app/uploads/[...key]/route.ts.
//
// Override the choice with STORAGE_DRIVER.
import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, get, put } from "@vercel/blob";

export interface StorageDriver {
  put(key: string, data: Buffer, contentType: string): Promise<{ url: string }>;
  /** Deletes a file previously returned by put(); ignores URLs it doesn't own. */
  delete(url: string): Promise<void>;
}

export const UPLOAD_ROOT = path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads"));

const localDriver: StorageDriver = {
  async put(key, data) {
    const file = path.join(/*turbopackIgnore: true*/ UPLOAD_ROOT, key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data);
    return { url: `/uploads/${key}` };
  },
  async delete(url) {
    if (!url.startsWith("/uploads/")) return;
    const file = path.resolve(/*turbopackIgnore: true*/ UPLOAD_ROOT, url.slice("/uploads/".length));
    if (file.startsWith(UPLOAD_ROOT + path.sep)) await unlink(file).catch(() => {});
  },
};

/** Path prefix for images in a private Blob store, served through /uploads/b/... */
export const PRIVATE_BLOB_PREFIX = "b/";

/**
 * Blob stores are public or private. BLOB_ACCESS can say which; otherwise a
 * public upload is tried first and a private store is detected from its refusal.
 */
let blobAccess: "public" | "private" | null =
  process.env.BLOB_ACCESS === "private" ? "private" : process.env.BLOB_ACCESS === "public" ? "public" : null;

const blobDriver: StorageDriver = {
  async put(key, data, contentType) {
    // Keys already contain a random UUID, so no extra suffix is needed.
    if (blobAccess !== "private") {
      try {
        const blob = await put(key, data, { access: "public", contentType, addRandomSuffix: false });
        blobAccess = "public";
        return { url: blob.url };
      } catch (err) {
        if (!(err instanceof Error && /private/i.test(err.message))) throw err;
        blobAccess = "private";
      }
    }
    // Private store: the app serves the file, as the Blob URL needs a token to read.
    await put(key, data, { access: "private", contentType, addRandomSuffix: false });
    return { url: `/uploads/${PRIVATE_BLOB_PREFIX}${key}` };
  },
  async delete(url) {
    if (url.startsWith(`/uploads/${PRIVATE_BLOB_PREFIX}`)) {
      await del(url.slice(`/uploads/${PRIVATE_BLOB_PREFIX}`.length)).catch(() => {});
      return;
    }
    if (!/^https:\/\/[^/]+\.blob\.vercel-storage\.com\//.test(url)) return;
    await del(url).catch(() => {});
  },
};

/** Reads an image from a private Blob store (for /uploads/b/...). */
export async function readPrivateBlob(key: string) {
  const r = await get(key, { access: "private" });
  if (!r || r.statusCode !== 200) return null;
  return { stream: r.stream, contentType: r.blob.contentType ?? "application/octet-stream" };
}

const databaseDriver: StorageDriver = {
  async put(key, data, contentType) {
    const { db } = await import("./db");
    await db.storedFile.create({ data: { key, contentType, data: new Uint8Array(data) } });
    return { url: `/uploads/${key}` };
  },
  async delete(url) {
    if (!url.startsWith("/uploads/")) return;
    const { db } = await import("./db");
    await db.storedFile.deleteMany({ where: { key: url.slice("/uploads/".length) } });
  },
};

/** The storage in use: Blob if connected; on Vercel without it, the database; otherwise local files. */
export function storageDriverName() {
  const blobConnected = Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
  return process.env.STORAGE_DRIVER ?? (blobConnected ? "blob" : process.env.VERCEL ? "database" : "local");
}

function driver(): StorageDriver {
  const name = storageDriverName();
  if (name === "blob") return blobDriver;
  if (name === "database") return databaseDriver;
  if (name === "local") return localDriver;
  throw new Error(`Unknown STORAGE_DRIVER "${name}"`);
}

export const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
/** Phones shrink photos before upload (components/image-input.tsx), so this is rarely reached. */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

/** Validates and stores an uploaded image. Throws with a user-facing message. */
export async function storeImage(file: File, folder: string): Promise<{ url: string; key: string }> {
  const ext = IMAGE_TYPES[file.type];
  if (!ext) throw new Error("Upload a JPG, PNG or WebP photo");
  if (file.size > MAX_IMAGE_BYTES) throw new Error("That photo is too large (over 2 MB). Try a smaller one");
  const data = Buffer.from(await file.arrayBuffer());
  if (!matchesSignature(data, ext)) throw new Error("That file doesn't look like a valid image");
  const key = `${folder}/${randomUUID()}.${ext}`;
  const { url } = await driver().put(key, data, file.type);
  return { url, key };
}

export function deleteStoredFile(url: string) {
  return driver().delete(url);
}

/** Checks magic bytes so a renamed file can't pose as an image. */
function matchesSignature(data: Buffer, ext: string) {
  if (ext === "jpg") return data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  if (ext === "png") return data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (ext === "webp") return data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP";
  return false;
}
