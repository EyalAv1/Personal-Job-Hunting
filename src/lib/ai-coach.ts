import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Insight, Stats } from "./insights";

const client = new Anthropic();

const Suggestions = z.object({
  suggestions: z
    .array(
      z.object({
        kind: z.enum(["pace", "targeting", "source", "follow_up", "interviews", "positive"]),
        title: z.string().describe("Under 10 words"),
        detail: z.string().describe("1-2 sentences, concrete and specific to their numbers"),
      }),
    )
    .describe("2-4 suggestions, most impactful first"),
});

/** Asks Claude for a short, personal plan based on the user's stats and the rule findings. */
export async function coachSuggestions(input: {
  profile: { target_titles: string[]; seniority: string | null; years_experience: number | null; daily_goal: number };
  /** Language to write in: "en" or "he". */
  language?: string | null;
  counts: { today: number; week: number; month: number };
  stats: Stats;
  rules: Insight[];
}): Promise<Insight[]> {
  const { stale, ...stats } = input.stats;
  const { language, ...data } = input;
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    system:
      "You are a supportive, practical job-search coach. Based only on the numbers given, suggest what this person should change or keep doing. " +
      "Be specific (cite their numbers), don't invent data, and prefer actions they can take this week. If there is too little data, say what to track." +
      (language === "he" ? " Write every title and detail in Hebrew, addressing the person in a gender-neutral way." : ""),
    output_config: { effort: "low", format: betaZodOutputFormat(Suggestions) },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    messages: [
      {
        role: "user",
        content: JSON.stringify(
          { ...data, stats: { ...stats, stale_applications: stale.length } },
          null,
          1,
        ),
      },
    ],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error("No suggestions returned");
  return response.parsed_output.suggestions;
}
