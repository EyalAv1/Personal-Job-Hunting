import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { STATUSES, type Application } from "@/lib/statuses";
import { appliedCounts, safeTimeZone } from "@/lib/stats";
import { fmt, longDate } from "@/lib/i18n";
import { getDict } from "@/lib/i18n/server";
import { StatusSelect } from "./status-select";

export default async function ApplicationsPage() {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");

  const [{ data: profile }, { data: apps }, { locale, t }] = await Promise.all([
    supabase.from("profiles").select("onboarded_at, daily_goal, timezone").eq("id", user.id).single(),
    supabase.from("applications").select("*").order("updated_at", { ascending: false }),
    getDict(),
  ]);
  if (!profile?.onboarded_at) redirect("/onboarding");

  const applications = (apps ?? []) as Application[];
  const { today, month } = appliedCounts(applications, safeTimeZone(profile.timezone));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">{t.applications.title}</h1>
          <p className="text-sm text-slate-400">
            {t.applications.appliedToday} <bdi dir="ltr"><strong>{today}</strong> / {profile.daily_goal}</bdi> {t.applications.goal} ·{" "}
            {t.applications.thisMonth} <strong>{month}</strong> · {t.applications.totalTracked} <strong>{applications.length}</strong>
          </p>
        </div>
        <Link href="/applications/new" className="btn">{t.applications.addJob}</Link>
      </div>

      {applications.length === 0 ? (
        <div className="card text-center text-slate-400">
          {t.applications.empty}
        </div>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {STATUSES.map((s) => {
            const items = applications.filter((a) => a.status === s.id);
            return (
              <section key={s.id} className="w-72 shrink-0">
                <h2 className="mb-2 flex items-center justify-between text-sm font-semibold">
                  <span className={`rounded px-2 py-0.5 ${s.color}`}>{t.status[s.id]}</span>
                  <span className="text-slate-500">{items.length}</span>
                </h2>
                <div className="space-y-2">
                  {items.map((a) => (
                    <article key={a.id} className="rounded-md border border-white/10 bg-white/5 p-3 text-sm shadow-sm">
                      <Link href={`/applications/${a.id}`} className="font-medium hover:text-cyan-300">
                        {a.title}
                      </Link>
                      <p className="text-slate-400">{a.company}{a.location ? ` · ${a.location}` : ""}</p>
                      {a.applied_at && (
                        <p className="text-xs text-slate-500">
                          {fmt(t.applications.appliedOn, { date: longDate(a.applied_at, locale) })}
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
