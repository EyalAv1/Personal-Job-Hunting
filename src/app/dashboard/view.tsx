import Link from "next/link";
import type { Application } from "@/lib/statuses";
import { appliedCounts, computeStats, dailySeries, safeTimeZone, type GroupRow, type StatusEvent } from "@/lib/stats";
import { ruleInsights, type Insight } from "@/lib/insights";
import { fmtRich } from "@/lib/i18n/rich";
import { dict, fmt, shortDate, type Dict, type Locale } from "@/lib/i18n";
import { DailyChart } from "./daily-chart";
import { RefreshInsights } from "./refresh-insights";

const pct = (r: number | null) => (r === null ? "–" : `${Math.round(r * 100)}%`);
const days = (d: number | null, t: Dict) =>
  d === null ? "–" : d < 1 ? t.dashboard.lessThanDay : fmt(t.dashboard.nDays, { n: Math.round(d) });

/** Consecutive days (ending today, or yesterday if today isn't done yet) that met the goal. */
function goalStreak(days: { count: number }[], goal: number) {
  let i = days.length - 1;
  if (days[i].count < goal) i--;
  let n = 0;
  for (; i >= 0 && days[i].count >= goal; i--) n++;
  return n;
}

function MissionRing({ done, goal }: { done: number; goal: number }) {
  const C = 2 * Math.PI * 50;
  const p = Math.min(1, done / Math.max(goal, 1));
  return (
    <div className="relative size-36 shrink-0 sm:size-40">
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id="missionRing" x1="0" x2="1">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="100%" stopColor="#a78bfa" />
          </linearGradient>
        </defs>
        <circle cx="60" cy="60" r="50" fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="10" />
        {p > 0 && (
          <circle
            cx="60" cy="60" r="50" fill="none" stroke="url(#missionRing)" strokeWidth="10" strokeLinecap="round"
            strokeDasharray={`${p * C} ${C}`}
            style={{ filter: "drop-shadow(0 0 6px rgb(34 211 238 / 0.6))" }}
          />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <span className="font-display text-4xl font-bold" dir="ltr">
          {done}<span className="text-xl text-slate-500"> / {goal}</span>
        </span>
      </div>
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="card p-4">
      <div className="text-sm text-slate-400">{label}</div>
      <div className="font-display mt-1 text-3xl font-bold tabular-nums text-glow">{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

function GroupTable({ title, rows, label, t }: { title: string; rows: GroupRow[]; label: (n: string) => string; t: Dict }) {
  const d = t.dashboard;
  return (
    <section className="card min-w-0">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">{d.noApplications}</p>
      ) : (
        <div className="-mx-2 overflow-x-auto px-2">
        <table className="w-full min-w-[22rem] text-start text-sm">
          <thead className="text-slate-500">
            <tr><th className="pb-2 font-medium"></th><th className="pb-2 text-end font-medium">{d.colApplied}</th><th className="pb-2 text-end font-medium">{d.responseRate}</th><th className="pb-2 text-end font-medium">{d.interviewRate}</th></tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map((r) => (
              <tr key={r.name} className="border-t border-white/5">
                <td className="py-2 text-start first-letter:uppercase">{label(r.name)}</td>
                <td className="py-2 text-end">{r.applied}</td>
                <td className="py-2 text-end">{pct(r.responseRate)}</td>
                <td className="py-2 text-end">{pct(r.interviewRate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </section>
  );
}

export function DashboardView({
  applications,
  events,
  profile,
  locale = "en",
  now = new Date(),
}: {
  applications: Application[];
  events: StatusEvent[];
  profile: { daily_goal: number | null; timezone: string | null; full_name: string | null; insights?: Insight[] | null; insights_at?: string | null };
  locale?: Locale;
  now?: Date;
}) {
  const t = dict(locale);
  const d = t.dashboard;
  const tz = safeTimeZone(profile.timezone);
  const goal = profile.daily_goal ?? 5;
  const counts = appliedCounts(applications, tz, now);
  const series = dailySeries(applications, tz, 30, now);
  const streak = goalStreak(dailySeries(applications, tz, 120, now), goal);
  const left = Math.max(0, goal - counts.today);
  const message =
    counts.today === 0 ? d.missionStart : left === 0 ? d.missionDone : left === 1 ? d.missionLeftOne : fmt(d.missionLeft, { n: left });
  const s = computeStats(applications, events, now);
  const daysThisMonth = Number(series.at(-1)!.day.slice(8, 10));
  const funnelMax = Math.max(s.funnel[0].count, 1);
  const insights = profile.insights?.length ? profile.insights : ruleInsights(s, counts, goal, t);

  if (applications.length === 0) {
    return (
      <div className="card mx-auto max-w-xl text-center">
        <h1 className="text-xl font-semibold">{d.emptyTitle}</h1>
        <p className="mt-2 text-slate-400">{d.emptyBody}</p>
        <Link href="/applications/new" className="btn mt-6">{t.applications.addJob}</Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold sm:text-3xl">
          {profile.full_name ? fmt(d.progressOf, { name: profile.full_name.split(" ")[0] }) : d.progress}
        </h1>
        <p className="text-sm text-slate-400">{fmt(d.countedIn, { tz })}</p>
      </div>

      <section className="card relative overflow-hidden">
        <div className="pointer-events-none absolute -top-24 -end-24 size-72 rounded-full bg-violet-500/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -start-24 size-72 rounded-full bg-cyan-400/15 blur-3xl" />
        <div className="relative flex flex-col items-center gap-6 text-center sm:flex-row sm:text-start">
          <MissionRing done={counts.today} goal={goal} />
          <div className="flex-1 space-y-3">
            <p className="eyebrow">{d.missionLabel}</p>
            <p className="font-display text-xl font-semibold sm:text-2xl">{message}</p>
            <div className="flex flex-wrap items-center justify-center gap-3 sm:justify-start">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm ${streak > 0 ? "bg-amber-400/15 text-amber-200" : "bg-white/5 text-slate-400"}`}>
                <span aria-hidden="true">🔥</span>
                {streak > 0 ? <><strong className="tabular-nums">{streak}</strong> {d.streak}</> : d.streakNone}
              </span>
              <Link href="/jobs" className="btn">{d.findJobs}</Link>
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-3">
        <Tile label={d.last7} value={counts.week} sub={fmt(d.goalPace, { n: goal * 7 })} />
        <Tile label={d.thisMonth} value={counts.month} sub={fmt(d.goalPaceSoFar, { n: goal * daysThisMonth })} />
        <Tile label={d.active} value={s.active} sub={fmt(d.appliedTotal, { n: s.totalApplied })} />
      </div>

      <section className="card">
        <div className="mb-3 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold">{d.suggestions}</h2>
            <p className="text-xs text-slate-500">
              {profile.insights?.length && profile.insights_at
                ? fmt(d.writtenBy, { date: shortDate(profile.insights_at, locale, tz) })
                : d.basedOn}
            </p>
          </div>
          <RefreshInsights />
        </div>
        {insights.length === 0 ? (
          <p className="text-sm text-slate-500">{d.nothingYet}</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {insights.slice(0, 4).map((i) => (
              <li key={i.title} className="rounded-md border border-white/10 p-3">
                <p className="font-medium">{i.kind === "positive" ? "✓ " : ""}{i.title}</p>
                <p className="mt-1 text-sm text-slate-400">{i.detail}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">{d.perDay}</h2>
        <DailyChart data={series} goal={goal} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-semibold">{d.funnelTitle}</h2>
          <p className="mb-4 text-xs text-slate-500">{d.funnelNote}</p>
          <div className="space-y-3">
            {s.funnel.map((f, i) => (
              <div key={f.stage} className="grid grid-cols-[6rem_1fr_5.5rem] items-center gap-3 text-sm">
                <span>{t.status[f.stage]}</span>
                <div className="h-5 rounded-e bg-white/10">
                  <div className="h-5 rounded-e bg-gradient-to-r from-cyan-400 to-violet-400" style={{ width: `${(f.count / funnelMax) * 100}%`, minWidth: f.count ? 4 : 0 }} />
                </div>
                <span className="text-end tabular-nums">
                  {f.count}
                  {i > 0 && <span className="text-slate-500"> · {pct(f.count / funnelMax)}</span>}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <h2 className="mb-4 font-semibold">{d.responses}</h2>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
            <div><dt className="text-slate-400">{d.responseRate}</dt><dd className="text-2xl font-semibold tabular-nums">{pct(s.responseRate)}</dd><dd className="text-xs text-slate-500">{fmt(d.heardBack, { n: s.responses, total: s.totalApplied })}</dd></div>
            <div><dt className="text-slate-400">{d.interviewRate}</dt><dd className="text-2xl font-semibold tabular-nums">{pct(s.interviewRate)}</dd><dd className="text-xs text-slate-500">{fmt(d.rejectedN, { n: s.rejected })}</dd></div>
            <div><dt className="text-slate-400">{d.firstReply}</dt><dd className="font-medium">{days(s.timing.firstResponse, t)}</dd></div>
            <div><dt className="text-slate-400">{d.appliedToScreening}</dt><dd className="font-medium">{days(s.timing.appliedToScreening, t)}</dd></div>
            <div><dt className="text-slate-400">{d.screeningToInterview}</dt><dd className="font-medium">{days(s.timing.screeningToInterview, t)}</dd></div>
            <div><dt className="text-slate-400">{d.interviewToOffer}</dt><dd className="font-medium">{days(s.timing.interviewToOffer, t)}</dd></div>
          </dl>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <GroupTable title={d.bySource} rows={s.bySource} label={(n) => t.sources[n as keyof Dict["sources"]] ?? n} t={t} />
        <GroupTable title={d.byTitle} rows={s.byTitle} label={(n) => n} t={t} />
      </div>

      {s.stale.length > 0 && (
        <section className="card">
          <h2 className="font-semibold">{d.staleTitle}</h2>
          <p className="mb-3 text-sm text-slate-400">{d.staleBody}</p>
          <ul className="divide-y divide-white/5 text-sm">
            {s.stale.slice(0, 8).map((a) => (
              <li key={a.id} className="flex justify-between py-2">
                <Link href={`/applications/${a.id}`} className="hover:text-cyan-300">{fmtRich(t.applications.at, { title: a.title, company: a.company })}</Link>
                <span className="text-slate-500">{fmt(d.nDays, { n: a.days })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
