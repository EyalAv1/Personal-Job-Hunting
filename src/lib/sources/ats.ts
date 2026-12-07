import { getJson, htmlToText, type JobInput } from "./types";

export type Provider = "greenhouse" | "lever" | "ashby";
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
        remote: p.workplaceType ? p.workplaceType !== "on-site" && p.workplaceType !== "onsite" : null,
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
        remote: j.workplaceType ? j.workplaceType !== "OnSite" : (j.isRemote ?? null),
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

export function fetchBoard(b: Board): Promise<JobInput[]> {
  return { greenhouse, lever, ashby }[b.provider](b);
}
