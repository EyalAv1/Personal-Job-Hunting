-- Dashboard counts "today" and "this month" in the user's own time zone.
alter table public.profiles add column timezone text not null default 'UTC';
