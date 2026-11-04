"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "./ui";

/* ---------- Toasts (tiny global event bus) ---------- */

type ToastMsg = { id: number; text: string; tone: "neutral" | "danger" | "success" };
const listeners = new Set<(t: ToastMsg) => void>();
let nextId = 1;

export function toast(text: string, tone: ToastMsg["tone"] = "neutral") {
  const t = { id: nextId++, text, tone };
  listeners.forEach((l) => l(t));
}

export function Toaster() {
  const [items, setItems] = useState<ToastMsg[]>([]);
  useEffect(() => {
    const on = (t: ToastMsg) => {
      setItems((xs) => [...xs, t]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== t.id)), 3500);
    };
    listeners.add(on);
    return () => {
      listeners.delete(on);
    };
  }, []);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-4">
      {items.map((t) => (
        <div
          key={t.id}
          className={
            "animate-fade pointer-events-auto max-w-sm rounded-xl px-4 py-3 text-sm font-semibold shadow-lg " +
            (t.tone === "danger"
              ? "bg-danger text-white dark:text-black"
              : t.tone === "success"
                ? "bg-success text-white dark:text-black"
                : "bg-fg text-bg")
          }
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

/* ---------- Server action runner ---------- */

type Result = { ok: true; message?: string; data?: unknown } | { ok: false; error: string };

/** Runs a server action with pending state and toasts for errors/messages. */
export function useAction() {
  const [pending, start] = useTransition();
  const run = useCallback(
    <R extends Result>(fn: () => Promise<R>, opts: { success?: string; onOk?: (r: R) => void } = {}) =>
      new Promise<R | null>((resolve) => {
        start(async () => {
          try {
            const r = await fn();
            if (!r.ok) toast(r.error, "danger");
            else {
              const msg = opts.success ?? r.message;
              if (msg) toast(msg, "success");
              opts.onOk?.(r);
            }
            resolve(r);
          } catch (e) {
            // redirect() inside an action throws a special error; let Next handle it.
            if ((e as { digest?: string })?.digest?.startsWith("NEXT_REDIRECT")) throw e;
            toast("Something went wrong. Please try again.", "danger");
            resolve(null);
          }
        });
      }),
    [],
  );
  return { pending, run };
}

/* ---------- Confirm dialog ---------- */

export function ConfirmButton({
  children,
  title,
  body,
  confirmLabel = "Confirm",
  onConfirm,
  variant = "secondary",
  confirmVariant = "danger",
  className,
  disabled,
  size,
  ariaLabel,
}: {
  children: React.ReactNode;
  title: string;
  body?: React.ReactNode;
  confirmLabel?: string;
  onConfirm: () => void | Promise<unknown>;
  variant?: "primary" | "secondary" | "danger" | "ghost" | "wine";
  confirmVariant?: "primary" | "danger" | "wine";
  className?: string;
  disabled?: boolean;
  size?: "sm" | "md" | "lg";
  ariaLabel?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        className={className}
        disabled={disabled}
        aria-label={ariaLabel}
        onClick={() => ref.current?.showModal()}
      >
        {children}
      </Button>
      <dialog
        ref={ref}
        className="m-auto w-[min(92vw,26rem)] rounded-2xl border border-line bg-surface p-0 text-fg shadow-2xl backdrop:bg-black/50"
      >
        <div className="space-y-3 p-5">
          <h2 className="text-lg font-extrabold">{title}</h2>
          {body && <div className="text-sm text-muted">{body}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => ref.current?.close()}>
              Cancel
            </Button>
            <Button
              type="button"
              variant={confirmVariant}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onConfirm();
                } finally {
                  setBusy(false);
                  ref.current?.close();
                }
              }}
            >
              {busy ? "Working…" : confirmLabel}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}

export function newRequestId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
