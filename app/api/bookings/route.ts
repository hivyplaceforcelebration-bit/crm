import { after, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { foodOptions, bookingMoments } from "@/lib/booking-form-options"
import { getWebsiteBookingSlots } from "@/lib/booking-periods"
import { sendBookingConfirmation, sendTeamBookingAlert } from "@/lib/actions/whatsapp"
import { deliverBookingInvoice } from "@/lib/booking-invoice"
import { triggerGoogleCalendarSync } from "@/lib/trigger-google-calendar"

const bookingForm = z.object({
  name: z.string().trim().min(2).max(100),
  partner: z.string().trim().min(2).max(100),
  phone: z.string().regex(/^[6-9]\d{9}$/),
  city: z.string().trim().min(1).max(100),
  outlet: z.enum(["Vadodara", "Surat"]),
  packageId: z.string().uuid(),
  moment: z.string().refine((value) => Object.hasOwn(bookingMoments, value)),
  food: z.enum(foodOptions),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  slot: z.string().min(1).max(60),
})

export async function POST(request: Request) {
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return NextResponse.json({ error: "Sign in again to save the booking." }, { status: 401 })

  const parsed = bookingForm.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Complete all reservation fields, including a valid Indian mobile number." }, { status: 400 })
  const form = parsed.data
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date())
  if (form.date < today || !Number.isFinite(Date.parse(form.date)) || new Date(form.date).toISOString().slice(0, 10) !== form.date) {
    return NextResponse.json({ error: "Choose today or a future date." }, { status: 400 })
  }

  const { data: pkg } = await db.from("packages").select("id,name,base_price,max_people").eq("id", form.packageId)
    .eq("outlet", form.outlet).eq("is_active", true).maybeSingle()
  if (!pkg || !getWebsiteBookingSlots(form.outlet, pkg.name).some((slot) => slot.label === form.slot)) {
    return NextResponse.json({ error: "Select a package and time that match this outlet." }, { status: 400 })
  }
  // Reuse accessible customer records without changing their existing profile.
  const { data: customer } = await db.from("customers")
    .upsert({ name: form.name, phone: form.phone, city: form.outlet }, { onConflict: "phone", ignoreDuplicates: true })
    .select("id").maybeSingle()
  const existingCustomer = customer ?? (await db.from("customers").select("id").eq("phone", form.phone).maybeSingle()).data
  const { data: booking, error } = await db.from("bookings").insert({
    booking_number: "",
    customer_id: existingCustomer?.id ?? null,
    customer_name: form.name,
    customer_phone: form.phone,
    outlet: form.outlet,
    booking_date: form.date,
    time_slot: form.slot,
    experience_type: form.moment,
    package_id: pkg.id,
    package_name: pkg.name,
    num_people: pkg.max_people || 2,
    status: "confirmed",
    payment_status: "paid",
    amount_paid: pkg.base_price,
    base_amount: pkg.base_price,
    total_amount: pkg.base_price,
    special_request: `Partner: ${form.partner}\nCustomer city: ${form.city}\nFood preference: ${form.food}`,
  }).select("id,booking_number").single()
  if (error) {
    console.error("Could not save confirmed booking", error.code)
    return NextResponse.json({ error: "Could not save the booking." }, { status: 500 })
  }
  after(async () => {
    if (existingCustomer) await db.rpc("update_customer_stats", { p_customer_id: existingCustomer.id })
    await triggerGoogleCalendarSync()
    const payload = {
      customer_name: form.name,
      customer_phone: form.phone,
      outlet: form.outlet,
      booking_date: form.date,
      time_slot: form.slot,
      package_name: pkg.name,
      occasion: bookingMoments[form.moment as keyof typeof bookingMoments],
      total_amount: pkg.base_price,
    }
    const confirmation = await sendBookingConfirmation(payload).catch(() => false)
    const teamAlert = await sendTeamBookingAlert(payload).catch(() => false)
    const [invoice] = await Promise.allSettled([deliverBookingInvoice(db, booking.id)])
    if (invoice.status === "rejected" || !invoice.value) {
      console.error("Booking saved but invoice delivery failed", booking.booking_number)
    }
    if (confirmation && teamAlert) {
      console.info("WhatsApp accepted booking confirmation and team alert", booking.booking_number)
    } else {
      console.error("Booking confirmed but a WhatsApp notification failed", booking.booking_number)
    }
  })
  revalidatePath("/protected/bookings")
  revalidatePath("/protected/dashboard")
  revalidatePath("/protected/invoices")
  return NextResponse.json({ booking_number: booking.booking_number }, { status: 201 })
}
