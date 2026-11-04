"use client";

import { useState } from "react";
import useSWR from "swr";
import { Card } from "@/components/ui";
import type { Turnout } from "@/lib/results";
import { formatWATTime } from "@/lib/time";

type Payload = { status: string; turnout: Turnout };

const fetcher = (url: string) =>
  fetch(url, { cache: "no-cache" }).then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.json() as Promise<Payload>;
  });

export function TurnoutCard({ initial, accessMode }: { initial: Payload; accessMode: "code" | "link" }) {
  // The browser sends If-None-Match automatically; unchanged polls come back as tiny 304s.
  const { data, error } = useSWR("/api/admin/turnout", fetcher, {
    refreshInterval: 15_000,
    fallbackData: initial,
    revalidateOnFocus: true,
  });
  const t = (data ?? initial).turnout;
  const pct = t.codesIssued ? Math.round((t.codesUsed / t.codesIssued) * 100) : 0;
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-extrabold">Turnout</h2>
        <p className="text-xs text-muted">{error ? "Offline · retrying" : "Live · updates every 15s"}</p>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-surface-2 p-3">
          <dt className="text-xs font-semibold text-muted">Ballots submitted</dt>
          <dd className="text-3xl font-extrabold tabular-nums">{t.ballots}</dd>
        </div>
        {accessMode === "code" && (
          <div className="rounded-xl bg-surface-2 p-3">
            <dt className="text-xs font-semibold text-muted">Codes used</dt>
            <dd className="text-3xl font-extrabold tabular-nums">
              {t.codesUsed}
              <span className="text-base font-semibold text-muted"> / {t.codesIssued}</span>
            </dd>
            <dd className="text-xs text-muted">{pct}% of issued codes</dd>
          </div>
        )}
      </dl>
      <Sparkline series={t.series} />
      <p className="mt-2 text-xs text-muted">Tallies stay hidden until voting closes.</p>
    </Card>
  );
}

/** Ballots over time (cumulative, 15-minute buckets). Single series: no legend. */
function Sparkline({ series }: { series: Turnout["series"] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (series.length < 2) {
    return <p className="mt-4 text-sm text-muted">The ballots-over-time chart appears after the first few votes.</p>;
  }
  const W = 320;
  const H = 72;
  const pad = 4;
  const max = series[series.length - 1]!.total || 1;
  const x = (i: number) => pad + (i / (series.length - 1)) * (W - pad * 2);
  const y = (v: number) => H - pad - (v / max) * (H - pad * 2);
  const d = series.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.total).toFixed(1)}`).join(" ");
  const h = hover !== null ? series[hover] : null;
  return (
    <figure className="mt-4">
      <figcaption className="mb-1 flex justify-between text-xs text-muted">
        <span>Ballots over time</span>
        <span aria-live="polite">{h ? `${formatWATTime(h.t)} · ${h.total} ballots` : `Total ${max}`}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-18 w-full touch-none"
        role="img"
        aria-label={`Ballots over time, rising to ${max}`}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left) / r.width) * (series.length - 1));
          setHover(Math.max(0, Math.min(series.length - 1, i)));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <line x1={pad} x2={W - pad} y1={H - pad} y2={H - pad} stroke="var(--border)" strokeWidth={1} />
        <path d={d} fill="none" stroke="var(--ring)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {h && hover !== null && (
          <>
            <line x1={x(hover)} x2={x(hover)} y1={pad} y2={H - pad} stroke="var(--muted)" strokeWidth={1} strokeDasharray="2 3" />
            <circle cx={x(hover)} cy={y(h.total)} r={4} fill="var(--ring)" stroke="var(--surface)" strokeWidth={2} />
          </>
        )}
      </svg>
    </figure>
  );
}
