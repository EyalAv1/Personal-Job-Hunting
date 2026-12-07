"use client";

import { useTransition } from "react";
import { STATUSES, type ApplicationStatus } from "@/lib/statuses";
import { useT } from "@/lib/i18n/client";
import { setStatus } from "./actions";

export function StatusSelect({ id, status }: { id: string; status: ApplicationStatus }) {
  const { t } = useT();
  const [pending, start] = useTransition();
  return (
    <select
      aria-label={t.applications.statusLabel}
      className="input py-1 text-xs"
      defaultValue={status}
      disabled={pending}
      onChange={(e) => start(() => setStatus(id, e.target.value))}
    >
      {STATUSES.map((s) => <option key={s.id} value={s.id}>{t.status[s.id]}</option>)}
    </select>
  );
}
