import { bookingMoments } from "./booking-form-options"
import { OCCASION_LABELS } from "./occasion-labels"
import { preferencesFrom } from "./reservation-fields"

export type ConfirmedBooking = {
  booking_number: string
  customer_name: string
  customer_phone: string
  outlet: string
  booking_date: string
  time_slot: string
  package_name?: string | null
  experience_type: string
  special_request?: string | null
  num_people?: number | null
  total_amount: number
}

export const OUTLET_INFO: Record<string, { name: string; address: string; teamPhone: string }> = {
  Surat: { name: "Hivy — Place for Celebrations", address: "Adajan, Pal Gam, Surat", teamPhone: "919727027278" },
  Vadodara: { name: "Friends Factory Cafe", address: "Sevasi - Canal Rd, Gotri, Vadodara", teamPhone: "917487888730" },
}

const fields = {
  customer_name: "Name", partner_name: "Partner Name", phone: "Contact", customer_city: "Customer City",
  date: "Date", time: "Preferred Time", occasion: "Occasion", package_name: "Package",
  food_preference: "Food Preference", cake: "Cake", guests: "Guests", amount: "Amount paid",
  booking_number: "Booking reference",
}

export function confirmation(booking: ConfirmedBooking, template: string) {
  const venue = OUTLET_INFO[booking.outlet]
  const prefs = preferencesFrom(booking.special_request)
  const moment = booking.experience_type
  const values: Record<string, string> = {
    outlet_name: venue?.name || booking.outlet,
    outlet_city: booking.outlet,
    outlet_address: venue?.address || "",
    outlet_phone: venue?.teamPhone || "",
    customer_name: booking.customer_name,
    partner_name: prefs.partner,
    customer_city: prefs.city,
    phone: booking.customer_phone,
    date: new Date(booking.booking_date + "T12:00:00+05:30").toLocaleDateString("en-IN", {
      day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata",
    }),
    time: booking.time_slot,
    occasion: bookingMoments[moment as keyof typeof bookingMoments] || OCCASION_LABELS[moment] || moment,
    package_name: booking.package_name || "",
    food_preference: prefs.food,
    cake: prefs.cake,
    guests: booking.num_people ? String(booking.num_people) : "",
    amount: booking.total_amount > 0 ? "₹" + Number(booking.total_amount).toLocaleString("en-IN") : "",
    booking_number: booking.booking_number,
  }
  // Preserve editable copy while filling gaps in older, icon-labelled templates.
  const lines = template.split(/\r?\n/).map(line =>
    line.replace(/^(?:\p{Extended_Pictographic}\uFE0F?\s*)+(?=[^:]{1,32}:)/u, "")
  )
  const details: string[] = []
  const missing: string[] = []
  let insertAt = -1
  for (const [key, label] of Object.entries(fields)) {
    const token = "{" + key + "}"
    const index = lines.findIndex(line => line.includes(":") && line.includes(token))
    if (index >= 0) {
      insertAt = Math.max(index, insertAt)
      if (!values[key]) lines[index] = ""
    }
    if (!values[key]) continue
    const field = label + ": " + token
    details.push(field)
    if (index < 0 && !template.includes("{booking_details}")) missing.push(field)
  }
  if (missing.length) lines.splice(insertAt < 0 ? lines.length : insertAt + 1, 0, ...missing)
  if (!/booking confirmed/i.test(template)) lines.unshift("BOOKING CONFIRMED — {outlet_name}", "")
  return lines.join("\n").replaceAll("{booking_details}", details.join("\n"))
    .replace(/\{(\w+)\}/g, (match, key) => Object.hasOwn(values, key) ? values[key] : match)
    .replace(/\n{3,}/g, "\n\n").trim()
}


// Customer-facing booking confirmation uses a compact, allowlisted format.
// Internal notes, city, booking reference, and other staff fields stay out of it.
export function customerConfirmation(booking: ConfirmedBooking) {
  const prefs = preferencesFrom(booking.special_request)
  const moment = booking.experience_type
  const date = new Date(booking.booking_date + "T12:00:00+05:30").toLocaleDateString("en-IN", {
    day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata",
  })
  const clientNames = [booking.customer_name, prefs.partner].filter(Boolean).join(" and ")
  const packageAmount = booking.total_amount > 0 ? "₹" + Number(booking.total_amount).toLocaleString("en-IN") : ""
  const packageSummary = packageAmount && booking.package_name
    ? `${packageAmount} (${booking.package_name})`
    : packageAmount || booking.package_name || "Not specified"
  const occasion = bookingMoments[moment as keyof typeof bookingMoments] || OCCASION_LABELS[moment] || moment
  const customerNote = (booking.special_request || "").match(/^\s*Customer note:\s*([^\r\n]+)$/im)?.[1]?.trim()

  return [
    `Hi ${booking.customer_name},`,
    "",
    `Your celebration booking at ${OUTLET_INFO[booking.outlet]?.name || booking.outlet}, ${booking.outlet} is CONFIRMED!`,
    "",
    `Date: ${date}`,
    `Client Name: ${clientNames}`,
    `Package: ${packageSummary}`,
    `Occasion: ${occasion}`,
    `Time: ${booking.time_slot}`,
    `Cake: ${prefs.cake || "Not specified"}`,
    `Food: ${prefs.food || "Not specified"}`,
    `Phone: ${booking.customer_phone}`,
    ...(customerNote ? ["", `Note: ${customerNote}`] : []),
    "",
    "Reminder: Please call us 15 minutes before your booking time for the candle-light setup.",
    "",
    "We look forward to celebrating with you!",
  ].join("\n")
}

export const calendarTemplate = `BOOKING CONFIRMED — {outlet_name}, {outlet_city}

{booking_details}

Venue: {outlet_address}
Venue phone: {outlet_phone}
Reminder: Call 15 minutes before arrival for candle setup.`
