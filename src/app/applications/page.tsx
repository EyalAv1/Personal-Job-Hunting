import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { STATUSES, type Application } from "@/lib/statuses";
import { StatusSelect } from "./status-select";

export default async function ApplicationsPage() {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");

  const [{ data: profile }, { data: apps }] = await Promise.all([
    supabase.from("profiles").select("onboarded_at, daily_goal").eq("id", user.id).single(),
    supabase.from("applications").select("*").order("updated_at", { ascending: false }),
  ]);
  if (!profile?.onboarded_at) redirect("/onboarding");

  const applications = (apps ?? []) as Application[];
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const appliedSince = (d: Date) =>
    applications.filter((a) => a.applied_at && new Date(a.applied_at) >= d).length;
  const today = appliedSince(startOfDay);
  const month = appliedSince(startOfMonth);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Applications</h1>
          <p className="text-sm text-slate-600">
            Applied today: <strong>{today}</strong> / {profile.daily_goal} goal · This month:{" "}
            <strong>{month}</strong> · Total tracked: <strong>{applications.length}</strong>
          </p>
        </div>
        <Link href="/applications/new" className="btn">+ Add a job</Link>
      </div>

      {applications.length === 0 ? (
        <div className="card text-center text-slate-600">
          No applications yet. Add jobs you&apos;ve already applied to so your stats start from day one.
        </div>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {STATUSES.map((s) => {
            const items = applications.filter((a) => a.status === s.id);
            return (
              <section key={s.id} className="w-72 shrink-0">
                <h2 className="mb-2 flex items-center justify-between text-sm font-semibold">
                  <span className={`rounded px-2 py-0.5 ${s.color}`}>{s.label}</span>
                  <span className="text-slate-500">{items.length}</span>
                </h2>
                <div className="space-y-2">
                  {items.map((a) => (
                    <article key={a.id} className="rounded-md border border-slate-200 bg-white p-3 text-sm shadow-sm">
                      <Link href={`/applications/${a.id}`} className="font-medium hover:text-blue-700">
                        {a.title}
                      </Link>
                      <p className="text-slate-600">{a.company}{a.location ? ` · ${a.location}` : ""}</p>
                      {a.applied_at && (
                        <p className="text-xs text-slate-500">
                          Applied {new Date(a.applied_at).toLocaleDateString()}
                        </p>
                      )}
                      <div className="mt-2"><StatusSelect id={a.id} status={a.status} /></div>
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
