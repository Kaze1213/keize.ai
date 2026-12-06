import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import type { LanguageModel, EmbeddingModel } from "ai";
import type { AIProviderId, ModelConfigRecord } from "./models";

export function isProviderConfigured(provider: AIProviderId): boolean {
  switch (provider) {
    case "google":
      return Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim());
    case "openai":
      return Boolean(process.env.OPENAI_API_KEY?.trim());
    case "anthropic":
      return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  }
}

export function getLanguageModel(
  provider: AIProviderId,
  modelId: string,
  options?: { useSearchGrounding?: boolean }
): LanguageModel {
  if (!isProviderConfigured(provider)) {
    throw new Error(
      `Provider "${provider}" is not configured. Missing API key in server environment.`
    );
  }

  switch (provider) {
    case "google": {
      const google = createGoogleGenerativeAI({
        apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
      });
      // Google Search Grounding is attached via provider tools/options in Gemini 2.x
      return google(modelId, {
        useSearchGrounding: options?.useSearchGrounding ?? false,
      } as Record<string, unknown>);
    }
    case "openai": {
      const openai = createOpenAI({
        apiKey: process.env.OPENAI_API_KEY,
      });
      return openai(modelId);
    }
    case "anthropic": {
      const anthropic = createAnthropic({
        apiKey: process.env.ANTHROPIC_API_KEY,
      });
      return anthropic(modelId);
    }
  }
}

export function getEmbeddingModel(): EmbeddingModel<string> {
  if (isProviderConfigured("google")) {
    const google = createGoogleGenerativeAI({
      apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    });
    return google.textEmbeddingModel("text-embedding-004");
  }

  if (isProviderConfigured("openai")) {
    const openai = createOpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
    return openai.embedding("text-embedding-3-small");
  }

  throw new Error(
    "No embedding provider configured. Set GOOGLE_GENERATIVE_AI_API_KEY or OPENAI_API_KEY."
  );
}

/**
 * Returns an ordered fallback list of configured, enabled models in case the primary provider fails.
 */
export function buildFallbackChain(
  primary: ModelConfigRecord,
  availableModels: ModelConfigRecord[]
): ModelConfigRecord[] {
  const configured = availableModels.filter((m) =>
    isProviderConfigured(m.provider)
  );
  const others = configured.filter((m) => m.modelId !== primary.modelId);
  return [primary, ...others];
}
