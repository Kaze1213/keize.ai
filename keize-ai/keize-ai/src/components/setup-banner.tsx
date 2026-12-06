"use client";

import React from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import type { EnvStatus } from "@/lib/env";

export function SetupBanner({ status }: { status: EnvStatus }) {
  if (status.missingRequired.length === 0) return null;

  return (
    <div className="mx-auto max-w-3xl my-4 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
        <div className="space-y-2 flex-1">
          <div className="font-medium text-foreground">
            Environment Setup Required
          </div>
          <p className="text-muted-foreground text-xs leading-relaxed">
            KEIZE AI does not fake external connections. Add the missing server
            credentials in <code className="font-mono">.env.local</code> to
            enable authentication, persistent storage, and live AI responses:
          </p>
          <ul className="space-y-1 text-xs font-mono">
            {status.missingRequired.map((item) => (
              <li key={item} className="text-amber-600 dark:text-amber-400">
                • {item}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3 pt-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2
                className={`w-3.5 h-3.5 ${
                  status.supabaseConfigured ? "text-emerald-500" : "text-muted-foreground/40"
                }`}
              />
              Supabase
            </span>
            <span className="inline-flex items-center gap-1">
              <CheckCircle2
                className={`w-3.5 h-3.5 ${
                  status.providers.google ? "text-emerald-500" : "text-muted-foreground/40"
                }`}
              />
              Gemini
            </span>
            <span className="inline-flex items-center gap-1">
              <CheckCircle2
                className={`w-3.5 h-3.5 ${
                  status.providers.openai ? "text-emerald-500" : "text-muted-foreground/40"
                }`}
              />
              OpenAI
            </span>
            <span className="inline-flex items-center gap-1">
              <CheckCircle2
                className={`w-3.5 h-3.5 ${
                  status.providers.anthropic ? "text-emerald-500" : "text-muted-foreground/40"
                }`}
              />
              Anthropic
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
