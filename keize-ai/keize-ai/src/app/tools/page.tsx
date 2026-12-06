"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Code2,
  Download,
  Image as ImageIcon,
  Mic,
  Pause,
  PenLine,
  Play,
  Square,
  Volume2,
} from "lucide-react";
import { KeizeLogo } from "@/components/keize-logo";
import { MarkdownRenderer } from "@/components/markdown-renderer";

type ToolTab = "writing" | "coding" | "image" | "voice";

export default function ToolsWorkspacePage() {
  const [activeTab, setActiveTab] = useState<ToolTab>("writing");

  // Writing & Coding shared state
  const [writingPreset, setWritingPreset] = useState("Article");
  const [codingAction, setCodingAction] = useState("Generate Code");
  const [promptInput, setPromptInput] = useState("");
  const [resultText, setResultText] = useState("");
  const [loadingText, setLoadingText] = useState(false);

  // Image generation state
  const [imagePrompt, setImagePrompt] = useState("");
  const [imageProvider, setImageProvider] = useState<"google" | "openai">("google");
  const [generatedImages, setGeneratedImages] = useState<
    Array<{ dataUrl: string; prompt: string }>
  >([]);
  const [loadingImage, setLoadingImage] = useState(false);

  // Voice state
  const [ttsText, setTtsText] = useState("");
  const [ttsVoice, setTtsVoice] = useState("nova");
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loadingVoice, setLoadingVoice] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runTextTool = async (mode: "writing" | "coding") => {
    if (!promptInput.trim() || loadingText) return;
    setErrorMsg(null);
    setResultText("");
    setLoadingText(true);

    const prefix =
      mode === "writing"
        ? `[Writing Task: ${writingPreset}] `
        : `[Coding Task: ${codingAction}] `;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [{ role: "user", content: prefix + promptInput }],
          toolMode: mode,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err.error || "Request failed.");
        return;
      }

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          for (const line of chunk.split("\n")) {
            if (!line) continue;
            if (line.startsWith("0:")) {
              try {
                acc += JSON.parse(line.slice(2));
              } catch {
                acc += line.slice(2);
              }
            } else if (!line.startsWith("e:") && !line.startsWith("d:")) {
              acc += line;
            }
          }
          setResultText(acc);
        }
      }
    } catch {
      setErrorMsg("Network error.");
    } finally {
      setLoadingText(false);
    }
  };

  const runImageGen = async () => {
    if (!imagePrompt.trim() || loadingImage) return;
    setErrorMsg(null);
    setLoadingImage(true);
    try {
      const res = await fetch("/api/images/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: imagePrompt, provider: imageProvider }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Image generation failed.");
        return;
      }
      const dataUrl = `data:${data.mimeType};base64,${data.base64}`;
      setGeneratedImages((prev) => [{ dataUrl, prompt: imagePrompt }, ...prev]);
    } catch {
      setErrorMsg("Failed to generate image.");
    } finally {
      setLoadingImage(false);
    }
  };

  const runTts = async () => {
    if (!ttsText.trim() || loadingVoice) return;
    setErrorMsg(null);
    setLoadingVoice(true);
    try {
      const res = await fetch("/api/voice/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: ttsText, voice: ttsVoice }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err.error || "TTS synthesis failed.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setAudioUrl(url);
    } catch {
      setErrorMsg("Failed to synthesize speech.");
    } finally {
      setLoadingVoice(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="h-14 border-b border-border px-4 md:px-8 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Chat</span>
          </Link>
          <KeizeLogo size={22} />
        </div>
        <span className="text-xs font-medium text-muted-foreground">
          AI Creation Workspace
        </span>
      </header>

      <div className="max-w-5xl mx-auto p-4 md:p-8 space-y-6">
        <div className="flex flex-wrap gap-2 border-b border-border pb-3">
          {[
            { id: "writing", label: "Writing Assistant", icon: PenLine },
            { id: "coding", label: "Coding Assistant", icon: Code2 },
            { id: "image", label: "Image Generation", icon: ImageIcon },
            { id: "voice", label: "Voice Studio", icon: Volume2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id as ToolTab);
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "bg-surface text-muted-foreground hover:text-foreground hover:bg-surface-hover"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg border border-destructive/30 bg-destructive/10 text-destructive text-xs">
            {errorMsg}
          </div>
        )}

        {(activeTab === "writing" || activeTab === "coding") && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-4 rounded-xl border border-border bg-surface p-5">
              <div className="flex flex-wrap gap-1.5">
                {(activeTab === "writing"
                  ? ["Article", "Email", "Social Post", "Rewrite", "Summarize", "Grammar Fix"]
                  : ["Generate Code", "Explain Code", "Debug Error", "Code Review"]
                ).map((preset) => {
                  const selected =
                    activeTab === "writing"
                      ? writingPreset === preset
                      : codingAction === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        activeTab === "writing"
                          ? setWritingPreset(preset)
                          : setCodingAction(preset)
                      }
                      className={`px-2.5 py-1 rounded-md text-xs transition-colors ${
                        selected
                          ? "bg-accent text-accent-foreground font-medium"
                          : "bg-background border border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>

              <textarea
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                rows={10}
                placeholder={
                  activeTab === "writing"
                    ? "Describe the topic, audience, or paste text to rewrite..."
                    : "Paste code, stack trace, or describe the module to generate..."
                }
                className="w-full p-3 rounded-lg bg-background border border-border text-sm outline-none focus:ring-1 focus:ring-ring font-sans"
              />

              <button
                type="button"
                onClick={() => runTextTool(activeTab)}
                disabled={loadingText || !promptInput.trim()}
                className="w-full py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-medium disabled:opacity-50"
              >
                {loadingText ? "Generating..." : "Run Assistant"}
              </button>
            </div>

            <div className="rounded-xl border border-border bg-surface p-5 min-h-[340px] overflow-y-auto">
              {resultText ? (
                <MarkdownRenderer content={resultText} />
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                  Output will stream here.
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === "image" && (
          <div className="space-y-6">
            <div className="rounded-xl border border-border bg-surface p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm font-medium">Prompt-Based Image Studio</div>
                <span className="text-xs px-2.5 py-1 rounded-md bg-accent text-accent-foreground font-mono">
                  Cost: 40 credits / image
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <select
                  value={imageProvider}
                  onChange={(e) =>
                    setImageProvider(e.target.value as "google" | "openai")
                  }
                  className="px-3 py-2 rounded-lg bg-background border border-border text-xs font-medium"
                >
                  <option value="google">Google Imagen 3</option>
                  <option value="openai">OpenAI DALL-E 3</option>
                </select>
                <input
                  type="text"
                  value={imagePrompt}
                  onChange={(e) => setImagePrompt(e.target.value)}
                  placeholder="Minimalist architectural workspace in soft morning light..."
                  className="flex-1 px-3 py-2 rounded-lg bg-background border border-border text-sm outline-none focus:ring-1 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={runImageGen}
                  disabled={loadingImage || !imagePrompt.trim()}
                  className="px-5 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium disabled:opacity-50"
                >
                  {loadingImage ? "Generating..." : "Generate"}
                </button>
              </div>
            </div>

            {generatedImages.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {generatedImages.map((img, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-border bg-surface overflow-hidden"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.dataUrl}
                      alt={img.prompt}
                      className="w-full aspect-square object-cover"
                    />
                    <div className="p-3 flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground truncate">
                        {img.prompt}
                      </span>
                      <a
                        href={img.dataUrl}
                        download={`keize-image-${i + 1}.png`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-background border border-border text-xs hover:bg-surface-hover shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "voice" && (
          <div className="rounded-xl border border-border bg-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-medium">Text-to-Speech & Voice Controls</div>
              <span className="text-xs text-muted-foreground">
                Server TTS uses OpenAI Audio (~$0.015 / 1K chars).
              </span>
            </div>

            <textarea
              value={ttsText}
              onChange={(e) => setTtsText(e.target.value)}
              rows={5}
              placeholder="Enter text to synthesize into natural spoken audio..."
              className="w-full p-3 rounded-lg bg-background border border-border text-sm outline-none focus:ring-1 focus:ring-ring"
            />

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={ttsVoice}
                onChange={(e) => setTtsVoice(e.target.value)}
                className="px-3 py-2 rounded-lg bg-background border border-border text-xs font-medium"
              >
                <option value="nova">Nova</option>
                <option value="alloy">Alloy</option>
                <option value="echo">Echo</option>
                <option value="onyx">Onyx</option>
                <option value="shimmer">Shimmer</option>
              </select>

              <button
                type="button"
                onClick={runTts}
                disabled={loadingVoice || !ttsText.trim()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-medium disabled:opacity-50"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>{loadingVoice ? "Synthesizing..." : "Generate Speech"}</span>
              </button>

              {audioUrl && (
                <div className="flex items-center gap-2 ml-auto">
                  <audio ref={audioRef} src={audioUrl} />
                  <button
                    type="button"
                    onClick={() => audioRef.current?.play()}
                    className="p-2 rounded-lg border border-border bg-background hover:bg-surface-hover"
                    aria-label="Play"
                  >
                    <Play className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => audioRef.current?.pause()}
                    className="p-2 rounded-lg border border-border bg-background hover:bg-surface-hover"
                    aria-label="Pause"
                  >
                    <Pause className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (audioRef.current) {
                        audioRef.current.pause();
                        audioRef.current.currentTime = 0;
                      }
                    }}
                    className="p-2 rounded-lg border border-border bg-background hover:bg-surface-hover"
                    aria-label="Stop"
                  >
                    <Square className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
