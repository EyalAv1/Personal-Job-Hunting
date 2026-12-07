-- Light or dark look, chosen on the profile page.
alter table public.profiles
  add column theme text not null default 'dark'
  check (theme in ('dark', 'light'));
