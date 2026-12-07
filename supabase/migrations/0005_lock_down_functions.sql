-- Fixes from the Supabase security advisor: trigger-only functions must not be callable
-- through the API, and every function gets a fixed search_path.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.log_application_status() from public, anon, authenticated;
alter function public.touch_updated_at() set search_path = public;
