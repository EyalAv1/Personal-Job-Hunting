import { notFound, redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { STATUSES, type Application } from "@/lib/statuses";
import { deleteApplication, updateApplication } from "../actions";
import { ApplicationForm } from "../application-form";

export default async function ApplicationPage({ params }: PageProps<"/applications/[id]">) {
  const { id } = await params;
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");

  const [{ data: app }, { data: events }] = await Promise.all([
    supabase.from("applications").select("*").eq("id", id).maybeSingle(),
    supabase.from("application_events").select("*").eq("application_id", id).order("created_at"),
  ]);
  if (!app) notFound();

  const label = (s: string | null) => STATUSES.find((x) => x.id === s)?.label ?? s;

  return (
    <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-3">
      <div className="card lg:col-span-2">
        <h1 className="mb-6 text-2xl font-semibold">{app.title} at {app.company}</h1>
        <ApplicationForm action={updateApplication.bind(null, id)} app={app as Application} />
      </div>
      <aside className="space-y-6">
        <div className="card">
          <h2 className="mb-3 font-semibold">Timeline</h2>
          <ol className="space-y-2 text-sm">
            {(events ?? []).map((e) => (
              <li key={e.id}>
                <span className="text-slate-500">{new Date(e.created_at).toLocaleDateString()}</span>{" "}
                {e.from_status ? `${label(e.from_status)} → ${label(e.to_status)}` : `Added as ${label(e.to_status)}`}
              </li>
            ))}
          </ol>
        </div>
        <form action={deleteApplication.bind(null, id)}>
          <button className="text-sm text-red-600 hover:underline">Delete this application</button>
        </form>
      </aside>
    </div>
  );
}
