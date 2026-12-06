import { embedMany, embed } from "ai";
import { getEmbeddingModel } from "@/lib/ai/providers";
import { createAdminClient } from "@/lib/supabase/admin";

export interface ExtractedDocument {
  text: string;
  pageCount: number | null;
  chunks: Array<{
    chunkIndex: number;
    pageNumber: number | null;
    content: string;
  }>;
}

const CHUNK_SIZE_CHARS = 1600;
const CHUNK_OVERLAP_CHARS = 200;

export function splitTextIntoChunks(
  text: string,
  pageCount: number | null = null
): ExtractedDocument["chunks"] {
  const cleaned = text.replace(/\r\n/g, "\n").trim();
  if (!cleaned) return [];

  const chunks: ExtractedDocument["chunks"] = [];
  let start = 0;
  let index = 0;

  while (start < cleaned.length) {
    const end = Math.min(start + CHUNK_SIZE_CHARS, cleaned.length);
    const slice = cleaned.slice(start, end).trim();

    if (slice.length > 0) {
      const approxPage =
        pageCount && pageCount > 0
          ? Math.min(
              pageCount,
              Math.max(1, Math.ceil(((start + 1) / cleaned.length) * pageCount))
            )
          : null;

      chunks.push({
        chunkIndex: index++,
        pageNumber: approxPage,
        content: slice,
      });
    }

    if (end === cleaned.length) break;
    start = Math.max(0, end - CHUNK_OVERLAP_CHARS);
  }

  return chunks;
}

export async function extractDocumentContent(
  buffer: Buffer,
  mimeType: string
): Promise<ExtractedDocument> {
  if (mimeType === "application/pdf") {
    const pdfParseModule = await import("pdf-parse");
    const pdfParse = pdfParseModule.default ?? (pdfParseModule as unknown as (buf: Buffer) => Promise<{ text: string; numpages: number }>);
    const parsed = await pdfParse(buffer);
    const text = parsed.text ?? "";
    const pageCount = parsed.numpages ?? null;
    return {
      text,
      pageCount,
      chunks: splitTextIntoChunks(text, pageCount),
    };
  }

  if (
    mimeType ===
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer });
    const text = result.value ?? "";
    return {
      text,
      pageCount: null,
      chunks: splitTextIntoChunks(text, null),
    };
  }

  if (mimeType.startsWith("text/")) {
    const text = buffer.toString("utf-8");
    return {
      text,
      pageCount: null,
      chunks: splitTextIntoChunks(text, null),
    };
  }

  // Images do not have raw text extracted here; they are analyzed via multimodal vision models
  return {
    text: "",
    pageCount: null,
    chunks: [],
  };
}

export async function indexDocumentChunks(params: {
  fileId: string;
  userId: string;
  chunks: ExtractedDocument["chunks"];
}): Promise<number> {
  if (params.chunks.length === 0) return 0;

  const admin = createAdminClient();
  if (!admin) {
    throw new Error("Supabase admin client not configured for indexing.");
  }

  const embeddingModel = getEmbeddingModel();
  const batchValues = params.chunks.map((c) => c.content);

  const { embeddings } = await embedMany({
    model: embeddingModel,
    values: batchValues,
  });

  const rows = params.chunks.map((chunk, i) => ({
    file_id: params.fileId,
    user_id: params.userId,
    chunk_index: chunk.chunkIndex,
    page_number: chunk.pageNumber,
    content: chunk.content,
    embedding: JSON.stringify(embeddings[i]),
    metadata: {},
  }));

  const { error } = await admin.from("document_chunks").insert(rows);
  if (error) {
    throw new Error(`Failed to store document chunks: ${error.message}`);
  }

  return rows.length;
}

export async function retrieveRelevantDocumentChunks(params: {
  userId: string;
  query: string;
  fileIds?: string[];
  matchCount?: number;
}): Promise<
  Array<{
    filename: string;
    pageNumber: number | null;
    content: string;
    similarity: number;
  }>
> {
  const admin = createAdminClient();
  if (!admin) return [];

  const embeddingModel = getEmbeddingModel();
  const { embedding } = await embed({
    model: embeddingModel,
    value: params.query,
  });

  const { data, error } = await admin.rpc("match_document_chunks", {
    query_embedding: JSON.stringify(embedding),
    match_user_id: params.userId,
    match_file_ids: params.fileIds && params.fileIds.length > 0 ? params.fileIds : null,
    match_threshold: 0.45,
    match_count: params.matchCount ?? 6,
  });

  if (error || !Array.isArray(data)) {
    return [];
  }

  return data.map((row) => ({
    filename: row.filename,
    pageNumber: row.page_number,
    content: row.content,
    similarity: row.similarity,
  }));
}
