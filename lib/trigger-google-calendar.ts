import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"

export async function triggerGoogleCalendarSync() {
  const secret = process.env.CALENDAR_SYNC_SECRET
  if (!secret) return
  const url = (await readFile(join(homedir(), ".cafe-calendar", "webhook-url"), "utf8").catch(() => "")).trim()
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) return

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret }),
      signal: AbortSignal.timeout(20000),
    })
    if (!response.ok || !(await response.json()).ok) console.error("Google Calendar immediate sync did not complete")
  } catch {
    console.error("Google Calendar immediate sync unavailable")
  }
}
