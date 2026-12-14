-- RAG: vector embeddings of jobs and of each user's resume, so the job search can find jobs by meaning
-- (not only by matching words) and applications can be written from the most relevant parts of the resume.
-- Embeddings are made by the job search (multilingual-e5-small, 384 dimensions, normalized to length 1,
-- so the inner product equals cosine similarity). Additive only: QA and production share this database.

create extension if not exists vector with schema extensions;

-- One embedding per job posting: title, company, location and the start of the description.
alter table public.jobs add column embedding extensions.vector(384);

-- How close a job is to the user's resume by meaning (0..1), recorded when the job is matched.
alter table public.job_matches add column similarity real;

-- The user's resume split into sections, each with its embedding.
-- kind 'profile' is a summary (headline, target titles, skills) used to compare whole jobs;
-- the other kinds are retrieved to ground cover letters in the most relevant experience.
create table public.resume_chunks (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('profile', 'experience', 'project', 'education', 'certification', 'skills')),
  content text not null,
  embedding extensions.vector(384) not null,
  created_at timestamptz not null default now()
);
create index resume_chunks_user_idx on public.resume_chunks (user_id);

alter table public.resume_chunks enable row level security;
create policy "read own resume chunks" on public.resume_chunks
  for select using ((select auth.uid()) = user_id);
-- Only the server (service role) writes chunks.

-- Similarity of each given job to one user's resume: mostly the profile summary, plus the single
-- closest experience or project (a job can fit one strong project even if the summary differs).
-- Server only: it takes any user id.
create or replace function public.job_similarity(p_user uuid, p_job_ids uuid[])
returns table (job_id uuid, similarity real)
language sql stable
set search_path = public, extensions
as $$
  select j.id,
    (0.6 * max(case when c.kind = 'profile' then -(j.embedding <#> c.embedding) end)
     + 0.4 * coalesce(
         max(case when c.kind in ('experience', 'project') then -(j.embedding <#> c.embedding) end),
         max(case when c.kind = 'profile' then -(j.embedding <#> c.embedding) end)))::real
  from public.jobs j
  join public.resume_chunks c on c.user_id = p_user
  where j.id = any (p_job_ids) and j.embedding is not null
  group by j.id
  having max(case when c.kind = 'profile' then 1 end) = 1
$$;
revoke execute on function public.job_similarity(uuid, uuid[]) from public, anon, authenticated;

-- The resume sections closest to one job, for writing its cover letter. Runs with the caller's rights,
-- so row level security limits a signed-in user to their own chunks.
create or replace function public.relevant_resume_chunks(p_user uuid, p_job_id uuid, p_count int default 6)
returns table (kind text, content text, similarity real)
language sql stable security invoker
set search_path = public, extensions
as $$
  select c.kind, c.content, (-(c.embedding <#> j.embedding))::real
  from public.resume_chunks c
  join public.jobs j on j.id = p_job_id
  where c.user_id = p_user and c.kind <> 'profile' and j.embedding is not null
  order by c.embedding <#> j.embedding
  limit least(greatest(p_count, 1), 20)
$$;
revoke execute on function public.relevant_resume_chunks(uuid, uuid, int) from public, anon;
grant execute on function public.relevant_resume_chunks(uuid, uuid, int) to authenticated;
