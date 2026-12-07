import { getJson, htmlToText, type JobInput } from "./types";

/**
 * Keyword search APIs. Both are optional: they run only when their keys are set.
 * Each query is one target job title shared by one or more users.
 */

type AdzunaResult = {
  id: string;
  title: string;
  description: string;
  redirect_url: string;
  created: string;
  company?: { display_name?: string };
  location?: { display_name?: string };
  salary_min?: number;
  salary_max?: number;
  contract_time?: string;
};

export async function adzunaSearch(title: string, country: string): Promise<JobInput[]> {
  const id = process.env.ADZUNA_APP_ID, key = process.env.ADZUNA_APP_KEY;
  if (!id || !key) return [];
  const params = new URLSearchParams({
    app_id: id,
    app_key: key,
    what: title,
    results_per_page: "50",
    max_days_old: "2",
    sort_by: "date",
  });
  const data = await getJson<{ results: AdzunaResult[] }>(
    `https://api.adzuna.com/v1/api/jobs/${country}/search/1?${params}`,
  );
  return data.results.map((r) => ({
    source: "adzuna",
    external_id: String(r.id),
    company: r.company?.display_name ?? "Unknown company",
    title: htmlToText(r.title, 300) ?? r.title,
    location: r.location?.display_name ?? null,
    remote: /remote/i.test(`${r.title} ${r.description}`) || null,
    employment_type: r.contract_time ?? null,
    url: r.redirect_url,
    apply_url: r.redirect_url,
    description: htmlToText(r.description), // Adzuna returns a snippet only
    salary_min: r.salary_min ?? null,
    salary_max: r.salary_max ?? null,
    salary_currency: null,
    posted_at: r.created ?? null,
  }));
}

type JSearchJob = {
  job_id: string;
  job_title: string;
  employer_name: string;
  job_apply_link: string;
  job_description?: string;
  job_location?: string | null;
  job_city?: string | null;
  job_country?: string | null;
  job_is_remote?: boolean;
  job_posted_at_datetime_utc?: string | null;
  job_min_salary?: number | null;
  job_max_salary?: number | null;
  job_salary_currency?: string | null;
  job_employment_type?: string | null;
};

/**
 * search-v2 wraps the job list with a pagination cursor (e.g. { data: { jobs, cursor } }),
 * while v1 returned { data: [...] }. Accept either: find the first array of job objects.
 */
function findJobs(body: unknown, depth = 0): JSearchJob[] {
  if (Array.isArray(body)) return body.filter((j): j is JSearchJob => Boolean(j && typeof j === "object" && "job_id" in j));
  if (!body || typeof body !== "object" || depth > 3) return [];
  for (const v of Object.values(body)) {
    const found = findJobs(v, depth + 1);
    if (found.length) return found;
  }
  return [];
}

const COUNTRY_NAMES: Record<string, string> = { il: "Israel", us: "United States", gb: "United Kingdom", de: "Germany" };

function withCountry(location: string | null, country: string | undefined): string | null {
  if (!country) return location;
  if (!location) return country;
  // Drop a wrong or short country code at the end ("Raanana, US"), then add the full name.
  const place = location.replace(/,\s*[A-Z]{2}$/, "");
  return place.toLowerCase().includes(country.toLowerCase()) ? place : `${place}, ${country}`;
}

export async function jsearchSearch(title: string, location: string | null): Promise<JobInput[]> {
  const key = process.env.JSEARCH_API_KEY?.trim();
  if (!key) return [];
  // Searches run once a day, so look back 3 days to never miss a posting between runs.
  const params = new URLSearchParams({ query: location ? `${title} in ${location}` : title, date_posted: "3days" });
  // Without a country JSearch defaults to the US. Most users are in Israel; override with JSEARCH_COUNTRY.
  const country = (process.env.JSEARCH_COUNTRY?.trim() || "il").toLowerCase();
  params.set("country", country);
  const countryName = COUNTRY_NAMES[country];
  const data = await getJson<unknown>(
    `https://api.openwebninja.com/jsearch/search-v2?${params}`,
    { headers: { "x-api-key": key } },
  );
  return findJobs(data).map((j) => ({
    source: "jsearch",
    external_id: j.job_id,
    company: j.employer_name,
    title: j.job_title,
    // search-v2 can report the country wrongly (Israeli cities as "US"), so prefer its location text.
    // Every result is in the searched country, so name it: users write "Israel", not "IL".
    location: withCountry(j.job_location || j.job_city || null, countryName),
    remote: j.job_is_remote ?? null,
    employment_type: j.job_employment_type ?? null,
    url: j.job_apply_link,
    apply_url: j.job_apply_link,
    description: htmlToText(j.job_description),
    salary_min: j.job_min_salary ?? null,
    salary_max: j.job_max_salary ?? null,
    salary_currency: j.job_salary_currency ?? null,
    posted_at: j.job_posted_at_datetime_utc ?? null,
  }));
}
