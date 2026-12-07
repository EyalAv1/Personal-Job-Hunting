import type { Application, ApplicationStatus } from "./statuses";

export type StatusEvent = {
  application_id: string;
  from_status: ApplicationStatus | null;
  to_status: ApplicationStatus;
  created_at: string;
};

/** Ordered positive stages. Reaching a later stage implies the earlier ones. */
export const FUNNEL = ["applied", "screening", "interview", "offer"] as const;
type FunnelStage = (typeof FUNNEL)[number];

const DAY_MS = 86_400_000;

/** YYYY-MM-DD for a date in the given IANA time zone. */
export function dayKey(date: Date | string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(date));
}

export function safeTimeZone(tz: string | null | undefined): string {
  try {
    if (tz) {
      new Intl.DateTimeFormat("en", { timeZone: tz });
      return tz;
    }
  } catch {}
  return "UTC";
}

/** Counts of applications sent today, in the last 7 days, and this calendar month. */
export function appliedCounts(apps: Application[], timeZone: string, now = new Date()) {
  const today = dayKey(now, timeZone);
  const month = today.slice(0, 7);
  const weekKeys = new Set(
    Array.from({ length: 7 }, (_, i) => dayKey(new Date(now.getTime() - i * DAY_MS), timeZone)),
  );
  let t = 0, w = 0, m = 0;
  for (const a of apps) {
    if (!a.applied_at) continue;
    const k = dayKey(a.applied_at, timeZone);
    if (k === today) t++;
    if (weekKeys.has(k)) w++;
    if (k.startsWith(month)) m++;
  }
  return { today: t, week: w, month: m };
}

/** Applications per day for the last `days` days (oldest first), in the user's time zone. */
export function dailySeries(apps: Application[], timeZone: string, days = 30, now = new Date()) {
  const counts = new Map<string, number>();
  for (const a of apps) {
    if (!a.applied_at) continue;
    const k = dayKey(a.applied_at, timeZone);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return Array.from({ length: days }, (_, i) => {
    const k = dayKey(new Date(now.getTime() - (days - 1 - i) * DAY_MS), timeZone);
    return { day: k, count: counts.get(k) ?? 0 };
  });
}

type Journey = {
  app: Application;
  applied: boolean;
  /** First time each status was entered. */
  entered: Partial<Record<ApplicationStatus, number>>;
  furthest: number; // index into FUNNEL, -1 if never applied
  responded: boolean;
  firstResponseAt: number | null;
};

function journeys(apps: Application[], events: StatusEvent[]): Journey[] {
  const byApp = new Map<string, StatusEvent[]>();
  for (const e of events) {
    const list = byApp.get(e.application_id) ?? [];
    list.push(e);
    byApp.set(e.application_id, list);
  }

  return apps.map((app) => {
    const entered: Journey["entered"] = {};
    const evs = (byApp.get(app.id) ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at));
    for (const e of evs) {
      entered[e.to_status] ??= new Date(e.created_at).getTime();
    }
    if (app.applied_at) entered.applied = new Date(app.applied_at).getTime();
    entered[app.status] ??= new Date(app.updated_at).getTime();

    let furthest = -1;
    FUNNEL.forEach((s, i) => {
      if (entered[s] !== undefined) furthest = i;
    });
    const applied = furthest >= 0 || app.status !== "saved";
    if (applied && furthest < 0) furthest = 0;

    // A response is any reply from the employer: moving forward, or a rejection.
    const responseTimes = (["screening", "interview", "offer", "rejected"] as const)
      .map((s) => entered[s])
      .filter((t): t is number => t !== undefined);
    const firstResponseAt = responseTimes.length ? Math.min(...responseTimes) : null;

    return { app, applied, entered, furthest, responded: firstResponseAt !== null || furthest >= 1, firstResponseAt };
  });
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const rate = (n: number, d: number) => (d ? n / d : null);

export type GroupRow = { name: string; applied: number; responses: number; interviews: number; responseRate: number | null; interviewRate: number | null };

function groupBy(js: Journey[], key: (j: Journey) => string, limit = 8): GroupRow[] {
  const groups = new Map<string, Journey[]>();
  for (const j of js) {
    if (!j.applied) continue;
    const k = key(j);
    groups.set(k, [...(groups.get(k) ?? []), j]);
  }
  return [...groups.entries()]
    .map(([name, list]) => {
      const responses = list.filter((j) => j.responded).length;
      const interviews = list.filter((j) => j.furthest >= 2).length;
      return {
        name,
        applied: list.length,
        responses,
        interviews,
        responseRate: rate(responses, list.length),
        interviewRate: rate(interviews, list.length),
      };
    })
    .sort((a, b) => b.applied - a.applied || b.interviews - a.interviews)
    .slice(0, limit);
}

export function computeStats(apps: Application[], events: StatusEvent[], now = new Date()) {
  const js = journeys(apps, events);
  const applied = js.filter((j) => j.applied);

  const funnel = FUNNEL.map((stage, i) => ({
    stage: stage as FunnelStage,
    count: applied.filter((j) => j.furthest >= i).length,
  }));

  const responses = applied.filter((j) => j.responded).length;
  const rejected = applied.filter((j) => j.entered.rejected !== undefined).length;

  const daysBetween = (from: ApplicationStatus, to: ApplicationStatus) =>
    avg(
      applied
        .map((j) => (j.entered[from] !== undefined && j.entered[to] !== undefined ? (j.entered[to]! - j.entered[from]!) / DAY_MS : null))
        .filter((d): d is number => d !== null && d >= 0),
    );

  const firstResponseDays = avg(
    applied
      .filter((j) => j.firstResponseAt !== null && j.entered.applied !== undefined)
      .map((j) => (j.firstResponseAt! - j.entered.applied!) / DAY_MS)
      .filter((d) => d >= 0),
  );

  // Applied 14+ days ago and still waiting: candidates to follow up or mark as ghosted.
  const stale = applied
    .filter((j) => j.app.status === "applied" && j.entered.applied !== undefined && now.getTime() - j.entered.applied > 14 * DAY_MS)
    .map((j) => ({ id: j.app.id, title: j.app.title, company: j.app.company, days: Math.floor((now.getTime() - j.entered.applied!) / DAY_MS) }))
    .sort((a, b) => b.days - a.days);

  const active = apps.filter((a) => ["applied", "screening", "interview", "offer"].includes(a.status)).length;

  return {
    totalApplied: applied.length,
    active,
    responses,
    rejected,
    responseRate: rate(responses, applied.length),
    interviewRate: rate(funnel[2].count, applied.length),
    offerRate: rate(funnel[3].count, applied.length),
    funnel,
    timing: {
      firstResponse: firstResponseDays,
      appliedToScreening: daysBetween("applied", "screening"),
      screeningToInterview: daysBetween("screening", "interview"),
      interviewToOffer: daysBetween("interview", "offer"),
    },
    bySource: groupBy(js, (j) => j.app.source),
    byTitle: groupBy(js, (j) => j.app.title.trim().toLowerCase()),
    stale,
  };
}
