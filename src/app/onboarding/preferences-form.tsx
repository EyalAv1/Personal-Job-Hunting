"use client";

import { useActionState } from "react";
import { LOCALES, dict, type Locale } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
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
  language?: Locale;
  theme?: "dark" | "light";
  onboarded_at?: string | null;
};

const SENIORITY = ["intern", "junior", "mid", "senior", "lead", "manager", "director", "executive"] as const;
const WORK_MODES = ["remote", "hybrid", "onsite"] as const;
const EMPLOYMENT = ["full_time", "part_time", "contract", "freelance"] as const;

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
  const { locale, t } = useT();
  const f = t.profile;
  const [state, action, pending] = useActionState<ActionState, FormData>(savePreferences, {});
  const join = (v?: string[]) => (v ?? []).join(", ");

  return (
    <form action={action} className="space-y-8">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-medium">{f.aboutYou}</legend>
        <Field label={f.fullName}><input className="input" name="full_name" defaultValue={p.full_name ?? ""} /></Field>
        <Field label={f.phone}><input className="input" name="phone" dir="ltr" defaultValue={p.phone ?? ""} /></Field>
        <Field label={f.linkedin}><input className="input" name="linkedin_url" dir="ltr" defaultValue={p.linkedin_url ?? ""} /></Field>
        <Field label={f.github}><input className="input" name="github_url" dir="ltr" defaultValue={p.github_url ?? ""} /></Field>
        <Field label={f.portfolio}><input className="input" name="portfolio_url" dir="ltr" defaultValue={p.portfolio_url ?? ""} /></Field>
        <Field label={f.languages} hint={f.commaSeparated}>
          <input className="input" name="languages" defaultValue={join(p.languages)} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-medium">{f.jobYouWant}</legend>
        <div className="sm:col-span-2">
          <Field label={f.titles} hint={f.titlesHint}>
            <input className="input" name="target_titles" defaultValue={join(p.target_titles)} required />
          </Field>
        </div>
        <Field label={f.seniority}>
          <select className="input" name="seniority" defaultValue={p.seniority ?? ""}>
            <option value="">{f.select}</option>
            {SENIORITY.map((s) => <option key={s} value={s}>{f.seniorityLevels[s]}</option>)}
          </select>
        </Field>
        <Field label={f.years}>
          <input className="input" name="years_experience" type="number" step="0.5" min="0" defaultValue={p.years_experience ?? ""} />
        </Field>
        <div className="sm:col-span-2">
          <Field label={f.skills} hint={f.skillsHint}>
            <textarea className="input" name="skills" rows={2} defaultValue={join(p.skills)} />
          </Field>
        </div>
        <Field label={f.industries} hint={f.commaSeparated}>
          <input className="input" name="industries" defaultValue={join(p.industries)} />
        </Field>
        <Field label={f.dreamCompanies} hint={f.dreamHint}>
          <input className="input" name="preferred_companies" defaultValue={join(p.preferred_companies)} />
        </Field>
        <Field label={f.skipCompanies} hint={f.skipHint}>
          <input className="input" name="excluded_companies" defaultValue={join(p.excluded_companies)} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-medium">{f.whereHow}</legend>
        <Field label={f.locations} hint={f.locationsHint}>
          <input className="input" name="locations" defaultValue={join(p.locations)} />
        </Field>
        <Field label={f.commute}>
          <input className="input" name="max_commute_km" type="number" min="0" defaultValue={p.max_commute_km ?? ""} />
        </Field>
        <Field label={f.workMode}>
          <div className="flex gap-4 pt-1 text-sm">
            {WORK_MODES.map((v) => (
              <label key={v} className="flex items-center gap-1">
                <input type="checkbox" name="work_modes" value={v} defaultChecked={p.work_modes?.includes(v)} /> {f.workModes[v]}
              </label>
            ))}
          </div>
        </Field>
        <Field label={f.employment}>
          <div className="flex flex-wrap gap-4 pt-1 text-sm">
            {EMPLOYMENT.map((v) => (
              <label key={v} className="flex items-center gap-1">
                <input type="checkbox" name="employment_types" value={v} defaultChecked={p.employment_types?.includes(v)} /> {f.employmentTypes[v]}
              </label>
            ))}
          </div>
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="willing_to_relocate" defaultChecked={p.willing_to_relocate} /> {f.relocate}
        </label>
        <Field label={f.authorization} hint={f.authorizationHint}>
          <input className="input" name="work_authorization" defaultValue={p.work_authorization ?? ""} />
        </Field>
        <Field label={f.salary}>
          <div className="flex gap-2">
            <input className="input" name="salary_min" type="number" min="0" defaultValue={p.salary_min ?? ""} />
            <select className="input w-28" name="salary_currency" defaultValue={p.salary_currency ?? "ILS"}>
              {["ILS", "USD", "EUR", "GBP"].map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
        </Field>
        <Field label={f.notice}>
          <input className="input" name="notice_period_weeks" type="number" min="0" defaultValue={p.notice_period_weeks ?? ""} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-medium">{f.howItWorks}</legend>
        <Field label={f.appLanguage} hint={f.appLanguageHint}>
          <select className="input" name="language" defaultValue={p.language ?? locale}>
            {LOCALES.map((l) => <option key={l} value={l} lang={l}>{dict(l).langName}</option>)}
          </select>
        </Field>
        <Field label={f.theme}>
          <div className="flex gap-2 pt-1">
            {(["dark", "light"] as const).map((v) => (
              <label key={v} className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm has-[:checked]:border-cyan-400/60 has-[:checked]:bg-cyan-400/10">
                <input type="radio" name="theme" value={v} defaultChecked={(p.theme ?? "dark") === v} className="accent-cyan-500" />
                <span aria-hidden="true">{v === "dark" ? "🌙" : "☀️"}</span>
                {v === "dark" ? f.themeDark : f.themeLight}
              </label>
            ))}
          </div>
        </Field>
        <Field label={f.timezone} hint={f.timezoneHint}>
          <input
            className="input"
            name="timezone"
            dir="ltr"
            defaultValue={p.timezone && p.timezone !== "UTC" ? p.timezone : Intl.DateTimeFormat().resolvedOptions().timeZone}
            suppressHydrationWarning
          />
        </Field>
        <Field label={f.dailyGoal}>
          <input className="input" name="daily_goal" type="number" min="1" defaultValue={p.daily_goal ?? 5} />
        </Field>
        <Field label={f.applying} hint={f.applyingHint}>
          <select className="input" name="apply_mode" defaultValue={p.apply_mode === "auto" ? "review" : (p.apply_mode ?? "manual")}>
            <option value="manual">{f.applyManual}</option>
            <option value="review">{f.applyReview}</option>
          </select>
        </Field>
        <Field label={f.dailyCap}>
          <input className="input" name="auto_apply_daily_cap" type="number" min="0" defaultValue={p.auto_apply_daily_cap ?? 10} />
        </Field>
        <Field label={f.minScore}>
          <input className="input" name="min_match_score" type="number" min="0" max="100" defaultValue={p.min_match_score ?? 70} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-medium">{f.dailyEmail}</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="daily_email" defaultChecked={p.daily_email ?? true} /> {f.sendReport}
        </label>
        <Field label={f.sendAt} hint={f.sendAtHint}>
          <select className="input" name="email_hour" defaultValue={p.email_hour ?? 20}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
          </select>
        </Field>
      </fieldset>

      {state.error && <p className="text-sm text-rose-400">{state.error}</p>}
      <button className="btn" disabled={pending}>
        {pending ? t.common.saving : p.onboarded_at ? f.saveChanges : f.finish}
      </button>
    </form>
  );
}
