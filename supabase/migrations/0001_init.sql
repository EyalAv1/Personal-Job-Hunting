-- Step 1 schema: user profiles + preferences, job applications, status history.

create type public.apply_mode as enum ('manual', 'review', 'auto');
create type public.application_status as enum (
  'saved', 'applied', 'screening', 'interview', 'offer', 'rejected', 'ghosted', 'withdrawn'
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  phone text,
  -- Resume
  resume_path text,                 -- path inside the private "resumes" storage bucket
  resume_parsed jsonb,              -- structured data extracted by Claude
  -- What they are looking for
  target_titles text[] not null default '{}',
  seniority text,                   -- junior / mid / senior / lead / manager ...
  years_experience numeric,
  skills text[] not null default '{}',
  locations text[] not null default '{}',
  max_commute_km int,
  work_modes text[] not null default '{}',        -- remote / hybrid / onsite
  employment_types text[] not null default '{}',  -- full_time / part_time / contract / freelance
  willing_to_relocate boolean not null default false,
  salary_min int,
  salary_currency text default 'ILS',
  languages text[] not null default '{}',
  work_authorization text,
  notice_period_weeks int,
  preferred_companies text[] not null default '{}',
  excluded_companies text[] not null default '{}',
  industries text[] not null default '{}',
  linkedin_url text,
  github_url text,
  portfolio_url text,
  -- How the app should behave
  daily_goal int not null default 5,
  apply_mode public.apply_mode not null default 'manual',
  auto_apply_daily_cap int not null default 10,
  min_match_score int not null default 70,
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  company text not null,
  title text not null,
  url text,
  location text,
  source text not null default 'manual',  -- manual / linkedin / company_site / auto ...
  status public.application_status not null default 'applied',
  applied_at timestamptz,
  salary text,
  contact text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index applications_user_status_idx on public.applications (user_id, status);
create index applications_user_applied_idx on public.applications (user_id, applied_at);

-- Every status change is recorded, so the dashboard can show time-in-stage and funnels.
create table public.application_events (
  id bigint generated always as identity primary key,
  application_id uuid not null references public.applications (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  from_status public.application_status,
  to_status public.application_status not null,
  note text,
  created_at timestamptz not null default now()
);
create index application_events_app_idx on public.application_events (application_id, created_at);

-- updated_at maintenance
create function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger applications_touch before update on public.applications
  for each row execute function public.touch_updated_at();

-- Status history: log inserts and status changes automatically
create function public.log_application_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into application_events (application_id, user_id, from_status, to_status)
    values (new.id, new.user_id, null, new.status);
  elsif new.status is distinct from old.status then
    insert into application_events (application_id, user_id, from_status, to_status)
    values (new.id, new.user_id, old.status, new.status);
    if new.status = 'applied' and new.applied_at is null then
      new.applied_at := now();
    end if;
  end if;
  return new;
end $$;
create trigger applications_status_log_ins after insert on public.applications
  for each row execute function public.log_application_status();
create trigger applications_status_log_upd before update on public.applications
  for each row execute function public.log_application_status();

-- Create an empty profile row when someone signs up
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name) values (new.id, new.raw_user_meta_data ->> 'full_name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Row level security: users only ever see their own rows
alter table public.profiles enable row level security;
alter table public.applications enable row level security;
alter table public.application_events enable row level security;

create policy "own profile" on public.profiles
  for all using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "own applications" on public.applications
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "read own events" on public.application_events
  for select using ((select auth.uid()) = user_id);

-- Private resume storage, one folder per user: resumes/<user_id>/<file>
insert into storage.buckets (id, name, public) values ('resumes', 'resumes', false)
on conflict (id) do nothing;
create policy "own resumes read" on storage.objects for select
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own resumes write" on storage.objects for insert
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own resumes update" on storage.objects for update
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own resumes delete" on storage.objects for delete
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
