import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

const client = new Anthropic();

const Assessment = z.object({
  matches: z.array(
    z.object({
      job_id: z.string(),
      score: z.number().describe("0-100: how likely this person is to be a strong candidate and want the job"),
      reasons: z.array(z.string()).describe("1-3 short reasons it fits, written to the candidate"),
      concerns: z.array(z.string()).describe("0-2 short gaps or mismatches"),
    }),
  ),
});
export type Assessment = z.infer<typeof Assessment>["matches"][number];

export type CandidateProfile = {
  target_titles: string[];
  seniority: string | null;
  years_experience: number | null;
  skills: string[];
  locations: string[];
  work_modes: string[];
  employment_types: string[];
  willing_to_relocate: boolean;
  salary_min: number | null;
  salary_currency: string | null;
  languages: string[];
  work_authorization: string | null;
  industries: string[];
  resume_parsed: {
    headline?: string;
    experience?: unknown[];
    education?: unknown[];
    certifications?: unknown[];
    projects?: unknown[];
  } | null;
  language?: string | null;
};

export type JobForAssessment = {
  id: string;
  company: string;
  title: string;
  location: string | null;
  remote: boolean | null;
  employment_type: string | null;
  salary: string | null;
  description: string | null;
};

const SYSTEM = `You are a recruiter screening job postings for one candidate.
For each job, score 0-100 how good a match it is: would this candidate likely pass the resume screen, and does the job fit what they said they want?
90+ excellent fit, 70-89 good fit worth applying, 50-69 a stretch, below 50 poor fit.
Be strict about hard requirements (years of experience, must-have skills, degree, location, work authorization, language).
Judge requirements only against what the candidate data actually says. Before writing any concern, check every field: education, certifications, projects, experience, skills and languages.
- Education: a degree in the candidate's education list counts in full. "B.Sc. in Computer Science" (or BSc, B.A., B.Eng, a bachelor level) satisfies "B.Sc. in Computer Science or Engineering", "bachelor's degree in a relevant field" and similar. A master's degree also satisfies a bachelor's requirement. Never say a degree is missing or unclear when one that meets the requirement is listed.
- If the education list is empty, say the resume doesn't list the required degree; don't guess.
- Never raise a concern that contradicts the candidate data.
Write reasons and concerns as short phrases addressed to the candidate (e.g. "Your 5 years of Python match their requirement"). Return one entry for every job id you were given.`;

const MATCH_MODEL = "claude-haiku-5-5";

/** Scores a batch of jobs for one candidate with Claude. */
export async function assessJobs(profile: CandidateProfile, jobs: JobForAssessment[]): Promise<Assessment[]> {
  if (jobs.length === 0) return [];
  const { language, ...rest } = profile;
  const candidate = {
    ...rest,
    resume_parsed: profile.resume_parsed
      ? {
          headline: profile.resume_parsed.headline,
          experience: profile.resume_parsed.experience,
          education: profile.resume_parsed.education ?? [],
          certifications: profile.resume_parsed.certifications ?? [],
          projects: profile.resume_parsed.projects ?? [],
        }
      : null,
  };
  const jobText = jobs
    .map((j) =>
      [
        `<job id="${j.id}">`,
        `Title: ${j.title}`,
        `Company: ${j.company}`,
        `Location: ${j.location ?? "not stated"}${j.remote ? " (remote possible)" : ""}`,
        j.employment_type ? `Type: ${j.employment_type}` : null,
        j.salary ? `Salary: ${j.salary}` : null,
        `Description:\n${(j.description ?? "not available").slice(0, 2500)}`,
        `</job>`,
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");

  // Scoring runs on every new job for every user, so it uses the fast, low-cost model by default.
  // Haiku has no server-side fallback, so only send the fallback options to other models.
  const model = process.env.MATCH_MODEL?.trim() || MATCH_MODEL;
  const fallback = model.includes("haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
  const response = await client.beta.messages.parse({
    model,
    max_tokens: 16000,
    system: language === "he" ? `${SYSTEM}\nWrite every reason and concern in Hebrew.` : SYSTEM,
    output_config: { effort: "low", format: betaZodOutputFormat(Assessment) },
    ...fallback,
    messages: [
      {
        role: "user",
        content: `<candidate>\n${JSON.stringify(candidate, null, 1)}\n</candidate>\n\n${jobText}`,
      },
    ],
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) {
    throw new Error(`Job assessment failed (${response.stop_reason})`);
  }
  const ids = new Set(jobs.map((j) => j.id));
  return response.parsed_output.matches
    .filter((m) => ids.has(m.job_id))
    .map((m) => ({ ...m, score: Math.max(0, Math.min(100, Math.round(m.score))) }));
}
