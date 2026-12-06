import { NextResponse } from "next/server";
import { verifyRazorpayWebhookSignature } from "@/lib/billing/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(req: Request) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-razorpay-signature");

  if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }

  const event = JSON.parse(rawBody) as {
    event: string;
    payload?: {
      payment?: {
        entity?: {
          id?: string;
          notes?: { user_id?: string; plan_tier?: "PLUS" | "PRO" };
        };
      };
    };
  };

  if (event.event === "payment.captured") {
    const entity = event.payload?.payment?.entity;
    const userId = entity?.notes?.user_id;
    const planTier = entity?.notes?.plan_tier;

    if (userId && (planTier === "PLUS" || planTier === "PRO")) {
      const { data: planCfg } = await admin
        .from("plan_configs")
        .select("monthly_credits")
        .eq("plan_tier", planTier)
        .single();

      const allowance = planCfg?.monthly_credits ?? (planTier === "PRO" ? 5000 : 1500);

      await Promise.all([
        admin
          .from("subscriptions")
          .update({
            plan_tier: planTier,
            status: "active",
            current_period_start: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", userId),
        admin
          .from("user_credits")
          .update({
            balance_credits: allowance,
            monthly_allowance: allowance,
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", userId),
        admin.from("credit_transactions").insert({
          user_id: userId,
          amount: allowance,
          type: "subscription",
          description: `Upgraded to ${planTier} plan (Payment ${entity?.id ?? "verified"})`,
        }),
      ]);
    }
  }

  return NextResponse.json({ received: true });
}
