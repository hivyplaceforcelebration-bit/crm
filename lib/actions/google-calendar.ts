"use server"

import { readFile } from "node:fs/promises"
import { createClient } from "@/lib/supabase/server"
import { getCurrentUserRole } from "@/lib/actions/settings"
import { googleCalendarSnapshot, type GoogleCalendarSnapshot } from "@/lib/google-calendar-events"

export async function getFfcCalendarEvents(start: string, end: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) return null
  const { outlet_access } = await getCurrentUserRole()
  if (outlet_access !== "Vadodara" && outlet_access !== "all") return null

  const snapshot = await readFile(googleCalendarSnapshot, "utf8").catch(() => null)
  if (!snapshot) return null
  const { syncedAt, events } = JSON.parse(snapshot) as GoogleCalendarSnapshot
  const format = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" })
  return {
    syncedAt,
    events: events.filter((event) => format.format(new Date(event.start)) <= end &&
      format.format(new Date(Date.parse(event.end) - 1)) >= start),
  }
}
