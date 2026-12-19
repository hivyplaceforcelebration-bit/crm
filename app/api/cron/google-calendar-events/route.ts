import { mkdir, rename, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import { randomUUID } from "node:crypto"
import { NextResponse } from "next/server"
import { googleCalendarSnapshot, type GoogleCalendarEvent } from "@/lib/google-calendar-events"

function isEvent(value: unknown): value is GoogleCalendarEvent {
  if (!value || typeof value !== "object") return false
  const { id, title, start, end, allDay } = value as Partial<GoogleCalendarEvent>
  return typeof id === "string" && id.length <= 400 && typeof title === "string" && title.length <= 250 &&
    typeof start === "string" && Number.isFinite(Date.parse(start)) && typeof end === "string" &&
    Date.parse(end) > Date.parse(start) && typeof allDay === "boolean"
}

export async function POST(request: Request) {
  const secret = process.env.CALENDAR_SYNC_SECRET
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  const raw = await request.text()
  if (raw.length > 600_000) return NextResponse.json({ error: "Calendar snapshot is too large" }, { status: 413 })
  let events: unknown
  try {
    events = JSON.parse(raw)
  } catch {
    return NextResponse.json({ error: "Invalid calendar snapshot" }, { status: 400 })
  }
  if (!Array.isArray(events) || events.length > 1500 || !events.every(isEvent)) {
    return NextResponse.json({ error: "Invalid calendar events" }, { status: 400 })
  }
  const tempFile = `${googleCalendarSnapshot}.${randomUUID()}`
  await mkdir(dirname(googleCalendarSnapshot), { recursive: true, mode: 0o700 })
  await writeFile(tempFile, JSON.stringify({ syncedAt: new Date().toISOString(), events }), { mode: 0o600 })
  await rename(tempFile, googleCalendarSnapshot)
  return NextResponse.json({ ok: true, total: events.length })
}
