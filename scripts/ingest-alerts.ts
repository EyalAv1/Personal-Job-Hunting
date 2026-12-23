/**
 * Saves the jobs found in job-alert emails (LinkedIn, Indeed, Glassdoor, AllJobs, Drushim, JobMaster...).
 * Started by the n8n workflow "JobPilot - job alert emails" through GitHub Actions (task "ingest-alerts"),
 * with the emails as JSON in ALERT_EMAILS. The next 15-minute run scores the new jobs like any others.
 * Locally: ALERT_EMAILS='[...]' npx tsx --conditions=react-server --env-file=.env.local scripts/ingest-alerts.ts
 */
import { createAdminClient } from "../src/lib/supabase/admin";
import { markRun, saveJobs } from "../src/lib/discovery";
import { jobsFromAlertEmail, type AlertEmail } from "../src/lib/sources/alert-emails";
import type { JobInput } from "../src/lib/sources/types";

async function main() {
  const raw = process.env.ALERT_EMAILS?.trim();
  if (!raw) throw new Error("ALERT_EMAILS is empty");
  const parsed: unknown = JSON.parse(raw);
  const emails = (Array.isArray(parsed) ? parsed : [parsed]).filter(
    (e): e is AlertEmail => !!e && typeof e === "object" && typeof (e as AlertEmail).from === "string",
  );
  const now = new Date();
  const jobs: JobInput[] = [];
  const errors: string[] = [];
  for (const email of emails) {
    try {
      jobs.push(...(await jobsFromAlertEmail(email)));
    } catch (e) {
      errors.push(`${email.subject ?? email.from}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300));
    }
  }
  const db = createAdminClient();
  const created = await saveJobs(db, jobs, now);
  const bySource = Object.fromEntries([...new Set(jobs.map((j) => j.source))].map((s) => [s, jobs.filter((j) => j.source === s).length]));
  const result = { emails: emails.length, found: jobs.length, created, bySource, errors };
  await markRun(db, "alert-emails", now, result);
  console.log(JSON.stringify(result, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
