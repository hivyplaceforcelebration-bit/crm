"use client"

import { useState, useEffect, useCallback, Suspense } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import BookingCalendar from "@/components/weekly-booking-calendar"
import {
  Search, Filter, Calendar, CalendarDays, Clock, Users, MapPin,
  MoreHorizontal, CheckCircle2, XCircle, AlertCircle, IndianRupee,
  RefreshCw, Phone, MessageSquare, Receipt,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import {
  getBookings,
  getBookingStats,
  updateBookingStatus,
  postponeBooking,
  deleteBooking,
  type Booking,
} from "@/lib/actions/bookings"
import { getBookingInvoiceId } from "@/lib/actions/invoices"
import { getWebsiteBookingSlots } from "@/lib/booking-periods"
import { formatTimeRange } from "@/lib/utils"
import { useBrand } from "@/hooks/use-brand"
import { toast } from "sonner"
import { useRouter } from "next/navigation"

const bookingStatusConfig: Record<string, { label: string; color: string; icon: any }> = {
  pending:   { label: "Pending",   color: "bg-yellow-100 text-yellow-800", icon: AlertCircle },
  confirmed: { label: "Confirmed", color: "bg-green-100 text-green-800",  icon: CheckCircle2 },
  completed: { label: "Completed", color: "bg-blue-100 text-blue-800",    icon: CheckCircle2 },
  cancelled: { label: "Cancelled", color: "bg-gray-100 text-gray-800",    icon: XCircle },
  no_show:   { label: "No Show",   color: "bg-red-100 text-red-800",      icon: XCircle },
}

const occasionEmoji: Record<string, string> = {
  candlelight:        "🕯️",
  birthday:           "🎂",
  anniversary:        "💑",
  proposal:           "💍",
  private_celebration:"🎉",
  other:              "✨",
}

function BookingsPageInner() {
  const router = useRouter()
  const { activeCity, isReady } = useBrand()
  const [bookings, setBookings] = useState<Booking[]>([])
  const [stats, setStats] = useState({ todayCount: 0, todayRevenue: 0, monthRevenue: 0, confirmedToday: 0 })
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [outletFilter, setOutletFilter] = useState<string>(activeCity)
  const [viewingBooking, setViewingBooking] = useState<Booking | null>(null)
  const [postponingBooking, setPostponingBooking] = useState<Booking | null>(null)
  const [newDate, setNewDate] = useState("")
  const [newSlot, setNewSlot] = useState("")
  const [postponeError, setPostponeError] = useState("")
  const [postponeSaving, setPostponeSaving] = useState(false)

  // Sync with global activeCity
  useEffect(() => {
    if (isReady) {
      setOutletFilter(activeCity)

    }
  }, [activeCity, isReady])

  const load = useCallback(async () => {
    if (!isReady) return
    setLoading(true)
    try {
      const cityFilter = outletFilter === "all" ? undefined : outletFilter
      const [bData, bStats] = await Promise.all([
        getBookings({ outlet: outletFilter, status: statusFilter }),
        getBookingStats(cityFilter),
      ])
      setBookings(bData)
      setStats(bStats)
    } catch (e) {
      toast.error("Failed to load bookings")
    } finally {
      setLoading(false)
    }
  }, [outletFilter, statusFilter, isReady])

  useEffect(() => { load() }, [load])

  const filteredBookings = bookings.filter((b) => {
    const s = searchQuery.toLowerCase()
    return (
      !s ||
      b.customer_name.toLowerCase().includes(s) ||
      b.booking_number.toLowerCase().includes(s) ||
      b.customer_phone.includes(s)
    )
  })

  const handleStatusChange = async (id: string, status: string) => {
    try {
      await updateBookingStatus(id, status)
      toast.success(`Status updated to ${status}`)
      load()
    } catch {
      toast.error("Failed to update status")
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this booking?")) return
    try {
      await deleteBooking(id)
      toast.success("Booking deleted")
      load()
    } catch {
      toast.error("Failed to delete booking")
    }
  }

  const openPostponeDialog = (booking: Booking) => {
    setNewDate(booking.booking_date)
    setNewSlot("")
    setPostponeError("")
    setPostponingBooking(booking)
  }

  const handlePostpone = async () => {
    if (!postponingBooking || !newDate || !newSlot || postponeSaving) return
    setPostponeError("")
    setPostponeSaving(true)
    try {
      const result = await postponeBooking(postponingBooking.id, newDate, newSlot)
      if (result.error) {
        setPostponeError(result.error)
        return
      }
      setPostponingBooking(null)
      toast.success("Booking postponed")
      await load()
    } catch {
      setPostponeError("Could not postpone this booking. Try again.")
    } finally {
      setPostponeSaving(false)
    }
  }

  const handleViewInvoice = async (bookingId: string) => {
    try {
      const invoiceId = await getBookingInvoiceId(bookingId)
      if (invoiceId) router.push(`/protected/invoices/${invoiceId}`)
      else toast.info("This booking has no invoice available yet.")
    } catch {
      toast.error("Could not open the invoice.")
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Bookings</h1>
          <p className="text-muted-foreground">Manage all reservations and bookings</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="icon" onClick={load} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Today&apos;s Bookings</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.todayCount}</div>
            <p className="text-xs text-muted-foreground">{new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Confirmed Today</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">{stats.confirmedToday}</div>
            <p className="text-xs text-muted-foreground">Ready to serve</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Today&apos;s Revenue</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold flex items-center">
              <IndianRupee className="h-5 w-5" />
              {stats.todayRevenue.toLocaleString()}
            </div>
            <p className="text-xs text-muted-foreground">From paid bookings</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" autoComplete="off" placeholder="Search by name, phone or booking ID..."
            value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-9" />
        </div>
        {activeCity === "all" && (
          <Select value={outletFilter} onValueChange={setOutletFilter}>
            <SelectTrigger className="w-[150px]">
              <MapPin className="mr-2 h-4 w-4" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Surat">Surat</SelectItem>
              <SelectItem value="Vadodara">Vadodara</SelectItem>
            </SelectContent>
          </Select>
        )}
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[160px]">
            <Filter className="mr-2 h-4 w-4" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="confirmed">Confirmed</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
            <SelectItem value="no_show">No Show</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Tabs defaultValue="table">
        <TabsList>
          <TabsTrigger value="table">Table View</TabsTrigger>
          <TabsTrigger value="calendar">
            <CalendarDays className="mr-2 h-4 w-4" />
            Calendar
          </TabsTrigger>
        </TabsList>

        <TabsContent value="calendar" className="mt-4">
          <BookingCalendar embedded />
        </TabsContent>

        <TabsContent value="table" className="mt-4">
          <Card>
            <CardContent className="p-0">
              {loading ? (
                <div className="flex items-center justify-center py-16 text-muted-foreground">
                  <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading bookings...
                </div>
              ) : filteredBookings.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                  <Calendar className="h-8 w-8 mb-2 opacity-50" />
                  <p>No bookings found</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Booking</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Date & Time</TableHead>
                      <TableHead>Package</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="w-[50px]"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredBookings.map((booking) => (
                      <TableRow key={booking.id}>
                        <TableCell>
                          <div>
                            <p className="font-medium font-mono text-sm">{booking.booking_number}</p>
                            <p className="text-xs text-muted-foreground flex items-center gap-1">
                              <MapPin className="h-3 w-3" /> {booking.outlet}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div>
                            <p className="font-medium">{booking.customer_name}</p>
                            <div className="flex gap-1 mt-0.5">
                              <a href={`tel:${booking.customer_phone}`}
                                className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1">
                                <Phone className="h-3 w-3" /> {booking.customer_phone}
                              </a>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div>
                            <p className="font-medium text-sm">
                              {new Date(booking.booking_date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                            </p>
                            <p className="text-xs text-muted-foreground">{booking.time_slot}</p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span>{occasionEmoji[booking.experience_type] || "✨"}</span>
                            <div>
                              <p className="text-sm">{booking.package_name || "—"}</p>
                              <p className="text-xs text-muted-foreground flex items-center gap-1">
                                <Users className="h-3 w-3" /> {booking.num_people} people
                                {booking.table_zone && ` • ${booking.table_zone}`}
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <p className="font-medium flex items-center">
                            <IndianRupee className="h-3 w-3" />
                            {(booking.total_amount || 0).toLocaleString()}
                          </p>
                        </TableCell>
                        <TableCell>
                          <Badge className={bookingStatusConfig[booking.status]?.color || ""}>
                            {bookingStatusConfig[booking.status]?.label || booking.status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-48">
                              <DropdownMenuItem onClick={() => setViewingBooking(booking)}>
                                View Details
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleViewInvoice(booking.id)}>
                                <Receipt className="mr-2 h-4 w-4" /> View Invoice
                              </DropdownMenuItem>
                              {booking.status === "confirmed" && (
                                <DropdownMenuItem onClick={() => openPostponeDialog(booking)}>
                                  <CalendarDays className="mr-2 h-4 w-4" /> Postpone
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem onClick={() => handleStatusChange(booking.id, "completed")}>
                                <CheckCircle2 className="mr-2 h-4 w-4 text-blue-600" /> Mark Completed
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => handleDelete(booking.id)}
                                className="text-red-600"
                              >
                                Delete Booking
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

      </Tabs>

      {/* View Details Dialog */}
      <Dialog open={!!viewingBooking} onOpenChange={(o) => !o && setViewingBooking(null)}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          {viewingBooking && (
            <>
              <DialogHeader>
                <DialogTitle>{viewingBooking.booking_number}</DialogTitle>
                <DialogDescription>Booking details</DialogDescription>
              </DialogHeader>
              <div className="grid gap-3 py-2 text-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-muted-foreground text-xs">Customer</div>
                    <div>{viewingBooking.customer_name}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground text-xs">Phone</div>
                    <a href={`tel:${viewingBooking.customer_phone}`} className="hover:text-primary">{viewingBooking.customer_phone}</a>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-muted-foreground text-xs">Outlet</div>
                    <div>{viewingBooking.outlet}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground text-xs">Zone</div>
                    <div>{viewingBooking.table_zone || "—"}</div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-muted-foreground text-xs">Date</div>
                    <div>
                      {new Date(viewingBooking.booking_date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground text-xs">Time Slot</div>
                    <div>{formatTimeRange(viewingBooking.time_slot)}</div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-muted-foreground text-xs">Package</div>
                    <div>{viewingBooking.package_name || "—"}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground text-xs">People</div>
                    <div>{viewingBooking.num_people}</div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-muted-foreground text-xs">Status</div>
                    <Badge className={`mt-0.5 ${bookingStatusConfig[viewingBooking.status]?.color || ""}`}>
                      {bookingStatusConfig[viewingBooking.status]?.label || viewingBooking.status}
                    </Badge>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-muted-foreground text-xs">Base</div>
                    <div>₹{viewingBooking.base_amount.toLocaleString("en-IN")}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground text-xs">Total</div>
                    <div>₹{viewingBooking.total_amount.toLocaleString("en-IN")}</div>
                  </div>
                </div>
                {viewingBooking.special_request && (
                  <div>
                    <div className="text-muted-foreground text-xs">Special Request</div>
                    <div className="whitespace-pre-wrap">{viewingBooking.special_request}</div>
                  </div>
                )}
                {viewingBooking.notes && (
                  <div>
                    <div className="text-muted-foreground text-xs">Notes</div>
                    <div className="whitespace-pre-wrap">{viewingBooking.notes}</div>
                  </div>
                )}
                <Separator />
                <div className="text-muted-foreground text-xs">
                  Created {new Date(viewingBooking.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setViewingBooking(null)}>Close</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!postponingBooking} onOpenChange={(open) => {
        if (!open && !postponeSaving) setPostponingBooking(null)
      }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Postpone Booking</DialogTitle>
            <DialogDescription>
              {postponingBooking?.booking_number} · {postponingBooking?.customer_name}
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => {
            event.preventDefault()
            void handlePostpone()
          }}>
            <div className="space-y-1.5">
              <Label htmlFor="postpone-date">New date</Label>
              <Input id="postpone-date" type="date" value={newDate} min={postponingBooking?.booking_date}
                onChange={(event) => setNewDate(event.target.value)} required disabled={postponeSaving} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="postpone-slot">New time</Label>
              <Select value={newSlot} onValueChange={setNewSlot} disabled={postponeSaving} required>
                <SelectTrigger id="postpone-slot" className="w-full"><SelectValue placeholder="Select time" /></SelectTrigger>
                <SelectContent>
                  {postponingBooking && getWebsiteBookingSlots(postponingBooking.outlet, postponingBooking.package_name || undefined)
                    .map(({ label }) => <SelectItem key={label} value={label}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {postponeError && <p className="text-sm text-destructive" role="alert">{postponeError}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPostponingBooking(null)} disabled={postponeSaving}>Close</Button>
              <Button type="submit" disabled={postponeSaving || !newDate || !newSlot}>
                {postponeSaving ? "Saving…" : "Save new time"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default function BookingsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-muted-foreground">Loading…</div>}>
      <BookingsPageInner />
    </Suspense>
  )
}
