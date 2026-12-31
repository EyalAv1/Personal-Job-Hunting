import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Retrieval-augmented generation (RAG) helpers.
 *
 * Jobs and each user's resume sections are turned into embeddings (lists of 384 numbers that place texts
 * with similar meaning close together) and stored in Postgres with pgvector. The job search uses them to
 * rank and pre-filter jobs by meaning before Claude scores them, and cover letters are written from the
 * resume sections closest to each posting.
 *
 * Embeddings are made by multilingual-e5-small (English and Hebrew), run locally with Transformers.js in
 * the GitHub Actions job: no API key and no cost. The web app never makes embeddings; it only reads them.
 */

const EMBED_MODEL = process.env.EMBED_MODEL ?? "Xenova/multilingual-e5-small";
const EMBED_BATCH = 16;
/** Jobs embedded per run; the rest wait for the next run (the first run back-fills the last two weeks). */
const JOBS_PER_RUN = Number(process.env.EMBED_JOBS_PER_RUN ?? 1500);

type Extractor = (texts: string[], options: { pooling: "mean"; normalize: boolean }) => Promise<{ tolist(): number[][] }>;
let extractor: Promise<Extractor> | null = null;

function loadExtractor(): Promise<Extractor> {
  extractor ??= (async () => {
    // Installed only in the GitHub Actions job (see .github/workflows/job-search.yml), so the web app's
    // build stays small. A variable module name keeps bundlers from trying to include it.
    const name = "@huggingface/transformers";
    const t = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ name);
    if (process.env.HF_CACHE_DIR) t.env.cacheDir = process.env.HF_CACHE_DIR;
    return (await t.pipeline("feature-extraction", EMBED_MODEL, { dtype: "q8" })) as Extractor;
  })();
  extractor.catch(() => (extractor = null));
  return extractor;
}

/** Embeds texts (server jobs only). Long texts are cut at the model's 512-token limit. */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  const extract = await loadExtractor();
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += EMBED_BATCH) {
    // e5 models expect a "query: " prefix; using it on both sides suits job-to-resume comparison.
    const batch = texts.slice(i, i + EMBED_BATCH).map((t) => `query: ${t}`);
    out.push(...(await extract(batch, { pooling: "mean", normalize: true })).tolist());
  }
  return out;
}

/** pgvector accepts a vector as its text form, "[0.1,0.2,...]". */
const toVector = (e: number[]) => `[${e.join(",")}]`;

const clean = (s: string | null | undefined) =>
  (s ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&amp;|&lt;|&gt;|&quot;|&#39;/g, " ").replace(/\s+/g, " ").trim();

export function jobText(j: { title: string; company: string; location: string | null; description: string | null }) {
  return `${j.title} at ${j.company}. ${j.location ?? ""}\n${clean(j.description).slice(0, 1800)}`;
}

/** Embeds recently found jobs that don't have an embedding yet. */
export async function embedNewJobs(db: SupabaseClient, since: string) {
  // Load the model before downloading job texts, so a run where it can't load transfers nothing.
  await loadExtractor();
  const { data, error } = await db
    .from("jobs")
    .select("id, title, company, location, description")
    .is("embedding", null)
    .gte("first_seen_at", since)
    .order("first_seen_at", { ascending: false })
    .limit(JOBS_PER_RUN);
  if (error) throw new Error(`reading jobs to embed: ${error.message}`);
  const jobs = data ?? [];
  if (!jobs.length) return { embedded: 0 };
  const vectors = await embedTexts(jobs.map(jobText));
  for (let i = 0; i < jobs.length; i += 10) {
    await Promise.all(
      jobs.slice(i, i + 10).map(async (j, k) => {
        const { error: e } = await db.from("jobs").update({ embedding: toVector(vectors[i + k]) }).eq("id", j.id);
        if (e) throw new Error(`saving job embedding: ${e.message}`);
      }),
    );
  }
  return { embedded: jobs.length };
}

type Experience = { company?: string; title?: string; start?: string | null; end?: string | null; highlights?: string[] };
type Project = { name?: string; technologies?: string[]; highlights?: string[] };
type Education = { institution?: string; degree?: string | null; field?: string | null; year?: string | null };

export type ResumeProfile = {
  id: string;
  target_titles: string[];
  skills: string[];
  seniority: string | null;
  years_experience: number | null;
  updated_at: string;
  resume_parsed: {
    headline?: string;
    experience?: unknown[];
    projects?: unknown[];
    education?: unknown[];
    certifications?: unknown[];
  } | null;
};

/** Splits a resume into sections worth retrieving on their own. */
export function resumeChunks(p: ResumeProfile): { kind: string; content: string }[] {
  const r = p.resume_parsed ?? {};
  const chunks: { kind: string; content: string }[] = [];
  const profile = [
    r.headline,
    p.target_titles.length ? `Looking for: ${p.target_titles.join(", ")}` : null,
    p.seniority ? `Level: ${p.seniority}${p.years_experience != null ? `, ${p.years_experience} years` : ""}` : null,
    p.skills.length ? `Skills: ${p.skills.join(", ")}` : null,
  ].filter(Boolean).join("\n");
  if (profile) chunks.push({ kind: "profile", content: profile });

  for (const e of (r.experience ?? []) as Experience[]) {
    const head = [e.title, e.company && `at ${e.company}`, (e.start || e.end) && `(${e.start ?? "?"} - ${e.end ?? "present"})`]
      .filter(Boolean).join(" ");
    const lines = (e.highlights ?? []).filter(Boolean);
    // Long roles become several chunks, so a single strong achievement can be found on its own.
    for (let i = 0; i < Math.max(1, lines.length); i += 4) {
      chunks.push({ kind: "experience", content: [head, ...lines.slice(i, i + 4).map((h) => `- ${h}`)].join("\n") });
    }
  }
  for (const pr of (r.projects ?? []) as Project[]) {
    const tech = pr.technologies?.length ? ` (${pr.technologies.join(", ")})` : "";
    chunks.push({ kind: "project", content: [`Project: ${pr.name ?? ""}${tech}`, ...(pr.highlights ?? []).map((h) => `- ${h}`)].join("\n") });
  }
  for (const ed of (r.education ?? []) as Education[]) {
    chunks.push({ kind: "education", content: [ed.degree ?? ed.field, ed.institution, ed.year].filter(Boolean).join(", ") });
  }
  const certs = ((r.certifications ?? []) as string[]).filter((c) => typeof c === "string" && c);
  if (certs.length) chunks.push({ kind: "certification", content: `Certifications and courses: ${certs.join("; ")}` });
  if (p.skills.length) chunks.push({ kind: "skills", content: `Skills: ${p.skills.join(", ")}` });
  return chunks.filter((c) => c.content.trim().length > 3);
}

/** Rebuilds a user's resume chunks when their resume or preferences changed since the last build. */
export async function syncResumeChunks(db: SupabaseClient, p: ResumeProfile) {
  const { data: latest } = await db
    .from("resume_chunks")
    .select("created_at")
    .eq("user_id", p.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latest && new Date(latest.created_at) >= new Date(p.updated_at)) return { rebuilt: false };

  const chunks = resumeChunks(p);
  if (!chunks.length) return { rebuilt: false };
  const vectors = await embedTexts(chunks.map((c) => c.content));
  const { error: delError } = await db.from("resume_chunks").delete().eq("user_id", p.id);
  if (delError) throw new Error(`clearing resume chunks: ${delError.message}`);
  const { error } = await db
    .from("resume_chunks")
    .insert(chunks.map((c, i) => ({ user_id: p.id, kind: c.kind, content: c.content, embedding: toVector(vectors[i]) })));
  if (error) throw new Error(`saving resume chunks: ${error.message}`);
  return { rebuilt: true, chunks: chunks.length };
}

/** Similarity (0..1) of each job to the user's resume. Jobs without an embedding are left out. */
export async function jobSimilarities(db: SupabaseClient, userId: string, jobIds: string[]) {
  const out = new Map<string, number>();
  for (let i = 0; i < jobIds.length; i += 500) {
    const { data, error } = await db.rpc("job_similarity", { p_user: userId, p_job_ids: jobIds.slice(i, i + 500) });
    if (error) throw new Error(`job_similarity: ${error.message}`);
    for (const r of (data ?? []) as { job_id: string; similarity: number }[]) out.set(r.job_id, r.similarity);
  }
  return out;
}

/**
 * Similarities from this model sit in a narrow band. Measured on 1,000 recent jobs against Eyal's resume
 * (2026-12-14): jobs Claude scored 70+ were at 0.87-0.91, jobs the rules rejected at 0.81-0.89, and no job
 * under 0.85 scored above 40 with Claude. Override with env vars when the model or data changes.
 */
const SIM_LOW = Number(process.env.RAG_SIM_LOW ?? 0.85);
const SIM_HIGH = Number(process.env.RAG_SIM_HIGH ?? 0.91);
/** Similarity mapped to 0..100 so it can be mixed with the rule score. */
export const semanticScore = (sim: number) =>
  Math.round(Math.max(0, Math.min(1, (sim - SIM_LOW) / (SIM_HIGH - SIM_LOW))) * 100);

/** A job at least this close goes to Claude even when its title words differ from the target titles. */
export const RESCUE_SIM = Number(process.env.RAG_RESCUE_SIM ?? 0.9);
/** A job below this is not sent to Claude unless its rule score is strong. */
export const FLOOR_SIM = SIM_LOW;

/** The resume sections closest in meaning to one job, best first. Works with a user's or the server client. */
export async function relevantResumeChunks(db: SupabaseClient, userId: string, jobId: string, count = 6) {
  const { data, error } = await db.rpc("relevant_resume_chunks", { p_user: userId, p_job_id: jobId, p_count: count });
  if (error) {
    console.error("relevant_resume_chunks", error.message);
    return [];
  }
  return ((data ?? []) as { kind: string; content: string; similarity: number }[]).map((c) => c.content);
}
