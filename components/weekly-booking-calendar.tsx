"use client"

import { useState, useEffect, useCallback } from "react"
import { CalendarNewBooking, type CalendarBookingSelection } from "@/components/calendar-new-booking"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Users,
  IndianRupee,
  Phone,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { getFfcCalendarEvents } from "@/lib/actions/google-calendar"
import { getBookingsByWeek, type Booking } from "@/lib/actions/bookings"
import { bookingPeriods, getBookingPeriod, getWebsiteBookingSlots, type BookingPeriod } from "@/lib/booking-periods"
import { useBrand } from "@/hooks/use-brand"
import { toast } from "sonner"
import Link from "next/link"

const statusDot: Record<string, string> = {
  confirmed: "bg-emerald-500",
  pending:   "bg-amber-500",
  on_hold:   "bg-orange-500",
  completed: "bg-slate-400",
  cancelled: "bg-red-400",
  no_show:   "bg-red-400",
}

const occasionEmoji: Record<string, string> = {
  candlelight:         "🕯️",
  birthday:            "🎂",
  anniversary:         "💑",
  proposal:            "💍",
  private_celebration: "🎉",
  other:               "✨",
}

function formatDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

function getWeekDates(anchor: Date) {
  const start = new Date(anchor)
  start.setDate(start.getDate() - start.getDay())
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start)
    d.setDate(d.getDate() + i)
    return d
  })
}

export default function BookingCalendar({
  embedded = false,
  onRefresh,
}: {
  embedded?: boolean
  onRefresh?: () => Promise<void>
}) {
  const { activeCity, isReady } = useBrand()
  const [anchor, setAnchor]     = useState(() => new Date())
  const outlet = activeCity
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading]   = useState(true)
  const [googleCalendar, setGoogleCalendar] = useState<Awaited<ReturnType<typeof getFfcCalendarEvents>>>(null)
  const [selected, setSelected] = useState<Booking | null>(null)
  const [selectedPeriod, setSelectedPeriod] = useState<{ date: string; label: string; period: BookingPeriod } | null>(null)

  const [bookingSelection, setBookingSelection] = useState<CalendarBookingSelection | null>(null)
  const weekDates = getWeekDates(anchor)
  const today     = formatDateKey(new Date())

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const start = formatDateKey(weekDates[0])
      const end   = formatDateKey(weekDates[6])
      const data  = await getBookingsByWeek(start, end, outlet === "all" ? undefined : outlet)
      setBookings(data)
      if (outlet === "Vadodara") setGoogleCalendar(await getFfcCalendarEvents(start, end).catch(() => null))
    } catch {
      toast.error("Failed to load calendar")
    } finally {
      setLoading(false)
    }
  }, [anchor, outlet]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (isReady) load() }, [load, isReady])

  const refresh = async () => {
    await Promise.all([load(), onRefresh?.()])
  }

  const bookingsForPeriod = (date: string, period: BookingPeriod) =>
    bookings.filter((booking) => booking.booking_date === date && getBookingPeriod(booking.time_slot) === period)
  const periodBookings = selectedPeriod ? bookingsForPeriod(selectedPeriod.date, selectedPeriod.period) : []
  const periodSlots = getWebsiteBookingSlots(outlet).filter((slot) => slot.name === selectedPeriod?.period)
  const ungroupedBookings = bookings.filter((booking) => !getBookingPeriod(booking.time_slot))

  const navigate = (dir: number) => {
    const d = new Date(anchor)
    d.setDate(d.getDate() + dir * 7)
    setAnchor(d)
  }

  // Stats
  const thisWeekTotal     = bookings.length
  const thisWeekConfirmed = bookings.filter(b => b.status === "confirmed").length
  const thisWeekPending   = bookings.filter(b => b.status === "pending").length
  const thisWeekRevenue   = bookings
    .filter(b => b.payment_status === "paid")
    .reduce((s, b) => s + (b.total_amount || 0), 0)

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          {embedded ? (
            <h2 className="text-xl font-semibold">Booking Calendar</h2>
          ) : (
            <h1 className="text-2xl font-bold tracking-tight">Booking Calendar</h1>
          )}
          <p className="text-muted-foreground text-sm">Live slot occupancy for this week</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Refresh booking calendar" onClick={refresh} disabled={loading}>
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          </Button>
          <CalendarNewBooking key={outlet} outlet={outlet} onSaved={refresh}
            selection={bookingSelection} onSelectionClear={() => setBookingSelection(null)} />
        </div>
      </div>

      {!embedded && <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-2xl font-bold">{thisWeekTotal}</p>
            <p className="text-xs text-muted-foreground mt-0.5">This Week</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-2xl font-bold text-emerald-600">{thisWeekConfirmed}</p>
            <p className="text-xs text-muted-foreground mt-0.5">Confirmed</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-2xl font-bold text-amber-600">{thisWeekPending}</p>
            <p className="text-xs text-muted-foreground mt-0.5">Pending</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-2xl font-bold flex items-center">
              <IndianRupee className="h-4 w-4" />
              {thisWeekRevenue.toLocaleString("en-IN")}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">Week Revenue (paid)</p>
          </CardContent>
        </Card>
      </div>}

      {/* Calendar */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex gap-1">
                <Button variant="outline" size="icon" aria-label="Previous week" onClick={() => navigate(-1)}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button variant="outline" size="icon" aria-label="Next week" onClick={() => navigate(1)}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
              <CardTitle className="text-base">
                {weekDates[0].toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                {" – "}
                {weekDates[6].toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
              </CardTitle>
            </div>
            <div className="flex items-center gap-3">
              {/* Legend */}
              <div className="hidden md:flex items-center gap-2 text-xs text-muted-foreground">
                {[
                  { label: "Confirmed", cls: "bg-emerald-400" },
                  { label: "Pending",   cls: "bg-amber-400" },
                  { label: "On Hold",   cls: "bg-orange-400" },
                  { label: "Done",      cls: "bg-slate-400" },
                ].map(({ label, cls }) => (
                  <span key={label} className="flex items-center gap-1">
                    <span className={cn("w-2 h-2 rounded-full", cls)} />
                    {label}
                  </span>
                ))}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAnchor(new Date())}
              >
                Today
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-16 text-muted-foreground">
              <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading calendar…
            </div>
          ) : (
            <>
              <div className="grid grid-cols-[3.25rem_repeat(3,minmax(0,1fr))] items-stretch gap-1 sm:grid-cols-[5rem_repeat(3,minmax(0,1fr))]">
                <span className="self-center text-xs font-medium text-muted-foreground">Date</span>
                {bookingPeriods.map(({ name }) => (
                  <span key={name} className="pb-1 text-center text-xs font-semibold sm:text-sm">{name}</span>
                ))}
                {weekDates.map((date) => {
                  const dateKey = formatDateKey(date)
                  const weekday = date.toLocaleDateString("en-IN", { weekday: "short" })
                  const isPast = dateKey < today
                  const label = date.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" })
                  return (
                    <div key={dateKey} className="contents">
                      <div className={cn("rounded-lg py-1 text-center", dateKey === today ? "bg-primary text-primary-foreground" : isPast ? "bg-muted/60 text-muted-foreground" : "bg-muted")}>
                        <span className="block text-[11px]">{weekday}</span>
                        <span className="block text-sm font-bold">{date.getDate()}</span>
                      </div>
                      {bookingPeriods.map(({ name }) => {
                        const count = bookingsForPeriod(dateKey, name).length
                        return (
                          <button
                            key={name}
                            type="button"
                            className={cn("min-h-11 min-w-0 rounded-lg px-1 text-center text-xs font-semibold transition-colors", isPast ? "bg-muted/60 text-muted-foreground hover:bg-muted" : count ? "bg-accent text-accent-foreground hover:bg-accent/70" : "bg-emerald-50 text-emerald-900 hover:bg-emerald-100")}
                            aria-label={`${label}, ${name}, ${count === 0 ? "no bookings" : `${count} booked`}. ${isPast ? "Past date. " : ""}View slots`}
                            onClick={() => setSelectedPeriod({ date: dateKey, label, period: name })}
                          >
                            {count ? `${count} booked` : isPast ? "Past" : "Open"}
                          </button>
                        )
                      })}
                    </div>
                  )
                })}
              </div>
              {ungroupedBookings.length > 0 && (
                <div className="mt-3 space-y-1">
                  <p className="text-xs text-muted-foreground">Bookings without a recognised time</p>
                  {ungroupedBookings.map((booking) => (
                    <Button key={booking.id} variant="ghost" size="sm" onClick={() => setSelected(booking)}>
                      {booking.booking_date} · {booking.booking_number}
                    </Button>
                  ))}
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {outlet === "Vadodara" && googleCalendar && (
        <Card>
          <CardHeader><CardTitle>FFC Google Calendar</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {googleCalendar.events.length === 0 && <p className="text-sm text-muted-foreground">No Google Calendar events this week.</p>}
            {googleCalendar.events.map((event) => (
              <div key={event.id} className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2 text-sm">
                <span className="min-w-0 break-words font-medium">{event.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {new Date(event.start).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" })}
                  {" · "}
                  {event.allDay ? "All day" : new Date(event.start).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" })}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Dialog open={!!selectedPeriod && !selected} onOpenChange={(open) => { if (!open) setSelectedPeriod(null) }}>
        <DialogContent className="max-h-[85dvh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{selectedPeriod?.label} · {selectedPeriod?.period}</DialogTitle>
          </DialogHeader>
          {periodBookings.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground">Bookings</p>
              {periodBookings.map((booking) => (
                <Button key={booking.id} variant="outline" className="flex h-auto w-full justify-between gap-2 whitespace-normal py-2 text-left" onClick={() => { setSelectedPeriod(null); setSelected(booking) }}>
                  <span className="min-w-0 break-words">{booking.customer_name} · {booking.time_slot}</span>
                  <span className={cn("size-2 shrink-0 rounded-full", statusDot[booking.status] || "bg-blue-500")} />
                </Button>
              ))}
            </div>
          )}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">Scheduled slots</p>
            {selectedPeriod && selectedPeriod.date < today && <p className="text-xs text-muted-foreground">Past date. Existing bookings can be viewed, but new bookings are unavailable.</p>}
            {periodSlots.map((slot) => (
              <Button
                key={slot.label}
                type="button"
                variant="outline"
                disabled={!selectedPeriod || selectedPeriod.date < today}
                className="h-auto w-full justify-between gap-2 whitespace-normal px-3 py-2 text-left"
                onClick={() => {
                  if (!selectedPeriod) return
                  setBookingSelection({ date: selectedPeriod.date, slot: slot.label })
                  setSelectedPeriod(null)
                }}
              >
                <span>{slot.label}{slot.area && <span className="ml-1 text-xs text-muted-foreground"> · {slot.area}</span>}</span>
                <span className="flex shrink-0 items-center gap-1 text-primary text-xs">{selectedPeriod && selectedPeriod.date < today ? "Past slot" : <>New booking <ChevronRight className="size-4" /></>}</span>
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Booking detail dialog */}
      <Dialog open={!!selected} onOpenChange={() => setSelected(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className="text-xl">{occasionEmoji[selected?.experience_type || ""] || "✨"}</span>
              {selected?.booking_number || "Booking"}
            </DialogTitle>
          </DialogHeader>
          {selected && (
            <div className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Customer</span>
                <span className="font-semibold">{selected.customer_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Phone</span>
                <a href={`tel:${selected.customer_phone}`} className="flex items-center gap-1 text-primary">
                  <Phone className="h-3 w-3" /> {selected.customer_phone}
                </a>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Date</span>
                <span>{new Date(selected.booking_date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Slot</span>
                <span>{selected.time_slot}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Outlet</span>
                <span>{selected.outlet}</span>
              </div>
              {selected.package_name && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Package</span>
                  <span>{selected.package_name}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-muted-foreground">People</span>
                <span className="flex items-center gap-1"><Users className="h-3 w-3" /> {selected.num_people}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Amount</span>
                <span className="font-semibold flex items-center"><IndianRupee className="h-3 w-3" />{(selected.total_amount || 0).toLocaleString("en-IN")}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Status</span>
                <Badge>{selected.status}</Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Payment</span>
                <Badge variant={selected.payment_status === "paid" ? "default" : "secondary"}>
                  {selected.payment_status}
                </Badge>
              </div>
              <div className="pt-2 border-t">
                <Link href="/protected/bookings">
                  <Button variant="outline" className="w-full" size="sm" onClick={() => setSelected(null)}>
                    Open in Bookings
                  </Button>
                </Link>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
