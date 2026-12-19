import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useAuthState } from "react-firebase-hooks/auth";
import { History, Maximize2, MessageSquareText, Plus, Stethoscope, Trash2, X } from "lucide-react";

import { AssistantChat } from "@/components/assistant-chat";
import { consultRunStore } from "@/lib/consult-run-store";
import {
  createThread,
  deleteThread,
  listThreads,
  newId,
  useThreads,
} from "@/lib/assistant/threads";
import { auth } from "@/lib/firebase";
import { cn } from "@/lib/utils";

export function AssistantWidget() {
  const [user] = useAuthState(auth);
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [showList, setShowList] = useState(false);
  const { threads } = useThreads();
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const onAssistantPage = path.startsWith("/assistant");
  const run$ = useSyncExternalStore(
    consultRunStore.subscribe,
    consultRunStore.getSnapshot,
    consultRunStore.getServerSnapshot,
  );

  const activeContext = useMemo(() => {
    const parts: string[] = [];
    if (run$.question.trim()) parts.push(`Active case question: ${run$.question.trim()}`);
    if (run$.patient.medications) parts.push(`Meds: ${run$.patient.medications}`);
    if (run$.patient.allergies) parts.push(`Allergies: ${run$.patient.allergies}`);
    if (run$.result?.reasoning?.differentials?.length) {
      parts.push(
        `Top differentials: ${run$.result.reasoning.differentials
          .slice(0, 3)
          .map((d) => `${d.condition} (${d.likelihood}, ${d.entailment ?? "unverified"})`)
          .join("; ")}`,
      );
    }
    if (run$.result?.confidence?.band) {
      parts.push(`Confidence band: ${run$.result.confidence.band}`);
    }
    if (run$.result?.drugs?.length) {
      parts.push(`Drug findings count: ${run$.result.drugs.length}`);
    }
    return parts.join("\n").slice(0, 3200) || undefined;
  }, [run$.question, run$.patient, run$.result]);

  useEffect(() => {
    if (!open || activeId) return;
    const existing = listThreads()[0];
    setActiveId(existing ? existing.id : createThread().id);
  }, [open, activeId]);

  if (!user || onAssistantPage) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-primary/20 bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-primary hover:text-primary-foreground"
        aria-label="Ask MedGuide"
      >
        <MessageSquareText className="size-3.5" />
        <span className="hidden sm:inline">Ask MedGuide</span>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="assistant-panel translate-x-0 translate-y-0 flex flex-col gap-0 overflow-hidden border border-border p-0 shadow-2xl [&>button]:hidden"
      >
        <DialogTitle className="sr-only">Ask MedGuide</DialogTitle>

        <header className="flex items-center gap-2.5 border-b border-border bg-card px-3.5 py-3">
          <div className="hidden size-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary sm:flex">
            <Stethoscope className="size-4" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="text-xs font-semibold text-foreground">Ask MedGuide</p>
              {activeContext && (
                <span className="hidden rounded bg-success/10 px-1.5 py-0.5 text-[11px] font-medium text-success sm:inline">
                  Case linked
                </span>
              )}
            </div>
            <p className="truncate text-xs text-muted-foreground">
              {threads.find((t) => t.id === activeId)?.title ?? "Clinical guidance"}
            </p>
          </div>

          <IconBtn label="Conversation history" onClick={() => setShowList((v) => !v)}>
            <History className="size-3.5" />
          </IconBtn>
          <IconBtn
            label="New conversation"
            onClick={() => {
              const t = createThread(newId());
              setActiveId(t.id);
              setShowList(false);
            }}
          >
            <Plus className="size-3.5" />
          </IconBtn>
          <IconBtn
            label="Open full page"
            onClick={() => {
              setOpen(false);
              if (activeId)
                void navigate({ to: "/assistant/$threadId", params: { threadId: activeId } });
            }}
          >
            <Maximize2 className="size-3.5" />
          </IconBtn>
          <IconBtn label="Close assistant" onClick={() => setOpen(false)}>
            <X className="size-3.5" />
          </IconBtn>
        </header>

        {showList && (
          <div className="max-h-56 space-y-1 overflow-y-auto border-b border-border bg-surface-subtle/60 p-2">
            {threads.length === 0 && (
              <p className="px-4 py-3 text-center text-xs text-muted-foreground">
                No saved conversations yet.
              </p>
            )}
            {threads.map((t) => (
              <div
                key={t.id}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-2.5 py-2 transition-colors hover:bg-card",
                  t.id === activeId && "bg-card shadow-xs ring-1 ring-border",
                )}
              >
                <MessageSquareText className="size-3.5 shrink-0 text-primary" />
                <button
                  type="button"
                  onClick={() => {
                    setActiveId(t.id);
                    setShowList(false);
                  }}
                  className="min-w-0 flex-1 truncate text-left text-xs font-medium text-foreground"
                >
                  {t.title}
                </button>
                <Link
                  to="/assistant/$threadId"
                  params={{ threadId: t.id }}
                  onClick={() => setOpen(false)}
                  className="px-1.5 text-[11px] font-medium text-muted-foreground hover:text-primary"
                >
                  Open
                </Link>
                <button
                  type="button"
                  aria-label="Delete conversation"
                  onClick={() => {
                    deleteThread(t.id);
                    if (t.id === activeId) setActiveId(listThreads()[0]?.id ?? createThread().id);
                  }}
                  className="rounded p-1 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {activeId && (
          <AssistantChat key={activeId} threadId={activeId} context={activeContext} compact />
        )}
      </DialogContent>
    </Dialog>
  );
}

function IconBtn({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:border-primary/40 hover:bg-secondary/50 hover:text-foreground"
    >
      {children}
    </button>
  );
}
