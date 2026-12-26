import "server-only"
import { createClient } from "@/lib/supabase/server"
import { ROLE_ROUTES } from "@/lib/permissions"

export async function requireActiveUser(roles?: readonly string[]) {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) throw new Error("Please sign in again")
  const { data, error } = await supabase.from("user_roles").select("role,outlet_access,is_active").eq("id", user.id).maybeSingle()
  if (error || !data?.is_active || !Object.hasOwn(ROLE_ROUTES, data.role)) throw new Error("Your account needs an active staff role. Contact an administrator.")
  if (roles && !roles.includes(data.role)) throw new Error("You do not have permission for this action")
  return { user, role: data.role as string, outlet_access: data.outlet_access as string }
}
