import { describe, expect, it } from "vitest";
import { bearerMatches } from "../secret-compare";

describe("bearerMatches", () => {
  const secret = "cron-secret-0123456789";
  it("accepts only the exact secret", () => {
    expect(bearerMatches(`Bearer ${secret}`, secret)).toBe(true);
    expect(bearerMatches(`Bearer ${secret}x`, secret)).toBe(false);
    expect(bearerMatches(secret, secret)).toBe(false);
    expect(bearerMatches(null, secret)).toBe(false);
  });
  it("fails closed when the secret is missing or too short", () => {
    expect(bearerMatches("Bearer ", undefined)).toBe(false);
    expect(bearerMatches("Bearer short", "short")).toBe(false);
  });
});
