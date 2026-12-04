/* eslint-disable @next/next/no-img-element -- uploaded at runtime */
import { UserRound } from "lucide-react";
import { cx } from "./ui";

/** A rider's face photo, round, with a placeholder when there isn't one. */
export function RiderPhoto({ url, name, size = "md" }: { url: string | null; name: string; size?: "sm" | "md" | "lg" }) {
  const box = size === "lg" ? "h-20 w-20" : size === "sm" ? "h-9 w-9" : "h-14 w-14";
  if (url) return <img src={url} alt={`${name}, your rider`} className={cx(box, "shrink-0 rounded-full border-2 border-white object-cover shadow")} />;
  return (
    <span className={cx(box, "flex shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-400")} aria-hidden>
      <UserRound className="h-1/2 w-1/2" />
    </span>
  );
}
