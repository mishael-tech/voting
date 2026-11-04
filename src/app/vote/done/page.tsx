import { getActiveElection } from "@/lib/election";

export default async function DonePage({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  const [{ preview }, election] = await Promise.all([searchParams, getActiveElection()]);
  const colors = ["var(--gold)", "var(--accent)", "#f08cb3", "#f4d27a", "#ffffff"];
  return (
    <main className="brand-band relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-6 text-center">
      <style>{`
        @keyframes lm-fall { to { transform: translateY(105vh) rotate(540deg); } }
        .lm-confetti { position: absolute; top: -12px; width: 8px; height: 13px; border-radius: 2px; animation: lm-fall linear forwards; }
        @media (prefers-reduced-motion: reduce) { .lm-confetti { display: none; } }
      `}</style>
      <div aria-hidden>
        {Array.from({ length: 40 }, (_, k) => (
          <span
            key={k}
            className="lm-confetti"
            style={{
              left: `${(k * 41) % 100}%`,
              background: colors[k % colors.length],
              animationDuration: `${2.2 + (k % 6) * 0.4}s`,
              animationDelay: `${(k % 10) * 0.07}s`,
            }}
          />
        ))}
      </div>
      <div className="animate-fade relative">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-gold text-4xl text-wine shadow-lg" aria-hidden>
          ✓
        </div>
        <h1 className="mt-6 text-3xl font-extrabold">{preview ? "Preview finished" : "Your votes are in!"}</h1>
        <p className="mt-2 text-lg text-white/85">
          {preview ? "Nothing was saved. Close this tab to return to admin." : "Thank you for voting."}
        </p>
        <p className="mt-8 text-xl font-bold text-gold">{election?.doneMessage ?? "See you at the Award Night · 11 Dec"}</p>
      </div>
    </main>
  );
}
