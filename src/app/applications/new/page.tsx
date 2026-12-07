import { createApplication } from "../actions";
import { ApplicationForm } from "../application-form";

export default function NewApplicationPage() {
  return (
    <div className="mx-auto max-w-2xl card">
      <h1 className="mb-1 text-2xl font-semibold">Add a job</h1>
      <p className="mb-6 text-sm text-slate-600">For jobs you found or applied to outside JobPilot.</p>
      <ApplicationForm action={createApplication} />
    </div>
  );
}
