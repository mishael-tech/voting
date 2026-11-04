"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Alert, Button, Card } from "@/components/ui";
import { CODE_BODY_LENGTH, formatCodeInput, normalizeCode } from "@/lib/code-format";

const MESSAGES: Record<string, string> = {
  not_found: "That code doesn't exist. Check for typos.",
  used: "This code has already been used.",
  void: "This code is no longer valid.",
  rate_limited: "Too many tries. Please wait a few minutes and try again.",
  device_used: "This device has already voted. Thank you!",
  preview_unavailable: "This preview link isn't active any more. Ask the committee for the current link.",
  no_election: "Voting isn't set up yet.",
  network: "We couldn't reach the server. Check your connection and try again.",
  server: "Something went wrong on our side. Please try again.",
};

const DEVICE_KEY = "lm:device";

export function Entry({
  mode,
  prefix,
  prefill,
  categoryCount,
  preview,
  previewToken,
  resumable,
}: {
  mode: "code" | "link";
  prefix: string;
  prefill: string;
  categoryCount: number;
  preview: boolean;
  previewToken?: string | null;
  resumable: boolean;
}) {
  const router = useRouter();
  const [code, setCode] = useState(() => formatCodeInput(prefill, prefix));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Prefetch the ballot only once the session cookie exists. A prefetch made before that
  // would cache the "no session → /vote" redirect and bounce the voter back here.
  useEffect(() => {
    if (ready) router.prefetch("/vote/ballot");
  }, [ready, router]);

  const minutes = Math.max(1, Math.round((categoryCount * 15) / 60));

  async function start(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/vote/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; deviceToken?: string };
      if (json.deviceToken) {
        try {
          localStorage.setItem(DEVICE_KEY, json.deviceToken);
        } catch {
          /* ignore */
        }
      }
      if (res.ok && json.ok) {
        setReady(true);
        return;
      }
      if (["closed", "paused", "scheduled", "unscheduled"].includes(json.error ?? "")) {
        router.replace("/vote/closed");
        return;
      }
      setError(MESSAGES[json.error ?? ""] ?? MESSAGES.server!);
      if (json.error === "not_found") inputRef.current?.focus();
    } catch {
      setError(MESSAGES.network!);
    } finally {
      setBusy(false);
    }
  }

  if (ready) {
    return (
      <Card className="animate-fade space-y-4 text-center shadow-lg">
        {preview && <Alert tone="warning">Preview mode: nothing you pick will be saved.</Alert>}
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-ink">
          <Icon name="sparkle" className="h-7 w-7" />
        </div>
        <div>
          <h2 className="text-xl font-extrabold">You&apos;re in!</h2>
          <p className="mt-1 text-muted">
            {categoryCount} categories · about {minutes} minute{minutes === 1 ? "" : "s"}
          </p>
        </div>
        <p className="text-sm text-muted">Tap a nominee to pick. Your picks save on this phone as you go.</p>
        <Button size="lg" className="w-full" onClick={() => router.push("/vote/ballot")}>
          Start
        </Button>
      </Card>
    );
  }

  if (preview) {
    return (
      <Card className="space-y-4 shadow-lg">
        <h2 className="text-lg font-extrabold">Preview the ballot</h2>
        <p className="text-sm text-muted">See exactly what voters see. Preview never records votes.</p>
        <Button size="lg" className="w-full" disabled={busy} onClick={() => start(previewToken ? { preview: true, previewToken } : { preview: true })}>
          {busy ? "Starting…" : "Start preview"}
        </Button>
        {error && <Alert tone="danger">{error}</Alert>}
      </Card>
    );
  }

  if (mode === "link") {
    return (
      <Card className="space-y-4 shadow-lg">
        <p className="text-center">Pick your favourite in each category. It takes about {minutes} minutes.</p>
        <Button
          size="lg"
          className="w-full"
          disabled={busy}
          onClick={() => {
            let deviceToken: string | undefined;
            try {
              deviceToken = localStorage.getItem(DEVICE_KEY) ?? undefined;
            } catch {
              /* ignore */
            }
            start(deviceToken ? { deviceToken } : {});
          }}
        >
          {busy ? "Starting…" : resumable ? "Continue voting" : "Start voting"}
        </Button>
        {error && <Alert tone="danger">{error}</Alert>}
      </Card>
    );
  }

  const normalized = normalizeCode(code, prefix);
  const complete = code.replace(/[^A-Z0-9]/g, "").length >= prefix.length + CODE_BODY_LENGTH;

  return (
    <Card className="space-y-4 shadow-lg">
      {resumable && (
        <div className="space-y-2 rounded-xl bg-accent-soft p-3 text-center">
          <p className="text-sm font-semibold">You have a vote in progress on this phone.</p>
          <Button className="w-full" onClick={() => router.push("/vote/ballot")}>
            Continue voting
          </Button>
        </div>
      )}
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!normalized) {
            setError(complete ? MESSAGES.not_found! : "Enter the full code from your slip.");
            return;
          }
          start({ code: normalized });
        }}
      >
        <div className="space-y-2">
          <label htmlFor="code" className="block text-center font-semibold">
            Enter your voting code
          </label>
          <input
            ref={inputRef}
            id="code"
            name="code"
            value={code}
            onChange={(e) => {
              setCode(formatCodeInput(e.target.value, prefix));
              setError(null);
            }}
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder={`${prefix}-XXX-XXX`}
            maxLength={prefix.length + CODE_BODY_LENGTH + 4}
            aria-invalid={!!error}
            aria-describedby={error ? "code-error" : "code-hint"}
            className="block min-h-16 w-full rounded-2xl border-2 border-line bg-surface px-4 text-center font-mono text-3xl font-bold tracking-[0.12em] text-fg uppercase placeholder:text-muted/50 focus:border-ring focus:outline-none"
          />
          {!error && (
            <p id="code-hint" className="text-center text-xs text-muted">
              It&apos;s on your slip. Letters and numbers only, no O, I or L.
            </p>
          )}
        </div>
        {error && (
          <Alert tone="danger" className="text-center">
            <span id="code-error">{error}</span>
          </Alert>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={busy || !complete}>
          {busy ? "Checking…" : "Continue"}
        </Button>
      </form>
    </Card>
  );
}
