// Turn-by-turn wording for routes from an OSRM-compatible routing service.
// Kept free of server-only imports so the browser and tests can use it.

export type LatLng = { lat: number; lng: number };

export type RouteStep = {
  instruction: string;
  /** Metres covered by this step. */
  distance: number;
  /** Where the manoeuvre happens. */
  at: LatLng;
  /** "left", "right", "straight", "uturn", "arrive", "depart", "roundabout". */
  icon: StepIcon;
};

export type StepIcon = "depart" | "arrive" | "left" | "right" | "slight-left" | "slight-right" | "straight" | "uturn" | "roundabout";

export type Route = {
  /** Metres. */
  distance: number;
  /** Seconds, by car or motorbike in normal traffic. */
  duration: number;
  /** The path to draw, as [lat, lng] pairs. */
  path: [number, number][];
  steps: RouteStep[];
};

/** The subset of an OSRM step we read. */
export type OsrmStep = {
  distance: number;
  name?: string;
  ref?: string;
  maneuver: { type: string; modifier?: string; exit?: number; bearing_after?: number; location: [number, number] };
};

const CARDINALS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

export function cardinal(bearing: number) {
  return CARDINALS[Math.round((((bearing % 360) + 360) % 360) / 45) % 8];
}

const ORDINAL = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

function turnPhrase(modifier: string | undefined) {
  switch (modifier) {
    case "left":
      return "Turn left";
    case "right":
      return "Turn right";
    case "slight left":
      return "Keep slightly left";
    case "slight right":
      return "Keep slightly right";
    case "sharp left":
      return "Turn sharp left";
    case "sharp right":
      return "Turn sharp right";
    case "uturn":
      return "Make a U-turn";
    default:
      return "Continue straight";
  }
}

function iconFor(type: string, modifier: string | undefined): StepIcon {
  if (type === "depart") return "depart";
  if (type === "arrive") return "arrive";
  if (type === "roundabout" || type === "rotary" || type === "roundabout turn" || type === "exit roundabout" || type === "exit rotary") return "roundabout";
  switch (modifier) {
    case "left":
    case "sharp left":
      return "left";
    case "right":
    case "sharp right":
      return "right";
    case "slight left":
      return "slight-left";
    case "slight right":
      return "slight-right";
    case "uturn":
      return "uturn";
    default:
      return "straight";
  }
}

/** A plain-English instruction for one step, e.g. "Turn left onto Sapele Road". */
export function instructionFor(step: OsrmStep, destination = "your destination"): string {
  const { type, modifier, exit, bearing_after } = step.maneuver;
  const road = step.name || step.ref || "";
  const onto = road ? ` onto ${road}` : "";
  switch (type) {
    case "depart":
      return `Head ${cardinal(bearing_after ?? 0)}${road ? ` on ${road}` : ""}`;
    case "arrive":
      return modifier === "left" || modifier === "right" ? `Arrive at ${destination}, on your ${modifier}` : `Arrive at ${destination}`;
    case "roundabout":
    case "rotary":
      return exit ? `At the roundabout, take the ${ORDINAL(exit)} exit${onto}` : `Go through the roundabout${onto}`;
    case "exit roundabout":
    case "exit rotary":
      return `Leave the roundabout${onto}`;
    case "new name":
    case "continue":
      return road ? `Continue on ${road}` : "Continue straight";
    case "merge":
      return `Merge${modifier && modifier !== "straight" ? ` ${modifier.replace("slight ", "")}` : ""}${onto}`;
    case "on ramp":
      return `Take the ramp${onto}`;
    case "off ramp":
      return `Take the exit${onto}`;
    case "fork":
      return `At the fork, keep ${modifier?.includes("left") ? "left" : modifier?.includes("right") ? "right" : "straight"}${onto}`;
    case "end of road":
      return `At the end of the road, ${turnPhrase(modifier).toLowerCase()}${onto}`;
    default:
      return `${turnPhrase(modifier)}${onto}`;
  }
}

export function toRouteStep(step: OsrmStep, destination?: string): RouteStep {
  const [lng, lat] = step.maneuver.location;
  return { instruction: instructionFor(step, destination), distance: step.distance, at: { lat, lng }, icon: iconFor(step.maneuver.type, step.maneuver.modifier) };
}

/** "350 m", "1.2 km", "12 km". */
export function formatDistance(metres: number) {
  if (metres < 50) return "Now";
  if (metres < 1000) return `${Math.round(metres / 10) * 10} m`;
  return metres < 10_000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres / 1000)} km`;
}

/** "4 min", "1 h 05 min". */
export function formatDuration(seconds: number) {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, "0")} min`;
}

/** Metres between two points (haversine). */
export function metresBetween(a: LatLng, b: LatLng) {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Rough distance from a point to the nearest vertex of a path, in metres. */
export function distanceFromPath(p: LatLng, path: [number, number][]) {
  let best = Infinity;
  for (const [lat, lng] of path) best = Math.min(best, metresBetween(p, { lat, lng }));
  return best;
}

function nearestVertex(p: LatLng, path: [number, number][]) {
  let idx = 0;
  let best = Infinity;
  path.forEach(([lat, lng], i) => {
    const d = metresBetween(p, { lat, lng });
    if (d < best) {
      best = d;
      idx = i;
    }
  });
  return idx;
}

/**
 * Index of the next manoeuvre still ahead of the traveller: where they are
 * along the route line, then the first turn beyond that point.
 */
export function nextStepIndex(p: LatLng, steps: RouteStep[], path: [number, number][], passedWithin = 20) {
  if (steps.length === 0) return 0;
  if (path.length < 2) return 0;
  const here = nearestVertex(p, path);
  for (let i = 0; i < steps.length; i++) {
    // GPS rarely sits exactly on the road where the route starts.
    if (steps[i].icon === "depart" && i < steps.length - 1 && metresBetween(p, steps[i].at) < 60) continue;
    const at = nearestVertex(steps[i].at, path);
    if (at > here || (at === here && metresBetween(p, steps[i].at) > passedWithin)) return i;
  }
  return steps.length - 1;
}
