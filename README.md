# JobPilot: personal job hunting site

Find jobs that fit your resume and track every application. See `CLAUDE.md` for the product plan and roadmap.

## Setup

1. Create a free project at [supabase.com](https://supabase.com).
2. In the Supabase SQL editor, run `supabase/migrations/0001_init.sql` (or `supabase db push` with the CLI).
3. In Supabase, Authentication > URL Configuration: set the Site URL to `http://localhost:3000` (and your production URL later). To use the confirmation link route, set the "Confirm signup" email template link to
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/onboarding`.
4. Get a Claude API key at [platform.claude.com](https://platform.claude.com).
5. Copy `.env.example` to `.env.local` and fill in the three values.
6. `npm install` then `npm run dev`, and open http://localhost:3000.

## What works today (step 1)
- Sign up / sign in with email and password.
- Onboarding: upload a PDF resume; Claude reads it and pre-fills skills, seniority, experience, languages, links and suggested job titles. Then set preferences (titles, locations, work mode, salary, notice period, companies to prefer or skip, daily goal, apply mode).
- Applications board grouped by status, quick status change, add jobs applied elsewhere, edit page with a status timeline. Applied today / this month counters.
