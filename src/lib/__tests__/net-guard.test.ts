import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("SSRF guard", async () => {
  const { isPrivateAddress, assertPublicHttpsUrl } = await import("../net-guard");
  it("flags private, loopback, metadata and CGNAT addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "::ffff:127.0.0.1"]) {
      expect(isPrivateAddress(ip)).toBe(true);
    }
    for (const ip of ["8.8.8.8", "102.89.1.1", "2606:4700::1111"]) expect(isPrivateAddress(ip)).toBe(false);
  });
  it("rejects non-https, raw IPs, credentials and local names", async () => {
    await expect(assertPublicHttpsUrl("http://example.com/a.csv")).rejects.toThrow(/https/);
    await expect(assertPublicHttpsUrl("https://127.0.0.1/a.csv")).rejects.toThrow(/IP/);
    await expect(assertPublicHttpsUrl("https://user:pw@example.com/a.csv")).rejects.toThrow(/password/);
    await expect(assertPublicHttpsUrl("https://localhost/a.csv")).rejects.toThrow();
  });
});
