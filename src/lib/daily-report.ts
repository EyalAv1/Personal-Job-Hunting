import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Application } from "./statuses";
import { appliedCounts, computeStats, dayKey, safeTimeZone, type StatusEvent } from "./stats";
import { ruleInsights, type Insight } from "./insights";
import { coachSuggestions } from "./ai-coach";
import { escapeHtml, sendEmail } from "./email";
import { dict, dir, fmt, isLocale, type Locale } from "./i18n";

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
  language: string | null;
};

type MatchRow = {
  score: number;
  reasons: string[];
  prepared_at: string | null;
  jobs: { title: string; company: string; location: string | null; url: string; apply_url: string | null };
};

function localeOf(p: { language?: string | null }): Locale {
  return isLocale(p.language) ? p.language : "en";
}

function localHour(now: Date, tz: string) {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(now));
}

/** Builds fresh suggestions for one user (rules + Claude) and stores them on the profile. */
export async function refreshInsights(
  db: SupabaseClient,
  p: Pick<Profile, "id" | "timezone" | "daily_goal" | "target_titles" | "seniority" | "years_experience" | "language">,
  apps: Application[],
  events: StatusEvent[],
) {
  const counts = appliedCounts(apps, safeTimeZone(p.timezone));
  const stats = computeStats(apps, events);
  const rules = ruleInsights(stats, counts, p.daily_goal, dict(localeOf(p)));
  let insights = rules;
  try {
    insights = await coachSuggestions({
      profile: { target_titles: p.target_titles, seniority: p.seniority, years_experience: p.years_experience, daily_goal: p.daily_goal },
      counts,
      stats,
      rules,
      language: localeOf(p),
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
  const locale = localeOf(p);
  const t = dict(locale).email;
  const first = p.full_name?.split(" ")[0];
  const ul = (items: string) => `<ul style="padding-inline-start:18px;margin:0">${items}</ul>`;
  const job = (m: MatchRow, extra = "") =>
    `<li style="margin-bottom:10px">${fmt(t.at, {
      title: `<a href="${e(m.jobs.apply_url ?? m.jobs.url)}" style="color:#1d4ed8;font-weight:600" dir="auto">${e(m.jobs.title)}</a>`,
      company: `<bdi>${e(m.jobs.company)}</bdi>`,
    })}${m.jobs.location ? ` · <bdi>${e(m.jobs.location)}</bdi>` : ""} <span style="color:#166534">(${fmt(t.match, { n: m.score })})</span>${extra}</li>`;
  const section = (title: string, body: string) => `<h2 style="font-size:16px;margin:24px 0 8px">${title}</h2>${body}`;

  return `<div dir="${dir(locale)}" lang="${locale}" style="font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:560px;margin:auto;color:#0f172a">
<h1 style="font-size:20px">${first ? fmt(t.greeting, { name: e(first) }) : t.greetingNoName}</h1>
<p style="font-size:15px">${fmt(t.counts, { today: `<bdi dir="ltr">${d.counts.today} / ${p.daily_goal}</bdi>`, week: d.counts.week, month: d.counts.month })}</p>
${d.ready.length ? section(t.ready, `<p style="color:#475569;margin:0 0 8px">${t.readyBody}</p>${ul(d.ready.map((m) => job({ ...m, jobs: { ...m.jobs, apply_url: `${appUrl}/jobs?tab=ready` } })).join(""))}`) : ""}
${section(t.newJobs, d.matches.length ? ul(d.matches.map((m) => job(m, m.reasons[0] ? `<br><span style="color:#475569" dir="auto">${e(m.reasons[0])}</span>` : "")).join("")) : `<p style="color:#475569">${t.noNewJobs}</p>`)}
${d.stale.length ? section(t.followUp, ul(d.stale.slice(0, 5).map((s) => `<li>${fmt(t.noAnswer, { title: `<bdi>${e(s.title)}</bdi>`, company: `<bdi>${e(s.company)}</bdi>`, n: s.days })}</li>`).join(""))) : ""}
${d.insights.length ? section(t.suggestions, d.insights.slice(0, 3).map((i) => `<p style="margin:0 0 10px" dir="auto"><b>${e(i.title)}</b><br><span style="color:#475569">${e(i.detail)}</span></p>`).join("")) : ""}
<p style="margin-top:28px"><a href="${e(appUrl)}/jobs" style="background:#2563eb;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">${t.open}</a></p>
<p style="color:#94a3b8;font-size:12px;margin-top:24px">${t.footer}</p>
</div>`;
}

/** Sends each user's daily report once per local day, at or after their chosen hour. */
export async function runDailyReports(db: SupabaseClient, now = new Date()) {
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const { data: profiles } = await db
    .from("profiles")
    .select("id, full_name, timezone, email_hour, last_report_on, daily_goal, min_match_score, apply_mode, target_titles, seniority, years_experience, insights, insights_at, language")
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
      const subject = fmt(dict(localeOf(p)).email.subject, { today: counts.today, n: (matches ?? []).length });
      const sent = await sendEmail(email, subject, html);
      await db.from("profiles").update({ last_report_on: today }).eq("id", p.id);
      result[p.id] = { sent };
    } catch (e) {
      result[p.id] = { error: e instanceof Error ? e.message : String(e) };
    }
  }
  return result;
}

export { renderEmail as _renderEmailForTests };
