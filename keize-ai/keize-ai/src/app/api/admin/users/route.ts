import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/security/admin-guard";

const UpdateUserSchema = z.object({
  userId: z.string().uuid(),
  status: z.enum(["active", "suspended"]).optional(),
  planTier: z.enum(["FREE", "PLUS", "PRO"]).optional(),
  creditAdjustment: z.number().int().min(-10000).max(50000).optional(),
});

export async function GET(req: Request) {
  const guard = await requireAdmin();
  if ("error" in guard) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim();

  let query = guard.admin
    .from("profiles")
    .select(
      `
      id, email, display_name, role, status, created_at,
      subscriptions(plan_tier, status),
      user_credits(balance_credits, credits_used_this_month)
    `
    )
    .order("created_at", { ascending: false })
    .limit(50);

  if (q) {
    query = query.or(`email.ilike.%${q}%,display_name.ilike.%${q}%`);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ users: data ?? [] });
}

export async function PATCH(req: Request) {
  const guard = await requireAdmin();
  if ("error" in guard) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const body = await req.json();
  const parsed = UpdateUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid user update payload" }, { status: 400 });
  }

  const { userId, status, planTier, creditAdjustment } = parsed.data;

  if (status) {
    await guard.admin.from("profiles").update({ status }).eq("id", userId);
  }
  if (planTier) {
    await guard.admin
      .from("subscriptions")
      .update({ plan_tier: planTier, updated_at: new Date().toISOString() })
      .eq("user_id", userId);
  }
  if (creditAdjustment !== undefined && creditAdjustment !== 0) {
    const { data: current } = await guard.admin
      .from("user_credits")
      .select("balance_credits")
      .eq("user_id", userId)
      .single();
    const nextBalance = Math.max(0, (current?.balance_credits ?? 0) + creditAdjustment);
    await guard.admin
      .from("user_credits")
      .update({ balance_credits: nextBalance })
      .eq("user_id", userId);
    await guard.admin.from("credit_transactions").insert({
      user_id: userId,
      amount: creditAdjustment,
      type: "admin_adjustment",
      description: `Admin adjustment (${creditAdjustment > 0 ? "+" : ""}${creditAdjustment})`,
    });
  }

  await guard.admin.from("admin_logs").insert({
    admin_id: guard.adminUserId,
    action: "update_user",
    target_type: "profiles",
    target_id: userId,
    details: { status, planTier, creditAdjustment },
  });

  return NextResponse.json({ updated: true });
}
