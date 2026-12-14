import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { APPLICANT_COLUMNS, prepareApplication, type ApplicantProfile } from "./prepare";
import { relevantResumeChunks } from "./rag";

/** Per run, so one run never spends too long writing letters. The daily cap still applies. */
const PER_RUN = 5;

/**
 * For users who chose "prepare applications for me": writes a cover letter and pitch for their
 * best new matches, up to their daily cap. The user then submits each one themselves.
 */
export async function autoPrepare(db: SupabaseClient, now = new Date()) {
  const { data: users } = await db
    .from("profiles")
    .select(`id, apply_mode, auto_apply_daily_cap, min_match_score, ${APPLICANT_COLUMNS}`)
    .in("apply_mode", ["review", "auto"])
    .not("onboarded_at", "is", null);

  const since = new Date(now.getTime() - 86_400_000).toISOString();
  const result: Record<string, unknown> = {};

  for (const u of users ?? []) {
    try {
      const { count } = await db
        .from("job_matches")
        .select("job_id", { count: "exact", head: true })
        .eq("user_id", u.id)
        .gte("prepared_at", since);
      const room = Math.min(PER_RUN, (u.auto_apply_daily_cap ?? 10) - (count ?? 0));
      if (room <= 0) continue;

      const { data: matches } = await db
        .from("job_matches")
        .select("job_id, jobs(company, title, location, description)")
        .eq("user_id", u.id)
        .eq("status", "new")
        .eq("scored_by", "claude")
        .is("prepared_at", null)
        .gte("score", u.min_match_score)
        .order("score", { ascending: false })
        .limit(room);

      let prepared = 0;
      for (const m of (matches ?? []) as unknown as { job_id: string; jobs: Parameters<typeof prepareApplication>[1] }[]) {
        const relevant = await relevantResumeChunks(db, u.id, m.job_id);
        const p = await prepareApplication(u as unknown as ApplicantProfile, m.jobs, relevant);
        await db
          .from("job_matches")
          .update({ cover_letter: p.cover_letter, pitch: p.pitch, prepared_at: new Date().toISOString() })
          .eq("user_id", u.id)
          .eq("job_id", m.job_id);
        prepared++;
      }
      result[u.id] = { prepared };
    } catch (e) {
      result[u.id] = { error: e instanceof Error ? e.message : String(e) };
    }
  }
  return result;
}
