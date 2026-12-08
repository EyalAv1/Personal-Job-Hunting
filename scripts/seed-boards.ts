/**
 * Finds the public career boards of Israeli tech companies and adds the ones with jobs in Israel.
 * Tries every supported ATS (Greenhouse, Lever, Ashby, SmartRecruiters, Workable) with a few slug spellings.
 * Run by the "Job search" workflow with task=seed-boards, or locally:
 *   npx tsx --conditions=react-server --env-file=.env.local scripts/seed-boards.ts
 */
import { createAdminClient } from "../src/lib/supabase/admin";
import { fetchBoard, type Provider } from "../src/lib/sources/ats";
import { ISRAELI_COMPANIES } from "./israeli-companies";

const PROVIDERS: Provider[] = ["greenhouse", "lever", "ashby", "smartrecruiters", "workable"];
export const ISRAEL = /israel|tel[- ]?aviv|herzliy?a|haifa|jerusalem|petah|petach|ramat[- ]gan|ra'?anana|netanya|rehovot|hod hasharon|kfar[- ]saba|be'?er[- ]?sheva|yokneam|caesarea|or yehuda|rosh ha'?ayin|airport city|bnei brak|holon|modi'?in|givatayim|\bIL\b/i;

function slugs(name: string, extra: string[] = []) {
  const base = name.toLowerCase().replace(/[^a-z0-9 ]/g, "");
  return [...new Set([...extra, base.replace(/ /g, ""), base.replace(/ /g, "-"), name.replace(/[^A-Za-z0-9]/g, "")])].filter(Boolean);
}

async function main() {
  const db = createAdminClient();
  const { data: existing } = await db.from("company_boards").select("provider, slug");
  const have = new Set((existing ?? []).map((b) => `${b.provider}:${b.slug.toLowerCase()}`));
  const found: { provider: Provider; slug: string; company_name: string; jobs: number; israel: number }[] = [];
  const queue = ISRAELI_COMPANIES.map((c) => ({ ...c, tries: PROVIDERS.flatMap((p) => slugs(c.name, c.slugs).map((s) => [p, s] as const)) }));

  // A few companies at a time; stop at the first board that has jobs in Israel.
  for (let i = 0; i < queue.length; i += 8) {
    await Promise.all(
      queue.slice(i, i + 8).map(async (c) => {
        for (const [provider, slug] of c.tries) {
          if (have.has(`${provider}:${slug.toLowerCase()}`)) return;
          try {
            const jobs = await fetchBoard({ provider, slug, company_name: c.name });
            const israel = jobs.filter((j) => ISRAEL.test(j.location ?? "")).length;
            if (israel > 0) {
              found.push({ provider, slug, company_name: c.name, jobs: jobs.length, israel });
              return;
            }
          } catch {
            // Not on this provider under this slug.
          }
        }
      }),
    );
  }

  if (found.length) {
    const { error } = await db
      .from("company_boards")
      .upsert(found.map(({ provider, slug, company_name }) => ({ provider, slug, company_name })), { onConflict: "provider,slug", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  }
  const missing = ISRAELI_COMPANIES.filter((c) => !found.some((f) => f.company_name === c.name)).map((c) => c.name);
  console.log(JSON.stringify({ added: found, israelJobs: found.reduce((n, f) => n + f.israel, 0), notFound: missing }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
