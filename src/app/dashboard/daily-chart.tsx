"use client";

import { useState } from "react";

type Point = { day: string; count: number };

const W = 720, H = 200, PAD_L = 28, PAD_B = 24, PAD_T = 12;

function fmt(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** Applications per day as bars, with the daily goal as a dashed reference line. */
export function DailyChart({ data, goal }: { data: Point[]; goal: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(goal, ...data.map((p) => p.count), 1);
  const yMax = Math.ceil(max * 1.15);
  const plotW = W - PAD_L, plotH = H - PAD_B - PAD_T;
  const slot = plotW / data.length;
  const barW = Math.max(4, slot - 4);
  const y = (v: number) => PAD_T + plotH - (v / yMax) * plotH;
  const ticks = [0, Math.round(yMax / 2), yMax];
  const hp = hover !== null ? data[hover] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Applications per day, last 30 days">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD_L} x2={W} y1={y(t)} y2={y(t)} stroke="#e5e7eb" strokeWidth={1} />
            <text x={PAD_L - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#666666">{t}</text>
          </g>
        ))}
        {data.map((p, i) => {
          const x = PAD_L + i * slot + (slot - barW) / 2;
          const h = Math.max(0, y(0) - y(p.count));
          return (
            <g key={p.day} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              {/* Hit target spans the whole slot, larger than the bar. */}
              <rect x={PAD_L + i * slot} y={PAD_T} width={slot} height={plotH} fill="transparent" />
              {p.count > 0 && (
                <path
                  d={`M${x},${y(0)} V${y(p.count) + Math.min(4, h)} q0,-4 4,-4 h${barW - 8} q4,0 4,4 V${y(0)} Z`}
                  fill="#257de0"
                  opacity={hover === null || hover === i ? 1 : 0.55}
                />
              )}
            </g>
          );
        })}
        <line x1={PAD_L} x2={W} y1={y(goal)} y2={y(goal)} stroke="#191919" strokeDasharray="4 4" strokeWidth={1.5} />
        <text x={W - 4} y={y(goal) - 6} textAnchor="end" fontSize={11} fill="#191919">Daily goal: {goal}</text>
        {data.map((p, i) =>
          i % 7 === data.length % 7 || i === data.length - 1 ? (
            <text
              key={p.day}
              x={i === data.length - 1 ? W : PAD_L + i * slot + slot / 2}
              y={H - 6}
              textAnchor={i === data.length - 1 ? "end" : "middle"}
              fontSize={11}
              fill="#666666"
            >
              {i === data.length - 1 ? "Today" : fmt(p.day)}
            </text>
          ) : null,
        )}
      </svg>
      {hp && hover !== null && (
        <div
          className="pointer-events-none absolute -translate-x-1/2 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs shadow"
          style={{ left: `${((PAD_L + hover * slot + slot / 2) / W) * 100}%`, top: 0 }}
        >
          <div className="text-slate-500">{fmt(hp.day)}</div>
          <div className="font-medium">{hp.count} application{hp.count === 1 ? "" : "s"}</div>
        </div>
      )}
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-slate-500">Show as table</summary>
        <table className="mt-2 w-full max-w-xs text-left">
          <thead><tr><th className="font-medium">Day</th><th className="font-medium">Applications</th></tr></thead>
          <tbody>
            {[...data].reverse().map((p) => (
              <tr key={p.day}><td>{fmt(p.day)}</td><td>{p.count}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
