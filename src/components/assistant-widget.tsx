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
    <>
      {!open && (
        <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 flex items-center">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="group flex items-center gap-2.5 rounded-xl border border-primary/35 bg-card/95 px-3.5 py-2.5 text-foreground shadow-lg backdrop-blur-xl transition-all hover:border-primary hover:shadow-xl active:scale-95 touch-manipulation cursor-pointer"
            aria-label="Open MedGuide Clinical Co-Pilot"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary ring-1 ring-primary/25">
              <Stethoscope className="h-4 w-4" />
            </div>

            <div className="text-left leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="font-display text-xs sm:text-sm font-semibold tracking-tight text-foreground group-hover:text-primary transition-colors">
                  Ask MedGuide
                </span>
                <span className="hidden sm:inline-flex rounded-md border border-primary/25 bg-primary/10 px-1.5 py-0.5 font-mono text-[0.58rem] font-medium text-primary">
                  Co-Pilot
                </span>
              </div>
              <p className="text-[0.65rem] text-muted-foreground">Clinical Decision Support</p>
            </div>
          </button>
        </div>
      )}

      {open && (
        <div className="fixed inset-x-0 bottom-0 z-50 flex h-[85vh] sm:h-[min(82vh,680px)] w-full sm:w-[460px] sm:max-w-[460px] sm:bottom-6 sm:right-6 sm:left-auto flex-col overflow-hidden border-t sm:border border-border/80 bg-background/95 shadow-2xl backdrop-blur-2xl rounded-t-2xl sm:rounded-2xl pb-[env(safe-area-inset-bottom)] animate-in zoom-in-95 fade-in-0 slide-in-from-bottom-6 duration-200">
          {/* Header */}
          <header className="flex items-center gap-2.5 border-b border-border/70 px-4 py-3 bg-card/70 backdrop-blur-md">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/20 to-primary/20 text-primary ring-1 ring-primary/30 shrink-0">
              <Stethoscope className="h-4 w-4" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="font-display font-bold text-xs text-foreground">Ask MedGuide</p>
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 border border-emerald-500/25 px-1.5 py-0.5 text-[0.6rem] font-mono text-emerald-600 dark:text-emerald-400">
                  Case Context
                </span>
              </div>
              <p className="truncate text-[0.68rem] text-muted-foreground">
                {threads.find((t) => t.id === activeId)?.title ?? "Clinical Guidance Session"}
              </p>
            </div>

            <IconBtn label="Conversation history" onClick={() => setShowList((v) => !v)}>
              <History className="h-3.5 w-3.5" />
            </IconBtn>
            <IconBtn
              label="New conversation"
              onClick={() => {
                const t = createThread(newId());
                setActiveId(t.id);
                setShowList(false);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
            </IconBtn>
            <IconBtn
              label="Open full page"
              onClick={() => {
                setOpen(false);
                if (activeId)
                  void navigate({ to: "/assistant/$threadId", params: { threadId: activeId } });
              }}
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </IconBtn>
            <IconBtn label="Close assistant" onClick={() => setOpen(false)}>
              <X className="h-3.5 w-3.5" />
            </IconBtn>
          </header>

          {/* Saved Discussions Dropdown */}
          {showList && (
            <div className="max-h-56 overflow-y-auto border-b border-border/70 bg-card/60 p-1.5 space-y-1">
              {threads.length === 0 && (
                <p className="px-4 py-3 text-xs text-muted-foreground text-center">
                  No saved conversations yet.
                </p>
              )}
              {threads.map((t) => (
                <div
                  key={t.id}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border border-transparent px-3 py-2 hover:bg-muted/50 transition-colors",
                    t.id === activeId && "bg-primary/10 border-primary/30",
                  )}
                >
                  <MessageSquareText className="h-3.5 w-3.5 text-primary/70 shrink-0" />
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
                    className="font-mono text-[0.6rem] uppercase tracking-wider text-muted-foreground hover:text-primary px-1"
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
                    className="text-muted-foreground hover:text-destructive p-1 rounded transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {activeId && (
            <AssistantChat key={activeId} threadId={activeId} context={activeContext} compact />
          )}
        </div>
      )}
    </>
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
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/60 text-muted-foreground transition-all hover:border-primary/40 hover:bg-muted/60 hover:text-foreground touch-manipulation active:scale-95 cursor-pointer"
    >
      {children}
    </button>
  );
}
