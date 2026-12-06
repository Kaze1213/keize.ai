import { describe, it, expect } from "vitest";
import { calculateUsageCost } from "@/lib/usage/accounting";

describe("Usage & Cost Accounting", () => {
  it("calculates token cost and charges minimum 1 credit", () => {
    const res = calculateUsageCost({
      model: { inputCostPer1m: 0.15, outputCostPer1m: 0.6 },
      inputTokens: 1000,
      outputTokens: 500,
    });
    expect(res.estimatedCostUsd).toBeGreaterThan(0);
    expect(res.creditsToCharge).toBe(1);
  });

  it("adds surcharge for image generation", () => {
    const res = calculateUsageCost({
      model: { inputCostPer1m: 0, outputCostPer1m: 0 },
      inputTokens: 0,
      outputTokens: 0,
      toolUsed: "image_generation",
    });
    expect(res.estimatedCostUsd).toBe(0.04);
    expect(res.creditsToCharge).toBe(40);
  });
});
