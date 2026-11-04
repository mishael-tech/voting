"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmButton, newRequestId, toast, useAction } from "@/components/client";
import { Icon } from "@/components/Icon";
import { Badge, Button, buttonClass, Card, Field, Input } from "@/components/ui";
import { batchCodesAction, generateBatchAction, voidCodesAction, voidUnusedInBatchAction } from "@/lib/admin/actions/code-actions";
import { CODE_ALPHABET, codeLink, formatCode } from "@/lib/code-format";

const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL || window.location.origin).replace(/\/$/, "");

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Fallback for older Android WebViews.
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
}

export function GenerateForm({ prefix }: { prefix: string }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [label, setLabel] = useState("");
  const [quantity, setQuantity] = useState(50);
  // One ID per intended batch: a retried submit tops up the same batch instead of doubling it.
  const [requestId, setRequestId] = useState(newRequestId);
  const [created, setCreated] = useState<{ id: string; label: string } | null>(null);
  const sample = `${prefix}-${CODE_ALPHABET.slice(5, 8)}-${CODE_ALPHABET.slice(14, 17)}`;

  return (
    <Card className="space-y-4">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => generateBatchAction({ label, quantity, requestId }), {
            onOk: (r) => {
              if (r.ok && r.data) setCreated({ id: r.data.batchId, label });
              toast(`${quantity} codes generated.`, "success");
              setRequestId(newRequestId());
              setLabel("");
              router.refresh();
            },
          });
        }}
      >
        <h2 className="font-extrabold">Generate a batch</h2>
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <Field label="Batch label" htmlFor="batch-label" hint="For example: Sunday fellowship, Top-up 2">
            <Input id="batch-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} required />
          </Field>
          <Field label="How many codes" htmlFor="batch-qty" hint="1 to 2000">
            <Input
              id="batch-qty"
              type="number"
              inputMode="numeric"
              min={1}
              max={2000}
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              required
            />
          </Field>
        </div>
        <p className="text-sm text-muted">
          Codes look like <span className="font-mono font-bold text-fg">{sample}</span> and carry no names.
        </p>
        <Button type="submit" disabled={pending || !label.trim() || quantity < 1 || quantity > 2000}>
          {pending ? "Generating…" : "Generate codes"}
        </Button>
      </form>
      {created && (
        <div className="animate-fade space-y-2 rounded-xl bg-success-soft p-3">
          <p className="text-sm font-semibold text-success">&ldquo;{created.label}&rdquo; is ready. What next?</p>
          <BatchActions batchId={created.id} label={created.label} unused={quantity} compact />
        </div>
      )}
    </Card>
  );
}

export function BatchActions({
  batchId,
  label,
  unused,
  compact,
}: {
  batchId: string;
  label: string;
  unused: number;
  compact?: boolean;
}) {
  const router = useRouter();
  const { run, pending } = useAction();
  return (
    <div className="flex flex-wrap gap-2">
      <Link href={`/admin/vote/codes/print?batch=${batchId}`} target="_blank" className={buttonClass("secondary", "sm")}>
        <Icon name="printer" /> Print slips
      </Link>
      <a href={`/api/admin/codes/export?batch=${batchId}`} className={buttonClass("secondary", "sm")}>
        <Icon name="download" /> CSV
      </a>
      <Button
        variant="secondary"
        size="sm"
        disabled={pending}
        onClick={() =>
          run(() => batchCodesAction(batchId), {
            onOk: async (r) => {
              const codes = r.ok && r.data ? r.data.codes : [];
              const base = appUrl();
              const text = codes.map((c, i) => `${i + 1}. ${formatCode(c)}  ${codeLink(base, c)}`).join("\n");
              await copyText(text);
              toast(`Copied ${codes.length} unused codes.`, "success");
            },
          })
        }
      >
        <Icon name="copy" /> Copy for WhatsApp
      </Button>
      {!compact && unused > 0 && (
        <ConfirmButton
          variant="ghost"
          size="sm"
          className="text-danger"
          title={`Void all ${unused} unused codes in "${label}"?`}
          body="Use this if slips were lost. Voided codes can never be used again. This can't be undone."
          confirmLabel="Void unused codes"
          onConfirm={() =>
            run(() => voidUnusedInBatchAction(batchId), {
              onOk: (r) => {
                toast(`Voided ${r.ok && r.data ? r.data.voided : 0} codes.`, "success");
                router.refresh();
              },
            })
          }
        >
          Void unused
        </ConfirmButton>
      )}
    </div>
  );
}

type Row = { id: string; code: string; display: string; status: string; batch: string };

export function CodeTable({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const { run } = useAction();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const selectable = rows.filter((r) => r.status === "unused");
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  if (rows.length === 0) return <p className="py-6 text-center text-muted">No codes match.</p>;

  return (
    <div className="space-y-2">
      <div className="flex min-h-11 flex-wrap items-center gap-2">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5 accent-[var(--accent)]"
            checked={selectable.length > 0 && selectable.every((r) => selected.has(r.id))}
            onChange={(e) => setSelected(e.target.checked ? new Set(selectable.map((r) => r.id)) : new Set())}
          />
          Select all unused on this page
        </label>
        {selected.size > 0 && (
          <ConfirmButton
            variant="danger"
            size="sm"
            title={`Void ${selected.size} code${selected.size === 1 ? "" : "s"}?`}
            body="Voided codes can never be used. This can't be undone."
            confirmLabel="Void codes"
            onConfirm={() =>
              run(() => voidCodesAction([...selected]), {
                onOk: (r) => {
                  toast(`Voided ${r.ok && r.data ? r.data.voided : 0} codes.`, "success");
                  setSelected(new Set());
                  router.refresh();
                },
              })
            }
          >
            Void selected ({selected.size})
          </ConfirmButton>
        )}
      </div>
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {rows.map((r) => (
          <li key={r.id} className="flex min-h-12 items-center gap-3 px-3">
            <input
              type="checkbox"
              aria-label={`Select ${r.display}`}
              className="h-5 w-5 accent-[var(--accent)]"
              disabled={r.status !== "unused"}
              checked={selected.has(r.id)}
              onChange={() => toggle(r.id)}
            />
            <span className="flex-1 font-mono font-bold tracking-wider">{r.display}</span>
            <span className="hidden truncate text-xs text-muted sm:block">{r.batch}</span>
            <Badge tone={r.status === "used" ? "success" : r.status === "void" ? "danger" : "neutral"}>{r.status}</Badge>
          </li>
        ))}
      </ul>
    </div>
  );
}
