"use server"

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

function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key) => vars[key] ?? match)
}

const OUTLET_INFO: Record<string, { name: string; address: string; teamPhone: string }> = {
  Surat: { name: "Hivy — Place for Celebrations", address: "Adajan, Pal Gam, Surat", teamPhone: "919727027278" },
  Vadodara: { name: "Friends Factory Cafe", address: "Sevasi - Canal Rd, Gotri, Vadodara", teamPhone: "917487888730" },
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

const CUSTOMER_CONFIRMATION_FALLBACK = `🎉 BOOKING CONFIRMED — {outlet_name}

Hi {customer_name} 👋

Your celebration at {outlet_name}, {outlet_city} is confirmed! ✨

👤 Name: {customer_name}
📞 Contact: {phone}
📅 Date: {date}
⏰ Preferred Time: {time}
🎁 Occasion: {occasion}
📦 Package: {package_name}

🕯️ Reminder: Please call us 15 minutes before your booking time for the candle-light setup/glow.

✨ We look forward to making your special moment memorable at {outlet_name}!`

function bookingVars(booking: {
  customer_name: string
  customer_phone: string
  outlet: string
  booking_date: string
  time_slot: string
  package_name?: string | null
  occasion?: string | null
}) {
  const outlet = OUTLET_INFO[booking.outlet] || { name: booking.outlet, address: "", teamPhone: "" }
  const date = new Date(booking.booking_date).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })
  return {
    outlet_name: outlet.name,
    outlet_city: booking.outlet,
    outlet_address: outlet.address,
    outlet_phone: outlet.teamPhone,
    customer_name: booking.customer_name,
    phone: booking.customer_phone,
    date,
    time: booking.time_slot,
    occasion: booking.occasion || "—",
    package_name: booking.package_name || "—",
  }
}

export async function sendBookingConfirmation(booking: {
  customer_name: string
  customer_phone: string
  outlet: string
  booking_date: string
  time_slot: string
  package_name?: string | null
  occasion?: string | null
  total_amount: number
}) {
  const template = await getTemplateBody("Booking Confirmation - Customer", CUSTOMER_CONFIRMATION_FALLBACK)
  const text = fillTemplate(template, bookingVars(booking))
  return sendWhatsAppText(booking.customer_phone, text, booking.outlet)
}

const TEAM_ALERT_FALLBACK = `🔔 NEW BOOKING CONFIRMED

A new customer booking has been received.

👤 Customer: {customer_name}
📞 Phone: {phone}
📍 City: {outlet_city}
📦 Package: {package_name}
🎁 Occasion: {occasion}
📅 Date: {date}
⏰ Time: {time}

✅ Booking Status: CONFIRMED

Please check the booking details and make the necessary arrangements for the customer's celebration.

Venue: {outlet_name}, {outlet_city}
Contact: {outlet_phone}

❤️ Every occasion turns into a forever memory under the stars.`

// Alerts the outlet's own team number whenever a booking is confirmed
// (whether from a fresh booking or a converted lead), so staff know a new
// booking landed without having to watch the CRM.
export async function sendTeamBookingAlert(booking: {
  customer_name: string
  customer_phone: string
  outlet: string
  booking_date: string
  time_slot: string
  package_name?: string | null
  occasion?: string | null
  total_amount: number
}) {
  const outlet = OUTLET_INFO[booking.outlet] || { name: booking.outlet, address: "", teamPhone: "" }
  if (!outlet.teamPhone) return false
  const template = await getTemplateBody("Booking Confirmation - Team", TEAM_ALERT_FALLBACK)
  const text = fillTemplate(template, bookingVars(booking))
  return sendWhatsAppText(outlet.teamPhone, text, booking.outlet)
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

// Pairing is restricted explicitly; the legacy role helper defaults missing roles to admin.
async function requireWhatsAppManager(outlet?: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error("Please sign in")
  const { data, error } = await supabase.from("user_roles").select("role,outlet_access,is_active").eq("id", user.id).maybeSingle()
  if (error || !data?.is_active || !["admin", "manager"].includes(data.role)) throw new Error("An active admin or manager account is required to manage WhatsApp")
  if (outlet && data.outlet_access !== "all" && data.outlet_access !== outlet) throw new Error("You cannot manage this outlet")
  return data
}

export async function getWhatsAppHubStatus(outlet?: string): Promise<{ configured: boolean; connected?: boolean; phoneNumber?: string | null }> {
  await requireWhatsAppManager(outlet)
  if (hostingerWhatsAppAvailable()) {
    if (!outlet) return { configured: true, connected: false }
    const state = hostingerSession(whatsappOutlet(outlet))
    return { configured: true, connected: state.status === "PAIRED", phoneNumber: state.phoneNumber }
  }
  if (!HUB_URL || !HUB_API_KEY) return { configured: false }
  try {
    const qs = outlet ? `?outlet=${encodeURIComponent(outlet)}` : ""
    const res = await fetch(`${HUB_URL}/internal/session${qs}`, {
      headers: { "x-api-key": HUB_API_KEY },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) return { configured: true, connected: false }
    const data = await res.json()
    return {
      configured: true,
      connected: data.session?.status === "CONNECTED",
      phoneNumber: data.session?.phoneNumber ?? null,
    }
  } catch {
    return { configured: true, connected: false }
  }
}

// Every outlet's connection status in one call, for Settings to render a
// connect/QR card per outlet instead of one global one. Sessions with
// outlet: null are the original shared/default number.
export async function getAllWhatsAppSessions(): Promise<
  Array<{ id: string; label: string; outlet: string | null; phoneNumber: string | null; status: string }>
> {
  const role = await requireWhatsAppManager()
  if (hostingerWhatsAppAvailable()) return ["Surat", "Vadodara"].filter((outlet) => role.outlet_access === "all" || role.outlet_access === outlet).map((outlet) => {
    const state = hostingerSession(whatsappOutlet(outlet))
    return { id: outlet, label: outlet, outlet, phoneNumber: state.phoneNumber ?? null, status: state.status === "PAIRED" ? "CONNECTED" : state.status }
  })
  if (!HUB_URL || !HUB_API_KEY) return []
  try {
    const res = await fetch(`${HUB_URL}/internal/sessions`, {
      headers: { "x-api-key": HUB_API_KEY },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) return []
    const data = await res.json()
    return data.sessions ?? []
  } catch {
    return []
  }
}

// Starts (or restarts) the hub's WhatsApp session so a QR code becomes
// available, then fetches it. Called from the "Connect WhatsApp" button on
// Settings so pairing never again requires calling the hub's API by hand.
// Pass outlet to pair that specific outlet's own number instead of the
// shared default (e.g. "Vadodara", "Surat" - matches OUTLET_INFO above).
export async function startWhatsAppPairing(outlet?: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireWhatsAppManager(outlet)
    if (hostingerWhatsAppAvailable()) { startHostingerPairing(whatsappOutlet(outlet)); return { ok: true } }
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Cannot start WhatsApp" } }
  if (!HUB_URL || !HUB_API_KEY) return { ok: false, error: "WhatsApp hub not configured" }
  try {
    const res = await fetch(`${HUB_URL}/internal/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": HUB_API_KEY },
      body: JSON.stringify(outlet ? { outlet } : {}),
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) return { ok: false, error: `Hub returned ${res.status}` }
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Failed to reach hub" }
  }
}

// Logs the paired WhatsApp number out of the hub (clears its saved auth),
// so a different number can be paired via "Connect WhatsApp" afterward.
export async function disconnectWhatsApp(outlet?: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireWhatsAppManager(outlet)
    if (hostingerWhatsAppAvailable()) {
      const ok = await disconnectHostinger(whatsappOutlet(outlet))
      return { ok, error: ok ? undefined : "Could not disconnect. Close any pairing dialog and try again." }
    }
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Cannot disconnect WhatsApp" } }
  if (!HUB_URL || !HUB_API_KEY) return { ok: false, error: "WhatsApp hub not configured" }
  try {
    const res = await fetch(`${HUB_URL}/internal/session/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": HUB_API_KEY },
      body: JSON.stringify(outlet ? { outlet } : {}),
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) return { ok: false, error: `Hub returned ${res.status}` }
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Failed to reach hub" }
  }
}

export async function getWhatsAppQr(outlet?: string): Promise<{ status: string; qr: string | null; phoneNumber?: string | null; error?: string }> {
  try {
    await requireWhatsAppManager(outlet)
    if (hostingerWhatsAppAvailable()) {
      const state = hostingerSession(whatsappOutlet(outlet))
      return { ...state, status: state.status === "PAIRED" ? "CONNECTED" : state.status }
    }
  } catch (error) { return { status: "ERROR", qr: null, error: error instanceof Error ? error.message : "Cannot read WhatsApp QR" } }
  if (!HUB_URL || !HUB_API_KEY) return { status: "NOT_CONFIGURED", qr: null }
  try {
    const qs = outlet ? `?outlet=${encodeURIComponent(outlet)}` : ""
    const res = await fetch(`${HUB_URL}/internal/session/qr${qs}`, {
      headers: { "x-api-key": HUB_API_KEY },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) return { status: "ERROR", qr: null }
    const data = await res.json()
    return { status: data.status, qr: data.qr ?? null, phoneNumber: data.phoneNumber ?? null }
  } catch {
    return { status: "ERROR", qr: null }
  }
}
