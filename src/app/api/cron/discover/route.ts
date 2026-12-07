import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runDiscovery } from "@/lib/discovery";
import { autoPrepare } from "@/lib/auto-prepare";
import { runDailyReports } from "@/lib/daily-report";

// Fetching boards and scoring with Claude can take a while.
export const maxDuration = 300;

/**
 * Finds and scores new jobs, prepares applications, and sends daily reports that are due.
 * Called every 15 minutes by the scheduler (Supabase pg_cron, Vercel Cron or any cron service)
 * with `Authorization: Bearer <CRON_SECRET>`.
 */
async function handle(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const db = createAdminClient();
    const discovery = await runDiscovery(db);
    // Each step is independent: a failure in one shouldn't stop the others.
    const prepared = await autoPrepare(db).catch((e) => ({ error: String(e) }));
    const reports = await runDailyReports(db).catch((e) => ({ error: String(e) }));
    return NextResponse.json({ discovery, prepared, reports });
  } catch (e) {
    console.error("discovery run failed", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
