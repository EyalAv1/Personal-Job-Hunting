-- Step 3: shared job postings found by the scheduled fetcher, company career boards to watch,
-- and per-user match scores.

-- Company career boards on ATS platforms with public job APIs. Shared by all users.
create table public.company_boards (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('greenhouse', 'lever', 'ashby')),
  slug text not null,
  company_name text not null,
  added_by uuid references auth.users (id) on delete set null,
  enabled boolean not null default true,
  last_fetched_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique (provider, slug)
);

-- Job postings from every source. Shared by all users; only the server (service role) writes.
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  source text not null,                -- greenhouse / lever / ashby / adzuna / jsearch
  external_id text not null,
  company text not null,
  title text not null,
  location text,
  remote boolean,
  employment_type text,
  url text not null,
  apply_url text,
  description text,
  salary_min numeric,
  salary_max numeric,
  salary_currency text,
  posted_at timestamptz,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (source, external_id)
);
create index jobs_first_seen_idx on public.jobs (first_seen_at desc);

create type public.match_status as enum ('new', 'saved', 'applied', 'dismissed');

-- One row per (user, job) once the job has been evaluated for that user.
create table public.job_matches (
  user_id uuid not null references auth.users (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  score int not null,
  reasons text[] not null default '{}',
  concerns text[] not null default '{}',
  scored_by text not null check (scored_by in ('rules', 'claude')),
  status public.match_status not null default 'new',
  application_id uuid references public.applications (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, job_id)
);
create index job_matches_feed_idx on public.job_matches (user_id, status, score desc);

-- Bookkeeping for the scheduler: when each source last ran. Server only.
create table public.fetch_runs (
  source text primary key,
  last_run_at timestamptz not null,
  last_result jsonb
);

alter table public.company_boards enable row level security;
alter table public.jobs enable row level security;
alter table public.job_matches enable row level security;
alter table public.fetch_runs enable row level security;

create policy "read boards" on public.company_boards
  for select to authenticated using (true);
create policy "add boards" on public.company_boards
  for insert to authenticated with check ((select auth.uid()) = added_by);

create policy "read jobs" on public.jobs
  for select to authenticated using (true);

create policy "read own matches" on public.job_matches
  for select using ((select auth.uid()) = user_id);
create policy "update own matches" on public.job_matches
  for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- fetch_runs has no policies: only the service role reads or writes it.
