const hour = 3600000

export function bookingInterval(date: string, slot: string) {
  const [first, last] = slot.split(/\s*[-–—]\s*|\s+to\s+/i)
  function parse(label?: string) {
    const match = label?.trim().match(/^(\d{1,2})(?::(\d{2})(?::\d{2})?)?\s*(AM|PM)?$/i)
    if (!match) return NaN
    const [, clock, minute = "00", period] = match
    const h = Number(clock)
    if (h > 23 || Number(minute) > 59 || (period && (h < 1 || h > 12))) return NaN
    const hours = period ? h % 12 + (period.toUpperCase() === "PM" ? 12 : 0) : h
    return Date.parse(`${date}T${String(hours).padStart(2, "0")}:${minute}:00+05:30`)
  }
  const start = parse(first)
  const end = parse(last?.replace(/\s*\(.+\)$/, ""))
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null
  const finish = end < start ? end + 24 * hour : end
  if (finish === start) return null
  return { start, finish }
}

export function bookingMessageTimes(date: string, slot: string) {
  const interval = bookingInterval(date, slot)
  if (!interval) return []
  const { start, finish } = interval
  return [
    { kind: "day-before", due: start - 24 * hour },
    { kind: "two-hours-before", due: start - 2 * hour },
    { kind: "review", due: finish + 2 * hour },
  ] as const
}
