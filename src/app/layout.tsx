import type { Metadata } from "next";
import Link from "next/link";
import { getUser } from "@/lib/supabase/server";
import "./globals.css";

export const metadata: Metadata = {
  title: "JobPilot",
  description: "Find jobs that fit your resume and track every application.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { user } = await getUser();
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col font-sans">
        <header className="border-b border-slate-200 bg-white">
          <nav className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3 text-sm">
            <Link href="/" className="text-lg font-semibold text-blue-700">
              JobPilot
            </Link>
            {user && (
              <>
                <Link href="/dashboard" className="hover:text-blue-700">Dashboard</Link>
                <Link href="/jobs" className="hover:text-blue-700">Jobs for you</Link>
                <Link href="/applications" className="hover:text-blue-700">Applications</Link>
                <Link href="/onboarding" className="hover:text-blue-700">Profile</Link>
              </>
            )}
            <div className="ml-auto">
              {user ? (
                <form action="/auth/signout" method="post">
                  <button className="text-slate-600 hover:text-slate-900">Sign out</button>
                </form>
              ) : (
                <Link href="/login" className="btn">Sign in</Link>
              )}
            </div>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
      </body>
    </html>
  );
}
