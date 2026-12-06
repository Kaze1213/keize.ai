import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminEmail } from "@/lib/env";

export async function requireAdmin() {
  const supabase = await createClient();
  const admin = createAdminClient();
  if (!supabase || !admin) {
    return { error: "Supabase not configured", status: 503 as const };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: "Unauthorized", status: 401 as const };
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("id, email, role")
    .eq("id", user.id)
    .single();

  const authorized =
    profile?.role === "admin" || isAdminEmail(user.email ?? profile?.email);

  if (!authorized) {
    return { error: "Forbidden: Admin access required", status: 403 as const };
  }

  return { admin, adminUserId: user.id };
}
