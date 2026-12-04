"use client";

import { useActionState } from "react";
import { setupFirstAdmin } from "@/app/actions/setup";
import { Field, FormMessage, SubmitButton } from "../form";

export function SetupForm() {
  const [state, action] = useActionState(setupFirstAdmin, {});
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <Field label="Setup code" name="code" type="password" autoComplete="off" hint="The SETUP_CODE value you added in Vercel." state={state} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="First name" name="firstName" autoComplete="given-name" state={state} />
        <Field label="Last name" name="lastName" autoComplete="family-name" state={state} />
      </div>
      <Field label="Phone number" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0803 123 4567" state={state} />
      <Field label="Email" name="email" type="email" autoComplete="email" state={state} />
      <Field label="Password" name="password" type="password" autoComplete="new-password" hint="At least 12 characters" state={state} />
      <Field label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" state={state} />
      <SubmitButton className="w-full" pendingText="Creating admin…">
        Create admin account
      </SubmitButton>
    </form>
  );
}
