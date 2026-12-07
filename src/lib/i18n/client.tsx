"use client";

import { createContext, useContext } from "react";
import { DEFAULT_LOCALE, dict, type Locale } from "./index";

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

export function LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

/** Current language and its UI text, for client components. */
export function useT() {
  const locale = useContext(LocaleContext);
  return { locale, t: dict(locale) };
}
