import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { HUMAN_STYLE_RULES, findAiTells, scrubAiTells } from "./human-text";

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

const SYSTEM =
  "You write job application materials for the applicant described below. Use only facts from their resume; never invent experience, numbers or employers. " +
  "Connect their most relevant experience to the specific requirements in the posting. Sign the cover letter with their name. " +
  "Write in the same language as the job posting (an English posting gets an English letter, a Hebrew posting a Hebrew one).\n\n" +
  HUMAN_STYLE_RULES;

async function generate(messages: Anthropic.Beta.Messages.BetaMessageParam[]): Promise<Prepared> {
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    system: SYSTEM,
    output_config: { effort: "medium", format: betaZodOutputFormat(Prepared) },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    messages,
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error("Could not prepare the application");
  return response.parsed_output;
}

const clean = (p: Prepared): Prepared => ({ cover_letter: scrubAiTells(p.cover_letter), pitch: scrubAiTells(p.pitch) });

/**
 * Writes a cover letter and short pitch for one job, using only facts from the applicant's resume.
 * The text is written to avoid the signs of AI writing, scrubbed of typographic tells (dashes, curly
 * quotes, invisible characters), and revised once if stock AI phrases are still present.
 */
export async function prepareApplication(profile: ApplicantProfile, job: JobToApply, relevant: string[] = []): Promise<Prepared> {
  // RAG: the resume sections closest in meaning to this posting, found by vector search (see rag.ts).
  const focus = relevant.length
    ? `<most_relevant_experience>\nThese parts of the resume are the closest match to this posting, best first. ` +
      `Build the letter and pitch around them, citing their concrete details; use the rest of the resume only for support.\n\n` +
      `${relevant.map((c, i) => `[${i + 1}]\n${c}`).join("\n\n")}\n</most_relevant_experience>\n\n`
    : "";
  const request: Anthropic.Beta.Messages.BetaMessageParam = {
    role: "user",
    content:
      `<applicant>\n${JSON.stringify(profile, null, 1)}\n</applicant>\n\n` +
      focus +
      `<job>\nTitle: ${job.title}\nCompany: ${job.company}\nLocation: ${job.location ?? "not stated"}\n\n${(job.description ?? "").slice(0, 6000)}\n</job>`,
  };
  const first = clean(await generate([request]));
  const tells = findAiTells(`${first.cover_letter}\n${first.pitch}`);
  if (tells.length === 0) return first;

  try {
    const revised = clean(
      await generate([
        request,
        { role: "assistant", content: JSON.stringify(first) },
        {
          role: "user",
          content:
            `This still reads as AI-written. Rewrite both texts without these: ${tells.join(", ")}. ` +
            "Keep the same facts and length, follow every style rule, and say it the way the applicant would.",
        },
      ]),
    );
    return findAiTells(`${revised.cover_letter}\n${revised.pitch}`).length <= tells.length ? revised : first;
  } catch {
    return first;
  }
}

export const APPLICANT_COLUMNS = "full_name, resume_parsed, skills, years_experience, target_titles, linkedin_url, github_url, portfolio_url";
