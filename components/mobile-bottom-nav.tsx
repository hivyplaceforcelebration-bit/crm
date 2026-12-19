"use client"

import React, { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import {
  LayoutDashboard,
  UserPlus,
  ClipboardList,
  Users,
  Menu,
  Coffee,
  ChevronRight,
  Settings,
  Receipt,
  MessageCircle,
  BarChart3,
  UserCog,
  CalendarDays
} from "lucide-react"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { useBrand } from "@/hooks/use-brand"
import { getCurrentUserRole } from "@/lib/actions/settings"
import { canAccessRoute } from "@/lib/permissions"

const bottomTabs = [
  { name: "Home", href: "/protected/dashboard", icon: LayoutDashboard },
  { name: "Leads", href: "/protected/leads", icon: UserPlus },
  { name: "Bookings", href: "/protected/bookings", icon: ClipboardList },
  { name: "Customers", href: "/protected/customers", icon: Users },
]

const moreItems = [
  { name: "Calendar", href: "/protected/calendar", icon: CalendarDays },
  { name: "Packages", href: "/protected/packages", icon: Coffee },
  { name: "Invoices", href: "/protected/invoices", icon: Receipt },
  { name: "Marketing", href: "/protected/marketing", icon: MessageCircle },
  { name: "Analytics", href: "/protected/analytics", icon: BarChart3 },
  { name: "Staff & Payroll", href: "/protected/staff", icon: UserCog },
  { name: "Settings", href: "/protected/settings", icon: Settings },
]

export function MobileBottomNav() {
  const pathname = usePathname()
  const { activeBrand } = useBrand()
  const [isOpen, setIsOpen] = useState(false)
  const [role, setRole] = useState("admin")

  useEffect(() => {
    getCurrentUserRole().then(({ role }) => setRole(role)).catch(() => {})
  }, [])

  const visibleBottomTabs = bottomTabs.filter((t) => canAccessRoute(role, t.href))
  const visibleMoreItems = moreItems.filter((t) => t.href === "/protected/settings" ? role === "admin" : canAccessRoute(role, t.href))

  return (
    <nav aria-label="Main navigation" className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 mx-auto max-w-xl rounded-[1.6rem] border border-border/80 bg-card/95 px-2 shadow-[0_12px_45px_-15px_#171e5455] backdrop-blur-xl">
      <div className="mx-auto flex h-[64px] max-w-xl items-center justify-around">
        {visibleBottomTabs.map((tab) => {
          const isActive = pathname === tab.href || (tab.href === "/protected/dashboard" && pathname === "/protected")
          const Icon = tab.icon

          return (
            <Link
              key={tab.name}
              href={tab.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex flex-col items-center justify-center flex-1 h-full gap-1 transition-all relative",
                isActive ? "text-primary scale-105" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <span className={cn("rounded-full px-4 py-1", isActive && "bg-primary text-primary-foreground")}><Icon className="size-5" /></span>
              <span className="text-[11px] font-medium">{tab.name}</span>
            </Link>
          )
        })}

        {/* More Tab trigger opening Sheet */}
        <Sheet open={isOpen} onOpenChange={setIsOpen}>
          <SheetTrigger asChild>
            <button
              className={cn(
                "flex flex-col items-center justify-center flex-1 h-full gap-1 transition-all",
                isOpen ? "text-primary scale-105" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Menu className="h-5.5 w-5.5" />
              <span className="text-[11px] font-medium">More</span>
            </button>
          </SheetTrigger>
          <SheetContent side="bottom" className="mx-auto max-w-xl rounded-t-2xl max-h-[85vh] p-0 overflow-y-auto">
            <SheetHeader className="border-b p-5 flex-row items-center gap-3 space-y-0">
              <Coffee className="h-6 w-6 text-primary" />
              <SheetTitle className="text-lg font-bold tracking-tight text-primary">
                {activeBrand.logoText} Menu
              </SheetTitle>
            </SheetHeader>
            <div className="p-4 space-y-2 pb-8">
              <div className="grid grid-cols-1 gap-1">
                {visibleMoreItems.map((item) => {
                  const isActive = pathname.startsWith(item.href)
                  const Icon = item.icon

                  return (
                    <Link
                      key={item.name}
                      href={item.href}
                      onClick={() => setIsOpen(false)}
                      className={cn(
                        "flex items-center justify-between rounded-xl px-4 py-3 text-sm font-medium transition-all",
                        isActive
                          ? "bg-primary/10 text-primary"
                          : "hover:bg-secondary text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <Icon className="h-5 w-5" />
                        <span>{item.name}</span>
                      </div>
                      <ChevronRight className="h-4 w-4 opacity-50" />
                    </Link>
                  )
                })}
              </div>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </nav>
  )
}
