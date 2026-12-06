import { generateText } from "ai";
import { getLanguageModel, isProviderConfigured } from "./providers";

export interface WebCitation {
  title: string;
  url: string;
  snippet?: string;
  publishedAt?: string;
}

export interface WebSearchResult {
  summary: string;
  citations: WebCitation[];
  provider: string;
}

export interface SearchProvider {
  readonly name: string;
  search(query: string): Promise<WebSearchResult>;
}

/**
 * Gemini Search Grounding implementation of SearchProvider.
 * Extracts real grounding metadata URLs and titles without fabricating citations.
 */
export class GeminiSearchProvider implements SearchProvider {
  readonly name = "gemini-search-grounding";

  async search(query: string): Promise<WebSearchResult> {
    if (!isProviderConfigured("google")) {
      throw new Error(
        "Web research requires GOOGLE_GENERATIVE_AI_API_KEY to be configured."
      );
    }

    const model = getLanguageModel("google", "gemini-2.5-flash", {
      useSearchGrounding: true,
    });

    const result = await generateText({
      model,
      system:
        "You are a research assistant. Search the web for current, factual information and summarize key findings concisely with dates where available. Never invent URLs.",
      prompt: query,
    });

    const citations: WebCitation[] = [];
    const seenUrls = new Set<string>();

    // Extract grounding chunks from provider metadata if present
    const googleMeta = result.providerMetadata?.google as
      | {
          groundingMetadata?: {
            groundingChunks?: Array<{
              web?: { uri?: string; title?: string };
            }>;
          };
        }
      | undefined;

    const chunks = googleMeta?.groundingMetadata?.groundingChunks ?? [];
    for (const chunk of chunks) {
      const url = chunk.web?.uri;
      if (url && !seenUrls.has(url)) {
        seenUrls.add(url);
        citations.push({
          title: chunk.web?.title || new URL(url).hostname,
          url,
        });
      }
    }

    // Also include any AI SDK sources array if populated
    const sdkSources = (result as unknown as { sources?: Array<{ url?: string; title?: string }> }).sources ?? [];
    for (const src of sdkSources) {
      if (src.url && !seenUrls.has(src.url)) {
        seenUrls.add(src.url);
        citations.push({
          title: src.title || src.url,
          url: src.url,
        });
      }
    }

    return {
      summary: result.text,
      citations,
      provider: this.name,
    };
  }
}

export function getActiveSearchProvider(): SearchProvider {
  return new GeminiSearchProvider();
}
