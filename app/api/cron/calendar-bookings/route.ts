import { NextRequest, NextResponse } from "next/server"
import { bookingMoments } from "@/lib/booking-form-options"
import { OCCASION_LABELS } from "@/lib/occasion-labels"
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

  const bookings = data.map(({ customer_name, customer_phone, package_name, experience_type, special_request, total_amount, num_people, ...booking }) => {
    const fields = (special_request ?? "").split("\n")
    const value = (key: string) => fields.find((line: string) => line.toLowerCase().startsWith(key.toLowerCase() + ":"))?.split(":").slice(1).join(":").trim()
    const occasion = bookingMoments[experience_type as keyof typeof bookingMoments] || OCCASION_LABELS[experience_type] || experience_type
    const venue = booking.outlet === "Surat" ? "HIVY – Place for Celebrations" : "Friends Factory Cafe"
    const description = [
      `Confirmed booking at ${venue}`,
      "",
      "Booking details",
      `Reference: ${booking.booking_number}`,
      `Date: ${new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" }).format(new Date(booking.booking_date + "T12:00:00+05:30"))}`,
      `Client: ${[customer_name, value("Partner")].filter(Boolean).join(" & ")}`,
      package_name && `Package: ${package_name}`,
      `Time: ${booking.time_slot} IST`,
      value("Cake") && `Cake: ${value("Cake")}`,
      occasion && `Occasion: ${occasion}`,
      value("Food preference") && `Food: ${value("Food preference")}`,
      num_people && `Guests: ${num_people}`,
      customer_phone && `Phone: ${customer_phone}`,
      total_amount > 0 && `Amount paid: ₹${Number(total_amount).toLocaleString("en-IN")}`,
      "",
      "Setup reminder: Call 15 minutes before arrival for candle setup.",
    ].filter((line) => line === "" || Boolean(line)).join("\n")
    return { ...booking, description }
  })
  return NextResponse.json({ bookings }, { headers: { "Cache-Control": "no-store" } })
}
