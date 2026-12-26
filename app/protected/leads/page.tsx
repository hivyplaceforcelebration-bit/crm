"use client"

import { bookingMoments, foodOptions } from "@/lib/booking-form-options"
import { preferenceLines, preferencesFrom, type Preferences } from "@/lib/reservation-fields"

import { businessDate } from "@/lib/business-date"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Plus, Search, Filter, Phone,
  MoreHorizontal, Clock, RefreshCw, Users, Target,
  Zap, CheckCircle2, IndianRupee, ChevronLeft, ChevronRight,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog, DialogContent, DialogDescription, DialogHeader,
  DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import { Separator } from "@/components/ui/separator"
import {
  getLeadPage, createLead, updateLeadStatus, deleteLead, getLeadStats,
  convertLeadToBooking, type Lead,
} from "@/lib/actions/leads"
import { getPackages, type Package } from "@/lib/actions/packages"
import { getWebsiteBookingSlots } from "@/lib/booking-periods"
import { useBrand } from "@/hooks/use-brand"
import { toast } from "sonner"
import Link from "next/link"

// ─── Config ────────────────────────────────────────────────────────────────

const statusConfig: Record<string, { label: string; color: string; dot: string }> = {
  new:       { label: "New",       color: "bg-blue-50 text-blue-700 border-blue-200",     dot: "bg-blue-500" },
  contacted: { label: "Contacted", color: "bg-amber-50 text-amber-700 border-amber-200",  dot: "bg-amber-500" },
  qualified: { label: "Qualified", color: "bg-purple-50 text-purple-700 border-purple-200", dot: "bg-purple-500" },
  converted: { label: "Converted", color: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500" },
  lost:      { label: "Lost",      color: "bg-red-50 text-red-700 border-red-200",         dot: "bg-red-500" },
}

const occasionEmoji: Record<string, string> = {
  candlelight: "🕯️", birthday: "🎂", anniversary: "💑",
  proposal: "💍", private_celebration: "🎉", other: "✨",
}

const sourceColors: Record<string, string> = {
  instagram: "bg-pink-50 text-pink-700 border-pink-200",
  facebook:  "bg-blue-50 text-blue-700 border-blue-200",
  google:    "bg-orange-50 text-orange-700 border-orange-200",
  whatsapp:  "bg-green-50 text-green-700 border-green-200",
  referral:  "bg-emerald-50 text-emerald-700 border-emerald-200",
  walkin:    "bg-gray-50 text-gray-700 border-gray-200",
  website:   "bg-violet-50 text-violet-700 border-violet-200",
}

const PIPELINE_STAGES = ["new", "contacted", "qualified", "converted", "lost"]

const DEFAULT_BOOKING_REMINDER = "🕯️ Reminder: Please call us 15 minutes before your booking time for the candle-light setup/glow."

const defaultAddForm = {
  name: "", phone: "", email: "", partner: "", city: "", food: "", cake: "",
  occasion_type: "candlelight", preferred_date: "", preferred_time: "", package_name: "", outlet: "",
  lead_source: "instagram", enquiry_channel: "dm",
  notes: "",
}

// ─── Convert Dialog ─────────────────────────────────────────────────────────

function ReservationPreferences({ value, change }: {
  value: Preferences
  change: (key: keyof Preferences, value: string) => void
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="grid gap-1.5">Partner name
        <Input maxLength={100} value={value.partner} onChange={e => change("partner", e.target.value)} />
      </label>
      <label className="grid gap-1.5">Customer city
        <Input maxLength={100} value={value.city} onChange={e => change("city", e.target.value)} />
      </label>
      <label className="grid gap-1.5">Food preference
        <select className="h-9 rounded-md border bg-background px-2" value={value.food} onChange={e => change("food", e.target.value)}>
          <option value="">Unspecified</option>
          {value.food && !foodOptions.some(food => food === value.food) && <option>{value.food}</option>}
          {foodOptions.map(food => <option key={food}>{food}</option>)}
        </select>
      </label>
      <label className="grid gap-1.5">Cake
        <Input maxLength={100} value={value.cake} onChange={e => change("cake", e.target.value)} />
      </label>
    </div>
  )
}

function ConvertDialog({
  lead,
  packages,
  onSuccess,
  onClose,
}: {
  lead: Lead
  packages: Package[]
  onSuccess: () => void
  onClose: () => void
}) {
  const { activeCity } = useBrand()
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState<{ booking_number: string; id: string } | null>(null)
  const initialOutlet = lead.outlet || (activeCity === "all" ? "Vadodara" : activeCity)
  const requestedPackage = lead.package_name || lead.notes?.match(/^\s*\*?(?:selected )?package:\*?\s*(.+)$/im)?.[1].replace(/\s*\(Rs\..*$/, "")
  const requestedTime = lead.preferred_time || lead.notes?.match(/^\s*\*?preferred time:\*?\s*(.+)$/im)?.[1]
  const matchedPackage = packages.find((pkg) => pkg.is_active && (!pkg.outlet || pkg.outlet === initialOutlet) &&
    requestedPackage?.toLowerCase().replace(/ \(indoor\)$/, "") === pkg.name.toLowerCase().replace(/ \(indoor\)$/, ""))
  const startKey = (label: string) => {
    const parts = label.match(/^\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i)
    return parts ? `${parts[1]}:${parts[2] || "00"} ${parts[3].toUpperCase()}` : ""
  }
  const initialSlots = getWebsiteBookingSlots(initialOutlet, matchedPackage?.name)
  const matchedSlot = initialSlots.find((slot) => startKey(slot.label) === startKey(requestedTime || ""))
  const [form, setForm] = useState({
    ...preferencesFrom(lead.notes),
    booking_date: lead.preferred_date || "",
    time_slot: matchedSlot?.label || "",
    outlet: initialOutlet,
    package_id: matchedPackage?.id || "",
    num_people: String(lead.num_people || 2),
    base_amount: matchedPackage ? String(matchedPackage.base_price) : "",
    notes: DEFAULT_BOOKING_REMINDER,
  })

  const selectedPkg = packages.find((p) => p.id === form.package_id)
  const slots = getWebsiteBookingSlots(form.outlet, selectedPkg?.name)

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))

  const changePackage = (packageId: string) => {
    const pkg = packages.find((item) => item.id === packageId)
    setForm((previous) => ({
      ...previous,
      package_id: packageId,
      base_amount: pkg ? String(pkg.base_price) : "",
      time_slot: getWebsiteBookingSlots(previous.outlet, pkg?.name)
        .find((slot) => startKey(slot.label) === startKey(previous.time_slot))?.label || "",
    }))
  }

  const handleConvert = async () => {
    if (!form.booking_date || !form.time_slot || !form.outlet || !form.base_amount) {
      toast.error("Date, time slot, outlet and amount are required")
      return
    }
    setSaving(true)
    try {
      const booking = await convertLeadToBooking(lead.id, {
        customer_name: lead.name,
        customer_phone: lead.phone,
        outlet: form.outlet,
        booking_date: form.booking_date,
        time_slot: form.time_slot,
        experience_type: lead.occasion_type,
        package_id: form.package_id || undefined,
        package_name: selectedPkg?.name || undefined,
        num_people: parseInt(form.num_people) || 2,
        base_amount: parseFloat(form.base_amount) || 0,
        total_amount: parseFloat(form.base_amount) || 0,
        special_request: preferenceLines(form) || undefined,
        notes: form.notes || undefined,
      })
      setDone({ booking_number: booking.booking_number, id: booking.id })
      onSuccess()
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to convert lead")
    } finally {
      setSaving(false)
    }
  }

  if (done) {
    return (
      <div className="flex flex-col items-center justify-center py-10 gap-4 text-center">
        <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center">
          <CheckCircle2 className="w-8 h-8 text-emerald-600" />
        </div>
        <div>
          <h3 className="text-lg font-semibold">Booking Created &amp; Marked Paid!</h3>
          <p className="text-muted-foreground text-sm mt-1">
            {lead.name}&apos;s lead has been converted — payment recorded in full, and an invoice has been sent to them on WhatsApp.
          </p>
          {done.booking_number && (
            <p className="text-xs text-muted-foreground mt-1 font-mono">#{done.booking_number}</p>
          )}
        </div>
        <div className="flex gap-2 mt-2">
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button asChild>
            <Link href="/protected/bookings">
              View Booking <ChevronRight className="w-4 h-4 ml-1" />
            </Link>
          </Button>
        </div>
      </div>
    )
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center">
            <Zap className="w-4 h-4 text-emerald-600" />
          </div>
          Convert to Booking
        </DialogTitle>
        <DialogDescription>
          Create a confirmed booking from this lead. Details are pre-filled from the enquiry.
          Converting marks the full amount as <strong>paid</strong> and sends the customer an invoice on WhatsApp — only convert once payment is actually in hand.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-5 py-2">
        {/* Customer (read-only) */}
        <div className="rounded-xl bg-muted/50 px-4 py-3 space-y-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Customer</p>
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold">{lead.name}</p>
              <p className="text-sm text-muted-foreground">{lead.phone}</p>
            </div>
            <Badge className={`border ${statusConfig[lead.status]?.color || ""}`}>
              {occasionEmoji[lead.occasion_type] || "✨"} {lead.occasion_type}
            </Badge>
          </div>
        </div>

        <Separator />

        <ReservationPreferences value={form} change={set} />
        {/* Booking Details */}
        <div className="space-y-4">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Booking Details</p>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Date *</Label>
              <Input
                type="date"
                value={form.booking_date}
                min={businessDate()}
                onChange={(e) => set("booking_date", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Outlet *</Label>
              <Select value={form.outlet} onValueChange={(outlet) => setForm((f) => ({ ...f, outlet, package_id: "", base_amount: "", time_slot: "" }))}>
                <SelectTrigger><SelectValue placeholder="Select outlet" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Vadodara">Friends Factory — Vadodara</SelectItem>
                  <SelectItem value="Surat">HIVY — Surat</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Time Slot *</Label>
            <Select value={form.time_slot} onValueChange={(v) => set("time_slot", v)}>
              <SelectTrigger><SelectValue placeholder="Select time slot" /></SelectTrigger>
              <SelectContent>
                {slots.map((slot) => (
                  <SelectItem key={slot.label} value={slot.label}>
                    {slot.name} · {slot.label}{slot.area ? ` · ${slot.area}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Package</Label>
              {requestedPackage && !matchedPackage && !form.package_id && (
                <p className="text-sm text-muted-foreground">Requested on website: {requestedPackage}. Select the confirmed package below.</p>
              )}
              <Select value={form.package_id} onValueChange={changePackage}>
                <SelectTrigger><SelectValue placeholder="No package" /></SelectTrigger>
                <SelectContent>
                  {packages.filter((p) => p.is_active && (!p.outlet || p.outlet === form.outlet)).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} — ₹{p.base_price.toLocaleString()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>No. of Guests</Label>
              <Select value={form.num_people} onValueChange={(v) => set("num_people", v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                    <SelectItem key={n} value={String(n)}>{n} {n === 1 ? "person" : "people"}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <Separator />

        {/* Payment */}
        <div className="space-y-3">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Amount</p>
          <div className="space-y-1.5">
            <Label>Total Amount (₹) *</Label>
            <div className="relative">
              <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                type="number"
                className="pl-9"
                placeholder="e.g. 3500"
                value={form.base_amount}
                onChange={(e) => set("base_amount", e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Reminder</Label>
          <Textarea
            rows={2}
            placeholder="Special requests, décor preferences..."
            value={form.notes}
            onChange={(e) => set("notes", e.target.value)}
          />
        </div>
      </div>

      <DialogFooter className="gap-2 pt-2">
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button
          className="bg-emerald-600 hover:bg-emerald-700 text-white"
          onClick={handleConvert}
          disabled={saving}
        >
          {saving ? (
            <><RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Creating…</>
          ) : (
            <><Zap className="w-4 h-4 mr-2" /> Convert &amp; Mark Paid</>
          )}
        </Button>
      </DialogFooter>
    </>
  )
}

// ─── Main Page ───────────────────────────────────────────────────────────────

function leadDetailFields(lead: Lead) {
  const formNotes = new Map<string, string>()
  const notes = (lead.notes ?? "").split(/\r?\n/).filter((line) => {
    const match = line.match(/^\s*\*?(partner name|city|preferred time|food preference|cake|selected package|package|interested in):\*?\s*(.+)$/i)
    if (!match) return true
    const [, label, value] = match
    formNotes.set(label.toLowerCase(), value.trim())
    return false
  }).join("\n").trim()

  const fields = [
    ["Partner Name", formNotes.get("partner name")],
    ["Phone", lead.phone],
    ["WhatsApp", lead.whatsapp_number !== lead.phone ? lead.whatsapp_number : null],
    ["Email", lead.email],
    ["City", formNotes.get("city")],
    ["Outlet", lead.outlet],
    ["Occasion", lead.occasion_type?.replaceAll("_", " ")],
    ["Preferred Date", lead.preferred_date && new Date(lead.preferred_date).toLocaleDateString("en-IN", {
      timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric",
    })],
    ["Preferred Time", lead.preferred_time || formNotes.get("preferred time")],
    ["Food Preference", formNotes.get("food preference")],
    ["Cake", formNotes.get("cake")],
    ["Package", lead.package_name || formNotes.get("selected package") || formNotes.get("package")],
    ["Interested In", formNotes.get("interested in")],
    ["Source", lead.lead_source],
    ["Enquiry Channel", lead.enquiry_channel],
    ["Status", statusConfig[lead.status]?.label || lead.status],
    ["Notes", notes],
  ]
  return fields.filter(([, value]) => value)
}

export default function LeadsPage() {
  const { activeCity, isReady } = useBrand()
  const [leads, setLeads] = useState<Lead[]>([])
  const [packages, setPackages] = useState<Package[]>([])
  const [stats, setStats] = useState({ total: 0, new: 0, contacted: 0, qualified: 0, converted: 0, lost: 0 })
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [total, setTotal] = useState(0)
  const [failed, setFailed] = useState(false)
  const [revision, setRevision] = useState(0)
  const scope = JSON.stringify([activeCity, statusFilter, searchQuery])
  const [pagination, setPagination] = useState({ scope, page: 1 })
  const page = pagination.scope === scope ? pagination.page : 1
  const lastPage = Math.max(1, Math.ceil(total / 20))
  const goToPage = (page: number) => {
    setLoading(true)
    setPagination({ scope, page })
    document.getElementById("lead-results")?.scrollIntoView({ block: "start" })
  }
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [saving, setSaving] = useState(false)
  const [addForm, setAddForm] = useState(defaultAddForm)
  const [convertingLead, setConvertingLead] = useState<Lead | null>(null)
  const [viewingLead, setViewingLead] = useState<Lead | null>(null)

  // Sync with global activeCity
  useEffect(() => {
    if (isReady) {
      const outlet = activeCity === "all" ? "Vadodara" : activeCity
      setAddForm((form) => form.outlet === outlet
        ? form
        : { ...form, outlet, preferred_time: "", package_name: "" })
    }
  }, [activeCity, isReady])

  const load = () => {
    setLoading(true)
    setRevision((value) => value + 1)
  }

  useEffect(() => {
    if (!isReady) return
    let active = true
    const outlet = activeCity === "all" ? undefined : activeCity
    getLeadStats(outlet).then((data) => {
      if (active) setStats(data)
    }).catch(() => {
      if (active) toast.error("Failed to load lead totals")
    })
    return () => { active = false }
  }, [isReady, activeCity, revision])

  useEffect(() => {
    let active = true
    getPackages().then((packages) => {
      if (!active) return
      setPackages(packages)
    }).catch(() => {
      if (active) toast.error("Failed to load lead form options")
    })
    return () => { active = false }
  }, [revision])

  useEffect(() => {
    if (!isReady) return
    let active = true
    setLoading(true)
    setFailed(false)
    const timer = setTimeout(async () => {
      try {
        const outlet = activeCity === "all" ? undefined : activeCity
        const result = await getLeadPage({ status: statusFilter, outlet, search: searchQuery, page })
        if (!active) return
        const last = Math.max(1, Math.ceil(result.total / 20))
        if (page > last) {
          setPagination({ scope, page: last })
          return
        }
        setLeads(result.leads)
        setTotal(result.total)
        setLoading(false)
      } catch {
        if (!active) return
        setFailed(true)
        setLoading(false)
      }
    }, searchQuery ? 250 : 0)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [statusFilter, searchQuery, scope, page, activeCity, isReady, revision])

  const handleCreate = async () => {
    if (!addForm.name || !addForm.phone) {
      toast.error("Name and phone are required")
      return
    }
    setSaving(true)
    try {
      await createLead({
        name: addForm.name,
        phone: addForm.phone,
        email: addForm.email || undefined,
        occasion_type: addForm.occasion_type,
        preferred_date: addForm.preferred_date || undefined,
        preferred_time: addForm.preferred_time || undefined,
        package_name: addForm.package_name || undefined,
        outlet: addForm.outlet || undefined,
        lead_source: addForm.lead_source,
        enquiry_channel: addForm.enquiry_channel,
        notes: [preferenceLines(addForm, true), addForm.notes].filter(Boolean).join("\n") || undefined,
      })
      toast.success("Lead added")
      setShowAddDialog(false)
      setAddForm(defaultAddForm)
      load()
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to add lead")
    } finally {
      setSaving(false)
    }
  }

  const handleStatusChange = async (id: string, status: string) => {
    try {
      await updateLeadStatus(id, status)
      toast.success(`Moved to ${statusConfig[status]?.label}`)
      load()
    } catch {
      toast.error("Failed to update status")
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this lead?")) return
    try {
      await deleteLead(id)
      toast.success("Lead deleted")
      load()
    } catch {
      toast.error("Failed to delete")
    }
  }

  const conversionRate = stats.total > 0 ? Math.round((stats.converted / stats.total) * 100) : 0

  return (
    <div className="space-y-6">
      {/* Convert Dialog */}
      <Dialog open={!!convertingLead} onOpenChange={(o) => { if (!o) setConvertingLead(null) }}>
        <DialogContent className="max-w-lg max-h-[92vh] overflow-y-auto">
          {convertingLead && (
            <ConvertDialog
              lead={convertingLead}
              packages={packages}
              onSuccess={() => { load() }}
              onClose={() => setConvertingLead(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* View Details Dialog */}
      <Dialog open={!!viewingLead} onOpenChange={(o) => { if (!o) setViewingLead(null) }}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          {viewingLead && (
            <>
              <DialogHeader>
                <DialogTitle>{viewingLead.name}</DialogTitle>
                <DialogDescription>Lead details</DialogDescription>
              </DialogHeader>
              <div className="grid gap-3 py-1 text-sm">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                  {leadDetailFields(viewingLead).map(([label, value]) => (
                    <div key={label} className={label === "Notes" ? "col-span-2" : "min-w-0"}>
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="whitespace-pre-wrap break-words">
                        {label === "Phone" ? (
                          <a href={`tel:${viewingLead.phone}`} className="hover:text-primary">{value}</a>
                        ) : value}
                      </dd>
                    </div>
                  ))}
                </dl>
                <Separator />
                <div className="text-muted-foreground text-xs">
                  Received {new Date(viewingLead.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setViewingLead(null)}>Close</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Leads & Enquiries</h1>
          <p className="text-muted-foreground text-sm">Track enquiries from lead to booking</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="icon" onClick={load} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
          <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
            <DialogTrigger asChild>
              <Button><Plus className="mr-2 h-4 w-4" />Add Lead</Button>
            </DialogTrigger>
            <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>New Lead</DialogTitle>
                <DialogDescription>Log a new enquiry from a potential customer</DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Name *</Label>
                    <Input value={addForm.name} onChange={(e) => setAddForm((f) => ({ ...f, name: e.target.value }))} placeholder="Customer name" />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Phone *</Label>
                    <Input value={addForm.phone} onChange={(e) => setAddForm((f) => ({ ...f, phone: e.target.value }))} placeholder="+91 98765 43210" />
                  </div>
                </div>
                <ReservationPreferences value={addForm} change={(key, value) => setAddForm(f => ({ ...f, [key]: value }))} />
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Preferred Date</Label>
                    <Input type="date" value={addForm.preferred_date} onChange={(e) => setAddForm((f) => ({ ...f, preferred_date: e.target.value }))} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Preferred Time</Label>
                    <Select value={addForm.preferred_time} onValueChange={(v) => setAddForm((f) => ({ ...f, preferred_time: v }))}>
                      <SelectTrigger><SelectValue placeholder="Any" /></SelectTrigger>
                      <SelectContent>
                        {getWebsiteBookingSlots(addForm.outlet, addForm.package_name).map((slot) => (
                          <SelectItem key={slot.label} value={slot.label}>{slot.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Occasion</Label>
                    <Select value={addForm.occasion_type} onValueChange={(v) => setAddForm((f) => ({ ...f, occasion_type: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="candlelight">🕯️ Candlelight</SelectItem>
                        <SelectItem value="birthday">🎂 Birthday</SelectItem>
                        <SelectItem value="anniversary">💑 Anniversary</SelectItem>
                        <SelectItem value="proposal">💍 Proposal</SelectItem>
                        <SelectItem value="private_celebration">🎉 Private</SelectItem>
                        {Object.entries(bookingMoments).filter(([key]) =>
                          !["birthday", "anniversary", "other"].includes(key) && (key !== "valentines-week" || addForm.outlet === "Surat")
                        ).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
                        <SelectItem value="other">✨ Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Outlet</Label>
                    <Select value={addForm.outlet} onValueChange={(v) => setAddForm((f) => ({ ...f, outlet: v, preferred_time: "", package_name: "" }))}>
                      <SelectTrigger><SelectValue placeholder="Any" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Vadodara">Vadodara</SelectItem>
                        <SelectItem value="Surat">Surat</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Package</Label>
                    <Select value={addForm.package_name} onValueChange={(v) => setAddForm((f) => ({ ...f, package_name: v, preferred_time: "" }))}>
                      <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                      <SelectContent>
                        {packages.filter((pkg) => pkg.outlet === addForm.outlet && pkg.is_active).map((pkg) => (
                          <SelectItem key={pkg.id} value={pkg.name}>{pkg.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Source</Label>
                    <Select value={addForm.lead_source} onValueChange={(v) => setAddForm((f) => ({ ...f, lead_source: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="instagram">Instagram</SelectItem>
                        <SelectItem value="facebook">Facebook</SelectItem>
                        <SelectItem value="google">Google</SelectItem>
                        <SelectItem value="whatsapp">WhatsApp</SelectItem>
                        <SelectItem value="referral">Referral</SelectItem>
                        <SelectItem value="walkin">Walk-in</SelectItem>
                        <SelectItem value="website">Website</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>Notes</Label>
                  <Textarea value={addForm.notes} onChange={(e) => setAddForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Special requirements, preferences..." rows={2} />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setShowAddDialog(false)}>Cancel</Button>
                <Button onClick={handleCreate} disabled={saving}>{saving ? "Adding…" : "Add Lead"}</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Stats */}
      <div className="grid gap-3 grid-cols-2 md:grid-cols-5">
        {[
          { label: "Total",     value: stats.total,     color: "text-foreground",   bg: "" },
          { label: "New",       value: stats.new,       color: "text-blue-600",     bg: "bg-blue-50" },
          { label: "Contacted", value: stats.contacted, color: "text-amber-600",    bg: "bg-amber-50" },
          { label: "Qualified", value: stats.qualified, color: "text-purple-600",   bg: "bg-purple-50" },
          { label: "Converted", value: stats.converted, color: "text-emerald-600",  bg: "bg-emerald-50" },
        ].map((s) => (
          <div key={s.label} className={`rounded-xl border border-border/70 px-3 py-2.5 sm:px-4 ${s.bg || "bg-card"} ${s.label === "Total" ? "col-span-2 md:col-span-1" : ""}`}>
            <p className="text-xs font-medium text-muted-foreground">{s.label}</p>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
              <p className={`text-xl font-semibold tabular-nums ${s.color}`}>{s.value}</p>
              {s.label === "Converted" && stats.total > 0 && (
                <p className="text-xs text-muted-foreground">{conversionRate}%</p>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-40 flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search name or phone…"
            value={searchQuery}
            onChange={(e) => { setLoading(true); setSearchQuery(e.target.value) }}
            className="pl-9"
          />
        </div>
        <Select value={statusFilter} onValueChange={(value) => { setLoading(true); setStatusFilter(value) }}>
          <SelectTrigger className="w-[160px]">
            <Filter className="mr-2 h-4 w-4" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            {PIPELINE_STAGES.map((s) => (
              <SelectItem key={s} value={s}>{statusConfig[s].label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Card id="lead-results" className="scroll-mt-20" aria-busy={loading}>
        <CardContent className="p-0">
          {!loading && !failed && total > 0 && (
            <nav aria-label="Leads pages" className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-3">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {(page - 1) * 20 + 1}–{(page - 1) * 20 + leads.length} of {total} leads
              </p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page === 1} onClick={() => goToPage(page - 1)}>
                  <ChevronLeft className="size-4" /> Previous
                </Button>
                <Button variant="outline" size="sm" disabled={page >= lastPage} onClick={() => goToPage(page + 1)}>
                  Next <ChevronRight className="size-4" />
                </Button>
              </div>
            </nav>
          )}
          {loading ? (
            <div className="flex items-center justify-center py-16 text-muted-foreground">
              <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : failed ? (
            <div className="flex flex-col items-center gap-2 py-12">
              <p role="alert" className="text-sm">Couldn’t load leads.</p>
              <Button variant="outline" size="sm" onClick={load}>Try again</Button>
            </div>
          ) : leads.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
              <Users className="h-8 w-8 opacity-30" />
              <p className="text-sm">No leads found</p>
              <Button variant="link" size="sm" onClick={() => setShowAddDialog(true)}>
                Add your first lead
              </Button>
            </div>
          ) : (
            <Table className="table-fixed [&_td]:px-2 [&_td]:py-1.5 [&_th]:px-2">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Lead</TableHead>
                  <TableHead className="hidden w-32 sm:table-cell">Contact</TableHead>
                  <TableHead className="hidden md:table-cell">Occasion</TableHead>
                  <TableHead className="hidden w-20 md:table-cell">Date</TableHead>
                  <TableHead className="hidden lg:table-cell">Source</TableHead>
                  <TableHead className="w-24">Status</TableHead>
                  <TableHead className="w-14 sm:w-32">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leads.map((lead) => (
                  <TableRow key={lead.id}>
                    <TableCell>
                      <div>
                        <button type="button" className="block max-w-full truncate text-left font-medium hover:underline" onClick={() => setViewingLead(lead)}>{lead.name}</button>
                        <p className="hidden text-xs text-muted-foreground sm:block">
                          {new Date(lead.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                        </p>
                        <a href={`tel:${lead.phone}`} className="block truncate text-xs text-muted-foreground sm:hidden">{lead.phone}</a>
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <a href={`tel:${lead.phone}`} className="text-sm flex items-center gap-1 hover:text-primary">
                        <Phone className="h-3 w-3" /> {lead.phone}
                      </a>
                    </TableCell>
                    <TableCell className="hidden whitespace-normal md:table-cell">
                      <span className="break-words text-sm capitalize">
                        {occasionEmoji[lead.occasion_type] || "✨"} {lead.occasion_type.replace("_", " ")}
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-sm md:table-cell">
                      {lead.preferred_date
                        ? new Date(lead.preferred_date).toLocaleDateString("en-IN", { day: "numeric", month: "short" })
                        : "—"}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <Badge variant="outline" className={`inline-block max-w-full truncate text-xs capitalize border ${sourceColors[lead.lead_source] || ""}`}>
                        {lead.lead_source}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`text-xs border ${statusConfig[lead.status]?.color || ""}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${statusConfig[lead.status]?.dot || ""} mr-1.5 inline-block`} />
                        {statusConfig[lead.status]?.label || lead.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        {lead.status !== "converted" && lead.status !== "lost" && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="hidden h-7 text-xs sm:inline-flex text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 border-emerald-200"
                            onClick={() => setConvertingLead(lead)}
                          >
                            <Zap className="h-3 w-3 mr-1" /> Convert
                          </Button>
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Lead actions">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem onClick={() => setViewingLead(lead)}>
                              View Details
                            </DropdownMenuItem>
                            {lead.status !== "converted" && lead.status !== "lost" && (
                              <DropdownMenuItem className="sm:hidden" onClick={() => setConvertingLead(lead)}>
                                Convert to booking
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuSeparator />
                            {PIPELINE_STAGES.filter((s) => s !== lead.status && s !== "converted").map((s) => (
                              <DropdownMenuItem key={s} onClick={() => handleStatusChange(lead.id, s)}>
                                Move to {statusConfig[s].label}
                              </DropdownMenuItem>
                            ))}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-destructive" onClick={() => handleDelete(lead.id)}>
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
