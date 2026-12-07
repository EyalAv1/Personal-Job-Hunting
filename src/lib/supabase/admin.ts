import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client that bypasses row level security.
 * Only for server jobs (the job fetcher); never use it in code that handles a user's request.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
