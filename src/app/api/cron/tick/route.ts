import { NextResponse } from "next/server";
import { runBackgroundJobs } from "@/lib/jobs";
import { bearerMatches } from "@/lib/secret-compare";

export const maxDuration = 300;

/**
 * Expires unpaid orders, sends pickup reminders and (from 22:00 Lagos time,
 * once a day) pays supermarkets. Vercel Cron calls it
 * (with "Authorization: Bearer $CRON_SECRET"); for reminders on time, also
 * call it every 5 minutes from a free scheduler such as cron-job.org.
 */
export async function GET(request: Request) {
  // Fails closed when CRON_SECRET isn't set; constant-time comparison.
  if (!bearerMatches(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await runBackgroundJobs());
}
