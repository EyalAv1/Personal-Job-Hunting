import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { getUser } from "@/lib/supabase/server";
import { DEFAULT_LOCALE, LOCALE_COOKIE, dict, isLocale, type Locale } from "./index";

/**
 * The language to render in: the signed-in user's profile setting, otherwise the language
 * cookie (set by the header switch), otherwise the browser's Accept-Language.
 */
export type Theme = "dark" | "light";

/** The signed-in user's display settings (language, theme), read once per request. */
const getProfilePrefs = cache(async () => {
  const { supabase, user } = await getUser();
  if (!user) return null;
  const { data } = await supabase.from("profiles").select("language, theme").eq("id", user.id).maybeSingle();
  return data as { language?: string; theme?: string } | null;
});

/** Light or dark: the profile setting when signed in, dark otherwise. */
export const getTheme = cache(async (): Promise<Theme> => {
  return (await getProfilePrefs())?.theme === "light" ? "light" : "dark";
});

export const getLocale = cache(async (): Promise<Locale> => {
  const prefs = await getProfilePrefs();
  if (isLocale(prefs?.language)) return prefs.language;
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
