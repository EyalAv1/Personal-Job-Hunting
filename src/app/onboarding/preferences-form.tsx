"use client";

import { useActionState } from "react";
import { savePreferences, type ActionState } from "./actions";

export type Profile = {
  full_name?: string | null;
  phone?: string | null;
  target_titles?: string[];
  seniority?: string | null;
  years_experience?: number | null;
  skills?: string[];
  locations?: string[];
  max_commute_km?: number | null;
  work_modes?: string[];
  employment_types?: string[];
  willing_to_relocate?: boolean;
  salary_min?: number | null;
  salary_currency?: string | null;
  languages?: string[];
  work_authorization?: string | null;
  notice_period_weeks?: number | null;
  preferred_companies?: string[];
  excluded_companies?: string[];
  industries?: string[];
  linkedin_url?: string | null;
  github_url?: string | null;
  portfolio_url?: string | null;
  daily_goal?: number;
  apply_mode?: "manual" | "review" | "auto";
  auto_apply_daily_cap?: number;
  min_match_score?: number;
  timezone?: string | null;
  daily_email?: boolean;
  email_hour?: number;
  onboarded_at?: string | null;
};

const SENIORITY = ["intern", "junior", "mid", "senior", "lead", "manager", "director", "executive"];
const WORK_MODES = [["remote", "Remote"], ["hybrid", "Hybrid"], ["onsite", "On-site"]];
const EMPLOYMENT = [["full_time", "Full-time"], ["part_time", "Part-time"], ["contract", "Contract"], ["freelance", "Freelance"]];

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="label">{label}</span>
      {children}
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function PreferencesForm({ profile: p }: { profile: Profile }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(savePreferences, {});
  const join = (v?: string[]) => (v ?? []).join(", ");

  return (
    <form action={action} className="space-y-8">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-medium">About you</legend>
        <Field label="Full name"><input className="input" name="full_name" defaultValue={p.full_name ?? ""} /></Field>
        <Field label="Phone"><input className="input" name="phone" defaultValue={p.phone ?? ""} /></Field>
        <Field label="LinkedIn"><input className="input" name="linkedin_url" defaultValue={p.linkedin_url ?? ""} /></Field>
        <Field label="GitHub"><input className="input" name="github_url" defaultValue={p.github_url ?? ""} /></Field>
        <Field label="Portfolio / website"><input className="input" name="portfolio_url" defaultValue={p.portfolio_url ?? ""} /></Field>
        <Field label="Languages you speak" hint="Comma separated">
          <input className="input" name="languages" defaultValue={join(p.languages)} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-medium">The job you want</legend>
        <div className="sm:col-span-2">
          <Field label="Job titles you're looking for *" hint="Comma separated, e.g. Backend Developer, Software Engineer">
            <input className="input" name="target_titles" defaultValue={join(p.target_titles)} required />
          </Field>
        </div>
        <Field label="Seniority">
          <select className="input" name="seniority" defaultValue={p.seniority ?? ""}>
            <option value="">Select…</option>
            {SENIORITY.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
          </select>
        </Field>
        <Field label="Years of experience">
          <input className="input" name="years_experience" type="number" step="0.5" min="0" defaultValue={p.years_experience ?? ""} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Key skills" hint="Comma separated. Filled from your resume; edit freely.">
            <textarea className="input" name="skills" rows={2} defaultValue={join(p.skills)} />
          </Field>
        </div>
        <Field label="Industries you're interested in" hint="Comma separated">
          <input className="input" name="industries" defaultValue={join(p.industries)} />
        </Field>
        <Field label="Dream companies" hint="We'll rank their jobs higher">
          <input className="input" name="preferred_companies" defaultValue={join(p.preferred_companies)} />
        </Field>
        <Field label="Companies to skip" hint="e.g. your current employer">
          <input className="input" name="excluded_companies" defaultValue={join(p.excluded_companies)} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-medium">Where and how</legend>
        <Field label="Locations" hint="Cities or countries, comma separated">
          <input className="input" name="locations" defaultValue={join(p.locations)} />
        </Field>
        <Field label="Max commute (km)">
          <input className="input" name="max_commute_km" type="number" min="0" defaultValue={p.max_commute_km ?? ""} />
        </Field>
        <Field label="Work mode">
          <div className="flex gap-4 pt-1 text-sm">
            {WORK_MODES.map(([v, l]) => (
              <label key={v} className="flex items-center gap-1">
                <input type="checkbox" name="work_modes" value={v} defaultChecked={p.work_modes?.includes(v)} /> {l}
              </label>
            ))}
          </div>
        </Field>
        <Field label="Employment type">
          <div className="flex flex-wrap gap-4 pt-1 text-sm">
            {EMPLOYMENT.map(([v, l]) => (
              <label key={v} className="flex items-center gap-1">
                <input type="checkbox" name="employment_types" value={v} defaultChecked={p.employment_types?.includes(v)} /> {l}
              </label>
            ))}
          </div>
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="willing_to_relocate" defaultChecked={p.willing_to_relocate} /> Willing to relocate
        </label>
        <Field label="Work authorization" hint="e.g. Israeli citizen, EU work permit, needs visa sponsorship">
          <input className="input" name="work_authorization" defaultValue={p.work_authorization ?? ""} />
        </Field>
        <Field label="Minimum salary (monthly)">
          <div className="flex gap-2">
            <input className="input" name="salary_min" type="number" min="0" defaultValue={p.salary_min ?? ""} />
            <select className="input w-28" name="salary_currency" defaultValue={p.salary_currency ?? "ILS"}>
              {["ILS", "USD", "EUR", "GBP"].map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
        </Field>
        <Field label="Notice period (weeks)">
          <input className="input" name="notice_period_weeks" type="number" min="0" defaultValue={p.notice_period_weeks ?? ""} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-medium">How JobPilot should work for you</legend>
        <Field label="Your time zone" hint="Used to count applications per day">
          <input
            className="input"
            name="timezone"
            defaultValue={p.timezone && p.timezone !== "UTC" ? p.timezone : Intl.DateTimeFormat().resolvedOptions().timeZone}
            suppressHydrationWarning
          />
        </Field>
        <Field label="Daily applications goal">
          <input className="input" name="daily_goal" type="number" min="1" defaultValue={p.daily_goal ?? 5} />
        </Field>
        <Field label="Applying" hint="Job sites only accept applications sent by you, so JobPilot prepares them and you submit with one click.">
          <select className="input" name="apply_mode" defaultValue={p.apply_mode === "auto" ? "review" : (p.apply_mode ?? "manual")}>
            <option value="manual">Manual: I prepare applications when I want to</option>
            <option value="review">Prepare applications for me: cover letters written automatically for my best matches</option>
          </select>
        </Field>
        <Field label="Max prepared applications per day">
          <input className="input" name="auto_apply_daily_cap" type="number" min="0" defaultValue={p.auto_apply_daily_cap ?? 10} />
        </Field>
        <Field label="Minimum match score to suggest or apply (0–100)">
          <input className="input" name="min_match_score" type="number" min="0" max="100" defaultValue={p.min_match_score ?? 70} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-medium">Daily email</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="daily_email" defaultChecked={p.daily_email ?? true} /> Send me a daily report
        </label>
        <Field label="Send it at" hint="In your time zone">
          <select className="input" name="email_hour" defaultValue={p.email_hour ?? 20}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
          </select>
        </Field>
      </fieldset>

      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className="btn" disabled={pending}>
        {pending ? "Saving…" : p.onboarded_at ? "Save changes" : "Finish setup"}
      </button>
    </form>
  );
}
