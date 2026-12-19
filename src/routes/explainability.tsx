import { createFileRoute } from "@tanstack/react-router";
import { query, orderBy, limit, doc } from "firebase/firestore";
import { useAuthState } from "react-firebase-hooks/auth";
import { CheckCircle2, ScanEye, XCircle } from "lucide-react";
import { PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer } from "recharts";

import { AppShell } from "@/components/app-shell";
import {
  AgentPill,
  ConfidenceBadge,
  EmptyState,
  EvidenceItem,
  GlassCard,
  SectionTitle,
} from "@/components/medical-ui";
import { CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  getCollections,
  useTypedCollection,
  useTypedDocument,
  type ConsultationRecord,
} from "@/lib/db";
import { auth } from "@/lib/firebase";
import type { AgentId } from "@/lib/agents/types";

export const Route = createFileRoute("/explainability")({
  validateSearch: (search: Record<string, unknown>) => ({
    id: typeof search["id"] === "string" ? (search["id"] as string) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Evidence Audit : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Inspect supporting evidence, contradicting evidence, guidelines and confidence signals behind every consultation.",
      },
      { property: "og:title", content: "Evidence Audit : MEDGUIDE AI" },
      {
        property: "og:description",
        content:
          "Full reasoning traces, evidence and confidence signals behind every clinical answer.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Evidence audit" subtitle="Clinical reasoning traces">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Explainability trace error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to load reasoning trace for this consultation."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry trace
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: ExplainPage,
});

function ExplainPage() {
  const { id } = Route.useSearch();
  const [user] = useAuthState(auth);
  const cols = user ? getCollections(user.uid) : null;

  const [docData] = useTypedDocument<ConsultationRecord>(
    cols && id ? doc(cols.consultations, id) : null,
  );

  const [latestDocs] = useTypedCollection<ConsultationRecord>(
    cols && !id ? query(cols.consultations, orderBy("createdAt", "desc"), limit(1)) : null,
  );

  const record = id ? docData : latestDocs?.[0];
  const r = record?.result;

  const radar = r?.confidence
    ? [
        {
          metric: "Agreement",
          value: Math.round((r.confidence.sourceAgreement ?? 0) * 100),
        },
        { metric: "Guidelines", value: Math.round((r.confidence.guidelineAgreement ?? 0) * 100) },
        { metric: "Retrieval", value: Math.round((r.confidence.retrievalQuality ?? 0) * 100) },
        { metric: "Graph", value: Math.round((r.confidence.graphConsistency ?? 0) * 100) },
        {
          metric: "Complete",
          value: Math.round((r.confidence.evidenceCompleteness ?? 0) * 100),
        },
        { metric: "Safety", value: Math.round((1 - (r.confidence.hallucinationRisk ?? 0)) * 100) },
      ]
    : [];

  return (
    <AppShell
      title="Evidence audit"
      subtitle="Verify the supporting citations, counter-evidence and deterministic confidence signals."
      wide
      actions={r?.confidence ? <ConfidenceBadge band={r.confidence.band} /> : undefined}
    >
      {!record || !r ? (
        <EmptyState
          icon={ScanEye}
          title="No consultation to audit"
          description="Save a completed consultation to inspect its full reasoning path, retrieved evidence and confidence breakdown."
        />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-5">
            <GlassCard>
              <CardHeader className="border-b border-border/70 pb-3">
                <SectionTitle
                  title="Clinical question"
                  hint={new Date(record.createdAt).toLocaleString()}
                />
              </CardHeader>
              <CardContent className="pt-4">
                <p className="text-[15px] font-medium leading-relaxed text-foreground">
                  {record.question}
                </p>
                {r.explain?.why && (
                  <p className="mt-3.5 border-t border-border/70 pt-3.5 text-sm leading-relaxed text-muted-foreground">
                    {r.explain.why}
                  </p>
                )}
              </CardContent>
            </GlassCard>

            <div className="grid gap-4 md:grid-cols-2">
              <GlassCard>
                <CardHeader className="pb-2">
                  <SectionTitle icon={CheckCircle2} title="Supporting evidence" />
                </CardHeader>
                <CardContent className="space-y-2 pt-2">
                  {(r.explain?.supporting ?? []).map((s, i) => (
                    <p
                      key={i}
                      className="rounded-lg border border-success/25 bg-success/[0.06] px-3 py-2 text-xs leading-relaxed text-foreground"
                    >
                      {s}
                    </p>
                  ))}
                  {!r.explain?.supporting?.length && (
                    <p className="text-xs text-muted-foreground">None recorded.</p>
                  )}
                </CardContent>
              </GlassCard>

              <GlassCard>
                <CardHeader className="pb-2">
                  <SectionTitle icon={XCircle} title="Gaps & counter-evidence" />
                </CardHeader>
                <CardContent className="space-y-2 pt-2">
                  {(r.explain?.contradicting ?? []).map((s, i) => (
                    <p
                      key={i}
                      className="rounded-lg border border-destructive/25 bg-destructive/[0.06] px-3 py-2 text-xs leading-relaxed text-foreground"
                    >
                      {s}
                    </p>
                  ))}
                  {!r.explain?.contradicting?.length && (
                    <p className="text-xs text-muted-foreground">None recorded.</p>
                  )}
                </CardContent>
              </GlassCard>
            </div>

            {r.explain?.guidelines?.length ? (
              <GlassCard>
                <CardHeader className="pb-2">
                  <SectionTitle title="Guideline alignment" />
                </CardHeader>
                <CardContent className="space-y-1.5 pt-2">
                  {r.explain.guidelines.map((g, i) => (
                    <p key={i} className="text-sm leading-relaxed text-muted-foreground">
                      • {g}
                    </p>
                  ))}
                </CardContent>
              </GlassCard>
            ) : null}

            <GlassCard>
              <CardHeader className="border-b border-border/70 pb-3">
                <SectionTitle
                  title="Evidence trail"
                  hint={`${r.evidence.length} ${r.evidence.length === 1 ? "source" : "sources"}`}
                />
              </CardHeader>
              <CardContent className="grid gap-3 pt-4 md:grid-cols-2">
                {r.evidence.map((e) => (
                  <EvidenceItem key={e.id} source={e} />
                ))}
              </CardContent>
            </GlassCard>
          </div>

          <div className="space-y-5">
            {r.confidence && (
              <GlassCard>
                <CardHeader className="pb-2">
                  <SectionTitle title="Confidence signals" hint={r.confidence.reasoning} />
                </CardHeader>
                <CardContent className="h-[260px] pt-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={radar} outerRadius="70%">
                      <PolarGrid stroke="var(--color-border)" />
                      <PolarAngleAxis
                        dataKey="metric"
                        tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
                      />
                      <Radar
                        dataKey="value"
                        stroke="var(--color-primary)"
                        fill="var(--color-primary)"
                        fillOpacity={0.22}
                      />
                    </RadarChart>
                  </ResponsiveContainer>
                </CardContent>
              </GlassCard>
            )}

            <GlassCard>
              <CardHeader className="pb-2">
                <SectionTitle title="Agent trace" hint="Step-by-step verification pipeline" />
              </CardHeader>
              <CardContent className="space-y-2 pt-2">
                {r.traces.map((t) => (
                  <AgentPill
                    key={t.agent}
                    agent={t.agent as AgentId}
                    status={t.status}
                    {...(t.summary ? { summary: t.summary } : {})}
                  />
                ))}
              </CardContent>
            </GlassCard>
          </div>
        </div>
      )}
    </AppShell>
  );
}
