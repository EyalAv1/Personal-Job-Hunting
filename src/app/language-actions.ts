"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { getUser } from "@/lib/supabase/server";
import { LOCALE_COOKIE, isLocale } from "@/lib/i18n";

/** Remembers the language in a cookie and, when signed in, on the profile. */
export async function setLanguage(language: string) {
  if (!isLocale(language)) return;
  (await cookies()).set(LOCALE_COOKIE, language, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  const { supabase, user } = await getUser();
  if (user) {
    const { data } = await supabase.from("profiles").select("language").eq("id", user.id).single();
    if (data && data.language !== language) {
      // Cached suggestions are written in the old language: drop them so they're rebuilt.
      await supabase.from("profiles").update({ language, insights: null, insights_at: null }).eq("id", user.id);
    }
  }
  revalidatePath("/", "layout");
}
