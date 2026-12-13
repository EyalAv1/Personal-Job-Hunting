// Keeps generated application text (cover letter, pitch) free of the common signs of AI writing,
// as catalogued on Wikipedia's "Signs of AI writing" page:
// https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing
// Pure functions, no server imports, so they can run anywhere.

/** Writing rules added to the generation prompt. */
export const HUMAN_STYLE_RULES = `Write the way a real person writes a short letter to a hiring manager: plain, specific and a little informal. The text must not read as AI-written. Follow these rules strictly:
- Be concrete. Name the actual project, tool, team size or result from the resume. No generic praise, no claims about "significance", "impact", "legacy" or "the broader landscape".
- Do not open with "I hope this finds you well", "I am writing to express my interest", "I am excited to apply" or similar stock openers. Start with something specific about you or the role.
- Do not close with "I look forward to the opportunity to discuss", "Thank you for considering my application" or "Let me know if you have any questions". End with one short, plain line.
- Avoid these words and phrases entirely: delve, tapestry, testament, pivotal, crucial, vibrant, intricate, meticulous(ly), landscape, realm, showcase, showcasing, underscore, highlighting, emphasizing, fostering, foster, leverage, enhance, bolster(ed), garner, boasts, align with, resonate with, valuable insights, multifaceted, seamless(ly), robust, dynamic, passionate, synergy, cutting-edge, game-changer, spearheaded, navigate, journey, thrive, elevate, empower, unwavering, commitment to excellence, proven track record, quietly, steady, dependable, matters, additionally, furthermore, moreover, notably.
- Use simple verbs: "is", "has", "used", "built", "wrote", "led", "moved". Not "serves as", "stands as", "represents", "utilized", "authored".
- No "not just X, but Y", "not only ... but also", "it's not X, it's Y" or "Y rather than X" constructions.
- Do not group things in threes out of habit ("fast, reliable, and scalable"). Use one or two items, or four, when that is what's true.
- No sentence-final "-ing" add-ons that comment on meaning ("..., ensuring quality", "..., contributing to growth", "..., reflecting my dedication").
- Vary sentence length. Some short sentences, some longer ones. A sentence can start with "I" or "And" or "But".
- Punctuation: never use em dashes (—) or en dashes (–). Use commas, periods, parentheses or a plain hyphen. Use straight quotes (" ') only. No emoji, no bold, no markdown, no bullet lists, no headings.
- No placeholders in brackets, no notes to the applicant, no "Here is your cover letter". Output only the text that will be sent.`;

// Invisible characters sometimes left in model output (zero-width spaces/joiners, word joiner,
// BOM, soft hyphen, bidi controls, narrow/odd spaces). Any of these looks like a watermark.
const INVISIBLE = /[­᠎​-‏‪-‮⁠-⁤⁦-⁩﻿]/g;
const ODD_SPACES = /[  -   　]/g;

/** Mechanically removes typographic and invisible-character tells. Safe for English and Hebrew. */
export function scrubAiTells(text: string): string {
  let t = text.normalize("NFC").replace(INVISIBLE, "").replace(ODD_SPACES, " ");
  // Curly quotes and apostrophes to straight ones.
  t = t.replace(/[‘’‚‛′]/g, "'").replace(/[“”„‟″]/g, '"');
  // Ellipsis character to three dots.
  t = t.replace(/…/g, "...");
  // Number ranges with en/em dashes become hyphens (2019–2022 -> 2019-2022).
  t = t.replace(/(\d)\s*[–—]\s*(\d)/g, "$1-$2");
  // Remaining em/en dashes (and the horizontal bar) become commas.
  t = t.replace(/\s*[—―–]\s*/g, ", ");
  t = t.replace(/,\s*([,.;:!?])/g, "$1").replace(/([.;:!?])\s*,\s*/g, "$1 ");
  // Markdown emphasis and headings.
  t = t.replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1").replace(/^#{1,6}\s+/gm, "");
  // Emoji.
  t = t.replace(/[\p{Extended_Pictographic}️]/gu, "");
  // Tidy whitespace.
  t = t.replace(/[ \t]+/g, " ").replace(/ +([.,;:!?])/g, "$1").replace(/ +\n/g, "\n").replace(/\n{3,}/g, "\n\n");
  return t.trim();
}

// Phrases that are strong tells in English application text. Matched case-insensitively on word boundaries.
const AI_PHRASES = [
  "delve", "tapestry", "testament", "pivotal", "crucial", "vibrant", "intricate", "meticulous", "meticulously",
  "landscape", "realm", "showcase", "showcasing", "showcased", "underscore", "underscores", "underscoring",
  "fostering", "foster", "fostered", "leverage", "leveraged", "leveraging", "enhance", "enhancing", "bolster", "bolstered", "garner",
  "boasts", "align with", "aligns with", "aligns perfectly", "resonate", "resonates", "valuable insights",
  "multifaceted", "seamless", "seamlessly", "robust", "synergy", "cutting-edge", "game-changer", "spearheaded",
  "unwavering", "proven track record", "commitment to excellence", "additionally", "furthermore", "moreover",
  "i hope this", "i am writing to express", "i am excited to apply", "i look forward to the opportunity",
  "thank you for considering", "let me know if", "not only", "not just", "serves as", "stands as",
];

/** Lists the tell-tale phrases and patterns still present, so the text can be revised once. */
export function findAiTells(text: string): string[] {
  const lower = text.toLowerCase();
  const found = AI_PHRASES.filter((p) => new RegExp(`(^|[^\\p{L}])${p}([^\\p{L}]|$)`, "u").test(lower));
  if (/\[[^\]]{2,}\]/.test(text)) found.push("bracketed placeholder");
  if (/\b(it'?s|it is|this is|that'?s)\s+not\s+[^.,;]{1,40},\s*(it'?s|but)\b/i.test(text)) found.push("'not X, but Y' construction");
  return found;
}
