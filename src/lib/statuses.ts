export const STATUSES = [
  { id: "saved", label: "Saved", color: "bg-slate-100 text-slate-700" },
  { id: "applied", label: "Applied", color: "bg-blue-100 text-blue-800" },
  { id: "screening", label: "Screening", color: "bg-indigo-100 text-indigo-800" },
  { id: "interview", label: "Interview", color: "bg-amber-100 text-amber-800" },
  { id: "offer", label: "Offer", color: "bg-green-100 text-green-800" },
  { id: "rejected", label: "Rejected", color: "bg-red-100 text-red-800" },
  { id: "ghosted", label: "Ghosted", color: "bg-zinc-200 text-zinc-700" },
  { id: "withdrawn", label: "Withdrawn", color: "bg-zinc-100 text-zinc-600" },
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
