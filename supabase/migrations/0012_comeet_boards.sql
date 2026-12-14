-- Career boards on Comeet (Spark Hire Recruit) too: many Israeli startups post there.
-- Widening the check is additive: rows production already reads stay valid.
alter table public.company_boards drop constraint company_boards_provider_check;
alter table public.company_boards add constraint company_boards_provider_check
  check (provider in ('greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workable', 'comeet'));
