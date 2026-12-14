/**
 * Embeds jobs from the last two weeks and every user's resume, without matching or sending anything.
 * The normal 15-minute run does this too; use this to back-fill or test the RAG setup.
 * GitHub Actions: run the "Job search" workflow with task = embed.
 */
import { createAdminClient } from "../src/lib/supabase/admin";
import { embedNewJobs, syncResumeChunks, type ResumeProfile } from "../src/lib/rag";

async function main() {
  const db = createAdminClient();
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const started = Date.now();
  const jobs = await embedNewJobs(db, since);
  const { data: users } = await db
    .from("profiles")
    .select("id, target_titles, skills, seniority, years_experience, updated_at, resume_parsed")
    .not("onboarded_at", "is", null);
  const resumes: Record<string, unknown> = {};
  for (const u of (users ?? []) as ResumeProfile[]) resumes[u.id] = await syncResumeChunks(db, u);
  console.log(JSON.stringify({ jobs, resumes, seconds: Math.round((Date.now() - started) / 1000) }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
