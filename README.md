# JobPilot: personal job hunting site

Find jobs that fit your resume and track every application. See `CLAUDE.md` for the product plan and roadmap.

## Setup

1. Create a free project at [supabase.com](https://supabase.com).
2. In the Supabase SQL editor, run the files in `supabase/migrations/` in order (or `supabase db push` with the CLI).
3. In Supabase, Authentication > URL Configuration: set the Site URL to `http://localhost:3000` (and your production URL later). To use the confirmation link route, set the "Confirm signup" email template link to
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/onboarding`.
4. Get a Claude API key at [platform.claude.com](https://platform.claude.com).
5. Copy `.env.example` to `.env.local` and fill in the values (the Adzuna and JSearch keys are optional).
6. `npm install` then `npm run dev`, and open http://localhost:3000.

## What works today (step 1)
- Sign up / sign in with email and password.
- Onboarding: upload a PDF resume; Claude reads it and pre-fills skills, seniority, experience, languages, links and suggested job titles. Then set preferences (titles, locations, work mode, salary, notice period, companies to prefer or skip, daily goal, apply mode).
- Applications board grouped by status, quick status change, add jobs applied elsewhere, edit page with a status timeline. Applied today / this month counters.
- Dashboard (step 2): today / week / month vs. goal, daily chart, funnel, response and interview rates, stage timings, best sources and titles.
- Jobs for you (step 3): a ranked feed of new jobs scored against your profile, with save / "I applied" / dismiss. Users can add company career boards (Greenhouse, Lever, Ashby) to watch.

- Prepared applications (step 4): Claude writes a tailored cover letter and "why I fit" pitch for a job, on demand or automatically for your best matches. You submit on the company's page and press "I applied".
- Daily email (step 4): today's numbers, applications ready to submit, new matches, follow-ups and suggestions, at the hour you choose. Needs `RESEND_API_KEY`, `EMAIL_FROM` and `APP_URL`.
- Suggestions (step 4): on the dashboard, from rules over your own numbers, upgraded to a personal plan by Claude daily or when you press Refresh.

## Live deployment

- App: https://jobpilot-eyal.netlify.app (Netlify, deploys automatically from `main`).
- Database: Supabase project `jobpilot` (all migrations applied).
- Netlify environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `APP_URL`, `CRON_SECRET`, `ANTHROPIC_API_KEY`.
- The 15-minute job search runs on GitHub Actions (`.github/workflows/job-search.yml`), because it can take longer than a Netlify function may run. It needs the repository secrets `SUPABASE_SECRET_KEY` and `ANTHROPIC_API_KEY`, plus optional `RESEND_API_KEY`, `EMAIL_FROM`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `JSEARCH_API_KEY`. Run it by hand from the Actions tab ("Job search" > Run workflow).

## Automatic job search (every 15 minutes)

`/api/cron/discover` fetches new jobs, scores them for every user, prepares applications for users who asked for it, and sends daily emails that are due. It needs `SUPABASE_SECRET_KEY` and `CRON_SECRET`.

- **Sources**: watched company boards on Greenhouse, Lever, Ashby, SmartRecruiters, Workable and Comeet (free, no keys); JSearch (Google Jobs) once a day; Firecrawl once a day, matching live postings to each resume by meaning (about 125 credits a day; needs a paid Firecrawl plan); Hacker News "Who is hiring?" once a day (free); and job-alert emails from LinkedIn, Indeed, Glassdoor, AllJobs, Drushim and JobMaster, read from Gmail by the n8n workflow "JobPilot - job alert emails" (task `ingest-alerts`). Each source has its own minimum interval so quotas last (change with `*_INTERVAL_MIN`).
- **Scoring**: a quick rule score (title, skills, seniority, location, skip list) filters every new job; the best 20 per user per run are scored by Claude with reasons and concerns.
- **Schedule it**: the GitHub Actions workflow above does this. Alternatively run `supabase/scheduler.sql` in the Supabase SQL editor with your app URL and `CRON_SECRET` filled in. It uses pg_cron + pg_net to call the route every 15 minutes.
- **Run it by hand**: `curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/discover`

## Testing changes before release (QA)

1. Every change lands first on the `qa` branch, through a pull request.
2. Netlify builds `qa` as its own site: https://qa--jobpilot-eyal.netlify.app. Check the change there.
3. When it looks right, open a pull request from `qa` into `main` and merge it. That updates https://jobpilot-eyal.netlify.app.

QA uses the same database as the live site, so you can sign in with your normal account.
