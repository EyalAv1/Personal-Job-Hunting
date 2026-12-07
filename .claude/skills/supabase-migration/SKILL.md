---
name: supabase-migration
description: Use when adding or changing database tables, columns, policies or storage buckets in this project.
---

# Adding a Supabase migration

1. Create a new file `supabase/migrations/NNNN_short_name.sql`, numbered one above the highest existing file. Never edit a migration that is already applied.
2. For every new table:
   - `user_id uuid not null references auth.users (id) on delete cascade` when rows belong to a user.
   - `alter table ... enable row level security;` plus policies using `(select auth.uid()) = user_id`.
   - Indexes on the columns the app filters by (usually `user_id` plus a date or status).
   - A `touch_updated_at` trigger if the table has `updated_at`.
3. Shared, non-user data (for example job postings found by the fetcher) gets a read policy for authenticated users and no write policy: only server jobs using the service role write it.
4. Update the TypeScript types the pages use (for example `src/lib/statuses.ts`) to match.
5. Apply it: `supabase db push` with the Supabase CLI, or paste the file into the Supabase SQL editor.
6. Run `npm run build` to make sure the code still type-checks.
