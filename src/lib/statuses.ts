export const STATUSES = [
  { id: "saved", label: "Saved", color: "bg-white/10 text-slate-300" },
  { id: "applied", label: "Applied", color: "bg-cyan-400/15 text-cyan-300" },
  { id: "screening", label: "Screening", color: "bg-violet-400/15 text-violet-300" },
  { id: "interview", label: "Interview", color: "bg-amber-400/15 text-amber-300" },
  { id: "offer", label: "Offer", color: "bg-emerald-400/15 text-emerald-300" },
  { id: "rejected", label: "Rejected", color: "bg-rose-400/15 text-rose-300" },
  { id: "ghosted", label: "Ghosted", color: "bg-zinc-400/15 text-zinc-300" },
  { id: "withdrawn", label: "Withdrawn", color: "bg-zinc-400/10 text-zinc-400" },
] as const;

export type ApplicationStatus = (typeof STATUSES)[number]["id"];
export const STATUS_IDS = STATUSES.map((s) => s.id) as [ApplicationStatus, ...ApplicationStatus[]];

export type Application = {
  id: string;
  company: string;
  title: string;
  url: string | null;
  location: string | null;
  source: string;
  status: ApplicationStatus;
  applied_at: string | null;
  salary: string | null;
  contact: string | null;
  notes: string | null;
  updated_at: string;
};
