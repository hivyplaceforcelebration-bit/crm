import { NextRequest, NextResponse } from "next/server"
import { confirmation, calendarTemplate } from "@/lib/booking-confirmation"
import { createAdminClient } from "@/lib/supabase/admin"

export async function GET(request: NextRequest) {
  const secret = process.env.CALENDAR_SYNC_SECRET
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date())
  const { data, error } = await createAdminClient()
    .from("bookings")
    .select("id, booking_number, booking_date, time_slot, outlet, customer_name, customer_phone, package_name, experience_type, special_request, total_amount, num_people")
    .eq("status", "confirmed")
    .eq("payment_status", "paid")
    .in("outlet", ["Vadodara", "Surat"])
    .gte("booking_date", today)
    .order("booking_date")
    .order("id")
    .limit(1000)

  if (error || !data || data.length === 1000) {
    return NextResponse.json({ error: "Unable to load the complete booking list" }, { status: 503 })
  }

  const bookings = data.map((booking) => ({
    id: booking.id,
    booking_number: booking.booking_number,
    booking_date: booking.booking_date,
    time_slot: booking.time_slot,
    outlet: booking.outlet,
    description: confirmation(booking, calendarTemplate),
  }))
  return NextResponse.json({ bookings }, { headers: { "Cache-Control": "no-store" } })
}
