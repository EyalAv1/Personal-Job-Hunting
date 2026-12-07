"use client";

import { useActionState } from "react";
import Link from "next/link";
import { STATUSES, type Application } from "@/lib/statuses";
import type { FormState } from "./actions";

const SOURCES = [
  ["manual", "Other / manual"], ["linkedin", "LinkedIn"], ["company_site", "Company website"],
  ["job_board", "Job board"], ["referral", "Referral"], ["recruiter", "Recruiter"], ["auto", "Found by JobPilot"],
];

export function ApplicationForm({
  action: serverAction,
  app,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  app?: Application;
}) {
  const [state, action, pending] = useActionState(serverAction, {});
  const appliedDate = app?.applied_at ? app.applied_at.slice(0, 10) : app ? "" : new Date().toISOString().slice(0, 10);

  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <div><label className="label">Company *</label><input className="input" name="company" required defaultValue={app?.company} /></div>
      <div><label className="label">Job title *</label><input className="input" name="title" required defaultValue={app?.title} /></div>
      <div className="sm:col-span-2"><label className="label">Job link</label><input className="input" name="url" type="url" placeholder="https://" defaultValue={app?.url ?? ""} /></div>
      <div><label className="label">Location</label><input className="input" name="location" defaultValue={app?.location ?? ""} /></div>
      <div>
        <label className="label">Where did you find it?</label>
        <select className="input" name="source" defaultValue={app?.source ?? "manual"}>
          {SOURCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Status</label>
        <select className="input" name="status" defaultValue={app?.status ?? "applied"}>
          {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </div>
      <div><label className="label">Date applied</label><input className="input" name="applied_at" type="date" defaultValue={appliedDate} /></div>
      <div><label className="label">Salary</label><input className="input" name="salary" defaultValue={app?.salary ?? ""} /></div>
      <div><label className="label">Contact person</label><input className="input" name="contact" defaultValue={app?.contact ?? ""} /></div>
      <div className="sm:col-span-2"><label className="label">Notes</label><textarea className="input" name="notes" rows={4} defaultValue={app?.notes ?? ""} /></div>
      {state.error && <p className="text-sm text-red-600 sm:col-span-2">{state.error}</p>}
      <div className="flex gap-3 sm:col-span-2">
        <button className="btn" disabled={pending}>{pending ? "Saving…" : app ? "Save" : "Add job"}</button>
        <Link href="/applications" className="btn-secondary">Cancel</Link>
      </div>
    </form>
  );
}
