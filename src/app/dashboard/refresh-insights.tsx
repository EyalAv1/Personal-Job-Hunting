"use client";

import { useState, useTransition } from "react";
import { useT } from "@/lib/i18n/client";
import { refreshMyInsights } from "./actions";

export function RefreshInsights() {
  const { t } = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div className="text-end">
      <button
        className="btn-secondary shrink-0"
        disabled={pending}
        onClick={() => start(async () => setError((await refreshMyInsights()).error))}
      >
        {pending ? t.dashboard.thinking : t.dashboard.refresh}
      </button>
      {error && <p className="mt-1 text-xs text-rose-400">{error}</p>}
    </div>
  );
}
