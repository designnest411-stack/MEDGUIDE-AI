import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Activity,
  AlertTriangle,
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  GitFork,
  Loader2,
  RotateCcw,
  Square,
  Stethoscope,
  User,
} from "lucide-react";
import { useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { ensureThread, newId, saveThread, type AssistantMessage } from "@/lib/assistant/threads";
import { getCitationUrl } from "@/lib/reports/clinical-report-parser";
import { auth } from "@/lib/firebase";

interface SuggestionGroup {
  category: string;
  icon: typeof Stethoscope;
  prompts: string[];
}

const CLINICAL_SUGGESTIONS: SuggestionGroup[] = [
  {
    category: "Differential reasoning",
    icon: GitFork,
    prompts: [
      "How is differential confidence calibrated from retrieved abstracts and entailment?",
      "What is the difference between Sourced, Entailed, and Reasoning-only claims?",
    ],
  },
  {
    category: "Biomedical literature",
    icon: BookOpen,
    prompts: [
      "What do the T1 through T5 biomedical evidence tiers mean?",
      "How are PubMed citations validated to prevent hallucination?",
    ],
  },
  {
    category: "Drug safety & labs",
    icon: AlertTriangle,
    prompts: [
      "How does the Safety Agent screen for contraindicated medications?",
      "Explain how patient renal lab values impact drug dosage alerts.",
    ],
  },
  {
    category: "Imaging & workflows",
    icon: Activity,
    prompts: [
      "How do I interpret chest X-ray Pre-Flight QC and uncalibrated Vision scores?",
      "How do I export a structured clinical consultation report?",
    ],
  },
];

export function AssistantChat({
  threadId,
  context,
  className,
  compact,
}: {
  threadId: string;
  context?: string | undefined;
  className?: string;
  compact?: boolean;
}) {
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const page = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    setMessages(ensureThread(threadId).messages);
    setError(null);
    setInput("");
    textareaRef.current?.focus();
  }, [threadId]);

  useEffect(() => {
    if (messages.length)
      bottomRef.current?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
        block: "end",
      });
  }, [messages, pending]);

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || pending) return;

      const userMsg: AssistantMessage = {
        id: newId(),
        role: "user",
        content: text,
        createdAt: Date.now(),
      };
      const next = [...messages, userMsg];
      setMessages(next);
      saveThread(threadId, next);
      setInput("");
      setError(null);
      setPending(true);

      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        try {
          const token = await auth.currentUser?.getIdToken();
          if (token) {
            headers["Authorization"] = `Bearer ${token}`;
          }
        } catch {
          // Continue
        }

        const res = await fetch("/api/assistant", {
          method: "POST",
          headers,
          body: JSON.stringify({
            page,
            ...(context ? { context } : {}),
            messages: next.map((m) => ({ role: m.role, content: m.content })),
          }),
          signal: controller.signal,
        });
        const data = (await res.json()) as {
          text?: string;
          error?: string;
          model?: string;
          failovers?: number;
        };
        if (!res.ok || data.error) throw new Error(data.error ?? `Request failed (${res.status})`);
        const withReply = [
          ...next,
          {
            id: newId(),
            role: "assistant" as const,
            content: data.text?.trim() || "No response returned.",
            createdAt: Date.now(),
            model: data.model,
            failovers: data.failovers,
          },
        ];
        setMessages(withReply);
        saveThread(threadId, withReply);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setError((err as Error).message || "The assistant is unavailable right now.");
        }
      } finally {
        setPending(false);
        abortRef.current = null;
        textareaRef.current?.focus();
      }
    },
    [messages, page, pending, threadId, context],
  );

  const handleCopyMessage = (id: string, content: string) => {
    navigator.clipboard.writeText(content);
    setCopiedId(id);
    toast.success("Guidance copied to clipboard");
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleClearThread = () => {
    setMessages([]);
    saveThread(threadId, []);
    toast.info("Conversation cleared");
  };

  return (
    <div className={cn("flex h-full min-h-0 flex-1 flex-col bg-card", className)}>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
        {messages.length === 0 && (
          <div className="mx-auto max-w-2xl py-3">
            <div className="mb-6 text-center">
              <div className="mx-auto mb-3 flex size-16 items-center justify-center rounded-2xl border border-border bg-background p-2">
                <img
                  src="/atlas/brain-atelier.jpg"
                  alt=""
                  className="engraving size-full object-contain"
                />
              </div>
              <h2 className="font-atlas text-2xl font-medium tracking-tight text-foreground sm:text-3xl">
                How can MedGuide help?
              </h2>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Ask about a case, evidence tier, or workflow. Omit identifying patient details.
              </p>
            </div>

            <div className={cn("grid gap-4", !compact && "sm:grid-cols-2")}>
              {CLINICAL_SUGGESTIONS.map((grp) => (
                <div key={grp.category} className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                    <grp.icon className="size-3.5" />
                    <span>{grp.category}</span>
                  </div>
                  <div className="space-y-1.5">
                    {grp.prompts.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => void send(p)}
                        className="w-full rounded-lg border border-border/80 bg-surface-subtle/60 px-3 py-2.5 text-left text-[13px] leading-snug text-foreground hover:border-primary/40 hover:bg-secondary/60 hover:text-primary"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="flex justify-end gap-2.5">
              <div className="max-w-[84%] space-y-1">
                <div className="rounded-xl rounded-tr-xs bg-primary px-4 py-2.5 text-sm leading-relaxed text-primary-foreground">
                  {m.content}
                </div>
                <div className="flex items-center justify-end gap-1.5 pr-1 text-[11px] text-muted-foreground tabular-nums">
                  <span>Clinician</span>
                  <span>·</span>
                  <span>
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
              </div>
              <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
                <User className="size-4" />
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex items-start gap-2.5">
              <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-subtle text-primary">
                <Stethoscope className="size-4" />
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">MedGuide AI</span>
                  <button
                    type="button"
                    onClick={() => handleCopyMessage(m.id, m.content)}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                    title="Copy guidance"
                  >
                    {copiedId === m.id ? (
                      <>
                        <Check className="size-3 text-success" />
                        <span className="text-success">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="size-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="rounded-xl rounded-tl-xs border border-border bg-surface-subtle/50 p-4">
                  <div className="prose prose-sm dark:prose-invert max-w-none overflow-x-auto break-words leading-relaxed text-foreground prose-headings:font-semibold prose-headings:text-foreground prose-p:my-2 prose-li:my-1 prose-code:text-primary prose-a:text-primary">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        p({ children }) {
                          return (
                            <p className="my-2 leading-relaxed">
                              {renderChatTextWithCitations(children)}
                            </p>
                          );
                        },
                        li({ children }) {
                          return <li className="my-1">{renderChatTextWithCitations(children)}</li>;
                        },
                      }}
                    >
                      {m.content}
                    </ReactMarkdown>
                  </div>
                </div>

                <div className="flex items-center justify-between px-1 text-[11px] text-muted-foreground">
                  <span>Verify AI responses against cited primary literature.</span>
                  {m.failovers && m.failovers > 0 ? (
                    <span className="rounded bg-warning/10 px-1.5 py-0.5 text-warning">
                      Failover ({m.failovers})
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          ),
        )}

        {pending && (
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-subtle text-primary">
              <Loader2 className="size-4 animate-spin" />
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-subtle/60 px-4 py-2.5 text-xs text-muted-foreground">
              <span>Synthesizing clinical guidance…</span>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="font-medium underline underline-offset-2"
            >
              Dismiss
            </button>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <div className="border-t border-border bg-background/70 p-3 sm:p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
          className="flex items-end gap-2 rounded-xl border border-input bg-card p-2 shadow-[0_1px_2px_rgba(17,24,28,0.03)] focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/15"
        >
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
            }}
            rows={compact ? 2 : 2}
            aria-label="Message MedGuide"
            placeholder="Ask MedGuide a clinical or platform question…"
            className="min-h-0 flex-1 resize-none bg-transparent px-2 py-1 text-sm text-foreground outline-none placeholder:text-muted-foreground/80"
          />

          <div className="flex shrink-0 items-center gap-1.5">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearThread}
                className="flex size-8.5 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                title="Clear conversation"
                aria-label="Clear conversation"
              >
                <RotateCcw className="size-3.5" />
              </button>
            )}

            {pending ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="flex size-8.5 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-muted"
                title="Stop generation"
                aria-label="Stop generation"
              >
                <Square className="size-3.5" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="flex size-8.5 items-center justify-center rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-35"
                title="Send message"
                aria-label="Send message"
              >
                <ArrowUp className="size-4" />
              </button>
            )}
          </div>
        </form>

        <div className="mt-2 flex items-center justify-between px-1 text-[11px] text-muted-foreground">
          <span>Educational guidance only. Stored locally in this browser.</span>
          <span className="hidden sm:inline">Enter to send · Shift+Enter for newline</span>
        </div>
      </div>
    </div>
  );
}

function renderChatTextWithCitations(children: React.ReactNode): React.ReactNode {
  if (typeof children === "string") {
    const parts = children.split(/(\[(?:pmid:\d+|fda:[\w-]+|epmc:[\w-]+)\])/gi);
    return parts.map((part, index) => {
      if (/^\[(pmid:\d+|fda:[\w-]+|epmc:[\w-]+)\]$/i.test(part)) {
        const { url, type } = getCitationUrl(part);
        const isFda = type === "fda";
        return (
          <a
            key={index}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              "mx-0.5 inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px] no-underline transition-colors",
              isFda
                ? "border-warning/30 bg-warning/10 text-warning hover:bg-warning/20"
                : "border-primary/25 bg-secondary text-primary hover:bg-secondary/80",
            )}
          >
            {part}
            <ExternalLink className="size-2.5 opacity-75" />
          </a>
        );
      }
      return part;
    });
  }
  if (Array.isArray(children)) {
    return children.map((c, idx) => (
      <span key={idx}>{typeof c === "string" ? renderChatTextWithCitations(c) : c}</span>
    ));
  }
  return children;
}
