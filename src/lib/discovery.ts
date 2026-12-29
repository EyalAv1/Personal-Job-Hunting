import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchBoard, parseBoardUrl, type Board } from "./sources/ats";
import { adzunaSearch, jsearchSearch } from "./sources/search-apis";
import { firecrawlCategorySearch, firecrawlJobSearch, firecrawlResumeSearch, hirebaseTitles } from "./sources/firecrawl";
import { hackerNewsJobs } from "./sources/hackernews";
import type { JobInput } from "./sources/types";
import { PREFILTER_THRESHOLD, ruleScore, type MatchProfile } from "./matching";
import { assessJobs, type CandidateProfile } from "./match-ai";
import { FLOOR_SIM, RESCUE_SIM, embedNewJobs, jobSimilarities, resumeChunks, semanticScore, syncResumeChunks } from "./rag";

/** Minimum minutes between runs of each source, so paid/limited APIs stay inside their quotas. */
const INTERVAL_MIN = {
  boards: Number(process.env.BOARDS_INTERVAL_MIN ?? 15),
  adzuna: Number(process.env.ADZUNA_INTERVAL_MIN ?? 60),
  // Once a day: the free plan allows 200 requests a month.
  jsearch: Number(process.env.JSEARCH_INTERVAL_MIN ?? 1440),
  // Once a day: Firecrawl charges per job returned.
  firecrawl: Number(process.env.FIRECRAWL_INTERVAL_MIN ?? 1440),
  // Once a day: the Hacker News "Who is hiring?" thread grows during its first days each month. Free.
  hackernews: Number(process.env.HACKERNEWS_INTERVAL_MIN ?? 1440),
};
/** Jobs per Claude request, and max per user in one run; the rest wait for the next run. */
const AI_BATCH = 20;
const AI_PER_RUN = 100;
/**
 * When Claude's scoring instructions last changed in a way that makes old scores wrong.
 * Untouched ("new") matches scored before this are scored again, like after a profile change.
 * 2026-12-13: education, projects and certifications are now sent to the scorer.
 */
const SCORING_CHANGED_AT = Date.parse("2026-12-13T12:00:00Z");
/** Only consider jobs first seen in this window when matching. */
const MATCH_WINDOW_DAYS = 14;

type Admin = SupabaseClient;

async function due(db: Admin, source: keyof typeof INTERVAL_MIN, now: Date) {
  const { data } = await db.from("fetch_runs").select("last_run_at").eq("source", source).maybeSingle();
  return !data || now.getTime() - new Date(data.last_run_at).getTime() >= (INTERVAL_MIN[source] - 1) * 60_000;
}

export async function markRun(db: Admin, source: string, now: Date, result: unknown) {
  await db.from("fetch_runs").upsert({ source, last_run_at: now.toISOString(), last_result: result });
}

/** Upserts jobs; returns how many were new. */
export async function saveJobs(db: Admin, jobs: JobInput[], now: Date): Promise<number> {
  if (jobs.length === 0) return 0;
  // De-duplicate within the batch (search APIs can repeat a job across queries).
  const unique = [...new Map(jobs.map((j) => [`${j.source}:${j.external_id}`, j])).values()];
  let created = 0;
  for (let i = 0; i < unique.length; i += 200) {
    const chunk = unique.slice(i, i + 200);
    // Count the jobs already saved, per source, without downloading them (a HEAD request returns no rows),
    // so the many board jobs seen again every 15 minutes cost no data transfer.
    const bySource = new Map<string, string[]>();
    for (const j of chunk) bySource.set(j.source, [...(bySource.get(j.source) ?? []), j.external_id]);
    let existing = 0;
    for (const [source, keys] of bySource) {
      const { count } = await db
        .from("jobs")
        .select("id", { count: "exact", head: true })
        .eq("source", source)
        .in("external_id", keys);
      existing += count ?? 0;
    }
    created += Math.max(0, chunk.length - existing);
    const { error } = await db
      .from("jobs")
      .upsert(chunk.map((j) => ({ ...j, last_seen_at: now.toISOString() })), { onConflict: "source,external_id" });
    if (error) throw new Error(`saving jobs: ${error.message}`);
  }
  return created;
}

async function fetchBoards(db: Admin, now: Date) {
  const { data: boards } = await db.from("company_boards").select("id, provider, slug, company_name").eq("enabled", true);
  let found = 0, created = 0;
  const errors: string[] = [];
  // A few boards at a time, to be polite to the ATS APIs.
  const list = (boards ?? []) as (Board & { id: string })[];
  for (let i = 0; i < list.length; i += 5) {
    await Promise.all(
      list.slice(i, i + 5).map(async (b) => {
        try {
          const jobs = await fetchBoard(b);
          found += jobs.length;
          created += await saveJobs(db, jobs, now);
          await db.from("company_boards").update({ last_fetched_at: now.toISOString(), last_error: null }).eq("id", b.id);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          errors.push(`${b.provider}/${b.slug}: ${msg}`);
          await db.from("company_boards").update({ last_fetched_at: now.toISOString(), last_error: msg }).eq("id", b.id);
        }
      }),
    );
  }
  return { boards: list.length, found, created, errors };
}

/**
 * Search results often link to a company's own careers board (Comeet, Greenhouse, Lever...). Add those
 * boards, so every later run reads all of that company's openings, not only the one the search found.
 */
async function addBoardsFromLinks(db: Admin, jobs: JobInput[]) {
  const boards = new Map<string, { provider: string; slug: string; company_name: string }>();
  for (const j of jobs) {
    for (const link of [j.url, j.apply_url]) {
      const b = link ? parseBoardUrl(link) : null;
      if (b) boards.set(`${b.provider}:${b.slug.toLowerCase()}`, { ...b, company_name: j.company });
    }
  }
  if (!boards.size) return 0;
  const { data: existing } = await db.from("company_boards").select("provider, slug");
  const have = new Set((existing ?? []).map((b) => `${b.provider}:${b.slug.toLowerCase()}`));
  const add = [...boards.entries()].filter(([k]) => !have.has(k)).map(([, b]) => b);
  if (!add.length) return 0;
  const { error } = await db.from("company_boards").upsert(add, { onConflict: "provider,slug", ignoreDuplicates: true });
  if (error) {
    console.error("adding boards from links", error.message);
    return 0;
  }
  return add.length;
}

async function fetchSearchApis(db: Admin, profiles: UserProfile[], now: Date) {
  const titles = [...new Set(profiles.flatMap((p) => p.target_titles.map((t) => t.trim().toLowerCase())).filter(Boolean))];
  const result: Record<string, unknown> = {};

  if (process.env.ADZUNA_APP_ID && (await due(db, "adzuna", now))) {
    const countries = (process.env.ADZUNA_COUNTRIES ?? "gb").split(",").map((c) => c.trim()).filter(Boolean);
    const jobs: JobInput[] = [];
    const errors: string[] = [];
    for (const t of titles) for (const c of countries) {
      try { jobs.push(...(await adzunaSearch(t, c))); } catch (e) { errors.push(String(e)); }
    }
    const r = { queries: titles.length * countries.length, found: jobs.length, created: await saveJobs(db, jobs, now), errors };
    await markRun(db, "adzuna", now, r);
    result.adzuna = r;
  }

  if (process.env.JSEARCH_API_KEY && (await due(db, "jsearch", now))) {
    // One query per (title, the user's first location), so results are local to each user.
    const queries = new Map<string, [string, string | null]>();
    for (const p of profiles) {
      const location = p.locations[0]?.trim() || process.env.JSEARCH_LOCATION || null;
      // Spell out short forms ("FDE" -> "forward deployed engineer"); a search engine finds few postings for them.
      for (const t of p.target_titles.map((x) => hirebaseTitles(x)[0]?.toLowerCase()).filter(Boolean)) {
        queries.set(`${t}|${location ?? ""}`, [t, location]);
      }
    }
    const jobs: JobInput[] = [];
    const errors: string[] = [];
    for (const [t, location] of queries.values()) {
      try { jobs.push(...(await jsearchSearch(t, location))); } catch (e) { errors.push(String(e)); }
    }
    const r = { queries: queries.size, found: jobs.length, created: await saveJobs(db, jobs, now), newBoards: await addBoardsFromLinks(db, jobs), errors };
    // If every query failed (e.g. a bad key), don't wait a whole day to try again.
    if (errors.length < queries.size) await markRun(db, "jsearch", now, r);
    result.jsearch = r;
  }
  if (process.env.FIRECRAWL_API_KEY && (await due(db, "firecrawl", now))) {
    // Country of the user's locations (Israel unless set otherwise).
    const country = process.env.FIRECRAWL_COUNTRY?.trim() || "Israel";
    const jobs: JobInput[] = [];
    const errors: string[] = [];
    let queries = 0;
    // Main search: the jobs closest to each user's resume by meaning (about 125 credits a day each).
    for (const p of profiles) {
      if (!p.resume_parsed) continue;
      queries++;
      const text = resumeChunks(p).map((c) => c.content).join("\n\n");
      try { jobs.push(...(await firecrawlResumeSearch(text, country, p.seniority ?? null))); } catch (e) { errors.push(String(e)); }
    }
    // Optional, off by default to stay inside the Hobby plan: one search per target title (2 credits a job)...
    if (process.env.FIRECRAWL_TITLE_SEARCH === "1") for (const t of titles) {
      queries++;
      try { jobs.push(...(await firecrawlJobSearch(t, country))); } catch (e) { errors.push(String(e)); }
    }
    // ...and one broad search per seniority: every new posting in the category at that level, whatever its title.
    const levels = [...new Set(profiles.map((p) => p.seniority ?? null))];
    const max = Number(process.env.FIRECRAWL_CATEGORY_MAX ?? 0);
    if (max > 0) for (const level of levels) {
      queries++;
      try { jobs.push(...(await firecrawlCategorySearch(country, level, max))); } catch (e) { errors.push(String(e)); }
    }
    const r = { queries, found: jobs.length, created: await saveJobs(db, jobs, now), newBoards: await addBoardsFromLinks(db, jobs), errors };
    if (errors.length < queries) await markRun(db, "firecrawl", now, r);
    result.firecrawl = r;
  }

  if (process.env.HACKERNEWS_DISABLED !== "1" && (await due(db, "hackernews", now))) {
    try {
      const jobs = await hackerNewsJobs();
      const r = { found: jobs.length, created: await saveJobs(db, jobs, now) };
      await markRun(db, "hackernews", now, r);
      result.hackernews = r;
    } catch (e) {
      result.hackernews = { error: e instanceof Error ? e.message : String(e) };
    }
  }
  return result;
}

const PROFILE_COLUMNS =
  "id, target_titles, skills, seniority, years_experience, locations, work_modes, employment_types, willing_to_relocate, salary_min, salary_currency, languages, work_authorization, industries, excluded_companies, preferred_companies, min_match_score, resume_parsed, language, updated_at";

type JobRow = {
  id: string; company: string; title: string; location: string | null; remote: boolean | null; employment_type: string | null;
  description: string | null; salary_min: number | null; salary_max: number | null; salary_currency: string | null;
};

/** Reads every row of a query page by page (the API returns at most 1,000 rows per request). */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) {
  const out: T[] = [];
  for (let from = 0; from < 20_000; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

type UserProfile = MatchProfile & CandidateProfile & { updated_at: string };

/** Columns the matcher needs for a job it will score. */
const JOB_COLUMNS = "id, company, title, location, remote, employment_type, description, salary_min, salary_max, salary_currency";
/** Job ids per request when downloading full jobs (keeps the request URL short). */
const JOB_FETCH_CHUNK = 100;

/**
 * Scores recent jobs that a user hasn't been matched against yet, and scores again any
 * untouched ("new") match scored before the user last changed their resume or preferences.
 */
async function matchUser(db: Admin, profile: UserProfile, since: string, now: Date, useRag: boolean) {
  // Only the ids first: downloading every recent job with its description on every run (about 18 MB,
  // close to 100 times a day) used up the Supabase free plan's 5 GB monthly data transfer in Dec 2026.
  const recent = await allRows<{ id: string }>((from, to) =>
    db
      .from("jobs")
      .select("id")
      .gte("first_seen_at", since)
      .order("first_seen_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  if (!recent.length) return { evaluated: 0, ai: 0 };

  // Matches that need no new score: acted on, or scored since the user last changed their profile.
  // Filtered in the database, so only their ids come back.
  const profileChanged = new Date(Math.max(new Date(profile.updated_at).getTime(), SCORING_CHANGED_AT)).toISOString();
  const done = await allRows<{ job_id: string }>((from, to) =>
    db
      .from("job_matches")
      .select("job_id")
      .eq("user_id", profile.id)
      .gte("created_at", since)
      // The timestamp is quoted because PostgREST filter values may not contain bare dots or colons.
      .or(`status.neq.new,scored_at.gte."${profileChanged}"`)
      .order("job_id")
      .range(from, to),
  );
  const doneIds = new Set(done.map((d) => d.job_id));

  // Then the full rows, descriptions included, only for the jobs this run will score.
  const freshIds = recent.map((r) => r.id).filter((id) => !doneIds.has(id));
  const fresh: JobRow[] = [];
  for (let i = 0; i < freshIds.length; i += JOB_FETCH_CHUNK) {
    const { data, error } = await db.from("jobs").select(JOB_COLUMNS).in("id", freshIds.slice(i, i + JOB_FETCH_CHUNK));
    if (error) throw new Error(`reading jobs to score: ${error.message}`);
    fresh.push(...((data ?? []) as JobRow[]));
  }
  if (!fresh.length) return { evaluated: 0, ai: 0 };

  // RAG: how close each job is to the resume by meaning. Empty when embeddings aren't available,
  // and then matching works on the rule score alone, as before.
  let sims = new Map<string, number>();
  if (useRag && fresh.length) {
    try {
      sims = await jobSimilarities(db, profile.id, fresh.map((j) => j.id));
    } catch (e) {
      console.error("jobSimilarities failed", e);
    }
  }

  const scored = fresh.map((j) => {
    const rule = ruleScore(profile, j);
    const sim = sims.get(j.id);
    const semantic = sim === undefined ? null : semanticScore(sim);
    // Claude gets a job when its words match (rule score) or its meaning does (semantic score), but not
    // when the meaning is far off and the word match is only borderline.
    const toClaude =
      !rule.excluded &&
      !rule.abroad &&
      (sim === undefined
        ? rule.score >= PREFILTER_THRESHOLD
        : (rule.score >= PREFILTER_THRESHOLD && (sim >= FLOOR_SIM || rule.score >= 60)) ||
          (sim >= RESCUE_SIM && rule.score >= 20));
    // Order for the per-run Claude budget: the best of both signals first.
    const priority = semantic === null ? rule.score : (rule.score + semantic) / 2;
    return { job: j, rule, sim: sim ?? null, toClaude, priority };
  });
  const rejected = scored.filter((s) => !s.toClaude);
  const candidates = scored
    .filter((s) => s.toClaude)
    .sort((a, b) => b.priority - a.priority)
    .slice(0, AI_PER_RUN);

  const scored_at = now.toISOString();
  const rows: Record<string, unknown>[] = rejected.map((s) => ({
    scored_at,
    user_id: profile.id,
    job_id: s.job.id,
    score: s.rule.score,
    reasons: s.rule.reasons,
    concerns: s.rule.concerns,
    scored_by: "rules",
    similarity: s.sim,
  }));

  let ai = 0;
  const salary = (j: JobRow) =>
    j.salary_min || j.salary_max ? `${j.salary_min ?? "?"}-${j.salary_max ?? "?"} ${j.salary_currency ?? ""}`.trim() : null;
  const batches: (typeof candidates)[] = [];
  for (let i = 0; i < candidates.length; i += AI_BATCH) batches.push(candidates.slice(i, i + AI_BATCH));
  await Promise.all(
    batches.map(async (batch) => {
      try {
        const assessed = await assessJobs(profile, batch.map((c) => ({ ...c.job, salary: salary(c.job) })));
        const byId = new Map(assessed.map((a) => [a.job_id, a]));
        for (const c of batch) {
          const a = byId.get(c.job.id);
          if (!a) continue; // not returned: try again next run
          ai++;
          rows.push({ scored_at, user_id: profile.id, job_id: c.job.id, score: a.score, reasons: a.reasons, concerns: a.concerns, scored_by: "claude", similarity: c.sim });
        }
      } catch (e) {
        // Claude unavailable: show the rule score so the feed still fills up, but leave
        // scored_at empty so Claude scores these jobs on a later run.
        console.error("assessJobs failed", e);
        for (const c of batch) {
          rows.push({ scored_at: null, user_id: profile.id, job_id: c.job.id, score: c.rule.score, reasons: c.rule.reasons, concerns: c.rule.concerns, scored_by: "rules", similarity: c.sim });
        }
      }
    }),
  );

  for (let i = 0; i < rows.length; i += 500) {
    // Updating a rescored match keeps its status, prepared application and first-found time.
    const { error } = await db.from("job_matches").upsert(rows.slice(i, i + 500), { onConflict: "user_id,job_id" });
    if (error) throw new Error(`saving matches: ${error.message}`);
  }
  return { evaluated: rows.length, ai, rescuedByMeaning: candidates.filter((c) => c.rule.score < PREFILTER_THRESHOLD).length };
}

/** One scheduled run: fetch from every source that is due, then match new jobs to every user. */
export async function runDiscovery(db: Admin, now = new Date()) {
  const { data: profiles, error: profilesError } = await db.from("profiles").select(PROFILE_COLUMNS).not("onboarded_at", "is", null);
  // Fail the run when the database refuses (for example a 402 when a plan limit is passed), so the
  // GitHub Actions run shows as failed instead of reporting success with nothing done.
  if (profilesError) throw new Error(`reading profiles: ${profilesError.message}`);
  const users = (profiles ?? []) as UserProfile[];

  const result: Record<string, unknown> = { at: now.toISOString(), users: users.length };
  if (await due(db, "boards", now)) {
    result.boards = await fetchBoards(db, now);
    await markRun(db, "boards", now, result.boards);
  }
  Object.assign(result, await fetchSearchApis(db, users, now));

  const since = new Date(now.getTime() - MATCH_WINDOW_DAYS * 86_400_000).toISOString();

  // RAG: embed new jobs and any changed resumes. If the embedding service fails, matching still runs on rules.
  let useRag = process.env.RAG_DISABLED !== "1";
  if (useRag) {
    try {
      const rag: Record<string, unknown> = await embedNewJobs(db, since);
      for (const u of users) rag[u.id] = await syncResumeChunks(db, u);
      result.rag = rag;
    } catch (e) {
      useRag = false;
      result.rag = { error: e instanceof Error ? e.message : String(e) };
    }
  }

  const matches: Record<string, unknown> = {};
  for (const u of users) {
    try {
      matches[u.id] = await matchUser(db, u, since, now, useRag);
    } catch (e) {
      matches[u.id] = { error: e instanceof Error ? e.message : String(e) };
    }
  }
  result.matches = matches;
  return result;
}
