"use client";

import { useActionState } from "react";
import { watchCompany, type WatchState } from "./actions";

export function WatchForm() {
  const [state, action, pending] = useActionState<WatchState, FormData>(watchCompany, {});
  return (
    <form action={action} className="space-y-3">
      <div>
        <label className="label" htmlFor="url">Careers page link</label>
        <input className="input" id="url" name="url" placeholder="https://jobs.lever.co/company" required />
      </div>
      <div>
        <label className="label" htmlFor="company_name">Company name</label>
        <input className="input" id="company_name" name="company_name" />
      </div>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.message && <p className="text-sm text-green-700">{state.message}</p>}
      <button className="btn-secondary w-full" disabled={pending}>{pending ? "Adding…" : "Watch this company"}</button>
    </form>
  );
}
