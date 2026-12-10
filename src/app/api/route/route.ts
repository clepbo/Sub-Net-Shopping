import { NextResponse, type NextRequest } from "next/server";
import { getRoute, parsePoint, routeRateLimited, RoutingError } from "@/lib/routing";

/**
 * In-app directions: GET /api/route?from=lat,lng&to=lat,lng[&label=...]
 * Returns the road route, its distance and time, and turn-by-turn steps.
 */
export async function GET(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip");
  if (routeRateLimited(ip)) return NextResponse.json({ error: "Too many direction requests. Try again in a few minutes." }, { status: 429 });

  const sp = req.nextUrl.searchParams;
  const from = parsePoint(sp.get("from"));
  const to = parsePoint(sp.get("to"));
  if (!from || !to) return NextResponse.json({ error: "Give a start and end point as lat,lng." }, { status: 400 });
  const label = (sp.get("label") ?? "").replace(/[^\p{L}\p{N} '&.,-]/gu, "").slice(0, 60) || undefined;

  try {
    const route = await getRoute(from, to, label);
    return NextResponse.json(route, { headers: { "Cache-Control": "private, max-age=60" } });
  } catch (e) {
    const message = e instanceof RoutingError ? e.message : "Directions aren't available right now.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
