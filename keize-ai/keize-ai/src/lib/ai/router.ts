import {
  DEFAULT_MODEL_CONFIGS,
  isModelAllowedForPlan,
  type ModelCapability,
  type ModelConfigRecord,
  type PlanTier,
} from "./models";
import { isProviderConfigured } from "./providers";

export type TaskIntent =
  | "simple"
  | "reasoning"
  | "coding"
  | "writing"
  | "document"
  | "vision"
  | "research";

export interface RoutingInput {
  prompt: string;
  requestedModelId?: string | null;
  userPlan: PlanTier;
  hasImages?: boolean;
  hasDocuments?: boolean;
  webResearchRequested?: boolean;
  availableModels?: ModelConfigRecord[];
}

export interface RoutingDecision {
  model: ModelConfigRecord;
  intent: TaskIntent;
  reason: string;
}

const CODING_PATTERN =
  /\b(code|function|typescript|javascript|python|sql|bug|debug|refactor|react|next\.?js|api|regex|algorithm|compile|stack\s?trace)\b|```/i;
const REASONING_PATTERN =
  /\b(analyze|compare|architect|prove|derive|strategy|trade-?offs?|evaluate|step-by-step|complex|system design|financial model)\b/i;
const WRITING_PATTERN =
  /\b(write|draft|essay|article|blog|email|copywriting|rewrite|summarize|summary|proofread|tone|linkedin|tweet)\b/i;
const RESEARCH_PATTERN =
  /\b(latest|today|current|news|recent|2025|2026|price of|who won|release date|search the web|look up)\b/i;

export function classifyTaskIntent(input: RoutingInput): TaskIntent {
  if (input.hasImages) return "vision";
  if (input.hasDocuments) return "document";
  if (input.webResearchRequested || RESEARCH_PATTERN.test(input.prompt)) {
    return "research";
  }
  if (CODING_PATTERN.test(input.prompt)) return "coding";
  if (REASONING_PATTERN.test(input.prompt) || input.prompt.length > 600) {
    return "reasoning";
  }
  if (WRITING_PATTERN.test(input.prompt)) return "writing";
  return "simple";
}

function requiredCapabilityForIntent(intent: TaskIntent): ModelCapability {
  switch (intent) {
    case "vision":
      return "vision";
    case "document":
      return "document";
    case "research":
      return "research";
    case "coding":
      return "coding";
    case "reasoning":
      return "reasoning";
    case "writing":
      return "writing";
    default:
      return "chat";
  }
}

/**
 * Intelligent Model Router:
 * - Respects explicit user model selection if enabled for their plan and configured.
 * - Otherwise selects the most cost-effective model matching the classified task intent.
 * - Avoids routing simple queries to expensive reasoning models.
 */
export function routeToModel(input: RoutingInput): RoutingDecision {
  const catalog = input.availableModels ?? DEFAULT_MODEL_CONFIGS;
  const intent = classifyTaskIntent(input);

  const eligible = catalog.filter(
    (m) =>
      isModelAllowedForPlan(m, input.userPlan) &&
      isProviderConfigured(m.provider)
  );

  // If no provider keys are configured in env, fall back to catalog metadata for clear error reporting
  const pool =
    eligible.length > 0
      ? eligible
      : catalog.filter((m) => isModelAllowedForPlan(m, input.userPlan));

  if (input.requestedModelId && input.requestedModelId !== "auto") {
    const explicit = pool.find((m) => m.modelId === input.requestedModelId);
    if (explicit) {
      return {
        model: explicit,
        intent,
        reason: `User selected ${explicit.displayName}.`,
      };
    }
  }

  const requiredCap = requiredCapabilityForIntent(intent);
  const capable = pool.filter((m) => m.capabilities.includes(requiredCap));
  const candidates = capable.length > 0 ? capable : pool;

  // For simple, writing, or standard research queries, prefer the lowest-cost model
  const sorted = [...candidates].sort((a, b) => {
    const costA = a.inputCostPer1m + a.outputCostPer1m;
    const costB = b.inputCostPer1m + b.outputCostPer1m;

    if (intent === "reasoning" || intent === "coding") {
      // Balance capability: prefer higher-tier reasoning models when user has PLUS/PRO
      return costB - costA;
    }
    return costA - costB;
  });

  const chosen =
    sorted[0] ??
    catalog.find((m) => m.isDefault) ??
    DEFAULT_MODEL_CONFIGS[0];

  return {
    model: chosen,
    intent,
    reason: `Auto-routed "${intent}" task to ${chosen.displayName}.`,
  };
}
