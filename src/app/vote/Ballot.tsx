"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/Icon";
import { Alert, Avatar, Button, buttonClass, cn } from "@/components/ui";
import { categoryHeading, divisionLabel, groupByAward } from "@/lib/category-label";
import type { BallotCategory } from "@/lib/election";
import { clearDraft, loadDraft, saveDraft, seededShuffle, type Draft } from "@/lib/vote/draft";

type Props = {
  election: { id: string; title: string; allowSkip: boolean; shuffle: boolean };
  categories: BallotCategory[];
  draftKey: string;
  seed: string;
  preview: boolean;
  view: "ballot" | "review";
  jumpTo: string | null;
};

const ADVANCE_MS = 400;

function useDraft(electionId: string, draftKey: string) {
  const [draft, setDraftState] = useState<Draft | null>(null);
  const [existed, setExisted] = useState(false);
  useEffect(() => {
    const r = loadDraft(electionId, draftKey);
    setDraftState(r.draft);
    setExisted(r.existed && Object.keys(r.draft.picks).length > 0);
  }, [electionId, draftKey]);
  const setDraft = useCallback(
    (fn: (d: Draft) => Draft) =>
      setDraftState((d) => {
        if (!d) return d;
        const next = fn(d);
        saveDraft(electionId, draftKey, next);
        return next;
      }),
    [electionId, draftKey],
  );
  return { draft, setDraft, existed };
}

export function Ballot(props: Props) {
  const { draft, setDraft, existed } = useDraft(props.election.id, props.draftKey);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!existed || props.view !== "ballot") return;
    const flag = `lm:welcomed:${props.draftKey}`;
    try {
      if (sessionStorage.getItem(flag)) return;
      sessionStorage.setItem(flag, "1");
    } catch {
      /* ignore */
    }
    setToastMsg("Welcome back. Your picks are saved.");
    const t = setTimeout(() => setToastMsg(null), 3000);
    return () => clearTimeout(t);
  }, [existed, props.view, props.draftKey]);

  if (props.categories.length === 0) {
    return <p className="px-4 py-16 text-center text-muted">The ballot is being prepared. Please check back soon.</p>;
  }
  if (!draft) return <BallotSkeleton />;

  return (
    <>
      {props.preview && (
        <div className="bg-warning-soft px-4 py-1.5 text-center text-xs font-bold text-warning">PREVIEW · nothing is saved</div>
      )}
      {toastMsg && (
        <div role="status" className="animate-fade fixed inset-x-0 top-3 z-50 mx-auto w-fit rounded-xl bg-fg px-4 py-3 text-sm font-semibold text-bg shadow-lg">
          {toastMsg}
        </div>
      )}
      {props.view === "ballot" ? <Stepper {...props} draft={draft} setDraft={setDraft} /> : <Review {...props} draft={draft} />}
    </>
  );
}

function BallotSkeleton() {
  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 pt-6" aria-busy="true" aria-label="Loading ballot">
      <div className="skeleton h-2 w-full" />
      <div className="skeleton h-8 w-2/3" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="skeleton h-20 w-full" />
      ))}
    </div>
  );
}

/* ------------------------------ Stepper ------------------------------ */

function Stepper({
  election,
  categories,
  seed,
  jumpTo,
  draft,
  setDraft,
}: Props & { draft: Draft; setDraft: (fn: (d: Draft) => Draft) => void }) {
  const router = useRouter();
  const n = categories.length;
  const [index, setIndex] = useState(() => {
    const j = jumpTo ? categories.findIndex((c) => c.id === jumpTo) : -1;
    return j >= 0 ? j : Math.min(Math.max(0, draft.index), n - 1);
  });
  const [sheet, setSheet] = useState(false);
  const [zoomId, setZoom] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  const cat = categories[index]!;
  const current = draft.picks[cat.id];

  const nominees = useMemo(
    () => (election.shuffle ? seededShuffle(cat.nominees, `${seed}:${cat.id}`) : cat.nominees),
    [election.shuffle, cat, seed],
  );
  const zoomed = zoomId ? (cat.nominees.find((x) => x.id === zoomId) ?? null) : null;

  const cancelTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const goTo = useCallback(
    (i: number) => {
      cancelTimer();
      setZoom(null);
      if (i >= n) {
        router.push("/vote/review");
        return;
      }
      setIndex(Math.max(0, i));
    },
    [n, router],
  );

  // Persist position, scroll to top and move focus to the new heading.
  useEffect(() => {
    setDraft((d) => (d.index === index ? d : { ...d, index }));
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [index, setDraft]);

  // Preload the next category's photos.
  useEffect(() => {
    for (const nom of categories[index + 1]?.nominees ?? []) {
      if (nom.photoUrl) new Image().src = nom.photoUrl;
    }
  }, [index, categories]);

  useEffect(() => {
    router.prefetch("/vote/review");
    return cancelTimer;
  }, [router]);

  const pick = (nomineeId: string) => {
    if (timer.current) {
      // Tapping again during the auto-advance window cancels the advance.
      cancelTimer();
      if (current === nomineeId) return;
    } else if (current === nomineeId) {
      setDraft((d) => {
        const picks = { ...d.picks };
        delete picks[cat.id];
        return { ...d, picks };
      });
      return;
    }
    setDraft((d) => ({ ...d, picks: { ...d.picks, [cat.id]: nomineeId } }));
    navigator.vibrate?.(10);
    const at = index;
    timer.current = setTimeout(() => {
      timer.current = null;
      goTo(at + 1);
    }, ADVANCE_MS);
  };

  const skip = () => {
    setDraft((d) => ({ ...d, picks: { ...d.picks, [cat.id]: "skip" } }));
    goTo(index + 1);
  };

  // Swipe between categories (enhancement; the buttons stay the main control).
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0]!;
    touch.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = touch.current;
    touch.current = null;
    if (!s) return;
    const t = e.changedTouches[0]!;
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0 && (current || election.allowSkip)) goTo(index + 1);
    if (dx > 0 && index > 0) goTo(index - 1);
  };

  const canNext = !!current || election.allowSkip;
  const answered = categories.filter((c) => draft.picks[c.id]).length;

  return (
    <div className="flex min-h-dvh flex-col" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="sticky top-0 z-20 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto max-w-2xl px-4 pt-3 pb-2">
          <div
            className="h-1.5 overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-label="Progress"
            aria-valuemin={0}
            aria-valuemax={n}
            aria-valuenow={answered}
          >
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(answered / n) * 100}%` }} />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            {/* "Most Influential · Male · 1 of 20" (award part truncates on narrow phones) */}
            <p className="flex min-w-0 text-sm font-semibold text-muted">
              {cat.awardGroup && <span className="truncate">{cat.awardGroup}</span>}
              {cat.awardGroup && (
                <span aria-hidden className="shrink-0 whitespace-pre">
                  {divisionLabel(cat.division) ? ` · ${divisionLabel(cat.division)} · ` : " · "}
                </span>
              )}
              <span className="shrink-0">
                {index + 1} of {n}
              </span>
            </p>
            <button
              type="button"
              onClick={() => setSheet(true)}
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-semibold hover:bg-surface-2 sm:px-3"
              aria-haspopup="dialog"
              aria-label="All categories"
            >
              <Icon name="list" className="h-5 w-5 sm:h-4 sm:w-4" />
              <span className="hidden sm:inline">All categories</span>
            </button>
          </div>
        </div>
      </div>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-4 pb-32">
        <div key={cat.id} className="animate-fade">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="flex flex-wrap items-center gap-x-2 gap-y-1 text-2xl leading-tight font-extrabold focus:outline-none"
          >
            <span>{categoryHeading(cat)}</span>
            {divisionLabel(cat.division) && (
              <span className="rounded-full bg-accent px-3 py-0.5 text-xs font-bold tracking-wide text-accent-ink uppercase">
                {divisionLabel(cat.division)}
              </span>
            )}
          </h1>
          {cat.description && <p className="mt-1 text-muted">{cat.description}</p>}
          <p className="sr-only" aria-live="polite">
            {current && current !== "skip" ? `Selected ${cat.nominees.find((x) => x.id === current)?.name}` : ""}
          </p>
          {/* Photo-first cards: two big square photos per row on phones, three on wider screens. */}
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {nominees.map((nom) => {
              const selected = current === nom.id;
              return (
                <li key={nom.id} className="relative">
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => pick(nom.id)}
                    className={cn(
                      "block w-full overflow-hidden rounded-2xl border-[3px] bg-surface text-left transition active:scale-[0.98]",
                      selected ? "border-ring bg-accent-soft shadow-lg" : "border-line hover:border-muted",
                    )}
                  >
                    <Avatar name={nom.name} url={nom.photoUrl} eager className="aspect-square w-full text-5xl" />
                    <span className="block px-2.5 pt-2 pb-2.5">
                      <span className="block text-base leading-snug font-bold break-words">{nom.name}</span>
                      {nom.subtitle && <span className="block text-sm leading-snug text-muted">{nom.subtitle}</span>}
                    </span>
                    <span
                      aria-hidden
                      className={cn(
                        "absolute top-2 right-2 flex h-9 w-9 items-center justify-center rounded-full border-2 shadow",
                        selected ? "animate-pop border-white bg-accent text-accent-ink" : "border-white bg-black/30",
                      )}
                    >
                      {selected && <Icon name="check" className="h-5 w-5 stroke-[3]" />}
                    </span>
                  </button>
                  {nom.photoUrl && (
                    <button
                      type="button"
                      onClick={() => setZoom(nom.id)}
                      aria-label={`See a bigger photo of ${nom.name}`}
                      className="absolute top-2 left-2 flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white shadow"
                    >
                      <Icon name="zoom" className="h-5 w-5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {zoomed && (
            <PhotoViewer
              nominee={zoomed}
              selected={current === zoomed.id}
              onClose={() => setZoom(null)}
              onPick={() => {
                setZoom(null);
                if (current !== zoomed.id) pick(zoomed.id);
              }}
            />
          )}
        </div>
      </main>

      <nav className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 backdrop-blur" aria-label="Ballot navigation">
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-4 pt-3">
          <Button variant="secondary" onClick={() => goTo(index - 1)} disabled={index === 0} className="w-24" aria-label="Previous category">
            <Icon name="left" /> Back
          </Button>
          {election.allowSkip && (
            <Button variant="ghost" onClick={skip} className="flex-1 text-muted">
              Skip
            </Button>
          )}
          <Button onClick={() => goTo(index + 1)} disabled={!canNext} className={cn("ml-auto", election.allowSkip ? "w-28" : "flex-1")}>
            {index === n - 1 ? "Review" : "Next"} <Icon name="right" />
          </Button>
        </div>
      </nav>

      {sheet && (
        <JumpSheet
          categories={categories}
          picks={draft.picks}
          current={index}
          onClose={() => setSheet(false)}
          onPick={(i) => {
            setSheet(false);
            goTo(i);
          }}
          onReview={() => router.push("/vote/review")}
        />
      )}
    </div>
  );
}

/** Full-screen photo so voters can be sure who they're picking. */
function PhotoViewer({
  nominee,
  selected,
  onClose,
  onPick,
}: {
  nominee: BallotCategory["nominees"][number];
  selected: boolean;
  onClose: () => void;
  onPick: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Portal to <body>: the category's fade-in animation uses a transform, which would trap a fixed overlay.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Photo of ${nominee.name}`}
      className="animate-fade fixed inset-0 z-50 flex flex-col bg-black/95 text-white"
      onClick={onClose}
      // Keep swipes inside the viewer from changing category underneath.
      onTouchStart={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
    >
      <div className="flex justify-end p-3">
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close photo"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15"
        >
          <Icon name="x" className="h-6 w-6" />
        </button>
      </div>
      <div className="min-h-0 flex-1 px-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={nominee.photoUrl ?? ""}
          alt={nominee.name}
          className="mx-auto h-full w-full max-w-xl rounded-2xl object-contain"
          onClick={(e) => e.stopPropagation()}
        />
      </div>
      <div className="pb-safe space-y-3 px-4 pt-4 text-center" onClick={(e) => e.stopPropagation()}>
        <p className="text-2xl font-extrabold">{nominee.name}</p>
        {nominee.subtitle && <p className="text-white/75">{nominee.subtitle}</p>}
        <Button size="lg" className="w-full max-w-md" onClick={onPick}>
          {selected ? (
            <>
              <Icon name="check" /> Picked · back to ballot
            </>
          ) : (
            `Pick ${nominee.name}`
          )}
        </Button>
      </div>
    </div>,
    document.body,
  );
}

function JumpSheet({
  categories,
  picks,
  current,
  onClose,
  onPick,
  onReview,
}: {
  categories: BallotCategory[];
  picks: Draft["picks"];
  current: number;
  onClose: () => void;
  onPick: (i: number) => void;
  onReview: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50" onClick={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="All categories"
        tabIndex={-1}
        className="animate-sheet pb-safe max-h-[80dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-surface focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-line bg-surface px-4 py-3">
          <h2 className="text-lg font-extrabold">All categories</h2>
          <Button variant="ghost" size="sm" className="w-11 px-0" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </Button>
        </div>
        {groupByAward(categories).map((g) => (
          <section key={g.items[0]!.item.id} aria-label={g.award ?? undefined}>
            {g.award && (
              <h3 className="bg-surface-2 px-4 pt-3 pb-1.5 text-xs font-bold tracking-wide text-muted uppercase">{g.award}</h3>
            )}
        <ul className="divide-y divide-line">
          {g.items.map(({ item: c, index: i }) => {
            const p = picks[c.id];
            const state = !p ? "empty" : p === "skip" ? "skip" : "done";
            const name = state === "done" ? c.nominees.find((x) => x.id === p)?.name : null;
            const label = g.award ? (divisionLabel(c.division) ?? c.title) : c.title;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onPick(i)}
                  className={cn("flex min-h-14 w-full items-center gap-3 px-4 text-left", i === current && "bg-accent-soft")}
                  aria-current={i === current ? "step" : undefined}
                >
                  <span
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                      state === "done" && "bg-accent text-accent-ink",
                      state === "skip" && "bg-surface-2 text-muted",
                      state === "empty" && "border-2 border-line text-muted",
                    )}
                  >
                    {state === "done" ? <Icon name="check" className="h-4 w-4 stroke-[3]" label="Picked" /> : state === "skip" ? "–" : i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{label}</span>
                    <span className="block truncate text-xs text-muted">
                      {state === "done" ? name : state === "skip" ? "Skipped" : "Not answered yet"}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
          </section>
        ))}
        <div className="p-4">
          <Button className="w-full" onClick={onReview}>
            Review my picks
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Review + submit ------------------------------ */

type SubmitState =
  | { kind: "idle" }
  | { kind: "submitting"; note?: string }
  | { kind: "error"; message: string; retry: boolean }
  | { kind: "expired" }
  | { kind: "used"; message: string };

const ERRORS: Record<string, string> = {
  invalid_ballot: "The ballot changed while you were voting. Please check your picks.",
  missing_categories: "Please make a pick in every category.",
  device_used: "This device has already voted.",
  code_void: "This code is no longer valid.",
  rate_limited: "Too many ballots from this network right now. Please try again later.",
  wrong_mode: "The voting setup changed. Please start again from the voting page.",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const waitOnline = () =>
  navigator.onLine ? Promise.resolve() : new Promise<void>((r) => window.addEventListener("online", () => r(), { once: true }));

function Review({ election, categories, draftKey, preview, draft }: Props & { draft: Draft }) {
  const router = useRouter();
  const [state, setState] = useState<SubmitState>({ kind: "idle" });
  const inFlight = useRef(false);

  const picks = categories
    .map((c) => ({ categoryId: c.id, nomineeId: draft.picks[c.id] }))
    .filter((p): p is { categoryId: string; nomineeId: string } => !!p.nomineeId && p.nomineeId !== "skip");
  const missing = categories.filter((c) => !draft.picks[c.id] || draft.picks[c.id] === "skip");
  const blocked = picks.length === 0 || (!election.allowSkip && missing.length > 0);

  async function submit() {
    if (inFlight.current) return; // a double tap must never send twice
    inFlight.current = true;
    setState({ kind: "submitting" });
    const body = JSON.stringify({ submissionId: draft.submissionId, picks });
    try {
      for (let attempt = 0; attempt < 6; attempt++) {
        if (!navigator.onLine) {
          setState({ kind: "submitting", note: "Waiting for a connection…" });
          await waitOnline();
          setState({ kind: "submitting" });
        }
        let res: Response;
        try {
          res = await fetch("/api/vote/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body });
        } catch {
          setState({ kind: "submitting", note: "Connection is slow. Retrying…" });
          await sleep(1000 * 2 ** attempt);
          continue;
        }
        const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; message?: string };
        if (res.ok && json.ok) {
          clearDraft(election.id, draftKey);
          router.replace(preview ? "/vote/done?preview=1" : "/vote/done");
          return;
        }
        if (res.status >= 500) {
          await sleep(1000 * 2 ** attempt);
          continue;
        }
        const err = json.error ?? "";
        if (["closed", "paused", "scheduled", "unscheduled", "no_election"].includes(err)) {
          router.replace("/vote/closed");
          return;
        }
        if (err === "no_session") return setState({ kind: "expired" });
        if (err === "code_used") return setState({ kind: "used", message: "This code has already been used." });
        if (err === "device_used") return setState({ kind: "used", message: ERRORS.device_used! });
        return setState({ kind: "error", message: ERRORS[err] ?? json.message ?? "Something went wrong.", retry: false });
      }
      setState({ kind: "error", message: "We couldn't reach the server. Your picks are saved. Try again in a moment.", retry: true });
    } finally {
      inFlight.current = false;
    }
  }

  if (state.kind === "used") {
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center">
        <Icon name="lock" className="mx-auto h-12 w-12 text-muted" />
        <h1 className="mt-4 text-2xl font-extrabold">{state.message}</h1>
        <p className="mt-2 text-muted">Each code can vote once. If you think this is a mistake, speak to a committee member.</p>
        <a href="/vote" className={buttonClass("secondary", "md", "mt-6")}>
          Back to start
        </a>
      </main>
    );
  }

  const submitting = state.kind === "submitting";

  return (
    <div className="flex min-h-dvh flex-col">
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-6 pb-48">
        <h1 className="text-2xl font-extrabold">Review your picks</h1>
        <p className="mt-1 text-muted">Tap a category to change it.</p>
        <ul className="mt-4 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {categories.map((c) => {
            const p = draft.picks[c.id];
            const nom = p && p !== "skip" ? c.nominees.find((x) => x.id === p) : null;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => router.push(`/vote/ballot?cat=${c.id}`)}
                  className="flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left hover:bg-surface-2"
                >
                  {nom ? (
                    <Avatar name={nom.name} url={nom.photoUrl} className="h-16 w-16 shrink-0 rounded-xl text-lg" />
                  ) : (
                    <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted">–</span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-muted">{c.title}</span>
                    <span className={cn("block truncate font-bold", !nom && "font-semibold text-muted italic")}>
                      {nom ? nom.name : "Skipped"}
                    </span>
                  </span>
                  <Icon name="right" className="h-4 w-4 text-muted" />
                </button>
              </li>
            );
          })}
        </ul>
      </main>

      <div className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto max-w-2xl space-y-2 px-4 pt-3">
          {state.kind === "error" && <Alert tone="danger">{state.message}</Alert>}
          {state.kind === "expired" && (
            <Alert tone="warning">
              Your session timed out. Your picks are saved on this phone.{" "}
              <a href="/vote" className="font-bold underline">
                Enter your code again
              </a>{" "}
              to continue.
            </Alert>
          )}
          {!election.allowSkip && missing.length > 0 && (
            <p className="text-center text-sm font-semibold text-warning">
              Pick a nominee in every category ({missing.length} left).
            </p>
          )}
          {picks.length === 0 && election.allowSkip && <p className="text-center text-sm text-muted">Pick at least one nominee to submit.</p>}
          <Button size="lg" className="w-full" disabled={blocked || submitting || state.kind === "expired"} onClick={submit}>
            {submitting ? (state.note ?? "Submitting…") : state.kind === "error" && state.retry ? "Try again" : "Submit my votes"}
          </Button>
          <p className="text-center text-xs text-muted">You can&apos;t change your votes after submitting.</p>
        </div>
      </div>
    </div>
  );
}
