import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "../safe-redirect";

describe("safeRedirectPath", () => {
  it("keeps same-site paths", () => {
    expect(safeRedirectPath("/checkout/abc?x=1")).toBe("/checkout/abc?x=1");
  });
  it("rejects anything that could leave the site", () => {
    for (const v of ["//evil.com", "/\\evil.com", "https://evil.com", "evil.com", "/\tevil", "/a\\b", "", null, undefined, 5]) {
      expect(safeRedirectPath(v)).toBeNull();
    }
  });
});
