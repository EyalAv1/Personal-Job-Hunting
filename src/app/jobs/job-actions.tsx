"use client";

import { useTransition } from "react";
import { dismissJob, trackJob } from "./actions";

export function JobActions({ jobId, url, status }: { jobId: string; url: string; status: string }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <a href={url} target="_blank" rel="noopener noreferrer" className="btn">Open job</a>
      {status !== "applied" && (
        <button className="btn-secondary" disabled={pending} onClick={() => start(() => trackJob(jobId, "applied"))}>
          I applied
        </button>
      )}
      {status === "new" && (
        <>
          <button className="btn-secondary" disabled={pending} onClick={() => start(() => trackJob(jobId, "saved"))}>
            Save
          </button>
          <button className="text-sm text-slate-500 hover:text-slate-800" disabled={pending} onClick={() => start(() => dismissJob(jobId))}>
            Not for me
          </button>
        </>
      )}
    </div>
  );
}
