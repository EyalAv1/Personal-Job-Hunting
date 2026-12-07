---
name: add-profile-field
description: Use when adding a new question to user registration/onboarding or a new preference to the user profile.
---

# Adding a profile / onboarding field

A profile field touches four places. Change all of them in one go:

1. **Database**: add the column to `public.profiles` in a new migration (see the supabase-migration skill). Lists are `text[] not null default '{}'`.
2. **Form**: add the input to `src/app/onboarding/preferences-form.tsx`, inside the fieldset it belongs to, and add the field to the `Profile` type at the top of that file. Use the `Field` helper and the `.input` class.
3. **Save action**: read it in `savePreferences` in `src/app/onboarding/actions.ts`, using the `list`, `num` or `text` helpers.
4. **Resume prefill** (optional): if the value can be read from a resume, add it to the `ParsedResume` zod schema in `src/lib/resume.ts` and copy it in `uploadResume`.

Then run `npm run build`.
