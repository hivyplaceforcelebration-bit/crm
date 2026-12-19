"use client"

import BookingCalendar from "@/components/weekly-booking-calendar"
import { useState, useEffect, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import Link from "next/link"
import { Calendar, ChevronRight, MessageSquare, Phone, RefreshCw, Users } from "lucide-react"
import { getTodayBookings, type Booking } from "@/lib/actions/bookings"
import { getLeads, type Lead } from "@/lib/actions/leads"
import { useBrand } from "@/hooks/use-brand"
import { toast } from "sonner"

const statusColors: Record<string, string> = {
  confirmed: "bg-emerald-500",
  pending:   "bg-amber-500",
  cancelled: "bg-red-500",
  completed: "bg-blue-500",
}

const paymentColors: Record<string, string> = {
  paid:    "text-emerald-600",
  partial: "text-amber-600",
  pending: "text-red-600",
}

export default function DashboardPage() {
  const { activeCity, isReady } = useBrand()
  const [todayBookings, setTodayBookings] = useState<Booking[]>([])
  const [recentLeads, setRecentLeads] = useState<Lead[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!isReady) return
    setLoading(true)
    try {
      const cityFilter = activeCity === "all" ? undefined : activeCity
      const [bookings, leads] = await Promise.all([
        getTodayBookings(cityFilter),
        getLeads({ status: "new", outlet: cityFilter, limit: 4 }),
      ])
      setTodayBookings(bookings)
      setRecentLeads(leads)
    } catch {
      toast.error("Failed to load dashboard")
    } finally {
      setLoading(false)
    }
  }, [activeCity, isReady])

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="space-y-5">
      <BookingCalendar embedded onRefresh={load} />

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Today&apos;s Bookings</CardTitle>
              <CardDescription>
                {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/protected/bookings">
                View All <ChevronRight className="h-4 w-4 ml-1" />
              </Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? (
            <div className="flex items-center justify-center py-8 text-muted-foreground">
              <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading...
            </div>
          ) : todayBookings.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
              <Calendar className="h-8 w-8 mb-2 opacity-30" />
              <p className="text-sm">No bookings today</p>
              <Button variant="link" size="sm" asChild>
                <Link href="/protected/leads">Go to Leads</Link>
              </Button>
            </div>
          ) : (
            todayBookings.map((booking) => (
              <div
                key={booking.id}
                className="flex items-center gap-4 p-3 bg-muted/50 rounded-lg hover:bg-muted transition-colors"
              >
                <div className="w-20 text-center">
                  <p className="font-bold text-sm">{booking.time_slot.split(" - ")[0]}</p>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-medium truncate">{booking.customer_name}</p>
                    <Badge variant="outline" className="text-xs">{booking.outlet}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground truncate">
                    {booking.package_name || booking.experience_type}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div
                    className={`w-2 h-2 rounded-full ${statusColors[booking.status] || "bg-gray-400"}`}
                  />
                  <Badge variant="outline" className="text-xs capitalize">{booking.status}</Badge>
                  <span className={`text-xs font-medium ${paymentColors[booking.payment_status] || ""}`}>
                    {booking.payment_status === "paid"
                      ? "₹ Paid"
                      : booking.payment_status === "partial"
                      ? "₹ Partial"
                      : "₹ Due"}
                  </span>
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
                    <a href={`tel:${booking.customer_phone}`}>
                      <Phone className="h-4 w-4" />
                    </a>
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-green-600" asChild>
                    <a
                      href={`https://wa.me/${booking.customer_phone.replace(/\D/g, "")}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <MessageSquare className="h-4 w-4" />
                    </a>
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>New Leads</CardTitle>
              <CardDescription>Latest enquiries requiring follow-up</CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/protected/leads">
                View All Leads <ChevronRight className="h-4 w-4 ml-1" />
              </Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-6 text-muted-foreground">
              <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading...
            </div>
          ) : recentLeads.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-6 text-muted-foreground">
              <Users className="h-8 w-8 mb-2 opacity-30" />
              <p className="text-sm">No new leads</p>
              <Button variant="link" size="sm" asChild>
                <Link href="/protected/leads">Add a lead</Link>
              </Button>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              {recentLeads.map((lead) => (
                <Card key={lead.id} className="bg-muted/30">
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="text-xs bg-primary/10 text-primary">
                            {lead.name.split(" ").map((n) => n[0]).join("").slice(0, 2)}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <p className="font-medium text-sm">{lead.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {new Date(lead.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                          </p>
                        </div>
                      </div>
                      <Badge variant="outline" className="border-blue-500 text-blue-500 text-xs">
                        new
                      </Badge>
                    </div>
                    <div className="space-y-1 text-xs">
                      <p className="flex items-center gap-1 text-muted-foreground">
                        <Phone className="h-3 w-3" /> {lead.phone}
                      </p>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground capitalize">{lead.lead_source}</span>
                        <Badge variant="secondary" className="text-xs capitalize">{lead.occasion_type}</Badge>
                      </div>
                    </div>
                    <div className="flex gap-2 mt-3">
                      <Button variant="outline" size="sm" className="flex-1 h-7 text-xs" asChild>
                        <a href={`tel:${lead.phone}`}>
                          <Phone className="h-3 w-3 mr-1" />Call
                        </a>
                      </Button>
                      <Button variant="outline" size="sm" className="flex-1 h-7 text-xs text-green-600" asChild>
                        <a
                          href={`https://wa.me/${(lead.whatsapp_number || lead.phone).replace(/\D/g, "")}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <MessageSquare className="h-3 w-3 mr-1" />WA
                        </a>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
