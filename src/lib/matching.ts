/**
 * Fast rule-based pre-scoring. Runs for every (user, new job) pair, so it must be cheap.
 * Only jobs that pass here are sent to Claude for a proper fit assessment.
 */
import { dict, fmt, isLocale } from "./i18n";

/** Rule score a job needs before it is worth asking Claude about it. */
export const PREFILTER_THRESHOLD = 35;

export type MatchProfile = {
  id: string;
  target_titles: string[];
  skills: string[];
  seniority: string | null;
  years_experience: number | null;
  locations: string[];
  work_modes: string[];
  willing_to_relocate: boolean;
  excluded_companies: string[];
  preferred_companies: string[];
  min_match_score: number;
  /** UI language; reasons are written in it. */
  language?: string | null;
};

export type MatchJob = {
  id: string;
  company: string;
  title: string;
  location: string | null;
  remote: boolean | null;
  description: string | null;
};

const STOP = new Set(["and", "or", "the", "of", "for", "a", "an", "to", "in", "at", "with", "&", "-", "/", "i", "ii", "iii"]);
const SENIORITY_WORDS = ["intern", "junior", "jr", "mid", "senior", "sr", "lead", "staff", "principal", "head", "manager", "director", "vp", "chief"];
const SYNONYMS: Record<string, string> = {
  developer: "engineer", dev: "engineer", programmer: "engineer", swe: "engineer",
  frontend: "front", backend: "back", fullstack: "full", "full-stack": "full",
  sr: "senior", jr: "junior", mgr: "manager",
};

export function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/front[- ]?end/g, "frontend")
    .replace(/back[- ]?end/g, "backend")
    .replace(/full[- ]?stack/g, "fullstack")
    .split(/[^a-z0-9+#.]+/)
    .map((t) => t.replace(/\.$/, ""))
    .filter((t) => t && !STOP.has(t))
    .map((t) => SYNONYMS[t] ?? t)
    // Light stemming so "solutions" matches "solution" and "engineers" matches "engineer".
    .map((t) => (t.length > 4 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t));
}

const norm = (s: string) => s.trim().toLowerCase();

/** 0..1: how well the job title matches the closest target title, ignoring seniority words. */
export function titleSimilarity(jobTitle: string, targets: string[]): number {
  const jt = new Set(tokens(jobTitle).filter((t) => !SENIORITY_WORDS.includes(t)));
  if (jt.size === 0) return 0;
  let best = 0;
  for (const target of targets) {
    const tt = tokens(target).filter((t) => !SENIORITY_WORDS.includes(t));
    if (tt.length === 0) continue;
    const hit = tt.filter((t) => jt.has(t)).length;
    // Recall of the target's words matters most; penalise very long, unrelated titles a little.
    const score = (hit / tt.length) * 0.8 + (hit / Math.max(jt.size, tt.length)) * 0.2;
    best = Math.max(best, score);
  }
  return best;
}

function seniorityOf(title: string): number | null {
  const t = tokens(title);
  if (t.some((w) => ["intern"].includes(w))) return 0;
  if (t.some((w) => ["junior"].includes(w))) return 1;
  if (t.some((w) => ["senior"].includes(w))) return 3;
  if (t.some((w) => ["lead", "staff"].includes(w))) return 4;
  if (t.some((w) => ["principal", "head", "manager"].includes(w))) return 5;
  if (t.some((w) => ["director", "vp", "chief"].includes(w))) return 6;
  return null;
}
const PROFILE_LEVEL: Record<string, number> = { intern: 0, junior: 1, mid: 2, senior: 3, lead: 4, manager: 5, director: 6, executive: 7 };

/** City names for countries, so a job in "Herzliya" counts for a user who wrote "Israel". */
const COUNTRY_PLACES: Record<string, RegExp> = {
  // No bare "IL": in job locations it is usually Illinois.
  israel: /israel|tel[- ]?aviv|herzliy?a|haifa|jerusalem|petah|petach|ramat[- ]gan|ra'?anana|netanya|rehovot|hod hasharon|kfar[- ]saba|be'?er[- ]?sheva|yokne'?am|caesarea|or yehuda|rosh ha'?ayin|airport city|bnei brak|holon|modi'?in|givatayim|kiryat|ashdod|ashkelon|rishon le|ness? ziona|\blod\b|yavne|yehud|ramat hasharon|bat[- ]yam|be'?er ya'?akov|beit shemesh|beit she'?an|karmiel|afula|nazareth|tiberias|kinneret|migdal ha'?emek|rosh pin|tirat (ha)?carmel|eilat|\btlv\b|^il office|center district|central district|ישראל|תל[- ]אביב|הרצליה|חיפה|ירושלים|פתח[- ]תקווה|רעננה|נתניה|רחובות|כפר[- ]סבא|חולון|ראשון לציון|באר[- ]שבע|רמת[- ]גן|הוד השרון|ראש העין/i,
};
/** Whether a location (a job's or a user's) is in Israel. */
export const inIsrael = (location: string | null) => COUNTRY_PLACES.israel.test(location ?? "");
const inCountry = (country: string, loc: string) => COUNTRY_PLACES[country]?.test(loc) ?? false;

/** Locations that don't rule Israel out. */
const VAGUE_PLACE = /remote|anywhere|worldwide|global|\bemea\b|middle east|^(hybrid|on-?site)$/i;

/**
 * Whether a job is on-site or hybrid outside Israel while the user searches in Israel. Such jobs never turned
 * into a strong match, so they aren't sent to Claude, even for a user who is willing to relocate: to search
 * abroad, a user adds that place to their locations. Users with no location in Israel are not affected.
 */
function abroadOnSite(p: MatchProfile, job: MatchJob, localJob: boolean) {
  const loc = job.location?.trim();
  if (!loc || localJob || job.remote === true || VAGUE_PLACE.test(loc)) return false;
  return p.locations.some(inIsrael) && !inIsrael(loc);
}

export type RuleResult = {
  score: number;
  reasons: string[];
  concerns: string[];
  excluded: boolean;
  /** On-site or hybrid outside the country the user searches in: keep it out of Claude's scoring. */
  abroad: boolean;
};

export function ruleScore(p: MatchProfile, job: MatchJob): RuleResult {
  const reasons: string[] = [];
  const concerns: string[] = [];
  const company = norm(job.company);
  const m = dict(isLocale(p.language) ? p.language : "en").match;

  if (p.excluded_companies.some((c) => norm(c) && company.includes(norm(c)))) {
    return { score: 0, reasons, concerns: [m.skipList], excluded: true, abroad: false };
  }

  const title = titleSimilarity(job.title, p.target_titles);
  let score = title * 60;
  if (title >= 0.75) reasons.push(m.titleMatches);
  else if (title < 0.4) concerns.push(m.titleDiffers);

  // Skills mentioned in the posting
  const text = `${job.title}\n${job.description ?? ""}`.toLowerCase();
  const skills = p.skills.filter((s) => s.trim().length > 1);
  if (skills.length) {
    const found = skills.filter((s) => {
      const k = s.toLowerCase().trim();
      return new RegExp(`(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(text);
    });
    score += Math.min(1, found.length / Math.min(6, skills.length)) * 25;
    if (found.length) reasons.push(fmt(m.skills, { skills: found.slice(0, 5).join(", ") }));
  } else {
    score += 10;
  }

  // Seniority
  const jobLevel = seniorityOf(job.title);
  const myLevel = p.seniority ? PROFILE_LEVEL[p.seniority] : null;
  if (jobLevel !== null && myLevel != null) {
    const gap = jobLevel - myLevel;
    if (Math.abs(gap) <= 1) score += 10;
    else {
      score -= 10 * (Math.abs(gap) - 1);
      concerns.push(gap > 0 ? m.moreSenior : m.moreJunior);
    }
  } else {
    score += 5;
  }

  // Location and work mode
  const loc = (job.location ?? "").toLowerCase();
  const wantsRemote = p.work_modes.includes("remote");
  const localJob = p.locations.some((l) => norm(l) && (loc.includes(norm(l)) || inCountry(norm(l), loc)));
  const locationOk =
    p.locations.length === 0 ||
    localJob ||
    (job.remote === true && wantsRemote) ||
    p.willing_to_relocate;
  // A job where the user wants to work matters a lot, so it reaches Claude even with a looser title.
  const abroad = abroadOnSite(p, job, localJob);
  if (localJob) score += 15;
  else if (locationOk && !abroad) score += 5;
  else if (loc) {
    score -= 15;
    concerns.push(fmt(m.location, { location: job.location ?? "" }));
  }
  if (job.remote === true && wantsRemote) reasons.push(m.remote);

  if (p.preferred_companies.some((c) => norm(c) && company.includes(norm(c)))) {
    score += 10;
    reasons.push(m.dream);
  }

  // Without Claude's check, a good title alone must not show a job abroad as a match.
  if (abroad) score = Math.min(score, PREFILTER_THRESHOLD - 1);

  return { score: Math.max(0, Math.min(100, Math.round(score))), reasons, concerns, excluded: false, abroad };
}
