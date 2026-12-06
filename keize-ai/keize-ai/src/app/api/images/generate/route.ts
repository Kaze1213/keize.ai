import { NextResponse } from "next/server";
import { experimental_generateImage as generateImage } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { z } from "zod";
import crypto from "crypto";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  checkUserAndGlobalQuotas,
  recordUsageAndDeductCredits,
} from "@/lib/usage/accounting";
import { isProviderConfigured } from "@/lib/ai/providers";

const ImageGenSchema = z.object({
  prompt: z.string().min(3).max(2000),
  provider: z.enum(["google", "openai"]).optional().default("google"),
  size: z.enum(["1024x1024", "1792x1024", "1024x1792"]).optional().default("1024x1024"),
});

export async function POST(req: Request) {
  const startTime = Date.now();
  const requestId = crypto.randomUUID();

  try {
    const supabase = await createClient();
    if (!supabase) {
      return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const rate = await checkRateLimit(`image:${user.id}`, 8);
    if (!rate.allowed) {
      return NextResponse.json({ error: "Image generation rate limit exceeded." }, { status: 429 });
    }

    const body = await req.json();
    const parsed = ImageGenSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid image prompt or options." }, { status: 400 });
    }

    const quota = await checkUserAndGlobalQuotas(user.id);
    if (!quota.allowed) {
      return NextResponse.json({ error: quota.reason }, { status: 402 });
    }
    if (quota.balanceCredits < 40) {
      return NextResponse.json(
        { error: "Image generation requires at least 40 credits." },
        { status: 402 }
      );
    }

    const { prompt, provider, size } = parsed.data;
    const chosenProvider =
      provider === "openai" && isProviderConfigured("openai")
        ? "openai"
        : isProviderConfigured("google")
          ? "google"
          : isProviderConfigured("openai")
            ? "openai"
            : null;

    if (!chosenProvider) {
      return NextResponse.json(
        {
          error:
            "No image generation provider configured. Set GOOGLE_GENERATIVE_AI_API_KEY or OPENAI_API_KEY.",
        },
        { status: 503 }
      );
    }

    const imageModel =
      chosenProvider === "google"
        ? createGoogleGenerativeAI({
            apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
          }).image("imagen-3.0-generate-002")
        : createOpenAI({
            apiKey: process.env.OPENAI_API_KEY,
          }).image("dall-e-3");

    const { image } = await generateImage({
      model: imageModel,
      prompt,
      size: chosenProvider === "openai" ? size : undefined,
    });

    await recordUsageAndDeductCredits({
      userId: user.id,
      requestId,
      provider: chosenProvider,
      model: {
        modelId: chosenProvider === "google" ? "imagen-3.0-generate-002" : "dall-e-3",
        displayName: chosenProvider === "google" ? "Imagen 3" : "DALL-E 3",
        provider: chosenProvider,
        capabilities: [],
        minPlanTier: "PLUS",
        inputCostPer1m: 0,
        outputCostPer1m: 0,
        maxOutputTokens: 0,
        isEnabled: true,
        isDefault: false,
        description: "",
      },
      inputTokens: 0,
      outputTokens: 0,
      durationMs: Date.now() - startTime,
      toolUsed: "image_generation",
      status: "success",
    });

    return NextResponse.json({
      base64: image.base64,
      mimeType: image.mimeType || "image/png",
      provider: chosenProvider,
      creditsCharged: 40,
    });
  } catch (err) {
    console.error("Image generation error:", err);
    return NextResponse.json(
      { error: "Image generation failed. Check provider API key and billing." },
      { status: 500 }
    );
  }
}
