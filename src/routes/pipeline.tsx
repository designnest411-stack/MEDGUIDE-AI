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

export const Route = createFileRoute("/pipeline")({
  head: () => ({
    meta: [
      { title: "Agent Pipeline : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Operational multi-agent consensus, execution telemetry, and clinical safety auditing.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Agent Pipeline" subtitle="Pipeline monitoring">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Pipeline Telemetry Error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to load agent pipeline telemetry."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry Pipeline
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

  // Determine active consultation data to display
  const activeConsultation = useMemo(() => {
    // 1. Live active consultation run
    if (running && liveResult) {
      return {
        id: "live-running",
        question: liveResult.question || "Active Real-Time Consultation",
        result: liveResult as ConsultationResult,
        createdAt: Date.now(),
        isLive: true,
      };
    }
    // 2. Freshly completed in-memory run (persists even right after completion)
    if (liveResult && Object.keys(liveResult).length > 0 && liveResult.reasoning) {
      return {
        id: "live-recent",
        question: liveResult.question || "Latest Real-Time Consultation",
        result: liveResult as ConsultationResult,
        createdAt: Date.now(),
        isLive: true,
      };
    }
    // 3. User workspace stored consultations
    if (consultations && consultations.length > 0) {
      if (selectedConsultationId === "standby") {
        return null;
      }
      if (selectedConsultationId === "latest" || !selectedConsultationId) {
        return { ...consultations[0]!, isLive: false };
      }
      const match = consultations.find((c) => c.id === selectedConsultationId);
      return match ? { ...match, isLive: false } : { ...consultations[0]!, isLive: false };
    }
    return null;
  }, [consultations, selectedConsultationId, running, liveResult]);

  const activeResult: ConsultationResult | null = activeConsultation?.result ?? null;

  // Real summary output per agent (clean idle role description when in standby)
  const getRealAgentSummary = (id: AgentId): { status: AgentStatus; summary: string } => {
    if (running) {
      const st = statuses[id];
      if (st) {
        return {
          status: st.status,
          summary:
            st.summary || (st.status === "running" ? "Executing live..." : "Completed execution."),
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
      return {
        status: recordedTrace.status,
        summary: recordedTrace.summary,
      };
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
            ? `Traversed ${activeResult.graph.nodes.length} nodes and mapped relational disease-symptom-drug pathways.`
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
            ? `Screened ${activeResult.drugs.length} safety finding(s) via RxNorm, DailyMed SPL & openFDA.`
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
            ? `Confidence band: ${activeResult.confidence.band.toUpperCase()} based on retrieval & entailment signals.`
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
      title="Agent Pipeline"
      subtitle="Operational multi-agent consensus, execution telemetry, and clinical safety auditing"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {activeConsultation?.id && activeConsultation.id !== "live-running" && (
            <Button asChild size="sm" variant="outline" className="text-xs gap-1.5">
              <Link to="/explainability" search={{ id: activeConsultation.id }}>
                <ScanEye className="h-3.5 w-3.5" /> Explainability Trace
              </Link>
            </Button>
          )}

          <Button asChild size="sm" className="text-xs gap-1.5 shadow-sm">
            <Link to="/consultation">
              <Stethoscope className="h-3.5 w-3.5" /> New Consultation
            </Link>
          </Button>
        </div>
      }
      wide
    >
      <div className="space-y-5 max-w-6xl mx-auto">
        {/* Architecture Telemetry Highlights */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-border/70 bg-card/60 p-4 shadow-sm backdrop-blur-md space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-[0.68rem] font-semibold uppercase tracking-wider">
                Agents Fleet
              </span>
              <Bot className="h-4 w-4 text-primary" />
            </div>
            <p className="font-display text-xl font-bold text-foreground">
              12 <span className="text-xs font-normal text-muted-foreground">Autonomous</span>
            </p>
            <p className="text-[0.68rem] text-primary font-medium">Consensus Architecture</p>
          </div>

          <div className="rounded-2xl border border-border/70 bg-card/60 p-4 shadow-sm backdrop-blur-md space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-[0.68rem] font-semibold uppercase tracking-wider">
                Evidence Grounding
              </span>
              <Library className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="font-display text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {activeResult?.evidence?.length
                ? `${activeResult.evidence.length} Citations`
                : "Standby"}
            </p>
            <p className="text-[0.68rem] text-muted-foreground">
              {activeResult ? "PubMed E-utilities" : "PubMed & WHO Ready"}
            </p>
          </div>

          <div className="rounded-2xl border border-border/70 bg-card/60 p-4 shadow-sm backdrop-blur-md space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-[0.68rem] font-semibold uppercase tracking-wider">
                Safety Interceptor
              </span>
              <ShieldAlert className="h-4 w-4 text-rose-500" />
            </div>
            <p className="font-display text-xl font-bold text-foreground">
              {activeResult?.safety?.flags?.length
                ? `${activeResult.safety.flags.length} Flag(s)`
                : "Active Guardrail"}
            </p>
            <p className="text-[0.68rem] text-emerald-600 dark:text-emerald-400 font-medium">
              {activeResult ? "Deterministic Safety Audit" : "Deterministic Guardrail"}
            </p>
          </div>

          <div className="rounded-2xl border border-border/70 bg-card/60 p-4 shadow-sm backdrop-blur-md space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-[0.68rem] font-semibold uppercase tracking-wider">
                Confidence Band
              </span>
              <Sparkles className="h-4 w-4 text-sky-500" />
            </div>
            <p className="font-display text-xl font-bold text-sky-600 dark:text-sky-400">
              {activeResult?.confidence?.band
                ? activeResult.confidence.band.toUpperCase()
                : "STANDBY"}
            </p>
            <p className="text-[0.68rem] text-muted-foreground">
              {activeResult ? "Multi-Signal Agreement" : "Calibrated on Run"}
            </p>
          </div>
        </div>

        {/* Real Consultation Context Bar */}
        <GlassCard className="p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-0.5 text-xs font-semibold ${
                    running
                      ? "bg-primary/10 text-primary border border-primary/30"
                      : activeResult
                        ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
                        : "bg-muted text-muted-foreground border border-border/60"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-sm ${
                      running
                        ? "bg-primary animate-pulse"
                        : activeResult
                          ? "bg-emerald-500"
                          : "bg-primary/80"
                    }`}
                  />
                  {running
                    ? "Live Pipeline Execution Active"
                    : activeResult
                      ? "Audited Real Case Telemetry"
                      : "Idle Standby · Ready for Clinical Intake"}
                </span>

                {activeConsultation?.createdAt && (
                  <span className="text-xs text-muted-foreground font-mono">
                    {new Date(activeConsultation.createdAt).toLocaleString()}
                  </span>
                )}
              </div>

              <p className="text-sm font-semibold text-foreground line-clamp-1">
                {activeConsultation?.question ||
                  "Pipeline idle on standby. Launch a consultation to execute the adaptive clinical DAG in real time, or select a past case."}
              </p>
            </div>

            {/* Case Selector Dropdown if saved consultations exist */}
            {consultations && consultations.length > 0 && !running && (
              <div className="flex items-center gap-2 shrink-0">
                <div className="w-full sm:w-[280px]">
                  <Select
                    value={selectedConsultationId}
                    onValueChange={(val) => setSelectedConsultationId(val)}
                  >
                    <SelectTrigger className="h-8 text-xs bg-card/60">
                      <SelectValue placeholder="Telemetry Case..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="latest">Latest Clinical Run (Active)</SelectItem>
                      <SelectItem value="standby">All Modules Standby (Clean)</SelectItem>
                      {consultations.map((c, i) => (
                        <SelectItem key={c.id} value={c.id!}>
                          #{i + 1} {c.question.replace(/^["“”']+|["“”']+$/g, "").slice(0, 32)}...
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {selectedConsultationId !== "latest" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setSelectedConsultationId("latest")}
                    className="h-8 text-xs text-muted-foreground hover:text-foreground"
                    title="Reset to latest case"
                  >
                    Latest
                  </Button>
                )}
              </div>
            )}
          </div>
        </GlassCard>

        {/* Consensus Orbit Architecture (Dedicated Hero Visualization) */}
        <CircularAgentFlow
          onSelectAgent={setInspectedAgent}
          getAgentSummary={getRealAgentSummary}
          isRunning={running}
          selectedCaseQuestion={activeConsultation?.question}
        />

        {/* Empty state prompt if zero consultations exist yet */}
        {(!consultations || consultations.length === 0) && !running && (
          <div className="rounded-2xl border border-primary/20 bg-primary/5 p-6 text-center space-y-3">
            <h3 className="font-display text-base font-bold text-foreground">
              Ready for Real Clinical Intake
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-xl mx-auto">
              No consultations have been run yet in your encrypted workspace. Enter a patient
              clinical case to run the adaptive clinical DAG in real time.
            </p>
            <Button asChild size="sm" className="gap-2">
              <Link to="/consultation">
                <Stethoscope className="h-4 w-4" /> Start Real Consultation
              </Link>
            </Button>
          </div>
        )}

        {/* Detailed Agent Specification & Telemetry Inspector Dialog */}
        {inspectedAgent && (
          <Dialog open={!!inspectedAgent} onOpenChange={(open) => !open && setInspectedAgent(null)}>
            <DialogContent className="max-w-xl">
              <DialogHeader>
                <div className="flex items-center gap-2.5 mb-1">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
                    {(() => {
                      const Icon = AGENT_ICONS[inspectedAgent.id] || Brain;
                      return <Icon className="h-4 w-4" />;
                    })()}
                  </div>
                  <DialogTitle className="font-display text-base font-bold">
                    {inspectedAgent.name}
                  </DialogTitle>
                </div>
                <DialogDescription className="text-xs">
                  {inspectedAgent.description}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 pt-2">
                <div className="rounded-xl border border-border/70 bg-card/60 p-3.5 space-y-2">
                  <p className="font-mono text-[0.65rem] uppercase tracking-wider text-muted-foreground">
                    Biomedical Engine & Protocols
                  </p>
                  <p className="text-xs font-semibold text-foreground">
                    {AGENT_ENGINE_SPECS[inspectedAgent.id]?.engine ||
                      "Clinical Intelligence Engine"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {AGENT_ENGINE_SPECS[inspectedAgent.id]?.source ||
                      "Medical decision support protocol"}
                  </p>
                </div>

                <div className="rounded-xl border border-primary/20 bg-primary/5 p-3.5 space-y-1.5">
                  <p className="font-mono text-[0.65rem] uppercase tracking-wider text-primary font-bold">
                    Case Output Payload
                  </p>
                  <p className="text-xs text-foreground leading-relaxed">
                    {getRealAgentSummary(inspectedAgent.id).summary}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <span className="text-[0.65rem] text-muted-foreground font-mono">
                    Deterministic Guardrails Active
                  </span>

                  {AGENT_ENGINE_SPECS[inspectedAgent.id]?.moduleRoute && (
                    <Button asChild size="sm" variant="outline" className="text-xs gap-1.5">
                      <Link to={AGENT_ENGINE_SPECS[inspectedAgent.id]!.moduleRoute!}>
                        Open Module <ExternalLink className="h-3 w-3" />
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
