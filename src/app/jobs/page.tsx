import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { JobActions, PreparedApplication } from "./job-actions";
import { WatchForm } from "./watch-form";

type Row = {
  score: number;
  reasons: string[];
  concerns: string[];
  status: "new" | "saved" | "applied" | "dismissed";
  scored_by: string;
  created_at: string;
  cover_letter: string | null;
  pitch: string | null;
  jobs: {
    id: string; company: string; title: string; location: string | null; remote: boolean | null; url: string;
    apply_url: string | null; salary_min: number | null; salary_max: number | null; salary_currency: string | null;
    posted_at: string | null; source: string;
  };
};

const TABS = [
  { id: "new", label: "New matches" },
  { id: "ready", label: "Ready to apply" },
  { id: "saved", label: "Saved" },
  { id: "applied", label: "Applied" },
] as const;

function scoreColor(s: number) {
  if (s >= 85) return "bg-green-100 text-green-800";
  if (s >= 70) return "bg-blue-100 text-blue-800";
  return "bg-slate-100 text-slate-700";
}

function money(n: number) {
  return n >= 1000 ? `${Math.round(n / 1000)}K` : String(n);
}

function ago(iso: string | null) {
  if (!iso) return null;
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

export default async function JobsPage({ searchParams }: PageProps<"/jobs">) {
  const { tab: tabParam } = await searchParams;
  const tab = TABS.find((t) => t.id === tabParam)?.id ?? "new";
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("onboarded_at, min_match_score").eq("id", user.id).single();
  if (!profile?.onboarded_at) redirect("/onboarding");

  let query = supabase
    .from("job_matches")
    .select("score, reasons, concerns, status, scored_by, created_at, cover_letter, pitch, jobs(id, company, title, location, remote, url, apply_url, salary_min, salary_max, salary_currency, posted_at, source)")
    .eq("status", tab === "ready" ? "new" : tab)
    .order("score", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(100);
  if (tab === "new") query = query.gte("score", profile.min_match_score);
  if (tab === "ready") query = query.not("prepared_at", "is", null);
  const [{ data }, { count: boardCount }] = await Promise.all([
    query,
    supabase.from("company_boards").select("id", { count: "exact", head: true }),
  ]);
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-semibold">Jobs for you</h1>
          <p className="text-sm text-slate-600">
            New jobs are checked every 15 minutes and scored against your profile. Showing matches of{" "}
            {profile.min_match_score}+ (<Link href="/onboarding" className="text-blue-700 hover:underline">change</Link>).
          </p>
        </div>

        <nav className="flex gap-2 text-sm">
          {TABS.map((t) => (
            <Link
              key={t.id}
              href={`/jobs?tab=${t.id}`}
              className={`rounded-md px-3 py-1.5 ${t.id === tab ? "bg-blue-600 text-white" : "bg-white text-slate-700 hover:bg-slate-100"}`}
            >
              {t.label}
            </Link>
          ))}
        </nav>

        {rows.length === 0 ? (
          <div className="card text-center text-slate-600">
            {tab === "ready"
              ? "No prepared applications yet. Press \"Prepare application\" on a match, or choose \"Prepare applications for me\" on your profile."
              : tab === "new"
              ? "No new matches yet. Jobs appear here after the next search run. Watching more companies on the right gives the search more to work with."
              : "Nothing here yet."}
          </div>
        ) : (
          rows.map((r) => {
            const j = r.jobs;
            return (
              <article key={j.id} className="card space-y-3 p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold">{j.title}</h2>
                    <p className="text-sm text-slate-600">
                      {j.company}
                      {j.location ? ` · ${j.location}` : ""}
                      {j.remote ? " · Remote" : ""}
                      {j.salary_min || j.salary_max
                        ? ` · ${[j.salary_min, j.salary_max].filter(Boolean).map((n) => money(n!)).join("–")} ${j.salary_currency ?? ""}`
                        : ""}
                    </p>
                    <p className="text-xs text-slate-500">
                      Posted {ago(j.posted_at) ?? "recently"} · found {ago(r.created_at)}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${scoreColor(r.score)}`} title={r.scored_by === "claude" ? "Scored by Claude" : "Quick score"}>
                    {r.score}% match
                  </span>
                </div>
                {(r.reasons.length > 0 || r.concerns.length > 0) && (
                  <ul className="space-y-1 text-sm">
                    {r.reasons.map((x) => <li key={x} className="text-slate-700">✓ {x}</li>)}
                    {r.concerns.map((x) => <li key={x} className="text-amber-800">! {x}</li>)}
                  </ul>
                )}
                {r.cover_letter && <PreparedApplication coverLetter={r.cover_letter} pitch={r.pitch} />}
                <JobActions jobId={j.id} url={j.apply_url ?? j.url} status={r.status} prepared={Boolean(r.cover_letter)} />
              </article>
            );
          })
        )}
      </div>

      <aside className="space-y-4">
        <div className="card p-5">
          <h2 className="font-semibold">Watch a company</h2>
          <p className="mb-3 text-sm text-slate-600">
            Paste the careers page of a company that uses Greenhouse, Lever or Ashby. We&apos;ll check it for new jobs
            every 15 minutes. {boardCount ? `${boardCount} companies watched so far.` : ""}
          </p>
          <WatchForm />
        </div>
      </aside>
    </div>
  );
}
