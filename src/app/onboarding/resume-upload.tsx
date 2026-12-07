"use client";

import { useActionState } from "react";
import { fmt } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
import { uploadResume, type ActionState } from "./actions";

export function ResumeUpload({ hasResume, headline }: { hasResume: boolean; headline?: string }) {
  const { t } = useT();
  const [state, action, pending] = useActionState<ActionState, FormData>(uploadResume, {});
  return (
    <form action={action} className="space-y-3">
      {hasResume && (
        <p className="rounded-md bg-green-50 p-3 text-sm text-green-800">
          {headline ? fmt(t.profile.resumeOnFileWith, { headline }) : t.profile.resumeOnFile}
        </p>
      )}
      <input
        type="file"
        name="resume"
        accept="application/pdf"
        required
        disabled={pending}
        // Upload as soon as a file is picked, so it can't be lost by pressing the other form's button.
        onChange={(e) => e.currentTarget.files?.length && e.currentTarget.form?.requestSubmit()}
        className="block w-full text-sm file:me-4 file:rounded-md file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:text-blue-700"
      />
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && <p className="text-sm text-green-700">{t.profile.resumeRead}</p>}
      <button className="btn" disabled={pending}>
        {pending ? t.profile.reading : t.profile.upload}
      </button>
    </form>
  );
}
