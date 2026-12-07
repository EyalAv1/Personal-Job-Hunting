import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import type { Application } from "@/lib/statuses";
import type { StatusEvent } from "@/lib/stats";
import { getDict } from "@/lib/i18n/server";
import { DashboardView } from "./view";

export default async function DashboardPage() {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");

  const [{ data: profile }, { data: apps }, { data: events }, { locale }] = await Promise.all([
    supabase.from("profiles").select("onboarded_at, daily_goal, timezone, full_name, insights, insights_at").eq("id", user.id).single(),
    supabase.from("applications").select("*"),
    supabase.from("application_events").select("application_id, from_status, to_status, created_at"),
    getDict(),
  ]);
  if (!profile?.onboarded_at) redirect("/onboarding");

  return (
    <DashboardView
      applications={(apps ?? []) as Application[]}
      events={(events ?? []) as StatusEvent[]}
      profile={profile}
      locale={locale}
    />
  );
}
