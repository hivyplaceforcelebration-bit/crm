"use server"
import { hostingerWhatsAppAvailable, hostingerSession, startHostingerPairing, disconnectHostinger, whatsappOutlet } from "@/lib/whatsapp-hostinger"
import { createClient } from "@/lib/supabase/server"
import { sendWhatsAppText } from "@/lib/whatsapp-messages"
import { customerConfirmation } from "@/lib/booking-confirmation"
const HUB_URL = process.env.WHATSAPP_HUB_URL
const HUB_API_KEY = process.env.WHATSAPP_HUB_API_KEY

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


// A manager may test only the number already paired to their own outlet.
// A synthetic message does not create a booking, invoice or calendar event.
export async function testWhatsAppConnection(outlet: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const city = whatsappOutlet(outlet)
    await requireWhatsAppManager(city)
    const state = await getWhatsAppHubStatus(city)
    if (!state.connected || !state.phoneNumber) return { ok: false, error: "Pair this outlet's WhatsApp first." }
    const phone = state.phoneNumber.replace(/\D/g, "")
    if (!/^[1-9]\d{9,14}$/.test(phone)) return { ok: false, error: "The paired number is invalid." }
    const message = "CRM CONNECTION TEST — NO BOOKING CREATED\n\n" + customerConfirmation({
      booking_number: "TEST", customer_name: "Demo Guest", customer_phone: "Sample only",
      outlet: city, booking_date: "2030-12-21", time_slot: "7:00 PM - 10:00 PM",
      package_name: "Sample package", experience_type: "birthday", total_amount: 6000,
      special_request: "Partner: Demo Partner\nCake: Yes\nFood preference: Regular\nCustomer note: Test only",
    })
    const ok = await sendWhatsAppText(phone, message, city)
    console.info("WhatsApp self-test", city, ok ? "accepted (delivery unverified)" : "failed")
    return ok ? { ok } : { ok, error: "WhatsApp did not accept the test. Check pairing or server logs." }
  } catch {
    return { ok: false, error: "Could not test WhatsApp. Check permissions or connection." }
  }
}
