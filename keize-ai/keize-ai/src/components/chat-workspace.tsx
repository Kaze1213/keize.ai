"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUp,
  Code2,
  FileText,
  Globe,
  Menu,
  Mic,
  MicOff,
  Paperclip,
  PenLine,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { Sidebar, type ConversationSummary } from "./sidebar";
import { MessageBubble, type ChatMessageItem } from "./message-bubble";
import { SetupBanner } from "./setup-banner";
import { DelusionalMode } from "./delusional-mode";
import { DEFAULT_MODEL_CONFIGS, type ModelConfigRecord } from "@/lib/ai/models";
import type { EnvStatus } from "@/lib/env";

interface ChatWorkspaceProps {
  envStatus: EnvStatus;
  initialUser: {
    id: string;
    email: string;
    displayName: string | null;
    isAdmin: boolean;
  } | null;
  initialConversations: ConversationSummary[];
  initialModels?: ModelConfigRecord[];
}

const SUGGESTED_PROMPTS = [
  {
    title: "Learn something new",
    prompt: "Explain a difficult concept in simple language with a practical example.",
    mode: "chat" as const,
  },
  {
    title: "Solve a problem",
    prompt: "Help me break this problem into clear steps and find the best solution.",
    mode: "chat" as const,
  },
  {
    title: "Build with code",
    prompt: "Help me plan and build a small project step by step.",
    mode: "chat" as const,
  },
  {
    title: "Improve an idea",
    prompt: "Critically review my idea, point out weaknesses, and suggest improvements.",
    mode: "chat" as const,
  },
];

export function ChatWorkspace({
  envStatus,
  initialUser,
  initialConversations,
  initialModels = DEFAULT_MODEL_CONFIGS,
}: ChatWorkspaceProps) {
  const [conversations, setConversations] = useState<ConversationSummary[]>(
    initialConversations
  );
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    null
  );
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState("");
  const [selectedModel, setSelectedModel] = useState<string>("auto");
  const [toolMode, setToolMode] = useState<
    "chat" | "research" | "writing" | "coding" | "document"
  >("chat");
  const [webResearch, setWebResearch] = useState(false);
  const [attachedFiles, setAttachedFiles] = useState<
    Array<{ id: string; filename: string }>
  >([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [modelsModalOpen, setModelsModalOpen] = useState(false);
  const [experienceMode, setExperienceMode] = useState<"chat" | "delusional">("chat");

  const abortControllerRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  const refreshConversations = async () => {
    if (!initialUser) return;
    const res = await fetch("/api/conversations");
    if (res.ok) {
      const data = await res.json();
      setConversations(data.conversations ?? []);
    }
  };

  const handleSelectConversation = async (id: string) => {
    setErrorMsg(null);
    setActiveConversationId(id);
    const res = await fetch(`/api/conversations/${id}`);
    if (res.ok) {
      const data = await res.json();
      setMessages(
        (data.messages ?? []).map((m: Record<string, unknown>) => ({
          id: String(m.id),
          role: m.role as "user" | "assistant" | "system",
          content: String(m.content),
          modelId: (m.model_id as string) ?? null,
          createdAt: String(m.created_at),
          citations: Array.isArray(m.citations) ? m.citations : [],
        }))
      );
    }
  };

  const handleNewChat = () => {
    abortControllerRef.current?.abort();
    setActiveConversationId(null);
    setMessages([]);
    setAttachedFiles([]);
    setErrorMsg(null);
  };

  const handleRenameConversation = async (id: string, title: string) => {
    const res = await fetch(`/api/conversations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    if (res.ok) {
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title } : c))
      );
    }
  };

  const handleDeleteConversation = async (id: string) => {
    const res = await fetch(`/api/conversations/${id}`, { method: "DELETE" });
    if (res.ok) {
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        handleNewChat();
      }
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setIsUploading(true);

    try {
      const form = new FormData();
      form.append("file", file);
      if (activeConversationId) form.append("conversationId", activeConversationId);

      const res = await fetch("/api/documents/upload", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Document upload failed.");
      } else {
        setAttachedFiles((prev) => [
          ...prev,
          { id: data.file.id, filename: data.file.filename },
        ]);
        setToolMode("document");
      }
    } catch {
      setErrorMsg("Network error during file upload.");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const toggleVoiceInput = () => {
    const SpeechRecognition =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setErrorMsg("Voice input is not supported in this browser.");
      return;
    }

    if (isListening) {
      setIsListening(false);
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recognition = new SpeechRecognition() as any;
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.onresult = (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
      setIsListening(false);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);

    setIsListening(true);
    recognition.start();
  };

  const sendMessage = async (
    overrideText?: string,
    overrideHistory?: ChatMessageItem[]
  ) => {
    const prompt = (overrideText ?? input).trim();
    if (!prompt || isStreaming) return;

    setErrorMsg(null);
    const historyBase = overrideHistory ?? messages;
    const userMsg: ChatMessageItem = {
      id: crypto.randomUUID(),
      role: "user",
      content: prompt,
      createdAt: new Date().toISOString(),
    };

    const nextMessages = [...historyBase, userMsg];
    const assistantId = crypto.randomUUID();
    setMessages([
      ...nextMessages,
      {
        id: assistantId,
        role: "assistant",
        content: "",
        createdAt: new Date().toISOString(),
      },
    ]);
    if (!overrideText) setInput("");
    setIsStreaming(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          conversationId: activeConversationId,
          // Never send the empty assistant placeholder created while a response is pending.
          messages: nextMessages
            .filter((m) => typeof m.content === "string" && m.content.trim().length > 0)
            .map((m) => ({
              role: m.role,
              content: m.content,
            })),
          modelId: selectedModel,
          webResearch: webResearch || toolMode === "research",
          fileIds: attachedFiles.map((f) => f.id),
          toolMode,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setMessages(nextMessages);
        const detail =
          typeof errData.details === "string"
            ? errData.details
            : errData.details
              ? JSON.stringify(errData.details)
              : "";
        setErrorMsg(
          [errData.error || `Request failed (${res.status}).`, detail]
            .filter(Boolean)
            .join(" | ")
        );
        return;
      }

      const newConvId = res.headers.get("X-Conversation-Id");
      const usedModel = res.headers.get("X-Model-Id");
      const citationsHeader = res.headers.get("X-Citations");
      const citations = citationsHeader
        ? JSON.parse(atob(citationsHeader))
        : [];

      if (newConvId && !activeConversationId) {
        setActiveConversationId(newConvId);
      }

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let accumulated = "";
      let pending = "";
      const isGuestTextStream = res.headers.get("X-Guest-Mode") === "true";

      const updateAssistant = () => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: accumulated, modelId: usedModel, citations }
              : m
          )
        );
      };

      const applyTextFrame = (line: string) => {
        // Guest mode uses the legacy AI SDK text stream (0:"text").
        if (line.startsWith("0:")) {
          try {
            accumulated += JSON.parse(line.slice(2));
          } catch {
            // Ignore malformed protocol frames.
          }
          return;
        }

        // Authenticated mode uses the AI SDK UI message stream (data: {...}).
        // Only text-delta events contain visible assistant output.
        if (line.startsWith("data:")) {
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") return;
          try {
            const event = JSON.parse(payload) as {
              type?: string;
              delta?: string;
              text?: string;
            };
            if (event.type === "text-delta" && typeof event.delta === "string") {
              accumulated += event.delta;
            } else if (event.type === "text" && typeof event.text === "string") {
              accumulated += event.text;
            }
          } catch {
            // Ignore non-JSON SSE lines and protocol metadata.
          }
        }
      };

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          if (isGuestTextStream) {
            accumulated += chunk;
          } else {
            pending += chunk;
            const lines = pending.split("\n");
            pending = lines.pop() ?? "";
            lines.forEach(applyTextFrame);
          }
          updateAssistant();
        }

        const finalChunk = decoder.decode();
        if (isGuestTextStream) {
          accumulated += finalChunk;
        } else {
          pending += finalChunk;
          if (pending) applyTextFrame(pending);
        }
        updateAssistant();

        if (!accumulated.trim()) {
          setErrorMsg("Gemini returned an empty response. Please try again.");
        }
      }

      await refreshConversations();
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setErrorMsg("Connection interrupted. Click retry or resend your message.");
      }
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const handleStop = () => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
  };

  const handleRegenerate = () => {
    const lastUserIdx = [...messages]
      .reverse()
      .findIndex((m) => m.role === "user");
    if (lastUserIdx === -1) return;
    const actualIdx = messages.length - 1 - lastUserIdx;
    const targetPrompt = messages[actualIdx].content;
    const trimmed = messages.slice(0, actualIdx);
    sendMessage(targetPrompt, trimmed);
  };

  const handleEditResend = (msgId: string, newContent: string) => {
    const idx = messages.findIndex((m) => m.id === msgId);
    if (idx === -1) return;
    const trimmed = messages.slice(0, idx);
    sendMessage(newContent, trimmed);
  };

  const handleFeedback = async (messageId: string, rating: 1 | -1) => {
    await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId, rating }),
    }).catch(() => {});
  };

  if (experienceMode === "delusional") return <DelusionalMode onExit={() => setExperienceMode("chat")} />;

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-foreground">
      <Sidebar
        conversations={conversations}
        activeConversationId={activeConversationId}
        onSelectConversation={handleSelectConversation}
        onNewChat={handleNewChat}
        onRenameConversation={handleRenameConversation}
        onDeleteConversation={handleDeleteConversation}
        onOpenModelsModal={() => setModelsModalOpen(true)}
        userEmail={initialUser?.email}
        userName={initialUser?.displayName}
        isAdmin={initialUser?.isAdmin}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <main className="flex-1 flex flex-col min-w-0 h-full relative">
        {/* Top Bar */}
        <header className="h-14 border-b border-border px-4 flex items-center justify-between shrink-0 bg-background/80 backdrop-blur-sm">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-1.5 rounded-lg hover:bg-surface-hover text-muted-foreground"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>

            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              aria-label="Select AI Model"
              className="text-xs font-medium bg-surface border border-border rounded-lg px-2.5 py-1.5 text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="auto">Auto Router (Smart Cost)</option>
              {initialModels
                .filter((m) => m.isEnabled)
                .map((m) => (
                  <option key={m.modelId} value={m.modelId}>
                    {m.displayName} ({m.provider})
                  </option>
                ))}
            </select>
          </div>

          <div className="absolute left-1/2 -translate-x-1/2 flex items-center rounded-full border border-border bg-surface p-1">
            <button type="button" onClick={() => setExperienceMode("chat")} className="rounded-full bg-background px-3 py-1.5 text-xs font-semibold text-foreground shadow-sm">Chat</button>
            <button type="button" onClick={() => setExperienceMode("delusional")} className="rounded-full px-3 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-surface-hover hover:text-foreground">✦ Delusional</button>
          </div>
          <div className="flex items-center gap-2">
            {!initialUser && (
              <Link
                href="/login"
                className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90"
              >
                Sign In
              </Link>
            )}
          </div>
        </header>

        {/* Scrollable Chat Area */}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          <SetupBanner status={envStatus} />

          {messages.length === 0 ? (
            <div className="max-w-3xl mx-auto pt-8 md:pt-16 space-y-8">
              <div className="text-center space-y-2">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent text-accent-foreground text-xs font-medium">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>One Workspace. Limitless Intelligence.</span>
                </div>
                <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground">
                  {initialUser?.displayName
                    ? `Welcome back, ${initialUser.displayName}`
                    : "What would you like to build or research?"}
                </h1>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  Powered by Gemini 2.5 Flash. Ask questions, solve problems,
                  learn faster, and build your ideas. Guest chats are temporary.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SUGGESTED_PROMPTS.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => {
                      setToolMode(item.mode);
                      setWebResearch(false);
                      setInput(item.prompt);
                    }}
                    className="text-left p-4 rounded-xl border border-border bg-surface hover:bg-surface-hover transition-colors space-y-1"
                  >
                    <div className="text-xs font-semibold text-primary">
                      {item.title}
                    </div>
                    <div className="text-xs text-muted-foreground leading-relaxed">
                      {item.prompt}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-6 pb-4">
              {messages.map((msg, idx) => (
                <MessageBubble
                  key={msg.id}
                  message={msg}
                  isStreaming={isStreaming && idx === messages.length - 1 && msg.role === "assistant"}
                  onRegenerate={
                    idx === messages.length - 1 && msg.role === "assistant"
                      ? handleRegenerate
                      : undefined
                  }
                  onEditResend={msg.role === "user" ? handleEditResend : undefined}
                  onFeedback={handleFeedback}
                />
              ))}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Error Alert */}
        {errorMsg && (
          <div className="mx-auto max-w-3xl w-full px-4 pb-2">
            <div className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-lg border border-destructive/30 bg-destructive/10 text-destructive text-xs">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Composer */}
        <div className="p-4 pt-2 border-t border-border/60 bg-background">
          <div className="max-w-3xl mx-auto rounded-2xl border border-border bg-surface p-3 shadow-xs space-y-2.5">
            {attachedFiles.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {attachedFiles.map((f) => (
                  <span
                    key={f.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-background border border-border text-xs"
                  >
                    <FileText className="w-3.5 h-3.5 text-primary" />
                    <span className="truncate max-w-[160px]">{f.filename}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachedFiles((prev) =>
                          prev.filter((item) => item.id !== f.id)
                        )
                      }
                      aria-label="Remove file"
                    >
                      <X className="w-3 h-3 text-muted-foreground hover:text-foreground" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder="Ask KEIZE AI anything..."
              rows={2}
              className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none resize-none leading-relaxed"
            />

            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  hidden={!initialUser}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
                  title="Upload PDF, DOCX, TXT, or Image"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {isUploading ? "Indexing..." : "Attach"}
                  </span>
                </button>

                <button
                  type="button"
                  hidden={!initialUser}
                  onClick={() => {
                    const next = !webResearch;
                    setWebResearch(next);
                    setToolMode(next ? "research" : "chat");
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs transition-colors ${
                    webResearch
                      ? "bg-accent text-accent-foreground font-medium"
                      : "text-muted-foreground hover:text-foreground hover:bg-surface-hover"
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Research</span>
                </button>

                <button
                  type="button"
                  hidden={!initialUser}
                  onClick={() =>
                    setToolMode(toolMode === "coding" ? "chat" : "coding")
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs transition-colors ${
                    toolMode === "coding"
                      ? "bg-accent text-accent-foreground font-medium"
                      : "text-muted-foreground hover:text-foreground hover:bg-surface-hover"
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Code</span>
                </button>

                <button
                  type="button"
                  hidden={!initialUser}
                  onClick={() =>
                    setToolMode(toolMode === "writing" ? "chat" : "writing")
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs transition-colors ${
                    toolMode === "writing"
                      ? "bg-accent text-accent-foreground font-medium"
                      : "text-muted-foreground hover:text-foreground hover:bg-surface-hover"
                  }`}
                >
                  <PenLine className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Write</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  className={`p-2 rounded-lg transition-colors ${
                    isListening
                      ? "bg-destructive/15 text-destructive"
                      : "text-muted-foreground hover:text-foreground hover:bg-surface-hover"
                  }`}
                  title="Voice input"
                  aria-label="Voice input"
                >
                  {isListening ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="p-2 rounded-lg bg-foreground text-background hover:opacity-90 transition-opacity"
                    title="Stop generation"
                    aria-label="Stop generation"
                  >
                    <Square className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => sendMessage()}
                    disabled={!input.trim()}
                    className="p-2 rounded-lg bg-primary text-primary-foreground disabled:opacity-40 hover:opacity-90 transition-opacity"
                    title="Send message"
                    aria-label="Send message"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Explore Models Modal */}
      {modelsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-background p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Supported AI Models</h2>
              <button
                type="button"
                onClick={() => setModelsModalOpen(false)}
                className="p-1 rounded hover:bg-surface-hover"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {initialModels.map((m) => (
                <button
                  key={m.modelId}
                  type="button"
                  onClick={() => {
                    setSelectedModel(m.modelId);
                    setModelsModalOpen(false);
                  }}
                  className="w-full text-left p-3 rounded-xl border border-border bg-surface hover:bg-surface-hover transition-colors flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-medium">{m.displayName}</div>
                    <div className="text-xs text-muted-foreground">
                      {m.description || m.capabilities.join(", ")}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-accent text-accent-foreground shrink-0">
                    {m.minPlanTier}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
