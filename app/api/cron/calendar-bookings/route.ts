import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"

export async function GET(request: NextRequest) {
  const secret = process.env.CALENDAR_SYNC_SECRET
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date())
  const { data, error } = await createAdminClient()
    .from("bookings")
    .select("id, booking_number, booking_date, time_slot, outlet")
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

  return NextResponse.json({ bookings: data }, { headers: { "Cache-Control": "no-store" } })
}
