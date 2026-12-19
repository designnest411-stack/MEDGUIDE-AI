import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  CheckCircle2,
  CircleDashed,
  Cpu,
  FileText,
  GitBranch,
  Image as ImageIcon,
  Library,
  Loader2,
  Microscope,
  MinusCircle,
  Pill,
  ScanEye,
  ShieldAlert,
  Target,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AGENTS, type AgentId, type AgentMeta, type AgentStatus } from "@/lib/agents/types";
import { cn } from "@/lib/utils";

interface CircularAgentFlowProps {
  onSelectAgent: (meta: AgentMeta) => void;
  getAgentSummary: (id: AgentId) => { status: AgentStatus; summary: string };
  isRunning: boolean;
  selectedCaseQuestion?: string | undefined;
}

const AGENT_ICONS: Record<AgentId, React.ComponentType<{ className?: string }>> = {
  planner: Target,
  retrieval: Library,
  "knowledge-graph": GitBranch,
  "clinical-reasoning": Brain,
  "drug-intelligence": Pill,
  "medical-image": ImageIcon,
  "case-similarity": Microscope,
  safety: ShieldAlert,
  explainability: ScanEye,
  confidence: CheckCircle2,
  research: Cpu,
  report: FileText,
};

const DAG_STAGES: Array<{
  id: string;
  step: string;
  title: string;
  subtitle: string;
  agents: AgentId[];
}> = [
  {
    id: "intake",
    step: "Stage 1",
    title: "Intake & routing",
    subtitle: "Query decomposition and missing-data checks",
    agents: ["planner"],
  },
  {
    id: "branches",
    step: "Stage 2",
    title: "Parallel evidence & context",
    subtitle: "Concurrent biomedical lookup and reconciliation",
    agents: [
      "retrieval",
      "drug-intelligence",
      "knowledge-graph",
      "case-similarity",
      "medical-image",
    ],
  },
  {
    id: "synthesis",
    step: "Stage 3",
    title: "Synthesis & safety audit",
    subtitle: "Abstract-grounded differentials and entailment verification",
    agents: ["clinical-reasoning", "safety"],
  },
  {
    id: "delivery",
    step: "Stage 4",
    title: "Calibration & output",
    subtitle: "Deterministic audit trace, confidence band and report",
    agents: ["explainability", "confidence", "report"],
  },
];

const STATUS_META: Record<
  AgentStatus,
  {
    label: string;
    badgeCls: string;
    cardCls: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  idle: {
    label: "Standby",
    badgeCls: "border-border bg-muted text-muted-foreground",
    cardCls: "border-border bg-card hover:border-primary/40",
    icon: CircleDashed,
  },
  running: {
    label: "Running",
    badgeCls: "border-primary/35 bg-secondary text-primary",
    cardCls: "border-primary bg-secondary/50 ring-1 ring-primary/20",
    icon: Loader2,
  },
  done: {
    label: "Verified",
    badgeCls: "border-success/30 bg-success/10 text-success",
    cardCls: "border-success/25 bg-card hover:border-primary/45",
    icon: CheckCircle2,
  },
  skipped: {
    label: "Skipped",
    badgeCls: "border-border bg-muted/60 text-muted-foreground",
    cardCls: "border-border/70 bg-surface-subtle/50 hover:border-border",
    icon: MinusCircle,
  },
  error: {
    label: "Attention",
    badgeCls: "border-destructive/35 bg-destructive/10 text-destructive",
    cardCls: "border-destructive/40 bg-destructive/[0.04]",
    icon: AlertTriangle,
  },
};

export function CircularAgentFlow({
  onSelectAgent,
  getAgentSummary,
  isRunning,
}: CircularAgentFlowProps) {
  const [focusedId, setFocusedId] = useState<AgentId>("planner");
  const focusedMeta = useMemo(
    () => AGENTS.find((a) => a.id === focusedId) ?? AGENTS[0]!,
    [focusedId],
  );
  const focusedSummary = getAgentSummary(focusedId);
  const researchMeta = useMemo(() => AGENTS.find((a) => a.id === "research")!, []);
  const researchSummary = getAgentSummary("research");

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-5 shadow-[0_1px_2px_rgba(17,24,28,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "size-2 rounded-full",
                  isRunning ? "animate-pulse bg-primary" : "bg-success",
                )}
              />
              <h2 className="text-[15px] font-semibold text-foreground">
                Adaptive parallel clinical DAG
              </h2>
              <Badge variant="secondary" className="text-[11px]">
                11 live stages
              </Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Select any agent station to inspect its clinical engine, source scope and case output.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-success" /> Verified
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-primary" /> Active
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-muted-foreground/40" /> Skipped / Standby
            </span>
          </div>
        </div>

        {/* 4-Stage Structured Clinical DAG */}
        <div className="mt-5 grid gap-4 lg:grid-cols-4">
          {DAG_STAGES.map((stage, stageIdx) => (
            <div
              key={stage.id}
              className="relative flex flex-col rounded-xl border border-border/80 bg-surface-subtle/50 p-3.5"
            >
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-[11px] font-medium text-primary">{stage.step}</p>
                  <h3 className="mt-0.5 text-sm font-semibold text-foreground">{stage.title}</h3>
                  <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
                    {stage.subtitle}
                  </p>
                </div>
                {stageIdx < DAG_STAGES.length - 1 && (
                  <ArrowRight className="mt-1 hidden size-4 shrink-0 text-muted-foreground/50 lg:block" />
                )}
              </div>

              <div className="flex flex-1 flex-col gap-2">
                {stage.agents.map((agentId) => {
                  const meta = AGENTS.find((a) => a.id === agentId)!;
                  const Icon = AGENT_ICONS[agentId];
                  const { status, summary } = getAgentSummary(agentId);
                  const st = STATUS_META[status];
                  const StatusIcon = st.icon;
                  const isFocused = focusedId === agentId;

                  return (
                    <button
                      key={agentId}
                      type="button"
                      onMouseEnter={() => setFocusedId(agentId)}
                      onFocus={() => setFocusedId(agentId)}
                      onClick={() => {
                        setFocusedId(agentId);
                        onSelectAgent(meta);
                      }}
                      className={cn(
                        "group flex w-full flex-col rounded-lg border p-3 text-left transition-[border-color,background-color,box-shadow] duration-150",
                        st.cardCls,
                        isFocused && "border-primary/60 shadow-xs",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-secondary text-primary">
                            <Icon className="size-3.5" />
                          </span>
                          <span className="truncate text-[13px] font-semibold text-foreground group-hover:text-primary">
                            {meta.short}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium",
                            st.badgeCls,
                          )}
                        >
                          <StatusIcon
                            className={cn("size-3", status === "running" && "animate-spin")}
                          />
                          {st.label}
                        </span>
                      </div>
                      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {summary}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Standalone Offline Research Module Notice + Focused Agent Inspector Bar */}
        <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-border bg-surface-subtle/60 p-4 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">Selected agent</span>
                <span className="text-sm font-semibold text-foreground">{focusedMeta.name}</span>
                <Badge
                  variant="outline"
                  className={cn("text-[11px]", STATUS_META[focusedSummary.status].badgeCls)}
                >
                  {STATUS_META[focusedSummary.status].label}
                </Badge>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {focusedSummary.summary}
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onSelectAgent(focusedMeta)}
              className="shrink-0"
            >
              Inspect details
            </Button>
          </div>

          <button
            type="button"
            onClick={() => onSelectAgent(researchMeta)}
            className="flex items-start gap-3 rounded-xl border border-dashed border-border bg-card p-4 text-left hover:border-primary/40 hover:bg-surface-subtle/40"
          >
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <Cpu className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  Offline research suite
                </span>
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  Standalone
                </span>
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                {researchSummary.summary}
              </p>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
