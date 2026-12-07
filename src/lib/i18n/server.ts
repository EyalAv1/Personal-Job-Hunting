import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { getUser } from "@/lib/supabase/server";
import { DEFAULT_LOCALE, LOCALE_COOKIE, dict, isLocale, type Locale } from "./index";

/**
 * The language to render in: the signed-in user's profile setting, otherwise the language
 * cookie (set by the header switch), otherwise the browser's Accept-Language.
 */
export const getLocale = cache(async (): Promise<Locale> => {
  const { supabase, user } = await getUser();
  if (user) {
    const { data } = await supabase.from("profiles").select("language").eq("id", user.id).maybeSingle();
    if (isLocale(data?.language)) return data.language;
  }
  const cookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(cookie)) return cookie;
  const accept = (await headers()).get("accept-language") ?? "";
  if (/^(he|iw)\b/i.test(accept.trim())) return "he";
  return DEFAULT_LOCALE;
});

export async function getDict() {
  const locale = await getLocale();
  return { locale, t: dict(locale) };
}
