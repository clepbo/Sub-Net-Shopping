import "server-only";
// Road directions from an OSRM-compatible routing service, so people get
// turn-by-turn directions inside SubNet instead of being sent to Google Maps.
//
// ROUTING_URL points at the service (no trailing slash). The default is the
// public OSRM demo server, which is fine for testing but has a fair-use
// policy; for production run your own OSRM (it's free, with Nigeria's map
// data from Geofabrik) or use a hosted OSRM-compatible provider.
import { toRouteStep, type LatLng, type OsrmStep, type Route } from "./route-steps";

const DEFAULT_ROUTING_URL = "https://router.project-osrm.org";
const TIMEOUT_MS = 8000;
const CACHE_MS = 5 * 60_000;

export function routingBaseUrl() {
  const url = (process.env.ROUTING_URL || DEFAULT_ROUTING_URL).replace(/\/+$/, "");
  return url.startsWith("https://") || process.env.NODE_ENV !== "production" ? url : DEFAULT_ROUTING_URL;
}

/** Points must be real coordinates; directions only make sense in Nigeria and nearby. */
export function validPoint(p: LatLng) {
  return Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.lat >= 2 && p.lat <= 16 && p.lng >= 0 && p.lng <= 16;
}

export function parsePoint(v: string | null): LatLng | null {
  if (!v || v.length > 40) return null;
  const m = /^(-?\d{1,3}(?:\.\d{1,8})?),(-?\d{1,3}(?:\.\d{1,8})?)$/.exec(v.trim());
  if (!m) return null;
  const p = { lat: Number(m[1]), lng: Number(m[2]) };
  return validPoint(p) ? p : null;
}

// Rounded to ~10 m so a rider standing still doesn't miss the cache.
const cache = new Map<string, { at: number; route: Route }>();
const key = (a: LatLng, b: LatLng) => [a.lat, a.lng, b.lat, b.lng].map((n) => n.toFixed(4)).join(",");

export class RoutingError extends Error {}

export async function getRoute(from: LatLng, to: LatLng, destinationLabel?: string): Promise<Route> {
  const k = key(from, to) + (destinationLabel ?? "");
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.route;

  const coords = `${from.lng.toFixed(6)},${from.lat.toFixed(6)};${to.lng.toFixed(6)},${to.lat.toFixed(6)}`;
  const url = `${routingBaseUrl()}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true&alternatives=false`;
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: "application/json" }, cache: "no-store", redirect: "error" });
  } catch {
    throw new RoutingError("The directions service didn't answer.");
  }
  if (!res.ok) throw new RoutingError(`The directions service returned ${res.status}.`);
  const data = (await res.json().catch(() => null)) as {
    code?: string;
    routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] }; legs: { steps: OsrmStep[] }[] }[];
  } | null;
  const r = data?.code === "Ok" ? data.routes?.[0] : undefined;
  if (!r) throw new RoutingError("No road route was found between these places.");

  const route: Route = {
    distance: r.distance,
    duration: r.duration,
    path: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    steps: r.legs.flatMap((l) => l.steps).map((s) => toRouteStep(s, destinationLabel)),
  };
  if (cache.size > 500) cache.clear();
  cache.set(k, { at: Date.now(), route });
  return route;
}

// Each function instance keeps its own count; enough to stop someone using
// us as a free routing proxy, generous enough for a rider re-routing.
const hits = new Map<string, number[]>();
const LIMIT = 120;
const WINDOW_MS = 10 * 60_000;

export function routeRateLimited(ip: string | null, now = Date.now()) {
  const id = ip ?? "unknown";
  const recent = (hits.get(id) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(id, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > LIMIT;
}
