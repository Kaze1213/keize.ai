import React from "react";
import { getEnvStatus, isAdminEmail } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { ChatWorkspace } from "@/components/chat-workspace";
import { DEFAULT_MODEL_CONFIGS, type ModelConfigRecord } from "@/lib/ai/models";
import type { ConversationSummary } from "@/components/sidebar";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const envStatus = getEnvStatus();
  let initialUser: {
    id: string;
    email: string;
    displayName: string | null;
    isAdmin: boolean;
  } | null = null;
  let initialConversations: ConversationSummary[] = [];
  // The first public release is Gemini-only. Additional providers will be enabled later.
  let initialModels: ModelConfigRecord[] = DEFAULT_MODEL_CONFIGS.filter(
    (model) => model.provider === "google" && model.isDefault
  );

  const supabase = await createClient();
  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const [{ data: profile }, { data: convs }, { data: models }] =
        await Promise.all([
          supabase
            .from("profiles")
            .select("display_name, role")
            .eq("id", user.id)
            .single(),
          supabase
            .from("conversations")
            .select("id, title, project_folder, model_id, last_message_at")
            .eq("user_id", user.id)
            .order("last_message_at", { ascending: false })
            .limit(100),
          supabase
            .from("model_configs")
            .select("*")
            .eq("is_enabled", true)
            .order("sort_order", { ascending: true }),
        ]);

      initialUser = {
        id: user.id,
        email: user.email ?? "",
        displayName: profile?.display_name ?? null,
        isAdmin: profile?.role === "admin" || isAdminEmail(user.email),
      };
      initialConversations = (convs as ConversationSummary[]) ?? [];

      if (models && models.length > 0) {
        initialModels = models
          .filter((m) => m.provider === "google" && m.is_default)
          .map((m) => ({
          modelId: m.model_id,
          displayName: m.display_name,
          provider: m.provider,
          capabilities: m.capabilities ?? ["chat"],
          minPlanTier: m.min_plan_tier,
          inputCostPer1m: Number(m.input_cost_per_1m),
          outputCostPer1m: Number(m.output_cost_per_1m),
          maxOutputTokens: m.max_output_tokens,
          isEnabled: m.is_enabled,
          isDefault: m.is_default,
          description: "",
        }));
      }
    }
  }

  return (
    <ChatWorkspace
      envStatus={envStatus}
      initialUser={initialUser}
      initialConversations={initialConversations}
      initialModels={initialModels}
    />
  );
}
