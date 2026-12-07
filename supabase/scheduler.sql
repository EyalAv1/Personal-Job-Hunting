-- Runs the job search every 15 minutes from inside Supabase (pg_cron + pg_net).
-- NOT a migration: run it once in the SQL editor after deploying the app,
-- replacing the two placeholders. Re-running it updates the schedule.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'jobpilot-discover',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://YOUR-APP-DOMAIN/api/cron/discover',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET'),
    timeout_milliseconds := 300000
  );
  $$
);

-- To check recent runs:   select * from cron.job_run_details order by start_time desc limit 10;
-- To stop:                select cron.unschedule('jobpilot-discover');
