"use client";

import { useState, useTransition } from "react";
import { dismissJob, prepareJob, trackJob } from "./actions";

export function JobActions({ jobId, url, status, prepared }: { jobId: string; url: string; status: string; prepared: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <a href={url} target="_blank" rel="noopener noreferrer" className="btn">Open job</a>
        {!prepared && status !== "applied" && (
          <button
            className="btn-secondary"
            disabled={pending}
            onClick={() => start(async () => setError((await prepareJob(jobId)).error))}
          >
            {pending ? "Writing…" : "Prepare application"}
          </button>
        )}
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
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="text-xs text-blue-700 hover:underline"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

export function PreparedApplication({ coverLetter, pitch }: { coverLetter: string; pitch: string | null }) {
  return (
    <details className="rounded-md border border-green-200 bg-green-50 p-3 text-sm">
      <summary className="cursor-pointer font-medium text-green-900">Application prepared: cover letter and pitch</summary>
      <div className="mt-3 space-y-3">
        <div>
          <div className="mb-1 flex items-center justify-between"><span className="font-medium">Cover letter</span><CopyButton text={coverLetter} /></div>
          <p className="whitespace-pre-wrap rounded bg-white p-3 text-slate-800">{coverLetter}</p>
        </div>
        {pitch && (
          <div>
            <div className="mb-1 flex items-center justify-between"><span className="font-medium">Why I&apos;m a good fit</span><CopyButton text={pitch} /></div>
            <p className="whitespace-pre-wrap rounded bg-white p-3 text-slate-800">{pitch}</p>
          </div>
        )}
        <p className="text-xs text-slate-600">Check it, open the job, paste it into the form, and submit. Then press &quot;I applied&quot;.</p>
      </div>
    </details>
  );
}
