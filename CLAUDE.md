# JobPilot (Personal Job Hunting)

@AGENTS.md

## What we're building
A multi-user web app that finds jobs matching each user's resume and tracks their job search.
Users upload a resume, pick target job titles and preferences, then:
- see a ranked feed of matching jobs found automatically (every ~15 minutes),
- track every application by status (saved → applied → screening → interview → offer / rejected / ghosted),
- add jobs they applied to outside the site,
- see a dashboard: applications today / this month vs. their goal, funnel, response rates,
- choose manual applying or have applications prepared for them (cover letter + pitch), and get a daily email report,
- get suggestions on how to improve their search, learned from their own progress.

## Roadmap
1. **Accounts, onboarding, job tracker** (done): Supabase auth, resume upload + parsing with Claude, preferences, applications board, status history.
2. **Dashboard** (done, `/dashboard`, stats in `src/lib/stats.ts`): daily/monthly counts vs. goal, funnel by status, response rate, time between stages, best sources and titles.
3. **Job discovery** (done: `src/lib/discovery.ts`, sources in `src/lib/sources/`, rule pre-filter `src/lib/matching.ts`, Claude scoring `src/lib/match-ai.ts`, feed at `/jobs`, cron route `/api/cron/discover`): scheduled fetch every 15 min from sources that allow it (job APIs such as Adzuna/JSearch, public Greenhouse/Lever/Ashby boards). One shared fetch for all users, then score each new job against each profile. Never scrape LinkedIn or other social sites that forbid it.
4. **Prepared applications, daily email, suggestions** (done): Greenhouse/Lever/Ashby only accept submissions signed with the employer's own key, so we don't auto-submit. Instead Claude writes a tailored cover letter + pitch per match (`src/lib/prepare.ts`; automatically up to the daily cap when apply_mode is `review`, see `src/lib/auto-prepare.ts`) and the user submits with one click. Daily email via Resend at the user's chosen local hour (`src/lib/daily-report.ts`). Suggestions: rules in `src/lib/insights.ts` + Claude in `src/lib/ai-coach.ts`, cached on `profiles.insights`. A trained model can come later once there is enough history.

## Stack and conventions
- Next.js 16 App Router in `src/app`, TypeScript, Tailwind v4. Next 16 renamed middleware to `src/proxy.ts`. Read `node_modules/next/dist/docs/` before using an API you are unsure of.
- Supabase for auth, Postgres and storage. Server code uses `createClient()` / `getUser()` from `src/lib/supabase/server.ts`.
- Every table has row level security; users see only their own rows. Any new table needs RLS policies in the same migration.
- Schema changes are new files in `supabase/migrations/` (never edit an applied migration).
- Mutations are Server Actions in an `actions.ts` next to the page; validate input with zod.
- Claude API calls live in `src/lib/` and run server-side only (`import "server-only"`). Default model `claude-opus-5-5`; use structured outputs (`betaZodOutputFormat`) for anything parsed.
- Server jobs (cron) use `createAdminClient()` from `src/lib/supabase/admin.ts` (service role). Never use it in user request handlers.
- Shared UI classes (`.btn`, `.input`, `.label`, `.card`) are in `src/app/globals.css`.
- The app is in English and Hebrew (`profiles.language`, `en` | `he`). Never hard-code UI text: add the key to `src/lib/i18n/en.ts` and `he.ts` (TypeScript fails if `he.ts` is missing a key). Server code uses `getDict()` from `src/lib/i18n/server.ts`; client components use `useT()` from `src/lib/i18n/client.tsx`; fill placeholders with `fmt()` (or `fmtRich()` to isolate mixed-direction names).
- Hebrew is right-to-left: use logical Tailwind classes (`ms-`, `me-`, `ps-`, `pe-`, `text-start`, `text-end`, `rounded-e`), never `ml-`/`mr-`/`text-left`/`text-right`. Put `dir="ltr"` on URLs, emails and phone inputs, and `dir="auto"` on user or job text that may be in either language.
- Claude output shown to the user (match reasons, suggestions) is written in the user's language; cover letters follow the job posting's language.

## Branches and releases
- `main` is production. `qa` is the test environment. Work happens on feature branches.
- Feature pull requests target `qa`. After checking on the QA site, open a pull request from `qa` into `main` to release.
- Hotfixes still go through `qa` unless the person asks otherwise.
- QA and production share one Supabase database, so migrations must be additive (new tables/columns with defaults). Never drop or rename something production still reads until that code is released.

## Deployment
- Netlify site `jobpilot-eyal` builds from `main` (https://jobpilot-eyal.netlify.app); branch deploy of `qa` at https://qa--jobpilot-eyal.netlify.app; Supabase project `jobpilot` (ref `xluaeqfwojfymygwnwib`, eu-central-1).
- The 15-minute job runs in GitHub Actions via `scripts/cron.ts` (no function time limit there), not on Netlify. GitHub's own cron is unreliable on quiet repos, so the n8n workflow "JobPilot - start job search every 15 minutes" (eyalavni.app.n8n.cloud) dispatches it on `main`.
- Job sources: public ATS boards (Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Comeet; find more with `task=seed-boards`, list in `scripts/israeli-companies.ts`), JSearch (Google Jobs, daily), Firecrawl's Alexandria `hirebase` (`src/lib/sources/firecrawl.ts`, daily: jobs matched to each resume by meaning, 5 + 4 credits per job, about 125 credits a day; title and category searches are off unless `FIRECRAWL_TITLE_SEARCH=1` / `FIRECRAWL_CATEGORY_MAX`; covers Comeet, Workday and other career sites), Hacker News "Who is hiring?" (`src/lib/sources/hackernews.ts`, daily, Israel and worldwide-remote posts), and job-alert emails (`src/lib/sources/alert-emails.ts`: the n8n workflow "JobPilot - job alert emails" reads LinkedIn, Indeed, Glassdoor, AllJobs, Drushim and JobMaster alerts from Gmail and starts the GitHub job with `task=ingest-alerts`). Don't scrape Drushim, AllJobs, LinkedIn or Facebook: their terms forbid it; their alert emails are the way in.
- Job scoring uses Claude Haiku (`MATCH_MODEL` overrides); cover letters, resume parsing and suggestions stay on the default model.
- Instant alerts: `src/lib/alerts.ts` posts new matches at or above the user's minimum to `ALERT_WEBHOOK_URL` (the n8n workflow "JobPilot - new match alerts to Telegram").

## Commands
- `npm run dev` start locally (needs `.env.local`, see `.env.example`)
- `npm run build` type-check and build
- `npm run lint`
