-- "What to learn": a plan written by Claude from the jobs that scored just below the user's minimum.
alter table public.profiles
  add column skill_gaps jsonb,
  add column skill_gaps_at timestamptz;

-- profiles.updated_at tells the job search to re-score a user's matches, so it should only move when
-- something that affects matching changes. Bookkeeping writes (daily report, suggestions, skill plan,
-- theme, email settings) used to bump it too, which re-scored every match once a day.
create or replace function public.touch_profile_updated_at() returns trigger
language plpgsql set search_path = public as $$
declare
  ignored text[] := array['updated_at', 'insights', 'insights_at', 'skill_gaps', 'skill_gaps_at', 'last_report_on',
                          'theme', 'daily_goal', 'daily_email', 'email_hour', 'timezone', 'apply_mode'];
begin
  if (to_jsonb(new) - ignored) is distinct from (to_jsonb(old) - ignored) then
    new.updated_at = now();
  end if;
  return new;
end $$;
revoke execute on function public.touch_profile_updated_at() from public, anon, authenticated;

drop trigger profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_profile_updated_at();
