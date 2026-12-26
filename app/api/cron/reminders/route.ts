import { mkdir, open, stat, unlink } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { sendBookingReminder, sendReviewRequest } from "@/lib/whatsapp-messages"
import { bookingMessageTimes } from "@/lib/booking-message-schedule"

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const now = Date.now()
  const hour = 3600000
  const deliveryWindow = 30 * 60_000
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" })
  // Bounds include next-day reminders and overnight reservations.
  let query = createAdminClient().from("bookings")
    .select("id, customer_name, customer_phone, outlet, booking_date, time_slot, status, created_at")
    .in("status", ["confirmed", "completed"]).eq("payment_status", "paid")
    .gte("booking_date", day.format(now - 48 * hour)).lte("booking_date", day.format(now + 25 * hour))
  const outlet = req.nextUrl.searchParams.get("outlet")
  if (outlet === "Surat" || outlet === "Vadodara") query = query.eq("outlet", outlet)
  const { data, error } = await query
  if (error) return NextResponse.json({ error: "Could not load bookings" }, { status: 500 })

  const pending = (data ?? []).flatMap((booking) =>
    bookingMessageTimes(booking.booking_date, booking.time_slot)
      .filter(({ kind, due }) => due <= now && now - due < deliveryWindow &&
        due >= Date.parse(booking.created_at) && (kind === "review" || booking.status === "confirmed"))
      .map(({ kind, due }) => ({ booking, kind, due })),
  )
  if (req.nextUrl.searchParams.get("dryRun") === "1") {
    return NextResponse.json({ ok: true, total: pending.length })
  }

  const directory = join(homedir(), ".cafe-whatsapp-reminders")
  await mkdir(directory, { recursive: true, mode: 0o700 })
  let sent = 0
  let failed = 0
  for (const { booking, kind, due } of pending) {
    const legacyMarker = join(directory, `${booking.id}-${kind}`)
    const previous = await stat(legacyMarker).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error
      return null
    })
    // Existing markers represent messages sent during the old delivery window.
    if (previous && previous.mtimeMs >= due && previous.mtimeMs < due + deliveryWindow) continue

    const marker = `${legacyMarker}-${due}`
    const claim = await open(marker, "wx", 0o600).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error
      return null
    })
    if (!claim) continue
    await claim.close()
    try {
      if (kind === "review" ? await sendReviewRequest(booking) : await sendBookingReminder(booking, kind)) {
        sent++
        continue
      }
    } catch {
      console.error("Scheduled WhatsApp delivery failed", kind)
    }
    await unlink(marker)
    failed++
  }
  return NextResponse.json({ ok: true, total: pending.length, sent, failed })
}
