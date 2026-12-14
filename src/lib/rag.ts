import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Retrieval-augmented generation (RAG) helpers.
 *
 * Jobs and each user's resume sections are turned into embeddings (lists of 384 numbers that place texts
 * with similar meaning close together) by the `embed` Edge Function, and stored in Postgres with pgvector.
 * The job search uses them to rank and pre-filter jobs by meaning before Claude scores them, and cover
 * letters are written from the resume sections closest to each posting.
 */

// Small batches: each Edge Function call has a CPU-time limit (16 long texts per call ran out).
const EMBED_BATCH = 4;
const EMBED_PARALLEL = 6;
/** Jobs embedded per run; the rest wait for the next run (the first run back-fills the last two weeks). */
const JOBS_PER_RUN = Number(process.env.EMBED_JOBS_PER_RUN ?? 800);

/** Calls the `embed` Edge Function. Server jobs only: it needs the Supabase secret key. */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set");
  const out: number[][] = new Array(texts.length);
  const batches: number[] = [];
  for (let i = 0; i < texts.length; i += EMBED_BATCH) batches.push(i);
  for (let b = 0; b < batches.length; b += EMBED_PARALLEL) {
    await Promise.all(
      batches.slice(b, b + EMBED_PARALLEL).map(async (start) => {
        const chunk = texts.slice(start, start + EMBED_BATCH);
        let lastError = "";
        for (let attempt = 0; attempt < 3; attempt++) {
          const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/embed`, {
            method: "POST",
            // Secret keys go in `apikey` only; in Authorization they are parsed as a JWT and refused.
            headers: { apikey: key, "Content-Type": "application/json" },
            body: JSON.stringify({ texts: chunk }),
          });
          if (res.ok) {
            const { embeddings } = (await res.json()) as { embeddings: number[][] };
            embeddings.forEach((e, i) => (out[start + i] = e));
            return;
          }
          lastError = `${res.status} ${(await res.text()).slice(0, 200)}`;
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        }
        throw new Error(`embed: ${lastError}`);
      }),
    );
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
 * gte-small similarities fall in a narrow band. These map that band to 0..100 so it can be mixed with the
 * rule score. Measured on JobPilot's own jobs and resume (see the RAG pull request); override by env.
 */
const SIM_LOW = Number(process.env.RAG_SIM_LOW ?? 0.74);
const SIM_HIGH = Number(process.env.RAG_SIM_HIGH ?? 0.86);
export const semanticScore = (sim: number) =>
  Math.round(Math.max(0, Math.min(1, (sim - SIM_LOW) / (SIM_HIGH - SIM_LOW))) * 100);

/** A job this close in meaning goes to Claude even if its title words differ from the target titles. */
export const SEMANTIC_RESCUE = Number(process.env.RAG_SEMANTIC_RESCUE ?? 60);
/** A job this far in meaning is not sent to Claude unless its rule score is strong. */
export const SEMANTIC_FLOOR = Number(process.env.RAG_SEMANTIC_FLOOR ?? 15);

/** The resume sections closest in meaning to one job, best first. Works with a user's or the server client. */
export async function relevantResumeChunks(db: SupabaseClient, userId: string, jobId: string, count = 6) {
  const { data, error } = await db.rpc("relevant_resume_chunks", { p_user: userId, p_job_id: jobId, p_count: count });
  if (error) {
    console.error("relevant_resume_chunks", error.message);
    return [];
  }
  return ((data ?? []) as { kind: string; content: string; similarity: number }[]).map((c) => c.content);
}
