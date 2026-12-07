import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";

export default async function Home() {
  const { user } = await getUser();
  if (user) redirect("/applications");

  return (
    <section className="mx-auto max-w-2xl py-16 text-center">
      <h1 className="text-4xl font-bold tracking-tight">Your job search, on autopilot</h1>
      <p className="mt-4 text-lg text-slate-600">
        Upload your resume, tell us what you&apos;re looking for, and track every application from
        first click to offer.
      </p>
      <Link href="/login" className="btn mt-8">Get started</Link>
    </section>
  );
}
