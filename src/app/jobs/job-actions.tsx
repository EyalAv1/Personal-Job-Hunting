"use client";

import { useState, useTransition } from "react";
import { useT } from "@/lib/i18n/client";
import { dismissJob, prepareJob, trackJob } from "./actions";

export function JobActions({ jobId, url, status, prepared }: { jobId: string; url: string; status: string; prepared: boolean }) {
  const { t } = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <a href={url} target="_blank" rel="noopener noreferrer" className="btn">{t.jobs.openJob}</a>
        {!prepared && status !== "applied" && (
          <button
            className="btn-secondary"
            disabled={pending}
            onClick={() => start(async () => setError((await prepareJob(jobId)).error))}
          >
            {pending ? t.jobs.writing : t.jobs.prepare}
          </button>
        )}
        {status !== "applied" && (
          <button className="btn-secondary" disabled={pending} onClick={() => start(() => trackJob(jobId, "applied"))}>
            {t.jobs.iApplied}
          </button>
        )}
        {status === "new" && (
          <>
            <button className="btn-secondary" disabled={pending} onClick={() => start(() => trackJob(jobId, "saved"))}>
              {t.jobs.save}
            </button>
            <button className="text-sm text-slate-500 hover:text-slate-800" disabled={pending} onClick={() => start(() => dismissJob(jobId))}>
              {t.jobs.notForMe}
            </button>
          </>
        )}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const { t } = useT();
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
      {copied ? t.common.copied : t.common.copy}
    </button>
  );
}

export function PreparedApplication({ coverLetter, pitch }: { coverLetter: string; pitch: string | null }) {
  const { t } = useT();
  return (
    <details className="rounded-md border border-green-200 bg-green-50 p-3 text-sm">
      <summary className="cursor-pointer font-medium text-green-900">{t.jobs.prepared}</summary>
      <div className="mt-3 space-y-3">
        <div>
          <div className="mb-1 flex items-center justify-between"><span className="font-medium">{t.jobs.coverLetter}</span><CopyButton text={coverLetter} /></div>
          <p className="whitespace-pre-wrap rounded bg-white p-3 text-slate-800" dir="auto">{coverLetter}</p>
        </div>
        {pitch && (
          <div>
            <div className="mb-1 flex items-center justify-between"><span className="font-medium">{t.jobs.pitch}</span><CopyButton text={pitch} /></div>
            <p className="whitespace-pre-wrap rounded bg-white p-3 text-slate-800" dir="auto">{pitch}</p>
          </div>
        )}
        <p className="text-xs text-slate-600">{t.jobs.preparedHelp}</p>
      </div>
    </details>
  );
}
