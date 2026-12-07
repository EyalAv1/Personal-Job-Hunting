import { createApplication } from "../actions";
import { ApplicationForm } from "../application-form";
import { getDict } from "@/lib/i18n/server";

export default async function NewApplicationPage() {
  const { t } = await getDict();
  return (
    <div className="mx-auto max-w-2xl card">
      <h1 className="mb-1 text-2xl font-semibold">{t.applications.newTitle}</h1>
      <p className="mb-6 text-sm text-slate-600">{t.applications.newIntro}</p>
      <ApplicationForm action={createApplication} />
    </div>
  );
}
