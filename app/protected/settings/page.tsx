"use client"

import { useState, useEffect, useCallback, useRef, Suspense } from "react"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import {
  Building2, Users, Bell, Plus, Edit, Trash2,
  MapPin, Phone, Mail, Settings2, MessageSquare, Loader2, ShieldCheck,
} from "lucide-react"
import { toast } from "sonner"
import {
  getOutlets, createOutlet, updateOutlet, toggleOutletActive,
  getUserRoles, createStaffUser, updateUserRole,
  bookingAlertStaff, setBookingAlertStaff,
  getBusinessSettings, updateBusinessSettings,
  type Outlet, type UserRole, type BusinessSettings,
} from "@/lib/actions/settings"
import { getTemplates, saveTemplate, deleteTemplate, type MessageTemplate } from "@/lib/actions/marketing"
import { getWhatsAppHubStatus, getAllWhatsAppSessions, startWhatsAppPairing, getWhatsAppQr, disconnectWhatsApp, testWhatsAppConnection } from "@/lib/actions/whatsapp"
import { uploadMedia } from "@/lib/actions/media"

const defaultOutletForm = { name: "", city: "", address: "", phone: "", email: "", capacity: 8, logo_url: "" }
const defaultTemplateForm = { name: "", body: "", category: "transactional" }
function BookingAlertRecipients() {
  const [staff, setStaff] = useState<Awaited<ReturnType<typeof bookingAlertStaff>>>([])
  const [status, setStatus] = useState("Loading staff…")
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    bookingAlertStaff().then(rows => {
      setStaff(rows)
      setStatus(rows.length ? "" : "Add active staff and mobile numbers to enable individual alerts.")
    }).catch(() => setStatus("Staff settings unavailable. Check admin access and the booking alert migration."))
  }, [])

  return <Card>
    <CardHeader>
      <CardTitle className="text-base">Staff WhatsApp confirmations</CardTitle>
      <CardDescription>Each outlet receives confirmed bookings on its WhatsApp number. Select additional staff to receive customer details for their outlet. Staff assigned to Both receive both outlets.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-3">
      {status && <p role="status" className="text-sm">{status}</p>}
      {staff.map(person => (
        <label key={person.id} className="flex items-center gap-3 text-sm">
          <input type="checkbox" checked={person.enabled} disabled={saving || !person.phone}
            onChange={async e => {
              const enabled = e.target.checked
              setSaving(true)
              try {
                await setBookingAlertStaff(person.id, person.phone, person.outlet, enabled)
                setStaff(rows => rows.map(row => row.id === person.id ? { ...row, enabled } : row))
                toast.success("Staff alerts updated")
              } catch {
                toast.error("Check the staff mobile number and outlet and try again.")
              } finally {
                setSaving(false)
              }
            }} />
          {person.name} · {person.outlet} · {person.phone || "Mobile missing"}
        </label>
      ))}
    </CardContent>
  </Card>
}

const defaultUserForm = { email: "", password: "", name: "", role: "staff", outlet_access: "all" }
const roleLabels: Record<string, string> = { admin: "Admin", manager: "Manager", agent: "Agent", staff: "Staff" }

function SettingsPageInner() {
  const searchParams = useSearchParams()
  const requestedTab = searchParams.get("tab") ?? ""
  const [activeTab, setActiveTab] = useState(
    ["outlets", "users", "notifications", "general"].includes(requestedTab) ? requestedTab : "outlets"
  )

  // Outlets
  const [outlets, setOutlets] = useState<Outlet[]>([])
  const [showAddOutlet, setShowAddOutlet] = useState(false)
  const [editingOutlet, setEditingOutlet] = useState<Outlet | null>(null)
  const [outletForm, setOutletForm] = useState(defaultOutletForm)
  const [savingOutlet, setSavingOutlet] = useState(false)
  const [uploadingLogo, setUploadingLogo] = useState(false)

  // Templates (notifications tab)
  const [templates, setTemplates] = useState<MessageTemplate[]>([])
  const [showAddTemplate, setShowAddTemplate] = useState(false)
  const [templateForm, setTemplateForm] = useState(defaultTemplateForm)
  const [savingTemplate, setSavingTemplate] = useState(false)
  const [waStatus, setWaStatus] = useState<{ configured: boolean; connected?: boolean; phoneNumber?: string | null } | null>(null)
  // outlet.city -> that outlet's own session (separate from the shared
  // default above). Populated from getAllWhatsAppSessions().
  const [outletWaStatus, setOutletWaStatus] = useState<Record<string, { connected: boolean; phoneNumber: string | null }>>({})
  const [showQrDialog, setShowQrDialog] = useState(false)
  // Which session the open QR dialog is pairing: null = the shared default,
  // otherwise an outlet's city.
  const [qrDialogOutlet, setQrDialogOutlet] = useState<string | null>(null)
  const [qrImage, setQrImage] = useState<string | null>(null)
  const [qrConnecting, setQrConnecting] = useState(false)
  const [qrError, setQrError] = useState<string | null>(null)
  const pairingAttempt = useRef(0)
  useEffect(() => () => { pairingAttempt.current++ }, [])
  const [disconnectingWa, setDisconnectingWa] = useState<string | null>(null)
  const [testingWa, setTestingWa] = useState<string | null>(null)

  // Users & roles
  const [users, setUsers] = useState<UserRole[]>([])
  const [showAddUser, setShowAddUser] = useState(false)
  const [userForm, setUserForm] = useState(defaultUserForm)
  const [savingUser, setSavingUser] = useState(false)

  // Business settings (general)
  const [business, setBusiness] = useState<BusinessSettings | null>(null)
  const [businessForm, setBusinessForm] = useState<BusinessSettings | null>(null)
  const [savingBusiness, setSavingBusiness] = useState(false)

  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [o, t, u, b, wa, waSessions] = await Promise.all([
        getOutlets(), getTemplates(), getUserRoles(), getBusinessSettings(), getWhatsAppHubStatus(),
        getAllWhatsAppSessions(),
      ])
      setOutlets(o)
      setTemplates(t)
      setUsers(u)
      setBusiness(b)
      setBusinessForm(b)
      setWaStatus(wa)
      const byOutlet: Record<string, { connected: boolean; phoneNumber: string | null }> = {}
      for (const session of waSessions) {
        if (session.outlet) {
          byOutlet[session.outlet] = { connected: session.status === "CONNECTED", phoneNumber: session.phoneNumber }
        }
      }
      setOutletWaStatus(byOutlet)
    } catch {
      toast.error("Failed to load settings")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // ── Outlets ─────────────────────────────────────────────────────────────────
  const openEditOutlet = (outlet: Outlet) => {
    setEditingOutlet(outlet)
    setOutletForm({
      name: outlet.name,
      city: outlet.city,
      address: outlet.address || "",
      phone: outlet.phone || "",
      email: outlet.email || "",
      capacity: outlet.capacity,
      logo_url: outlet.logo_url || "",
    })
    setShowAddOutlet(true)
  }

  const handleLogoUpload = async (file: File) => {
    setUploadingLogo(true)
    const formData = new FormData()
    formData.append("file", file)
    const res = await uploadMedia("outlet-logos", formData)
    setUploadingLogo(false)
    if ("error" in res) {
      toast.error(res.error)
      return
    }
    setOutletForm((f) => ({ ...f, logo_url: res.url }))
  }

  const handleSaveOutlet = async () => {
    if (!outletForm.name.trim() || !outletForm.city.trim()) {
      toast.error("Name and city are required")
      return
    }
    setSavingOutlet(true)
    try {
      if (editingOutlet) {
        await updateOutlet(editingOutlet.id, outletForm)
        toast.success("Outlet updated")
      } else {
        await createOutlet(outletForm)
        toast.success("Outlet added")
      }
      setShowAddOutlet(false)
      setEditingOutlet(null)
      setOutletForm(defaultOutletForm)
      load()
    } catch {
      toast.error("Failed to save outlet")
    } finally {
      setSavingOutlet(false)
    }
  }

  // ── WhatsApp pairing ───────────────────────────────────────────────────────
  // outlet: undefined pairs the shared default number (unchanged original
  // behavior); an outlet's city pairs that outlet's own separate number.
  const handleConnectWhatsApp = async (outlet?: string) => {
    const attempt = ++pairingAttempt.current
    setQrDialogOutlet(outlet ?? "")
    setShowQrDialog(true)
    setQrConnecting(true)
    setQrImage(null)
    setQrError(null)
    try {
      const start = await startWhatsAppPairing(outlet)
      if (attempt !== pairingAttempt.current) return
      if (!start.ok) throw new Error(start.error || "Failed to start pairing")
      for (let i = 0; i < 34; i++) {
        await new Promise((r) => setTimeout(r, 3000))
        if (attempt !== pairingAttempt.current) return
        const res = await getWhatsAppQr(outlet)
        if (attempt !== pairingAttempt.current) return
        if (res.status === "CONNECTED") {
          toast.success(`WhatsApp paired: ${res.phoneNumber || ""}`)
          setShowQrDialog(false)
          if (outlet) setOutletWaStatus((prev) => ({ ...prev, [outlet]: { connected: true, phoneNumber: res.phoneNumber ?? null } }))
          return
        }
        if (["ERROR", "EXPIRED", "LOGGED_OUT", "NOT_CONFIGURED"].includes(res.status)) throw new Error(res.error || "WhatsApp is unavailable. Please try again.")
        if (res.qr) setQrImage(res.qr)
      }
      throw new Error("QR pairing expired. Please try again.")
    } catch (error) {
      if (attempt !== pairingAttempt.current) return
      const message = error instanceof Error ? error.message : "Could not start WhatsApp"
      setQrError(message)
      setQrImage(null)
      toast.error(message)
    } finally {
      if (attempt === pairingAttempt.current) setQrConnecting(false)
    }
  }

  const handleDisconnectWhatsApp = async (outlet?: string) => {
    if (!confirm("Disconnect this WhatsApp number? Automated messages will stop until a new number is paired.")) return
    setDisconnectingWa(outlet ?? "")
    const res = await disconnectWhatsApp(outlet)
    if (res.ok) {
      toast.success("WhatsApp disconnected")
      if (outlet) {
        setOutletWaStatus((prev) => ({ ...prev, [outlet]: { connected: false, phoneNumber: null } }))
      } else {
        setWaStatus(await getWhatsAppHubStatus())
      }
    } else {
      toast.error(res.error || "Failed to disconnect")
    }
    setDisconnectingWa(null)
  }

  const handleTestWhatsApp = async (outlet: string) => {
    if (testingWa || !confirm("Send one clearly marked test to this outlet’s own paired WhatsApp number? No booking will be created.")) return
    setTestingWa(outlet)
    try {
      const result = await testWhatsAppConnection(outlet)
      if (result.ok) toast.success("Test accepted. Confirm it arrived in the paired number’s self-chat.")
      else toast.error(result.error || "Test failed.")
    } catch {
      toast.error("Test failed. Check the connection.")
    } finally {
      setTestingWa(null)
    }
  }

  // ── Templates ───────────────────────────────────────────────────────────────
  const handleSaveTemplate = async () => {
    if (!templateForm.name.trim() || !templateForm.body.trim()) {
      toast.error("Name and message body are required")
      return
    }
    setSavingTemplate(true)
    try {
      await saveTemplate(templateForm)
      toast.success("Template saved")
      setShowAddTemplate(false)
      setTemplateForm(defaultTemplateForm)
      load()
    } catch {
      toast.error("Failed to save template")
    } finally {
      setSavingTemplate(false)
    }
  }

  const handleDeleteTemplate = async (id: string) => {
    try {
      await deleteTemplate(id)
      toast.success("Template deleted")
      load()
    } catch {
      toast.error("Failed to delete template")
    }
  }

  // ── Users & Roles ───────────────────────────────────────────────────────────
  const handleCreateUser = async () => {
    if (!userForm.email.trim() || !userForm.password || !userForm.name.trim()) {
      toast.error("Name, email, and password are required")
      return
    }
    if (userForm.password.length < 6) {
      toast.error("Password must be at least 6 characters")
      return
    }
    setSavingUser(true)
    try {
      await createStaffUser(userForm)
      toast.success("User created")
      setShowAddUser(false)
      setUserForm(defaultUserForm)
      load()
    } catch (e: any) {
      toast.error(e.message || "Failed to create user")
    } finally {
      setSavingUser(false)
    }
  }

  const handleToggleUserActive = async (u: UserRole) => {
    try {
      await updateUserRole(u.id, { is_active: !u.is_active })
      load()
    } catch {
      toast.error("Failed to update user")
    }
  }

  const handleRoleChange = async (id: string, role: string) => {
    try {
      await updateUserRole(id, { role })
      toast.success("Role updated")
      load()
    } catch {
      toast.error("Failed to update role")
    }
  }

  // ── Business Settings ───────────────────────────────────────────────────────
  const handleSaveBusiness = async () => {
    if (!businessForm) return
    setSavingBusiness(true)
    try {
      await updateBusinessSettings(businessForm)
      toast.success("Settings saved")
      setBusiness(businessForm)
    } catch {
      toast.error("Failed to save settings")
    } finally {
      setSavingBusiness(false)
    }
  }

  const businessDirty = business && businessForm && JSON.stringify(business) !== JSON.stringify(businessForm)

  return (
    <div className="flex-1 space-y-4 p-4 md:p-6 pt-4">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Settings</h1>
          <p className="text-muted-foreground">
            Manage outlets, users, notifications, and general settings
          </p>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="outlets" className="flex items-center gap-2">
            <Building2 className="h-4 w-4" />
            Outlets
          </TabsTrigger>
          <TabsTrigger value="users" className="flex items-center gap-2">
            <Users className="h-4 w-4" />
            Users & Roles
          </TabsTrigger>
          <TabsTrigger value="notifications" className="flex items-center gap-2">
            <Bell className="h-4 w-4" />
            Notifications
          </TabsTrigger>
          <TabsTrigger value="general" className="flex items-center gap-2">
            <Settings2 className="h-4 w-4" />
            General
          </TabsTrigger>
        </TabsList>

        {/* Outlets Tab — real data */}
        <TabsContent value="outlets" className="mt-4 space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold">Manage Outlets</h2>
            <Dialog open={showAddOutlet} onOpenChange={(open) => { setShowAddOutlet(open); if (!open) { setEditingOutlet(null); setOutletForm(defaultOutletForm) } }}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="h-4 w-4 mr-2" />
                  Add Outlet
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-lg">
                <DialogHeader>
                  <DialogTitle>{editingOutlet ? "Edit Outlet" : "Add New Outlet"}</DialogTitle>
                  <DialogDescription>{editingOutlet ? "Update outlet details" : "Add a new cafe outlet location"}</DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <div className="grid gap-2">
                    <Label>Logo</Label>
                    <div className="flex items-center gap-3">
                      {outletForm.logo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={outletForm.logo_url} alt="Outlet logo" className="h-14 w-14 rounded-md object-contain border bg-white" />
                      ) : (
                        <div className="h-14 w-14 rounded-md border border-dashed flex items-center justify-center text-muted-foreground text-xs">
                          No logo
                        </div>
                      )}
                      <div className="flex flex-col gap-1">
                        <Input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          disabled={uploadingLogo}
                          onChange={(e) => { const file = e.target.files?.[0]; if (file) handleLogoUpload(file) }}
                          className="text-xs"
                        />
                        <span className="text-xs text-muted-foreground">
                          {uploadingLogo ? "Uploading…" : "Shown on invoices and in the sidebar when this outlet is selected"}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="grid gap-2">
                    <Label>Outlet Name</Label>
                    <Input placeholder="Friends Factory - City" value={outletForm.name} onChange={(e) => setOutletForm((f) => ({ ...f, name: e.target.value }))} />
                  </div>
                  <div className="grid gap-2">
                    <Label>City</Label>
                    <Input placeholder="City name" value={outletForm.city} onChange={(e) => setOutletForm((f) => ({ ...f, city: e.target.value }))} />
                  </div>
                  <div className="grid gap-2">
                    <Label>Address</Label>
                    <Textarea placeholder="Full address" value={outletForm.address} onChange={(e) => setOutletForm((f) => ({ ...f, address: e.target.value }))} />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="grid gap-2">
                      <Label>Phone</Label>
                      <Input placeholder="+91 98765 43210" value={outletForm.phone} onChange={(e) => setOutletForm((f) => ({ ...f, phone: e.target.value }))} />
                    </div>
                    <div className="grid gap-2">
                      <Label>Email</Label>
                      <Input placeholder="outlet@friendsfactory.cafe" value={outletForm.email} onChange={(e) => setOutletForm((f) => ({ ...f, email: e.target.value }))} />
                    </div>
                  </div>
                  <div className="grid gap-2">
                    <Label>Capacity (tables)</Label>
                    <Input type="number" placeholder="8" value={outletForm.capacity} onChange={(e) => setOutletForm((f) => ({ ...f, capacity: Number(e.target.value) }))} />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setShowAddOutlet(false)}>Cancel</Button>
                  <Button onClick={handleSaveOutlet} disabled={savingOutlet}>
                    {savingOutlet && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    {editingOutlet ? "Save Changes" : "Add Outlet"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>

          {loading ? (
            <p className="text-sm text-muted-foreground py-8 text-center">Loading…</p>
          ) : outlets.length === 0 ? (
            <Card><CardContent className="text-center py-12 text-muted-foreground">No outlets yet</CardContent></Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {outlets.map((outlet) => (
                <Card key={outlet.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        {outlet.logo_url && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={outlet.logo_url} alt={`${outlet.name} logo`} className="h-10 w-10 rounded-md object-contain border bg-white" />
                        )}
                        <div>
                          <CardTitle className="text-lg">{outlet.name}</CardTitle>
                          <CardDescription className="flex items-center gap-1 mt-1">
                            <MapPin className="h-3 w-3" />
                            {outlet.city}
                          </CardDescription>
                        </div>
                      </div>
                      <Badge
                        variant={outlet.is_active ? "default" : "secondary"}
                        className="cursor-pointer"
                        onClick={() => toggleOutletActive(outlet.id, !outlet.is_active).then(load)}
                      >
                        {outlet.is_active ? "active" : "inactive"}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {outlet.address && <div className="text-sm text-muted-foreground">{outlet.address}</div>}
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      {outlet.phone && (
                        <div className="flex items-center gap-2">
                          <Phone className="h-4 w-4 text-muted-foreground" />
                          {outlet.phone}
                        </div>
                      )}
                      {outlet.email && (
                        <div className="flex items-center gap-2">
                          <Mail className="h-4 w-4 text-muted-foreground" />
                          {outlet.email}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between pt-2">
                      <p className="text-sm">
                        <span className="text-muted-foreground">Capacity:</span> {outlet.capacity} tables
                      </p>
                      <Button variant="outline" size="sm" onClick={() => openEditOutlet(outlet)}>
                        <Edit className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="users" className="mt-4 space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold">User Management</h2>
            <Dialog open={showAddUser} onOpenChange={setShowAddUser}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="h-4 w-4 mr-2" />
                  Add User
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Add New User</DialogTitle>
                  <DialogDescription>Creates a real login account for this person</DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <div className="grid gap-2">
                    <Label>Full Name</Label>
                    <Input value={userForm.name} onChange={(e) => setUserForm((f) => ({ ...f, name: e.target.value }))} placeholder="Enter name" />
                  </div>
                  <div className="grid gap-2">
                    <Label>Email</Label>
                    <Input type="email" value={userForm.email} onChange={(e) => setUserForm((f) => ({ ...f, email: e.target.value }))} placeholder="user@friendsfactory.cafe" />
                  </div>
                  <div className="grid gap-2">
                    <Label>Temporary Password</Label>
                    <Input type="password" value={userForm.password} onChange={(e) => setUserForm((f) => ({ ...f, password: e.target.value }))} placeholder="At least 6 characters" />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="grid gap-2">
                      <Label>Role</Label>
                      <Select value={userForm.role} onValueChange={(v) => setUserForm((f) => ({ ...f, role: v }))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="admin">Admin</SelectItem>
                          <SelectItem value="manager">Manager</SelectItem>
                          <SelectItem value="agent">Agent</SelectItem>
                          <SelectItem value="staff">Staff</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2">
                      <Label>Outlet Access</Label>
                      <Select value={userForm.outlet_access} onValueChange={(v) => setUserForm((f) => ({ ...f, outlet_access: v }))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Outlets</SelectItem>
                          <SelectItem value="Surat">Surat</SelectItem>
                          <SelectItem value="Vadodara">Vadodara</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setShowAddUser(false)}>Cancel</Button>
                  <Button onClick={handleCreateUser} disabled={savingUser}>
                    {savingUser && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    Add User
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Outlet Access</TableHead>
                    <TableHead className="text-center">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-8">Loading…</TableCell></TableRow>
                  ) : users.length === 0 ? (
                    <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-8">No users yet</TableCell></TableRow>
                  ) : (
                    users.map((u) => (
                      <TableRow key={u.id}>
                        <TableCell className="font-medium">{u.name || "—"}</TableCell>
                        <TableCell className="text-muted-foreground">{u.email}</TableCell>
                        <TableCell>
                          <Select value={u.role} onValueChange={(v) => handleRoleChange(u.id, v)}>
                            <SelectTrigger className="w-[120px] h-8"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {Object.entries(roleLabels).map(([v, label]) => (
                                <SelectItem key={v} value={v}>{label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>{u.outlet_access === "all" ? "All Outlets" : u.outlet_access}</TableCell>
                        <TableCell className="text-center">
                          <Badge
                            variant={u.is_active ? "default" : "secondary"}
                            className={`cursor-pointer ${u.is_active ? "bg-emerald-500" : ""}`}
                            onClick={() => handleToggleUserActive(u)}
                          >
                            {u.is_active ? "active" : "inactive"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Role Permissions Reference</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                {[
                  { role: "Admin", permissions: ["Full Access", "Settings", "Users", "Reports"] },
                  { role: "Manager", permissions: ["Bookings", "Customers", "Reports", "Staff"] },
                  { role: "Agent", permissions: ["Leads", "Bookings", "Customers", "Payments"] },
                  { role: "Staff", permissions: ["View Bookings", "Check-in", "Operations"] },
                ].map((item) => (
                  <div key={item.role} className="p-3 border rounded-lg">
                    <p className="font-medium mb-2">{item.role}</p>
                    <div className="space-y-1">
                      {item.permissions.map((perm) => (
                        <div key={perm} className="flex items-center gap-2 text-sm text-muted-foreground">
                          <ShieldCheck className="h-3 w-3 text-emerald-500" />
                          {perm}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground mt-3">
                Both enforced: page access follows the chart above (a Manager or Agent trying to open Settings, for example, is blocked), and Outlet Access on the Users tab restricts which outlet&apos;s bookings, leads, customers, invoices and packages a user can see.
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Notifications */}
        <TabsContent value="notifications" className="mt-4 space-y-4">
          <BookingAlertRecipients />
          {!waStatus?.configured ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">WhatsApp Automation</CardTitle>
                <CardDescription>
                  Sends booking confirmations, reminders 24 hours and 2 hours before the booking, and review requests 2 hours after it ends.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Badge variant="secondary">Not configured</Badge>
                  WhatsApp is unavailable. Ask your administrator to check the connection service.
                </div>
              </CardContent>
            </Card>
          ) : (
            /* One card per outlet — no separate "shared number" card. An outlet
               without its own dedicated pairing just shows the shared/default
               session's status here (that's what's actually sending its
               messages), with an option to give it a number of its own. */
            outlets.filter((o) => o.is_active).map((outlet) => {
              const dedicated = outletWaStatus[outlet.city]
              const usingShared = !dedicated?.connected && !!waStatus.connected
              const connected = dedicated?.connected || usingShared
              const phoneNumber = dedicated?.connected ? dedicated.phoneNumber : waStatus.phoneNumber
              return (
                <Card key={outlet.id}>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">{outlet.name} WhatsApp</CardTitle>
                    <CardDescription>
                      {usingShared
                        ? `Currently sending via the shared automation number — connect a separate number to give ${outlet.city} its own.`
                        : `Dedicated number for ${outlet.city}.`}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {connected ? (
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <div className="flex items-center gap-2">
                          <Badge className="bg-emerald-500">Paired</Badge>
                          <span className="text-muted-foreground">
                            {phoneNumber || "Number"} is paired{usingShared ? " (shared)" : ""}. Connects when sending.
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          {!usingShared && phoneNumber && (
                            <Button size="sm" variant="outline" disabled={!!testingWa} onClick={() => handleTestWhatsApp(outlet.city)}>
                              {testingWa === outlet.city ? "Testing…" : "Send self-test"}
                            </Button>
                          )}
                          {usingShared && (
                            <Button size="sm" variant="outline" onClick={() => handleConnectWhatsApp(outlet.city)}>
                              Use separate number
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleDisconnectWhatsApp(usingShared ? undefined : outlet.city)}
                            disabled={disconnectingWa === (usingShared ? "" : outlet.city)}
                          >
                            {disconnectingWa === (usingShared ? "" : outlet.city) && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            Disconnect
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary">Not paired</Badge>
                          <span className="text-muted-foreground">No WhatsApp number connected for {outlet.city} yet.</span>
                        </div>
                        <Button size="sm" onClick={() => handleConnectWhatsApp(outlet.city)}>Connect WhatsApp</Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )
            })
          )}

          <Dialog open={showQrDialog} onOpenChange={(o) => { if (!o) { pairingAttempt.current++; setShowQrDialog(false); setQrConnecting(false) } }}>
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle>Scan to connect WhatsApp{qrDialogOutlet ? ` — ${qrDialogOutlet}` : ""}</DialogTitle>
                <DialogDescription>Open WhatsApp → Settings → Linked Devices → Link a Device</DialogDescription>
              </DialogHeader>
              <div className="flex flex-col items-center justify-center py-4 min-h-[280px]">
                {qrError ? (
                  <div className="space-y-3 text-center" role="alert">
                    <p className="text-sm text-destructive">{qrError}</p>
                    <Button onClick={() => handleConnectWhatsApp(qrDialogOutlet || undefined)}>Try again</Button>
                  </div>
                ) : qrImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qrImage} alt="WhatsApp QR code" className="w-64 h-64" />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-muted-foreground">
                    <Loader2 className="h-6 w-6 animate-spin" />
                    <span className="text-sm">Waiting for QR code…</span>
                  </div>
                )}
              </div>
              {qrConnecting && qrImage && (
                <p className="text-xs text-center text-muted-foreground">
                  Refreshes automatically if it expires — keep this open until connected.
                </p>
              )}
            </DialogContent>
          </Dialog>

          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold">Message Templates</h2>
            <Dialog open={showAddTemplate} onOpenChange={setShowAddTemplate}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="h-4 w-4 mr-2" />
                  Add Template
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>New Template</DialogTitle>
                  <DialogDescription>Used for CRM notifications</DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <div className="grid gap-2">
                    <Label>Template Name</Label>
                    <Input value={templateForm.name} onChange={(e) => setTemplateForm((f) => ({ ...f, name: e.target.value }))} />
                  </div>
                  <div className="grid gap-2">
                    <Label>Category</Label>
                    <Select value={templateForm.category} onValueChange={(v) => setTemplateForm((f) => ({ ...f, category: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="transactional">Transactional</SelectItem>
                        <SelectItem value="promotional">Promotional</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label>Message Body</Label>
                    <Textarea rows={5} value={templateForm.body} onChange={(e) => setTemplateForm((f) => ({ ...f, body: e.target.value }))} />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setShowAddTemplate(false)}>Cancel</Button>
                  <Button onClick={handleSaveTemplate} disabled={savingTemplate}>
                    {savingTemplate && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    Save Template
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Template Name</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead className="w-24"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground py-8">Loading…</TableCell></TableRow>
                  ) : templates.length === 0 ? (
                    <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground py-8">No templates yet</TableCell></TableRow>
                  ) : (
                    templates.map((template) => (
                      <TableRow key={template.id}>
                        <TableCell className="font-medium">{template.name}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-green-600 capitalize">
                            <MessageSquare className="h-3 w-3 mr-1" />
                            {template.category}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Button variant="ghost" size="icon" onClick={() => handleDeleteTemplate(template.id)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="general" className="mt-4 space-y-4">
          <h2 className="text-lg font-semibold">General Settings</h2>
          {!businessForm ? (
            <p className="text-sm text-muted-foreground py-8 text-center">Loading…</p>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Business Information</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-2">
                  <Label>Business Name</Label>
                  <Input
                    value={businessForm.business_name}
                    onChange={(e) => setBusinessForm((f) => f && { ...f, business_name: e.target.value })}
                  />
                </div>
                <div className="grid gap-2">
                  <Label>GSTIN</Label>
                  <Input
                    value={businessForm.gstin || ""}
                    onChange={(e) => setBusinessForm((f) => f && { ...f, gstin: e.target.value })}
                  />
                </div>
                <div className="grid gap-2">
                  <Label>Support Email</Label>
                  <Input
                    value={businessForm.support_email || ""}
                    onChange={(e) => setBusinessForm((f) => f && { ...f, support_email: e.target.value })}
                  />
                </div>
                <div className="grid gap-2">
                  <Label>Support Phone</Label>
                  <Input
                    value={businessForm.support_phone || ""}
                    onChange={(e) => setBusinessForm((f) => f && { ...f, support_phone: e.target.value })}
                  />
                </div>
                <Button onClick={handleSaveBusiness} disabled={!businessDirty || savingBusiness}>
                  {savingBusiness ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                  Save Changes
                </Button>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-muted-foreground">Loading…</div>}>
      <SettingsPageInner />
    </Suspense>
  )
}
