"use client";

import { useActionState } from "react";
import { changePasswordAction } from "@/lib/admin/actions/auth-actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert, Card, Field, Input } from "@/components/ui";

export default function ChangePasswordPage() {
  const [state, action] = useActionState(changePasswordAction, null);
  return (
    <main className="mx-auto max-w-sm px-4 py-12">
      <h1 className="text-2xl font-extrabold">Choose a new password</h1>
      <p className="mt-1 text-sm text-muted">Replace your temporary password before you continue.</p>
      <Card className="mt-6">
        <form action={action} className="space-y-4">
          <Field label="Current password" htmlFor="current">
            <Input id="current" name="current" type="password" autoComplete="current-password" required />
          </Field>
          <Field label="New password" htmlFor="password" hint="At least 10 characters.">
            <Input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
          </Field>
          <Field label="Repeat new password" htmlFor="confirm">
            <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
          </Field>
          {state?.error && <Alert tone="danger">{state.error}</Alert>}
          <SubmitButton className="w-full">Save password</SubmitButton>
        </form>
      </Card>
    </main>
  );
}
