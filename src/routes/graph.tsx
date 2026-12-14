import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ExternalLink, GitBranch, ShieldCheck } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { GlassCard, SectionTitle } from "@/components/medical-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { query, orderBy, limit } from "firebase/firestore";
import { useAuthState } from "react-firebase-hooks/auth";

import { getCollections, useTypedCollection, type ConsultationRecord } from "@/lib/db";
import { auth } from "@/lib/firebase";
import {
  DISEASES,
  NODE_COLORS,
  buildGraph,
  getDiseaseProvenance,
  linkEvidenceToGraph,
  matchDiseases,
} from "@/lib/medical/graph";
import type { GraphNode } from "@/lib/agents/types";
import type { Edge, Node } from "@xyflow/react";

// Lazy-load React Flow: it's a large bundle (~350 kB) only needed on this page
const ReactFlowGraph = lazy(() => import("@/components/react-flow-graph"));

export const Route = createFileRoute("/graph")({
  head: () => ({
    meta: [
      { title: "Knowledge Graph : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Explore provenance-linked relationships between diseases, symptoms, risk factors, drugs, treatments and complications.",
      },
      { property: "og:title", content: "Knowledge Graph : MEDGUIDE AI" },
      {
        property: "og:description",
        content:
          "An interactive clinical knowledge graph connecting MeSH/ICD-10 conditions to guidelines, evidence, and contraindications.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Knowledge Graph" subtitle="Clinical entity network">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Knowledge Graph Error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to load clinical knowledge topology."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry Graph
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: GraphPage,
});

function GraphPage() {
  const [selected, setSelected] = useState<string>(DISEASES[0]!.id);
  const [filterText, setFilterText] = useState("");
  const [inspectedNode, setInspectedNode] = useState<GraphNode | null>(null);
  const [linkConsultEvidence, setLinkConsultEvidence] = useState(true);

  const [user] = useAuthState(auth);
  const cols = user ? getCollections(user.uid) : null;
  const [consultationsDocs] = useTypedCollection<ConsultationRecord>(
    cols ? query(cols.consultations, orderBy("createdAt", "desc"), limit(1)) : null,
  );
  const lastConsult = consultationsDocs?.[0];

  const syncedRef = useRef(false);
  useEffect(() => {
    if (syncedRef.current || !lastConsult) return;
    const text = [
      lastConsult.question,
      ...(lastConsult.result?.reasoning?.differentials ?? []).map(
        (d: { condition: string }) => d.condition,
      ),
    ].join(" ");
    const hit = matchDiseases(text, 1)[0];
    if (hit) {
      syncedRef.current = true;
      setSelected(hit.id);
    }
  }, [lastConsult]);

  const filteredDiseases = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return DISEASES;
    return DISEASES.filter((d) => d.label.toLowerCase().includes(q));
  }, [filterText]);

  const activeDisease = useMemo(
    () => DISEASES.find((d) => d.id === selected) ?? DISEASES[0]!,
    [selected],
  );
  const activeProvenance = useMemo(() => getDiseaseProvenance(selected), [selected]);

  const { nodes, edges, rawNodeMap } = useMemo(() => {
    let g = buildGraph([selected]);
    const latestEvidence = lastConsult?.result?.evidence ?? [];
    if (linkConsultEvidence && latestEvidence.length) {
      g = linkEvidenceToGraph(g, [activeDisease], latestEvidence, 3);
    }

    const byType: Record<string, number> = {};
    const columns: Record<string, number> = {
      disease: 0,
      symptom: 1,
      risk: 2,
      lab: 3,
      drug: 4,
      treatment: 5,
      contraindication: 6,
      complication: 7,
      evidence: 8,
    };

    const nodeLookup = new Map<string, GraphNode>(g.nodes.map((n) => [n.id, n]));

    const rfNodes: Node[] = g.nodes.map((n) => {
      const col = columns[n.type] ?? 0;
      const row = (byType[n.type] = (byType[n.type] ?? 0) + 1);
      return {
        id: n.id,
        position: { x: col * 230, y: row * 78 },
        data: { label: n.label },
        style: {
          background: "var(--card)",
          color: "var(--card-foreground)",
          border: `1.5px solid ${NODE_COLORS[n.type]}`,
          borderRadius: 10,
          fontSize: 11,
          padding: "6px 10px",
          width: 195,
          boxShadow: "0 1px 3px rgba(0, 0, 0, 0.08)",
        },
      };
    });

    const rfEdges: Edge[] = g.edges.map((e) => {
      const isEvidence = e.status === "retrieved-evidence";
      return {
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label ?? "",
        animated: isEvidence,
        style: {
          stroke: isEvidence ? "var(--color-primary)" : "var(--muted-foreground)",
          strokeOpacity: isEvidence ? 0.75 : 0.4,
          strokeDasharray: isEvidence ? "5 4" : undefined,
        },
        labelStyle: { fill: "var(--muted-foreground)", fontSize: 9 },
      };
    });

    return { nodes: rfNodes, edges: rfEdges, rawNodeMap: nodeLookup };
  }, [selected, activeDisease, linkConsultEvidence, lastConsult]);

  return (
    <AppShell
      title="Knowledge Graph"
      subtitle="Provenance-tagged disease, symptom, drug, contraindication & evidence pathways"
      wide
    >
      <div className="grid gap-4 lg:grid-cols-[270px_1fr]">
        <GlassCard>
          <CardHeader className="pb-2">
            <SectionTitle icon={GitBranch} title="Conditions" hint={`${DISEASES.length} curated`} />
          </CardHeader>
          <CardContent className="space-y-2">
            <Input
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter conditions..."
              className="h-8 text-xs"
            />
            {lastConsult?.result?.evidence?.length ? (
              <button
                type="button"
                onClick={() => setLinkConsultEvidence((prev) => !prev)}
                className={`w-full rounded-md border px-2.5 py-1.5 text-left text-[0.68rem] transition-colors ${
                  linkConsultEvidence
                    ? "border-primary/50 bg-primary/10 text-primary"
                    : "border-border/60 text-muted-foreground hover:text-foreground"
                }`}
              >
                {linkConsultEvidence
                  ? "Linking latest consult evidence"
                  : "Link latest consult evidence"}
              </button>
            ) : null}
            <div className="max-h-[42vh] space-y-1.5 overflow-y-auto pr-1">
              {filteredDiseases.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setSelected(d.id);
                    setInspectedNode(null);
                  }}
                  className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition-colors touch-manipulation active:scale-[0.99] ${
                    selected === d.id
                      ? "border-primary/50 bg-primary/10 text-primary font-medium"
                      : "border-border/60 bg-card/40 hover:border-primary/30"
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
            <div className="pt-2">
              <p className="mb-1.5 text-[0.68rem] uppercase tracking-wider text-muted-foreground">
                Legend (click any node to inspect)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(NODE_COLORS).map(([type, color]) => (
                  <Badge
                    key={type}
                    variant="outline"
                    className="text-[0.6rem]"
                    style={{ borderColor: color, color }}
                  >
                    {type}
                  </Badge>
                ))}
              </div>
            </div>
          </CardContent>
        </GlassCard>

        <div className="space-y-3">
          <GlassCard>
            <CardContent className="p-3.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                <span className="font-semibold text-foreground">
                  {inspectedNode ? inspectedNode.label : activeDisease.label}
                </span>
                <Badge variant="outline" className="font-mono text-[0.62rem]">
                  {(inspectedNode?.provenance ?? activeProvenance).status === "retrieved-evidence"
                    ? "Live Retrieved Evidence"
                    : "Curated Guideline Reference"}
                </Badge>
                {!inspectedNode && activeProvenance.meshId && (
                  <Badge variant="outline" className="font-mono text-[0.62rem]">
                    MeSH: {activeProvenance.meshId}
                  </Badge>
                )}
                {!inspectedNode && activeProvenance.icd10 && (
                  <Badge variant="outline" className="font-mono text-[0.62rem]">
                    ICD-10: {activeProvenance.icd10}
                  </Badge>
                )}
                <span className="ml-auto font-mono text-[0.65rem] text-muted-foreground">
                  Verified: {(inspectedNode?.provenance ?? activeProvenance).lastVerified}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-muted-foreground">
                <span>
                  Source: {(inspectedNode?.provenance ?? activeProvenance).guidelineSource}
                </span>
                {(inspectedNode?.provenance ?? activeProvenance).guidelineUrl && (
                  <a
                    href={(inspectedNode?.provenance ?? activeProvenance).guidelineUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-[0.68rem] text-primary hover:underline"
                  >
                    Open source <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {inspectedNode && (
                  <button
                    type="button"
                    onClick={() => setInspectedNode(null)}
                    className="ml-auto font-mono text-[0.68rem] text-primary hover:underline"
                  >
                    Reset to disease provenance
                  </button>
                )}
              </div>
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardContent className="h-[52vh] sm:h-[64vh] p-2">
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                    Loading graph…
                  </div>
                }
              >
                <ReactFlowGraph
                  nodes={nodes}
                  edges={edges}
                  onNodeClick={(_, node) => {
                    const found = rawNodeMap.get(node.id);
                    if (found) setInspectedNode(found);
                  }}
                />
              </Suspense>
            </CardContent>
          </GlassCard>
        </div>
      </div>
    </AppShell>
  );
}
