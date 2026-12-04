import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { MIN_SETUP_CODE, setupState } from "@/lib/setup";
import { Notice } from "@/components/ui";
import { AuthLayout } from "@/components/auth-layout";
import { AdminResetForm, SetupForm } from "@/components/forms/setup-form";

export const metadata: Metadata = { title: "Set up SubNet", robots: { index: false } };

/** Creates the first admin. Hidden (404) unless SETUP_CODE is set and no admin exists. */
export default async function SetupPage() {
  // Checked on every visit: it must close the moment an admin exists.
  await connection();
  const state = await setupState();
  if (state === "closed") notFound();
  if (state === "reset") {
    return (
      <AuthLayout
        eyebrow="Setup code"
        title="Reset an admin's password"
        subtitle="An admin account already exists. Enter its email and choose a new password. Delete SETUP_CODE in Vercel when you're done."
      >
        <AdminResetForm />
      </AuthLayout>
    );
  }
  if (state !== "open") {
    return (
      <AuthLayout eyebrow="One-time setup" title="Setup isn't switched on yet" subtitle="No admin exists yet, but this site can't find a valid setup code.">
        <Notice tone="yellow" title={state === "no-code" ? "SETUP_CODE isn't set for this site" : "SETUP_CODE is too short"}>
          {state === "no-code"
            ? "In Vercel → Settings → Environment Variables, add SETUP_CODE for this environment (Preview for staging, Production for the live site), then redeploy. New variables only reach deployments made after you add them."
            : `It needs at least ${MIN_SETUP_CODE} characters. Change it in Vercel → Settings → Environment Variables, then redeploy.`}
        </Notice>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout eyebrow="One-time setup" title="Create the first admin" subtitle="This page switches itself off as soon as the first admin account exists.">
      <SetupForm />
    </AuthLayout>
  );
}
