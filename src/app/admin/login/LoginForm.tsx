"use client";

import { useActionState } from "react";
import { loginAction } from "@/lib/admin/actions/auth-actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert, Card, Field, Input } from "@/components/ui";

export function LoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState(loginAction, null);
  return (
    <Card className="shadow-lg">
      <form action={action} className="space-y-4">
        <input type="hidden" name="next" value={next ?? ""} />
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="username" required />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </Field>
        {state?.error && <Alert tone="danger">{state.error}</Alert>}
        <SubmitButton className="w-full" pendingText="Signing in…">
          Sign in
        </SubmitButton>
        <p className="text-center text-xs text-muted">Forgot your password? Ask the owner to reset it.</p>
      </form>
    </Card>
  );
}
