-- When a strong match was sent to the user's instant alert (n8n webhook -> Telegram).
-- Additive: production code that doesn't know it keeps working.
alter table public.job_matches add column notified_at timestamptz;
