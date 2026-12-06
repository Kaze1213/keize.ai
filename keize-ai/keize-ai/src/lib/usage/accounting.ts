import { createAdminClient } from "@/lib/supabase/admin";
import { getGlobalDailySpendLimitUsd } from "@/lib/env";
import type { ModelConfigRecord, PlanTier } from "@/lib/ai/models";

export interface UsageEstimate {
  estimatedCostUsd: number;
  creditsToCharge: number;
}

/**
 * Computes USD cost from configurable per-1M token rates and converts to platform credits.
 * Minimum 1 credit per successful AI interaction.
 */
export function calculateUsageCost(params: {
  model: Pick<ModelConfigRecord, "inputCostPer1m" | "outputCostPer1m">;
  inputTokens: number;
  outputTokens: number;
  toolUsed?: string | null;
}): UsageEstimate {
  const inputCost = (params.inputTokens / 1_000_000) * params.model.inputCostPer1m;
  const outputCost =
    (params.outputTokens / 1_000_000) * params.model.outputCostPer1m;
  const toolSurchargeUsd =
    params.toolUsed === "image_generation"
      ? 0.04
      : params.toolUsed === "web_research"
        ? 0.005
        : 0;

  const estimatedCostUsd = Number(
    (inputCost + outputCost + toolSurchargeUsd).toFixed(6)
  );

  // 1 credit = $0.001 USD equivalent, minimum 1 credit per completed request
  const creditsToCharge = Math.max(1, Math.ceil(estimatedCostUsd * 1000));

  return { estimatedCostUsd, creditsToCharge };
}

export interface QuotaCheckResult {
  allowed: boolean;
  reason?: string;
  planTier: PlanTier;
  balanceCredits: number;
}

export async function checkUserAndGlobalQuotas(
  userId: string
): Promise<QuotaCheckResult> {
  const admin = createAdminClient();
  if (!admin) {
    return {
      allowed: true,
      planTier: "FREE",
      balanceCredits: 100,
    };
  }

  // 1. Check global emergency daily spend limit
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const { data: globalSpendRows } = await admin
    .from("usage_logs")
    .select("estimated_cost_usd")
    .gte("created_at", startOfDay.toISOString());

  const totalSpendToday = (globalSpendRows ?? []).reduce(
    (sum, r) => sum + Number(r.estimated_cost_usd ?? 0),
    0
  );

  if (totalSpendToday >= getGlobalDailySpendLimitUsd()) {
    return {
      allowed: false,
      reason:
        "Platform emergency daily spending threshold reached. Please try again later.",
      planTier: "FREE",
      balanceCredits: 0,
    };
  }

  // 2. Check user profile status, subscription, and credits
  const [{ data: profile }, { data: sub }, { data: credits }] = await Promise.all([
    admin.from("profiles").select("status").eq("id", userId).single(),
    admin.from("subscriptions").select("plan_tier, status").eq("user_id", userId).single(),
    admin
      .from("user_credits")
      .select("balance_credits, daily_requests_count")
      .eq("user_id", userId)
      .single(),
  ]);

  if (profile?.status === "suspended") {
    return {
      allowed: false,
      reason: "Your account is currently suspended. Contact support.",
      planTier: "FREE",
      balanceCredits: 0,
    };
  }

  const planTier = (sub?.plan_tier as PlanTier) ?? "FREE";
  const balanceCredits = credits?.balance_credits ?? 0;

  if (balanceCredits <= 0) {
    return {
      allowed: false,
      reason: "Insufficient credits. Please upgrade your plan or wait for monthly reset.",
      planTier,
      balanceCredits,
    };
  }

  const { data: planCfg } = await admin
    .from("plan_configs")
    .select("daily_request_limit")
    .eq("plan_tier", planTier)
    .single();

  const dailyLimit = planCfg?.daily_request_limit ?? 30;
  if ((credits?.daily_requests_count ?? 0) >= dailyLimit) {
    return {
      allowed: false,
      reason: `Daily request limit (${dailyLimit}) reached for your ${planTier} plan.`,
      planTier,
      balanceCredits,
    };
  }

  return {
    allowed: true,
    planTier,
    balanceCredits,
  };
}

export async function recordUsageAndDeductCredits(params: {
  userId: string;
  requestId: string;
  provider: string;
  model: ModelConfigRecord;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  toolUsed?: string | null;
  status: "success" | "error" | "aborted";
  errorMessage?: string | null;
}): Promise<void> {
  const admin = createAdminClient();
  if (!admin) return;

  const { estimatedCostUsd, creditsToCharge } =
    params.status === "success"
      ? calculateUsageCost({
          model: params.model,
          inputTokens: params.inputTokens,
          outputTokens: params.outputTokens,
          toolUsed: params.toolUsed,
        })
      : { estimatedCostUsd: 0, creditsToCharge: 0 };

  await admin.from("usage_logs").insert({
    user_id: params.userId,
    request_id: params.requestId,
    provider: params.provider,
    model_id: params.model.modelId,
    input_tokens: params.inputTokens,
    output_tokens: params.outputTokens,
    duration_ms: params.durationMs,
    estimated_cost_usd: estimatedCostUsd,
    credits_charged: creditsToCharge,
    tool_used: params.toolUsed ?? null,
    status: params.status,
    error_message: params.errorMessage ?? null,
  });

  // Never deduct credits for failed or interrupted requests
  if (params.status === "success" && creditsToCharge > 0) {
    await admin.rpc("deduct_user_credits", {
      p_user_id: params.userId,
      p_amount: creditsToCharge,
      p_request_id: params.requestId,
      p_description: `${params.model.displayName} (${params.inputTokens} in / ${params.outputTokens} out)`,
    });
  }
}
