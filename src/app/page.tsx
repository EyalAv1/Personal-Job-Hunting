import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { getDict } from "@/lib/i18n/server";

export default async function Home() {
  const { user } = await getUser();
  if (user) redirect("/dashboard");
  const { t } = await getDict();

  return (
    <section className="mx-auto max-w-2xl py-16 text-center">
      <h1 className="text-4xl font-bold tracking-tight">{t.home.title}</h1>
      <p className="mt-4 text-lg text-slate-600">{t.home.subtitle}</p>
      <Link href="/login" className="btn mt-8">{t.home.cta}</Link>
    </section>
  );
}
