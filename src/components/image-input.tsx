"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImageUp, Loader2, X } from "lucide-react";
import { shrinkImage } from "@/lib/image-resize";
import { cx } from "./ui";

/**
 * A photo picker that previews the photo and shrinks it on the phone before
 * the form sends it. On phones it offers the camera as well as the gallery.
 */
export function ImageInput({
  name,
  label,
  hint,
  error,
  multiple = false,
  required = false,
  camera,
  shape = "square",
  current,
}: {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  multiple?: boolean;
  required?: boolean;
  /** Word the button for taking a photo (phones offer camera or gallery either way). */
  camera?: boolean;
  shape?: "square" | "wide" | "round";
  /** URL of the image already saved, shown until a new one is picked. */
  current?: string | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [previews, setPreviews] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    setProblem(null);
    if (files.length === 0) return setPreviews([]);
    setBusy(true);
    try {
      const shrunk = await Promise.all(files.slice(0, multiple ? 6 : 1).map(shrinkImage));
      const dt = new DataTransfer();
      shrunk.forEach((f) => dt.items.add(f));
      if (input.current) input.current.files = dt.files;
      setPreviews(shrunk.map((f) => URL.createObjectURL(f)));
    } catch {
      setProblem("We couldn't read that photo. Try a JPG or PNG.");
      if (input.current) input.current.value = "";
      setPreviews([]);
    } finally {
      setBusy(false);
    }
  }

  function clear() {
    if (input.current) input.current.value = "";
    setPreviews([]);
  }

  const box = shape === "wide" ? "h-24 w-40" : shape === "round" ? "h-20 w-20 rounded-full" : "h-20 w-20";
  const shown = previews.length ? previews : current ? [current] : [];
  const message = problem ?? error;
  return (
    <div>
      <span className="mb-1 block text-sm font-semibold text-gray-800">
        {label}
        {!required && <span className="font-normal text-gray-500"> (optional)</span>}
      </span>
      <div className={cx("flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-3", message ? "border-red-400" : "border-gray-300")}>
        {shown.length > 0 ? (
          shown.map((src) => (
            // eslint-disable-next-line @next/next/no-img-element -- local preview or uploaded image
            <img key={src} src={src} alt="" className={cx(box, "shrink-0 overflow-hidden rounded-xl border border-gray-200 object-cover")} />
          ))
        ) : (
          <span className={cx(box, "flex shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-400")}>
            {camera ? <Camera className="h-6 w-6" aria-hidden /> : <ImageUp className="h-6 w-6" aria-hidden />}
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand-50 px-3 py-2 text-sm font-bold text-brand-800 hover:bg-brand-100">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : camera ? <Camera className="h-4 w-4" aria-hidden /> : <ImageUp className="h-4 w-4" aria-hidden />}
            {busy ? "Preparing…" : previews.length ? "Change" : camera ? "Take or choose a photo" : multiple ? "Choose photos" : "Choose a photo"}
            <input
              ref={input}
              type="file"
              name={name}
              accept="image/*"
              multiple={multiple}
              required={required && !current}
              onChange={onChange}
              className="sr-only"
              aria-invalid={message ? true : undefined}
            />
          </label>
          {previews.length > 0 && (
            <button type="button" onClick={clear} className="ml-2 inline-flex items-center gap-1 text-xs font-semibold text-gray-500 hover:text-red-700">
              <X className="h-3.5 w-3.5" aria-hidden /> Remove
            </button>
          )}
          {hint && <p className="text-xs text-gray-500">{hint}</p>}
        </div>
      </div>
      {message && <p className="mt-1 text-xs font-medium text-red-600">{message}</p>}
    </div>
  );
}
