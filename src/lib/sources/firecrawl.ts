import { htmlToText, type JobInput } from "./types";

/**
 * Job search through Firecrawl's Alexandria catalogue (provider "hirebase"): live postings read from
 * companies' own career sites, including Comeet, Workday and other boards we don't read directly.
 * Costs 2 Firecrawl credits per job returned, so keep `limit` small and run it once a day.
 */
type HirebaseJob = {
  _id: string;
  job_title: string;
  company_name?: string;
  application_link?: string;
  description?: string;
  location_raw?: string;
  location_type?: string;
  job_type?: string;
  date_posted?: string;
  expired?: boolean;
  recruiter_agency?: boolean;
  locations?: { city?: string | null; region?: string | null; country?: string | null }[];
  salary_range?: { min?: number | null; max?: number | null; currency?: string | null } | null;
};

/** Finds the first array of objects that look like Hirebase jobs, wherever the response nests it. */
function findJobs(body: unknown, depth = 0): HirebaseJob[] {
  if (depth > 5 || !body || typeof body !== "object") return [];
  if (Array.isArray(body)) {
    if (body.some((j) => j && typeof j === "object" && "job_title" in j)) return body as HirebaseJob[];
    for (const item of body) {
      const found = findJobs(item, depth + 1);
      if (found.length) return found;
    }
    return [];
  }
  for (const v of Object.values(body)) {
    const found = findJobs(v, depth + 1);
    if (found.length) return found;
  }
  return [];
}

type HirebaseOptions = Record<string, unknown>;

async function hirebaseSearch(options: HirebaseOptions): Promise<{ jobs: HirebaseJob[]; totalPages: number }> {
  const key = process.env.FIRECRAWL_API_KEY?.trim();
  if (!key) return { jobs: [], totalPages: 0 };
  const res = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ alexandria: { provider: "hirebase", capability: "jobs/search", options } }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} from Firecrawl: ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { data?: { alexandria?: { error?: unknown; data?: { total_pages?: number } }[] } };
  const call = body.data?.alexandria?.[0];
  if (call?.error) throw new Error(`Firecrawl hirebase: ${JSON.stringify(call.error).slice(0, 200)}`);
  return { jobs: findJobs(call ?? body), totalPages: Number(call?.data?.total_pages ?? 1) };
}

function toJobInput(j: HirebaseJob, country: string): JobInput {
  const loc = j.locations?.[0];
  const location = j.location_raw || [loc?.city, loc?.region, loc?.country].filter(Boolean).join(", ") || country;
  return {
    source: "firecrawl",
    external_id: j._id,
    company: j.company_name ?? "Unknown",
    title: j.job_title,
    location: location.toLowerCase().includes(country.toLowerCase()) ? location : `${location}, ${country}`,
    remote: j.location_type ? j.location_type === "Remote" : null,
    employment_type: j.job_type ?? null,
    url: j.application_link!,
    apply_url: j.application_link!,
    description: htmlToText(j.description),
    salary_min: j.salary_range?.min ?? null,
    salary_max: j.salary_range?.max ?? null,
    salary_currency: j.salary_range?.currency ?? null,
    posted_at: j.date_posted ?? null,
  };
}

const usable = (j: HirebaseJob) => !j.expired && Boolean(j.application_link);

/**
 * Hirebase title filters need every word of the title, so "Forward Deploy Engineer" misses
 * "Forward Deployed Engineer" and short forms like "FDE" match nothing. Search the spelled-out form too.
 */
const TITLE_ALIASES: Record<string, string[]> = {
  fde: ["Forward Deployed Engineer"],
  "forward deploy engineer": ["Forward Deployed Engineer"],
  "forward deployed engineer": ["Forward Deployed Engineer"],
  "full stack developer": ["Full Stack Developer", "Full Stack Engineer"],
  "backend developer": ["Backend Developer", "Backend Engineer"],
  "frontend developer": ["Frontend Developer", "Frontend Engineer"],
};
export function hirebaseTitles(title: string): string[] {
  const t = title.trim().toLowerCase();
  return TITLE_ALIASES[t] ?? [title.trim()];
}

export async function firecrawlJobSearch(title: string, country: string): Promise<JobInput[]> {
  const { jobs } = await hirebaseSearch({
    job_titles: hirebaseTitles(title),
    geo_locations: [{ country }],
    days_ago: Number(process.env.FIRECRAWL_DAYS ?? 3),
    limit: Number(process.env.FIRECRAWL_LIMIT ?? 25),
    hide_recruiting_agencies: "true",
    sort_by: "date_posted",
  });
  return jobs.filter(usable).map((j) => toJobInput(j, country));
}

/** Hirebase job levels worth showing to someone at this seniority (their level and one either side). */
const LEVELS: Record<string, string[]> = {
  intern: ["Entry-Level", "Junior / Associate"],
  junior: ["Entry-Level", "Junior / Associate", "Mid-Level"],
  mid: ["Junior / Associate", "Mid-Level", "Senior"],
  senior: ["Mid-Level", "Senior", "Principal / Staff / Lead"],
  lead: ["Senior", "Principal / Staff / Lead"],
};

/**
 * Every recent posting in a job category (Software Engineer Jobs by default) in the country, at the
 * user's level, whatever its title. Catches roles that title searches miss. Pages up to `max` jobs.
 */
export async function firecrawlCategorySearch(country: string, seniority: string | null, max: number): Promise<JobInput[]> {
  const categories = (process.env.FIRECRAWL_CATEGORIES ?? "Software Engineer Jobs").split(",").map((c) => c.trim()).filter(Boolean);
  const out: JobInput[] = [];
  const limit = Math.min(100, max);
  for (let page = 1; out.length < max; page++) {
    const { jobs, totalPages } = await hirebaseSearch({
      job_category: categories,
      geo_locations: [{ country }],
      ...(seniority && LEVELS[seniority] ? { experience_levels: LEVELS[seniority] } : {}),
      days_ago: Number(process.env.FIRECRAWL_CATEGORY_DAYS ?? 2),
      limit,
      page,
      hide_recruiting_agencies: "true",
      sort_by: "date_posted",
    });
    out.push(...jobs.filter(usable).map((j) => toJobInput(j, country)));
    if (jobs.length < limit || page >= totalPages) break;
  }
  return out.slice(0, max);
}
