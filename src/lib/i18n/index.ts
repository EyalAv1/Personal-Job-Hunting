import { en, type Dict } from "./en";
import { he } from "./he";

export type { Dict };
export const LOCALES = ["en", "he"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "lang";

const DICTS: Record<Locale, Dict> = { en, he };

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

export function dict(locale: Locale): Dict {
  return DICTS[locale];
}

export function dir(locale: Locale): "rtl" | "ltr" {
  return locale === "he" ? "rtl" : "ltr";
}

/** BCP 47 tag for Intl date/number formatting. */
export function intlLocale(locale: Locale) {
  return locale === "he" ? "he-IL" : "en-GB";
}

/** Fills {name} placeholders: fmt("{n} days", { n: 3 }) -> "3 days". */
export function fmt(template: string, vars: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Short day + month, e.g. "7 Dec" / "7 בדצמ׳". */
export function shortDate(d: Date | string, locale: Locale, timeZone?: string) {
  return new Date(d).toLocaleDateString(intlLocale(locale), { day: "numeric", month: "short", timeZone });
}

export function longDate(d: Date | string, locale: Locale) {
  return new Date(d).toLocaleDateString(intlLocale(locale));
}
