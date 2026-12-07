"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { refreshInsights } from "@/lib/daily-report";
import type { Application } from "@/lib/statuses";
import type { StatusEvent } from "@/lib/stats";

export async function refreshMyInsights(): Promise<{ error?: string }> {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");

  const [{ data: profile }, { data: apps }, { data: events }] = await Promise.all([
    supabase.from("profiles").select("id, timezone, daily_goal, target_titles, seniority, years_experience, insights_at").eq("id", user.id).single(),
    supabase.from("applications").select("*"),
    supabase.from("application_events").select("application_id, from_status, to_status, created_at"),
  ]);
  if (!profile) return { error: "Profile not found" };
  // Claude calls cost money: at most one refresh per user every 10 minutes.
  if (profile.insights_at && Date.now() - new Date(profile.insights_at).getTime() < 10 * 60_000) {
    return { error: "Suggestions were just refreshed. Try again in a few minutes." };
  }

  await refreshInsights(supabase, profile, (apps ?? []) as Application[], (events ?? []) as StatusEvent[]);
  revalidatePath("/dashboard");
  return {};
}
