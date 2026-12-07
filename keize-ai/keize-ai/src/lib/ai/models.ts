export type AIProviderId = "google" | "openai" | "anthropic";

export type PlanTier = "FREE" | "PLUS" | "PRO";

export type ModelCapability =
  | "chat"
  | "streaming"
  | "reasoning"
  | "vision"
  | "document"
  | "research"
  | "coding"
  | "writing"
  | "json";

export interface ModelConfigRecord {
  modelId: string;
  displayName: string;
  provider: AIProviderId;
  capabilities: ModelCapability[];
  minPlanTier: PlanTier;
  inputCostPer1m: number;
  outputCostPer1m: number;
  maxOutputTokens: number;
  isEnabled: boolean;
  isDefault: boolean;
  description: string;
}

export const PLAN_TIER_RANK: Record<PlanTier, number> = {
  FREE: 0,
  PLUS: 1,
  PRO: 2,
};

/**
 * Fallback default model registry used when database model_configs are not yet seeded
 * or during initial setup. In production, model_configs in Supabase overrides this.
 */
export const DEFAULT_MODEL_CONFIGS: ModelConfigRecord[] = [
  {
    modelId: "gemini-3.5-flash-lite",
    displayName: "Gemini 3.5 Flash-Lite",
    provider: "google",
    capabilities: [
      "chat",
      "streaming",
      "vision",
      "document",
      "research",
      "coding",
      "writing",
      "json",
    ],
    minPlanTier: "FREE",
    inputCostPer1m: 0.15,
    outputCostPer1m: 0.6,
    maxOutputTokens: 8192,
    isEnabled: true,
    isDefault: true,
    description: "Fast, cost-efficient Gemini model for everyday chat and lightweight reasoning.",
  },
  {
    modelId: "gemini-2.5-pro",
    displayName: "Gemini 2.5 Pro",
    provider: "google",
    capabilities: [
      "chat",
      "streaming",
      "reasoning",
      "vision",
      "document",
      "research",
      "coding",
      "writing",
      "json",
    ],
    minPlanTier: "PLUS",
    inputCostPer1m: 1.25,
    outputCostPer1m: 10.0,
    maxOutputTokens: 16384,
    isEnabled: true,
    isDefault: false,
    description: "Deep reasoning, complex coding, and long-document synthesis.",
  },
  {
    modelId: "gpt-4o-mini",
    displayName: "GPT-4o Mini",
    provider: "openai",
    capabilities: ["chat", "streaming", "vision", "coding", "writing", "json"],
    minPlanTier: "FREE",
    inputCostPer1m: 0.15,
    outputCostPer1m: 0.6,
    maxOutputTokens: 8192,
    isEnabled: true,
    isDefault: false,
    description: "Lightweight OpenAI model for quick tasks and structured output.",
  },
  {
    modelId: "gpt-4o",
    displayName: "GPT-4o",
    provider: "openai",
    capabilities: [
      "chat",
      "streaming",
      "reasoning",
      "vision",
      "coding",
      "writing",
      "json",
    ],
    minPlanTier: "PRO",
    inputCostPer1m: 2.5,
    outputCostPer1m: 10.0,
    maxOutputTokens: 16384,
    isEnabled: true,
    isDefault: false,
    description: "Flagship OpenAI omni-model for complex reasoning and vision.",
  },
  {
    modelId: "claude-3-5-haiku-latest",
    displayName: "Claude 3.5 Haiku",
    provider: "anthropic",
    capabilities: ["chat", "streaming", "coding", "writing", "json"],
    minPlanTier: "PLUS",
    inputCostPer1m: 0.8,
    outputCostPer1m: 4.0,
    maxOutputTokens: 8192,
    isEnabled: true,
    isDefault: false,
    description: "Fast Anthropic model tuned for crisp writing and code.",
  },
  {
    modelId: "claude-3-7-sonnet-latest",
    displayName: "Claude 3.7 Sonnet",
    provider: "anthropic",
    capabilities: [
      "chat",
      "streaming",
      "reasoning",
      "vision",
      "coding",
      "writing",
      "json",
    ],
    minPlanTier: "PRO",
    inputCostPer1m: 3.0,
    outputCostPer1m: 15.0,
    maxOutputTokens: 16384,
    isEnabled: true,
    isDefault: false,
    description: "Top-tier Anthropic model for software engineering and nuance.",
  },
];

export function isModelAllowedForPlan(
  model: ModelConfigRecord,
  userPlan: PlanTier
): boolean {
  return (
    model.isEnabled &&
    PLAN_TIER_RANK[userPlan] >= PLAN_TIER_RANK[model.minPlanTier]
  );
}
