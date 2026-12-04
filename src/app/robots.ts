import type { MetadataRoute } from "next";

// Not a security control (dashboards require sign-in); just keeps private areas out of search results.
export default function robots(): MetadataRoute.Robots {
  const production = !process.env.VERCEL_ENV || process.env.VERCEL_ENV === "production";
  return production
    ? { rules: { userAgent: "*", disallow: ["/admin", "/merchant", "/rider", "/account", "/api/", "/setup", "/checkout", "/cart", "/orders"] } }
    : { rules: { userAgent: "*", disallow: "/" } };
}
