"use client";

import { useActionState } from "react";
import { uploadResume, type ActionState } from "./actions";

export function ResumeUpload({ hasResume, headline }: { hasResume: boolean; headline?: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(uploadResume, {});
  return (
    <form action={action} className="space-y-3">
      {hasResume && (
        <p className="rounded-md bg-green-50 p-3 text-sm text-green-800">
          Resume on file{headline ? `: ${headline}` : ""}. Upload again to replace it.
        </p>
      )}
      <input
        type="file"
        name="resume"
        accept="application/pdf"
        required
        className="block w-full text-sm file:mr-4 file:rounded-md file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:text-blue-700"
      />
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && <p className="text-sm text-green-700">Resume read. Check the details below.</p>}
      <button className="btn" disabled={pending}>
        {pending ? "Reading your resume…" : "Upload and read resume"}
      </button>
    </form>
  );
}
