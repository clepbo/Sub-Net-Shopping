import { describe, expect, it } from "vitest";
import { cardinal, formatDistance, formatDuration, instructionFor, nextStepIndex, toRouteStep, type OsrmStep } from "./route-steps";

const step = (type: string, extra: Partial<OsrmStep["maneuver"]> = {}, name = "Sapele Road"): OsrmStep => ({
  distance: 120,
  name,
  maneuver: { type, location: [5.6, 6.3], ...extra },
});

describe("turn-by-turn wording", () => {
  it("describes departures by compass direction", () => {
    expect(instructionFor(step("depart", { bearing_after: 95 }))).toBe("Head east on Sapele Road");
    expect(cardinal(350)).toBe("north");
  });
  it("describes turns, roundabouts and arrival", () => {
    expect(instructionFor(step("turn", { modifier: "left" }))).toBe("Turn left onto Sapele Road");
    expect(instructionFor(step("turn", { modifier: "slight right" }, ""))).toBe("Keep slightly right");
    expect(instructionFor(step("roundabout", { exit: 2 }, "Airport Road"))).toBe("At the roundabout, take the 2nd exit onto Airport Road");
    expect(instructionFor(step("end of road", { modifier: "right" }))).toBe("At the end of the road, turn right onto Sapele Road");
    expect(instructionFor(step("arrive", { modifier: "right" }), "Mid Mart")).toBe("Arrive at Mid Mart, on your right");
  });
  it("maps manoeuvres to icons and points", () => {
    const s = toRouteStep(step("turn", { modifier: "sharp left" }));
    expect(s.icon).toBe("left");
    expect(s.at).toEqual({ lat: 6.3, lng: 5.6 });
    expect(toRouteStep(step("rotary", { exit: 1 })).icon).toBe("roundabout");
  });
  it("formats distance and time", () => {
    expect(formatDistance(20)).toBe("Now");
    expect(formatDistance(347)).toBe("350 m");
    expect(formatDistance(4321)).toBe("4.3 km");
    expect(formatDuration(30)).toBe("1 min");
    expect(formatDuration(3900)).toBe("1 h 05 min");
  });
  it("moves on to the next step once the traveller reaches a turn", () => {
    const steps = [toRouteStep(step("depart")), { ...toRouteStep(step("turn", { modifier: "left", location: [5.61, 6.31] })) }, toRouteStep(step("arrive", { location: [5.62, 6.32] }))];
    const path: [number, number][] = [
      [6.3, 5.6],
      [6.305, 5.605],
      [6.31, 5.61],
      [6.315, 5.615],
      [6.32, 5.62],
    ];
    // Still short of the start point, "head east" comes first.
    expect(nextStepIndex({ lat: 6.2995, lng: 5.5995 }, steps, path)).toBe(0);
    // Standing at the start, the left turn is the next thing to do.
    expect(nextStepIndex({ lat: 6.3, lng: 5.6 }, steps, path)).toBe(1);
    // Half way along the first road, the left turn is next.
    expect(nextStepIndex({ lat: 6.3051, lng: 5.6049 }, steps, path)).toBe(1);
    // Past the turn, arrival is next.
    expect(nextStepIndex({ lat: 6.315, lng: 5.615 }, steps, path)).toBe(2);
  });
});
