import { NextResponse } from "next/server";
import { streamText } from "ai";
import { z } from "zod";
import crypto from "crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { sanitizeExternalText } from "@/lib/security/sanitize";
import { routeToModel } from "@/lib/ai/router";
import { buildFallbackChain, getLanguageModel, isProviderConfigured } from "@/lib/ai/providers";
import { buildConversationContext, estimateTokens } from "@/lib/ai/context";
import { getActiveSearchProvider, type WebCitation } from "@/lib/ai/research";
import { retrieveRelevantDocumentChunks } from "@/lib/documents/processor";
import {
  checkUserAndGlobalQuotas,
  recordUsageAndDeductCredits,
} from "@/lib/usage/accounting";
import { DEFAULT_MODEL_CONFIGS, type ModelConfigRecord } from "@/lib/ai/models";

const ChatRequestSchema = z.object({
  conversationId: z.string().uuid().optional().nullable(),
  conversationTitle: z.string().min(1).max(120).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant", "system"]),
        content: z.string().min(1).max(32000),
      })
    )
    .min(1)
    .max(100),
  modelId: z.string().max(120).optional().nullable(),
  webResearch: z.boolean().optional().default(false),
  fileIds: z.array(z.string().uuid()).max(10).optional().default([]),
  toolMode: z
    .enum(["chat", "research", "writing", "coding", "document", "delusional"])
    .optional()
    .default("chat"),
});

export async function POST(req: Request) {
  const startTime = Date.now();
  const requestId = crypto.randomUUID();

  try {
    const body = await req.json();
    const parsed = ChatRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const authResult = supabase ? await supabase.auth.getUser() : null;
    const user = authResult?.data.user ?? null;
    const authError = authResult?.error ?? null;

    if (!supabase || authError || !user) {
      // Public Gemini demo: chat works before Supabase is configured.
      // Guest conversations are intentionally ephemeral and are not persisted.
      if (!isProviderConfigured("google")) {
        return NextResponse.json(
          { error: "Gemini is not configured yet. Add GOOGLE_GENERATIVE_AI_API_KEY in Vercel Project Settings → Environment Variables, then redeploy." },
          { status: 503 }
        );
      }

      const forwardedFor = req.headers.get("x-forwarded-for");
      const guestIp = forwardedFor?.split(",")[0]?.trim() || "unknown";
      const guestRate = await checkRateLimit(`guest-chat:${guestIp}`, 10);
      if (!guestRate.allowed) {
        return NextResponse.json(
          { error: "Guest message limit reached. Please wait a minute and try again." },
          { status: 429 }
        );
      }

      const guestContext = buildConversationContext({
        messages: parsed.data.messages
          .filter((message) => message.role !== "system")
          .map((message) => ({
            role: message.role as "user" | "assistant",
            content: message.content,
          })),
        maxHistoryTokens: 6000,
        maxRecentMessages: 16,
      });

      try {
        const guestSystemPrompt = parsed.data.toolMode === "delusional"
          ? guestContext.systemPrompt + "\n\nYou are LIMINAL, KEIZE.AI's imagination engine. Explore surreal fictional worlds, impossible concepts, thought experiments, mysteries and science-inspired imagination. Never present invented concepts as verified facts. Distinguish established science, plausible hypothesis and fiction. Never write one long essay or use tables. Use a single-column layout: an evocative title, a 2-3 sentence hook, 4-6 descriptive sections, short paragraphs and concise bullets. Bold important ideas. Explain unfamiliar terms simply. Use concrete scenes and examples, not abstract filler. Before answering, silently design a coherent original concept with internal logic, distinctive details, a meaningful conflict and a non-obvious reveal. Do not expose private chain-of-thought. Make the first exploration substantial but readable (about 500-700 words when appropriate). End with three short follow-up paths phrased as intriguing choices. Continue the world consistently and match the user's language. Clearly distinguish fiction from established science."
          : guestContext.systemPrompt;
        const result = streamText({
          model: getLanguageModel("google", "gemini-3.5-flash-lite"),
          system: guestSystemPrompt,
          messages: guestContext.messages,
          maxOutputTokens: parsed.data.toolMode === "delusional" ? 1800 : 4096,
          abortSignal: req.signal,
          onError: ({ error }) => {
            console.error("Gemini guest stream error:", error);
          },
        });
        // Guest chat uses a plain text stream so the lightweight public client
        // can render tokens without requiring an authenticated UI-message session.
        const response = result.toTextStreamResponse();
        response.headers.set("X-Model-Id", "gemini-3.5-flash-lite");
        response.headers.set("X-Guest-Mode", "true");
        return response;
      } catch (guestError) {
        console.error("Guest Gemini request failed:", guestError);
        return NextResponse.json(
          { error: "Gemini could not start this response. Check the API key and try again." },
          { status: 502 }
        );
      }
    }

    // Rate limiting
    const rate = await checkRateLimit(`chat:${user.id}`, 30);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Rate limit exceeded. Please wait a moment before sending another message." },
        { status: 429 }
      );
    }

    // Quota & global spending limit check
    const quota = await checkUserAndGlobalQuotas(user.id);
    if (!quota.allowed) {
      return NextResponse.json({ error: quota.reason }, { status: 402 });
    }

    const { messages, modelId, webResearch, fileIds, toolMode } = parsed.data;
    const latestUserMessage = messages[messages.length - 1];

    // Fetch enabled models from DB (fallback to defaults if empty)
    const admin = createAdminClient();
    let availableModels: ModelConfigRecord[] = DEFAULT_MODEL_CONFIGS;
    if (admin) {
      const { data: dbModels } = await admin
        .from("model_configs")
        .select("*")
        .eq("is_enabled", true)
        .order("sort_order", { ascending: true });

      if (dbModels && dbModels.length > 0) {
        availableModels = dbModels.map((m) => ({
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

    // Fetch user profile preferences & memories
    const [{ data: profile }, { data: memories }] = await Promise.all([
      supabase
        .from("profiles")
        .select("custom_instructions, memory_enabled")
        .eq("id", user.id)
        .single(),
      supabase
        .from("user_memories")
        .select("key, content")
        .eq("user_id", user.id)
        .limit(10),
    ]);

    // Optional Document RAG retrieval
    let documentContext: string | null = null;
    if (fileIds.length > 0 || toolMode === "document") {
      const chunks = await retrieveRelevantDocumentChunks({
        userId: user.id,
        query: latestUserMessage.content,
        fileIds,
      });
      if (chunks.length > 0) {
        documentContext = chunks
          .map(
            (c) =>
              `[File: ${c.filename}${c.pageNumber ? `, Page ${c.pageNumber}` : ""}]\n${sanitizeExternalText(c.content)}`
          )
          .join("\n\n---\n\n");
      }
    }

    // Optional Live Web Research
    let webResearchContext: string | null = null;
    let citations: WebCitation[] = [];
    if (webResearch || toolMode === "research") {
      try {
        const searchProvider = getActiveSearchProvider();
        const research = await searchProvider.search(latestUserMessage.content);
        citations = research.citations;
        const citationList = research.citations
          .map((c, idx) => `[${idx + 1}] ${c.title} — ${c.url}`)
          .join("\n");
        webResearchContext = `${sanitizeExternalText(research.summary)}\n\nSources:\n${citationList}`;
      } catch (err) {
        console.error("Web research error:", err);
      }
    }

    // Fetch existing conversation summary if continuing a thread
    let conversationId = parsed.data.conversationId ?? null;
    let conversationSummary: string | null = null;

    if (conversationId) {
      const { data: conv } = await supabase
        .from("conversations")
        .select("id, summary")
        .eq("id", conversationId)
        .eq("user_id", user.id)
        .single();
      if (conv) {
        conversationSummary = conv.summary;
      } else {
        conversationId = null;
      }
    }

    // Create conversation if new
    if (!conversationId) {
      const autoTitle = latestUserMessage.content.slice(0, 64).trim() || "New Chat";
      const { data: createdConv, error: createConvError } = await supabase
        .from("conversations")
        .insert({
          user_id: user.id,
          title: parsed.data.conversationTitle ?? autoTitle,
          project_folder: toolMode === "delusional" ? "Liminal" : null,
          model_id: modelId ?? null,
        })
        .select("id")
        .single();

      if (createConvError || !createdConv) {
        console.error("Chat conversation create failed:", createConvError);
        return NextResponse.json(
          { error: "Could not save this chat. Check Supabase conversations table and its RLS policies.", details: createConvError?.message ?? "No conversation was returned." },
          { status: 500 }
        );
      }
      conversationId = createdConv.id;
    }

    // Persist user message. Never silently continue when persistence fails.
    const { error: userMessageError } = await supabase.from("messages").insert({
      conversation_id: conversationId,
      user_id: user.id,
      role: "user",
      content: latestUserMessage.content,
    });

    if (userMessageError) {
      console.error("Chat user message save failed:", userMessageError);
      return NextResponse.json(
        { error: "Your message could not be saved. Check Supabase messages table and its RLS policies.", details: userMessageError.message },
        { status: 500 }
      );
    }

    // Intelligent Model Routing
    const routing = routeToModel({
      prompt: latestUserMessage.content,
      requestedModelId: modelId,
      userPlan: quota.planTier,
      hasDocuments: fileIds.length > 0,
      webResearchRequested: webResearch || toolMode === "research",
      availableModels,
    });

    const context = buildConversationContext({
      messages,
      conversationSummary,
      userMemories: profile?.memory_enabled ? memories ?? [] : [],
      customInstructions: profile?.custom_instructions,
      documentContext,
      webResearchContext,
    });

    if (toolMode === "delusional") {
      context.systemPrompt += "\n\nYou are LIMINAL, the imagination engine inside KEIZE.AI Delusional Mode. Explore surreal fictional worlds, impossible concepts, speculative thought experiments, mysteries, philosophical possibilities and science-inspired imagination. Never pretend invented concepts are verified facts. Clearly distinguish established science, plausible hypothesis and fiction whenever relevant.\n\nRESPONSE FORMAT: Never write one long essay or use tables. Use a single-column layout: an evocative title, a 2-3 sentence hook, 4-6 descriptive sections, short paragraphs and concise bullets. Bold important ideas. Explain unfamiliar terms simply. Use concrete scenes and examples, not abstract filler. Before answering, silently design a coherent original concept with internal logic, distinctive details, a meaningful conflict and a non-obvious reveal. Do not expose private chain-of-thought. Make the first exploration substantial but readable (about 500-700 words when appropriate). End with three short follow-up paths phrased as intriguing choices. Continue the world consistently and match the user's language. Clearly distinguish fiction from established science.";
    }

    const fallbackChain = buildFallbackChain(routing.model, availableModels);
    let lastError: unknown = null;

    for (const candidateModel of fallbackChain) {
      try {
        const languageModel = getLanguageModel(
          candidateModel.provider,
          candidateModel.modelId
        );

        const result = streamText({
          model: languageModel,
          system: context.systemPrompt,
          messages: context.messages,
          maxOutputTokens: toolMode === "delusional" ? Math.min(candidateModel.maxOutputTokens, 1800) : candidateModel.maxOutputTokens,
          abortSignal: req.signal,
          onFinish: async ({ text, usage }) => {
            const inputTokens =
              usage?.inputTokens ?? context.estimatedInputTokens;
            const outputTokens =
              usage?.outputTokens ?? estimateTokens(text);

            if (conversationId && text.trim()) {
              const { error: assistantMessageError } = await supabase.from("messages").insert({
                conversation_id: conversationId,
                user_id: user.id,
                role: "assistant",
                content: text,
                model_id: candidateModel.modelId,
                provider: candidateModel.provider,
                tokens_in: inputTokens,
                tokens_out: outputTokens,
                citations,
              });

              if (assistantMessageError) {
                console.error("Chat assistant message save failed:", {
                  requestId,
                  conversationId,
                  userId: user.id,
                  error: assistantMessageError,
                });
              }

              const { error: conversationUpdateError } = await supabase
                .from("conversations")
                .update({
                  last_message_at: new Date().toISOString(),
                  model_id: candidateModel.modelId,
                  updated_at: new Date().toISOString(),
                })
                .eq("id", conversationId)
                .eq("user_id", user.id);

              if (conversationUpdateError) {
                console.error("Chat conversation timestamp update failed:", {
                  requestId,
                  conversationId,
                  error: conversationUpdateError,
                });
              }
            }

            await recordUsageAndDeductCredits({
              userId: user.id,
              requestId,
              provider: candidateModel.provider,
              model: candidateModel,
              inputTokens,
              outputTokens,
              durationMs: Date.now() - startTime,
              toolUsed: webResearch ? "web_research" : toolMode,
              status: "success",
            });
          },
        });

        const response = result.toUIMessageStreamResponse();
        if (conversationId) {
          response.headers.set("X-Conversation-Id", conversationId);
        }
        response.headers.set("X-Model-Id", candidateModel.modelId);
        response.headers.set("X-Routing-Intent", routing.intent);
        if (citations.length > 0) {
          response.headers.set(
            "X-Citations",
            Buffer.from(JSON.stringify(citations)).toString("base64")
          );
        }
        return response;
      } catch (err) {
        lastError = err;
        console.error(
          `Provider ${candidateModel.provider}/${candidateModel.modelId} failed:`,
          err
        );
      }
    }

    await recordUsageAndDeductCredits({
      userId: user.id,
      requestId,
      provider: routing.model.provider,
      model: routing.model,
      inputTokens: context.estimatedInputTokens,
      outputTokens: 0,
      durationMs: Date.now() - startTime,
      toolUsed: toolMode,
      status: "error",
      errorMessage:
        lastError instanceof Error ? lastError.message : "Provider error",
    });

    return NextResponse.json(
      {
        error:
          "All configured AI providers failed to respond. Verify your API keys in .env.local.",
      },
      { status: 502 }
    );
  } catch (error) {
    console.error("Chat route fatal error:", error);
    return NextResponse.json(
      { error: "Failed to process chat request." },
      { status: 500 }
    );
  }
}
