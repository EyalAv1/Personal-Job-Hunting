-- Language of the app for each user: English or Hebrew (right-to-left).
-- Also used for Claude's match reasons, suggestions and the daily email.
alter table public.profiles
  add column language text not null default 'en'
  check (language in ('en', 'he'));
