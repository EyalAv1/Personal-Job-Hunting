import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { getDict } from "@/lib/i18n/server";
import { ResumeUpload } from "./resume-upload";
import { PreferencesForm, type Profile } from "./preferences-form";

export default async function OnboardingPage() {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");
  const [{ data: profile }, { t }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    getDict(),
  ]);

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold">
          {profile?.onboarded_at ? t.profile.titleExisting : t.profile.titleNew}
        </h1>
        <p className="mt-1 text-slate-400">
          {t.profile.intro}
        </p>
      </div>

      <section className="card">
        <h2 className="text-lg font-semibold">{t.profile.resumeTitle}</h2>
        <p className="mb-4 text-sm text-slate-400">
          {t.profile.resumeIntro}
        </p>
        <ResumeUpload hasResume={Boolean(profile?.resume_path)} headline={profile?.resume_parsed?.headline} />
      </section>

      <section className="card">
        <h2 className="mb-4 text-lg font-semibold">{t.profile.lookingFor}</h2>
        {/* Remount when the profile changes (e.g. after a resume is read) so the fields show the new values. */}
        <PreferencesForm key={profile?.updated_at} profile={(profile ?? {}) as Profile} />
      </section>
    </div>
  );
}
