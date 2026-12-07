import { notFound, redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { STATUS_IDS, type Application, type ApplicationStatus } from "@/lib/statuses";
import { fmt, longDate } from "@/lib/i18n";
import { getDict } from "@/lib/i18n/server";
import { fmtRich } from "@/lib/i18n/rich";
import { deleteApplication, updateApplication } from "../actions";
import { ApplicationForm } from "../application-form";

export default async function ApplicationPage({ params }: PageProps<"/applications/[id]">) {
  const { id } = await params;
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");

  const [{ data: app }, { data: events }, { locale, t }] = await Promise.all([
    supabase.from("applications").select("*").eq("id", id).maybeSingle(),
    supabase.from("application_events").select("*").eq("application_id", id).order("created_at"),
    getDict(),
  ]);
  if (!app) notFound();

  const label = (s: string | null) =>
    s && (STATUS_IDS as string[]).includes(s) ? t.status[s as ApplicationStatus] : s ?? "";

  return (
    <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-3">
      <div className="card lg:col-span-2">
        <h1 className="mb-6 font-display text-2xl font-bold">{fmtRich(t.applications.at, { title: app.title, company: app.company })}</h1>
        <ApplicationForm action={updateApplication.bind(null, id)} app={app as Application} />
      </div>
      <aside className="space-y-6">
        <div className="card">
          <h2 className="mb-3 font-semibold">{t.applications.timeline}</h2>
          <ol className="space-y-2 text-sm">
            {(events ?? []).map((e) => (
              <li key={e.id}>
                <span className="text-slate-500">{longDate(e.created_at, locale)}</span>{" "}
                {e.from_status ? `${label(e.from_status)} ${locale === "he" ? "←" : "→"} ${label(e.to_status)}` : fmt(t.applications.addedAs, { status: label(e.to_status) })}
              </li>
            ))}
          </ol>
        </div>
        <form action={deleteApplication.bind(null, id)}>
          <button className="text-sm text-rose-400 hover:underline">{t.applications.delete}</button>
        </form>
      </aside>
    </div>
  );
}
