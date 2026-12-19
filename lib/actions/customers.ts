"use server"

import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"

export type Customer = {
  id: string
  name: string
  phone: string
  email: string | null
  city: string
  total_spend: number
  total_bookings: number
  last_visit: string | null
  first_visit: string | null
  tags: string[]
  occasions: string[]
  consent_whatsapp: boolean
  notes: string | null
  source: string
  loyalty_points: number
  total_visits: number
  created_at: string
}

export async function getCustomers(filters?: {
  city?: string
  tag?: string
  spend?: string
  visits?: string
  search?: string
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error("Sign in to view customers.")
  const outlet = filters?.city === "Surat" || filters?.city === "Vadodara" ? filters.city : undefined
  let bookingsQuery = supabase.from("bookings").select("customer_id").not("customer_id", "is", null)
  if (outlet) bookingsQuery = bookingsQuery.eq("outlet", outlet)
  const { data: linked, error: bookingError } = await bookingsQuery
  if (bookingError) throw bookingError
  const bookingCounts = new Map<string, number>()
  for (const booking of linked ?? []) {
    bookingCounts.set(booking.customer_id, (bookingCounts.get(booking.customer_id) ?? 0) + 1)
  }

  let query = supabase.from("customers").select("*").order("total_spend", { ascending: false })
  if (outlet) {
    const linkedIds = Array.from(bookingCounts.keys())
    query = linkedIds.length ? query.or(`city.eq.${outlet},id.in.(${linkedIds.join(",")})`) : query.eq("city", outlet)
  }
  if (filters?.tag && filters.tag !== "all") {
    query = query.contains("tags", [filters.tag])
  }
  if (filters?.search) {
    const s = filters.search
    query = query.or(`name.ilike.%${s}%,phone.ilike.%${s}%,email.ilike.%${s}%`)
  }

  const { data, error } = await query
  if (error) throw error
  let customers = (data as Customer[]).map((customer) => ({ ...customer, total_bookings: bookingCounts.get(customer.id) ?? 0 }))

  // Client-side spend/visits filter
  if (filters?.spend && filters.spend !== "all") {
    customers = customers.filter((c) => {
      if (filters.spend === "high") return c.total_spend >= 50000
      if (filters.spend === "medium") return c.total_spend >= 20000 && c.total_spend < 50000
      if (filters.spend === "low") return c.total_spend < 20000
      return true
    })
  }
  if (filters?.visits && filters.visits !== "all") {
    customers = customers.filter((c) => {
      if (filters.visits === "frequent") return c.total_bookings >= 5
      if (filters.visits === "regular") return c.total_bookings >= 2 && c.total_bookings < 5
      if (filters.visits === "new") return c.total_bookings === 1
      return true
    })
  }

  return customers
}

export async function getCustomerById(id: string) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("customers")
    .select("*")
    .eq("id", id)
    .single()

  if (error) throw error
  return data as Customer
}

export async function createCustomer(customer: {
  name: string
  phone: string
  email?: string
  city?: string
  source?: string
  notes?: string
  consent_whatsapp?: boolean
  occasions?: string[]
}) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("customers")
    .insert({
      ...customer,
      city: customer.city || "Surat",
      source: customer.source || "walk-in",
      consent_whatsapp: customer.consent_whatsapp ?? true,
      tags: [],
      occasions: customer.occasions || [],
    })
    .select()
    .single()

  if (error) throw error
  revalidatePath("/protected/customers")
  return data
}

export async function updateCustomer(id: string, updates: Partial<Customer>) {
  const supabase = await createClient()
  const { error } = await supabase
    .from("customers")
    .update(updates)
    .eq("id", id)

  if (error) throw error
  revalidatePath("/protected/customers")
  revalidatePath(`/protected/customers/${id}`)
}

export async function deleteCustomer(id: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error("Sign in again to delete a customer.")
  const { data, error } = await supabase.from("customers").delete().eq("id", id).select("id").maybeSingle()
  if (error || !data) throw new Error("Could not delete this customer.")
  revalidatePath("/protected/customers")
  revalidatePath("/protected/dashboard")
}

export async function getCustomerStats(outlet?: string) {
  const customers = await getCustomers({ city: outlet })
  const totalRevenue = customers.reduce((sum, customer) => sum + (customer.total_spend || 0), 0)
  return {
    total: customers.length,
    vip: customers.filter((customer) => customer.tags?.includes("VIP")).length,
    totalRevenue,
    avgSpend: customers.length ? Math.round(totalRevenue / customers.length) : 0,
    whatsappOptIn: customers.filter((customer) => customer.consent_whatsapp).length,
  }
}

export async function getUpcomingBirthdays() {
  const supabase = await createClient()
  // Customers with "Birthday" in occasions and upcoming within 30 days
  const { data, error } = await supabase
    .from("customers")
    .select("id, name, phone, notes")
    .contains("occasions", ["Birthday"])
    .limit(5)

  if (error) return []
  return data
}

export async function getUpcomingAnniversaries() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("customers")
    .select("id, name, phone, notes")
    .contains("occasions", ["Anniversary"])
    .limit(5)

  if (error) return []
  return data
}
