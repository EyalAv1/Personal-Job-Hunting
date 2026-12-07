-- When a match was last scored, so matches can be scored again after the user changes
-- their resume or preferences. Empty on older rows, which count as scored before any change.
-- Additive: production code that doesn't know it keeps working.
alter table public.job_matches add column scored_at timestamptz;
alter table public.job_matches alter column scored_at set default now();
