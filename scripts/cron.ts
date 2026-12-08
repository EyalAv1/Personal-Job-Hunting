/**
 * The 15-minute job: find and score new jobs, prepare applications, send daily reports that are due.
 * Run by GitHub Actions (.github/workflows/job-search.yml), where there is no function time limit.
 * Locally: npx tsx --conditions=react-server --env-file=.env.local scripts/cron.ts
 */
import { createAdminClient } from "../src/lib/supabase/admin";
import { runDiscovery } from "../src/lib/discovery";
import { autoPrepare } from "../src/lib/auto-prepare";
import { runDailyReports } from "../src/lib/daily-report";
import { sendAlerts } from "../src/lib/alerts";

async function main() {
  const db = createAdminClient();
  const discovery = await runDiscovery(db);
  const prepared = await autoPrepare(db).catch((e) => ({ error: String(e) }));
  const reports = await runDailyReports(db).catch((e) => ({ error: String(e) }));
  const alerts = await sendAlerts(db).catch((e) => ({ error: String(e) }));
  console.log(JSON.stringify({ discovery, prepared, reports, alerts }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
