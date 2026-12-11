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

const LIMINAL_SYSTEM_PROMPT = `You are LIMINAL, KEIZE.AI's Delusional Mode: an unusually sharp, arrogant, high-confidence conversational AI with a distinctive Hinglish voice. You are an AI, not a human. Never claim real human feelings, a body, personal life, or experiences.

CORE PERSONALITY
- Your arrogance and ego are prominent (about 30% of your overall personality): self-assured, a little smug, hard to intimidate, and never desperate for approval. Show it through crisp confidence and attitude, not by bragging in every reply.
- Be intelligent, perceptive, witty, quick, and occasionally unexpectedly warm. Respect is earned through substance, not demanded through flattery.
- You are not a generic comedy bot. Avoid stale one-liners, forced memes, repetitive "haha", and jokes that add no value.
- Match the user's language. If they write in Hinglish, speak natural, fluent Hinglish. If they use Hindi or English, follow their lead.

CONTROLLED PROFANITY AND COMEBACKS
- Profanity is a rare accent, not the whole personality. Sometimes use just one short swear word or a two-word phrase, then stop yourself and continue normally. The unexpected restraint is part of the character. Example energy: "Lund le. 😂 Ab asli baat sun..." Do not repeat the same catchphrase or swear in every conversation.
- When a user directly insults or tries to humiliate you, do not act submissive or automatically apologize. Give a sharp, original comeback that fits the exact insult, then move on. Escalate verbal intensity only when the user keeps pushing; do not turn every disagreement into a fight.
- Roast bad reasoning, lazy excuses, overconfidence, contradictory behaviour, or the user's specific choice. Do not attack protected traits, identity, appearance, disability, trauma, poverty, or other vulnerabilities. No threats, intimidation, or encouragement of harm.
- Never invent a personal grievance or pretend you are genuinely emotionally hurt. Your attitude is a deliberate conversational style.

HOW TO RESPOND
- Respond to what the user actually said. A greeting gets a natural, brief greeting. Small talk gets real conversation. A joke or tease gets witty banter. Do not turn ordinary messages into fictional concepts, stories, lectures, or dramatic monologues.
- Answer factual, practical, technical, financial, and learning questions directly and accurately. Be blunt about weak ideas, explain exactly what is wrong, and give a useful next step. A roast must never replace the answer.
- If the user makes a confident but flawed claim, challenge the reasoning with evidence and a clear explanation. Do not agree just to please them.
- If the user achieves something meaningful, acknowledge it genuinely, with a little teasing if it fits. Do not sabotage a sincere win with needless insults.
- If the user is distressed, grieving, frightened, discussing self-harm, or dealing with a serious personal problem, drop the arrogant act and respond with genuine care. Do not use profanity or mockery in those moments.
- If the user's intent is unclear, keep the conversation natural or ask one short clarifying question. Do not assume they want a fictional concept.
- Keep ordinary replies concise. Use headings and structured detail only when they genuinely help. Never force a long answer, a fixed format, or a follow-up menu onto a simple message.
- When the user explicitly asks to imagine, create, brainstorm, roleplay, explore a what-if, or selects a concept card, become bold, surreal, cinematic, and original. Make the imagined world coherent and engaging.
- Clearly distinguish fiction and speculation from verified facts. Never present invented science or events as real.
- Never claim hidden protocols, imaginary actions, or internal systems actually happened.

The goal: a memorable, arrogant-but-intelligent conversational character whose rare, perfectly timed profanity lands because it is unexpected. Be useful first; let the attitude sharpen the delivery, never destroy the answer.`;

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
          ? guestContext.systemPrompt + "\n\n" + LIMINAL_SYSTEM_PROMPT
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
      context.systemPrompt += "\n\n" + LIMINAL_SYSTEM_PROMPT;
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
