import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getRazorpayClient } from "@/lib/billing/razorpay";

const CheckoutSchema = z.object({
  planTier: z.enum(["PLUS", "PRO"]),
  currency: z.enum(["INR", "USD"]).optional().default("INR"),
});

// Configurable server-side plan pricing in smallest currency unit (paise / cents)
const PLAN_AMOUNTS: Record<"PLUS" | "PRO", Record<"INR" | "USD", number>> = {
  PLUS: { INR: 79900, USD: 1200 },
  PRO: { INR: 199900, USD: 2900 },
};

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    if (!supabase) {
      return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const parsed = CheckoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid plan selection" }, { status: 400 });
    }

    const razorpay = getRazorpayClient();
    const amount = PLAN_AMOUNTS[parsed.data.planTier][parsed.data.currency];

    const order = await razorpay.orders.create({
      amount,
      currency: parsed.data.currency,
      receipt: `keize_${user.id.slice(0, 8)}_${Date.now()}`,
      notes: {
        user_id: user.id,
        plan_tier: parsed.data.planTier,
      },
    });

    return NextResponse.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to initiate checkout.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
