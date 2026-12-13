import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

export const ParsedResume = z.object({
  full_name: z.string().nullable(),
  headline: z.string().describe("One-line professional summary"),
  seniority: z.enum(["intern", "junior", "mid", "senior", "lead", "manager", "director", "executive"]),
  years_experience: z.number(),
  skills: z.array(z.string()).describe("Hard skills, tools and technologies"),
  languages: z.array(z.string()).describe("Spoken languages"),
  locations: z.array(z.string()).describe("Cities or countries the person lives or worked in"),
  suggested_titles: z.array(z.string()).describe("5-8 job titles this person is a strong fit for"),
  experience: z.array(
    z.object({
      company: z.string(),
      title: z.string(),
      start: z.string().nullable(),
      end: z.string().nullable(),
      highlights: z.array(z.string()),
    }),
  ),
  education: z.array(
    z.object({
      institution: z.string(),
      degree: z
        .string()
        .nullable()
        .describe('The degree exactly as written, with its field, e.g. "B.Sc. in Computer Science"'),
      level: z
        .enum(["high_school", "certificate", "associate", "bachelor", "master", "doctorate", "other"])
        .nullable()
        .describe("B.Sc., B.A., BSc, B.Eng and similar are bachelor; M.Sc., MBA, M.A. are master"),
      field: z.string().nullable().describe('Field of study, e.g. "Computer Science"'),
      year: z.string().nullable().describe('Years as written, e.g. "2021 – 2024"'),
    }),
  ),
  certifications: z.array(z.string()).describe("Certifications, courses and bootcamps, with issuer when stated"),
  projects: z.array(
    z.object({
      name: z.string(),
      technologies: z.array(z.string()),
      highlights: z.array(z.string()),
    }),
  ).describe("Personal, academic or side projects listed separately from jobs"),
  linkedin_url: z.string().nullable(),
  github_url: z.string().nullable(),
  portfolio_url: z.string().nullable(),
});
export type ParsedResume = z.infer<typeof ParsedResume>;

const client = new Anthropic();

/** Reads a resume (PDF bytes) with Claude and returns structured profile data. */
export async function parseResume(pdf: Buffer): Promise<ParsedResume> {
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    output_config: { effort: "low", format: betaZodOutputFormat(ParsedResume) },
    // If the main model declines, the API retries on a fallback model in the same call.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    messages: [
      {
        role: "user",
        content: [
          {
            type: "document",
            source: { type: "base64", media_type: "application/pdf", data: pdf.toString("base64") },
          },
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

  if (response.stop_reason === "refusal") throw new Error("The resume could not be read.");
  if (!response.parsed_output) throw new Error("The resume could not be parsed.");
  return response.parsed_output;
}
