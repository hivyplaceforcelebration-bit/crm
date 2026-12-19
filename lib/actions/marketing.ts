"use server"

import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"

// ── Types ─────────────────────────────────────────────────────────────────────

export type MessageTemplate = {
  id: string
  name: string
  body: string
  category: string
  created_at: string
}

// ── Templates ─────────────────────────────────────────────────────────────────

export async function getTemplates(): Promise<MessageTemplate[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("message_templates")
    .select("*")
    .order("created_at", { ascending: false })
  return data || []
}

export async function saveTemplate(template: {
  name: string
  body: string
  category: string
}) {
  const supabase = await createClient()
  const { error } = await supabase.from("message_templates").insert(template)
  if (error) throw error
  revalidatePath("/protected/settings")
}

export async function deleteTemplate(id: string) {
  const supabase = await createClient()
  const { error } = await supabase.from("message_templates").delete().eq("id", id)
  if (error) throw error
  revalidatePath("/protected/settings")
}
