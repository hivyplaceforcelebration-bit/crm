import type React from "react"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { DashboardHeader } from "@/components/dashboard-header"
import { BrandProvider } from "@/hooks/use-brand"
import { MobileBottomNav } from "@/components/mobile-bottom-nav"
import { Toaster } from "@/components/ui/sonner"
import { RoleGate } from "@/components/role-gate"

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) {
    redirect("/auth/login")
  }

  return (
    <BrandProvider>
      <div className="min-h-dvh bg-secondary/30">
        <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col bg-background sm:border-x">
          <DashboardHeader user={user} />
          <main className="min-w-0 flex-1 px-4 pt-5 pb-32 sm:px-6">
            <RoleGate>{children}</RoleGate>
          </main>
        </div>
        <MobileBottomNav />
        <Toaster />
      </div>
    </BrandProvider>
  )
}
