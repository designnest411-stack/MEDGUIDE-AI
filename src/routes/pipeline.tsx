import { createFileRoute, Link } from "@tanstack/react-router";
import { useSyncExternalStore, useMemo, useState } from "react";
import { query, orderBy } from "firebase/firestore";
import { useAuthState } from "react-firebase-hooks/auth";
import {
  Bot,
  Brain,
  CheckCircle2,
  Cpu,
  ExternalLink,
  FileText,
  GitBranch,
  Image as ImageIcon,
  Library,
  Microscope,
  Pill,
  ScanEye,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Target,
} from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { GlassCard } from "@/components/medical-ui";
import { Button } from "@/components/ui/button";
import { CircularAgentFlow } from "@/components/pipeline/circular-agent-flow";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { consultRunStore } from "@/lib/consult-run-store";
import {
  AGENTS,
  type AgentId,
  type AgentMeta,
  type AgentStatus,
  type ConsultationResult,
} from "@/lib/agents/types";
import { getCollections, useTypedCollection, type ConsultationRecord } from "@/lib/db";
import { auth } from "@/lib/firebase";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/pipeline")({
  head: () => ({
    meta: [
      { title: "Agent Activity : MEDGUIDE AI" },
      {
        name: "description",
        content: "Operational multi-agent clinical DAG, execution telemetry, and safety auditing.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Agent activity" subtitle="Pipeline monitoring">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Pipeline telemetry error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to load agent pipeline telemetry."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry pipeline
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: PipelinePage,
});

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

const AGENT_ENGINE_SPECS: Record<
  AgentId,
  { engine: string; source: string; moduleRoute?: string }
> = {
  planner: {
    engine: "Clinical Task Router & Decomposition Engine",
    source: "Clinical intake protocol & missing-parameter heuristics",
    moduleRoute: "/consultation",
  },
  retrieval: {
    engine: "Hybrid PubMed (efetch) + Europe PMC + Trials + RRF",
    source: "Full structured abstracts, open-access full text, retraction filtering",
    moduleRoute: "/literature",
  },
  "knowledge-graph": {
    engine: "Relational Biomedical Graph Traversal Engine",
    source: "Disease-symptom-drug relational pathways",
    moduleRoute: "/graph",
  },
  "clinical-reasoning": {
    engine: "Zod-Validated Clinical Synthesis Engine",
    source: "Abstract-grounded differentials with abstention on missing evidence",
    moduleRoute: "/consultation",
  },
  "drug-intelligence": {
    engine: "RxNorm, DailyMed SPL & openFDA Reconciliation Engine",
    source: "RxCUI normalization, active ingredients, SPL warnings, allergy & organ rules",
    moduleRoute: "/drugs",
  },
  "medical-image": {
    engine: "ONNX Runtime Web Deep Learning Inference",
    source: "DenseNet-121 chest radiograph classifier with CAM heatmaps",
    moduleRoute: "/imaging",
  },
  "case-similarity": {
    engine: "Biomedical Reference Case Matcher",
    source: "Curated reference teaching vignettes",
    moduleRoute: "/cases",
  },
  safety: {
    engine: "Independent Claim-Entailment & Safety Verifier",
    source: "Citation ID validation, abstract entailment check, allergy/contraindication flags",
    moduleRoute: "/explainability",
  },
  explainability: {
    engine: "Deterministic Provenance & Decision Trace Builder",
    source: "Causal audit trail derived directly from verified state (0 post-audit drift)",
    moduleRoute: "/explainability",
  },
  confidence: {
    engine: "Multi-Signal Confidence Calibration Engine",
    source: "Retrieval tier quality, abstract entailment ratio, and abstention gating",
    moduleRoute: "/dashboard",
  },
  research: {
    engine: "Standalone Benchmark Evaluation Suite (/research)",
    source: "Runs offline on /research; not executed inside live consultations",
    moduleRoute: "/research",
  },
  report: {
    engine: "Deterministic Clinical Report Serializer",
    source: "Renders structured Markdown/PDF report from verified state (0 ghost citations)",
    moduleRoute: "/reports",
  },
};

function PipelinePage() {
  const [user] = useAuthState(auth);
  const cols = user ? getCollections(user.uid) : null;
  const [consultations] = useTypedCollection<ConsultationRecord>(
    cols ? query(cols.consultations, orderBy("createdAt", "desc")) : null,
  );

  const run$ = useSyncExternalStore(
    consultRunStore.subscribe,
    consultRunStore.getSnapshot,
    consultRunStore.getServerSnapshot,
  );

  const { running, statuses, result: liveResult } = run$;
  const [selectedConsultationId, setSelectedConsultationId] = useState<string>("latest");
  const [inspectedAgent, setInspectedAgent] = useState<AgentMeta | null>(null);

  const activeConsultation = useMemo(() => {
    if (running && liveResult) {
      return {
        id: "live-running",
        question: liveResult.question || "Active real-time consultation",
        result: liveResult as ConsultationResult,
        createdAt: Date.now(),
        isLive: true,
      };
    }
    if (liveResult && Object.keys(liveResult).length > 0 && liveResult.reasoning) {
      return {
        id: "live-recent",
        question: liveResult.question || "Latest real-time consultation",
        result: liveResult as ConsultationResult,
        createdAt: Date.now(),
        isLive: true,
      };
    }
    if (consultations && consultations.length > 0) {
      if (selectedConsultationId === "standby") return null;
      if (selectedConsultationId === "latest" || !selectedConsultationId) {
        return { ...consultations[0]!, isLive: false };
      }
      const match = consultations.find((c) => c.id === selectedConsultationId);
      return match ? { ...match, isLive: false } : { ...consultations[0]!, isLive: false };
    }
    return null;
  }, [consultations, selectedConsultationId, running, liveResult]);

  const activeResult: ConsultationResult | null = activeConsultation?.result ?? null;

  const getRealAgentSummary = (id: AgentId): { status: AgentStatus; summary: string } => {
    if (running) {
      const st = statuses[id];
      if (st) {
        return {
          status: st.status,
          summary: st.summary || (st.status === "running" ? "Executing live…" : "Completed."),
        };
      }
      return { status: "idle", summary: "Queued in execution sequence" };
    }

    if (!activeResult) {
      const meta = AGENTS.find((a) => a.id === id);
      return {
        status: "idle",
        summary: meta?.description || "Standing ready for incoming clinical cases.",
      };
    }

    if (id === "research") {
      return {
        status: "skipped",
        summary: "Offline evaluation suite on /research (not executed during live consultations).",
      };
    }

    const recordedTrace = activeResult.traces?.find((t) => t.agent === id);
    if (recordedTrace && recordedTrace.summary) {
      return { status: recordedTrace.status, summary: recordedTrace.summary };
    }

    switch (id) {
      case "planner":
        return {
          status: "done",
          summary: activeResult.plan?.followUpQuestions?.length
            ? `Structured question and generated ${activeResult.plan.followUpQuestions.length} follow-up clarifications.`
            : "Formulated clinical search queries and parameter triage.",
        };
      case "retrieval":
        return {
          status: "done",
          summary: activeResult.evidence?.length
            ? `Retrieved and verified ${activeResult.evidence.length} citations via PubMed/Europe PMC.`
            : "Queried PubMed, Europe PMC, and clinical trials.",
        };
      case "knowledge-graph":
        return {
          status: "done",
          summary: activeResult.graph?.nodes?.length
            ? `Traversed ${activeResult.graph.nodes.length} nodes and mapped disease-symptom-drug pathways.`
            : "Walked relational ontology graph for etiology associations.",
        };
      case "clinical-reasoning":
        return {
          status: "done",
          summary: activeResult.reasoning?.differentials?.length
            ? `Synthesized ranked differential: 1. ${activeResult.reasoning.differentials[0]?.condition || "Primary"} (${activeResult.reasoning.differentials[0]?.likelihood || "high"}).`
            : "Synthesis abstained or no differentials generated.",
        };
      case "drug-intelligence":
        return {
          status: activeResult.drugs?.length ? "done" : "skipped",
          summary: activeResult.drugs?.length
            ? `Screened ${activeResult.drugs.length} safety finding(s) via RxNorm, DailyMed & openFDA.`
            : "No active medications or allergies supplied.",
        };
      case "medical-image":
        return {
          status: activeResult.imaging ? "done" : "skipped",
          summary: activeResult.imaging?.findings?.[0]
            ? `Imaging: ${activeResult.imaging.findings[0].label} (${Math.round((activeResult.imaging.findings[0].probability || 0) * 100)}% score).`
            : "No chest X-ray supplied.",
        };
      case "case-similarity":
        return {
          status: activeResult.cases?.length ? "done" : "skipped",
          summary: activeResult.cases?.length
            ? `Matched ${activeResult.cases.length} comparable clinical vignettes.`
            : "No comparable vignettes matched above threshold.",
        };
      case "safety":
        return {
          status: "done",
          summary: activeResult.safety?.flags?.length
            ? `Flagged ${activeResult.safety.flags.length} verification alerts: ${activeResult.safety.verdict || "Audited"}.`
            : `Verifier confirmed: ${activeResult.safety?.verdict || "Verification complete"}.`,
        };
      case "explainability":
        return {
          status: "done",
          summary: activeResult.explain?.supporting?.length
            ? `Derived ${activeResult.explain.supporting.length} grounded claims deterministically.`
            : "Exposed deterministic audit trail.",
        };
      case "confidence":
        return {
          status: "done",
          summary: activeResult.confidence?.band
            ? `Confidence band: ${activeResult.confidence.band} based on retrieval & entailment signals.`
            : "Computed qualitative confidence calibration.",
        };
      case "report":
        return {
          status: "done",
          summary: activeResult.reportMarkdown
            ? "Rendered deterministic Markdown/PDF report from verified output."
            : "Assembled structured consultation summary.",
        };
      default:
        return { status: "skipped", summary: "Module inactive." };
    }
  };

  return (
    <AppShell
      title="Agent activity"
      subtitle="Trace the adaptive parallel DAG and inspect each agent’s verification payload."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {activeConsultation?.id && activeConsultation.id !== "live-running" && (
            <Button asChild size="sm" variant="outline">
              <Link to="/explainability" search={{ id: activeConsultation.id }}>
                <ScanEye className="size-3.5" /> Evidence audit
              </Link>
            </Button>
          )}
          <Button asChild size="sm">
            <Link to="/consultation">
              <Stethoscope className="size-3.5" /> New consultation
            </Link>
          </Button>
        </div>
      }
      wide
    >
      <div className="space-y-5">
        {/* Telemetry Summary Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {(
            [
              [Bot, "Total agents", AGENTS.length],
              [Library, "Sources cited", activeResult?.evidence?.length ?? "0"],
              [ShieldAlert, "Safety flags", activeResult?.safety?.flags?.length ?? "0"],
              [Sparkles, "Confidence band", activeResult?.confidence?.band ?? "Standby"],
            ] as const
          ).map(([Icon, label, value]) => (
            <div
              key={label}
              className="rounded-xl border border-border bg-card p-4 shadow-[0_1px_2px_rgba(17,24,28,0.03)]"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{label}</span>
                <Icon className="size-4 text-primary" />
              </div>
              <p className="mt-2 font-atlas text-2xl font-medium tabular-nums text-foreground">
                {value}
              </p>
            </div>
          ))}
        </div>

        {/* Active Case Context Bar */}
        <GlassCard className="p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium",
                    running
                      ? "border-primary/35 bg-secondary text-primary"
                      : activeResult
                        ? "border-success/30 bg-success/10 text-success"
                        : "border-border bg-muted text-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "size-1.5 rounded-full",
                      running
                        ? "animate-pulse bg-primary"
                        : activeResult
                          ? "bg-success"
                          : "bg-muted-foreground",
                    )}
                  />
                  {running ? "Running" : activeResult ? "Recorded case" : "Standby"}
                </span>
                {activeConsultation?.createdAt && (
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    {new Date(activeConsultation.createdAt).toLocaleString()}
                  </span>
                )}
              </div>
              <p className="truncate text-sm font-medium text-foreground">
                {activeConsultation?.question || "Start a consultation or select a saved case."}
              </p>
            </div>

            {consultations && consultations.length > 0 && !running && (
              <div className="flex shrink-0 items-center gap-2">
                <div className="w-full sm:w-[270px]">
                  <Select
                    value={selectedConsultationId}
                    onValueChange={(val) => setSelectedConsultationId(val)}
                  >
                    <SelectTrigger aria-label="Select consultation" className="h-8.5 text-xs">
                      <SelectValue placeholder="Select case…" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="latest">Latest consultation</SelectItem>
                      <SelectItem value="standby">No case selected</SelectItem>
                      {consultations.map((c, i) => (
                        <SelectItem key={c.id} value={c.id!}>
                          #{i + 1} {c.question.replace(/^["“”']+|["“”']+$/g, "").slice(0, 34)}…
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
          </div>
        </GlassCard>

        {/* Structured 4-Stage DAG Visualizer */}
        <CircularAgentFlow
          onSelectAgent={setInspectedAgent}
          getAgentSummary={getRealAgentSummary}
          isRunning={running}
          selectedCaseQuestion={activeConsultation?.question}
        />

        {(!consultations || consultations.length === 0) && !running && (
          <div className="rounded-xl border border-primary/20 bg-secondary/45 p-6 text-center">
            <h3 className="font-atlas text-xl font-medium text-foreground">
              Ready for clinical intake
            </h3>
            <p className="mx-auto mt-1.5 max-w-lg text-sm text-muted-foreground">
              Run a consultation in Case workbench to watch all 11 live stages stream in real time.
            </p>
            <Button asChild size="sm" className="mt-4">
              <Link to="/consultation">
                <Stethoscope className="size-4" /> Start consultation
              </Link>
            </Button>
          </div>
        )}

        {inspectedAgent && (
          <Dialog open={!!inspectedAgent} onOpenChange={(open) => !open && setInspectedAgent(null)}>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <div className="mb-1 flex items-center gap-2.5">
                  <div className="flex size-8 items-center justify-center rounded-lg bg-secondary text-primary">
                    {(() => {
                      const Icon = AGENT_ICONS[inspectedAgent.id] || Brain;
                      return <Icon className="size-4" />;
                    })()}
                  </div>
                  <DialogTitle className="text-base font-semibold">
                    {inspectedAgent.name}
                  </DialogTitle>
                </div>
                <DialogDescription className="text-xs">
                  {inspectedAgent.description}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3.5 pt-1">
                <div className="space-y-1 rounded-xl bg-surface-subtle/70 p-3.5">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Biomedical engine & protocol
                  </p>
                  <p className="text-sm font-semibold text-foreground">
                    {AGENT_ENGINE_SPECS[inspectedAgent.id]?.engine}
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {AGENT_ENGINE_SPECS[inspectedAgent.id]?.source}
                  </p>
                </div>

                <div className="space-y-1 rounded-xl border border-primary/20 bg-secondary/45 p-3.5">
                  <p className="text-[11px] font-semibold text-primary">Case output payload</p>
                  <p className="text-xs leading-relaxed text-foreground">
                    {getRealAgentSummary(inspectedAgent.id).summary}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-muted-foreground">
                    Deterministic guardrails active
                  </span>
                  {AGENT_ENGINE_SPECS[inspectedAgent.id]?.moduleRoute && (
                    <Button asChild size="sm" variant="outline">
                      <Link to={AGENT_ENGINE_SPECS[inspectedAgent.id]!.moduleRoute!}>
                        Open module <ExternalLink className="size-3.5" />
                      </Link>
                    </Button>
                  )}
                </div>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>
    </AppShell>
  );
}
