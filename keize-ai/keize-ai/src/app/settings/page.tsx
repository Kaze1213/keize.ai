"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Download, LogOut, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useTheme, type ThemeMode } from "@/components/theme-provider";
import { KeizeLogo } from "@/components/keize-logo";
import { DEFAULT_MODEL_CONFIGS } from "@/lib/ai/models";

export default function SettingsPage() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [displayName, setDisplayName] = useState("");
  const [language, setLanguage] = useState("en");
  const [defaultModelId, setDefaultModelId] = useState("gemini-2.5-flash");
  const [customInstructions, setCustomInstructions] = useState("");
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [credits, setCredits] = useState<{
    balance_credits: number;
    monthly_allowance: number;
    credits_used_this_month: number;
  } | null>(null);
  const [planTier, setPlanTier] = useState("FREE");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetch("/api/settings"), fetch("/api/usage")])
      .then(async ([sRes, uRes]) => {
        if (sRes.ok) {
          const s = await sRes.json();
          if (s.profile) {
            setDisplayName(s.profile.display_name ?? "");
            setLanguage(s.profile.language ?? "en");
            setDefaultModelId(s.profile.default_model_id ?? "gemini-2.5-flash");
            setCustomInstructions(s.profile.custom_instructions ?? "");
            setMemoryEnabled(Boolean(s.profile.memory_enabled));
          }
        }
        if (uRes.ok) {
          const u = await uRes.json();
          setCredits(u.credits ?? null);
          setPlanTier(u.subscription?.plan_tier ?? "FREE");
        }
      })
      .catch(() => {});
  }, []);

  const saveSettings = async () => {
    setStatusMsg(null);
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        displayName: displayName || undefined,
        language,
        themePreference: theme,
        defaultModelId,
        customInstructions,
        memoryEnabled,
      }),
    });
    setStatusMsg(res.ok ? "Settings saved." : "Failed to save settings.");
  };

  const handleExport = async () => {
    const res = await fetch("/api/conversations");
    if (!res.ok) return;
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data.conversations, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "keize-ai-conversations.json";
    a.click();
  };

  const handleClearHistory = async () => {
    if (!confirm("Delete all conversations? This cannot be undone.")) return;
    const res = await fetch("/api/settings?action=clear_history", {
      method: "DELETE",
    });
    if (res.ok) setStatusMsg("All chat history cleared.");
  };

  const handleLogout = async () => {
    const supabase = createClient();
    if (supabase) await supabase.auth.signOut();
    router.push("/login");
  };

  const handleUpgrade = async (tier: "PLUS" | "PRO") => {
    setStatusMsg(null);
    const res = await fetch("/api/billing/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planTier: tier, currency: "INR" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(data.error || "Billing gateway not configured.");
      return;
    }
    setStatusMsg(`Razorpay order ${data.orderId} created for ${tier} plan.`);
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
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-destructive"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </header>

      <div className="max-w-3xl mx-auto p-4 md:p-8 space-y-6">
        <h1 className="text-xl font-semibold">Settings & Account</h1>

        {statusMsg && (
          <div className="p-3 rounded-lg bg-accent text-accent-foreground text-xs">
            {statusMsg}
          </div>
        )}

        {/* General & Appearance */}
        <section className="rounded-xl border border-border bg-surface p-5 space-y-4">
          <h2 className="text-sm font-semibold">General & Appearance</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">Display Name</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-background border border-border"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">Theme</label>
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value as ThemeMode)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-background border border-border"
              >
                <option value="system">System</option>
                <option value="light">Light (White & Electric Blue)</option>
                <option value="dark">Dark (Graphite & Electric Blue)</option>
              </select>
            </div>
          </div>
        </section>

        {/* AI Preferences */}
        <section className="rounded-xl border border-border bg-surface p-5 space-y-4">
          <h2 className="text-sm font-semibold">AI Preferences</h2>
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Default Model</label>
            <select
              value={defaultModelId}
              onChange={(e) => setDefaultModelId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-background border border-border"
            >
              {DEFAULT_MODEL_CONFIGS.map((m) => (
                <option key={m.modelId} value={m.modelId}>
                  {m.displayName} ({m.provider})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">
              Custom Instructions
            </label>
            <textarea
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              rows={3}
              placeholder="How should KEIZE AI format answers or adapt to your role?"
              className="w-full px-3 py-2 text-sm rounded-lg bg-background border border-border"
            />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={memoryEnabled}
              onChange={(e) => setMemoryEnabled(e.target.checked)}
            />
            <span>Enable personal memory across conversations</span>
          </label>
          <button
            type="button"
            onClick={saveSettings}
            className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-medium"
          >
            Save Preferences
          </button>
        </section>

        {/* Usage & Billing */}
        <section className="rounded-xl border border-border bg-surface p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Usage & Subscription</h2>
            <span className="text-xs font-mono px-2.5 py-0.5 rounded bg-accent text-accent-foreground">
              {planTier} PLAN
            </span>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-lg bg-background border border-border">
              <div className="text-lg font-semibold">
                {credits?.balance_credits ?? "—"}
              </div>
              <div className="text-[11px] text-muted-foreground">Available</div>
            </div>
            <div className="p-3 rounded-lg bg-background border border-border">
              <div className="text-lg font-semibold">
                {credits?.credits_used_this_month ?? 0}
              </div>
              <div className="text-[11px] text-muted-foreground">Used This Month</div>
            </div>
            <div className="p-3 rounded-lg bg-background border border-border">
              <div className="text-lg font-semibold">
                {credits?.monthly_allowance ?? 100}
              </div>
              <div className="text-[11px] text-muted-foreground">Monthly Quota</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleUpgrade("PLUS")}
              className="px-3.5 py-1.5 rounded-lg border border-primary text-primary text-xs font-medium hover:bg-accent"
            >
              Upgrade to PLUS (Razorpay)
            </button>
            <button
              type="button"
              onClick={() => handleUpgrade("PRO")}
              className="px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium"
            >
              Upgrade to PRO (Razorpay)
            </button>
          </div>
        </section>

        {/* Data Controls */}
        <section className="rounded-xl border border-border bg-surface p-5 space-y-3">
          <h2 className="text-sm font-semibold">Data & Privacy</h2>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background text-xs hover:bg-surface-hover"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Conversations</span>
            </button>
            <button
              type="button"
              onClick={handleClearHistory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-destructive/40 text-destructive text-xs hover:bg-destructive/10"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Chat History</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
