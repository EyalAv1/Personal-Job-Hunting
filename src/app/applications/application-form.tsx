"use client";

import { useActionState } from "react";
import Link from "next/link";
import { STATUSES, type Application } from "@/lib/statuses";
import { useT } from "@/lib/i18n/client";
import type { FormState } from "./actions";

const SOURCES = ["manual", "linkedin", "company_site", "job_board", "referral", "recruiter", "auto"] as const;

export function ApplicationForm({
  action: serverAction,
  app,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  app?: Application;
}) {
  const { t } = useT();
  const a = t.applications;
  const [state, action, pending] = useActionState(serverAction, {});
  const appliedDate = app?.applied_at ? app.applied_at.slice(0, 10) : app ? "" : new Date().toISOString().slice(0, 10);

  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <div><label className="label">{a.company}</label><input className="input" name="company" required defaultValue={app?.company} /></div>
      <div><label className="label">{a.jobTitle}</label><input className="input" name="title" required defaultValue={app?.title} /></div>
      <div className="sm:col-span-2"><label className="label">{a.link}</label><input className="input" name="url" type="url" dir="ltr" placeholder="https://" defaultValue={app?.url ?? ""} /></div>
      <div><label className="label">{a.location}</label><input className="input" name="location" defaultValue={app?.location ?? ""} /></div>
      <div>
        <label className="label">{a.whereFound}</label>
        <select className="input" name="source" defaultValue={app?.source ?? "manual"}>
          {SOURCES.map((v) => <option key={v} value={v}>{t.sources[v]}</option>)}
        </select>
      </div>
      <div>
        <label className="label">{a.status}</label>
        <select className="input" name="status" defaultValue={app?.status ?? "applied"}>
          {STATUSES.map((s) => <option key={s.id} value={s.id}>{t.status[s.id]}</option>)}
        </select>
      </div>
      <div><label className="label">{a.dateApplied}</label><input className="input" name="applied_at" type="date" defaultValue={appliedDate} /></div>
      <div><label className="label">{a.salary}</label><input className="input" name="salary" defaultValue={app?.salary ?? ""} /></div>
      <div><label className="label">{a.contact}</label><input className="input" name="contact" defaultValue={app?.contact ?? ""} /></div>
      <div className="sm:col-span-2"><label className="label">{a.notes}</label><textarea className="input" name="notes" rows={4} defaultValue={app?.notes ?? ""} /></div>
      {state.error && <p className="text-sm text-rose-400 sm:col-span-2">{state.error}</p>}
      <div className="flex gap-3 sm:col-span-2">
        <button className="btn" disabled={pending}>{pending ? t.common.saving : app ? t.common.save : a.add}</button>
        <Link href="/applications" className="btn-secondary">{t.common.cancel}</Link>
      </div>
    </form>
  );
}
