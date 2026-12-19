import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { query, orderBy, limit } from "firebase/firestore";
import { useAuthState } from "react-firebase-hooks/auth";
import {
  Activity,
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
      { title: "Case Workbench : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Run a multi-agent clinical consultation: structured intake, retrieved evidence, differentials, drug safety and explainable confidence.",
      },
      { property: "og:title", content: "Case Workbench : MEDGUIDE AI" },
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
    <AppShell title="Case workbench" subtitle="Multi-agent clinical decision support">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Consultation pipeline error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to initialize consultation session."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Restart consultation
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: Consultation,
});

const SAMPLE_PROMPTS = [
  {
    src: "/atlas/heart-atelier.jpg",
    specialty: "Cardiology",
    prompt: "Which investigations help distinguish causes of acute chest pain?",
  },
  {
    src: "/atlas/lungs-atelier.jpg",
    specialty: "Pulmonology",
    prompt: "What evidence guides the workup of suspected community-acquired pneumonia?",
  },
  {
    src: "/atlas/brain-atelier.jpg",
    specialty: "Neurology",
    prompt: "How do migraine aura and transient ischemic attack differ at presentation?",
  },
] as const;

function isNkda(allergies?: string) {
  if (!allergies) return false;
  return /\b(nkda|no known|none)\b/i.test(allergies);
}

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
  const [imagingChoice, setImagingChoice] = useState<{
    imageId?: string;
    patientId: string;
    include: boolean;
  } | null>(null);
  const [savedDocId, setSavedDocId] = useState<string | null>(null);
  const [reviewStatus, setReviewStatus] = useState<ClinicianReview["status"]>("agree");
  const [reviewNotes, setReviewNotes] = useState("");

  const [imagingDocs] = useTypedCollection<ImagingRecord>(
    cols ? query(cols.imaging, orderBy("createdAt", "desc"), limit(1)) : null,
  );
  const candidateImaging = imagingDocs?.[0];
  const matchingPatientImaging =
    candidateImaging && selectedPatient && candidateImaging.patientId === selectedPatient
      ? candidateImaging
      : undefined;
  const activeImaging =
    imagingChoice &&
    imagingChoice.imageId === candidateImaging?.id &&
    imagingChoice.patientId === selectedPatient
      ? imagingChoice.include
        ? candidateImaging
        : undefined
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
    toast.success("Consultation and clinician review saved");
  }, [result, question, patient, selectedPatient, reviewStatus, reviewNotes, cols]);

  const followUps = result?.plan?.followUpQuestions ?? [];
  const activePatient = patients?.find((p) => String(p.id) === selectedPatient);

  return (
    <AppShell
      title="Case workbench"
      subtitle="Use de-identified clinical vignettes only. Review primary citations before saving."
      wide
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {result?.confidence && <ConfidenceBadge band={result.confidence.band} />}
          {result?.traces?.length ? (
            <Button size="sm" variant="outline" onClick={save}>
              <Save className="size-3.5" /> Save consultation
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => navigate({ to: "/pipeline" })}>
            <Activity className="size-3.5" /> Live DAG
          </Button>
        </div>
      }
    >
      <div
        className={cn(
          "grid items-start gap-5",
          result || running ? "xl:grid-cols-[380px_minmax(0,1fr)]" : "lg:grid-cols-[1.25fr_1fr]",
        )}
      >
        {/* Left: Clinical Case Intake Composer */}
        <div className="space-y-4">
          <GlassCard>
            <CardHeader className="border-b border-border/70 pb-3.5">
              <SectionTitle icon={Stethoscope} title="Clinical question" />
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <Textarea
                id="case-question"
                aria-label="Clinical question"
                className="min-h-36 resize-y leading-relaxed"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Describe the presentation, vitals, relevant history and diagnostic question…"
                rows={5}
              />

              {/* Patient Context Panel */}
              <div className="space-y-3 rounded-xl bg-surface-subtle/70 p-3.5">
                <div className="flex items-center justify-between">
                  <Label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <User className="size-3.5 text-primary" />
                    Patient context
                  </Label>
                  {selectedPatient && (
                    <button
                      type="button"
                      onClick={clearPatient}
                      className="text-xs font-medium text-muted-foreground hover:text-foreground"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <Select value={selectedPatient} onValueChange={loadPatient}>
                  <SelectTrigger aria-label="Saved patient" className="h-9.5 w-full bg-card">
                    <SelectValue
                      placeholder={
                        patients.length ? "Load saved patient record…" : "No saved patients"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {patients.map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.name}
                        {p.age ? ` · ${p.age}y` : ""}
                        {p.sex ? ` · ${p.sex}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {activePatient && (
                  <div className="space-y-2 rounded-lg border border-border bg-card p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{activePatient.name}</span>
                      <span className="font-medium text-primary">
                        {[activePatient.age ? `${activePatient.age}y` : "", activePatient.sex]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>

                    {activePatient.history && (
                      <p className="leading-relaxed text-muted-foreground">
                        <span className="font-medium text-foreground">History:</span>{" "}
                        {activePatient.history}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {activePatient.medications && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-surface-subtle px-2 py-0.5 text-xs text-muted-foreground">
                          <Pill className="size-3 shrink-0 text-primary" />
                          <span>{activePatient.medications}</span>
                        </span>
                      )}
                      {activePatient.allergies && (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium",
                            isNkda(activePatient.allergies)
                              ? "border-border bg-surface-subtle text-muted-foreground"
                              : "border-destructive/25 bg-destructive/10 text-destructive",
                          )}
                        >
                          <AlertTriangle className="size-3 shrink-0" />
                          <span>{activePatient.allergies}</span>
                        </span>
                      )}
                      {activePatient.vitals && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-surface-subtle px-2 py-0.5 text-xs text-muted-foreground">
                          <HeartPulse className="size-3 shrink-0 text-primary" />
                          <span>{activePatient.vitals}</span>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  aria-expanded={showManualOverride}
                  onClick={() => setShowManualOverride(!showManualOverride)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-primary"
                >
                  <SlidersHorizontal className="size-3.5" />
                  <span>
                    {showManualOverride ? "Hide structured fields" : "Edit patient fields manually"}
                  </span>
                  {showManualOverride ? (
                    <ChevronUp className="size-3.5" />
                  ) : (
                    <ChevronDown className="size-3.5" />
                  )}
                </button>

                {showManualOverride && (
                  <div className="space-y-2.5 border-t border-border/70 pt-3">
                    <div className="grid grid-cols-2 gap-2.5">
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
                      placeholder="Comma separated: triggers RxNorm and openFDA checks"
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

              {candidateImaging && (
                <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-primary/25 bg-secondary/50 px-3 py-2.5 text-xs font-medium text-secondary-foreground">
                  <span className="truncate">
                    {matchingPatientImaging
                      ? `Attach patient X-ray (${candidateImaging.name})`
                      : `Attach recent X-ray (${candidateImaging.name})`}
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(activeImaging)}
                    onChange={(e) =>
                      setImagingChoice({
                        imageId: candidateImaging.id,
                        patientId: selectedPatient,
                        include: e.target.checked,
                      })
                    }
                    className="size-4 accent-primary"
                  />
                </label>
              )}

              {/* Primary Action Anchored to Composer */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3.5">
                <span className="text-xs text-muted-foreground">
                  {running
                    ? "Streaming multi-agent DAG…"
                    : "Runs parallel retrieval & safety checks"}
                </span>
                {running ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => consultRunStore.stop()}
                    className="border-destructive/35 text-destructive hover:bg-destructive/10"
                  >
                    <StopCircle className="size-4" /> Stop run
                  </Button>
                ) : (
                  <Button onClick={run} className="h-9.5 px-4">
                    <Send className="size-3.5" /> Run consultation
                  </Button>
                )}
              </div>
            </CardContent>
          </GlassCard>
        </div>

        {/* Right: Unified Case Workbench Output */}
        <div className="space-y-4">
          {(running || Object.keys(statuses).length > 0) && !result?.reasoning && (
            <GlassCard>
              <CardHeader className="pb-2">
                <SectionTitle
                  title={running ? "Consultation in progress" : "Latest run trace"}
                  hint={
                    running
                      ? "Parallel literature retrieval, medication safety and knowledge graph"
                      : "Pipeline stage summary"
                  }
                />
              </CardHeader>
              <CardContent className="grid gap-2.5 sm:grid-cols-2">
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
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success/30 bg-success/10 px-4 py-3 text-xs text-success">
              <span className="font-medium">
                Consultation and clinician review saved to workspace.
              </span>
              <div className="flex items-center gap-2">
                <Button asChild size="sm" variant="outline" className="h-7.5 text-xs">
                  <Link to="/explainability" search={{ id: savedDocId }}>
                    Evidence audit
                  </Link>
                </Button>
                <Button asChild size="sm" variant="outline" className="h-7.5 text-xs">
                  <Link to="/reports">Open reports</Link>
                </Button>
              </div>
            </div>
          )}

          {!result && !running && !selectedPatient && !question.trim() && (
            <GlassCard>
              <CardHeader className="border-b border-border/70 pb-3.5">
                <SectionTitle
                  title="Sample clinical vignettes"
                  hint="Select a starting prompt to edit before running"
                />
              </CardHeader>
              <CardContent className="divide-y divide-border/70 pt-1">
                {SAMPLE_PROMPTS.map((item) => (
                  <button
                    key={item.specialty}
                    type="button"
                    className="group -mx-2 flex w-[calc(100%+1rem)] items-center gap-4 rounded-lg px-2 py-4 text-left transition-colors hover:bg-surface-subtle/70"
                    onClick={() => {
                      setQuestion(item.prompt);
                      document.getElementById("case-question")?.focus();
                    }}
                  >
                    <div className="flex size-14 shrink-0 items-center justify-center rounded-xl border border-border bg-background p-1.5">
                      <img alt="" src={item.src} className="engraving size-full object-contain" />
                    </div>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold text-primary">
                        {item.specialty}
                      </span>
                      <span className="mt-0.5 block text-sm leading-snug text-foreground group-hover:text-primary">
                        {item.prompt}
                      </span>
                    </span>
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                  </button>
                ))}
              </CardContent>
            </GlassCard>
          )}

          {!result && !running && (selectedPatient || question.trim()) && (
            <div className="rounded-xl border border-primary/20 bg-secondary/45 p-6">
              <h2 className="font-atlas text-xl font-medium text-foreground">
                Ready to run consultation
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Confirm the question and patient profile contain no identifiable data, then run the
                consultation to inspect grounded differentials, medication checks and an exportable
                report.
              </p>
            </div>
          )}

          {run$.error && (
            <p
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
            >
              {run$.error}
            </p>
          )}

          {followUps.length > 0 && (
            <GlassCard className="border-primary/30">
              <CardHeader className="pb-2">
                <SectionTitle
                  title="Clarifying follow-up questions"
                  hint="Add missing clinical details and re-run for sharper stratification"
                />
              </CardHeader>
              <CardContent className="space-y-3 pt-2">
                {followUps.map((q) => (
                  <div key={q}>
                    <Label className="text-xs font-medium text-foreground">{q}</Label>
                    <Input
                      aria-label={q}
                      className="mt-1.5"
                      value={answers[q] ?? ""}
                      onChange={(e) => setAnswers({ ...answers, [q]: e.target.value })}
                      placeholder="Enter observation or lab value…"
                    />
                  </div>
                ))}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {result?.plan?.missingData?.length ? (
                    <p className="text-xs text-warning">
                      Missing data: {result.plan.missingData.join(", ")}
                    </p>
                  ) : (
                    <span />
                  )}
                  <Button size="sm" variant="outline" onClick={run} disabled={running}>
                    {running ? <Loader2 className="size-3.5 animate-spin" /> : null}
                    Re-run with answers
                  </Button>
                </div>
              </CardContent>
            </GlassCard>
          )}

          {result && (
            <Tabs defaultValue="synthesis" className="space-y-3">
              <TabsList className="w-full justify-start">
                <TabsTrigger value="synthesis">Synthesis</TabsTrigger>
                <TabsTrigger value="evidence">
                  Evidence ({result.evidence?.length ?? 0})
                </TabsTrigger>
                <TabsTrigger value="drugs">Drug safety ({result.drugs?.length ?? 0})</TabsTrigger>
                <TabsTrigger value="graph">
                  Graph & cases ({result.graph?.nodes?.length ?? 0})
                </TabsTrigger>
                <TabsTrigger value="report">Report & review</TabsTrigger>
              </TabsList>

              <TabsContent value="synthesis" className="space-y-4">
                {result.reasoning ? (
                  <GlassCard>
                    <CardHeader className="border-b border-border/70 pb-3.5">
                      <SectionTitle
                        title="Clinical synthesis"
                        hint={
                          result.metrics
                            ? `${(result.metrics.latencyMs / 1000).toFixed(1)}s · ${result.metrics.llmCallsCount} LLM calls · ${result.metrics.totalTokens} tokens`
                            : "Evidence-backed differential reasoning"
                        }
                        right={
                          result.confidence ? (
                            <ConfidenceBadge band={result.confidence.band} />
                          ) : undefined
                        }
                      />
                    </CardHeader>
                    <CardContent className="pt-4">
                      <p className="text-sm leading-relaxed text-foreground">
                        {result.reasoning.summary}
                      </p>

                      <Tabs defaultValue="differentials" className="mt-5">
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
                                  "rounded-xl border border-l-[3px] bg-card p-4",
                                  d.likelihood === "high"
                                    ? "border-border border-l-success"
                                    : d.likelihood === "moderate"
                                      ? "border-border border-l-warning"
                                      : "border-border border-l-muted-foreground/40",
                                )}
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                                    {String(i + 1).padStart(2, "0")}
                                  </span>
                                  <h3 className="text-sm font-semibold text-foreground">
                                    {d.condition}
                                  </h3>
                                  <span
                                    className={cn(
                                      "rounded border px-1.5 py-0.5 text-[11px] font-medium capitalize",
                                      d.likelihood === "high"
                                        ? "border-success/30 bg-success/10 text-success"
                                        : d.likelihood === "moderate"
                                          ? "border-warning/30 bg-warning/10 text-warning"
                                          : "border-border bg-muted text-muted-foreground",
                                    )}
                                  >
                                    {d.likelihood} likelihood
                                  </span>
                                  <span className="ml-auto flex flex-wrap items-center gap-1.5">
                                    {d.entailment && (
                                      <span
                                        className={cn(
                                          "rounded border px-1.5 py-0.5 text-[11px] font-medium capitalize",
                                          d.entailment === "entailed"
                                            ? "border-success/30 bg-success/10 text-success"
                                            : d.entailment === "partially-entailed"
                                              ? "border-warning/30 bg-warning/10 text-warning"
                                              : "border-border bg-muted text-muted-foreground",
                                        )}
                                      >
                                        {d.entailment === "partially-entailed"
                                          ? "Partial entailment"
                                          : d.entailment}
                                      </span>
                                    )}
                                    <GroundingBadge
                                      grounded={d.grounded ?? (d.citations?.length ?? 0) > 0}
                                    />
                                  </span>
                                </div>

                                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                  <ListBlock
                                    label="Supporting"
                                    items={d.supporting}
                                    tone="success"
                                  />
                                  <ListBlock label="Against" items={d.against} tone="destructive" />
                                </div>
                                <ListBlock label="Recommended next steps" items={d.nextSteps} />

                                {d.citations?.length ? (
                                  <p className="mt-3 border-t border-border/60 pt-2 font-mono text-xs text-muted-foreground">
                                    {d.citations.join(" · ")}
                                  </p>
                                ) : (
                                  <p className="mt-3 border-t border-border/60 pt-2 text-xs text-warning">
                                    No retrieved source attached: treat as clinical reasoning only.
                                  </p>
                                )}
                              </div>
                            ))
                          ) : (
                            <p className="rounded-lg border border-warning/35 bg-warning/10 p-3.5 text-xs text-warning">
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
                  <GlassCard className="border-warning/35">
                    <CardHeader className="pb-2">
                      <SectionTitle
                        icon={AlertTriangle}
                        title="Verification & safety flags"
                        hint={result.safety.verdict}
                      />
                    </CardHeader>
                    <CardContent className="space-y-2.5 pt-1">
                      {result.safety.flags.map((f, i) => (
                        <div
                          key={i}
                          className="rounded-lg border border-border bg-surface-subtle/50 p-3.5 text-xs"
                        >
                          <Badge
                            variant="outline"
                            className={cn(
                              "capitalize",
                              f.severity === "critical"
                                ? "border-destructive/35 bg-destructive/10 text-destructive"
                                : f.severity === "warning"
                                  ? "border-warning/35 bg-warning/10 text-warning"
                                  : "border-border bg-muted text-muted-foreground",
                            )}
                          >
                            {f.type.replace(/-/g, " ")}
                          </Badge>
                          <p className="mt-2 leading-relaxed text-foreground">{f.detail}</p>
                        </div>
                      ))}
                    </CardContent>
                  </GlassCard>
                ) : null}
              </TabsContent>

              <TabsContent value="evidence" className="space-y-4">
                {result.explain && (
                  <GlassCard>
                    <CardHeader className="pb-2">
                      <SectionTitle
                        title="Evidence audit"
                        hint="Derived deterministically from verified reasoning and retrieved citations"
                      />
                    </CardHeader>
                    <CardContent className="space-y-3 pt-1 text-xs">
                      <p className="text-sm leading-relaxed text-foreground">
                        {result.explain.why}
                      </p>
                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="rounded-lg border border-success/25 bg-success/[0.05] p-3.5">
                          <p className="mb-1.5 text-xs font-semibold text-success">
                            Supporting citations
                          </p>
                          <ListBlock items={result.explain.supporting} tone="success" />
                        </div>
                        <div className="rounded-lg border border-warning/25 bg-warning/[0.05] p-3.5">
                          <p className="mb-1.5 text-xs font-semibold text-warning">
                            Gaps & counter-arguments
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
                      hint={`${result.evidence?.length ?? 0} sources retrieved`}
                    />
                  </CardHeader>
                  <CardContent className="grid gap-2.5 pt-1 md:grid-cols-2">
                    {result.evidence?.length ? (
                      result.evidence.map((e) => <EvidenceItem key={e.id} source={e} />)
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        No external PubMed, Europe PMC, trial, or FDA SPL records attached.
                      </p>
                    )}
                  </CardContent>
                </GlassCard>
              </TabsContent>

              <TabsContent value="drugs" className="space-y-4">
                <GlassCard>
                  <CardHeader className="pb-2">
                    <SectionTitle
                      icon={Pill}
                      title="Drug safety & reconciliation"
                      hint="RxNorm normalization, DailyMed, openFDA SPL and allergy checks"
                    />
                  </CardHeader>
                  <CardContent className="space-y-2.5 pt-1">
                    {result.drugs?.length ? (
                      result.drugs.map((d, i) => (
                        <div
                          key={i}
                          className="rounded-lg border border-border bg-surface-subtle/50 p-3.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="default" className="capitalize">
                              {d.kind === "duplicate"
                                ? "Duplicate ingredient"
                                : d.kind === "coverage"
                                  ? "Coverage notice"
                                  : d.kind}
                            </Badge>
                            <span className="font-semibold text-foreground">
                              {d.drugs.join(" + ")}
                            </span>
                            {d.coverageStatus && (
                              <span className="rounded border border-border bg-card px-1.5 py-0.5 text-[11px] text-muted-foreground">
                                {d.coverageStatus}
                              </span>
                            )}
                            <span className="ml-auto text-xs text-muted-foreground">
                              {d.source}
                            </span>
                          </div>
                          <p className="mt-2 leading-relaxed text-muted-foreground">{d.detail}</p>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        No medications or recorded allergies triggered safety alerts in this run.
                      </p>
                    )}
                  </CardContent>
                </GlassCard>
              </TabsContent>

              <TabsContent value="graph" className="space-y-4">
                <GlassCard>
                  <CardHeader className="pb-2">
                    <SectionTitle
                      icon={GitBranch}
                      title="Related conditions & entities"
                      hint={`${result.graph?.nodes?.length ?? 0} nodes · ${result.graph?.edges?.length ?? 0} edges`}
                      right={
                        <Button asChild size="sm" variant="outline">
                          <Link to="/graph">Open interactive graph</Link>
                        </Button>
                      }
                    />
                  </CardHeader>
                  <CardContent className="pt-1 text-xs">
                    {result.graph?.nodes?.length ? (
                      <div className="flex flex-wrap gap-2">
                        {result.graph.nodes.map((n) => (
                          <span
                            key={n.id}
                            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-subtle/70 px-2.5 py-1"
                            title={n.provenance?.guidelineSource}
                          >
                            <span className="font-medium capitalize text-primary">{n.type}</span>
                            <span className="text-foreground">{n.label}</span>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        No curated diseases matched above threshold (abstention preserved).
                      </p>
                    )}
                  </CardContent>
                </GlassCard>

                <GlassCard>
                  <CardHeader className="pb-2">
                    <SectionTitle
                      icon={Microscope}
                      title="Similar reference cases"
                      hint={`${result.cases?.length ?? 0} matched cases`}
                      right={
                        <Button asChild size="sm" variant="outline">
                          <Link to="/cases">Browse reference library</Link>
                        </Button>
                      }
                    />
                  </CardHeader>
                  <CardContent className="grid gap-2.5 pt-1 text-xs md:grid-cols-2">
                    {result.cases?.length ? (
                      result.cases.map((c) => (
                        <div
                          key={c.id}
                          className="space-y-1.5 rounded-lg border border-border bg-surface-subtle/50 p-3.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-foreground">{c.title}</span>
                            <Badge variant="outline" className="shrink-0">
                              {c.diagnosis}
                            </Badge>
                          </div>
                          <p className="line-clamp-2 text-muted-foreground">{c.presentation}</p>
                          <p className="font-medium text-primary">Outcome: {c.outcome}</p>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        No reference vignettes matched above threshold for this case.
                      </p>
                    )}
                  </CardContent>
                </GlassCard>
              </TabsContent>

              <TabsContent value="report" className="space-y-4">
                <GlassCard className="border-primary/25">
                  <CardHeader className="pb-2">
                    <SectionTitle
                      icon={ClipboardCheck}
                      title="Clinician review & attestation"
                      hint="Saved alongside the consultation for DECIDE-AI auditability"
                    />
                  </CardHeader>
                  <CardContent className="space-y-3 pt-2">
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          ["agree", "Agree with synthesis"],
                          ["partial", "Partial / modify"],
                          ["needs-workup", "Needs workup first"],
                          ["disagree", "Disagree / override"],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          aria-pressed={reviewStatus === val}
                          onClick={() => setReviewStatus(val)}
                          className={cn(
                            "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
                            reviewStatus === val
                              ? "border-primary bg-secondary text-primary"
                              : "border-border bg-card text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <Textarea
                      value={reviewNotes}
                      onChange={(e) => setReviewNotes(e.target.value)}
                      aria-label="Clinician review notes"
                      placeholder="Record clinical assessment, overrides, or bedside workup plan…"
                      rows={3}
                    />
                  </CardContent>
                </GlassCard>

                <GlassCard>
                  <CardHeader className="pb-2">
                    <SectionTitle
                      icon={FileText}
                      title="Report preview"
                      hint="Rendered deterministically from verified state"
                      right={
                        result.reportMarkdown ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              navigator.clipboard.writeText(result.reportMarkdown ?? "");
                              toast.success("Report Markdown copied");
                            }}
                          >
                            <Copy className="size-3.5" /> Copy Markdown
                          </Button>
                        ) : undefined
                      }
                    />
                  </CardHeader>
                  <CardContent className="prose prose-sm dark:prose-invert max-w-none pt-1">
                    {result.reportMarkdown ? (
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {result.reportMarkdown}
                      </ReactMarkdown>
                    ) : (
                      <p className="text-sm text-muted-foreground">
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
      {label && <p className="text-xs font-medium text-muted-foreground">{label}</p>}
      <ul className="mt-1 space-y-1">
        {items.map((it, i) => (
          <li key={i} className="flex gap-2 text-xs leading-relaxed text-foreground">
            <span className={color}>•</span>
            <span>{it}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
