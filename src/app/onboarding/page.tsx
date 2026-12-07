import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { ResumeUpload } from "./resume-upload";
import { PreferencesForm, type Profile } from "./preferences-form";

export default async function OnboardingPage() {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single();

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">
          {profile?.onboarded_at ? "Your profile" : "Let's set up your job search"}
        </h1>
        <p className="mt-1 text-slate-600">
          The more we know, the better we can match jobs to you. You can change this any time.
        </p>
      </div>

      <section className="card">
        <h2 className="text-lg font-semibold">1. Your resume</h2>
        <p className="mb-4 text-sm text-slate-600">
          Upload a PDF and we&apos;ll read your skills, experience and seniority to fill in the form below.
        </p>
        <ResumeUpload hasResume={Boolean(profile?.resume_path)} headline={profile?.resume_parsed?.headline} />
      </section>

      <section className="card">
        <h2 className="mb-4 text-lg font-semibold">2. What you&apos;re looking for</h2>
        <PreferencesForm profile={(profile ?? {}) as Profile} />
      </section>
    </div>
  );
}
