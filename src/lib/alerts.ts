import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Instant alerts: sends each user's new strong matches (Claude score at or above their minimum)
 * to an n8n webhook, which forwards them to Telegram. Runs at the end of every scheduled run.
 * Set ALERT_WEBHOOK_URL (and optionally ALERT_WEBHOOK_SECRET, sent as the x-alert-secret header).
 */
export async function sendAlerts(db: SupabaseClient) {
  const url = process.env.ALERT_WEBHOOK_URL?.trim();
  if (!url) return { skipped: "no ALERT_WEBHOOK_URL" };
  const appUrl = process.env.APP_URL ?? "";

  const { data: profiles } = await db.from("profiles").select("id, full_name, language, min_match_score").not("onboarded_at", "is", null);
  const result: Record<string, unknown> = {};
  for (const p of profiles ?? []) {
    const { data: rows, error } = await db
      .from("job_matches")
      .select("job_id, score, reasons, jobs(title, company, location, url)")
      .eq("user_id", p.id)
      .eq("status", "new")
      .eq("scored_by", "claude")
      .is("notified_at", null)
      .gte("score", p.min_match_score)
      .order("score", { ascending: false })
      .limit(10);
    if (error) {
      result[p.id] = { error: error.message };
      continue;
    }
    if (!rows?.length) continue;

    type Row = { job_id: string; score: number; reasons: string[]; jobs: { title: string; company: string; location: string | null; url: string } };
    const matches = (rows as unknown as Row[]).map((r) => ({
      title: r.jobs.title,
      company: r.jobs.company,
      location: r.jobs.location,
      score: r.score,
      reason: r.reasons[0] ?? null,
      url: r.jobs.url,
    }));
    const he = p.language === "he";
    // Telegram reads the text as HTML, so escape what could break it (e.g. "Mead & Hunt").
    const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const text = [
      he ? `🎯 ${matches.length} משרות חדשות שמתאימות לך` : `🎯 ${matches.length} new job${matches.length === 1 ? "" : "s"} that match you`,
      ...matches.map((m) => `\n<b>${m.score} · ${esc(m.title)}</b>\n${esc(m.company)}${m.location ? ` · ${esc(m.location)}` : ""}${m.reason ? `\n${esc(m.reason)}` : ""}\n${esc(m.url)}`),
      appUrl ? `\n${he ? "כל ההתאמות" : "All matches"}: ${appUrl}/jobs` : "",
    ].join("\n");

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-alert-secret": process.env.ALERT_WEBHOOK_SECRET ?? "" },
      body: JSON.stringify({ user_id: p.id, name: p.full_name, language: p.language, text, matches }),
      signal: AbortSignal.timeout(20_000),
    }).catch((e) => ({ ok: false, status: String(e) }) as const);
    if (!res.ok) {
      result[p.id] = { error: `webhook ${res.status}` };
      continue;
    }
    await db
      .from("job_matches")
      .update({ notified_at: new Date().toISOString() })
      .eq("user_id", p.id)
      .in("job_id", (rows as unknown as Row[]).map((r) => r.job_id));
    result[p.id] = { sent: matches.length };
  }
  return result;
}
