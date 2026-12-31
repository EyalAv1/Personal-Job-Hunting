"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getUser } from "@/lib/supabase/server";
import { parseBoardUrl } from "@/lib/sources/ats";
import { fmt } from "@/lib/i18n";
import { getDict } from "@/lib/i18n/server";
import { PROFILE_COLUMNS, refreshSkillGaps } from "@/lib/skill-gaps";
import { APPLICANT_COLUMNS, prepareApplication, type ApplicantProfile } from "@/lib/prepare";
import { relevantResumeChunks } from "@/lib/rag";

export type WatchState = { error?: string; message?: string };

/** Moves a matched job to "saved" or "applied" and puts it on the applications board. */
export async function trackJob(jobId: string, as: "saved" | "applied") {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");
  z.string().uuid().parse(jobId);

  const [{ data: job }, { data: match }] = await Promise.all([
    supabase.from("jobs").select("id, company, title, url, location").eq("id", jobId).single(),
    supabase.from("job_matches").select("application_id").eq("user_id", user.id).eq("job_id", jobId).single(),
  ]);
  if (!job || !match) return;

  let applicationId = match.application_id as string | null;
  if (applicationId) {
    await supabase.from("applications").update({ status: as }).eq("id", applicationId);
  } else {
    const { data: app } = await supabase
      .from("applications")
      .insert({
        user_id: user.id,
        company: job.company,
        title: job.title,
        url: job.url,
        location: job.location,
        source: "auto",
        status: as,
        applied_at: as === "applied" ? new Date().toISOString() : null,
      })
      .select("id")
      .single();
    applicationId = app?.id ?? null;
  }
  await supabase
    .from("job_matches")
    .update({ status: as, application_id: applicationId })
    .eq("user_id", user.id)
    .eq("job_id", jobId);

  revalidatePath("/jobs");
  revalidatePath("/applications");
  revalidatePath("/dashboard");
}

export async function dismissJob(jobId: string) {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");
  await supabase.from("job_matches").update({ status: "dismissed" }).eq("user_id", user.id).eq("job_id", jobId);
  revalidatePath("/jobs");
}

/** Adds a company's careers board (any provider parseBoardUrl knows) to the shared watch list. */
export async function watchCompany(_: WatchState, formData: FormData): Promise<WatchState> {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");

  const { t } = await getDict();
  const board = parseBoardUrl(String(formData.get("url") ?? ""));
  if (!board) return { error: t.jobs.errBoard };
  const name = String(formData.get("company_name") ?? "").trim() || board.slug;

  const { error } = await supabase
    .from("company_boards")
    .insert({ ...board, company_name: name, added_by: user.id });
  if (error?.code === "23505") return { message: fmt(t.jobs.alreadyWatched, { name }) };
  if (error) return { error: error.message };

  revalidatePath("/jobs");
  return { message: fmt(t.jobs.added, { name }) };
}

/** Writes a tailored cover letter and pitch for one matched job, on demand. */
export async function prepareJob(jobId: string): Promise<{ error?: string }> {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");
  z.string().uuid().parse(jobId);
  const { t } = await getDict();

  const [{ data: profile }, { data: job }, relevant] = await Promise.all([
    supabase.from("profiles").select(APPLICANT_COLUMNS).eq("id", user.id).single(),
    supabase.from("jobs").select("company, title, location, description").eq("id", jobId).single(),
    // Runs as the user, so row level security returns only their own resume sections.
    relevantResumeChunks(supabase, user.id, jobId),
  ]);
  if (!profile || !job) return { error: t.jobs.jobNotFound };

  try {
    const p = await prepareApplication(profile as unknown as ApplicantProfile, job, relevant);
    await supabase
      .from("job_matches")
      .update({ cover_letter: p.cover_letter, pitch: p.pitch, prepared_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("job_id", jobId);
  } catch (e) {
    console.error("prepareJob failed", e);
    return { error: t.jobs.prepareFailed };
  }
  revalidatePath("/jobs");
  return {};
}

/** Writes a new "What to learn" plan from the user's near-miss jobs (at most once every 10 minutes). */
export async function refreshMySkillGaps(): Promise<{ error?: string }> {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");
  const { t } = await getDict();
  const { data: profile } = await supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", user.id).single();
  if (!profile) return { error: t.dashboard.noProfile };
  if (profile.skill_gaps_at && Date.now() - new Date(profile.skill_gaps_at).getTime() < 10 * 60_000) {
    return { error: t.dashboard.tooSoon };
  }
  try {
    const plan = await refreshSkillGaps(supabase, profile);
    if (!plan) return { error: t.jobs.learnTooFew };
  } catch (e) {
    console.error("refreshSkillGaps failed", e);
    return { error: t.jobs.learnFailed };
  }
  revalidatePath("/jobs");
  return {};
}
