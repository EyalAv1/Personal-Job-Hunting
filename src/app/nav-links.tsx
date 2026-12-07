"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/lib/i18n/client";

const ICONS: Record<string, React.ReactNode> = {
  dashboard: <path d="M4 13h6V4H4zm0 7h6v-5H4zm10 0h6v-9h-6zm0-16v5h6V4z" />,
  jobs: <path d="M10 4h4a2 2 0 0 1 2 2v1h3a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a1 1 0 0 1 1-1h3V6a2 2 0 0 1 2-2m0 3h4V6h-4z" />,
  applications: <path d="M5 4h4v16H5zm5 0h4v10h-4zm5 0h4v6h-4z" />,
  profile: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8m0 2c-4 0-7 2-7 4.5V20h14v-1.5C19 16 16 14 12 14" />,
};

const LINKS = [
  { href: "/dashboard", key: "dashboard" },
  { href: "/jobs", key: "jobs" },
  { href: "/applications", key: "applications" },
  { href: "/onboarding", key: "profile" },
] as const;

/** Main navigation: inline links on desktop, an app-style tab bar at the bottom on phones. */
export function NavLinks({ variant }: { variant: "top" | "bottom" }) {
  const { t } = useT();
  const path = usePathname();
  const active = (href: string) => path === href || path.startsWith(href + "/");

  if (variant === "top") {
    return (
      <div className="hidden items-center gap-1 md:flex">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active(l.href) ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 transition ${
              active(l.href) ? "bg-white/10 text-cyan-200" : "text-slate-300 hover:text-cyan-300"
            }`}
          >
            {t.nav[l.key]}
          </Link>
        ))}
      </div>
    );
  }

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-slate-950/85 backdrop-blur-xl md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto grid max-w-md grid-cols-4">
        {LINKS.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href}
              aria-current={active(l.href) ? "page" : undefined}
              className={`flex flex-col items-center gap-1 py-2.5 text-[11px] ${
                active(l.href) ? "text-cyan-300" : "text-slate-400"
              }`}
            >
              <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
                {ICONS[l.key]}
              </svg>
              {t.nav[l.key]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
