import PDFDocument from "pdfkit"
import Helvetica from "pdfkit/standard-fonts/Helvetica"
import HelveticaBold from "pdfkit/standard-fonts/HelveticaBold"
import TimesRoman from "pdfkit/standard-fonts/TimesRoman"

const registerStdFonts = (PDFDocument as typeof PDFDocument & {
  registerStdFonts: (...fonts: unknown[]) => void
}).registerStdFonts
registerStdFonts(Helvetica, HelveticaBold, TimesRoman)

import { join } from "node:path"
import ffcWordmark from "../public/invoice-assets/ffc-wordmark.json"
import { OCCASION_LABELS } from "./occasion-labels"
import type { Invoice } from "@/lib/actions/invoices"
import type { Booking } from "@/lib/actions/bookings"
import type { Outlet } from "@/lib/actions/settings"

const brands = {
  Surat: { name: "HIVY – Place for Celebrations", website: "hivy.co.in", ink: "#635127", tint: "#f8f3e5", rule: "#b59b5e" },
  Vadodara: { name: "Friends Factory Cafe", website: "friendsfactorycafe.com", ink: "#973b1d", tint: "#fbf4e9", rule: "#cb9d55" },
}

const money = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 2 })
const date = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })
const statusLabels: Record<string, string> = { paid: "Payment complete", partial: "Partially paid", pending: "Payment due", refunded: "Refunded" }

const paymentMethods: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", online: "Bank transfer" }
const invoiceTerms = [
  "Booking is confirmed upon receipt of payment.",
  "Package inclusions are as per the selected package at the time of booking.",
  "Any additional services or customisations will be charged separately.",
]

export function renderInvoicePdf(invoice: Invoice, booking: Booking | null, outlet: Outlet | null) {
  const city = invoice.outlet || booking?.outlet
  const brand = city === "Surat" || city === "Vadodara" ? brands[city] : null
  const ink = brand?.ink || "#343434"
  const tint = brand?.tint || "#f4f4f4"
  const rule = brand?.rule || "#bbbbbb"
  const title = brand?.name || outlet?.name || "Booking Invoice"
  const assets = join(process.cwd(), "public", "invoice-assets")
  const document = new PDFDocument({
    size: "A4",
    margin: 0,
    info: { Title: `Invoice ${invoice.invoice_number}`, Author: title },
  })
  const left = 48
  const width = document.page.width - left * 2
  const right = left + width
  const muted = "#5f574d"
  const dark = "#241e19"
  const draw = (value: string, x: number, y: number, w: number, options: {
    size?: number; bold?: boolean; color?: string; right?: boolean; height?: number; font?: string
  } = {}) => {
    document.font(options.font || (options.bold ? "Helvetica-Bold" : "Helvetica"))
      .fontSize(options.size || 10).fillColor(options.color || dark)
      .text(value, x, y, {
        width: w, height: options.height || 18, ellipsis: true,
        align: options.right ? "right" : "left",
      })
  }
  const line = (y: number) => document.moveTo(left, y).lineTo(right, y).strokeColor(rule).lineWidth(0.6).stroke()
  const displayDate = (value?: string | null) => value ? date.format(new Date(value)) : "—"
  const amount = (value: number) => `INR ${money.format(value || 0)}`

  document.rect(0, 0, document.page.width, 188).fill(tint)
  document.rect(0, 0, document.page.width, 6).fill(rule)
  if (city === "Surat") {
    document.image(join(assets, "hivy.png"), left, 37, { fit: [118, 72] })
  } else if (city === "Vadodara") {
    ffcWordmark.paths.forEach((line, index) => {
      for (const glyph of line) {
        document.save().translate(left + glyph.x, 48 + index * 20 - glyph.y)
          .scale(ffcWordmark.scale, -ffcWordmark.scale).path(glyph.path).fill("#b45309").restore()
      }
    })
  } else {
    draw(title, left, 52, 220, { bold: true, size: 16, height: 45 })
  }

  draw("Invoice", right - 225, 44, 225, { right: true, size: 33, font: "Times-Roman", color: ink, height: 42 })
  draw(invoice.invoice_number, right - 210, 92, 210, { right: true, bold: true, size: 12 })
  draw(`Issued ${displayDate(invoice.created_at)}`, right - 210, 114, 210, { right: true, color: muted })
  draw(outlet?.address || city || "", left, 112, 275, { color: muted, height: 43, size: 9 })
  draw([outlet?.phone, outlet?.email, brand?.website].filter(Boolean).join("  ·  "), left, 159, width, { color: ink, size: 9, height: 26 })

  const half = width / 2
  draw("BILL TO", left, 207, half, { bold: true, color: ink, size: 9 })
  draw(invoice.customer_name, left, 228, half - 18, { bold: true, size: 14, height: 35 })
  draw(invoice.customer_phone || "", left, 264, half, { color: muted })

  if (city) draw(`${city} outlet`, left, 281, half - 18, { color: muted, size: 9 })
  draw("BOOKING DETAILS", left + half, 207, half, { bold: true, color: ink, size: 9 })
  const experience = booking?.experience_type
  const bookingDetails = [
    ["Reference", booking?.booking_number],
    ["Venue", [title, city].filter(Boolean).join(", ")],
    ["Occasion", experience && (OCCASION_LABELS[experience] || experience.replace(/[_-]/g, " "))],
    ["Booking date", booking && displayDate(booking.booking_date)],
    ["Time", booking?.time_slot],
  ]
  bookingDetails.forEach(([label, value], index) => {
    const y = 225 + index * 16
    draw(label || "", left + half, y, 65, { size: 9, color: muted })
    draw(value || "—", left + half + 68, y, half - 68, { size: 9 })
  })

  document.roundedRect(left, 320, width, 33, 5).fill(tint)
  draw("DESCRIPTION", left + 12, 332, 230, { color: ink, bold: true, size: 9 })
  draw("QTY", right - 235, 332, 42, { color: ink, bold: true, size: 9, right: true })
  draw("RATE", right - 185, 332, 78, { color: ink, bold: true, size: 9, right: true })
  draw("AMOUNT", right - 93, 332, 81, { color: ink, bold: true, size: 9, right: true })
  draw(booking?.package_name || "Celebration booking", left + 12, 367, width - 252, { bold: true, height: 39 })
  draw("1", right - 235, 367, 42, { right: true })
  draw(amount(invoice.subtotal), right - 185, 367, 78, { right: true, size: 9 })
  draw(amount(invoice.subtotal), right - 103, 367, 91, { right: true, size: 9 })
  line(409)

  const totals: [string, number][] = [
    ["Subtotal", invoice.subtotal],
    ["Discount", invoice.discount ? -invoice.discount : 0],
    ["Tax", invoice.tax],
    ["Total", invoice.total_amount],
    ["Amount paid", invoice.amount_paid],
  ]
  draw("PAYMENT", left, 432, 230, { bold: true, color: ink, size: 9 })
  const method = invoice.payment_method
  draw(`Method: ${method ? paymentMethods[method] || method : "Not recorded"}`, left, 450, 225, { color: muted })
  draw(`Status: ${statusLabels[invoice.payment_status] || "Not recorded"}`, left, 469, 225, { bold: true })
  if (invoice.due_date) draw(`Due date: ${displayDate(invoice.due_date)}`, left, 488, 225, { color: muted })

  totals.forEach(([label, value], index) => {
    const y = 430 + index * 20
    draw(label, right - 224, y, 110, { bold: label === "Total" })
    draw(amount(value), right - 108, y, 96, { right: true, bold: label === "Total" })
  })

  document.roundedRect(left, 536, width, 42, 6).fill(tint)
  draw("Balance due", left + 13, 551, 220, { bold: true, color: ink })
  draw(amount(Math.max(0, invoice.total_amount - invoice.amount_paid)), right - 145, 547, 132, { right: true, bold: true, size: 15, color: ink, height: 24 })

  draw("TERMS & NOTES", left, 606, width, { bold: true, color: ink, size: 9 })
  const retention = invoice.payment_status === "paid"
    ? "Please retain this invoice as proof of payment."
    : "Please retain this invoice for your records."
  const terms = [...invoiceTerms, retention]
  terms.forEach((term, index) => {
    draw(`•  ${term}`, left, 625 + index * 15, width, { color: muted, size: 9 })
  })
  if (invoice.notes) {
    draw(invoice.notes, left, 690, width, { color: muted, size: 9, height: 60 })
  }
  line(765)
  draw(`Thank you for celebrating with ${title}.`, left, 780, width, { color: muted, size: 9 })

  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = []
    document.on("data", (chunk: Buffer) => chunks.push(chunk))
    document.on("error", reject)
    document.on("end", () => resolve(Buffer.concat(chunks)))
    document.end()
  })
}
