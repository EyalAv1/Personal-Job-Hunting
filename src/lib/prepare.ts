import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

const client = new Anthropic();

const Prepared = z.object({
  cover_letter: z.string().describe("Under 250 words, plain text, no placeholders like [Company]"),
  pitch: z.string().describe("2-3 sentences for 'Why are you a good fit?' style questions"),
});
export type Prepared = z.infer<typeof Prepared>;

export type ApplicantProfile = {
  full_name: string | null;
  resume_parsed: unknown;
  skills: string[];
  years_experience: number | null;
  target_titles: string[];
  linkedin_url: string | null;
  github_url: string | null;
  portfolio_url: string | null;
};

export type JobToApply = { company: string; title: string; location: string | null; description: string | null };

/** Writes a cover letter and short pitch for one job, using only facts from the applicant's resume. */
export async function prepareApplication(profile: ApplicantProfile, job: JobToApply): Promise<Prepared> {
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    system:
      "You write job application materials for the applicant described below. Use only facts from their resume; never invent experience, numbers or employers. " +
      "Connect their most relevant experience to the specific requirements in the posting. Warm, direct, confident; no clichés. Sign with their name. " +
      "Write in the same language as the job posting (an English posting gets an English letter, a Hebrew posting a Hebrew one).",
    output_config: { effort: "medium", format: betaZodOutputFormat(Prepared) },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    messages: [
      {
        role: "user",
        content:
          `<applicant>\n${JSON.stringify(profile, null, 1)}\n</applicant>\n\n` +
          `<job>\nTitle: ${job.title}\nCompany: ${job.company}\nLocation: ${job.location ?? "not stated"}\n\n${(job.description ?? "").slice(0, 6000)}\n</job>`,
      },
    ],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error("Could not prepare the application");
  return response.parsed_output;
}

export const APPLICANT_COLUMNS = "full_name, resume_parsed, skills, years_experience, target_titles, linkedin_url, github_url, portfolio_url";
