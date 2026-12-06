"use client";

import React, { useState } from "react";
import {
  Check,
  Copy,
  Edit3,
  ExternalLink,
  RefreshCw,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  Square,
} from "lucide-react";
import { MarkdownRenderer } from "./markdown-renderer";

export interface MessageCitation {
  title: string;
  url: string;
}

export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  modelId?: string | null;
  createdAt?: string;
  citations?: MessageCitation[];
}

interface MessageBubbleProps {
  message: ChatMessageItem;
  isStreaming?: boolean;
  onRegenerate?: () => void;
  onEditResend?: (messageId: string, newContent: string) => void;
  onFeedback?: (messageId: string, rating: 1 | -1) => void;
}

export function MessageBubble({
  message,
  isStreaming = false,
  onRegenerate,
  onEditResend,
  onFeedback,
}: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [rating, setRating] = useState<1 | -1 | null>(null);
  const [speaking, setSpeaking] = useState(false);

  const isUser = message.role === "user";

  const handleCopy = async () => {
    await navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleFeedback = (val: 1 | -1) => {
    setRating(val);
    onFeedback?.(message.id, val);
  };

  const handleSpeak = () => {
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    if ("speechSynthesis" in window) {
      const utterance = new SpeechSynthesisUtterance(message.content);
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(utterance);
    }
  };

  const formattedTime = message.createdAt
    ? new Date(message.createdAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  if (isUser) {
    return (
      <div className="flex justify-end group">
        <div className="max-w-[82%] md:max-w-[70%] space-y-1.5">
          {editing ? (
            <div className="rounded-xl border border-primary/40 bg-surface p-3 space-y-2">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={3}
                className="w-full bg-transparent text-sm text-foreground outline-none resize-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setDraft(message.content);
                  }}
                  className="px-2.5 py-1 text-xs rounded-md border border-border hover:bg-surface-hover"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    if (draft.trim()) onEditResend?.(message.id, draft.trim());
                  }}
                  className="px-2.5 py-1 text-xs rounded-md bg-primary text-primary-foreground hover:opacity-90"
                >
                  Save & Resend
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl rounded-br-sm bg-primary text-primary-foreground px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap">
              {message.content}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity text-xs text-muted-foreground">
            {formattedTime && <span>{formattedTime}</span>}
            {onEditResend && !editing && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-1 hover:text-foreground"
                aria-label="Edit message"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-3.5 group">
      <div className="w-7 h-7 rounded-lg bg-primary/10 border border-primary/20 text-primary flex items-center justify-center text-xs font-semibold shrink-0 mt-0.5">
        K
      </div>
      <div className="flex-1 min-w-0 space-y-2">
        <div className="text-sm text-foreground">
          <MarkdownRenderer content={message.content} />
          {isStreaming && (
            <span className="inline-block w-2 h-4 ml-1 bg-primary animate-pulse align-middle rounded-sm" />
          )}
        </div>

        {message.citations && message.citations.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {message.citations.map((c, idx) => (
              <a
                key={`${c.url}-${idx}`}
                href={c.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border bg-surface hover:bg-surface-hover text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                <span className="truncate max-w-[180px]">{c.title}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            ))}
          </div>
        )}

        {!isStreaming && (
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-muted-foreground">
            {message.modelId && (
              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-surface border border-border">
                {message.modelId}
              </span>
            )}
            {formattedTime && <span>{formattedTime}</span>}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopy}
                className="p-1 rounded hover:bg-surface-hover hover:text-foreground transition-colors"
                title="Copy response"
                aria-label="Copy response"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-primary" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>

              {onRegenerate && (
                <button
                  type="button"
                  onClick={onRegenerate}
                  className="p-1 rounded hover:bg-surface-hover hover:text-foreground transition-colors"
                  title="Regenerate response"
                  aria-label="Regenerate response"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={handleSpeak}
                className="p-1 rounded hover:bg-surface-hover hover:text-foreground transition-colors"
                title={speaking ? "Stop reading" : "Read aloud"}
                aria-label={speaking ? "Stop reading" : "Read aloud"}
              >
                {speaking ? (
                  <Square className="w-3.5 h-3.5 text-primary" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => handleFeedback(1)}
                className={`p-1 rounded hover:bg-surface-hover transition-colors ${
                  rating === 1 ? "text-primary" : "hover:text-foreground"
                }`}
                title="Helpful"
                aria-label="Like response"
              >
                <ThumbsUp className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => handleFeedback(-1)}
                className={`p-1 rounded hover:bg-surface-hover transition-colors ${
                  rating === -1 ? "text-destructive" : "hover:text-foreground"
                }`}
                title="Not helpful"
                aria-label="Dislike response"
              >
                <ThumbsDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
