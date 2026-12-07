import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Application } from "./statuses";
import { appliedCounts, computeStats, dayKey, safeTimeZone, type StatusEvent } from "./stats";
import { ruleInsights, type Insight } from "./insights";
import { coachSuggestions } from "./ai-coach";
import { escapeHtml, sendEmail } from "./email";

type Profile = {
  id: string;
  full_name: string | null;
  timezone: string;
  email_hour: number;
  last_report_on: string | null;
  daily_goal: number;
  min_match_score: number;
  apply_mode: string;
  target_titles: string[];
  seniority: string | null;
  years_experience: number | null;
  insights: Insight[] | null;
  insights_at: string | null;
};

type MatchRow = {
  score: number;
  reasons: string[];
  prepared_at: string | null;
  jobs: { title: string; company: string; location: string | null; url: string; apply_url: string | null };
};

function localHour(now: Date, tz: string) {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(now));
}

/** Builds fresh suggestions for one user (rules + Claude) and stores them on the profile. */
export async function refreshInsights(
  db: SupabaseClient,
  p: Pick<Profile, "id" | "timezone" | "daily_goal" | "target_titles" | "seniority" | "years_experience">,
  apps: Application[],
  events: StatusEvent[],
) {
  const counts = appliedCounts(apps, safeTimeZone(p.timezone));
  const stats = computeStats(apps, events);
  const rules = ruleInsights(stats, counts, p.daily_goal);
  let insights = rules;
  try {
    insights = await coachSuggestions({
      profile: { target_titles: p.target_titles, seniority: p.seniority, years_experience: p.years_experience, daily_goal: p.daily_goal },
      counts,
      stats,
      rules,
    });
  } catch (e) {
    console.error("coachSuggestions failed; using rule insights", e);
  }
  await db.from("profiles").update({ insights, insights_at: new Date().toISOString() }).eq("id", p.id);
  return { counts, stats, insights };
}

function renderEmail(p: Profile, appUrl: string, d: {
  counts: { today: number; week: number; month: number };
  matches: MatchRow[];
  ready: MatchRow[];
  stale: { title: string; company: string; days: number }[];
  insights: Insight[];
}) {
  const e = escapeHtml;
  const first = p.full_name?.split(" ")[0];
  const job = (m: MatchRow, extra = "") =>
    `<li style="margin-bottom:10px"><a href="${e(m.jobs.apply_url ?? m.jobs.url)}" style="color:#1d4ed8;font-weight:600">${e(m.jobs.title)}</a> at ${e(m.jobs.company)}${m.jobs.location ? ` · ${e(m.jobs.location)}` : ""} <span style="color:#166534">(${m.score}% match)</span>${extra}</li>`;
  const section = (title: string, body: string) => `<h2 style="font-size:16px;margin:24px 0 8px">${title}</h2>${body}`;

  return `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:560px;margin:auto;color:#0f172a">
<h1 style="font-size:20px">${first ? `Hi ${e(first)}, here` : "Here"}'s your day in your job search</h1>
<p style="font-size:15px">Applied today: <b>${d.counts.today} / ${p.daily_goal}</b> · last 7 days: <b>${d.counts.week}</b> · this month: <b>${d.counts.month}</b></p>
${d.ready.length ? section("Ready for you to submit", `<p style="color:#475569;margin:0 0 8px">Cover letters are written. Open each one in JobPilot, copy the letter, and submit on the company's page.</p><ul style="padding-left:18px">${d.ready.map((m) => job({ ...m, jobs: { ...m.jobs, apply_url: `${appUrl}/jobs?tab=ready` } })).join("")}</ul>`) : ""}
${d.matches.length ? section("New jobs that fit you", `<ul style="padding-left:18px">${d.matches.map((m) => job(m, m.reasons[0] ? `<br><span style="color:#475569">${e(m.reasons[0])}</span>` : "")).join("")}</ul>`) : section("New jobs that fit you", `<p style="color:#475569">No new strong matches today. Watching more companies gives the search more to work with.</p>`)}
${d.stale.length ? section("Worth a follow-up", `<ul style="padding-left:18px">${d.stale.slice(0, 5).map((s) => `<li>${e(s.title)} at ${e(s.company)}: no answer for ${s.days} days</li>`).join("")}</ul>`) : ""}
${d.insights.length ? section("Suggestions", d.insights.slice(0, 3).map((i) => `<p style="margin:0 0 10px"><b>${e(i.title)}</b><br><span style="color:#475569">${e(i.detail)}</span></p>`).join("")) : ""}
<p style="margin-top:28px"><a href="${e(appUrl)}/jobs" style="background:#2563eb;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Open JobPilot</a></p>
<p style="color:#94a3b8;font-size:12px;margin-top:24px">You get this because daily emails are on. Turn them off on your profile page.</p>
</div>`;
}

/** Sends each user's daily report once per local day, at or after their chosen hour. */
export async function runDailyReports(db: SupabaseClient, now = new Date()) {
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const { data: profiles } = await db
    .from("profiles")
    .select("id, full_name, timezone, email_hour, last_report_on, daily_goal, min_match_score, apply_mode, target_titles, seniority, years_experience, insights, insights_at")
    .eq("daily_email", true)
    .not("onboarded_at", "is", null);

  const result: Record<string, unknown> = {};
  for (const p of (profiles ?? []) as Profile[]) {
    const tz = safeTimeZone(p.timezone);
    const today = dayKey(now, tz);
    if (p.last_report_on === today || localHour(now, tz) < p.email_hour) continue;

    try {
      const { data: auth } = await db.auth.admin.getUserById(p.id);
      const email = auth.user?.email;
      if (!email) continue;

      const since = new Date(now.getTime() - 86_400_000).toISOString();
      const [{ data: apps }, { data: events }, { data: matches }, { data: ready }] = await Promise.all([
        db.from("applications").select("*").eq("user_id", p.id),
        db.from("application_events").select("application_id, from_status, to_status, created_at").eq("user_id", p.id),
        db.from("job_matches").select("score, reasons, prepared_at, jobs(title, company, location, url, apply_url)")
          .eq("user_id", p.id).eq("status", "new").gte("created_at", since).gte("score", p.min_match_score)
          .is("prepared_at", null).order("score", { ascending: false }).limit(5),
        db.from("job_matches").select("score, reasons, prepared_at, jobs(title, company, location, url, apply_url)")
          .eq("user_id", p.id).eq("status", "new").not("prepared_at", "is", null)
          .order("score", { ascending: false }).limit(10),
      ]);

      const { counts, stats, insights } = await refreshInsights(db, p, (apps ?? []) as Application[], (events ?? []) as StatusEvent[]);
      const html = renderEmail(p, appUrl, {
        counts,
        matches: (matches ?? []) as unknown as MatchRow[],
        ready: (ready ?? []) as unknown as MatchRow[],
        stale: stats.stale,
        insights,
      });
      const sent = await sendEmail(email, `Your job search today: ${counts.today} applied, ${(matches ?? []).length} new matches`, html);
      await db.from("profiles").update({ last_report_on: today }).eq("id", p.id);
      result[p.id] = { sent };
    } catch (e) {
      result[p.id] = { error: e instanceof Error ? e.message : String(e) };
    }
  }
  return result;
}

export { renderEmail as _renderEmailForTests };
