import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { query, orderBy } from "firebase/firestore";
import { useAuthState } from "react-firebase-hooks/auth";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  FileText,
  GitBranch,
  Image as ImageIcon,
  Library,
  Pill,
  Plus,
  Search,
  Stethoscope,
  UserRound,
} from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { GlassCard, EmptyState, SectionTitle, ConfidenceBadge } from "@/components/medical-ui";
import { Button } from "@/components/ui/button";
import { CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getCollections,
  useTypedCollection,
  type ConsultationRecord,
  type ImagingRecord,
  type PatientRecord,
  type ReportRecord,
} from "@/lib/db";
import { consultRunStore } from "@/lib/consult-run-store";
import { auth } from "@/lib/firebase";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Overview of consultations, evidence retrieved, imaging studies and generated clinical reports.",
      },
      { property: "og:title", content: "Dashboard : MEDGUIDE AI" },
      {
        property: "og:description",
        content:
          "Your clinical intelligence overview: consultations, evidence, imaging and reports.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Dashboard" subtitle="Clinical workspace overview">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Dashboard load error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to load dashboard metrics."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry dashboard
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: Dashboard,
});

function Dashboard() {
  const navigate = useNavigate();
  const [user] = useAuthState(auth);
  const cols = user ? getCollections(user.uid) : null;
  const [searchQuery, setSearchQuery] = useState("");
  const [quickPrompt, setQuickPrompt] = useState("");
  const [page, setPage] = useState(0);
  const pageSize = 6;

  const [consultations, consultationsLoading] = useTypedCollection<ConsultationRecord>(
    cols ? query(cols.consultations, orderBy("createdAt", "desc")) : null,
  );
  const [patients, patientsLoading] = useTypedCollection<PatientRecord>(cols?.patients);
  const [reports, reportsLoading] = useTypedCollection<ReportRecord>(cols?.reports);
  const [imaging, imagingLoading] = useTypedCollection<ImagingRecord>(cols?.imaging);

  const filteredConsultations = searchQuery.trim()
    ? consultations.filter((c) => c.question.toLowerCase().includes(searchQuery.toLowerCase()))
    : consultations;

  const totalPages = Math.ceil(filteredConsultations.length / pageSize) || 1;
  const paginatedConsultations = filteredConsultations.slice(
    page * pageSize,
    (page + 1) * pageSize,
  );

  const isStatsLoading =
    consultationsLoading || patientsLoading || reportsLoading || imagingLoading;

  const evidenceCount = new Set(
    consultations.flatMap((c) => (c.result?.evidence ?? []).map((e) => e.id)),
  ).size;

  const stats = [
    { label: "Consultations", value: consultations.length, icon: Stethoscope, to: "/consultation" },
    { label: "Patients", value: patients.length, icon: UserRound, to: "/patient" },
    { label: "Sources", value: evidenceCount, icon: Library, to: "/literature" },
    { label: "Imaging", value: imaging.length, icon: ImageIcon, to: "/imaging" },
    { label: "Reports", value: reports.length, icon: FileText, to: "/reports" },
  ] as const;

  const bands = [
    { key: "High", label: "High confidence", bar: "bg-success" },
    { key: "Medium", label: "Medium confidence", bar: "bg-info" },
    { key: "Low", label: "Low confidence", bar: "bg-warning" },
    { key: "Insufficient evidence", label: "Insufficient evidence", bar: "bg-muted-foreground/45" },
  ].map((b) => ({
    ...b,
    count: consultations.filter((c) => c.result?.confidence?.band === b.key).length,
  }));

  const launchQuickConsult = (e: React.FormEvent) => {
    e.preventDefault();
    if (quickPrompt.trim()) {
      consultRunStore.setQuestion(quickPrompt.trim());
    }
    void navigate({ to: "/consultation" });
  };

  return (
    <AppShell title="Dashboard">
      {/* Editorial Clinical Command Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-border bg-card p-6 shadow-[0_1px_3px_rgba(17,24,28,0.04)] sm:p-7">
        <img
          src="/atlas/brain-atelier.jpg"
          alt=""
          aria-hidden="true"
          className="engraving pointer-events-none absolute -bottom-10 -right-8 hidden w-72 opacity-25 select-none md:block lg:right-4 lg:w-80 lg:opacity-35"
        />
        <div className="relative z-10 max-w-2xl">
          <p className="text-xs font-medium text-primary">Clinical decision support workspace</p>
          <h2 className="mt-1.5 font-atlas text-[clamp(1.75rem,2.8vw,2.45rem)] font-medium leading-[1.12] tracking-[-0.03em] text-foreground">
            Start a case review or inspect saved evidence.
          </h2>

          <form
            onSubmit={launchQuickConsult}
            className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center"
          >
            <div className="relative flex-1">
              <Stethoscope className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                aria-label="Start a quick clinical question"
                placeholder="Enter a de-identified clinical question to open in workbench…"
                className="h-10.5 pl-9.5 bg-background/70"
              />
            </div>
            <Button type="submit" className="h-10.5 shrink-0 px-4">
              <Plus className="size-4" />
              {quickPrompt.trim() ? "Open case" : "New consultation"}
            </Button>
          </form>
        </div>
      </section>

      {/* Unified Telemetry Strip */}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((s) => (
          <Link
            key={s.label}
            to={s.to}
            className="group flex flex-col justify-between rounded-xl border border-border bg-card p-4 shadow-[0_1px_2px_rgba(17,24,28,0.03)] transition-[border-color,background-color] duration-150 hover:border-primary/40 hover:bg-secondary/35"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground group-hover:text-foreground">
                {s.label}
              </span>
              <s.icon className="size-4 text-primary/80 group-hover:text-primary" />
            </div>
            <div className="mt-3">
              {isStatsLoading ? (
                <Skeleton className="h-7 w-12" />
              ) : (
                <span className="font-atlas text-3xl font-medium leading-none tabular-nums tracking-tight text-foreground">
                  {s.value}
                </span>
              )}
            </div>
          </Link>
        ))}
      </div>

      {/* Main Workspace Grid */}
      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
        <GlassCard>
          <CardHeader className="border-b border-border/70 pb-3.5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <SectionTitle
                title="Recent consultations"
                hint={
                  consultations.length
                    ? `${consultations.length} saved in workspace`
                    : "Completed cases appear here"
                }
              />
              {consultations.length > 0 && (
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPage(0);
                    }}
                    aria-label="Search consultations"
                    placeholder="Filter consultations…"
                    className="h-8.5 pl-8.5 text-xs"
                  />
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent className="pt-2">
            {consultationsLoading ? (
              <div className="space-y-2 py-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-3 rounded-lg border border-border/60 p-3"
                  >
                    <Skeleton className="size-8 rounded-lg" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-3/4" />
                      <Skeleton className="h-2.5 w-1/3" />
                    </div>
                    <Skeleton className="h-5 w-24 rounded-md" />
                  </div>
                ))}
              </div>
            ) : consultations.length === 0 ? (
              <div className="py-4">
                <EmptyState
                  icon={Stethoscope}
                  title="No consultations yet"
                  description="Run your first de-identified case to build a verifiable history of differentials and citations."
                  action={
                    <Button asChild size="sm">
                      <Link to="/consultation">Start consultation</Link>
                    </Button>
                  }
                />
              </div>
            ) : filteredConsultations.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                No consultations match &ldquo;{searchQuery}&rdquo;.
              </p>
            ) : (
              <div className="divide-y divide-border/70">
                {paginatedConsultations.map((c) => {
                  const sourceCount = c.result?.evidence?.length ?? 0;
                  return (
                    <Link
                      key={c.id}
                      to="/explainability"
                      search={{ id: String(c.id ?? "") }}
                      className="group -mx-2 flex flex-col items-start gap-2 rounded-lg px-2 py-3.5 transition-colors hover:bg-surface-subtle/70 sm:flex-row sm:items-center sm:gap-4"
                    >
                      <div className="flex w-full min-w-0 flex-1 items-center gap-3">
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-subtle text-primary group-hover:bg-secondary">
                          <Stethoscope className="size-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-foreground group-hover:text-primary">
                            {c.question}
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                            {new Date(c.createdAt).toLocaleDateString()} · {sourceCount}{" "}
                            {sourceCount === 1 ? "source" : "sources"}
                          </p>
                        </div>
                      </div>
                      {c.result?.confidence && (
                        <div className="shrink-0 self-end sm:self-center">
                          <ConfidenceBadge band={c.result.confidence.band} />
                        </div>
                      )}
                    </Link>
                  );
                })}

                {totalPages > 1 && (
                  <div className="flex items-center justify-between pt-3.5 text-xs text-muted-foreground">
                    <span className="tabular-nums">
                      Page {page + 1} of {totalPages} ({filteredConsultations.length} total)
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7.5 px-2"
                        disabled={page === 0}
                        onClick={() => setPage((p) => Math.max(0, p - 1))}
                        aria-label="Previous page"
                      >
                        <ChevronLeft className="size-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7.5 px-2"
                        disabled={page >= totalPages - 1}
                        onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                        aria-label="Next page"
                      >
                        <ChevronRight className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </GlassCard>

        <div className="space-y-5">
          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle title="Clinical tools" hint="Standalone verification utilities" />
            </CardHeader>
            <CardContent className="space-y-1">
              {[
                {
                  icon: Pill,
                  title: "Drug safety check",
                  desc: "RxNorm & openFDA interactions",
                  to: "/drugs",
                },
                {
                  icon: ImageIcon,
                  title: "Chest X-ray review",
                  desc: "Local QC & vision saliency",
                  to: "/imaging",
                },
                {
                  icon: GitBranch,
                  title: "Knowledge graph",
                  desc: "24 MeSH & ICD-10 pathways",
                  to: "/graph",
                },
                {
                  icon: Library,
                  title: "Literature search",
                  desc: "PubMed & Europe PMC",
                  to: "/literature",
                },
              ].map((q) => (
                <Link
                  key={q.to}
                  to={q.to}
                  className="group flex items-center gap-3 rounded-lg p-2.5 transition-colors hover:bg-surface-subtle"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
                    <q.icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground group-hover:text-primary">
                      {q.title}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{q.desc}</p>
                  </div>
                  <ArrowRight className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                </Link>
              ))}
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle title="Confidence calibration" hint="Across saved consultations" />
            </CardHeader>
            <CardContent className="space-y-3.5 pt-1">
              {bands.map(({ key, label, count, bar }) => {
                const pct = consultations.length
                  ? Math.round((100 * count) / consultations.length)
                  : 0;
                return (
                  <div key={key}>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">{label}</span>
                      <span className="font-mono text-muted-foreground tabular-nums">
                        {count} {consultations.length > 0 ? `(${pct}%)` : ""}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-surface-subtle">
                      <div
                        className={cn("h-full rounded-full transition-[width] duration-300", bar)}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </GlassCard>
        </div>
      </div>
    </AppShell>
  );
}
