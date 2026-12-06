import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [{ data: credits }, { data: subscription }, { data: logs }, { data: transactions }] =
    await Promise.all([
      supabase.from("user_credits").select("*").eq("user_id", user.id).single(),
      supabase.from("subscriptions").select("*").eq("user_id", user.id).single(),
      supabase
        .from("usage_logs")
        .select("id, provider, model_id, input_tokens, output_tokens, credits_charged, tool_used, status, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("credit_transactions")
        .select("id, amount, type, description, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(30),
    ]);

  return NextResponse.json({
    credits,
    subscription,
    logs: logs ?? [],
    transactions: transactions ?? [],
  });
}
