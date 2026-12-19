import { createClient } from "@/lib/supabase/server"
import { getCurrentUserRole, getOutlets } from "@/lib/actions/settings"
import { getInvoice } from "@/lib/actions/invoices"
import { getBooking } from "@/lib/actions/bookings"
import { canAccessRoute } from "@/lib/permissions"
import { renderInvoicePdf } from "@/lib/invoice-pdf"

export const runtime = "nodejs"

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return new Response("Sign in to view this invoice.", { status: 401 })

  const { role, outlet_access } = await getCurrentUserRole()
  if (!canAccessRoute(role, "/protected/invoices")) return new Response("Forbidden", { status: 403 })

  const { id } = await params
  const invoice = await getInvoice(id).catch(() => null)
  if (!invoice) return new Response("Invoice not found", { status: 404 })

  const booking = invoice.booking_id ? await getBooking(invoice.booking_id).catch(() => null) : null
  const city = invoice.outlet || booking?.outlet
  if (outlet_access !== "all" && outlet_access !== city) return new Response("Forbidden", { status: 403 })

  const outlets = await getOutlets()
  const outlet = outlets.find((item) => item.city === city) || null
  const pdf = await renderInvoicePdf(invoice, booking, outlet)
  const filename = (invoice.invoice_number || "invoice").replace(/[^a-z0-9_-]/gi, "-")
  const disposition = new URL(request.url).searchParams.has("download") ? "attachment" : "inline"
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="${filename}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  })
}
