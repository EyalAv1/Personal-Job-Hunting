-- Career boards on SmartRecruiters and Workable too (both have public job APIs).
-- Widening the check is additive: rows production already reads stay valid.
alter table public.company_boards drop constraint company_boards_provider_check;
alter table public.company_boards add constraint company_boards_provider_check
  check (provider in ('greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workable'));
