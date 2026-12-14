/**
 * Compares two resumes on the same recent jobs, without changing anyone's profile.
 * The new resume's text is read from fetch_runs (source "resume-test:<user id>", last_result.text), a
 * service-only table, so it never appears in the public workflow logs. Scores are written back to that row.
 * Run by the "Job search" workflow with task=resume-test.
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { createAdminClient } from "../src/lib/supabase/admin";
import { ParsedResume } from "../src/lib/resume";
import { assessJobs, type CandidateProfile } from "../src/lib/match-ai";
import { PREFILTER_THRESHOLD, ruleScore, type MatchProfile } from "../src/lib/matching";

const COLUMNS =
  "id, target_titles, skills, seniority, years_experience, locations, work_modes, employment_types, willing_to_relocate, salary_min, salary_currency, languages, work_authorization, industries, excluded_companies, preferred_companies, min_match_score, resume_parsed, language";
const MAX_JOBS = Number(process.env.RESUME_TEST_JOBS ?? 160);
const DAYS = 14;

type Profile = MatchProfile & CandidateProfile;

async function parseText(text: string): Promise<ParsedResume> {
  // Same model and instructions as the upload flow (src/lib/resume.ts), with the resume as text.
  const res = await new Anthropic().beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    output_config: { effort: "low", format: betaZodOutputFormat(ParsedResume) },
    messages: [
      {
        role: "user",
        content: [
          { type: "document", source: { type: "text", media_type: "text/plain", data: text } },
          {
            type: "text",
            text:
              "Extract this resume into the requested structure. Read every section, including Education, " +
              "Projects and Certifications, which are often at the end of the document. Use only facts stated " +
              "in the resume; use null or an empty list when something is missing. Copy degrees, institutions, " +
              "titles and dates exactly as written (keep abbreviations such as B.Sc., M.Sc., HIT) and also fill " +
              "the normalized level and field. Estimate seniority and total years of professional experience " +
              "from the work history (not from studies or projects). For suggested_titles, list the job " +
              "titles this person would realistically be shortlisted for today.",
          },
        ],
      },
    ],
  });
  if (!res.parsed_output) throw new Error(`resume parse failed (${res.stop_reason})`);
  return res.parsed_output;
}

async function main() {
  const db = createAdminClient();
  const { data: row } = await db.from("fetch_runs").select("source, last_result").like("source", "resume-test:%").limit(1).maybeSingle();
  const text = (row?.last_result as { text?: string } | null)?.text;
  if (!row || !text) throw new Error("no resume-test row with text");
  const userId = row.source.split(":")[1];

  const { data: current } = await db.from("profiles").select(COLUMNS).eq("id", userId).single();
  if (!current) throw new Error("profile not found");
  const parsed = await parseText(text);
  // What uploading the resume would change (same fields as src/app/onboarding/actions.ts).
  const next: Profile = {
    ...(current as Profile),
    resume_parsed: parsed,
    seniority: parsed.seniority,
    years_experience: parsed.years_experience,
    skills: parsed.skills,
    languages: parsed.languages,
    locations: parsed.locations,
  };
  const profiles = { current: current as Profile, next };

  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString();
  const jobs: { id: string; company: string; title: string; location: string | null; remote: boolean | null; employment_type: string | null; description: string | null }[] = [];
  for (let from = 0; from < 20_000; from += 1000) {
    const { data } = await db
      .from("jobs")
      .select("id, company, title, location, remote, employment_type, description")
      .gte("first_seen_at", since)
      .order("id")
      .range(from, from + 999);
    jobs.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }

  const rules = jobs.map((j) => ({ job: j, cur: ruleScore(profiles.current, j), nxt: ruleScore(profiles.next, j) }));
  const pass = (r: ReturnType<typeof ruleScore>) => !r.excluded && r.score >= PREFILTER_THRESHOLD;
  const picked = rules
    .filter((r) => pass(r.cur) || pass(r.nxt))
    .sort((a, b) => Math.max(b.cur.score, b.nxt.score) - Math.max(a.cur.score, a.nxt.score))
    .slice(0, MAX_JOBS);

  const scores: Record<"current" | "next", Map<string, number>> = { current: new Map(), next: new Map() };
  const batches: (typeof picked)[] = [];
  for (let i = 0; i < picked.length; i += 20) batches.push(picked.slice(i, i + 20));
  for (const key of ["current", "next"] as const) {
    for (let i = 0; i < batches.length; i += 4) {
      await Promise.all(
        batches.slice(i, i + 4).map(async (b) => {
          const out = await assessJobs({ ...profiles[key], language: "en" }, b.map((r) => ({ ...r.job, salary: null })));
          for (const a of out) scores[key].set(a.job_id, a.score);
        }),
      );
    }
  }

  const count = (m: Map<string, number>, min: number) => [...m.values()].filter((s) => s >= min).length;
  const summary = {
    jobsInWindow: jobs.length,
    passRules: { current: rules.filter((r) => pass(r.cur)).length, next: rules.filter((r) => pass(r.nxt)).length },
    scored: picked.length,
    current: { ge70: count(scores.current, 70), ge60: count(scores.current, 60), ge50: count(scores.current, 50) },
    next: { ge70: count(scores.next, 70), ge60: count(scores.next, 60), ge50: count(scores.next, 50) },
  };
  const detail = picked
    .map((r) => ({ title: r.job.title, company: r.job.company, location: r.job.location, current: scores.current.get(r.job.id) ?? null, next: scores.next.get(r.job.id) ?? null }))
    .sort((a, b) => (b.next ?? 0) - (a.next ?? 0));
  const parsedSummary = { seniority: parsed.seniority, years: parsed.years_experience, skills: parsed.skills.length, titles: parsed.suggested_titles };
  await db.from("fetch_runs").update({ last_result: { text, summary, parsed: parsedSummary, detail } }).eq("source", row.source);
  // Logs are public: counts only.
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
