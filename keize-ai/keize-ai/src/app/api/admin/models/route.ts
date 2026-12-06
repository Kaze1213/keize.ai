import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/security/admin-guard";

const UpdateModelSchema = z.object({
  modelId: z.string().min(1),
  isEnabled: z.boolean().optional(),
  isDefault: z.boolean().optional(),
  minPlanTier: z.enum(["FREE", "PLUS", "PRO"]).optional(),
  inputCostPer1m: z.number().nonnegative().optional(),
  outputCostPer1m: z.number().nonnegative().optional(),
  maxOutputTokens: z.number().int().positive().max(65536).optional(),
});

export async function GET() {
  const guard = await requireAdmin();
  if ("error" in guard) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const { data, error } = await guard.admin
    .from("model_configs")
    .select("*")
    .order("sort_order", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ models: data ?? [] });
}

export async function PATCH(req: Request) {
  const guard = await requireAdmin();
  if ("error" in guard) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const body = await req.json();
  const parsed = UpdateModelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid model update payload" }, { status: 400 });
  }

  const { modelId, ...rest } = parsed.data;
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (rest.isEnabled !== undefined) updates.is_enabled = rest.isEnabled;
  if (rest.isDefault !== undefined) updates.is_default = rest.isDefault;
  if (rest.minPlanTier !== undefined) updates.min_plan_tier = rest.minPlanTier;
  if (rest.inputCostPer1m !== undefined) updates.input_cost_per_1m = rest.inputCostPer1m;
  if (rest.outputCostPer1m !== undefined) updates.output_cost_per_1m = rest.outputCostPer1m;
  if (rest.maxOutputTokens !== undefined) updates.max_output_tokens = rest.maxOutputTokens;

  if (rest.isDefault) {
    await guard.admin
      .from("model_configs")
      .update({ is_default: false })
      .neq("model_id", modelId);
  }

  const { data, error } = await guard.admin
    .from("model_configs")
    .update(updates)
    .eq("model_id", modelId)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await guard.admin.from("admin_logs").insert({
    admin_id: guard.adminUserId,
    action: "update_model_config",
    target_type: "model_configs",
    target_id: modelId,
    details: updates,
  });

  return NextResponse.json({ model: data });
}
