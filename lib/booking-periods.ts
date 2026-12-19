import { formatTimeRange } from "@/lib/utils"

export const bookingPeriods = [
  { name: "Lunch", starts: ["12:00", "13:00", "14:00"] },
  { name: "Evening", starts: ["16:00", "17:00", "18:00"] },
  { name: "Dinner", starts: ["19:00", "19:30", "20:00"] },
] as const

export type BookingPeriod = (typeof bookingPeriods)[number]["name"]

export function getBookingPeriod(slot: string): BookingPeriod | undefined {
  const match = slot.match(/^\s*(\d{1,2})(?::\d{2})?\s*(AM|PM)?/i)
  if (!match) return undefined
  const [, number, period] = match
  const hour = period ? Number(number) % 12 + (period.toUpperCase() === "PM" ? 12 : 0) : Number(number)
  if (hour > 23) return undefined
  if (hour < 4 || hour >= 19) return "Dinner"
  return hour >= 16 ? "Evening" : "Lunch"
}

export function getWebsiteBookingSlots(outlet: string, packageName?: string) {
  const duration = outlet === "Surat" && /elite group setup/i.test(packageName ?? "") ? 2 : 3
  return bookingPeriods.flatMap(({ name, starts }) => starts.map((start) => {
    const [hour, minute] = start.split(":")
    const label = formatTimeRange(start, `${Number(hour) + duration}:${minute}`)
    const area = outlet === "Vadodara" ? (name === "Dinner" ? "Indoor / Rooftop" : "Indoor") : undefined
    return { name, label, area }
  }))
}
