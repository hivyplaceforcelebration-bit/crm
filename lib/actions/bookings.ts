"use server"

import { after } from "next/server"
import { bookingInterval } from "@/lib/booking-message-schedule"
import { getWebsiteBookingSlots } from "@/lib/booking-periods"
import { bookingMoments } from "@/lib/booking-form-options"
import { OCCASION_LABELS } from "@/lib/occasion-labels"
import { triggerGoogleCalendarSync } from "@/lib/trigger-google-calendar"


import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { sendBookingConfirmation, sendTeamBookingAlert } from "@/lib/actions/whatsapp"

export type Booking = {
  id: string
  booking_number: string
  customer_id: string | null
  customer_name: string
  customer_phone: string
  outlet: string
  booking_date: string
  time_slot: string
  table_zone: string | null
  experience_type: string
  package_id: string | null
  package_name: string | null
  num_people: number
  status: string
  payment_status: string
  base_amount: number
  add_ons_amount: number
  total_amount: number
  amount_paid: number
  notes: string | null
  special_request: string | null
  created_at: string
}

export async function getBooking(id: string) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("bookings")
    .select("*")
    .eq("id", id)
    .single()
  if (error) throw error
  return data as Booking
}

export async function getBookings(filters?: {
  outlet?: string
  status?: string
  date?: string
}) {
  const supabase = await createClient()
  let query = supabase
    .from("bookings")
    .select("*")
    .order("booking_date", { ascending: false })
    .order("created_at", { ascending: false })

  if (filters?.outlet && filters.outlet !== "all") {
    query = query.eq("outlet", filters.outlet)
  }
  if (filters?.status && filters.status !== "all") {
    query = query.eq("status", filters.status)
  }
  if (filters?.date) {
    query = query.eq("booking_date", filters.date)
  }

  const { data, error } = await query
  if (error) throw error
  return data as Booking[]
}

export async function getTodayBookings(outlet?: string) {
  const supabase = await createClient()
  const today = new Date().toISOString().split("T")[0]

  let query = supabase
    .from("bookings")
    .select("*")
    .eq("booking_date", today)
    .order("time_slot", { ascending: true })

  if (outlet && outlet !== "all") {
    query = query.eq("outlet", outlet)
  }

  const { data, error } = await query
  if (error) throw error
  return data as Booking[]
}

export async function updateBookingStatus(id: string, status: string) {
  const supabase = await createClient()
  const { error } = await supabase
    .from("bookings")
    .update({ status })
    .eq("id", id)

  if (error) throw error

  revalidatePath("/protected/bookings")
  revalidatePath("/protected/dashboard")
}

export async function postponeBooking(id: string, date: string, slot: string) {
  const db = await createClient()
  const { data: booking, error } = await db.from("bookings")
    .select("status, outlet, package_name, booking_date, time_slot")
    .eq("id", id).eq("status", "confirmed").maybeSingle()
  if (error || !booking) return { error: "This booking is no longer confirmed." }

  if (!getWebsiteBookingSlots(booking.outlet, booking.package_name ?? undefined).some(({ label }) => label === slot)) {
    return { error: "Choose a time from this outlet’s schedule." }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
    return { error: "Choose a valid date." }
  }
  const chosen = bookingInterval(date, slot)
  const current = bookingInterval(booking.booking_date, booking.time_slot)
  if (!chosen || chosen.start <= Date.now() || date < booking.booking_date ||
      (current && chosen.start <= current.start) || (!current && date === booking.booking_date)) {
    return { error: "Choose a future time later than the current booking." }
  }

  const { data, error: updateError } = await db.from("bookings")
    .update({ booking_date: date, time_slot: slot })
    .eq("id", id).eq("status", booking.status)
    .eq("booking_date", booking.booking_date).eq("time_slot", booking.time_slot)
    .select("id").maybeSingle()
  if (updateError || !data) return { error: "Could not postpone this booking. Refresh and try again." }

  after(triggerGoogleCalendarSync)
  revalidatePath("/protected/bookings")
  revalidatePath("/protected/dashboard")
  revalidatePath("/protected/customers")
  return { success: true }
}

export async function updatePaymentStatus(id: string, payment_status: string, amount_paid?: number) {
  const supabase = await createClient()
  if (amount_paid === undefined || !Number.isFinite(amount_paid) || amount_paid < 0) {
    throw new Error("Enter a valid payment amount.")
  }
  const { data: previous, error: readError } = await supabase.from("bookings").select("*").eq("id", id).single()
  if (readError || !previous) throw new Error("Booking not found.")
  if (amount_paid < (previous.amount_paid || 0)) throw new Error("Refresh the booking before recording another payment.")
  if (previous.status === "cancelled" || previous.status === "no_show") throw new Error("This booking is closed.")
  const fullPayment = payment_status === "paid" && amount_paid >= previous.total_amount
  const firstFullPayment = fullPayment && previous.payment_status !== "paid"
  const updates = {
    payment_status: fullPayment ? "paid" : amount_paid > 0 ? "partial" : "pending",
    amount_paid,
    ...(firstFullPayment && previous.status !== "completed" ? { status: "confirmed" } : {}),
  }
  let mutation = supabase.from("bookings").update(updates).eq("id", id)
    .eq("payment_status", previous.payment_status).eq("status", previous.status)
  mutation = previous.amount_paid === null ? mutation.is("amount_paid", null) : mutation.eq("amount_paid", previous.amount_paid)
  const { data, error } = await mutation.select("id").maybeSingle()
  if (error || !data) throw new Error("Payment changed. Refresh the booking and try again.")

  if (firstFullPayment && previous.status !== "completed") {
    after(async () => {
      await triggerGoogleCalendarSync()
      const payload = { ...previous, occasion: OCCASION_LABELS[previous.experience_type] || bookingMoments[previous.experience_type as keyof typeof bookingMoments] || previous.experience_type }
      const delivery = await Promise.allSettled([sendBookingConfirmation(payload), sendTeamBookingAlert(payload)])
      if (delivery.some((result) => result.status === "rejected" || !result.value)) {
        console.error("Booking confirmed but a WhatsApp notification failed", id)
      }
    })
  }
  revalidatePath("/protected/dashboard")
  revalidatePath("/protected/bookings")
  revalidatePath("/protected/invoices")
}

export async function deleteBooking(id: string) {
  const supabase = await createClient()
  const { error } = await supabase.from("bookings").delete().eq("id", id)
  if (error) throw error
  revalidatePath("/protected/bookings")
  revalidatePath("/protected/dashboard")
}

export async function getBookingsByWeek(startDate: string, endDate: string, outlet?: string) {
  const supabase = await createClient()
  let query = supabase
    .from("bookings")
    .select("*")
    .gte("booking_date", startDate)
    .lte("booking_date", endDate)
    .order("booking_date", { ascending: true })
    .order("time_slot", { ascending: true })

  if (outlet && outlet !== "all") {
    query = query.eq("outlet", outlet)
  }

  const { data, error } = await query
  if (error) throw error
  return data as Booking[]
}

export async function getBookingStats(outlet?: string) {
  const supabase = await createClient()
  const today = new Date().toISOString().split("T")[0]

  let todayQ = supabase
    .from("bookings")
    .select("total_amount, status, payment_status, outlet")
    .eq("booking_date", today)

  let monthQ = supabase
    .from("bookings")
    .select("total_amount, outlet")
    .gte("booking_date", new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split("T")[0])

  if (outlet && outlet !== "all") {
    todayQ = todayQ.eq("outlet", outlet)
    monthQ = monthQ.eq("outlet", outlet)
  }

  const [todayRes, monthRes] = await Promise.all([todayQ, monthQ])

  const todayBookings = todayRes.data || []
  const monthBookings = monthRes.data || []

  return {
    todayCount: todayBookings.length,
    todayRevenue: todayBookings
      .filter((b) => b.payment_status === "paid")
      .reduce((sum, b) => sum + (b.total_amount || 0), 0),
    monthRevenue: monthBookings.reduce((sum, b) => sum + (b.total_amount || 0), 0),
    confirmedToday: todayBookings.filter((b) => b.status === "confirmed").length,
  }
}
