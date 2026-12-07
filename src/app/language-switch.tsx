"use client";

import { useTransition } from "react";
import { useT } from "@/lib/i18n/client";
import { setLanguage } from "./language-actions";

export function LanguageSwitch() {
  const { locale, t } = useT();
  const [pending, start] = useTransition();
  const other = locale === "he" ? "en" : "he";
  return (
    <button
      type="button"
      lang={other}
      aria-label={t.nav.switchToLabel}
      title={t.nav.switchToLabel}
      disabled={pending}
      onClick={() => start(() => setLanguage(other))}
      className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-60"
    >
      {t.nav.switchTo}
    </button>
  );
}
