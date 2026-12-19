import { createFileRoute, Link, useNavigate, useParams } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { MessageSquare, Plus, Search, Trash2 } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { GlassCard } from "@/components/medical-ui";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AssistantChat } from "@/components/assistant-chat";
import {
  createThread,
  deleteThread,
  ensureThread,
  listThreads,
  newId,
  useThreads,
} from "@/lib/assistant/threads";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/assistant/$threadId")({
  head: () => ({
    meta: [
      { title: "Ask MedGuide : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Conversational clinical decision support co-pilot: interpret differentials, evidence tiers, safety findings, and biomedical workflows.",
      },
      { property: "og:title", content: "Ask MedGuide : MEDGUIDE AI" },
      {
        property: "og:description",
        content: "Interactive clinical guidance co-pilot with verified evidence grounding.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Ask MedGuide" subtitle="Clinical guidance assistant">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Assistant conversation error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to load assistant conversation."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry conversation
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: AssistantThreadPage,
});

function AssistantThreadPage() {
  const { threadId } = useParams({ from: "/assistant/$threadId" });
  const { threads } = useThreads();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");

  useEffect(() => {
    ensureThread(threadId);
  }, [threadId]);

  const filteredThreads = useMemo(() => {
    if (!search.trim()) return threads;
    const q = search.toLowerCase();
    return threads.filter((t) => t.title.toLowerCase().includes(q));
  }, [threads, search]);

  const handleNewThread = () => {
    const t = createThread(newId());
    void navigate({ to: "/assistant/$threadId", params: { threadId: t.id } });
  };

  return (
    <AppShell
      title="Ask MedGuide"
      subtitle="Interpret consultation outputs, evidence tiers and safety alerts."
      actions={
        <Button size="sm" onClick={handleNewThread}>
          <Plus className="size-4" /> New conversation
        </Button>
      }
      wide
    >
      <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
        <GlassCard className="flex max-h-56 flex-col overflow-hidden lg:h-[calc(100dvh-195px)] lg:max-h-none lg:min-h-[480px]">
          <div className="space-y-3 border-b border-border/70 p-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="size-4 text-primary" />
                <span className="text-sm font-semibold text-foreground">Conversations</span>
              </div>
              <Badge variant="default" className="tabular-nums">
                {threads.length}
              </Badge>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search conversations"
                placeholder="Search threads…"
                className="h-8.5 w-full rounded-lg border border-input bg-background/60 pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
              />
            </div>
          </div>

          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {filteredThreads.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                {search ? "No matching conversations." : "No saved conversations yet."}
              </p>
            ) : (
              filteredThreads.map((t) => {
                const isActive = t.id === threadId;
                const msgCount = t.messages.length;
                return (
                  <div
                    key={t.id}
                    className={cn(
                      "group flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 transition-colors",
                      isActive
                        ? "border-primary/40 bg-secondary/75"
                        : "border-transparent hover:bg-surface-subtle/70",
                    )}
                  >
                    <Link
                      to="/assistant/$threadId"
                      params={{ threadId: t.id }}
                      className="min-w-0 flex-1 space-y-0.5"
                    >
                      <p
                        className={cn(
                          "truncate text-xs leading-snug",
                          isActive
                            ? "font-semibold text-primary"
                            : "font-medium text-foreground group-hover:text-primary",
                        )}
                      >
                        {t.title || "Clinical discussion"}
                      </p>
                      <div className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                        <span>{new Date(t.updatedAt).toLocaleDateString()}</span>
                        {msgCount > 0 && (
                          <span>
                            · {msgCount} msg{msgCount > 1 ? "s" : ""}
                          </span>
                        )}
                      </div>
                    </Link>

                    <button
                      type="button"
                      aria-label="Delete conversation"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteThread(t.id);
                        if (t.id === threadId) {
                          const next = listThreads()[0]?.id ?? createThread().id;
                          void navigate({ to: "/assistant/$threadId", params: { threadId: next } });
                        }
                      }}
                      className="rounded p-1 text-muted-foreground/70 hover:bg-destructive/10 hover:text-destructive"
                      title="Delete conversation"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </GlassCard>

        <section className="flex h-[calc(100dvh-195px)] min-h-[480px] min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(17,24,28,0.04)]">
          <AssistantChat key={threadId} threadId={threadId} />
        </section>
      </div>
    </AppShell>
  );
}
