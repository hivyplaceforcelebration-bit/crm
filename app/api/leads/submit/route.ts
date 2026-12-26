import { preferenceLines } from "@/lib/reservation-fields"
import { leadInput } from "@/lib/contact-validation"
import { createClient } from "@supabase/supabase-js"
import { NextRequest, NextResponse } from "next/server"
import { isOriginAllowed, corsHeaders } from "@/lib/allowed-origins"

// In-memory sliding-window rate limit, per IP. Resets when the serverless
// instance recycles — not a substitute for a shared store (e.g. Upstash) at
// scale, but it stops basic single-instance abuse without external deps.
const RATE_LIMIT_MAX = 10
const RATE_LIMIT_WINDOW_MS = 60_000
const requestLog = new Map<string, number[]>()

function isRateLimited(ip: string): boolean {
  const now = Date.now()
  const timestamps = (requestLog.get(ip) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS)
  timestamps.push(now)
  requestLog.set(ip, timestamps)
  if (requestLog.size > 5000) requestLog.clear() // crude cap on unbounded growth
  return timestamps.length > RATE_LIMIT_MAX
}

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for")
  return forwarded?.split(",")[0]?.trim() || "unknown"
}

export async function OPTIONS(request: NextRequest) {
  const origin = request.headers.get("origin")
  return new NextResponse(null, { status: 204, headers: corsHeaders(origin) })
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin")

  // In development, allow localhost
  const isDev = process.env.NODE_ENV === "development"
  const isAllowed = isDev || isOriginAllowed(origin)

  if (!isAllowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: corsHeaders(origin) })
  }

  if (isRateLimited(getClientIp(request))) {
    return NextResponse.json(
      { error: "Too many requests, please try again shortly" },
      { status: 429, headers: corsHeaders(origin) }
    )
  }

  try {
    const text = await request.text()
    if (text.length > 32000) return NextResponse.json({ error: "Form is too large" }, { status: 413, headers: corsHeaders(origin) })
    let body: unknown
    try { body = JSON.parse(text) } catch { return NextResponse.json({ error: "Invalid form" }, { status: 400, headers: corsHeaders(origin) }) }
    const parsed = leadInput.safeParse(body)
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the form" }, { status: 400, headers: corsHeaders(origin) })
    const { name, phone, occasion_type, preferred_date, outlet, lead_source, enquiry_channel, preferred_time, package_name, email, budget_range } = parsed.data
    const { partner, city, food } = parsed.data
    const notes = [preferenceLines({ partner, city, food }, true), parsed.data.notes].filter(Boolean).join("\n")
    const source_domain = origin ? new URL(origin).hostname : null

    // Use service role key so this bypasses RLS (no user session from website)
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    // Duplicate detection: skip re-insert if same phone submitted in last 24h
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    let duplicates = supabase
      .from("leads")
      .select("id, created_at")
      .eq("phone", phone)
      .gte("created_at", since24h)
    if (outlet) duplicates = duplicates.eq("outlet", outlet)
    if (partner || city || food) {
      duplicates = duplicates.eq("name", name).eq("notes", notes).eq("occasion_type", occasion_type)
      for (const [key, value] of Object.entries({ preferred_date, preferred_time, package_name })) {
        duplicates = value ? duplicates.eq(key, value) : duplicates.is(key, null)
      }
    }
    const { data: existing, error: duplicateError } = await duplicates
      .limit(1)
      .maybeSingle()

    if (duplicateError) throw duplicateError
    if (existing) {
      return NextResponse.json(
        { success: true, id: existing.id, duplicate: true },
        { status: 200, headers: corsHeaders(origin) }
      )
    }

    const { data, error } = await supabase
      .from("leads")
      .insert({
        name,
        phone,
        email: email || null,
        occasion_type: occasion_type || "other",
        preferred_date: preferred_date || null,
        preferred_time: preferred_time || null,
        package_name: package_name || null,
        outlet: outlet || null,
        status: "new",
        lead_source: lead_source || "website",
        enquiry_channel: enquiry_channel || "form",
        budget_range: budget_range || null,
        notes: notes || null,
        source_domain: source_domain || (origin ? new URL(origin).hostname : null),
      })
      .select("id")
      .single()

    if (error) throw error

    return NextResponse.json(
      { success: true, id: data.id },
      { status: 201, headers: corsHeaders(origin) }
    )
  } catch (err) {
    console.error("[leads/submit]", err)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500, headers: corsHeaders(origin) }
    )
  }
}
