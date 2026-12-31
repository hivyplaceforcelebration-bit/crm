"use client"

import { useEffect, useState, type FormEvent } from "react"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { getPackages, type Package } from "@/lib/actions/packages"
import { getWebsiteBookingSlots } from "@/lib/booking-periods"
import { bookingMoments, foodOptions } from "@/lib/booking-form-options"
import { toast } from "sonner"

export type CalendarBookingSelection = { date: string; slot: string }

export function CalendarNewBooking({
  outlet, onSaved, selection, onSelectionClear,
}: {
  outlet: string
  onSaved: () => void
  selection?: CalendarBookingSelection | null
  onSelectionClear?: () => void
}) {
  const [manualOpen, setManualOpen] = useState(false)
  const [chosenSlot, setChosenSlot] = useState<string | null>(null)
  const open = manualOpen || !!selection
  function setOpen(next: boolean) {
    setManualOpen(next)
    if (!next) {
      setChosenSlot(null)
      setPackageId("")
      setError("")
      onSelectionClear?.()
    }
  }
  const [packages, setPackages] = useState<Package[]>([])
  const [packageId, setPackageId] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const selectedPackage = packages.find((pkg) => pkg.id === packageId)
  const slots = getWebsiteBookingSlots(outlet, selectedPackage?.name)
  const preferredSlot = chosenSlot ?? selection?.slot ?? ""
  const validSlot = slots.some((slot) => slot.label === preferredSlot) ? preferredSlot : ""
  const selectClass = "h-10 w-full rounded-xl border border-input bg-card px-3"
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date())

  useEffect(() => {
    if (!open) return
    let active = true
    getPackages({ outlet }).then((list) => {
      if (active) setPackages(list.filter((pkg) => pkg.is_active))
    }).catch(() => { if (active) setError("Could not load packages.") })
    return () => { active = false }
  }, [open, outlet])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError("")
    try {
      const body = Object.fromEntries(new FormData(event.currentTarget))
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, outlet }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Could not save the booking.")
      toast.success(`${result.booking_number} confirmed.`)
      setOpen(false)
      setPackageId("")
      onSaved()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the booking.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (saving) return
      setOpen(next)
      setError("")
      setPackageId("")
    }}>
      <DialogTrigger asChild><Button><Plus className="size-4" /> New Booking</Button></DialogTrigger>
      <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New Booking</DialogTitle>
          <DialogDescription>{outlet === "Surat" ? "HIVY · Surat" : "Friends Factory Cafe · Vadodara"}. Use this form for a reservation that is already confirmed and paid.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="grid gap-3 text-sm sm:grid-cols-2">
          <label className="grid gap-1.5">Customer name<Input name="name" minLength={2} maxLength={100} required /></label>
          <label className="grid gap-1.5">Partner’s name<Input name="partner" minLength={2} maxLength={100} required /></label>
          <label className="grid gap-1.5">Mobile<Input name="phone" type="tel" inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} placeholder="10-digit Indian number" required /></label>
          <label className="grid gap-1.5">Customer city<Input name="city" maxLength={100} required /></label>
          <label className="grid gap-1.5 sm:col-span-2">Package
            <select className={selectClass} name="packageId" value={packageId} onChange={(e) => setPackageId(e.target.value)} required>
              <option value="">Select package</option>
              {packages.map((pkg) => <option key={pkg.id} value={pkg.id}>{pkg.name} · ₹{pkg.base_price.toLocaleString("en-IN")}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5">Moment
            <select className={selectClass} name="moment" defaultValue="" required>
              <option value="">Select moment</option>
              {Object.entries(bookingMoments).filter(([key]) => key !== "valentines-week" || outlet === "Surat").map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5">Food preference
            <select className={selectClass} name="food" defaultValue="" required>
              <option value="">Select food preference</option>
              {foodOptions.map((food) => <option key={food} value={food}>{food}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5">Guests
            <Input key={packageId} name="guests" type="number" min={1} max={selectedPackage?.max_people || 2}
              defaultValue={2} required />
          </label>
          <label className="grid gap-1.5">Cake (optional)<Input name="cake" maxLength={100} /></label>
          <label className="grid gap-1.5">Date<Input name="date" type="date" min={today} defaultValue={selection?.date ?? ""} required /></label>
          <label className="grid gap-1.5">Preferred time
            <select className={selectClass} name="slot" value={validSlot} onChange={(e) => setChosenSlot(e.target.value)} required>
              <option value="">Select time</option>
              {slots.map((slot) => <option key={slot.label} value={slot.label}>{slot.label}{slot.area ? ` · ${slot.area}` : ""}</option>)}
            </select>
            {preferredSlot && !validSlot && <span className="text-xs text-muted-foreground">Choose an available time for this package.</span>}
          </label>
          <label className="grid gap-1.5 sm:col-span-2">Customer note (optional; shared on WhatsApp and calendar)<Input name="customerNote" maxLength={300} /></label>
          {error && <p role="alert" className="text-destructive sm:col-span-2">{error}</p>}
          <div className="flex justify-end gap-2 border-t pt-3 sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Confirm booking"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
