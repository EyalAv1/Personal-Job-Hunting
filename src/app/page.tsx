import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { getDict } from "@/lib/i18n/server";

const ICONS = [
  <path key="1" d="M10.5 3a7.5 7.5 0 0 1 5.9 12.1l4.3 4.3-1.4 1.4-4.3-4.3A7.5 7.5 0 1 1 10.5 3m0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11" />,
  <path key="2" d="M4 4h16v12H7l-3 3zm4 4v2h8V8zm0 3v2h5v-2z" />,
  <path key="3" d="M13 2 4 14h6l-1 8 9-12h-6z" />,
];

export default async function Home() {
  const { user } = await getUser();
  if (user) redirect("/dashboard");
  const { t } = await getDict();
  const h = t.home;
  const features = [
    [h.f1Title, h.f1Body],
    [h.f2Title, h.f2Body],
    [h.f3Title, h.f3Body],
  ];

  return (
    <div className="space-y-16 py-6 sm:py-12">
      <section className="grid items-center gap-10 lg:grid-cols-[1.2fr_1fr]">
        <div className="text-center lg:text-start">
          <span className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-xs font-medium text-cyan-200">
            <span className="size-1.5 animate-pulse rounded-full bg-cyan-300" />
            {h.badge}
          </span>
          <h1 className="font-display mt-5 text-4xl font-bold leading-tight sm:text-6xl">
            {h.titleA}
            <br />
            <span className="text-glow">{h.titleB}</span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-lg text-slate-400 lg:mx-0">{h.subtitle}</p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start">
            <Link href="/login" className="btn px-6 py-3 text-base">{h.cta}</Link>
            <Link href="/login" className="btn-secondary px-6 py-3 text-base">{h.secondary}</Link>
          </div>
        </div>

        {/* A small, static preview of the dashboard's "today's mission" card. */}
        <div className="card relative mx-auto w-full max-w-sm overflow-hidden" aria-hidden="true">
          <div className="absolute -top-16 -end-16 size-48 rounded-full bg-violet-500/30 blur-3xl" />
          <p className="eyebrow">{h.previewLabel}</p>
          <div className="mt-4 flex items-center gap-5">
            <svg viewBox="0 0 120 120" className="size-28 shrink-0 -rotate-90">
              <defs>
                <linearGradient id="heroRing" x1="0" x2="1">
                  <stop offset="0%" stopColor="#22d3ee" />
                  <stop offset="100%" stopColor="#a78bfa" />
                </linearGradient>
              </defs>
              <circle cx="60" cy="60" r="50" fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="10" />
              <circle cx="60" cy="60" r="50" fill="none" stroke="url(#heroRing)" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${0.6 * 314} 314`} />
            </svg>
            <div>
              <p className="font-display text-4xl font-bold" dir="ltr">3 / 5</p>
              <p className="mt-1 text-sm text-amber-300">🔥 7</p>
            </div>
          </div>
          <div className="mt-5 space-y-2">
            {[92, 85].map((s) => (
              <div key={s} className="flex items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm">
                <span className="text-slate-300">{h.previewMatch}</span>
                <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-xs font-semibold text-emerald-300">{s}%</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {features.map(([title, body], i) => (
          <div key={title} className="card p-5">
            <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-violet-500/20 text-cyan-300 ring-1 ring-white/10">
              <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">{ICONS[i]}</svg>
            </span>
            <h2 className="font-display mt-4 font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-slate-400">{body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
