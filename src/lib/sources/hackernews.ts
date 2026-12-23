import { getJson, htmlToText, type JobInput } from "./types";

/**
 * Hacker News "Ask HN: Who is hiring?": a thread posted on the first weekday of each month by the
 * "whoishiring" account, where companies post one comment each. Read through the free, public HN search
 * API by Algolia (no key). Only comments that name an Israeli location, or remote work open beyond one
 * country, are kept; the scorer then judges each one like any other job.
 */

type Hit = { objectID: string; title: string; created_at: string };
type Item = { id: number; text?: string | null; author?: string | null; created_at?: string; children?: Item[] };

const API = "https://hn.algolia.com/api/v1";
const ISRAEL = /israel|tel[- ]?aviv|herzliy?a|haifa|jerusalem|petah|petach|ramat[- ]gan|ra'?anana|netanya|rehovot|yokneam|\bTLV\b/i;
const GLOBAL_REMOTE = /remote[^|\n]{0,60}(worldwide|anywhere|global|emea|europe|international|any time ?zone)|(worldwide|anywhere|global|emea)[^|\n]{0,30}remote/i;
const ROLE = /engineer|developer|architect|programmer|\bsre\b|devops|full[- ]?stack|back[- ]?end|front[- ]?end|\bai\b|\bml\b/i;

/** The newest "Who is hiring?" thread. */
async function latestThread(): Promise<Hit | null> {
  const { hits } = await getJson<{ hits: Hit[] }>(`${API}/search_by_date?tags=story,author_whoishiring&hitsPerPage=10`);
  return hits.find((h) => /who is hiring/i.test(h.title)) ?? null;
}

/** "Acme | Senior Backend Engineer | Tel Aviv / Remote | Full-time" -> its parts. */
function parseHeader(firstLine: string) {
  const parts = firstLine.split(/\s+\|\s+|\s+\|\s*|\s*\|\s+/).map((p) => p.trim()).filter(Boolean);
  const company = (parts[0] ?? "").replace(/\(.*?\)/g, "").trim().slice(0, 80);
  const title = parts.slice(1).find((p) => ROLE.test(p)) ?? parts[1] ?? "Software Engineer";
  const location = parts.slice(1).find((p) => ISRAEL.test(p) || /remote|onsite|on-site|hybrid/i.test(p)) ?? null;
  return { company, title: title.slice(0, 140), location };
}

export async function hackerNewsJobs(): Promise<JobInput[]> {
  const thread = await latestThread();
  if (!thread) return [];
  const item = await getJson<Item>(`${API}/items/${thread.objectID}`);
  const out: JobInput[] = [];
  for (const c of item.children ?? []) {
    // HN separates paragraphs with a bare <p>, so mark it as a line break before turning HTML into text.
    const text = htmlToText(c.text?.replace(/<p>/gi, "\n<p>"), 6000);
    if (!text || !c.author) continue; // deleted or flagged
    if (!ISRAEL.test(text) && !GLOBAL_REMOTE.test(text)) continue;
    const { company, title, location } = parseHeader(text.split("\n")[0] ?? "");
    if (!company || !ROLE.test(text)) continue;
    const url = `https://news.ycombinator.com/item?id=${c.id}`;
    out.push({
      source: "hackernews",
      external_id: String(c.id),
      company,
      title,
      location: location ?? (ISRAEL.test(text) ? "Israel" : "Remote"),
      remote: /remote/i.test(location ?? text.slice(0, 300)),
      employment_type: null,
      url,
      apply_url: url,
      description: text,
      salary_min: null,
      salary_max: null,
      salary_currency: null,
      posted_at: c.created_at ?? thread.created_at,
    });
  }
  return out;
}
