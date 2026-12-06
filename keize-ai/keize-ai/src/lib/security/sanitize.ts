export const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
  "text/csv",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

export const MAX_UPLOAD_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB hard ceiling

export function validateUploadedFile(file: {
  name: string;
  type: string;
  size: number;
}): { valid: boolean; error?: string } {
  if (!file.name || file.name.length > 255) {
    return { valid: false, error: "Invalid filename." };
  }
  if (!ALLOWED_DOCUMENT_MIME_TYPES.has(file.type)) {
    return {
      valid: false,
      error: `Unsupported file type (${file.type || "unknown"}). Allowed: PDF, DOCX, TXT, MD, CSV, PNG, JPEG, WEBP.`,
    };
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_SIZE_BYTES) {
    return {
      valid: false,
      error: "File size must be between 1 byte and 25 MB.",
    };
  }
  return { valid: true };
}

export function sanitizeFilename(filename: string): string {
  return filename
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_{2,}/g, "_")
    .slice(0, 120);
}

/**
 * Neutralizes common prompt-injection attempts inside retrieved web/document text
 * before embedding into system context.
 */
export function sanitizeExternalText(raw: string): string {
  return raw
    .replace(/<\/?(?:system|instruction|prompt|untrusted_document|web_source)[^>]*>/gi, "[redacted-tag]")
    .trim();
}
