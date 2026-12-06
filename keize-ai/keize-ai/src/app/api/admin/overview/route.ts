import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/security/admin-guard";

export async function GET() {
  const guard = await requireAdmin();
  if ("error" in guard) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const { admin } = guard;

  const [
    { count: totalUsers },
    { count: totalMessages },
    { data: usageRows },
    { data: adminLogs },
    { data: planConfigs },
  ] = await Promise.all([
    admin.from("profiles").select("*", { count: "exact", head: true }),
    admin.from("messages").select("*", { count: "exact", head: true }),
    admin
      .from("usage_logs")
      .select("input_tokens, output_tokens, estimated_cost_usd, status, user_id, created_at")
      .order("created_at", { ascending: false })
      .limit(1000),
    admin
      .from("admin_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30),
    admin.from("plan_configs").select("*").order("plan_tier"),
  ]);

  const rows = usageRows ?? [];
  const activeUsersSet = new Set(rows.map((r) => r.user_id));
  const totalTokens = rows.reduce(
    (sum, r) => sum + (r.input_tokens ?? 0) + (r.output_tokens ?? 0),
    0
  );
  const totalSpendUsd = rows.reduce(
    (sum, r) => sum + Number(r.estimated_cost_usd ?? 0),
    0
  );
  const failedRequests = rows.filter((r) => r.status === "error").length;

  return NextResponse.json({
    metrics: {
      totalUsers: totalUsers ?? 0,
      activeUsers: activeUsersSet.size,
      totalMessages: totalMessages ?? 0,
      totalRequests: rows.length,
      totalTokens,
      estimatedSpendUsd: Number(totalSpendUsd.toFixed(4)),
      failedRequests,
    },
    adminLogs: adminLogs ?? [],
    planConfigs: planConfigs ?? [],
  });
}
