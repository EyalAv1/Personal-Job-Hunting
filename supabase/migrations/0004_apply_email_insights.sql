-- Step 4: prepared applications, daily email report, suggestions.

-- A prepared application for a matched job: tailored cover letter and a short pitch.
alter table public.job_matches
  add column cover_letter text,
  add column pitch text,
  add column prepared_at timestamptz;
create index job_matches_prepared_idx on public.job_matches (user_id, prepared_at);

alter table public.profiles
  add column daily_email boolean not null default true,
  add column email_hour int not null default 20 check (email_hour between 0 and 23),
  add column last_report_on date,
  -- Suggestions written by Claude from the user's own stats; refreshed daily.
  add column insights jsonb,
  add column insights_at timestamptz;
