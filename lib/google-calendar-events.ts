import { homedir } from "node:os"
import { join } from "node:path"

export const googleCalendarSnapshot = join(homedir(), ".cafe-calendar", "events.json")

export type GoogleCalendarEvent = {
  id: string
  title: string
  start: string
  end: string
  allDay: boolean
}

export type GoogleCalendarSnapshot = {
  syncedAt: string
  events: GoogleCalendarEvent[]
}
