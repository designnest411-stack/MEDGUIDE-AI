import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { query, orderBy, limit } from "firebase/firestore";
import { useAuthState } from "react-firebase-hooks/auth";
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  FileText,
  GitBranch,
  HeartPulse,
  Loader2,
  Microscope,
  Pill,
  Save,
  Send,
  SlidersHorizontal,
  Stethoscope,
  StopCircle,
  User,
} from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import {
  AgentPill,
  ConfidenceBadge,
  EvidenceItem,
  GlassCard,
  GroundingBadge,
  SectionTitle,
} from "@/components/medical-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardContent, CardHeader } from "@/components/ui/card";
import { FormArea, FormField } from "@/components/form-fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  getCollections,
  useTypedCollection,
  type ClinicianReview,
  type ImagingRecord,
  type PatientRecord,
} from "@/lib/db";
import { auth } from "@/lib/firebase";
import { consultRunStore, emptyPatientDraft } from "@/lib/consult-run-store";
import { type AgentId, type ConsultationInput, type ConsultationResult } from "@/lib/agents/types";

export const Route = createFileRoute("/consultation")({
  head: () => ({
    meta: [
      { title: "AI Consultation : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Run a multi-agent clinical consultation: structured intake, retrieved evidence, differentials, drug safety and explainable confidence.",
      },
      { property: "og:title", content: "AI Consultation : MEDGUIDE AI" },
      {
        property: "og:description",
        content:
          "Evidence-based clinical assistant with follow-up questioning and full reasoning traces.",
      },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): { patient?: string } =>
    typeof search["patient"] === "string" ? { patient: search["patient"] as string } : {},
  errorComponent: ({ error, reset }) => (
    <AppShell title="AI Consultation" subtitle="Multi-agent clinical decision support">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Consultation Pipeline Error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to initialize consultation session."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Restart Consultation
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: Consultation,
});

function Consultation() {
  const navigate = useNavigate();
  const run$ = useSyncExternalStore(
    consultRunStore.subscribe,
    consultRunStore.getSnapshot,
    consultRunStore.getServerSnapshot,
  );
  const { question, patient, answers, running, result, selectedPatient, statuses } = run$;

  const setQuestion = consultRunStore.setQuestion;
  const setPatient = consultRunStore.setPatient;
  const setAnswers = consultRunStore.setAnswers;

  const [user] = useAuthState(auth);
  const cols = user ? getCollections(user.uid) : null;
  const [showManualOverride, setShowManualOverride] = useState(false);
  const [attachImaging, setAttachImaging] = useState(false);
  const [savedDocId, setSavedDocId] = useState<string | null>(null);
  const [reviewStatus, setReviewStatus] = useState<ClinicianReview["status"]>("agree");
  const [reviewNotes, setReviewNotes] = useState("");

  const [imagingDocs] = useTypedCollection<ImagingRecord>(
    cols ? query(cols.imaging, orderBy("createdAt", "desc"), limit(1)) : null,
  );
  const candidateImaging = imagingDocs?.[0];
  // Only auto-scope imaging if it explicitly belongs to the selected patient
  const matchingPatientImaging =
    candidateImaging && selectedPatient && candidateImaging.patientId === selectedPatient
      ? candidateImaging
      : undefined;
  const activeImaging = attachImaging
    ? (matchingPatientImaging ?? candidateImaging)
    : matchingPatientImaging;

  const [patients] = useTypedCollection<PatientRecord>(
    cols ? query(cols.patients, orderBy("createdAt", "desc")) : null,
  );

  const loadPatient = useCallback(
    (id: string) => {
      const p = patients?.find((x) => String(x.id) === id);
      if (!p) return;
      consultRunStore.setSelectedPatient(id);
      consultRunStore.setPatient({
        age: p.age ?? "",
        sex: p.sex ?? "",
        history: p.history ?? "",
        medications: p.medications ?? "",
        allergies: p.allergies ?? "",
        vitals: p.vitals ?? "",
        labs: p.labs ?? "",
      });
      if (p.question?.trim()) consultRunStore.setQuestion(p.question);
      toast.success(`Loaded ${p.name}`);
    },
    [patients],
  );

  const clearPatient = useCallback(() => {
    consultRunStore.setSelectedPatient("");
    consultRunStore.setPatient({ ...emptyPatientDraft });
  }, []);

  const { patient: patientParam } = Route.useSearch();
  const loadedRef = useRef(false);
  useEffect(() => {
    if (loadedRef.current || !patientParam || patients.length === 0) return;
    loadedRef.current = true;
    loadPatient(patientParam);
  }, [patientParam, patients, loadPatient]);

  // agentList unused in render; pipeline page shows live status instead

  const run = useCallback(async () => {
    if (!question.trim()) {
      toast.error("Enter a clinical question first.");
      return;
    }

    setSavedDocId(null);
    const input: ConsultationInput = {
      question,
      patient,
      answers: Object.entries(answers)
        .filter(([, v]) => v.trim())
        .map(([q, a]) => ({ question: q, answer: a })),
      imaging: activeImaging?.result ?? null,
    };

    await consultRunStore.start(input, {
      onDone: () => toast.success("Consultation complete"),
      onError: (m) => toast.error(m),
    });
  }, [question, patient, answers, activeImaging]);

  const save = useCallback(async () => {
    if (!result || !result.traces) return;
    if (!cols) return;
    const { addDoc } = await import("firebase/firestore");

    const sanitizedResult = { ...result };
    if (sanitizedResult.imaging?.heatmap && Array.isArray(sanitizedResult.imaging.heatmap[0])) {
      sanitizedResult.imaging = {
        ...sanitizedResult.imaging,
        heatmap: (sanitizedResult.imaging.heatmap as number[][]).flat(),
      };
    }

    const docRef = await addDoc(cols.consultations, {
      ...(selectedPatient ? { patientId: selectedPatient } : {}),
      question,
      result: sanitizedResult as ConsultationResult,
      clinicianReview: {
        status: reviewStatus,
        notes: reviewNotes.trim(),
        reviewedAt: Date.now(),
      },
      createdAt: Date.now(),
    });
    if (result.reportMarkdown) {
      await addDoc(cols.reports, {
        consultationId: docRef.id,
        title: question.slice(0, 80),
        patientName: patient.age
          ? `${patient.age}${patient.sex ? ` ${patient.sex}` : ""}`
          : "Unnamed",
        markdown: result.reportMarkdown,
        createdAt: Date.now(),
      });
    }
    setSavedDocId(docRef.id);
    toast.success("Consultation & clinician review saved to workspace");
  }, [result, question, patient, selectedPatient, reviewStatus, reviewNotes, cols]);

  const followUps = result?.plan?.followUpQuestions ?? [];

  return (
    <AppShell
      title="AI Consultation"
      subtitle="Evidence-based clinical assistant: every claim traced to a source"
      wide
      actions={
        <div className="flex items-center gap-2">
          {result?.confidence && <ConfidenceBadge band={result.confidence.band} />}
          {running ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                consultRunStore.stop();
              }}
            >
              <StopCircle className="mr-1.5 h-4 w-4" /> Stop
            </Button>
          ) : (
            <Button size="sm" onClick={run}>
              <Send className="mr-1.5 h-4 w-4" /> Run agents
            </Button>
          )}
          {result?.traces?.length ? (
            <Button size="sm" variant="outline" onClick={save}>
              <Save className="mr-1.5 h-4 w-4" /> Save
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
        {/* -------- intake -------- */}
        <div className="space-y-4">
          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle title="Clinical question" hint="What do you need evidence on?" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="e.g. 68-year-old smoker with 3 days of productive cough, fever and pleuritic chest pain. What is the evidence-based workup and antibiotic choice?"
                rows={5}
              />

              {/* Patient Selection & Context Card */}
              {(() => {
                const activePatient = patients?.find((p) => String(p.id) === selectedPatient);
                return (
                  <div className="rounded-xl border border-border/70 bg-card/60 p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5 text-primary" />
                        Patient Context
                      </Label>
                      {selectedPatient && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 px-2 text-[0.65rem] text-muted-foreground hover:text-foreground"
                          onClick={clearPatient}
                        >
                          Clear
                        </Button>
                      )}
                    </div>

                    <Select value={selectedPatient} onValueChange={loadPatient}>
                      <SelectTrigger className="h-8 w-full text-xs bg-background/60">
                        <SelectValue
                          placeholder={
                            patients.length ? "Select saved patient..." : "No saved patients"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {patients.map((p) => (
                          <SelectItem key={p.id} value={String(p.id)}>
                            {p.name}
                            {p.age ? ` · ${p.age}` : ""}
                            {p.sex ? ` · ${p.sex}` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {/* Active Patient Summary Pill/Card */}
                    {activePatient ? (
                      <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-2.5 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-display font-bold text-foreground">
                            {activePatient.name}
                          </span>
                          <span className="font-mono text-[0.65rem] text-emerald-600 dark:text-emerald-400 font-medium">
                            {[activePatient.age ? `${activePatient.age}y` : "", activePatient.sex]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </div>

                        {activePatient.history && (
                          <p className="text-[0.7rem] text-muted-foreground line-clamp-2">
                            <span className="font-semibold text-foreground">Hx:</span>{" "}
                            {activePatient.history}
                          </p>
                        )}

                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {activePatient.medications && (
                            <span className="inline-flex items-center gap-1 rounded bg-background/80 px-1.5 py-0.5 text-[0.62rem] border border-border/60 text-muted-foreground">
                              <Pill className="h-3 w-3 shrink-0 text-primary" />
                              <strong className="text-foreground">Meds:</strong>
                              <span>
                                {activePatient.medications.length > 30
                                  ? `${activePatient.medications.slice(0, 30)}...`
                                  : activePatient.medications}
                              </span>
                            </span>
                          )}
                          {activePatient.allergies && (
                            <span className="inline-flex items-center gap-1 rounded bg-red-500/10 px-1.5 py-0.5 text-[0.62rem] border border-red-500/25 text-red-600 dark:text-red-400 font-medium">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              <span>Allergies: {activePatient.allergies}</span>
                            </span>
                          )}
                          {activePatient.vitals && (
                            <span className="inline-flex items-center gap-1 rounded bg-background/80 px-1.5 py-0.5 text-[0.62rem] border border-border/60 text-muted-foreground">
                              <HeartPulse className="h-3 w-3 shrink-0 text-primary" />
                              <span>{activePatient.vitals.slice(0, 26)}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    ) : null}

                    {/* Manual override collapsible toggle */}
                    <div className="pt-0.5">
                      <button
                        type="button"
                        onClick={() => setShowManualOverride(!showManualOverride)}
                        className="flex items-center gap-1.5 text-[0.68rem] font-medium text-muted-foreground hover:text-primary transition-colors"
                      >
                        <SlidersHorizontal className="h-3 w-3" />
                        <span>
                          {showManualOverride ? "Hide manual fields" : "Manual parameter override"}
                        </span>
                        {showManualOverride ? (
                          <ChevronUp className="h-3 w-3" />
                        ) : (
                          <ChevronDown className="h-3 w-3" />
                        )}
                      </button>
                    </div>

                    {showManualOverride && (
                      <div className="space-y-2 pt-2 border-t border-border/40 animate-in fade-in duration-200">
                        <div className="grid grid-cols-2 gap-2">
                          <FormField
                            label="Age"
                            value={patient.age}
                            onChange={(v) => setPatient({ ...patient, age: v })}
                          />
                          <FormField
                            label="Sex"
                            value={patient.sex}
                            onChange={(v) => setPatient({ ...patient, sex: v })}
                          />
                        </div>
                        <FormArea
                          label="History"
                          value={patient.history}
                          onChange={(v) => setPatient({ ...patient, history: v })}
                        />
                        <FormArea
                          label="Current medications"
                          value={patient.medications}
                          onChange={(v) => setPatient({ ...patient, medications: v })}
                          placeholder="Comma separated: triggers drug safety checks"
                        />
                        <FormArea
                          label="Allergies"
                          value={patient.allergies}
                          onChange={(v) => setPatient({ ...patient, allergies: v })}
                          rows={2}
                        />
                        <FormArea
                          label="Vitals"
                          value={patient.vitals}
                          onChange={(v) => setPatient({ ...patient, vitals: v })}
                          rows={2}
                        />
                        <FormArea
                          label="Labs"
                          value={patient.labs}
                          onChange={(v) => setPatient({ ...patient, labs: v })}
                          rows={2}
                        />
                      </div>
                    )}
                  </div>
                );
              })()}
              {candidateImaging && (
                <label className="flex items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-primary cursor-pointer">
                  <span>
                    {matchingPatientImaging
                      ? `Attached patient X-ray (${candidateImaging.name})`
                      : `Include recent X-ray (${candidateImaging.name})`}
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(activeImaging)}
                    onChange={(e) => setAttachImaging(e.target.checked)}
                    className="h-3.5 w-3.5 accent-primary"
                  />
                </label>
              )}
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardContent className="py-4">
              <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="font-display text-sm font-semibold">Agent Pipeline</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Track clinical reasoning agents as they execute.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full sm:w-auto h-8 text-xs shrink-0"
                  onClick={() => navigate({ to: "/pipeline" })}
                >
                  View live status <ArrowRight className="ml-1.5 h-3 w-3" />
                </Button>
              </div>
            </CardContent>
          </GlassCard>
        </div>

        {/* -------- output (Unified Case Workbench) -------- */}
        <div className="space-y-4">
          {(running || Object.keys(statuses).length > 0) && !result?.reasoning && (
            <GlassCard>
              <CardHeader className="pb-2">
                <SectionTitle
                  title={running ? "Live DAG Execution" : "Latest Run Trace"}
                  hint={
                    running
                      ? "Adaptive router + parallel retrieval/drug/graph fan-out"
                      : "Module status"
                  }
                />
              </CardHeader>
              <CardContent className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {(
                  Object.entries(statuses) as Array<
                    [
                      AgentId,
                      {
                        status: "idle" | "running" | "done" | "skipped" | "error";
                        summary?: string;
                      },
                    ]
                  >
                )
                  .filter(([, s]) => s.status !== "idle")
                  .map(([agentId, st]) => (
                    <AgentPill
                      key={agentId}
                      agent={agentId}
                      status={st.status}
                      {...(st.summary ? { summary: st.summary } : {})}
                    />
                  ))}
              </CardContent>
            </GlassCard>
          )}

          {savedDocId && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-success/40 bg-success/10 px-3.5 py-2.5 text-xs text-success">
              <span>Consultation and clinician attestation saved to cloud workspace.</span>
              <div className="flex items-center gap-2">
                <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                  <Link to="/explainability" search={{ id: savedDocId }}>
                    Full Audit Trail
                  </Link>
                </Button>
                <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                  <Link to="/reports">Report Center</Link>
                </Button>
              </div>
            </div>
          )}

          {!result && !running && (
            <GlassCard>
              <CardContent className="p-10 text-center">
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-primary/30 bg-primary/10">
                  <Stethoscope className="h-5 w-5 text-primary" />
                </span>
                <p className="mt-3 font-mono text-[0.7rem] uppercase tracking-[0.18em]">
                  Awaiting clinical question
                </p>
                <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-muted-foreground">
                  The Adaptive Router plans the workflow, runs retrieval, drug safety and knowledge
                  graph in parallel, synthesizes grounded differentials, verifies claim entailment,
                  and compiles a deterministic clinical report.
                </p>
              </CardContent>
            </GlassCard>
          )}

          {followUps.length > 0 && (
            <GlassCard className="border-primary/30">
              <CardHeader className="pb-2">
                <SectionTitle
                  title="Follow-up questions"
                  hint="Clarify missing clinical details before re-running"
                />
              </CardHeader>
              <CardContent className="space-y-2">
                {followUps.map((q) => (
                  <div key={q}>
                    <Label className="text-xs text-muted-foreground">{q}</Label>
                    <Input
                      className="mt-1"
                      value={answers[q] ?? ""}
                      onChange={(e) => setAnswers({ ...answers, [q]: e.target.value })}
                      placeholder="Your answer"
                    />
                  </div>
                ))}
                <Button size="sm" variant="outline" onClick={run} disabled={running}>
                  {running ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                  Re-run with answers
                </Button>
                {result?.plan?.missingData?.length ? (
                  <p className="pt-1 text-xs text-warning">
                    Missing data: {result.plan.missingData.join(", ")}
                  </p>
                ) : null}
              </CardContent>
            </GlassCard>
          )}

          {result && (
            <Tabs defaultValue="synthesis" className="space-y-3">
              <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-muted/60 p-1">
                <TabsTrigger value="synthesis" className="text-xs">
                  Synthesis
                </TabsTrigger>
                <TabsTrigger value="evidence" className="text-xs">
                  Evidence & Audit ({result.evidence?.length ?? 0})
                </TabsTrigger>
                <TabsTrigger value="drugs" className="text-xs">
                  Drug Safety ({result.drugs?.length ?? 0})
                </TabsTrigger>
                <TabsTrigger value="graph" className="text-xs">
                  Graph & Cases ({result.graph?.nodes?.length ?? 0})
                </TabsTrigger>
                <TabsTrigger value="report" className="text-xs">
                  Report & Review
                </TabsTrigger>
              </TabsList>

              {/* TAB 1: SYNTHESIS */}
              <TabsContent value="synthesis" className="space-y-4">
                {result.reasoning ? (
                  <GlassCard>
                    <CardHeader className="pb-2">
                      <SectionTitle
                        title="Clinical synthesis"
                        hint={
                          result.metrics
                            ? `${(result.metrics.latencyMs / 1000).toFixed(1)}s · ${result.metrics.llmCallsCount} LLM calls · ${result.metrics.totalTokens} tokens`
                            : "Evidence-backed differentials"
                        }
                        right={
                          result.confidence ? (
                            <ConfidenceBadge band={result.confidence.band} />
                          ) : undefined
                        }
                      />
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm leading-relaxed">{result.reasoning.summary}</p>

                      <Tabs defaultValue="differentials" className="mt-4">
                        <TabsList>
                          <TabsTrigger value="differentials">
                            Differentials ({result.reasoning.differentials?.length ?? 0})
                          </TabsTrigger>
                          <TabsTrigger value="redflags">
                            Red flags ({result.reasoning.redFlags?.length ?? 0})
                          </TabsTrigger>
                          <TabsTrigger value="investigations">
                            Workup ({result.reasoning.investigations?.length ?? 0})
                          </TabsTrigger>
                        </TabsList>

                        <TabsContent value="differentials" className="space-y-3 pt-3">
                          {result.reasoning.differentials?.length ? (
                            result.reasoning.differentials.map((d, i) => (
                              <div
                                key={d.condition}
                                className={cn(
                                  "rounded-2xl border p-4 shadow-xs transition-all duration-200 hover:-translate-y-[1px] hover:shadow-sm",
                                  d.likelihood === "high"
                                    ? "border-success/30 bg-success/[0.03] hover:border-success/50 hover:bg-success/[0.06]"
                                    : d.likelihood === "moderate"
                                      ? "border-warning/30 bg-warning/[0.03] hover:border-warning/50 hover:bg-warning/[0.06]"
                                      : "border-border/70 dark:border-white/[0.06] bg-card/60 hover:bg-card/90",
                                )}
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-[0.65rem] text-muted-foreground/70">
                                    {String(i + 1).padStart(2, "0")}
                                  </span>
                                  <p className="font-display text-sm font-semibold">
                                    {d.condition}
                                  </p>
                                  <span
                                    className={cn(
                                      "rounded-md border px-2 py-0.5 font-mono text-[0.62rem] font-semibold uppercase tracking-[0.12em]",
                                      d.likelihood === "high"
                                        ? "border-success/40 bg-success/10 text-success"
                                        : d.likelihood === "moderate"
                                          ? "border-warning/40 bg-warning/10 text-warning"
                                          : "border-muted-foreground/40 bg-muted/40 text-muted-foreground",
                                    )}
                                  >
                                    {d.likelihood}
                                  </span>
                                  <span className="ml-auto flex items-center gap-1.5">
                                    {d.entailment && (
                                      <span
                                        className={cn(
                                          "rounded-md border px-1.5 py-0.5 font-mono text-[0.6rem] uppercase",
                                          d.entailment === "entailed"
                                            ? "border-success/40 bg-success/10 text-success"
                                            : d.entailment === "partially-entailed"
                                              ? "border-warning/40 bg-warning/10 text-warning"
                                              : "border-border/70 bg-muted/40 text-muted-foreground",
                                        )}
                                      >
                                        {d.entailment === "partially-entailed"
                                          ? "partial entail"
                                          : d.entailment}
                                      </span>
                                    )}
                                    <GroundingBadge
                                      grounded={d.grounded ?? (d.citations?.length ?? 0) > 0}
                                    />
                                  </span>
                                </div>
                                <ListBlock label="Supporting" items={d.supporting} tone="success" />
                                <ListBlock label="Against" items={d.against} tone="destructive" />
                                <ListBlock label="Next steps" items={d.nextSteps} />
                                {d.citations?.length ? (
                                  <p className="mt-2.5 font-mono text-[0.65rem] text-muted-foreground">
                                    {d.citations.join(" · ")}
                                  </p>
                                ) : (
                                  <p className="mt-2.5 text-[0.68rem] text-warning/90">
                                    No retrieved source attached: treat as clinical reasoning, not
                                    evidence.
                                  </p>
                                )}
                              </div>
                            ))
                          ) : (
                            <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
                              Automated synthesis abstained or returned zero structured hypotheses.
                              Inspect retrieved primary evidence and drug safety directly.
                            </p>
                          )}
                        </TabsContent>

                        <TabsContent value="redflags" className="pt-3">
                          <ListBlock items={result.reasoning.redFlags ?? []} tone="destructive" />
                        </TabsContent>
                        <TabsContent value="investigations" className="pt-3">
                          <ListBlock items={result.reasoning.investigations ?? []} />
                        </TabsContent>
                      </Tabs>
                    </CardContent>
                  </GlassCard>
                ) : null}

                {result.safety?.flags?.length ? (
                  <GlassCard className="border-warning/30">
                    <CardHeader className="pb-2">
                      <SectionTitle
                        icon={AlertTriangle}
                        title="Verification & safety flags"
                        hint={result.safety.verdict}
                      />
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {result.safety.flags.map((f, i) => (
                        <div
                          key={i}
                          className="rounded-xl border border-border/70 dark:border-white/[0.06] bg-card/60 p-3.5 text-xs shadow-xs"
                        >
                          <Badge
                            variant="outline"
                            className={
                              f.severity === "critical"
                                ? "border-destructive/40 bg-destructive/10 text-destructive"
                                : f.severity === "warning"
                                  ? "border-warning/40 bg-warning/10 text-warning"
                                  : "border-muted-foreground/30 bg-muted/40 text-muted-foreground"
                            }
                          >
                            {f.type.replace(/-/g, " ")}
                          </Badge>
                          <p className="mt-2 leading-relaxed">{f.detail}</p>
                        </div>
                      ))}
                    </CardContent>
                  </GlassCard>
                ) : null}
              </TabsContent>

              {/* TAB 2: EVIDENCE & EXPLAINABILITY AUDIT */}
              <TabsContent value="evidence" className="space-y-4">
                {result.explain && (
                  <GlassCard>
                    <CardHeader className="pb-2">
                      <SectionTitle
                        title="Deterministic Explainability & Source Audit"
                        hint="Derived directly from verified reasoning & retrieved citations"
                      />
                    </CardHeader>
                    <CardContent className="space-y-3 text-xs">
                      <p className="leading-relaxed text-foreground/90">{result.explain.why}</p>
                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="rounded-lg border border-success/25 bg-success/5 p-3">
                          <p className="mb-1.5 font-mono text-[0.65rem] uppercase tracking-wider text-success">
                            Supporting Citations
                          </p>
                          <ListBlock items={result.explain.supporting} tone="success" />
                        </div>
                        <div className="rounded-lg border border-warning/25 bg-warning/5 p-3">
                          <p className="mb-1.5 font-mono text-[0.65rem] uppercase tracking-wider text-warning">
                            Gaps, Counter-Arguments & Flags
                          </p>
                          <ListBlock items={result.explain.contradicting} tone="destructive" />
                        </div>
                      </div>
                    </CardContent>
                  </GlassCard>
                )}

                <GlassCard>
                  <CardHeader className="pb-2">
                    <SectionTitle
                      title="Retrieved primary evidence"
                      hint={`${result.evidence?.length ?? 0} sources (click "Read abstract" to inspect full text scope)`}
                    />
                  </CardHeader>
                  <CardContent className="grid gap-2 md:grid-cols-2">
                    {result.evidence?.length ? (
                      result.evidence.map((e) => <EvidenceItem key={e.id} source={e} />)
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        No external PubMed, Europe PMC, trial, or FDA SPL records attached.
                      </p>
                    )}
                  </CardContent>
                </GlassCard>
              </TabsContent>

              {/* TAB 3: DRUG SAFETY & RECONCILIATION */}
              <TabsContent value="drugs" className="space-y-4">
                <GlassCard>
                  <CardHeader className="pb-2">
                    <SectionTitle
                      icon={Pill}
                      title="Drug safety & reconciliation"
                      hint="RxNorm normalization, DailyMed, openFDA SPL & allergy/context checks"
                    />
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {result.drugs?.length ? (
                      result.drugs.map((d, i) => (
                        <div
                          key={i}
                          className="rounded-xl border border-border/70 dark:border-white/[0.06] bg-card/60 p-3.5 text-xs shadow-xs"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant="outline"
                              className="text-[0.65rem] border-primary/30 bg-primary/10 text-primary"
                            >
                              {d.kind === "duplicate"
                                ? "duplicate ingredient"
                                : d.kind === "coverage"
                                  ? "coverage notice"
                                  : d.kind}
                            </Badge>
                            <span className="font-medium text-foreground/90">
                              {d.drugs.join(" + ")}
                            </span>
                            {d.coverageStatus && (
                              <span className="rounded-md border border-border/60 bg-muted/40 px-1.5 py-0.5 font-mono text-[0.6rem] text-muted-foreground">
                                {d.coverageStatus}
                              </span>
                            )}
                            <span className="ml-auto font-mono text-[0.65rem] text-muted-foreground/80">
                              {d.source}
                            </span>
                          </div>
                          <p className="mt-2 leading-relaxed text-muted-foreground">{d.detail}</p>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        No medications or recorded allergies triggered safety alerts in this run.
                      </p>
                    )}
                  </CardContent>
                </GlassCard>
              </TabsContent>

              {/* TAB 4: KNOWLEDGE GRAPH & COMPARABLE CASES */}
              <TabsContent value="graph" className="space-y-4">
                <GlassCard>
                  <CardHeader className="pb-2">
                    <SectionTitle
                      icon={GitBranch}
                      title="Matched Ontology & Provenance Subgraph"
                      hint={`${result.graph?.nodes?.length ?? 0} nodes · ${result.graph?.edges?.length ?? 0} edges`}
                      right={
                        <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                          <Link to="/graph">Open Interactive Graph</Link>
                        </Button>
                      }
                    />
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs">
                    {result.graph?.nodes?.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {result.graph.nodes.map((n) => (
                          <span
                            key={n.id}
                            className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-card/70 px-2 py-1"
                            title={n.provenance?.guidelineSource}
                          >
                            <span className="font-mono text-[0.6rem] uppercase text-primary">
                              {n.type}
                            </span>
                            <span>{n.label}</span>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-muted-foreground">
                        No curated diseases matched above threshold (abstention preserved).
                      </p>
                    )}
                  </CardContent>
                </GlassCard>

                <GlassCard>
                  <CardHeader className="pb-2">
                    <SectionTitle
                      icon={Microscope}
                      title="Comparable Reference Vignettes"
                      hint={`${result.cases?.length ?? 0} matched cases`}
                      right={
                        <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                          <Link to="/cases">Browse All Cases</Link>
                        </Button>
                      }
                    />
                  </CardHeader>
                  <CardContent className="grid gap-2 md:grid-cols-2 text-xs">
                    {result.cases?.length ? (
                      result.cases.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-lg border border-border/60 bg-card/60 p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-foreground">{c.title}</span>
                            <Badge variant="outline" className="font-mono text-[0.6rem]">
                              {c.diagnosis}
                            </Badge>
                          </div>
                          <p className="text-muted-foreground line-clamp-2">{c.presentation}</p>
                          <p className="font-mono text-[0.65rem] text-primary">
                            Outcome: {c.outcome}
                          </p>
                        </div>
                      ))
                    ) : (
                      <p className="text-muted-foreground">
                        No teaching vignettes matched above threshold for this case.
                      </p>
                    )}
                  </CardContent>
                </GlassCard>
              </TabsContent>

              {/* TAB 5: DETERMINISTIC REPORT & CLINICIAN ATTESTATION */}
              <TabsContent value="report" className="space-y-4">
                <GlassCard className="border-primary/25">
                  <CardHeader className="pb-2">
                    <SectionTitle
                      icon={ClipboardCheck}
                      title="Clinician Review & Human-in-the-Loop Attestation"
                      hint="Captured with Save Consultation for DECIDE-AI auditability"
                    />
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs">
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          ["agree", "Agree with synthesis"],
                          ["partial", "Partial / Modify"],
                          ["needs-workup", "Needs workup first"],
                          ["disagree", "Disagree / Override"],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setReviewStatus(val)}
                          className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                            reviewStatus === val
                              ? "border-primary bg-primary/15 text-primary font-medium"
                              : "border-border/70 text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <Textarea
                      value={reviewNotes}
                      onChange={(e) => setReviewNotes(e.target.value)}
                      placeholder="Record clinician assessment, overrides, or confirmatory bedside workup plan..."
                      rows={3}
                    />
                  </CardContent>
                </GlassCard>

                <GlassCard>
                  <CardHeader className="pb-2">
                    <SectionTitle
                      icon={FileText}
                      title="Verified Clinical Report Preview"
                      hint="Rendered deterministically from verified state"
                      right={
                        result.reportMarkdown ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs gap-1"
                            onClick={() => {
                              navigator.clipboard.writeText(result.reportMarkdown ?? "");
                              toast.success("Report Markdown copied");
                            }}
                          >
                            <Copy className="h-3 w-3" /> Copy Markdown
                          </Button>
                        ) : undefined
                      }
                    />
                  </CardHeader>
                  <CardContent className="prose prose-sm dark:prose-invert max-w-none text-xs">
                    {result.reportMarkdown ? (
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {result.reportMarkdown}
                      </ReactMarkdown>
                    ) : (
                      <p className="text-muted-foreground">
                        Report compiles deterministically once verification finishes.
                      </p>
                    )}
                  </CardContent>
                </GlassCard>
              </TabsContent>
            </Tabs>
          )}
        </div>
      </div>
    </AppShell>
  );
}

function ListBlock({
  label,
  items,
  tone,
}: {
  label?: string;
  items: string[];
  tone?: "success" | "destructive";
}) {
  if (!items?.length) return null;
  const color =
    tone === "success"
      ? "text-success"
      : tone === "destructive"
        ? "text-destructive"
        : "text-primary";
  return (
    <div className="mt-2">
      {label && (
        <p className="text-[0.68rem] uppercase tracking-wider text-muted-foreground">{label}</p>
      )}
      <ul className="mt-1 space-y-1">
        {items.map((it, i) => (
          <li key={i} className="flex gap-2 text-xs leading-relaxed">
            <span className={color}>•</span>
            <span>{it}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
