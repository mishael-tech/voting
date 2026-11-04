"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction } from "@/components/client";
import { Button, cn, Field, Textarea } from "@/components/ui";
import { resolveTieAction } from "@/lib/admin/actions/results-actions";

export function TieResolver({
  categoryId,
  tied,
  current,
}: {
  categoryId: string;
  tied: { id: string; name: string }[];
  current: { winnerNomineeId: string; note: string } | null;
}) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [open, setOpen] = useState(!current);
  const [winner, setWinner] = useState(current?.winnerNomineeId ?? "");
  const [note, setNote] = useState(current?.note ?? "");

  if (!open && current) {
    const name = tied.find((t) => t.id === current.winnerNomineeId)?.name;
    return (
      <div className="rounded-xl bg-surface-2 p-3 text-sm">
        <p>
          Committee chose <strong>{name}</strong>. <span className="text-muted">&ldquo;{current.note}&rdquo;</span>
        </p>
        <Button variant="ghost" size="sm" className="mt-1 -ml-3" onClick={() => setOpen(true)}>
          Change decision
        </Button>
      </div>
    );
  }

  return (
    <form
      className="space-y-3 rounded-xl border-2 border-dashed border-line p-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => resolveTieAction({ categoryId, winnerNomineeId: winner, note }), {
          onOk: () => {
            setOpen(false);
            router.refresh();
          },
        });
      }}
    >
      <fieldset className="space-y-2">
        <legend className="text-sm font-bold">Resolve the tie: pick the winner</legend>
        {tied.map((t) => (
          <label
            key={t.id}
            className={cn(
              "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3",
              winner === t.id ? "border-ring bg-accent-soft" : "border-line",
            )}
          >
            <input type="radio" name={`tie-${categoryId}`} className="h-4 w-4 accent-[var(--accent)]" checked={winner === t.id} onChange={() => setWinner(t.id)} />
            {t.name}
          </label>
        ))}
      </fieldset>
      <Field label="Note (required)" htmlFor={`note-${categoryId}`} hint="How the committee decided, for the record.">
        <Textarea id={`note-${categoryId}`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} required />
      </Field>
      <Button type="submit" size="sm" disabled={pending || !winner || !note.trim()}>
        Save decision
      </Button>
    </form>
  );
}
