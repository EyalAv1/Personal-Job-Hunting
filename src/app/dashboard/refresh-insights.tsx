"use client";

import { useState, useTransition } from "react";
import { refreshMyInsights } from "./actions";

export function RefreshInsights() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div className="text-right">
      <button
        className="btn-secondary shrink-0"
        disabled={pending}
        onClick={() => start(async () => setError((await refreshMyInsights()).error))}
      >
        {pending ? "Thinking…" : "Refresh"}
      </button>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
