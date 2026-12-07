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

function Tile({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="card p-4">
      <div className="text-sm text-slate-600">{label}</div>
      <div className="mt-1 text-3xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

function GroupTable({ title, rows, label, t }: { title: string; rows: GroupRow[]; label: (n: string) => string; t: Dict }) {
  const d = t.dashboard;
  return (
    <section className="card">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">{d.noApplications}</p>
      ) : (
        <table className="w-full text-start text-sm">
          <thead className="text-slate-500">
            <tr><th className="pb-2 font-medium"></th><th className="pb-2 text-end font-medium">{d.colApplied}</th><th className="pb-2 text-end font-medium">{d.responseRate}</th><th className="pb-2 text-end font-medium">{d.interviewRate}</th></tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map((r) => (
              <tr key={r.name} className="border-t border-slate-100">
                <td className="py-2 text-start first-letter:uppercase">{label(r.name)}</td>
                <td className="py-2 text-end">{r.applied}</td>
                <td className="py-2 text-end">{pct(r.responseRate)}</td>
                <td className="py-2 text-end">{pct(r.interviewRate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
  const s = computeStats(applications, events, now);
  const daysThisMonth = Number(series.at(-1)!.day.slice(8, 10));
  const funnelMax = Math.max(s.funnel[0].count, 1);
  const insights = profile.insights?.length ? profile.insights : ruleInsights(s, counts, goal, t);

  if (applications.length === 0) {
    return (
      <div className="card mx-auto max-w-xl text-center">
        <h1 className="text-xl font-semibold">{d.emptyTitle}</h1>
        <p className="mt-2 text-slate-600">{d.emptyBody}</p>
        <Link href="/applications/new" className="btn mt-6">{t.applications.addJob}</Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">
          {profile.full_name ? fmt(d.progressOf, { name: profile.full_name.split(" ")[0] }) : d.progress}
        </h1>
        <p className="text-sm text-slate-600">{fmt(d.countedIn, { tz })}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile
          label={d.appliedToday}
          value={<bdi dir="ltr">{counts.today} / {goal}</bdi>}
          sub={
            <div className="mt-1 h-1.5 w-full rounded-full bg-slate-100">
              <div className="h-1.5 rounded-full bg-blue-600" style={{ width: `${Math.min(100, (counts.today / goal) * 100)}%` }} />
            </div>
          }
        />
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
              <li key={i.title} className="rounded-md border border-slate-200 p-3">
                <p className="font-medium">{i.kind === "positive" ? "✓ " : ""}{i.title}</p>
                <p className="mt-1 text-sm text-slate-600">{i.detail}</p>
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
                <div className="h-5 rounded-e bg-slate-100">
                  <div className="h-5 rounded-e bg-blue-600" style={{ width: `${(f.count / funnelMax) * 100}%`, minWidth: f.count ? 4 : 0 }} />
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
            <div><dt className="text-slate-600">{d.responseRate}</dt><dd className="text-2xl font-semibold tabular-nums">{pct(s.responseRate)}</dd><dd className="text-xs text-slate-500">{fmt(d.heardBack, { n: s.responses, total: s.totalApplied })}</dd></div>
            <div><dt className="text-slate-600">{d.interviewRate}</dt><dd className="text-2xl font-semibold tabular-nums">{pct(s.interviewRate)}</dd><dd className="text-xs text-slate-500">{fmt(d.rejectedN, { n: s.rejected })}</dd></div>
            <div><dt className="text-slate-600">{d.firstReply}</dt><dd className="font-medium">{days(s.timing.firstResponse, t)}</dd></div>
            <div><dt className="text-slate-600">{d.appliedToScreening}</dt><dd className="font-medium">{days(s.timing.appliedToScreening, t)}</dd></div>
            <div><dt className="text-slate-600">{d.screeningToInterview}</dt><dd className="font-medium">{days(s.timing.screeningToInterview, t)}</dd></div>
            <div><dt className="text-slate-600">{d.interviewToOffer}</dt><dd className="font-medium">{days(s.timing.interviewToOffer, t)}</dd></div>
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
          <p className="mb-3 text-sm text-slate-600">{d.staleBody}</p>
          <ul className="divide-y divide-slate-100 text-sm">
            {s.stale.slice(0, 8).map((a) => (
              <li key={a.id} className="flex justify-between py-2">
                <Link href={`/applications/${a.id}`} className="hover:text-blue-700">{fmtRich(t.applications.at, { title: a.title, company: a.company })}</Link>
                <span className="text-slate-500">{fmt(d.nDays, { n: a.days })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
