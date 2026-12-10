"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  CornerUpLeft,
  CornerUpRight,
  ExternalLink,
  Flag,
  ListOrdered,
  LocateFixed,
  Maximize2,
  Minimize2,
  Navigation,
  RotateCw,
  Undo2,
  X,
} from "lucide-react";
import {
  distanceFromPath,
  formatDistance,
  formatDuration,
  metresBetween,
  nextStepIndex,
  type LatLng,
  type Route,
  type StepIcon,
} from "@/lib/route-steps";
import { buttonClass, cx } from "../ui";
import type { MapPoint } from "./leaflet-map";
import type { Me } from "./route-map";

const RouteMap = dynamic(() => import("./route-map"), {
  ssr: false,
  loading: () => <div className="flex h-full w-full items-center justify-center bg-gray-100 text-sm text-gray-500">Loading map…</div>,
});

const ICONS: Record<StepIcon, typeof ArrowUp> = {
  depart: Navigation,
  arrive: Flag,
  left: CornerUpLeft,
  right: CornerUpRight,
  "slight-left": ArrowUpLeft,
  "slight-right": ArrowUpRight,
  straight: ArrowUp,
  uturn: Undo2,
  roundabout: RotateCw,
};

/** Off the line by this much and we ask for a new route. */
const OFF_ROUTE_M = 70;
const MIN_REROUTE_MS = 15_000;

type GeoState = "idle" | "locating" | "live" | "denied" | "unavailable";

function googleUrl(to: LatLng) {
  return `https://www.google.com/maps/dir/?api=1&destination=${to.lat},${to.lng}`;
}

/** Metres left along the path from the point nearest `p`. */
function remainingAlong(p: LatLng, path: [number, number][]) {
  if (path.length < 2) return 0;
  let idx = 0;
  let best = Infinity;
  path.forEach(([lat, lng], i) => {
    const d = metresBetween(p, { lat, lng });
    if (d < best) {
      best = d;
      idx = i;
    }
  });
  let total = best;
  for (let i = idx; i < path.length - 1; i++) total += metresBetween({ lat: path[i][0], lng: path[i][1] }, { lat: path[i + 1][0], lng: path[i + 1][1] });
  return total;
}

/**
 * Turn-by-turn directions inside SubNet: the road route on our own map, the
 * next turn, time and distance left, and a live "you are here" dot that
 * follows the traveller and re-routes when they go off course.
 */
export function Directions({
  destination,
  points = [],
  fallbackOrigin,
  startOpen = false,
  buttonLabel = "Get directions",
  mapClassName = "h-72",
  fullScreenOnOpen = false,
  buttonVariant = "primary",
}: {
  destination: LatLng & { label: string };
  /** Other places to mark (store, customer…). The destination is always marked. */
  points?: MapPoint[];
  /** Used when the device won't share its location (e.g. the rider's last known spot). */
  fallbackOrigin?: LatLng | null;
  startOpen?: boolean;
  buttonLabel?: string;
  mapClassName?: string;
  /** Open straight into full-screen navigation, and close back to the button. */
  fullScreenOnOpen?: boolean;
  buttonVariant?: "primary" | "secondary";
}) {
  const [open, setOpen] = useState(startOpen);
  const [full, setFull] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const [geo, setGeo] = useState<GeoState>("idle");
  const [me, setMe] = useState<Me | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [follow, setFollow] = useState(true);
  const lastFetch = useRef<{ at: number; from: LatLng } | null>(null);
  const watchId = useRef<number | null>(null);
  const destKey = `${destination.lat},${destination.lng}`;

  const fetchRoute = useCallback(
    async (from: LatLng) => {
      lastFetch.current = { at: Date.now(), from };
      setLoading(true);
      try {
        const q = new URLSearchParams({
          from: `${from.lat.toFixed(6)},${from.lng.toFixed(6)}`,
          to: `${destination.lat.toFixed(6)},${destination.lng.toFixed(6)}`,
          label: destination.label,
        });
        const res = await fetch(`/api/route?${q}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Directions aren't available right now.");
        setRoute(data as Route);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Directions aren't available right now.");
      } finally {
        setLoading(false);
      }
    },
    // Re-create only when the destination changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [destKey, destination.label],
  );

  // Start or stop watching the device's location with the panel.
  useEffect(() => {
    if (!open) return;
    if (!("geolocation" in navigator)) {
      queueMicrotask(() => setGeo("unavailable"));
      if (fallbackOrigin) queueMicrotask(() => void fetchRoute(fallbackOrigin));
      return;
    }
    queueMicrotask(() => setGeo("locating"));
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
        setMe(p);
        setGeo("live");
      },
      (err) => {
        setGeo(err.code === err.PERMISSION_DENIED ? "denied" : "unavailable");
        if (fallbackOrigin && !lastFetch.current) void fetchRoute(fallbackOrigin);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    return () => {
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    };
    // fallbackOrigin is a fresh object each render; its value only matters at start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fetchRoute]);

  // First route as soon as we know where they are; a new one when they stray.
  useEffect(() => {
    if (!me || loading) return;
    const last = lastFetch.current;
    const offRoute = route ? distanceFromPath(me, route.path) > OFF_ROUTE_M + (me.accuracy ?? 0) / 2 : false;
    if (!last || (offRoute && Date.now() - last.at > MIN_REROUTE_MS)) void fetchRoute(me);
  }, [me, route, loading, fetchRoute]);

  const close = useCallback(() => {
    setFull(false);
    if (fullScreenOnOpen) setOpen(false);
  }, [fullScreenOnOpen]);

  // Full screen hides the page behind it.
  useEffect(() => {
    if (!full) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [full, close]);


  const markers: MapPoint[] = [
    ...points.filter((p) => metresBetween(p, destination) > 5),
    { lat: destination.lat, lng: destination.lng, label: destination.label, color: "#dc2626" },
  ];

  const here = me ?? (geo === "denied" || geo === "unavailable" ? fallbackOrigin ?? null : null);
  const nextIdx = route && here ? nextStepIndex(here, route.steps, route.path) : 0;
  const next = route?.steps[nextIdx];
  const toNext = next && here ? metresBetween(here, next.at) : next?.distance ?? 0;
  const left = route ? (here ? remainingAlong(here, route.path) : route.distance) : 0;
  const timeLeft = route && route.distance > 0 ? (route.duration * left) / route.distance : 0;
  const arrived = route !== null && here !== null && metresBetween(here, destination) < 40;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          if (fullScreenOnOpen) setFull(true);
        }}
        className={cx(buttonClass(buttonVariant), "w-full")}
      >
        <Navigation className="h-4 w-4" aria-hidden /> {buttonLabel}
      </button>
    );
  }

  const NextIcon = next ? ICONS[arrived ? "arrive" : next.icon] : Navigation;

  const banner = (
    <div className="flex items-center gap-3 rounded-2xl bg-brand-800 p-3 text-white" role="status" aria-live="polite">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-700">
        <NextIcon className="h-7 w-7" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        {arrived ? (
          <p className="text-lg leading-tight font-extrabold">You&apos;ve arrived at {destination.label}</p>
        ) : next ? (
          <>
            <p className="text-2xl leading-none font-black">{formatDistance(toNext)}</p>
            <p className="mt-0.5 truncate text-sm font-semibold text-brand-100">{next.instruction}</p>
          </>
        ) : (
          <p className="text-sm font-semibold">
            {geo === "locating" ? "Finding your location…" : loading ? "Finding the best route…" : error ?? "Getting directions…"}
          </p>
        )}
      </div>
    </div>
  );

  const summary = (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        {route ? (
          <p className="text-lg font-black text-gray-900">
            {formatDuration(timeLeft)} <span className="text-base font-bold text-gray-500">· {formatDistance(left)}</span>
          </p>
        ) : (
          <p className="text-sm font-semibold text-gray-600">{loading ? "Finding the best route…" : "No route yet"}</p>
        )}
        <p className="truncate text-xs text-gray-500">
          To {destination.label}
          {geo === "live" ? " · live location on" : geo === "denied" ? " · location blocked" : ""}
        </p>
      </div>
      <div className="flex shrink-0 gap-1.5">
        {route && (
          <button type="button" onClick={() => setShowSteps((v) => !v)} className={buttonClass("secondary", "sm")} aria-expanded={showSteps}>
            <ListOrdered className="h-4 w-4" aria-hidden />
            <span className="sr-only sm:not-sr-only">Steps</span>
          </button>
        )}
        {full ? (
          <button type="button" onClick={close} className={buttonClass("secondary", "sm")} aria-label="Exit full screen">
            <Minimize2 className="h-4 w-4" aria-hidden />
          </button>
        ) : (
          <button type="button" onClick={() => setFull(true)} className={buttonClass("primary", "sm")} aria-label="Navigate full screen">
            <Maximize2 className="h-4 w-4" aria-hidden /> Navigate
          </button>
        )}
      </div>
    </div>
  );

  const steps = showSteps && route && (
    <ol className="max-h-64 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200 bg-white text-sm">
      {route.steps.map((s, i) => {
        const Icon = ICONS[s.icon];
        return (
          <li key={i} className={cx("flex items-center gap-3 px-3 py-2", i === nextIdx && "bg-brand-50 font-semibold")}>
            <Icon className="h-4 w-4 shrink-0 text-brand-700" aria-hidden />
            <span className="min-w-0 flex-1">{s.instruction}</span>
            {s.distance >= 50 && <span className="shrink-0 text-xs text-gray-500">then {formatDistance(s.distance)}</span>}
          </li>
        );
      })}
    </ol>
  );

  const notices = (
    <>
      {geo === "denied" && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Location is blocked for this site, so the route {fallbackOrigin ? "starts from your last shared spot" : "can't start from where you are"}. Allow location in your browser
          settings for live directions.
        </p>
      )}
      {error && route === null && geo !== "locating" && <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>}
    </>
  );

  const map = (
    <div className="relative h-full w-full">
      <RouteMap
        className="h-full w-full"
        points={markers}
        path={route?.path ?? []}
        me={here ? { ...here } : null}
        follow={follow && full && geo === "live"}
        onUserMove={() => setFollow(false)}
        fitKey={`${destKey}|${route ? route.path.length + ":" + route.distance : "none"}|${full}`}
        sizeKey={String(full)}
      />
      {geo === "live" && full && !follow && (
        <button
          type="button"
          onClick={() => setFollow(true)}
          className="absolute right-3 bottom-3 z-[500] flex h-11 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-bold text-brand-800 shadow-lg"
        >
          <LocateFixed className="h-4 w-4" aria-hidden /> Re-centre
        </button>
      )}
    </div>
  );

  const fallback = (
    <a href={googleUrl(destination)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-gray-500 underline">
      <ExternalLink className="h-3 w-3" aria-hidden /> Open in Google Maps instead
    </a>
  );

  if (full) {
    return (
      <div className="fixed inset-0 z-[60] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label={`Directions to ${destination.label}`}>
        <div className="pt-safe absolute inset-x-0 top-0 z-[600] p-3">{banner}</div>
        <div className="min-h-0 flex-1">{map}</div>
        <div className="pb-safe space-y-2 rounded-t-3xl border-t border-gray-200 bg-white px-4 pt-3 shadow-[0_-8px_24px_rgba(0,0,0,0.08)]">
          {summary}
          {notices}
          {steps}
          <div className="flex items-center justify-between pb-3">
            {fallback}
            <button type="button" onClick={close} className={buttonClass("secondary", "sm")}>
              <X className="h-4 w-4" aria-hidden /> Close
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {banner}
      <div className={cx("overflow-hidden rounded-2xl border border-gray-200", mapClassName)}>{map}</div>
      {summary}
      {notices}
      {steps}
      {fallback}
    </div>
  );
}
