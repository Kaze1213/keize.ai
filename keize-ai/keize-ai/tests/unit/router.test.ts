import { describe, it, expect } from "vitest";
import { classifyTaskIntent, routeToModel } from "@/lib/ai/router";
import { DEFAULT_MODEL_CONFIGS } from "@/lib/ai/models";

describe("Intelligent Model Router", () => {
  it("classifies coding prompts accurately", () => {
    expect(
      classifyTaskIntent({
        prompt: "Debug this TypeScript async function and fix the race condition",
        userPlan: "FREE",
      })
    ).toBe("coding");
  });

  it("classifies web research prompts accurately", () => {
    expect(
      classifyTaskIntent({
        prompt: "What are the latest AI chip announcements in 2026?",
        userPlan: "FREE",
        webResearchRequested: true,
      })
    ).toBe("research");
  });

  it("never routes FREE users to PRO-only models", () => {
    const decision = routeToModel({
      prompt: "Architect a distributed consensus system step-by-step",
      requestedModelId: "gpt-4o",
      userPlan: "FREE",
      availableModels: DEFAULT_MODEL_CONFIGS,
    });
    expect(decision.model.minPlanTier).toBe("FREE");
  });

  it("routes simple questions to the lowest-cost eligible model", () => {
    const decision = routeToModel({
      prompt: "What is the capital of Japan?",
      userPlan: "PRO",
      availableModels: DEFAULT_MODEL_CONFIGS,
    });
    expect(decision.intent).toBe("simple");
    expect(decision.model.inputCostPer1m).toBeLessThanOrEqual(0.2);
  });
});
