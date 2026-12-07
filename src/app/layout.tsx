import type { Metadata } from "next";
import Link from "next/link";
import { getUser } from "@/lib/supabase/server";
import { dir } from "@/lib/i18n";
import { getDict } from "@/lib/i18n/server";
import { LocaleProvider } from "@/lib/i18n/client";
import { LanguageSwitch } from "./language-switch";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDict();
  return { title: "JobPilot", description: t.meta.description };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const [{ user }, { locale, t }] = await Promise.all([getUser(), getDict()]);
  return (
    <html lang={locale} dir={dir(locale)} className="h-full antialiased">
      <body className="flex min-h-full flex-col font-sans">
        <LocaleProvider locale={locale}>
          <header className="border-b border-slate-200 bg-white">
            <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 text-sm">
              <Link href="/" className="text-lg font-semibold text-blue-700" dir="ltr">
                JobPilot
              </Link>
              {user && (
                <>
                  <Link href="/dashboard" className="hover:text-blue-700">{t.nav.dashboard}</Link>
                  <Link href="/jobs" className="hover:text-blue-700">{t.nav.jobs}</Link>
                  <Link href="/applications" className="hover:text-blue-700">{t.nav.applications}</Link>
                  <Link href="/onboarding" className="hover:text-blue-700">{t.nav.profile}</Link>
                </>
              )}
              <div className="ms-auto flex items-center gap-4">
                <LanguageSwitch />
                {user ? (
                  <form action="/auth/signout" method="post">
                    <button className="text-slate-600 hover:text-slate-900">{t.nav.signOut}</button>
                  </form>
                ) : (
                  <Link href="/login" className="btn">{t.nav.signIn}</Link>
                )}
              </div>
            </nav>
          </header>
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
        </LocaleProvider>
      </body>
    </html>
  );
}
