import { getJson, htmlToText, type JobInput } from "./types";

export type Provider = "greenhouse" | "lever" | "ashby" | "smartrecruiters" | "workable" | "comeet";
export type Board = { provider: Provider; slug: string; company_name: string };

/** Recognises a careers page link and returns the ATS board it belongs to. */
export function parseBoardUrl(input: string): { provider: Provider; slug: string } | null {
  let url: URL;
  try {
    url = new URL(input.trim().startsWith("http") ? input.trim() : `https://${input.trim()}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const first = url.pathname.split("/").filter(Boolean)[0];
  if (/(^|\.)greenhouse\.io$/.test(host)) {
    const slug = url.searchParams.get("for") ?? first;
    return slug && slug !== "embed" ? { provider: "greenhouse", slug } : null;
  }
  if (/(^|\.)lever\.co$/.test(host) && first) return { provider: "lever", slug: first };
  if (/(^|\.)ashbyhq\.com$/.test(host) && first) return { provider: "ashby", slug: first };
  if (/(^|\.)smartrecruiters\.com$/.test(host) && first) return { provider: "smartrecruiters", slug: first };
  if (/(^|\.)workable\.com$/.test(host)) {
    // apply.workable.com/<slug>/ or <slug>.workable.com
    const sub = host.split(".")[0];
    const slug = host.startsWith("apply.") || host === "workable.com" ? first : sub;
    return slug ? { provider: "workable", slug } : null;
  }
  if (/(^|\.)comeet\.(com|co)$/.test(host)) {
    // www.comeet.com/jobs/<company>/<uid>[/<position>/<uid>]; the board slug keeps both parts.
    const parts = url.pathname.split("/").filter(Boolean);
    return parts[0] === "jobs" && parts[1] && parts[2] ? { provider: "comeet", slug: `${parts[1]}/${parts[2]}` } : null;
  }
  return null;
}

type GreenhouseResponse = {
  jobs: { id: number; title: string; updated_at: string; absolute_url: string; location?: { name?: string }; content?: string }[];
};

async function greenhouse(b: Board): Promise<JobInput[]> {
  const data = await getJson<GreenhouseResponse>(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(b.slug)}/jobs?content=true`,
  );
  return data.jobs.map((j) => ({
    source: "greenhouse",
    external_id: `${b.slug}:${j.id}`,
    company: b.company_name,
    title: j.title,
    location: j.location?.name ?? null,
    remote: j.location?.name ? /remote/i.test(j.location.name) : null,
    employment_type: null,
    url: j.absolute_url,
    apply_url: j.absolute_url,
    description: htmlToText(j.content),
    salary_min: null,
    salary_max: null,
    salary_currency: null,
    posted_at: j.updated_at ?? null,
  }));
}

type LeverPosting = {
  id: string;
  text: string;
  hostedUrl: string;
  applyUrl?: string;
  createdAt?: number;
  workplaceType?: string;
  categories?: { location?: string; commitment?: string };
  descriptionPlain?: string;
  lists?: { text: string; content: string }[];
  additionalPlain?: string;
  salaryRange?: { min?: number; max?: number; currency?: string };
};

async function lever(b: Board): Promise<JobInput[]> {
  const out: JobInput[] = [];
  for (let skip = 0; skip < 2000; skip += 100) {
    const page = await getJson<LeverPosting[]>(
      `https://api.lever.co/v0/postings/${encodeURIComponent(b.slug)}?mode=json&skip=${skip}&limit=100`,
    );
    for (const p of page) {
      const lists = (p.lists ?? []).map((l) => `${l.text}\n${htmlToText(l.content) ?? ""}`).join("\n\n");
      out.push({
        source: "lever",
        external_id: p.id,
        company: b.company_name,
        title: p.text,
        location: p.categories?.location ?? null,
        // "hybrid" still needs you near the office, so it is not remote.
        remote: p.workplaceType && p.workplaceType !== "unspecified" ? p.workplaceType === "remote" : null,
        employment_type: p.categories?.commitment ?? null,
        url: p.hostedUrl,
        apply_url: p.applyUrl ?? p.hostedUrl,
        description: htmlToText([p.descriptionPlain, lists, p.additionalPlain].filter(Boolean).join("\n\n")),
        salary_min: p.salaryRange?.min ?? null,
        salary_max: p.salaryRange?.max ?? null,
        salary_currency: p.salaryRange?.currency ?? null,
        posted_at: p.createdAt ? new Date(p.createdAt).toISOString() : null,
      });
    }
    if (page.length < 100) break;
  }
  return out;
}

type AshbyComponent = { compensationType: string; currencyCode: string | null; minValue: number | null; maxValue: number | null };
type AshbyJob = {
  id?: string;
  title: string;
  location?: string;
  isListed?: boolean;
  isRemote?: boolean;
  workplaceType?: string;
  employmentType?: string;
  publishedAt?: string;
  jobUrl: string;
  applyUrl?: string;
  descriptionPlain?: string;
  compensation?: { summaryComponents?: AshbyComponent[] };
};

async function ashby(b: Board): Promise<JobInput[]> {
  const data = await getJson<{ jobs: AshbyJob[]; compensation?: { summaryComponents?: AshbyComponent[] } }>(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(b.slug)}?includeCompensation=true`,
  );
  return data.jobs
    .filter((j) => j.isListed !== false)
    .map((j) => {
      const salary = j.compensation?.summaryComponents?.find((c) => c.compensationType === "Salary");
      return {
        source: "ashby",
        external_id: j.id ?? j.jobUrl,
        company: b.company_name,
        title: j.title,
        location: j.location ?? null,
        remote: j.workplaceType ? j.workplaceType === "Remote" : (j.isRemote ?? null),
        employment_type: j.employmentType ?? null,
        url: j.jobUrl,
        apply_url: j.applyUrl ?? j.jobUrl,
        description: htmlToText(j.descriptionPlain),
        salary_min: salary?.minValue ?? null,
        salary_max: salary?.maxValue ?? null,
        salary_currency: salary?.currencyCode ?? null,
        posted_at: j.publishedAt ?? null,
      };
    });
}

type SRPosting = {
  id: string;
  name: string;
  releasedDate?: string;
  location?: { city?: string; region?: string; country?: string; remote?: boolean; fullLocation?: string };
  typeOfEmployment?: { label?: string };
};
type SRDetail = { jobAd?: { sections?: Record<string, { text?: string } | undefined> } };

/** Countries whose postings get a full description (one extra request each); others are title-only. */
const SR_DETAIL_COUNTRIES = new Set(["il"]);

async function smartrecruiters(b: Board): Promise<JobInput[]> {
  const base = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(b.slug)}/postings`;
  const postings: SRPosting[] = [];
  for (let offset = 0; offset < 2000; offset += 100) {
    const page = await getJson<{ content: SRPosting[]; totalFound: number }>(`${base}?limit=100&offset=${offset}`);
    postings.push(...page.content);
    if (postings.length >= page.totalFound || page.content.length < 100) break;
  }
  const out: JobInput[] = [];
  for (const p of postings) {
    const l = p.location ?? {};
    let description: string | null = null;
    if (l.country && SR_DETAIL_COUNTRIES.has(l.country.toLowerCase())) {
      try {
        const d = await getJson<SRDetail>(`${base}/${encodeURIComponent(p.id)}`);
        description = htmlToText(Object.values(d.jobAd?.sections ?? {}).map((x) => x?.text ?? "").join("\n\n"));
      } catch {
        // Keep the posting without a description.
      }
    }
    const url = `https://jobs.smartrecruiters.com/${encodeURIComponent(b.slug)}/${encodeURIComponent(p.id)}`;
    out.push({
      source: "smartrecruiters",
      external_id: `${b.slug}:${p.id}`,
      company: b.company_name,
      title: p.name,
      location: (l.fullLocation ?? "").replace(/(,\s*)+,/g, ",").trim() || [l.city, l.region, countryName(l.country)].filter(Boolean).join(", ") || null,
      remote: l.remote ?? null,
      employment_type: p.typeOfEmployment?.label ?? null,
      url,
      apply_url: url,
      description,
      salary_min: null,
      salary_max: null,
      salary_currency: null,
      posted_at: p.releasedDate ?? null,
    });
  }
  return out;
}

type WorkableJob = {
  title: string;
  shortcode: string;
  employment_type?: string;
  telecommuting?: boolean;
  url?: string;
  application_url?: string;
  published_on?: string;
  created_at?: string;
  city?: string;
  state?: string;
  country?: string;
  locations?: { city?: string; region?: string; country?: string }[];
  description?: string;
};

async function workable(b: Board): Promise<JobInput[]> {
  const data = await getJson<{ jobs: WorkableJob[] }>(
    `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(b.slug)}?details=true`,
  );
  return data.jobs.map((j) => {
    const loc = j.locations?.[0] ?? { city: j.city, region: j.state, country: j.country };
    const url = j.url ?? `https://apply.workable.com/${b.slug}/j/${j.shortcode}/`;
    return {
      source: "workable",
      external_id: `${b.slug}:${j.shortcode}`,
      company: b.company_name,
      title: j.title,
      location: [loc.city, loc.region, loc.country].filter(Boolean).join(", ") || null,
      remote: j.telecommuting ?? null,
      employment_type: j.employment_type ?? null,
      url,
      apply_url: j.application_url ?? url,
      description: htmlToText(j.description),
      salary_min: null,
      salary_max: null,
      salary_currency: null,
      posted_at: j.published_on ?? j.created_at ?? null,
    };
  });
}

type ComeetPosition = {
  uid: string;
  name: string;
  location?: { name?: string; city?: string; state?: string; country?: string; is_remote?: boolean } | null;
  employment_type?: string | null;
  workplace_type?: string | null;
  url_comeet_hosted_page?: string;
  url_active_page?: string | null;
  time_updated?: string | null;
  company_name?: string;
  is_internal?: boolean;
  custom_fields?: { details?: { name: string; value: string | null }[] };
};

/**
 * Comeet (now Spark Hire Recruit), used by many Israeli startups. Its hosted careers page
 * (www.comeet.com/jobs/<company>/<uid>, open to crawlers in its robots.txt) carries every
 * published position, with the full description, as JSON in COMPANY_POSITIONS_DATA.
 */
async function comeet(b: Board): Promise<JobInput[]> {
  const res = await fetch(`https://www.comeet.com/jobs/${b.slug}`, {
    headers: { "User-Agent": "JobPilot job discovery", Accept: "text/html" },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for comeet.com`);
  const html = await res.text();
  const m = html.match(/COMPANY_POSITIONS_DATA\s*=\s*(\[[\s\S]*?\]);\s*\n/);
  if (!m) throw new Error("no positions on the Comeet page");
  const positions = JSON.parse(m[1]) as ComeetPosition[];
  return positions
    .filter((p) => !p.is_internal)
    .map((p) => {
      const l = p.location ?? {};
      const url = p.url_comeet_hosted_page ?? `https://www.comeet.com/jobs/${b.slug}`;
      const details = (p.custom_fields?.details ?? []).map((d) => `${d.name}\n${htmlToText(d.value) ?? ""}`).join("\n\n");
      return {
        source: "comeet",
        external_id: `${b.slug}:${p.uid}`,
        company: p.company_name || b.company_name,
        title: p.name,
        location: [l.city || l.name, countryName(l.country)].filter(Boolean).join(", ") || null,
        // Comeet sets is_remote for hybrid jobs too, so the workplace type decides when there is one.
        remote: p.workplace_type ? p.workplace_type === "Remote" : (l.is_remote ?? null),
        employment_type: p.employment_type ?? null,
        url,
        apply_url: url,
        description: details ? details.slice(0, 8000) : null,
        salary_min: null,
        salary_max: null,
        salary_currency: null,
        posted_at: p.time_updated ?? null,
      };
    });
}

const COUNTRY: Record<string, string> = { il: "Israel", us: "United States", gb: "United Kingdom" };
function countryName(code: string | undefined) {
  return code ? (COUNTRY[code.toLowerCase()] ?? code.toUpperCase()) : undefined;
}

export function fetchBoard(b: Board): Promise<JobInput[]> {
  return { greenhouse, lever, ashby, smartrecruiters, workable, comeet }[b.provider](b);
}
