"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Avatar } from "@/components/ui";
import { categoryHeading, divisionLabel } from "@/lib/category-label";

export type RevealCategory = {
  id: string;
  title: string;
  awardGroup: string | null;
  division: "male" | "female" | null;
  description: string | null;
  nominees: { id: string; name: string; subtitle: string | null; photoUrl: string | null }[];
  winnerId: string | null;
  blocked: "tie" | "novotes" | null;
  winnerVotes: number;
  winnerPct: number;
};

type Frame =
  | { cat: number; kind: "title" }
  | { cat: number; kind: "nominees"; shown: number }
  | { cat: number; kind: "suspense" }
  | { cat: number; kind: "winner" }
  | { cat: number; kind: "blocked" }
  | { cat: -1; kind: "end" };

const SUSPENSE_MS = 2000;

function buildFrames(cats: RevealCategory[]): Frame[] {
  const out: Frame[] = [];
  cats.forEach((c, i) => {
    out.push({ cat: i, kind: "title" });
    for (let k = 1; k <= c.nominees.length; k++) out.push({ cat: i, kind: "nominees", shown: k });
    if (c.blocked) out.push({ cat: i, kind: "blocked" });
    else {
      out.push({ cat: i, kind: "suspense" });
      out.push({ cat: i, kind: "winner" });
    }
  });
  out.push({ cat: -1, kind: "end" });
  return out;
}

/** Setup (choose + order categories) is remembered on this machine only. */
function useRevealPlan(electionId: string, all: RevealCategory[]) {
  const key = `lm:reveal:${electionId}`;
  const [plan, setPlan] = useState<{ id: string; on: boolean }[]>(() => all.map((c) => ({ id: c.id, on: true })));
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { id: string; on: boolean }[] | null;
      if (saved) {
        const known = new Set(all.map((c) => c.id));
        const kept = saved.filter((p) => known.has(p.id));
        const missing = all.filter((c) => !kept.some((p) => p.id === c.id)).map((c) => ({ id: c.id, on: true }));
        setPlan([...kept, ...missing]);
      }
    } catch {
      /* storage unavailable */
    }
  }, [key, all]);
  const save = (p: typeof plan) => {
    setPlan(p);
    try {
      localStorage.setItem(key, JSON.stringify(p));
    } catch {
      /* ignore */
    }
  };
  return [plan, save] as const;
}

export function Reveal({
  electionId,
  title,
  logoUrl,
  showCounts,
  categories,
}: {
  electionId: string;
  title: string;
  logoUrl: string | null;
  showCounts: boolean;
  categories: RevealCategory[];
}) {
  const [plan, setPlan] = useRevealPlan(electionId, categories);
  const [running, setRunning] = useState(false);
  const chosen = useMemo(
    () => plan.filter((p) => p.on).map((p) => categories.find((c) => c.id === p.id)!).filter(Boolean),
    [plan, categories],
  );

  if (!running) {
    return (
      <main className="min-h-dvh bg-[#12060c] px-4 py-8 text-white">
        <div className="mx-auto max-w-2xl space-y-6">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-extrabold">Reveal setup</h1>
            <Link href="/admin/vote/results" className="rounded-xl px-3 py-2 text-sm font-semibold text-white/80 hover:bg-white/10">
              ← Results
            </Link>
          </div>
          <p className="text-white/75">
            Choose which categories to reveal and in what order. Then press <strong>Start</strong> and use{" "}
            <kbd className="rounded bg-white/15 px-1.5">Space</kbd> / <kbd className="rounded bg-white/15 px-1.5">→</kbd> or click to advance,{" "}
            <kbd className="rounded bg-white/15 px-1.5">←</kbd> to go back and <kbd className="rounded bg-white/15 px-1.5">F</kbd> for full screen.
          </p>
          <ol className="divide-y divide-white/10 rounded-2xl bg-white/5">
            {plan.map((p, i) => {
              const c = categories.find((x) => x.id === p.id)!;
              return (
                <li key={p.id} className="flex min-h-14 items-center gap-3 px-3">
                  <input
                    type="checkbox"
                    aria-label={`Include ${c.title}`}
                    className="h-5 w-5 accent-[var(--gold)]"
                    checked={p.on}
                    onChange={(e) => setPlan(plan.map((x) => (x.id === p.id ? { ...x, on: e.target.checked } : x)))}
                  />
                  <span className="flex-1">
                    <span className="font-semibold">{c.title}</span>
                    {c.blocked === "tie" && <span className="ml-2 rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-black">Tie: resolve in admin</span>}
                    {c.blocked === "novotes" && <span className="ml-2 text-xs text-white/60">No votes</span>}
                  </span>
                  <button
                    type="button"
                    className="h-11 w-11 rounded-lg hover:bg-white/10 disabled:opacity-30"
                    aria-label={`Move ${c.title} up`}
                    disabled={i === 0}
                    onClick={() => {
                      const n = [...plan];
                      [n[i - 1], n[i]] = [n[i]!, n[i - 1]!];
                      setPlan(n);
                    }}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="h-11 w-11 rounded-lg hover:bg-white/10 disabled:opacity-30"
                    aria-label={`Move ${c.title} down`}
                    disabled={i === plan.length - 1}
                    onClick={() => {
                      const n = [...plan];
                      [n[i + 1], n[i]] = [n[i]!, n[i + 1]!];
                      setPlan(n);
                    }}
                  >
                    ↓
                  </button>
                </li>
              );
            })}
          </ol>
          <button
            type="button"
            disabled={chosen.length === 0}
            onClick={() => {
              setRunning(true);
              document.documentElement.requestFullscreen?.().catch(() => {});
            }}
            className="min-h-14 w-full rounded-2xl bg-[var(--gold)] text-lg font-extrabold text-black disabled:opacity-40"
          >
            Start reveal ({chosen.length} categories)
          </button>
        </div>
      </main>
    );
  }

  return <Show title={title} logoUrl={logoUrl} showCounts={showCounts} categories={chosen} onExit={() => setRunning(false)} />;
}

function Show({
  title,
  logoUrl,
  showCounts,
  categories,
  onExit,
}: {
  title: string;
  logoUrl: string | null;
  showCounts: boolean;
  categories: RevealCategory[];
  onExit: () => void;
}) {
  const frames = useMemo(() => buildFrames(categories), [categories]);
  const [i, setI] = useState(0);
  const frame = frames[i]!;

  const next = useCallback(() => setI((x) => Math.min(frames.length - 1, x + 1)), [frames.length]);
  const prev = useCallback(
    () =>
      setI((x) => {
        let n = Math.max(0, x - 1);
        if (frames[n]?.kind === "suspense") n = Math.max(0, n - 1); // don't replay suspense going back
        return n;
      }),
    [frames],
  );

  // Suspense beat: hold ~2s, then reveal the winner automatically.
  useEffect(() => {
    if (frame.kind !== "suspense") return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(next, reduce ? 600 : SUSPENSE_MS);
    return () => clearTimeout(t);
  }, [frame, next]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === " " || e.key === "ArrowRight" || e.key === "PageDown" || e.key === "Enter") {
        e.preventDefault();
        if (frame.kind !== "suspense") next();
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        prev();
      } else if (e.key === "f" || e.key === "F") {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else document.documentElement.requestFullscreen?.().catch(() => {});
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [frame, next, prev]);

  const cat = frame.cat >= 0 ? categories[frame.cat]! : null;
  const winner = cat?.nominees.find((n) => n.id === cat.winnerId) ?? null;

  return (
    <main
      className="reveal relative flex h-dvh w-full cursor-pointer flex-col overflow-hidden text-white select-none"
      onClick={() => frame.kind !== "suspense" && next()}
      aria-live="polite"
    >
      <style>{`
        .reveal { background: radial-gradient(120% 90% at 50% 0%, #4a0f2c 0%, #1a0710 55%, #0b0307 100%); }
        .reveal .gold { color: var(--gold); }
        @keyframes rv-in { from { opacity: 0; transform: translateY(2vh) scale(.98); } to { opacity: 1; transform: none; } }
        @keyframes rv-pulse { 0%,100% { transform: scale(1); opacity: .6 } 50% { transform: scale(1.15); opacity: 1 } }
        @keyframes rv-glow { from { box-shadow: 0 0 0 0 rgba(212,165,55,.0); } to { box-shadow: 0 0 6vh 1vh rgba(212,165,55,.45); } }
        @keyframes rv-fall { to { transform: translateY(110vh) rotate(720deg); } }
        .rv-in { animation: rv-in .6s cubic-bezier(.2,.8,.2,1) both; }
        .rv-dot { animation: rv-pulse 0.9s ease-in-out infinite; }
        .rv-glow { animation: rv-glow 1.2s ease-out forwards; }
        .rv-confetti { position: absolute; top: -5vh; width: 1vh; height: 1.6vh; animation: rv-fall linear forwards; }
        @media (prefers-reduced-motion: reduce) { .rv-confetti { display: none; } }
      `}</style>

      <header className="flex items-center justify-between px-[3vw] pt-[2.5vh] text-[1.6vh] font-semibold tracking-[0.2em] text-white/60 uppercase">
        <span className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logoUrl && <img src={logoUrl} alt="" className="h-[4vh] w-auto" />}
          {title}
        </span>
        <span>{cat ? `${frame.cat + 1} / ${categories.length}` : ""}</span>
      </header>

      <section className="flex flex-1 flex-col items-center justify-center px-[4vw] text-center">
        {frame.kind === "title" && cat && (
          <div key={`t-${frame.cat}`} className="rv-in">
            <p className="gold text-[2.4vh] font-bold tracking-[0.3em] uppercase">And the award for</p>
            <h1 className="mt-[2vh] text-[min(9vh,7vw)] leading-[1.05] font-extrabold">{categoryHeading(cat)}</h1>
            {divisionLabel(cat.division) && (
              <p className="mt-[2.5vh] inline-block rounded-full border-[0.3vh] border-[var(--gold)] px-[3vh] py-[0.8vh] text-[3vh] font-bold tracking-[0.2em] text-[var(--gold)] uppercase">
                {divisionLabel(cat.division)}
              </p>
            )}
            {cat.description && <p className="mt-[2vh] text-[2.8vh] text-white/70">{cat.description}</p>}
          </div>
        )}

        {(frame.kind === "nominees" || frame.kind === "suspense" || frame.kind === "blocked") && cat && (
          <div className="w-full">
            <h2 className="mb-[4vh] text-[4vh] font-extrabold">{cat.title}</h2>
            <ul className="flex flex-wrap justify-center gap-[3vw]">
              {cat.nominees.slice(0, frame.kind === "nominees" ? frame.shown : cat.nominees.length).map((n) => (
                <li key={n.id} className="rv-in flex w-[min(22vh,18vw)] flex-col items-center">
                  <Avatar name={n.name} url={n.photoUrl} eager className="aspect-square w-full rounded-[2vh] text-[6vh]" />
                  <p className="mt-[1.5vh] text-[2.6vh] leading-tight font-bold">{n.name}</p>
                  {n.subtitle && <p className="text-[1.8vh] text-white/60">{n.subtitle}</p>}
                </li>
              ))}
            </ul>
            {frame.kind === "suspense" && (
              <div className="mt-[6vh] flex justify-center gap-[1.5vh]" aria-label="And the winner is…">
                {[0, 1, 2].map((d) => (
                  <span key={d} className="rv-dot h-[2vh] w-[2vh] rounded-full bg-[var(--gold)]" style={{ animationDelay: `${d * 0.15}s` }} />
                ))}
              </div>
            )}
            {frame.kind === "blocked" && (
              <p className="mt-[6vh] inline-block rounded-[2vh] bg-amber-400 px-[3vh] py-[1.5vh] text-[3vh] font-extrabold text-black">
                {cat.blocked === "tie" ? "Tie: resolve in admin" : "No votes in this category"}
              </p>
            )}
          </div>
        )}

        {frame.kind === "winner" && cat && winner && (
          <div key={`w-${frame.cat}`} className="rv-in flex flex-col items-center">
            <Confetti />
            <p className="gold text-[2.4vh] font-bold tracking-[0.3em] uppercase">{cat.title}</p>
            <div className="rv-glow mt-[3vh] w-[min(38vh,40vw)] overflow-hidden rounded-[3vh] ring-[0.6vh] ring-[var(--gold)]">
              <Avatar name={winner.name} url={winner.photoUrl} eager className="aspect-square w-full text-[12vh]" />
            </div>
            <h1 className="mt-[3vh] text-[min(8vh,6.5vw)] leading-none font-extrabold">{winner.name}</h1>
            {winner.subtitle && <p className="mt-[1vh] text-[2.6vh] text-white/70">{winner.subtitle}</p>}
            {showCounts && (
              <p className="gold mt-[2vh] text-[3vh] font-bold">
                {cat.winnerVotes} votes · {cat.winnerPct.toFixed(0)}%
              </p>
            )}
          </div>
        )}

        {frame.kind === "end" && (
          <div className="rv-in">
            <p className="gold text-[2.4vh] font-bold tracking-[0.3em] uppercase">{title}</p>
            <h1 className="mt-[2vh] text-[9vh] font-extrabold">Congratulations!</h1>
            <button
              type="button"
              className="mt-[4vh] rounded-xl bg-white/10 px-5 py-3 text-base font-semibold"
              onClick={(e) => {
                e.stopPropagation();
                onExit();
              }}
            >
              Back to setup
            </button>
          </div>
        )}
      </section>

      <footer className="flex justify-between px-[3vw] pb-[2vh] text-[1.4vh] text-white/35">
        <span>Space / → next · ← back · F full screen</span>
        <button
          type="button"
          className="rounded px-2 hover:text-white"
          onClick={(e) => {
            e.stopPropagation();
            onExit();
          }}
        >
          Exit
        </button>
      </footer>
    </main>
  );
}

function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 60 }, (_, k) => ({
        left: `${(k * 37) % 100}%`,
        delay: `${(k % 12) * 0.08}s`,
        dur: `${2.4 + (k % 7) * 0.35}s`,
        color: ["#d4a537", "#f4d27a", "#ffffff", "#b83a72", "#f08cb3"][k % 5],
      })),
    [],
  );
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
      {pieces.map((p, k) => (
        <span key={k} className="rv-confetti" style={{ left: p.left, background: p.color, animationDelay: p.delay, animationDuration: p.dur }} />
      ))}
    </div>
  );
}
