"use client";

import { useState, useTransition } from "react";
import { fmt } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
import type { StoredSkillPlan } from "@/lib/skill-gaps";
import { refreshMySkillGaps } from "./actions";

/** The "What to learn" card on the "Almost a match" tab. */
export function LearnPlan({ plan, writtenAt, intro }: { plan: StoredSkillPlan | null; writtenAt: string | null; intro: string | null }) {
  const { t } = useT();
  const tj = t.jobs;
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();

  return (
    <section className="card space-y-4 p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">{tj.learnTitle}</h2>
          {intro && <p className="text-sm text-slate-400">{intro}</p>}
        </div>
        <div className="shrink-0 text-end">
          <button className="btn-secondary" disabled={pending} onClick={() => start(async () => setError((await refreshMySkillGaps()).error))}>
            {pending ? t.dashboard.thinking : tj.learnRefresh}
          </button>
          {writtenAt && <p className="mt-1 text-xs text-slate-500">{fmt(tj.learnWritten, { date: writtenAt })}</p>}
          {error && <p className="mt-1 max-w-56 text-xs text-rose-400">{error}</p>}
        </div>
      </div>

      {!plan ? (
        <p className="text-sm text-slate-400">{tj.learnEmpty}</p>
      ) : (
        <>
          <p className="text-sm text-slate-200" dir="auto">{plan.summary}</p>
          <ol className="space-y-3">
            {plan.skills.map((s, i) => (
              <li key={s.skill} className="rounded-xl border border-white/10 bg-white/5 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold" dir="auto">{i + 1}. {s.skill}</h3>
                  <span className="rounded-full bg-cyan-400/15 px-2.5 py-0.5 text-xs text-cyan-300">{fmt(tj.learnJobs, { n: s.jobs })}</span>
                </div>
                <p className="mt-1 text-sm text-slate-300" dir="auto">{s.why}</p>
                <p className="mt-2 text-sm text-slate-400" dir="auto"><b className="text-slate-300">{tj.learnHow}</b> {s.how}</p>
                <p className="text-sm text-slate-400" dir="auto"><b className="text-slate-300">{tj.learnTime}</b> {s.time}</p>
                {s.titles.length > 0 && (
                  <p className="mt-2 flex flex-wrap gap-1.5">
                    {s.titles.map((x) => <span key={x} className="rounded-full border border-white/10 px-2 py-0.5 text-xs text-slate-400" dir="auto">{x}</span>)}
                  </p>
                )}
              </li>
            ))}
          </ol>
          {plan.by_title.length > 0 && (
            <div>
              <h3 className="mb-1 text-sm font-semibold text-slate-300">{tj.learnByTitle}</h3>
              <ul className="space-y-1 text-sm">
                {plan.by_title.map((b) => (
                  <li key={b.title} className="text-slate-400" dir="auto"><b className="text-slate-300">{b.title}:</b> {b.advice}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
