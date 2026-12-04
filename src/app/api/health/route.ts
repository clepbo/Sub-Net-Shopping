import { NextResponse } from "next/server";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { isStaging } from "@/lib/database-url";
import { setupState } from "@/lib/setup";
import { sessionConfigured } from "@/lib/session-token";

/**
 * Public status for checking a deployment: which commit is live, which
 * database it uses (never the URL), and whether first-admin setup is open.
 */
export async function GET() {
  await connection();
  let database: "ok" | "unreachable" = "ok";
  let setup: string = "unknown";
  try {
    await db.$queryRaw`SELECT 1`;
    setup = await setupState();
  } catch {
    database = "unreachable";
  }
  return NextResponse.json(
    {
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
      branch: process.env.VERCEL_GIT_COMMIT_REF ?? null,
      environment: process.env.VERCEL_ENV ?? "development",
      databaseTarget: isStaging() && process.env.DATABASE_URL_STAGING ? "staging" : "default (DATABASE_URL)",
      database,
      setup,
      // Sign-in fails without this (sessions can't be created).
      sessionSecretOk: sessionConfigured(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
