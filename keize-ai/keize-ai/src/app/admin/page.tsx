"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Shield } from "lucide-react";
import { KeizeLogo } from "@/components/keize-logo";

interface AdminOverview {
  metrics: {
    totalUsers: number;
    activeUsers: number;
    totalMessages: number;
    totalRequests: number;
    totalTokens: number;
    estimatedSpendUsd: number;
    failedRequests: number;
  };
  adminLogs: Array<{
    id: string;
    action: string;
    target_type: string;
    target_id: string;
    created_at: string;
  }>;
}

interface AdminModelRow {
  model_id: string;
  display_name: string;
  provider: string;
  min_plan_tier: "FREE" | "PLUS" | "PRO";
  input_cost_per_1m: number;
  output_cost_per_1m: number;
  is_enabled: boolean;
  is_default: boolean;
}

export default function AdminDashboardPage() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [models, setModels] = useState<AdminModelRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    const [ovRes, modRes] = await Promise.all([
      fetch("/api/admin/overview"),
      fetch("/api/admin/models"),
    ]);

    if (!ovRes.ok) {
      const err = await ovRes.json().catch(() => ({}));
      setError(err.error || "Access denied.");
      return;
    }

    setOverview(await ovRes.json());
    if (modRes.ok) {
      const m = await modRes.json();
      setModels(m.models ?? []);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const toggleModel = async (modelId: string, isEnabled: boolean) => {
    await fetch("/api/admin/models", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId, isEnabled }),
    });
    await loadData();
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
            <span>Workspace</span>
          </Link>
          <KeizeLogo size={22} />
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-primary">
          <Shield className="w-4 h-4" />
          <span>Protected Admin Console</span>
        </span>
      </header>

      <div className="max-w-5xl mx-auto p-4 md:p-8 space-y-6">
        {error ? (
          <div className="p-4 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-sm">
            {error}
          </div>
        ) : (
          <>
            {/* Overview Metrics */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { label: "Total Users", value: overview?.metrics.totalUsers ?? 0 },
                { label: "Active Users", value: overview?.metrics.activeUsers ?? 0 },
                { label: "AI Requests", value: overview?.metrics.totalRequests ?? 0 },
                {
                  label: "Est. API Spend",
                  value: `$${overview?.metrics.estimatedSpendUsd ?? 0}`,
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-4 rounded-xl border border-border bg-surface space-y-1"
                >
                  <div className="text-xs text-muted-foreground">{stat.label}</div>
                  <div className="text-xl font-semibold">{stat.value}</div>
                </div>
              ))}
            </div>

            {/* AI Model Governance */}
            <section className="rounded-xl border border-border bg-surface p-5 space-y-3">
              <h2 className="text-sm font-semibold">AI Model Configuration</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="py-2 pr-4">Model</th>
                      <th className="py-2 pr-4">Provider</th>
                      <th className="py-2 pr-4">Min Plan</th>
                      <th className="py-2 pr-4">In / Out ($/1M)</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {models.map((m) => (
                      <tr key={m.model_id} className="border-b border-border/50">
                        <td className="py-2.5 pr-4 font-medium">
                          {m.display_name}
                        </td>
                        <td className="py-2.5 pr-4 uppercase font-mono">
                          {m.provider}
                        </td>
                        <td className="py-2.5 pr-4">{m.min_plan_tier}</td>
                        <td className="py-2.5 pr-4 font-mono">
                          ${m.input_cost_per_1m} / ${m.output_cost_per_1m}
                        </td>
                        <td className="py-2.5">
                          <button
                            type="button"
                            onClick={() => toggleModel(m.model_id, !m.is_enabled)}
                            className={`px-2.5 py-1 rounded-md font-medium ${
                              m.is_enabled
                                ? "bg-accent text-accent-foreground"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {m.is_enabled ? "Enabled" : "Disabled"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Admin Audit Logs */}
            <section className="rounded-xl border border-border bg-surface p-5 space-y-3">
              <h2 className="text-sm font-semibold">Security & Audit Logs</h2>
              <div className="space-y-2 text-xs">
                {(overview?.adminLogs ?? []).length === 0 ? (
                  <div className="text-muted-foreground">No admin actions logged yet.</div>
                ) : (
                  overview?.adminLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between py-1.5 border-b border-border/40"
                    >
                      <span>
                        <strong>{log.action}</strong> on {log.target_type} (
                        <code className="font-mono">{log.target_id}</code>)
                      </span>
                      <span className="text-muted-foreground">
                        {new Date(log.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
