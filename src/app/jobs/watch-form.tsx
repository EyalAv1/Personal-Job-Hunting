"use client";

import { useActionState } from "react";
import { useT } from "@/lib/i18n/client";
import { watchCompany, type WatchState } from "./actions";

export function WatchForm() {
  const { t } = useT();
  const [state, action, pending] = useActionState<WatchState, FormData>(watchCompany, {});
  return (
    <form action={action} className="space-y-3">
      <div>
        <label className="label" htmlFor="url">{t.jobs.careersLink}</label>
        <input className="input" id="url" name="url" placeholder="https://jobs.lever.co/company" dir="ltr" required />
      </div>
      <div>
        <label className="label" htmlFor="company_name">{t.jobs.companyName}</label>
        <input className="input" id="company_name" name="company_name" />
      </div>
      {state.error && <p className="text-sm text-rose-400">{state.error}</p>}
      {state.message && <p className="text-sm text-emerald-400">{state.message}</p>}
      <button className="btn-secondary w-full" disabled={pending}>{pending ? t.jobs.adding : t.jobs.watch}</button>
    </form>
  );
}
