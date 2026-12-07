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

## Deployment
- Netlify site `jobpilot-eyal` builds from `main`; Supabase project `jobpilot` (ref `xluaeqfwojfymygwnwib`, eu-central-1).
- The 15-minute job runs in GitHub Actions via `scripts/cron.ts` (no function time limit there), not on Netlify.

## Commands
- `npm run dev` start locally (needs `.env.local`, see `.env.example`)
- `npm run build` type-check and build
- `npm run lint`
