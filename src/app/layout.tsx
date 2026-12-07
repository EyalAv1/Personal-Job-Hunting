import type { Metadata } from "next";
import { Rubik, Space_Grotesk } from "next/font/google";
import Link from "next/link";
import { getUser } from "@/lib/supabase/server";
import { dir } from "@/lib/i18n";
import { getDict, getTheme } from "@/lib/i18n/server";
import { LocaleProvider } from "@/lib/i18n/client";
import { LanguageSwitch } from "./language-switch";
import { NavLinks } from "./nav-links";
import "./globals.css";

const rubik = Rubik({ subsets: ["latin", "hebrew"], variable: "--font-rubik" });
const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-grotesk" });

function Logo() {
  return (
    <span className="flex items-center gap-2" dir="ltr">
      <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500 shadow-lg shadow-cyan-500/30">
        <svg viewBox="0 0 24 24" className="size-4 text-on-accent" fill="currentColor" aria-hidden="true">
          <path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z" />
        </svg>
      </span>
      <span className="font-display text-lg font-bold tracking-tight">
        Job<span className="text-glow">Pilot</span>
      </span>
    </span>
  );
}

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDict();
  return { title: "JobPilot", description: t.meta.description };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const [{ user }, { locale, t }, theme] = await Promise.all([getUser(), getDict(), getTheme()]);
  return (
    <html lang={locale} dir={dir(locale)} data-theme={theme} className={`h-full antialiased ${rubik.variable} ${grotesk.variable}`}>
      <body className="flex min-h-full flex-col font-sans">
        <LocaleProvider locale={locale}>
          <header className="sticky top-0 z-20 border-b border-white/10 bg-slate-950/60 backdrop-blur-xl">
            <nav className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3 text-sm">
              <Link href="/" aria-label="JobPilot">
                <Logo />
              </Link>
              {user && <NavLinks variant="top" />}
              <div className="ms-auto flex items-center gap-3">
                {/* Signed-in users set the language on their profile; visitors use this switch. */}
                {!user && <LanguageSwitch />}
                {user ? (
                  <form action="/auth/signout" method="post">
                    <button className="text-slate-400 hover:text-white">{t.nav.signOut}</button>
                  </form>
                ) : (
                  <Link href="/login" className="btn">{t.nav.signIn}</Link>
                )}
              </div>
            </nav>
          </header>
          <main className={`mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8 ${user ? "pb-28 md:pb-8" : ""}`}>{children}</main>
          {user && <NavLinks variant="bottom" />}
        </LocaleProvider>
      </body>
    </html>
  );
}
