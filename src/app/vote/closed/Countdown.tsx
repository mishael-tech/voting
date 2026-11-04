"use client";

import { useEffect, useState } from "react";

export function Countdown({ to }: { to: string }) {
  const target = new Date(to).getTime();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= target) window.location.reload();
    }, 1000);
    return () => clearInterval(t);
  }, [target]);
  if (now === null) return null;
  const s = Math.max(0, Math.floor((target - now) / 1000));
  const parts = [
    { v: Math.floor(s / 86400), l: "days" },
    { v: Math.floor((s % 86400) / 3600), l: "hours" },
    { v: Math.floor((s % 3600) / 60), l: "mins" },
    { v: s % 60, l: "secs" },
  ];
  return (
    <div className="mt-6 grid grid-cols-4 gap-2" role="timer" aria-label="Time until voting opens">
      {parts.map((p) => (
        <div key={p.l} className="rounded-2xl bg-surface p-3 shadow-sm">
          <div className="text-3xl font-extrabold text-fg tabular-nums">{String(p.v).padStart(2, "0")}</div>
          <div className="text-xs font-semibold uppercase">{p.l}</div>
        </div>
      ))}
    </div>
  );
}
