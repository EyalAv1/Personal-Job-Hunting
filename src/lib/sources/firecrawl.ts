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

export async function firecrawlJobSearch(title: string, country: string): Promise<JobInput[]> {
  const key = process.env.FIRECRAWL_API_KEY?.trim();
  if (!key) return [];
  const res = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      alexandria: {
        provider: "hirebase",
        capability: "jobs/search",
        options: {
          job_titles: [title],
          geo_locations: [{ country }],
          days_ago: Number(process.env.FIRECRAWL_DAYS ?? 3),
          limit: Number(process.env.FIRECRAWL_LIMIT ?? 25),
          hide_recruiting_agencies: "true",
          sort_by: "date_posted",
        },
      },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} from Firecrawl: ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { data?: { alexandria?: { error?: unknown }[] } };
  const call = body.data?.alexandria?.[0];
  if (call?.error) throw new Error(`Firecrawl hirebase: ${JSON.stringify(call.error).slice(0, 200)}`);

  return findJobs(call ?? body)
    .filter((j) => !j.expired && j.application_link)
    .map((j) => {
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
    });
}
