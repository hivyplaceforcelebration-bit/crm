"use server"

import { after } from "next/server"
import { triggerGoogleCalendarSync } from "@/lib/trigger-google-calendar"

import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { sendBookingConfirmation, sendTeamBookingAlert, sendInvoiceMessage } from "@/lib/actions/whatsapp"
import { createInvoiceFromBooking, getInvoice } from "@/lib/actions/invoices"
import { OCCASION_LABELS } from "@/lib/occasion-labels"

export type Lead = {
  id: string
  name: string
  phone: string
  whatsapp_number: string | null
  email: string | null
  occasion_type: string
  preferred_date: string | null
  preferred_time: string | null
  package_name: string | null
  num_people: number
  outlet: string | null
  status: string
  lead_source: string
  enquiry_channel: string
  budget_range: string | null
  notes: string | null
  assigned_to: string | null
  follow_up_date: string | null
  converted_booking_id: string | null
  created_at: string
}

type LeadFilters = {
  status?: string
  source?: string
  outlet?: string
}

async function leadQuery(filters?: LeadFilters, count?: "exact") {
  const supabase = await createClient()
  let query = supabase.from("leads").select("*", { count })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })

  if (filters?.status && filters.status !== "all") query = query.eq("status", filters.status)
  if (filters?.source && filters.source !== "all") query = query.eq("lead_source", filters.source)
  if (filters?.outlet && filters.outlet !== "all") query = query.eq("outlet", filters.outlet)

  return { query }
}

export async function getLeads(filters?: LeadFilters & { limit?: number }) {
  const { query } = await leadQuery(filters)
  const { data, error } = await (filters?.limit ? query.limit(filters.limit) : query)
  if (error) throw error
  return data as Lead[]
}

export async function getLeadPage(filters: LeadFilters & { page: number; search: string }) {
  const { query } = await leadQuery(filters, "exact")
  const search = filters.search.trim().slice(0, 120).replace(/[\\"]/g, "\\$&")
  if (search) query.or(`name.ilike."%${search}%",phone.ilike."%${search}%"`)

  const start = Math.max(0, filters.page - 1) * 20
  const { data, error, count } = await query.range(start, start + 19)
  if (error) throw error
  return { leads: data as Lead[], total: count ?? 0 }
}

export async function createLead(lead: {
  name: string
  phone: string
  whatsapp_number?: string
  email?: string
  occasion_type: string
  preferred_date?: string
  preferred_time?: string
  package_name?: string
  outlet?: string
  status?: string
  lead_source: string
  enquiry_channel: string
  budget_range?: string
  notes?: string
}) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("leads")
    .insert({ ...lead, status: lead.status || "new" })
    .select()
    .single()

  if (error) throw error
  revalidatePath("/protected/leads")
  revalidatePath("/protected/dashboard")
  return data
}

export async function updateLeadStatus(id: string, status: string) {
  const supabase = await createClient()
  const { error } = await supabase
    .from("leads")
    .update({ status })
    .eq("id", id)

  if (error) throw error
  revalidatePath("/protected/leads")
}

export async function updateLead(id: string, updates: Partial<Lead>) {
  const supabase = await createClient()
  const { error } = await supabase
    .from("leads")
    .update(updates)
    .eq("id", id)

  if (error) throw error
  revalidatePath("/protected/leads")
}

export async function deleteLead(id: string) {
  const supabase = await createClient()
  const { error } = await supabase.from("leads").delete().eq("id", id)
  if (error) throw error
  revalidatePath("/protected/leads")
}

export async function convertLeadToBooking(
  leadId: string,
  booking: {
    customer_name: string
    customer_phone: string
    outlet: string
    booking_date: string
    time_slot: string
    experience_type: string
    package_id?: string
    package_name?: string
    num_people: number
    base_amount: number
    total_amount: number
    notes?: string
  }
) {
  const supabase = await createClient()

  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select("status, converted_booking_id")
    .eq("id", leadId)
    .single()
  if (leadError || !lead) throw new Error("Lead not found")
  if (lead.status === "converted" || lead.converted_booking_id) {
    throw new Error("This lead has already been converted.")
  }

  // Upsert customer by phone
  const { data: customer } = await supabase
    .from("customers")
    .upsert(
      { name: booking.customer_name, phone: booking.customer_phone, city: booking.outlet },
      { onConflict: "phone", ignoreDuplicates: true }
    )
    .select("id")
    .single()

  const linkedCustomer = customer ?? (await supabase.from("customers")
    .select("id").eq("phone", booking.customer_phone).maybeSingle()).data

  // Create booking - converting a lead means payment was collected (that's
  // what "converted" means in this workflow, unlike a fresh booking which
  // starts pending), so it's marked paid in full immediately.
  const { data: newBooking, error } = await supabase
    .from("bookings")
    .insert({
      ...booking,
      booking_number: "",
      customer_id: linkedCustomer?.id || null,
      status: "confirmed",
      payment_status: "paid",
      add_ons_amount: 0,
      amount_paid: booking.total_amount,
    })
    .select()
    .single()

  if (error) throw error

  if (linkedCustomer?.id) {
    await supabase.rpc("update_customer_stats", { p_customer_id: linkedCustomer.id })
  }

  // Mark lead converted
  await supabase
    .from("leads")
    .update({ status: "converted", converted_booking_id: newBooking.id })
    .eq("id", leadId)

  // Best-effort - a failed WhatsApp send must never fail the conversion.
  const waPayload = {
    customer_name: booking.customer_name,
    customer_phone: booking.customer_phone,
    outlet: booking.outlet,
    booking_date: booking.booking_date,
    time_slot: booking.time_slot,
    package_name: booking.package_name,
    occasion: OCCASION_LABELS[booking.experience_type] || booking.experience_type,
    total_amount: booking.total_amount,
  }
  after(async () => {
    await triggerGoogleCalendarSync()
    const results = await Promise.allSettled([
      sendBookingConfirmation(waPayload),
      sendTeamBookingAlert(waPayload),
      (async () => {
        const invoiceId = await createInvoiceFromBooking(newBooking.id)
        const invoice = await getInvoice(invoiceId)
        if (invoice.customer_phone) await sendInvoiceMessage({ ...invoice, customer_phone: invoice.customer_phone })
      })(),
    ])
    for (const result of results) {
      if (result.status === "rejected") console.error("Booking conversion follow-up failed", result.reason)
    }
  })

  revalidatePath("/protected/leads")
  revalidatePath("/protected/bookings")
  revalidatePath("/protected/invoices")
  revalidatePath("/protected/dashboard")
  return newBooking
}

export async function getLeadStats(outlet?: string) {
  const supabase = await createClient()

  // COUNT queries with head:true ask Postgres for just the row count, not
  // the rows themselves - much lighter than fetching every lead and
  // filtering in JS once the table has any real volume.
  const countFor = (status?: string) => {
    let query = supabase.from("leads").select("*", { count: "exact", head: true })
    if (outlet && outlet !== "all") query = query.eq("outlet", outlet)
    if (status) query = query.eq("status", status)
    return query
  }

  const [total, newC, contacted, qualified, converted, lost] = await Promise.all([
    countFor(),
    countFor("new"),
    countFor("contacted"),
    countFor("qualified"),
    countFor("converted"),
    countFor("lost"),
  ])

  return {
    total: total.count || 0,
    new: newC.count || 0,
    contacted: contacted.count || 0,
    qualified: qualified.count || 0,
    converted: converted.count || 0,
    lost: lost.count || 0,
  }
}
