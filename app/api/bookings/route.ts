import { NextResponse } from "next/server"
import { createBooking } from "@/lib/actions/bookings"
import { createClient } from "@/lib/supabase/server"

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Please sign in again to save the booking." }, { status: 401 })

  const booking: Parameters<typeof createBooking>[0] | null = await request.json().catch(() => null)
  if (
    typeof booking?.customer_name !== "string" || !booking.customer_name.trim() ||
    typeof booking.customer_phone !== "string" || !booking.customer_phone.trim() ||
    !["Surat", "Vadodara"].includes(booking.outlet) ||
    typeof booking.booking_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(booking.booking_date) ||
    typeof booking.time_slot !== "string" || !booking.time_slot.trim()
  ) {
    return NextResponse.json({ error: "Enter a customer name, phone, outlet, date, and time slot." }, { status: 400 })
  }

  try {
    const saved = await createBooking({
      customer_name: booking.customer_name.trim(),
      customer_phone: booking.customer_phone.trim(),
      outlet: booking.outlet,
      booking_date: booking.booking_date,
      time_slot: booking.time_slot,
      table_zone: booking.table_zone,
      experience_type: booking.experience_type || "candlelight",
      package_id: booking.package_id,
      package_name: booking.package_name,
      num_people: booking.num_people,
      base_amount: booking.base_amount,
      total_amount: booking.total_amount,
      notes: booking.notes,
      special_request: booking.special_request,
    })
    return NextResponse.json({ id: saved.id, bookingNumber: saved.booking_number }, { status: 201 })
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? error.code : undefined
    console.error("CRM booking save failed", code)
    if (code === "42501") {
      return NextResponse.json({ error: "Your account cannot save this booking for the selected outlet." }, { status: 403 })
    }
    return NextResponse.json({ error: "The booking could not be saved. Please check the details and try again." }, { status: 500 })
  }
}
