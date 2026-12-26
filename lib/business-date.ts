// Date-only CRM fields use the cafe's India business day on every server.
export function businessDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now)
}
export function businessMonthStart(now: Date = new Date()): string { return businessDate(now).slice(0, 7) + "-01" }
export function nextBusinessMonthStart(now: Date = new Date()): string {
  const [year, month] = businessDate(now).split("-").map(Number)
  return `${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, "0")}-01`
}
