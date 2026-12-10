import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

/**
 * "What to learn": looks at the jobs that scored just below the user's minimum, finds the gaps
 * that keep coming up in Claude's concerns and the job requirements, and writes a short learning plan.
 */

/** Jobs scored within this many points below the minimum count as "almost a match". */
export const NEAR_MISS_RANGE = 15;
const MAX_JOBS = 30;
const MIN_JOBS = 3;

const client = new Anthropic();

const Plan = z.object({
  summary: z.string().describe("1-2 sentences: the main thing holding their score back"),
  skills: z
    .array(
      z.object({
        skill: z.string().describe("The skill, tool or credential to learn, under 6 words"),
        why: z.string().describe("One sentence: which jobs ask for it and how it would raise their score"),
        jobs: z.number().describe("How many of the given jobs ask for it"),
        titles: z.array(z.string()).describe("Which of the person's target job titles it helps"),
        how: z.string().describe("One or two concrete ways to learn or prove it: a course type, a project to build, a certificate"),
        time: z.string().describe("Rough time to get job-ready, e.g. '2-3 weeks of evenings'"),
      }),
    )
    .describe("3-5 skills, the one that unlocks the most jobs first"),
  by_title: z
    .array(z.object({ title: z.string(), advice: z.string().describe("One sentence for this job title") }))
    .describe("One entry per target job title that has near-miss jobs"),
});
export type SkillPlan = z.infer<typeof Plan>;
export type StoredSkillPlan = SkillPlan & { job_count: number };

type Profile = {
  id: string;
  target_titles: string[];
  skills: string[];
  seniority: string | null;
  years_experience: number | null;
  min_match_score: number;
  language: string | null;
};

type NearMiss = { score: number; concerns: string[]; jobs: { title: string; company: string; description: string | null } };

/** The user's "almost a match" jobs: new, scored by Claude, a little below their minimum. */
export async function nearMisses(db: SupabaseClient, userId: string, min: number) {
  const { data } = await db
    .from("job_matches")
    .select("score, concerns, jobs(title, company, description)")
    .eq("user_id", userId)
    .eq("status", "new")
    .eq("scored_by", "claude")
    .gte("score", min - NEAR_MISS_RANGE)
    .lt("score", min)
    .order("score", { ascending: false })
    .limit(MAX_JOBS);
  return (data ?? []) as unknown as NearMiss[];
}

function plainText(html: string | null, max: number) {
  if (!html) return "";
  return html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

async function writePlan(profile: Profile, jobs: NearMiss[]): Promise<SkillPlan> {
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    system:
      "You are a career coach. The person's jobs below scored a little under what they need to be a strong candidate. " +
      "Find the skills, tools or credentials that keep coming up as gaps (in the concerns and the requirements), and say what to learn first to raise their match score. " +
      "Prefer gaps that appear in several jobs and can realistically be closed in weeks, not years. Don't suggest more years of experience; suggest how to show equivalent work instead. " +
      "Only use what the data shows." +
      (profile.language === "he" ? " Write everything in Hebrew, addressing the person in a gender-neutral way. Keep names of technologies in English." : ""),
    output_config: { effort: "low", format: betaZodOutputFormat(Plan) },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    messages: [
      {
        role: "user",
        content: JSON.stringify({
          person: {
            target_titles: profile.target_titles,
            seniority: profile.seniority,
            years_experience: profile.years_experience,
            skills: profile.skills,
            minimum_score: profile.min_match_score,
          },
          near_miss_jobs: jobs.map((j) => ({
            title: j.jobs.title,
            company: j.jobs.company,
            score: j.score,
            concerns: j.concerns,
            posting: plainText(j.jobs.description, 1200),
          })),
        }),
      },
    ],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error("No learning plan returned");
  return response.parsed_output;
}

/** Writes a fresh plan for one user and stores it on their profile. Returns null when there are too few near misses. */
export async function refreshSkillGaps(db: SupabaseClient, profile: Profile): Promise<StoredSkillPlan | null> {
  const jobs = await nearMisses(db, profile.id, profile.min_match_score);
  if (jobs.length < MIN_JOBS) return null;
  const plan: StoredSkillPlan = { ...(await writePlan(profile, jobs)), job_count: jobs.length };
  await db.from("profiles").update({ skill_gaps: plan, skill_gaps_at: new Date().toISOString() }).eq("id", profile.id);
  return plan;
}

export const PROFILE_COLUMNS = "id, target_titles, skills, seniority, years_experience, min_match_score, language, skill_gaps_at";

/** Scheduled run: refresh each user's plan at most once a day. */
export async function runSkillGaps(db: SupabaseClient) {
  const dayAgo = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { data: profiles } = await db
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .not("onboarded_at", "is", null)
    .or(`skill_gaps_at.is.null,skill_gaps_at.lt.${dayAgo}`);
  const result: Record<string, unknown> = {};
  for (const p of (profiles ?? []) as Profile[]) {
    try {
      const plan = await refreshSkillGaps(db, p);
      result[p.id] = plan ? { skills: plan.skills.length, jobs: plan.job_count } : "too few near misses";
    } catch (e) {
      result[p.id] = { error: String(e) };
    }
  }
  return result;
}
