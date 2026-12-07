import type { computeStats } from "./stats";

export type Stats = ReturnType<typeof computeStats>;
export type Insight = {
  kind: "pace" | "targeting" | "source" | "follow_up" | "interviews" | "positive";
  title: string;
  detail: string;
};

const pct = (r: number) => `${Math.round(r * 100)}%`;
const SOURCE_NAMES: Record<string, string> = {
  manual: "other sources", linkedin: "LinkedIn", company_site: "company websites", job_board: "job boards",
  referral: "referrals", recruiter: "recruiters", auto: "jobs found by JobPilot",
};

/**
 * Plain rules over the user's own numbers. Fast and free, so the dashboard can always show them;
 * Claude then turns these findings plus the raw stats into a short personal plan.
 */
export function ruleInsights(s: Stats, counts: { week: number }, dailyGoal: number): Insight[] {
  const out: Insight[] = [];

  const weekGoal = dailyGoal * 7;
  if (counts.week < weekGoal * 0.6) {
    out.push({
      kind: "pace",
      title: "You're behind your weekly pace",
      detail: `${counts.week} applications in the last 7 days against a goal of ${weekGoal}. Blocking 30 minutes a day for applying usually closes the gap.`,
    });
  } else if (counts.week >= weekGoal) {
    out.push({ kind: "positive", title: "You're on pace", detail: `${counts.week} applications in the last 7 days, at or above your goal of ${weekGoal}.` });
  }

  if (s.totalApplied >= 15 && s.responseRate !== null && s.responseRate < 0.1) {
    out.push({
      kind: "targeting",
      title: "Few employers are replying",
      detail: `Only ${pct(s.responseRate)} of your ${s.totalApplied} applications got any reply. That usually means the resume doesn't match the roles closely enough: tailor it to each title, or aim at roles one level closer to your experience.`,
    });
  }

  const sources = s.bySource.filter((r) => r.applied >= 5);
  const best = [...sources].sort((a, b) => (b.interviewRate ?? 0) - (a.interviewRate ?? 0))[0];
  if (best && (best.interviewRate ?? 0) > 0 && sources.length > 1) {
    out.push({
      kind: "source",
      title: `Your best channel: ${SOURCE_NAMES[best.name] ?? best.name}`,
      detail: `${pct(best.interviewRate!)} of applications through ${SOURCE_NAMES[best.name] ?? best.name} led to an interview. Put more of your time there.`,
    });
  }
  for (const r of s.bySource.filter((r) => r.applied >= 8 && r.responses === 0)) {
    out.push({
      kind: "source",
      title: `No replies from ${SOURCE_NAMES[r.name] ?? r.name}`,
      detail: `${r.applied} applications and no reply yet. Try a different channel, or reach out to someone at the company before applying.`,
    });
  }
  for (const r of s.byTitle.filter((r) => r.applied >= 8 && r.responses === 0)) {
    out.push({
      kind: "targeting",
      title: `"${r.name}" isn't getting replies`,
      detail: `${r.applied} applications for this title with no reply. Check that your resume headline and skills match what these postings ask for, or try a related title.`,
    });
  }

  if (s.stale.length >= 3) {
    out.push({
      kind: "follow_up",
      title: `${s.stale.length} applications have been silent for 2+ weeks`,
      detail: "A short follow-up to the recruiter or hiring manager gets a reply surprisingly often. Mark the rest as ghosted to keep your stats honest.",
    });
  }

  const interviews = s.funnel[2].count, offers = s.funnel[3].count;
  if (interviews >= 4 && offers === 0) {
    out.push({
      kind: "interviews",
      title: "Interviews aren't turning into offers yet",
      detail: `${interviews} applications reached the interview stage without an offer. Practice your answers out loud and ask for feedback after each rejection.`,
    });
  }

  return out;
}
