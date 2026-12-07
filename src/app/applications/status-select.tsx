"use client";

import { useTransition } from "react";
import { STATUSES, type ApplicationStatus } from "@/lib/statuses";
import { setStatus } from "./actions";

export function StatusSelect({ id, status }: { id: string; status: ApplicationStatus }) {
  const [pending, start] = useTransition();
  return (
    <select
      aria-label="Status"
      className="input py-1 text-xs"
      defaultValue={status}
      disabled={pending}
      onChange={(e) => start(() => setStatus(id, e.target.value))}
    >
      {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
    </select>
  );
}
