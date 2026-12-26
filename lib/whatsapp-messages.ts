import "server-only"
import { confirmation, OUTLET_INFO, type ConfirmedBooking } from "@/lib/booking-confirmation"
import { createAdminClient } from "@/lib/supabase/admin"

// Hostinger uses bounded per-outlet pairing/sending operations with private
// saved sessions. The hub integration remains as a fallback on other hosts.
// Message failures must not fail booking creation or status changes.

import { hostingerWhatsAppAvailable, hostingerSession, startHostingerPairing, disconnectHostinger, whatsappOutlet, sendFromHostinger } from "@/lib/whatsapp-hostinger"
import { createClient } from "@/lib/supabase/server"

const HUB_URL = process.env.WHATSAPP_HUB_URL
const HUB_API_KEY = process.env.WHATSAPP_HUB_API_KEY

// The customer/team confirmation messages are stored as real, editable rows
// in message_templates (see migration 012) instead of hardcoded text, so
// Settings > Templates can change what actually gets sent without a
// redeploy. Falls back to a hardcoded body if the row is ever missing.
async function getTemplateBody(name: string, fallback: string): Promise<string> {
  try {
    const supabase = await createClient()
    const { data } = await supabase
      .from("message_templates")
      .select("body")
      .eq("name", name)
      .maybeSingle()
    return data?.body || fallback
  } catch {
    return fallback
  }
}

async function sendWhatsAppText(toPhone: string, text: string, outlet: string): Promise<boolean> {
  if (hostingerWhatsAppAvailable()) return sendFromHostinger(toPhone, text, undefined, outlet)
  if (!HUB_URL || !HUB_API_KEY) {
    console.warn("WhatsApp hub not configured (WHATSAPP_HUB_URL / WHATSAPP_HUB_API_KEY) - skipping send")
    return false
  }
  try {
    const res = await fetch(`${HUB_URL}/internal/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": HUB_API_KEY },
      body: JSON.stringify({ toPhone, text, outlet }),
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) {
      console.error("WhatsApp send failed", res.status, await res.text().catch(() => ""))
      return false
    }
    return true
  } catch (err) {
    console.error("WhatsApp send error", err)
    return false
  }
}

const customerTemplate = `BOOKING CONFIRMED — {outlet_name}

Hi {customer_name},

Your celebration at {outlet_name}, {outlet_city} is confirmed!

{booking_details}

Reminder: Please call us 15 minutes before your booking time for the candle-light setup.

We look forward to celebrating with you!`

const teamTemplate = `BOOKING CONFIRMED — {outlet_name}, {outlet_city}

{booking_details}

Please check the booking details and prepare the setup.
Venue: {outlet_address}
Contact: {outlet_phone}`

function phoneKey(phone: string) {
  const digits = phone.replace(/\D/g, "")
  return digits.length === 10 ? "91" + digits : digits
}

async function teamRecipients(booking: ConfirmedBooking) {
  const outlet = OUTLET_INFO[booking.outlet]
  if (!outlet) return []
  const phones = new Set([outlet.teamPhone])
  try {
    const { data, error } = await createAdminClient().from("booking_alert_staff")
      .select("phone,outlet,staff!inner(phone,outlet,is_active)")
      .in("outlet", [booking.outlet, "Both"]).eq("staff.is_active", true)
    if (error) throw error
    for (const entry of data ?? []) {
      // A new staff number or outlet needs fresh approval.
      const staff = Array.isArray(entry.staff) ? entry.staff[0] : entry.staff
      if (staff?.is_active && staff.outlet === entry.outlet && staff.phone === entry.phone &&
          (entry.outlet === booking.outlet || entry.outlet === "Both")) {
        phones.add(phoneKey(entry.phone))
      }
    }
  } catch {
    console.error("Unable to read staff alert settings. Using outlet WhatsApp only.", booking.outlet)
  }
  phones.delete(phoneKey(booking.customer_phone))
  return [...phones]
}

// The Hostinger sender locks a session per outlet. Finish each attempt
// before starting another and always try staff even if the customer fails.
export async function sendBookingNotifications(booking: ConfirmedBooking) {
  const customer = await getTemplateBody("Booking Confirmation - Customer", customerTemplate)
  const team = await getTemplateBody("Booking Confirmation - Team", teamTemplate)
  async function send(to: string, template: string, recipient: string) {
    try {
      if (await sendWhatsAppText(to, confirmation(booking, template), booking.outlet)) return
    } catch {
      // Avoid putting customer details into logs.
    }
    console.error("Booking WhatsApp failed", booking.booking_number, recipient)
  }
  await send(booking.customer_phone, customer, "customer")
  const phones = await teamRecipients(booking)
  if (!phones.length) console.error("No team recipient", booking.booking_number)
  for (const phone of phones) await send(phone, team, "team")
}

export async function sendBookingReminder(booking: {
  customer_name: string
  customer_phone: string
  outlet: string
  booking_date: string
  time_slot: string
}, timing: "day-before" | "two-hours-before") {
  const outlet = OUTLET_INFO[booking.outlet] || { name: booking.outlet, address: "" }
  const date = new Date(booking.booking_date).toLocaleDateString("en-IN", { day: "numeric", month: "long" })
  const text = `Hi ${booking.customer_name}! A reminder that your celebration at *${outlet.name}* is ${timing === "day-before" ? "tomorrow" : "in two hours"}, on ${date} at ${booking.time_slot}. See you soon! 💕`
  return sendWhatsAppText(booking.customer_phone, text, booking.outlet)
}

export async function sendReviewRequest(booking: {
  customer_name: string
  customer_phone: string
  outlet: string
}) {
  const link = booking.outlet === "Surat"
    ? "https://www.google.com/maps?cid=12802205936360113080"
    : "https://g.page/r/CVQhSBwuUUhBEBM/review"
  const text = `Hi ${booking.customer_name}! Thank you for celebrating with us at ${OUTLET_INFO[booking.outlet]?.name || booking.outlet}. If you’d like to share your experience, please leave us a Google review: ${link}`
  return sendWhatsAppText(booking.customer_phone, text, booking.outlet)
}

