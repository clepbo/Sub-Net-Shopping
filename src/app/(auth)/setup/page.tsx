import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { setupOpen } from "@/lib/setup";
import { AuthLayout } from "@/components/auth-layout";
import { SetupForm } from "@/components/forms/setup-form";

export const metadata: Metadata = { title: "Set up SubNet", robots: { index: false } };

/** Creates the first admin. Hidden (404) unless SETUP_CODE is set and no admin exists. */
export default async function SetupPage() {
  // Checked on every visit: it must close the moment an admin exists.
  await connection();
  if (!(await setupOpen())) notFound();
  return (
    <AuthLayout eyebrow="One-time setup" title="Create the first admin" subtitle="This page switches itself off as soon as the first admin account exists.">
      <SetupForm />
    </AuthLayout>
  );
}
