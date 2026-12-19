import type { Invoice } from "@/lib/actions/invoices"
import { sendInvoiceMessage } from "@/lib/actions/whatsapp"
import type { createClient } from "@/lib/supabase/server"

type BookingInvoiceClient = Awaited<ReturnType<typeof createClient>>

export async function ensureBookingInvoice(supabase: BookingInvoiceClient, bookingId: string) {
  // Check if invoice already exists for this booking
  const { data: existing, error: lookupError } = await supabase
    .from("invoices")
    .select("*")
    .eq("booking_id", bookingId)
    .maybeSingle()

  if (lookupError) throw lookupError
  if (existing) return existing as Invoice

  // Fetch the booking
  const { data: booking, error: bErr } = await supabase
    .from("bookings")
    .select("*")
    .eq("id", bookingId)
    .single()

  if (bErr || !booking) throw new Error("Booking not found")

  const { data, error } = await supabase
    .from("invoices")
    .insert({
      invoice_number: "",
      booking_id: bookingId,
      customer_id: booking.customer_id || null,
      customer_name: booking.customer_name,
      customer_phone: booking.customer_phone,
      outlet: booking.outlet,
      subtotal: booking.total_amount,
      discount: 0,
      tax: 0,
      total_amount: booking.total_amount,
      amount_paid: booking.amount_paid || 0,
      payment_status: booking.payment_status || "pending",
      payment_method: null,
      notes: booking.notes || null,
    })
    .select("*")
    .single()

  if (error) throw error
  return data as Invoice
}

export async function deliverBookingInvoice(supabase: BookingInvoiceClient, bookingId: string) {
  const invoice = await ensureBookingInvoice(supabase, bookingId)
  if (!invoice.customer_phone) return false
  return sendInvoiceMessage({ ...invoice, customer_phone: invoice.customer_phone })
}
