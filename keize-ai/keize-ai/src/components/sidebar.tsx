"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Folder,
  MessageSquare,
  LogOut,
  Moon,
  Pencil,
  Plus,
  Search,
  Settings,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  User,
  X,
} from "lucide-react";
import { KeizeLogo } from "./keize-logo";
import { useTheme } from "./theme-provider";

export interface ConversationSummary {
  id: string;
  title: string;
  project_folder: string | null;
  model_id: string | null;
  last_message_at: string;
}

interface SidebarProps {
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onDeleteConversation: (id: string) => Promise<void>;
  onOpenModelsModal: () => void;
  userEmail?: string | null;
  userName?: string | null;
  isAdmin?: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function groupConversationsByDate(items: ConversationSummary[]) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDay = 86_400_000;

  const groups: Record<string, ConversationSummary[]> = {
    Today: [],
    Yesterday: [],
    "Previous 7 Days": [],
    Older: [],
  };

  for (const item of items) {
    const ts = new Date(item.last_message_at).getTime();
    if (ts >= startOfToday) groups.Today.push(item);
    else if (ts >= startOfToday - oneDay) groups.Yesterday.push(item);
    else if (ts >= startOfToday - 7 * oneDay) groups["Previous 7 Days"].push(item);
    else groups.Older.push(item);
  }

  return Object.entries(groups).filter(([, list]) => list.length > 0);
}

export function Sidebar({
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onRenameConversation,
  onDeleteConversation,
  onOpenModelsModal,
  userEmail,
  userName,
  isAdmin = false,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const { resolvedTheme, setTheme } = useTheme();
  const router = useRouter();

  const handleSignOut = async () => {
    const response = await fetch("/api/auth/signout", { method: "POST" });
    if (response.ok) {
      router.replace("/");
      router.refresh();
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, search]);

  const grouped = useMemo(() => groupConversationsByDate(filtered), [filtered]);

  const folders = useMemo(() => {
    const set = new Set<string>();
    for (const c of conversations) {
      if (c.project_folder) set.add(c.project_folder);
    }
    return Array.from(set);
  }, [conversations]);

  const startRename = (c: ConversationSummary) => {
    setEditingId(c.id);
    setEditTitle(c.title);
  };

  const commitRename = async (id: string) => {
    if (editTitle.trim()) {
      await onRenameConversation(id, editTitle.trim());
    }
    setEditingId(null);
  };

  const sidebarContent = (
    <aside
      className={`flex flex-col h-full bg-surface border-r border-border transition-all duration-200 ${
        collapsed ? "w-16" : "w-72"
      }`}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between px-3.5 h-14 border-b border-border shrink-0">
        {!collapsed && <KeizeLogo size={24} />}
        <div className="flex items-center gap-1 ml-auto">
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="hidden md:inline-flex p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="md:hidden p-1.5 rounded-md text-muted-foreground hover:text-foreground"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* New Chat & Search */}
      <div className="p-3 space-y-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition-opacity"
        >
          <Plus className="w-4 h-4 shrink-0" />
          {!collapsed && <span>New Chat</span>}
        </button>

        {!collapsed && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search conversations..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
        )}
      </div>

      {/* Navigation Links */}
      {!collapsed && (
        <div className="px-3 pb-2 space-y-0.5 shrink-0">
          <Link
            href="/tools"
            className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
          >
            <Sparkles className="w-4 h-4 text-primary" />
            <span>AI Tools</span>
          </Link>
          <button
            type="button"
            onClick={onOpenModelsModal}
            className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
          >
            <Cpu className="w-4 h-4 text-primary" />
            <span>Explore Models</span>
          </button>
          {folders.length > 0 && (
            <div className="pt-1.5">
              <div className="px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Projects
              </div>
              {folders.map((folder) => (
                <button
                  key={folder}
                  type="button"
                  onClick={() => setSearch(folder)}
                  className="w-full flex items-center gap-2 px-2.5 py-1 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-surface-hover"
                >
                  <Folder className="w-3.5 h-3.5" />
                  <span className="truncate">{folder}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Recent Conversations */}
      <div className="flex-1 overflow-y-auto px-2.5 py-1 space-y-4">
        {!collapsed &&
          (grouped.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-muted-foreground">
              {userEmail
                ? "No conversations yet. Start a new chat."
                : "Sign in to save conversation history."}
            </div>
          ) : (
            grouped.map(([label, list]) => (
              <div key={label} className="space-y-1">
                <div className="px-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  {label}
                </div>
                {list.map((conv) => {
                  const isActive = conv.id === activeConversationId;
                  return (
                    <div
                      key={conv.id}
                      className={`group flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                        isActive
                          ? "bg-accent text-accent-foreground font-medium"
                          : "text-foreground/85 hover:bg-surface-hover"
                      }`}
                      onClick={() => {
                        if (editingId !== conv.id) {
                          onSelectConversation(conv.id);
                          onCloseMobile();
                        }
                      }}
                    >
                      <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-70" />
                      {editingId === conv.id ? (
                        <div
                          className="flex-1 flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commitRename(conv.id);
                              if (e.key === "Escape") setEditingId(null);
                            }}
                            autoFocus
                            className="w-full bg-background border border-ring rounded px-1.5 py-0.5 text-xs outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => commitRename(conv.id)}
                            className="p-0.5 text-primary"
                            aria-label="Save title"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <span className="flex-1 truncate">{conv.title}</span>
                          <div
                            className="hidden group-hover:flex items-center gap-0.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => startRename(conv)}
                              className="p-1 rounded hover:bg-background/70 text-muted-foreground hover:text-foreground"
                              title="Rename"
                              aria-label="Rename conversation"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteConversation(conv.id)}
                              className="p-1 rounded hover:bg-background/70 text-muted-foreground hover:text-destructive"
                              title="Delete"
                              aria-label="Delete conversation"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            ))
          ))}
      </div>

      {/* Bottom Profile, Settings & Theme */}
      <div className="p-3 border-t border-border space-y-1 shrink-0">
        {!collapsed && isAdmin && (
          <Link
            href="/admin"
            className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
          >
            <Shield className="w-4 h-4 text-primary" />
            <span>Admin Dashboard</span>
          </Link>
        )}

        <div className="flex items-center gap-1">
          <Link
            href={userEmail ? "/settings" : "/login"}
            className="flex-1 flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-foreground hover:bg-surface-hover transition-colors min-w-0"
          >
            <div className="w-6 h-6 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <User className="w-3.5 h-3.5" />
            </div>
            {!collapsed && (
              <div className="truncate">
                <div className="truncate font-medium">
                  {userName || userEmail || "Sign in"}
                </div>
              </div>
            )}
          </Link>

          {!collapsed && (
            <>
              {userEmail && (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-surface-hover transition-colors"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
              <Link
                href="/settings"
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
                title="Settings"
                aria-label="Settings"
              >
                <Settings className="w-4 h-4" />
              </Link>
              <button
                type="button"
                onClick={() =>
                  setTheme(resolvedTheme === "dark" ? "light" : "dark")
                }
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
                title="Toggle theme"
                aria-label="Toggle theme"
              >
                {resolvedTheme === "dark" ? (
                  <Sun className="w-4 h-4" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <div className="hidden md:block h-full shrink-0">{sidebarContent}</div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
