import type { computeStats } from "./stats";
import { fmt, type Dict } from "./i18n";
import { en } from "./i18n/en";

export type Stats = ReturnType<typeof computeStats>;
export type Insight = {
  kind: "pace" | "targeting" | "source" | "follow_up" | "interviews" | "positive";
  title: string;
  detail: string;
};

const pct = (r: number) => `${Math.round(r * 100)}%`;

/**
 * Plain rules over the user's own numbers. Fast and free, so the dashboard can always show them;
 * Claude then turns these findings plus the raw stats into a short personal plan.
 */
export function ruleInsights(s: Stats, counts: { week: number }, dailyGoal: number, t: Dict = en): Insight[] {
  const out: Insight[] = [];
  const i = t.insights;
  const sourceName = (n: string) => i.sourceNames[n as keyof typeof i.sourceNames] ?? n;

  const weekGoal = dailyGoal * 7;
  if (counts.week < weekGoal * 0.6) {
    out.push({ kind: "pace", title: i.behindTitle, detail: fmt(i.behindDetail, { week: counts.week, goal: weekGoal }) });
  } else if (counts.week >= weekGoal) {
    out.push({ kind: "positive", title: i.onPaceTitle, detail: fmt(i.onPaceDetail, { week: counts.week, goal: weekGoal }) });
  }

  if (s.totalApplied >= 15 && s.responseRate !== null && s.responseRate < 0.1) {
    out.push({
      kind: "targeting",
      title: i.fewRepliesTitle,
      detail: fmt(i.fewRepliesDetail, { rate: pct(s.responseRate), total: s.totalApplied }),
    });
  }

  const sources = s.bySource.filter((r) => r.applied >= 5);
  const best = [...sources].sort((a, b) => (b.interviewRate ?? 0) - (a.interviewRate ?? 0))[0];
  if (best && (best.interviewRate ?? 0) > 0 && sources.length > 1) {
    const source = sourceName(best.name);
    out.push({
      kind: "source",
      title: fmt(i.bestChannelTitle, { source }),
      detail: fmt(i.bestChannelDetail, { rate: pct(best.interviewRate!), source }),
    });
  }
  for (const r of s.bySource.filter((r) => r.applied >= 8 && r.responses === 0)) {
    out.push({
      kind: "source",
      title: fmt(i.noRepliesSourceTitle, { source: sourceName(r.name) }),
      detail: fmt(i.noRepliesSourceDetail, { n: r.applied }),
    });
  }
  for (const r of s.byTitle.filter((r) => r.applied >= 8 && r.responses === 0)) {
    out.push({
      kind: "targeting",
      title: fmt(i.titleNoRepliesTitle, { title: r.name }),
      detail: fmt(i.titleNoRepliesDetail, { n: r.applied }),
    });
  }

  if (s.stale.length >= 3) {
    out.push({ kind: "follow_up", title: fmt(i.staleTitle, { n: s.stale.length }), detail: i.staleDetail });
  }

  const interviews = s.funnel[2].count, offers = s.funnel[3].count;
  if (interviews >= 4 && offers === 0) {
    out.push({ kind: "interviews", title: i.interviewsTitle, detail: fmt(i.interviewsDetail, { n: interviews }) });
  }

  return out;
}
