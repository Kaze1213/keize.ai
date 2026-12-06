import { NextResponse } from "next/server";
import crypto from "crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { sanitizeFilename, validateUploadedFile } from "@/lib/security/sanitize";
import {
  extractDocumentContent,
  indexDocumentChunks,
} from "@/lib/documents/processor";

export async function GET() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ files: [] });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("files")
    .select("id, filename, mime_type, size_bytes, page_count, status, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ files: data ?? [] });
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const admin = createAdminClient();
    if (!supabase || !admin) {
      return NextResponse.json(
        { error: "Supabase is not configured." },
        { status: 503 }
      );
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rate = await checkRateLimit(`upload:${user.id}`, 10);
    if (!rate.allowed) {
      return NextResponse.json({ error: "Upload rate limit exceeded." }, { status: 429 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const conversationId = formData.get("conversationId")?.toString() || null;

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file provided." }, { status: 400 });
    }

    const validation = validateUploadedFile({
      name: file.name,
      type: file.type,
      size: file.size,
    });
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    // Enforce per-user storage quota
    const [{ data: sub }, { data: existingFiles }] = await Promise.all([
      admin.from("subscriptions").select("plan_tier").eq("user_id", user.id).single(),
      admin.from("files").select("size_bytes").eq("user_id", user.id),
    ]);

    const planTier = sub?.plan_tier ?? "FREE";
    const { data: planCfg } = await admin
      .from("plan_configs")
      .select("max_storage_bytes, max_file_size_bytes")
      .eq("plan_tier", planTier)
      .single();

    const maxStorage = planCfg?.max_storage_bytes ?? 52_428_800; // 50 MB default
    const maxFileSize = planCfg?.max_file_size_bytes ?? 10_485_760; // 10 MB default

    if (file.size > maxFileSize) {
      return NextResponse.json(
        { error: `File exceeds your ${planTier} plan single-file limit.` },
        { status: 413 }
      );
    }

    const usedBytes = (existingFiles ?? []).reduce(
      (sum, f) => sum + Number(f.size_bytes ?? 0),
      0
    );
    if (usedBytes + file.size > maxStorage) {
      return NextResponse.json(
        { error: `Storage quota exceeded for your ${planTier} plan.` },
        { status: 413 }
      );
    }

    const safeName = sanitizeFilename(file.name);
    const storagePath = `${user.id}/${crypto.randomUUID()}-${safeName}`;
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const { error: uploadError } = await supabase.storage
      .from("user-documents")
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json(
        { error: `Storage upload failed: ${uploadError.message}` },
        { status: 500 }
      );
    }

    const extracted = await extractDocumentContent(buffer, file.type);

    const { data: fileRecord, error: dbError } = await supabase
      .from("files")
      .insert({
        user_id: user.id,
        conversation_id: conversationId,
        filename: file.name,
        mime_type: file.type,
        size_bytes: file.size,
        storage_path: storagePath,
        extracted_text: extracted.text.slice(0, 100_000),
        page_count: extracted.pageCount,
        status: "ready",
      })
      .select()
      .single();

    if (dbError || !fileRecord) {
      return NextResponse.json(
        { error: dbError?.message ?? "Failed to save file metadata." },
        { status: 500 }
      );
    }

    // Index vector chunks for RAG when text is present
    let chunkCount = 0;
    if (extracted.chunks.length > 0) {
      try {
        chunkCount = await indexDocumentChunks({
          fileId: fileRecord.id,
          userId: user.id,
          chunks: extracted.chunks,
        });
      } catch (ragErr) {
        console.warn("Vector indexing skipped or failed:", ragErr);
      }
    }

    const { data: signed } = await supabase.storage
      .from("user-documents")
      .createSignedUrl(storagePath, 3600);

    return NextResponse.json(
      {
        file: fileRecord,
        chunkCount,
        signedUrl: signed?.signedUrl ?? null,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Document upload error:", err);
    return NextResponse.json(
      { error: "Failed to process uploaded document." },
      { status: 500 }
    );
  }
}
