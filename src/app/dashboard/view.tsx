import Link from "next/link";
import type { Application } from "@/lib/statuses";
import { appliedCounts, computeStats, dailySeries, safeTimeZone, type GroupRow, type StatusEvent } from "@/lib/stats";
import { ruleInsights, type Insight } from "@/lib/insights";
import { DailyChart } from "./daily-chart";
import { RefreshInsights } from "./refresh-insights";

const SOURCE_LABELS: Record<string, string> = {
  manual: "Other / manual", linkedin: "LinkedIn", company_site: "Company website",
  job_board: "Job board", referral: "Referral", recruiter: "Recruiter", auto: "Found by JobPilot",
};
const STAGE_LABELS = { applied: "Applied", screening: "Screening", interview: "Interview", offer: "Offer" };

const pct = (r: number | null) => (r === null ? "–" : `${Math.round(r * 100)}%`);
const days = (d: number | null) => (d === null ? "–" : d < 1 ? "< 1 day" : `${Math.round(d)} days`);

function Tile({ label, value, sub }: { label: string; value: string | number; sub?: React.ReactNode }) {
  return (
    <div className="card p-4">
      <div className="text-sm text-slate-600">{label}</div>
      <div className="mt-1 text-3xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

function GroupTable({ title, rows, label }: { title: string; rows: GroupRow[]; label: (n: string) => string }) {
  return (
    <section className="card">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">No applications yet.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-slate-500">
            <tr><th className="pb-2 font-medium"></th><th className="pb-2 text-right font-medium">Applied</th><th className="pb-2 text-right font-medium">Response rate</th><th className="pb-2 text-right font-medium">Interview rate</th></tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map((r) => (
              <tr key={r.name} className="border-t border-slate-100">
                <td className="py-2 first-letter:uppercase">{label(r.name)}</td>
                <td className="py-2 text-right">{r.applied}</td>
                <td className="py-2 text-right">{pct(r.responseRate)}</td>
                <td className="py-2 text-right">{pct(r.interviewRate)}</td>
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
  now = new Date(),
}: {
  applications: Application[];
  events: StatusEvent[];
  profile: { daily_goal: number | null; timezone: string | null; full_name: string | null; insights?: Insight[] | null; insights_at?: string | null };
  now?: Date;
}) {
  const tz = safeTimeZone(profile.timezone);
  const goal = profile.daily_goal ?? 5;
  const counts = appliedCounts(applications, tz, now);
  const series = dailySeries(applications, tz, 30, now);
  const s = computeStats(applications, events, now);
  const daysThisMonth = Number(series.at(-1)!.day.slice(8, 10));
  const funnelMax = Math.max(s.funnel[0].count, 1);
  const insights = profile.insights?.length ? profile.insights : ruleInsights(s, counts, goal);

  if (applications.length === 0) {
    return (
      <div className="card mx-auto max-w-xl text-center">
        <h1 className="text-xl font-semibold">Your dashboard is waiting for data</h1>
        <p className="mt-2 text-slate-600">Add the jobs you&apos;ve applied to and your progress will show up here.</p>
        <Link href="/applications/new" className="btn mt-6">+ Add a job</Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">
          {profile.full_name ? `${profile.full_name.split(" ")[0]}'s progress` : "Your progress"}
        </h1>
        <p className="text-sm text-slate-600">Counted in your time zone ({tz}).</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile
          label="Applied today"
          value={`${counts.today} / ${goal}`}
          sub={
            <div className="mt-1 h-1.5 w-full rounded-full bg-slate-100">
              <div className="h-1.5 rounded-full bg-blue-600" style={{ width: `${Math.min(100, (counts.today / goal) * 100)}%` }} />
            </div>
          }
        />
        <Tile label="Last 7 days" value={counts.week} sub={`Goal pace: ${goal * 7}`} />
        <Tile label="This month" value={counts.month} sub={`Goal pace so far: ${goal * daysThisMonth}`} />
        <Tile label="Active applications" value={s.active} sub={`${s.totalApplied} applied in total`} />
      </div>

      <section className="card">
        <div className="mb-3 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold">Suggestions for you</h2>
            <p className="text-xs text-slate-500">
              {profile.insights?.length && profile.insights_at
                ? `Written by Claude from your numbers, ${new Date(profile.insights_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}.`
                : "Based on your numbers. Refresh for a personal plan from Claude."}
            </p>
          </div>
          <RefreshInsights />
        </div>
        {insights.length === 0 ? (
          <p className="text-sm text-slate-500">Nothing stands out yet. Keep tracking your applications and suggestions will appear here.</p>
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
        <h2 className="mb-3 font-semibold">Applications per day, last 30 days</h2>
        <DailyChart data={series} goal={goal} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-semibold">How far your applications get</h2>
          <p className="mb-4 text-xs text-slate-500">Each bar counts applications that reached that stage or a later one.</p>
          <div className="space-y-3">
            {s.funnel.map((f, i) => (
              <div key={f.stage} className="grid grid-cols-[6rem_1fr_5.5rem] items-center gap-3 text-sm">
                <span>{STAGE_LABELS[f.stage]}</span>
                <div className="h-5 rounded-r bg-slate-100">
                  <div className="h-5 rounded-r bg-blue-600" style={{ width: `${(f.count / funnelMax) * 100}%`, minWidth: f.count ? 4 : 0 }} />
                </div>
                <span className="text-right tabular-nums">
                  {f.count}
                  {i > 0 && <span className="text-slate-500"> · {pct(f.count / funnelMax)}</span>}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <h2 className="mb-4 font-semibold">Responses and timing</h2>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
            <div><dt className="text-slate-600">Response rate</dt><dd className="text-2xl font-semibold tabular-nums">{pct(s.responseRate)}</dd><dd className="text-xs text-slate-500">{s.responses} of {s.totalApplied} heard back</dd></div>
            <div><dt className="text-slate-600">Interview rate</dt><dd className="text-2xl font-semibold tabular-nums">{pct(s.interviewRate)}</dd><dd className="text-xs text-slate-500">{s.rejected} rejected</dd></div>
            <div><dt className="text-slate-600">Time to first reply</dt><dd className="font-medium">{days(s.timing.firstResponse)}</dd></div>
            <div><dt className="text-slate-600">Applied → screening</dt><dd className="font-medium">{days(s.timing.appliedToScreening)}</dd></div>
            <div><dt className="text-slate-600">Screening → interview</dt><dd className="font-medium">{days(s.timing.screeningToInterview)}</dd></div>
            <div><dt className="text-slate-600">Interview → offer</dt><dd className="font-medium">{days(s.timing.interviewToOffer)}</dd></div>
          </dl>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <GroupTable title="Where your applications work best" rows={s.bySource} label={(n) => SOURCE_LABELS[n] ?? n} />
        <GroupTable title="Job titles you applied to" rows={s.byTitle} label={(n) => n} />
      </div>

      {s.stale.length > 0 && (
        <section className="card">
          <h2 className="font-semibold">No answer for 2+ weeks</h2>
          <p className="mb-3 text-sm text-slate-600">Consider a follow-up email, or mark them as ghosted so your stats stay accurate.</p>
          <ul className="divide-y divide-slate-100 text-sm">
            {s.stale.slice(0, 8).map((a) => (
              <li key={a.id} className="flex justify-between py-2">
                <Link href={`/applications/${a.id}`} className="hover:text-blue-700">{a.title} at {a.company}</Link>
                <span className="text-slate-500">{a.days} days</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
