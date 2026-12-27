import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { JobActions, PreparedApplication } from "./job-actions";
import { WatchForm } from "./watch-form";
import { LearnPlan } from "./learn-plan";
import { fmt, shortDate, type Dict } from "@/lib/i18n";
import { NEAR_MISS_RANGE, type StoredSkillPlan } from "@/lib/skill-gaps";
import { getDict } from "@/lib/i18n/server";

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

const TABS = ["new", "learn", "ready", "saved", "applied"] as const;

function scoreColor(s: number) {
  if (s >= 85) return "bg-emerald-400/15 text-emerald-300";
  if (s >= 70) return "bg-cyan-400/15 text-cyan-300";
  return "bg-white/10 text-slate-300";
}

function money(n: number) {
  return n >= 1000 ? `${Math.round(n / 1000)}K` : String(n);
}

function ago(iso: string | null, t: Dict) {
  if (!iso) return null;
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? t.jobs.today : days === 1 ? t.jobs.yesterday : fmt(t.jobs.daysAgo, { n: days });
}

export default async function JobsPage({ searchParams }: PageProps<"/jobs">) {
  const { tab: tabParam, all } = await searchParams;
  const showAll = all === "1";
  const tab = TABS.find((id) => id === tabParam) ?? "new";
  const { t, locale } = await getDict();
  const tj = t.jobs;
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("onboarded_at, min_match_score, timezone, skill_gaps, skill_gaps_at").eq("id", user.id).single();
  if (!profile?.onboarded_at) redirect("/onboarding");

  const min = profile.min_match_score;
  let query = supabase
    .from("job_matches")
    .select("score, reasons, concerns, status, scored_by, created_at, cover_letter, pitch, jobs(id, company, title, location, remote, url, apply_url, salary_min, salary_max, salary_currency, posted_at, source)")
    .eq("status", tab === "ready" || tab === "learn" ? "new" : tab)
    .order("score", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(100);
  if (tab === "new" && !showAll) query = query.gte("score", profile.min_match_score);
  if (tab === "learn") query = query.eq("scored_by", "claude").gte("score", min - NEAR_MISS_RANGE).lt("score", min);
  if (tab === "ready") query = query.not("prepared_at", "is", null);
  const [{ data }, { count: boardCount }, { count: hidden }, { count: nearMiss }] = await Promise.all([
    query,
    supabase.from("company_boards").select("id", { count: "exact", head: true }).eq("enabled", true),
    tab === "new" && !showAll
      ? supabase.from("job_matches").select("job_id", { count: "exact", head: true }).eq("status", "new").lt("score", profile.min_match_score)
      : Promise.resolve({ count: 0 }),
    tab === "new"
      ? supabase.from("job_matches").select("job_id", { count: "exact", head: true }).eq("status", "new").eq("scored_by", "claude").gte("score", min - NEAR_MISS_RANGE).lt("score", min)
      : Promise.resolve({ count: 0 }),
  ]);
  const plan = profile.skill_gaps as StoredSkillPlan | null;
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      <div className="min-w-0 space-y-4">
        <div>
          <h1 className="font-display text-2xl font-bold">{tj.title}</h1>
          <p className="text-sm text-slate-400">
            {fmt(tj.intro, { n: profile.min_match_score })} (
            <Link href="/onboarding" className="text-cyan-300 hover:underline">{tj.change}</Link>).
          </p>
        </div>

        <nav className="flex flex-wrap gap-2 text-sm">
          {TABS.map((id) => (
            <Link
              key={id}
              href={`/jobs?tab=${id}`}
              className={`rounded-full px-4 py-1.5 ${id === tab ? "bg-gradient-to-r from-cyan-400 to-violet-400 font-semibold text-on-accent shadow-lg shadow-cyan-500/20" : "border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"}`}
            >
              {tj.tabs[id]}
            </Link>
          ))}
        </nav>

        {tab === "new" && (showAll || (hidden ?? 0) > 0) && (
          <p className="text-sm text-slate-400">
            {showAll ? (
              <Link href="/jobs?tab=new" className="text-cyan-300 hover:underline">
                {fmt(tj.showMatchesOnly, { min: profile.min_match_score })}
              </Link>
            ) : (
              <>
                {fmt(tj.hiddenBelow, { n: hidden ?? 0, min: profile.min_match_score })}{" "}
                <Link href="/jobs?tab=new&all=1" className="text-cyan-300 hover:underline">{tj.showAll}</Link>
              </>
            )}
          </p>
        )}

        {tab === "new" && (nearMiss ?? 0) > 0 && (
          <p className="text-sm text-slate-400">
            {fmt(tj.learnNearMissNote, { n: nearMiss ?? 0 })}{" "}
            <Link href="/jobs?tab=learn" className="text-cyan-300 hover:underline">{tj.learnSeePlan}</Link>
          </p>
        )}

        {tab === "learn" && (
          <LearnPlan
            plan={plan}
            writtenAt={profile.skill_gaps_at ? shortDate(profile.skill_gaps_at, locale, profile.timezone) : null}
            intro={rows.length ? fmt(tj.learnIntro, { n: rows.length, from: Math.min(...rows.map((r) => r.score)), to: Math.max(...rows.map((r) => r.score)), min }) : null}
          />
        )}

        {rows.length === 0 ? (
          <div className="card text-center text-slate-400">
            {tab === "ready"
              ? tj.emptyReady
              : tab === "new"
              ? tj.emptyNew
              : tj.emptyOther}
          </div>
        ) : (
          rows.map((r) => {
            const j = r.jobs;
            return (
              <article key={j.id} className="card space-y-3 p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold" dir="auto">{j.title}</h2>
                    <p className="text-sm text-slate-400">
                      {j.company}
                      {j.location ? ` · ${j.location}` : ""}
                      {j.remote ? ` · ${tj.remote}` : ""}
                      {j.salary_min || j.salary_max
                        ? ` · ${[j.salary_min, j.salary_max].filter(Boolean).map((n) => money(n!)).join("–")} ${j.salary_currency ?? ""}`
                        : ""}
                    </p>
                    <p className="text-xs text-slate-500">
                      {fmt(tj.posted, { when: ago(j.posted_at, t) ?? tj.recently })} · {fmt(tj.found, { when: ago(r.created_at, t)! })}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${scoreColor(r.score)}`} title={r.scored_by === "claude" ? tj.scoredByClaude : tj.quickScore}>
                    {fmt(tj.match, { n: r.score })}
                  </span>
                </div>
                {(r.reasons.length > 0 || r.concerns.length > 0) && (
                  <ul className="space-y-1 text-sm">
                    {r.reasons.map((x) => <li key={x} className="text-slate-300" dir="auto">✓ {x}</li>)}
                    {r.concerns.map((x) => <li key={x} className="text-amber-300" dir="auto">! {x}</li>)}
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
          <h2 className="font-semibold">{tj.watchTitle}</h2>
          <p className="mb-3 text-sm text-slate-400">
            {tj.watchIntro} {boardCount ? fmt(tj.watchedSoFar, { n: boardCount }) : ""}
          </p>
          <WatchForm />
        </div>
      </aside>
    </div>
  );
}
