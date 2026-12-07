"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getUser } from "@/lib/supabase/server";
import { STATUS_IDS } from "@/lib/statuses";
import type { Dict } from "@/lib/i18n";
import { getDict } from "@/lib/i18n/server";

export type FormState = { error?: string };

const applicationInput = (t: Dict) => z.object({
  company: z.string().trim().min(1, t.applications.errCompany),
  title: z.string().trim().min(1, t.applications.errTitle),
  url: z.string().trim().url(t.applications.errUrl).or(z.literal("")).transform((v) => v || null),
  location: z.string().trim().transform((v) => v || null),
  source: z.string().trim().min(1).default("manual"),
  status: z.enum(STATUS_IDS),
  applied_at: z.string().trim().transform((v) => (v ? new Date(v).toISOString() : null)),
  salary: z.string().trim().transform((v) => v || null),
  contact: z.string().trim().transform((v) => v || null),
  notes: z.string().trim().transform((v) => v || null),
});

async function readForm(formData: FormData) {
  const get = (k: string) => String(formData.get(k) ?? "");
  const { t } = await getDict();
  return applicationInput(t).safeParse({
    company: get("company"),
    title: get("title"),
    url: get("url"),
    location: get("location"),
    source: get("source") || "manual",
    status: get("status") || "applied",
    applied_at: get("applied_at"),
    salary: get("salary"),
    contact: get("contact"),
    notes: get("notes"),
  });
}

export async function createApplication(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");
  const parsed = await readForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const row = { ...parsed.data, user_id: user.id };
  if (row.status !== "saved" && !row.applied_at) row.applied_at = new Date().toISOString();
  const { error } = await supabase.from("applications").insert(row);
  if (error) return { error: error.message };

  revalidatePath("/applications");
  redirect("/applications");
}

export async function updateApplication(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");
  const parsed = await readForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const { error } = await supabase.from("applications").update(parsed.data).eq("id", id);
  if (error) return { error: error.message };

  revalidatePath("/applications");
  redirect("/applications");
}

export async function setStatus(id: string, status: string) {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");
  const s = z.enum(STATUS_IDS).parse(status);
  await supabase.from("applications").update({ status: s }).eq("id", id);
  revalidatePath("/applications");
}

export async function deleteApplication(id: string) {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");
  await supabase.from("applications").delete().eq("id", id);
  revalidatePath("/applications");
  redirect("/applications");
}
