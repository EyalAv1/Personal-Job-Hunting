"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { parseResume } from "@/lib/resume";
import { safeTimeZone } from "@/lib/stats";
import { LOCALE_COOKIE, fmt, isLocale } from "@/lib/i18n";
import { getDict } from "@/lib/i18n/server";
import { cookies } from "next/headers";

export type ActionState = { error?: string; ok?: boolean };

const MAX_BYTES = 5 * 1024 * 1024;

export async function uploadResume(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");
  const { t } = await getDict();

  const file = formData.get("resume");
  if (!(file instanceof File) || file.size === 0) return { error: t.errors.choosePdf };
  if (file.type !== "application/pdf") return { error: t.errors.pdfOnly };
  if (file.size > MAX_BYTES) return { error: t.errors.tooLarge };

  const bytes = Buffer.from(await file.arrayBuffer());
  const path = `${user.id}/resume-${Date.now()}.pdf`;
  const { error: uploadError } = await supabase.storage
    .from("resumes")
    .upload(path, bytes, { contentType: "application/pdf" });
  if (uploadError) return { error: fmt(t.errors.uploadFailed, { message: uploadError.message }) };

  let parsed;
  try {
    parsed = await parseResume(bytes);
  } catch (e) {
    console.error("resume parse failed", e);
    // Keep the file; the user can still fill the form by hand.
    await supabase.from("profiles").update({ resume_path: path }).eq("id", user.id);
    return { error: t.errors.parseFailed };
  }

  const { data: current } = await supabase
    .from("profiles")
    .select("full_name, target_titles")
    .eq("id", user.id)
    .single();

  const { error } = await supabase
    .from("profiles")
    .update({
      resume_path: path,
      resume_parsed: parsed,
      full_name: current?.full_name || parsed.full_name,
      seniority: parsed.seniority,
      years_experience: parsed.years_experience,
      skills: parsed.skills,
      languages: parsed.languages,
      locations: parsed.locations,
      linkedin_url: parsed.linkedin_url,
      github_url: parsed.github_url,
      portfolio_url: parsed.portfolio_url,
      target_titles: current?.target_titles?.length ? current.target_titles : parsed.suggested_titles,
    })
    .eq("id", user.id);
  if (error) return { error: error.message };

  revalidatePath("/onboarding");
  return { ok: true };
}

const list = (v: FormDataEntryValue | null) =>
  String(v ?? "")
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
const num = (v: FormDataEntryValue | null) => {
  const n = Number(v);
  return v === null || v === "" || Number.isNaN(n) ? null : n;
};
const text = (v: FormDataEntryValue | null) => (String(v ?? "").trim() || null);

export async function savePreferences(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");
  const { locale, t } = await getDict();

  const targetTitles = list(formData.get("target_titles"));
  if (targetTitles.length === 0) return { error: t.errors.needTitle };
  const requested = formData.get("language");
  const language = isLocale(requested) ? requested : locale;
  const languageChanged = language !== locale;

  const applyMode = String(formData.get("apply_mode") ?? "manual");
  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: text(formData.get("full_name")),
      phone: text(formData.get("phone")),
      target_titles: targetTitles,
      seniority: text(formData.get("seniority")),
      years_experience: num(formData.get("years_experience")),
      skills: list(formData.get("skills")),
      locations: list(formData.get("locations")),
      max_commute_km: num(formData.get("max_commute_km")),
      work_modes: formData.getAll("work_modes").map(String),
      employment_types: formData.getAll("employment_types").map(String),
      willing_to_relocate: formData.get("willing_to_relocate") === "on",
      salary_min: num(formData.get("salary_min")),
      salary_currency: text(formData.get("salary_currency")) ?? "ILS",
      languages: list(formData.get("languages")),
      work_authorization: text(formData.get("work_authorization")),
      notice_period_weeks: num(formData.get("notice_period_weeks")),
      preferred_companies: list(formData.get("preferred_companies")),
      excluded_companies: list(formData.get("excluded_companies")),
      industries: list(formData.get("industries")),
      linkedin_url: text(formData.get("linkedin_url")),
      github_url: text(formData.get("github_url")),
      portfolio_url: text(formData.get("portfolio_url")),
      daily_goal: num(formData.get("daily_goal")) ?? 5,
      apply_mode: ["manual", "review", "auto"].includes(applyMode) ? applyMode : "manual",
      auto_apply_daily_cap: num(formData.get("auto_apply_daily_cap")) ?? 10,
      min_match_score: num(formData.get("min_match_score")) ?? 70,
      timezone: safeTimeZone(text(formData.get("timezone"))),
      daily_email: formData.get("daily_email") === "on",
      email_hour: Math.min(23, Math.max(0, num(formData.get("email_hour")) ?? 20)),
      language,
      theme: formData.get("theme") === "light" ? "light" : "dark",
      // Cached suggestions are in the old language: drop them so they're rebuilt.
      ...(languageChanged ? { insights: null, insights_at: null } : {}),
      onboarded_at: new Date().toISOString(),
    })
    .eq("id", user.id);
  if (error) return { error: error.message };

  (await cookies()).set(LOCALE_COOKIE, language, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
  redirect("/dashboard");
}
