// Shrinks photos in the browser before upload, so big phone pictures
// (often 3–8 MB) fit the upload limit and load quickly for shoppers.

export const MAX_EDGE = 1600;
const TARGET_BYTES = 1.5 * 1024 * 1024;

/** Longest side scaled down to `max`, keeping the aspect ratio. */
export function fitWithin(width: number, height: number, max = MAX_EDGE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close?: () => void }> {
  if ("createImageBitmap" in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      // Fall through to <img>, which also handles formats some browsers' bitmaps don't.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/**
 * Returns a JPEG (or the original, if it's already small and a supported
 * type). Throws if the browser can't read the image at all.
 */
export async function shrinkImage(file: File): Promise<File> {
  const supported = ["image/jpeg", "image/png", "image/webp"].includes(file.type);
  if (supported && file.size <= 600 * 1024) return file;
  const img = await decode(file);
  const { width, height } = fitWithin(img.width, img.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; // transparent PNGs get a white background as JPEG
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img.source, 0, 0, width, height);
  img.close?.();
  let quality = 0.85;
  let blob: Blob | null = null;
  for (let i = 0; i < 4; i++) {
    blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
    if (!blob || blob.size <= TARGET_BYTES) break;
    quality -= 0.15;
  }
  if (!blob) throw new Error("Couldn't read that photo");
  const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
  return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
}
