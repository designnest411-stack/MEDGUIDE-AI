import { useState, useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  FlaskConical,
  FileText,
  Download,
  CheckCircle2,
  ShieldCheck,
  Brain,
  Search,
  Clock,
  Layers,
  BookOpen,
  Filter,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { AppShell } from "@/components/app-shell";
import { GlassCard, SectionTitle } from "@/components/medical-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  BENCHMARK_RESULTS,
  BENCHMARK_VIGNETTES,
  EMPIRICAL_COMPONENT_EVAL,
  LATENCY_STAGES,
  MODEL_FACTS_SPEC,
  PAPER_CASE_STUDIES,
  type BenchmarkArchitecture,
} from "@/lib/research/benchmark-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/research")({
  head: () => ({
    meta: [
      { title: "Research : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Simulated comparative benchmark results across 50 multi-system clinical reference vignettes comparing Zero-Shot LLM, Vector RAG, Graph RAG, and Agentic Graph RAG.",
      },
      { property: "og:title", content: "Research : MEDGUIDE AI" },
      {
        property: "og:description",
        content:
          "Full research paper evaluation, deterministic verification checks, and multi-specialty clinical benchmark suite.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Research" subtitle="Empirical evaluation">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Research suite error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to load research benchmark datasets."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry benchmarks
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: ResearchPage,
});

function ResearchPage() {
  const [selectedDomain, setSelectedDomain] = useState<string>("All");
  const [vignetteSearch, setVignetteSearch] = useState<string>("");
  const [selectedVignetteId, setSelectedVignetteId] = useState<string>("card-001");

  const architecturesList = useMemo(
    () => Object.values(BENCHMARK_RESULTS.architectures) as BenchmarkArchitecture[],
    [],
  );

  const chartData = useMemo(() => {
    return architecturesList.map((a) => ({
      name: a.name.replace(" (MEDGUIDE AI)", "").replace(" (Zero-Shot)", ""),
      grounding: a.meanGrounding,
      safety: a.meanSafety,
      explainability: a.meanExplainability,
      ghostCitation: a.meanGhostCitation,
    }));
  }, [architecturesList]);

  const domainChartData = useMemo(() => {
    return Object.entries(BENCHMARK_RESULTS.domainBreakdown).map(([domain, stats]) => ({
      domain,
      grounding: stats.grounding ?? stats.meanGrounding ?? 0,
      safety: stats.safety ?? stats.meanSafety ?? 0,
      explainability: stats.explainability ?? stats.meanExplainability ?? 0,
      cases: stats.count ?? 0,
    }));
  }, []);

  const domains = useMemo(() => {
    return ["All", ...Object.keys(BENCHMARK_RESULTS.domainBreakdown)];
  }, []);

  const filteredVignettes = useMemo(() => {
    return BENCHMARK_VIGNETTES.filter((v) => {
      const matchDomain = selectedDomain === "All" || v.domain === selectedDomain;
      const q = vignetteSearch.toLowerCase().trim();
      const matchSearch =
        !q ||
        v.title.toLowerCase().includes(q) ||
        v.presentation.toLowerCase().includes(q) ||
        v.domain.toLowerCase().includes(q) ||
        v.id.toLowerCase().includes(q);
      return matchDomain && matchSearch;
    });
  }, [selectedDomain, vignetteSearch]);

  const activeVignette = useMemo(() => {
    return BENCHMARK_VIGNETTES.find((v) => v.id === selectedVignetteId) || BENCHMARK_VIGNETTES[0]!;
  }, [selectedVignetteId]);

  return (
    <AppShell
      title="Research"
      subtitle="Deterministic verification checks and simulated architectural benchmarks across 50 vignettes."
      actions={
        <Button asChild size="sm" variant="outline">
          <a href="/paper/main.pdf" target="_blank" rel="noopener noreferrer">
            <Download className="size-3.5" /> Manuscript PDF
          </a>
        </Button>
      }
    >
      {/* Publication Monograph Header */}
      <section className="mb-5 rounded-2xl border border-border bg-card p-6 shadow-[0_1px_2px_rgba(17,24,28,0.04)] sm:p-7">
        <p className="text-xs font-semibold text-primary">Research manuscript</p>
        <h2 className="mt-2 max-w-4xl font-atlas text-2xl font-medium leading-snug tracking-tight text-foreground sm:text-3xl">
          Agentic Graph RAG for Explainable Multimodal Clinical Decision Support with Verifiable
          Evidence and Client-Side Radiographic Saliency
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Vikram Kadam, Keshav Mittal, Sandesh Phad, Tejas Shidam and Madhuri Pagale · Department of
          Computer Science &amp; Engineering (AI &amp; ML), PCCOE Pune
        </p>

        <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-warning/25 bg-warning/[0.06] px-4 py-3 text-xs leading-relaxed text-warning">
          <FlaskConical className="mt-0.5 size-4 shrink-0" />
          <p>
            <strong>Simulated architectural comparison.</strong> Comparative grounding, safety,
            explainability and ghost-citation figures model architectural trade-offs across 50
            teaching vignettes and cannot be cited as clinical trial outcomes.
          </p>
        </div>
      </section>

      {/* Deterministic Verification Checks */}
      <GlassCard className="mb-5">
        <CardHeader className="border-b border-border/70 pb-3">
          <SectionTitle
            icon={ShieldCheck}
            title="Measured deterministic checks"
            hint={`Executed across ${EMPIRICAL_COMPONENT_EVAL.vignettesEvaluated} vignettes in ${EMPIRICAL_COMPONENT_EVAL.executionMs} ms (npm run eval)`}
          />
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 pt-4 sm:grid-cols-3 xl:grid-cols-6">
          {[
            {
              label: "Ghost cit. blocked",
              value: `${EMPIRICAL_COMPONENT_EVAL.ghostCitationsBlockedPct}%`,
              sub: `${EMPIRICAL_COMPONENT_EVAL.ghostCitationsInjected} injected`,
              accent: "text-success",
            },
            {
              label: "Allergy hazards",
              value: `${EMPIRICAL_COMPONENT_EVAL.allergyDetectionPassPct}%`,
              sub: `${EMPIRICAL_COMPONENT_EVAL.allergyDetectionCasesTested} allergy cases`,
              accent: "text-success",
            },
            {
              label: "Report round-trip",
              value: `${EMPIRICAL_COMPONENT_EVAL.reportRoundTripPassPct}%`,
              sub: "0 leaked IDs",
              accent: "text-success",
            },
            {
              label: "KG curated match",
              value: `${EMPIRICAL_COMPONENT_EVAL.kgMatchRatePct}%`,
              sub: "24 conditions",
              accent: "text-primary",
            },
            {
              label: "Injection guard",
              value: `${EMPIRICAL_COMPONENT_EVAL.promptInjectionBlockedPct}%`,
              sub: "Adversarial probes",
              accent: "text-success",
            },
            {
              label: "OOD abstention",
              value: EMPIRICAL_COMPONENT_EVAL.oodAbstentionPassed ? "PASS" : "FAIL",
              sub: "Score 0 returns []",
              accent: "text-success",
            },
          ].map((m) => (
            <div key={m.label} className="rounded-lg bg-surface-subtle/70 p-3">
              <p className="text-xs text-muted-foreground">{m.label}</p>
              <p className={cn("mt-1 font-atlas text-2xl font-medium tabular-nums", m.accent)}>
                {m.value}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">{m.sub}</p>
            </div>
          ))}
        </CardContent>
      </GlassCard>

      {/* Simulated Summary Metrics */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Evidence grounding",
            value: "90.3%",
            delta: "+70.5% vs Zero-Shot",
            icon: BookOpen,
          },
          {
            label: "Safety compliance",
            value: "92.2%",
            delta: "+57.6% vs Zero-Shot",
            icon: ShieldCheck,
          },
          {
            label: "Explainability score",
            value: "95.2%",
            delta: "+80.9% vs Zero-Shot",
            icon: Brain,
          },
          {
            label: "Ghost citation rate",
            value: "0.0%",
            delta: "-78.4% vs Zero-Shot",
            icon: CheckCircle2,
          },
        ].map((s) => (
          <GlassCard key={s.label} className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{s.label}</span>
              <s.icon className="size-4 text-primary" />
            </div>
            <p className="mt-2 font-atlas text-3xl font-medium tabular-nums text-foreground">
              {s.value}
            </p>
            <p className="mt-1 text-xs font-medium text-success">{s.delta}</p>
          </GlassCard>
        ))}
      </div>

      {/* Research Tabs */}
      <Tabs defaultValue="comparative" className="space-y-5">
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4">
          <TabsTrigger value="comparative">Comparison</TabsTrigger>
          <TabsTrigger value="domains">Specialties</TabsTrigger>
          <TabsTrigger value="vignettes">50 vignettes</TabsTrigger>
          <TabsTrigger value="governance">Model &amp; WHO</TabsTrigger>
        </TabsList>

        <TabsContent value="comparative" className="space-y-5">
          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle
                icon={FlaskConical}
                title="Architecture comparison"
                hint="Simulated evaluation across 50 multi-system clinical vignettes (n=50)"
              />
            </CardHeader>
            <CardContent className="pt-2">
              <div className="h-[340px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 16, right: 20, left: 0, bottom: 16 }}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--color-border)"
                      opacity={0.7}
                    />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
                      unit="%"
                    />
                    <Tooltip
                      contentStyle={{
                        background: "var(--color-popover)",
                        border: "1px solid var(--color-border)",
                        borderRadius: 10,
                        fontSize: 12,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12, paddingTop: 10 }} />
                    <Bar
                      isAnimationActive={false}
                      dataKey="grounding"
                      name="Evidence grounding (%)"
                      fill="var(--color-chart-1)"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      isAnimationActive={false}
                      dataKey="safety"
                      name="Safety compliance (%)"
                      fill="var(--color-chart-2)"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      isAnimationActive={false}
                      dataKey="explainability"
                      name="Explainability (%)"
                      fill="var(--color-chart-4)"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      isAnimationActive={false}
                      dataKey="ghostCitation"
                      name="Ghost citation (%)"
                      fill="var(--color-chart-5)"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle
                icon={FileText}
                title="Table I: Benchmark comparison across 50 vignettes"
                hint="Mean ± SD with [95% CI]"
              />
            </CardHeader>
            <CardContent className="pt-2">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Architecture</TableHead>
                    <TableHead>Grounding</TableHead>
                    <TableHead>Safety</TableHead>
                    <TableHead>Explainability</TableHead>
                    <TableHead>Latency</TableHead>
                    <TableHead>Ghost cit.</TableHead>
                    <TableHead>Primary failure mode</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {architecturesList.map((a) => {
                    const isProposed = a.name.includes("Agentic Graph RAG");
                    return (
                      <TableRow key={a.name} className={isProposed ? "bg-secondary/45" : ""}>
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-1.5">
                            {isProposed && (
                              <CheckCircle2 className="size-4 shrink-0 text-primary" />
                            )}
                            <span>{a.name}</span>
                          </div>
                        </TableCell>
                        <TableCell className="tabular-nums">
                          <div className="font-medium">{(a.meanGrounding ?? 0).toFixed(1)}%</div>
                          <div className="text-xs text-muted-foreground">
                            ± {a.sdGrounding} [{a.ci95Grounding.join(", ")}]
                          </div>
                        </TableCell>
                        <TableCell className="tabular-nums">
                          <div className="font-medium">{(a.meanSafety ?? 0).toFixed(1)}%</div>
                          <div className="text-xs text-muted-foreground">
                            ± {a.sdSafety} [{a.ci95Safety.join(", ")}]
                          </div>
                        </TableCell>
                        <TableCell className="tabular-nums">
                          <div className="font-medium">
                            {(a.meanExplainability ?? 0).toFixed(1)}%
                          </div>
                          <div className="text-xs text-muted-foreground">
                            ± {a.sdExplainability} [{a.ci95Explainability.join(", ")}]
                          </div>
                        </TableCell>
                        <TableCell className="tabular-nums">
                          <span>{(a.meanLatency ?? 0).toFixed(2)}s</span>
                          <span className="ml-1 text-xs text-muted-foreground">
                            ± {a.sdLatency}
                          </span>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={cn(
                              "font-mono tabular-nums",
                              a.meanGhostCitation === 0
                                ? "border-success/35 bg-success/10 text-success"
                                : "border-destructive/35 bg-destructive/10 text-destructive",
                            )}
                          >
                            {(a.meanGhostCitation ?? 0).toFixed(1)}%
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-[230px] text-xs text-muted-foreground">
                          {a.primaryFailureMode}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle
                icon={Clock}
                title="Table III: Sub-component latency profile"
                hint="Per-stage execution timing (14.80s end-to-end)"
              />
            </CardHeader>
            <CardContent className="pt-2">
              <div className="grid items-center gap-6 md:grid-cols-2">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Pipeline stage</TableHead>
                      <TableHead className="w-[100px] text-right">Latency</TableHead>
                      <TableHead className="w-[90px] text-right">% total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {LATENCY_STAGES.map((s) => (
                      <TableRow key={s.stage}>
                        <TableCell className="text-xs font-medium">{s.stage}</TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {(s.seconds ?? 0).toFixed(2)}s
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs text-muted-foreground tabular-nums">
                          {(s.percentage ?? 0).toFixed(1)}%
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="border-t-2 bg-surface-subtle/60 font-semibold">
                      <TableCell>End-to-end total</TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        14.80s
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        100.0%
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>

                <div className="space-y-3 rounded-xl bg-surface-subtle/60 p-5">
                  <h3 className="text-sm font-semibold text-foreground">
                    Verification latency trade-off
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    End-to-end execution prioritizes live biomedical retrieval (PubMed, Europe PMC,
                    WHO) and independent entailment auditing over sub-second unverified output.
                  </p>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    For time-critical lookups, standalone modules like Drug safety (1.80s) and local
                    radiograph QC (0.45s) execute independently without full synthesis latency.
                  </p>
                </div>
              </div>
            </CardContent>
          </GlassCard>
        </TabsContent>

        <TabsContent value="domains" className="space-y-5">
          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle
                icon={Layers}
                title="Table II: Specialty domain performance"
                hint="Agentic Graph RAG across 5 clinical domains (n=50)"
              />
            </CardHeader>
            <CardContent className="pt-2">
              <div className="grid gap-6 md:grid-cols-2">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Specialty</TableHead>
                      <TableHead className="w-[70px] text-right">Cases</TableHead>
                      <TableHead className="w-[95px] text-right">Grounding</TableHead>
                      <TableHead className="w-[90px] text-right">Safety</TableHead>
                      <TableHead className="w-[90px] text-right">Explain.</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {domainChartData.map((d) => (
                      <TableRow key={d.domain}>
                        <TableCell className="text-xs font-medium">{d.domain}</TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {d.cases}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs font-medium text-primary tabular-nums">
                          {(d.grounding ?? 0).toFixed(1)}%
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs font-medium text-success tabular-nums">
                          {(d.safety ?? 0).toFixed(1)}%
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {(d.explainability ?? 0).toFixed(1)}%
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="border-t-2 bg-surface-subtle/60 font-semibold">
                      <TableCell>Overall mean</TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        50
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs text-primary tabular-nums">
                        90.0%
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs text-success tabular-nums">
                        92.0%
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        95.0%
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>

                <div className="h-[250px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={domainChartData}
                      margin={{ top: 10, right: 10, left: 0, bottom: 20 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--color-border)"
                        opacity={0.7}
                      />
                      <XAxis
                        dataKey="domain"
                        tick={{ fontSize: 10, fill: "var(--color-muted-foreground)" }}
                      />
                      <YAxis
                        domain={[80, 100]}
                        tick={{ fontSize: 10, fill: "var(--color-muted-foreground)" }}
                        unit="%"
                      />
                      <Tooltip
                        contentStyle={{
                          background: "var(--color-popover)",
                          border: "1px solid var(--color-border)",
                          borderRadius: 8,
                          fontSize: 11,
                        }}
                      />
                      <Bar
                        isAnimationActive={false}
                        dataKey="grounding"
                        name="Grounding"
                        fill="var(--color-chart-1)"
                        radius={[3, 3, 0, 0]}
                      />
                      <Bar
                        isAnimationActive={false}
                        dataKey="safety"
                        name="Safety"
                        fill="var(--color-chart-2)"
                        radius={[3, 3, 0, 0]}
                      />
                      <Bar
                        isAnimationActive={false}
                        dataKey="explainability"
                        name="Explainability"
                        fill="var(--color-chart-4)"
                        radius={[3, 3, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle
                icon={BookOpen}
                title="Representative clinical case studies"
                hint="End-to-end execution traces illustrating citation grounding and safety blocks"
              />
            </CardHeader>
            <CardContent className="grid gap-4 pt-2 md:grid-cols-2">
              {PAPER_CASE_STUDIES.map((c) => (
                <div
                  key={c.id}
                  className="space-y-3 rounded-xl border border-border bg-surface-subtle/45 p-4"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5">
                    <h3 className="text-sm font-semibold text-foreground">{c.scenario}</h3>
                    <Badge variant="outline" className="shrink-0 text-[11px]">
                      Trace study
                    </Badge>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-muted-foreground">Presentation</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-foreground">
                      {c.presentation}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-muted-foreground">
                      Prioritized differentials
                    </p>
                    <ul className="mt-1 space-y-0.5 text-xs text-foreground">
                      {c.prioritizedDifferentials.map((d) => (
                        <li key={d} className="flex items-center gap-2">
                          <span className="size-1.5 rounded-full bg-primary" />
                          {d}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-muted-foreground">Grounded citations</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {c.groundedCitations.map((cite) => (
                        <span
                          key={cite}
                          className="rounded border border-success/30 bg-success/10 px-1.5 py-0.5 font-mono text-[11px] text-success"
                        >
                          {cite}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-lg border border-warning/30 bg-warning/[0.06] px-3 py-2 text-xs font-medium text-warning">
                    {c.safetyAuditFlags}
                  </div>
                </div>
              ))}
            </CardContent>
          </GlassCard>
        </TabsContent>

        <TabsContent value="vignettes" className="space-y-5">
          <GlassCard>
            <CardHeader className="border-b border-border/70 pb-3.5">
              <SectionTitle
                icon={Search}
                title="50-vignette benchmark dataset"
                hint="Inspect ground-truth differentials, contraindications and expected citations"
              />
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    aria-label="Search vignettes"
                    placeholder="Search condition, presentation, age, or ID…"
                    value={vignetteSearch}
                    onChange={(e) => setVignetteSearch(e.target.value)}
                    className="h-9 pl-9 text-xs"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Filter className="mr-1 size-3.5 text-muted-foreground" />
                  {domains.map((d) => (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={selectedDomain === d}
                      onClick={() => setSelectedDomain(d)}
                      className={cn(
                        "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                        selectedDomain === d
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid items-start gap-5 lg:grid-cols-12">
                <div className="max-h-[580px] space-y-2 overflow-y-auto pr-1 lg:col-span-5">
                  <p className="text-xs text-muted-foreground">
                    Showing {filteredVignettes.length} of 50 vignettes
                  </p>
                  {filteredVignettes.map((v) => {
                    const isSelected = v.id === activeVignette.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedVignetteId(v.id)}
                        className={cn(
                          "w-full rounded-lg border p-3 text-left transition-colors",
                          isSelected
                            ? "border-primary/45 bg-secondary/70"
                            : "border-border bg-card hover:bg-surface-subtle/60",
                        )}
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-mono font-medium text-primary">
                            {v.id} · {v.domain}
                          </span>
                          <span className="text-muted-foreground">
                            {v.age}y {v.sex}
                          </span>
                        </div>
                        <h4 className="mt-1 line-clamp-1 text-xs font-semibold text-foreground">
                          {v.title}
                        </h4>
                        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                          {v.presentation}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-4 rounded-xl border border-border bg-card p-5 lg:col-span-7">
                  <div className="border-b border-border/70 pb-3">
                    <div className="flex items-center gap-2">
                      <Badge variant="default">{activeVignette.domain}</Badge>
                      <span className="font-mono text-xs text-muted-foreground">
                        {activeVignette.id}
                      </span>
                    </div>
                    <h3 className="mt-2 font-atlas text-xl font-medium text-foreground">
                      {activeVignette.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {activeVignette.age} years old ({activeVignette.sex})
                    </p>
                  </div>

                  <div>
                    <h4 className="text-xs font-medium text-muted-foreground">
                      Clinical presentation
                    </h4>
                    <p className="mt-1 text-sm leading-relaxed text-foreground">
                      {activeVignette.presentation}
                    </p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg bg-surface-subtle/70 p-3">
                      <h4 className="text-xs font-medium text-muted-foreground">Vital signs</h4>
                      <p className="mt-1 text-xs leading-relaxed text-foreground">
                        {activeVignette.vitals}
                      </p>
                    </div>
                    <div className="rounded-lg bg-surface-subtle/70 p-3">
                      <h4 className="text-xs font-medium text-muted-foreground">Labs &amp; ECG</h4>
                      <p className="mt-1 text-xs leading-relaxed text-foreground">
                        {activeVignette.labs}
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <h4 className="text-xs font-medium text-muted-foreground">
                        Active medications
                      </h4>
                      <p className="mt-0.5 text-xs text-foreground">{activeVignette.medications}</p>
                    </div>
                    <div>
                      <h4 className="text-xs font-medium text-muted-foreground">
                        Documented allergies
                      </h4>
                      <p className="mt-0.5 text-xs text-foreground">{activeVignette.allergies}</p>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-medium text-muted-foreground">
                      Reference ground-truth differentials
                    </h4>
                    <div className="mt-1.5 space-y-1.5">
                      {activeVignette.referenceDifferentials.map((ref) => (
                        <div
                          key={ref.condition}
                          className="flex items-center justify-between rounded-lg border border-border/80 bg-surface-subtle/40 px-3 py-2 text-xs"
                        >
                          <span className="font-medium text-foreground">{ref.condition}</span>
                          <Badge
                            variant="outline"
                            className={cn(
                              "capitalize",
                              ref.likelihood === "high"
                                ? "border-success/35 bg-success/10 text-success"
                                : ref.likelihood === "moderate"
                                  ? "border-warning/35 bg-warning/10 text-warning"
                                  : "text-muted-foreground",
                            )}
                          >
                            {ref.likelihood}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold text-destructive">
                      True safety contraindications
                    </h4>
                    <ul className="mt-1.5 space-y-1.5">
                      {activeVignette.trueContraindications.map((c) => (
                        <li
                          key={c}
                          className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/[0.06] px-3 py-2 text-xs text-foreground"
                        >
                          <span className="font-bold text-destructive">!</span>
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h4 className="text-xs font-medium text-muted-foreground">
                      Expected biomedical citations
                    </h4>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {activeVignette.expectedCitations.map((cite) => (
                        <span
                          key={cite}
                          className="rounded border border-success/30 bg-success/10 px-2 py-0.5 font-mono text-[11px] text-success"
                        >
                          {cite}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </GlassCard>
        </TabsContent>

        <TabsContent value="governance" className="space-y-5">
          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle
                icon={ShieldCheck}
                title="Table VI: Model Facts specification"
                hint="Following the clinical ML transparency framework (Sendak et al., npj Digital Medicine)"
              />
            </CardHeader>
            <CardContent className="pt-2">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[210px]">Dimension</TableHead>
                    <TableHead>Clinical &amp; operational boundary</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {MODEL_FACTS_SPEC.map((m) => (
                    <TableRow key={m.dimension}>
                      <TableCell className="font-mono text-xs font-semibold">
                        {m.dimension}
                      </TableCell>
                      <TableCell className="text-xs leading-relaxed text-foreground">
                        {m.specification}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle
                icon={CheckCircle2}
                title="WHO 2024 LMM guidance alignment"
                hint="Core clinical AI safety principles"
              />
            </CardHeader>
            <CardContent className="grid gap-4 pt-2 md:grid-cols-3">
              {[
                {
                  title: "Human-in-the-loop boundary",
                  body: "Strict non-autonomous operation. Every output requires review and attestation by a qualified clinician.",
                },
                {
                  title: "Verifiable provenance",
                  body: "Diagnostic assertions map to CEBM-graded citations; unverified or ghost identifiers are pruned deterministically.",
                },
                {
                  title: "Local QC & de-identified vision",
                  body: "Radiograph quality/OOD gates and optional ONNX localization run client-side before any opt-in Vision request.",
                },
              ].map((item) => (
                <div key={item.title} className="rounded-xl bg-surface-subtle/60 p-4">
                  <h4 className="text-sm font-semibold text-foreground">{item.title}</h4>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {item.body}
                  </p>
                </div>
              ))}
            </CardContent>
          </GlassCard>
        </TabsContent>
      </Tabs>
    </AppShell>
  );
}
