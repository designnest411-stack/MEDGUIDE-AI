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
import type { ClinicalGraphNode } from "@/components/react-flow-graph";
import type { Edge } from "@xyflow/react";
import { cn } from "@/lib/utils";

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
          "Interactive clinical knowledge graph connecting MeSH/ICD-10 conditions to guidelines, evidence, and contraindications.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Knowledge graph" subtitle="Clinical entity network">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Knowledge graph error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to load clinical knowledge topology."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry graph
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: GraphPage,
});

function GraphPage() {
  const [selected, setSelected] = useState<string>(DISEASES[0]!.id);
  const [showList, setShowList] = useState(false);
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

    const nodeLookup = new Map(g.nodes.map((n) => [n.id, n]));
    const sides = new Map<string, "left" | "right">();
    const heights = { left: 0, right: 0 };
    const rfNodes: ClinicalGraphNode[] = g.nodes.map((n) => {
      const root = n.id === selected;
      const side = ["symptom", "risk", "lab", "evidence"].includes(n.type) ? "left" : "right";
      sides.set(n.id, side);
      const y = heights[side];
      if (!root) heights[side] += 42 + Math.ceil(n.label.length / 26) * 18;
      return {
        id: n.id,
        type: "clinical",
        position: root ? { x: -108, y: -32 } : { x: side === "left" ? -500 : 210, y },
        data: { label: n.label, side, root, kind: n.type },
        ariaLabel: `${n.type} ${n.label}`,
        style: {
          background: root ? "var(--primary)" : "var(--card)",
          color: root ? "var(--primary-foreground)" : "var(--card-foreground)",
          border: "1px solid var(--border)",
          borderLeft: root ? undefined : `3px solid ${NODE_COLORS[n.type]}`,
          borderRadius: 10,
          width: root ? 216 : 292,
          boxShadow: "0 1px 3px rgba(17,24,28,0.06)",
        },
      };
    });
    for (const node of rfNodes) {
      if (node.id !== selected) node.position.y -= heights[node.data.side] / 2;
    }
    const rfEdges: Edge[] = g.edges.map((e) => {
      const isEvidence = e.status === "retrieved-evidence";
      return {
        id: e.id,
        source: e.source,
        sourceHandle: sides.get(e.target) ?? null,
        target: e.target,
        ariaLabel: e.label ?? "",
        animated: isEvidence,
        style: {
          stroke: isEvidence ? "var(--primary)" : "var(--muted-foreground)",
          strokeOpacity: isEvidence ? 0.85 : 0.4,
          strokeWidth: isEvidence ? 1.8 : 1.2,
        },
      };
    });

    return { nodes: rfNodes, edges: rfEdges, rawNodeMap: nodeLookup };
  }, [selected, activeDisease, linkConsultEvidence, lastConsult]);

  const shownProv = inspectedNode?.provenance ?? activeProvenance;

  return (
    <AppShell
      title="Knowledge graph"
      subtitle="Explore MeSH and ICD-10 provenance pathways across 24 curated clinical conditions."
      wide
    >
      <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
        {/* Left: Condition Directory & Type Legend */}
        <GlassCard className="flex flex-col">
          <CardHeader className="border-b border-border/70 pb-3">
            <SectionTitle icon={GitBranch} title="Conditions" hint={`${DISEASES.length} curated`} />
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-3 pt-3.5">
            <Input
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              aria-label="Filter conditions"
              placeholder="Filter conditions…"
              className="h-8.5 text-xs"
            />

            {lastConsult?.result?.evidence?.length ? (
              <button
                type="button"
                aria-pressed={linkConsultEvidence}
                onClick={() => {
                  setInspectedNode(null);
                  setLinkConsultEvidence((prev) => !prev);
                }}
                className={cn(
                  "w-full rounded-lg border px-3 py-1.5 text-left text-xs font-medium transition-colors",
                  linkConsultEvidence
                    ? "border-primary/40 bg-secondary text-primary"
                    : "border-border bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                {linkConsultEvidence
                  ? "Linking latest consult evidence"
                  : "Link latest consult evidence"}
              </button>
            ) : null}

            {!filteredDiseases.length && (
              <p className="py-4 text-xs text-muted-foreground">No matching conditions.</p>
            )}

            <div className="max-h-52 space-y-1 overflow-y-auto pr-1 lg:max-h-[46vh]">
              {filteredDiseases.map((d) => (
                <button
                  key={d.id}
                  aria-pressed={selected === d.id}
                  type="button"
                  onClick={() => {
                    setSelected(d.id);
                    setInspectedNode(null);
                  }}
                  className={cn(
                    "w-full rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors",
                    selected === d.id
                      ? "border-primary/40 bg-secondary text-primary"
                      : "border-transparent text-foreground/85 hover:bg-surface-subtle hover:text-foreground",
                  )}
                >
                  {d.label}
                </button>
              ))}
            </div>

            <div className="mt-auto border-t border-border/70 pt-3">
              <p className="mb-2 text-[11px] font-medium text-muted-foreground">Entity types</p>
              <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                {Object.entries(NODE_COLORS).map(([type, color]) => (
                  <span
                    key={type}
                    className="inline-flex items-center gap-1.5 text-[11px] capitalize text-muted-foreground"
                  >
                    <span className="size-2 rounded-full" style={{ backgroundColor: color }} />
                    {type}
                  </span>
                ))}
              </div>
            </div>
          </CardContent>
        </GlassCard>

        {/* Right: Provenance Bar + Interactive Canvas */}
        <div className="space-y-4">
          <GlassCard className="p-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <ShieldCheck className="size-4 shrink-0 text-primary" />
              <span className="text-sm font-semibold text-foreground">
                {inspectedNode ? inspectedNode.label : activeDisease.label}
              </span>
              <Badge variant="default">
                {shownProv.status === "retrieved-evidence"
                  ? "Retrieved evidence"
                  : "Curated guideline"}
              </Badge>
              {!inspectedNode && activeProvenance.meshId && (
                <Badge variant="outline" className="font-mono text-[11px]">
                  MeSH {activeProvenance.meshId}
                </Badge>
              )}
              {!inspectedNode && activeProvenance.icd10 && (
                <Badge variant="outline" className="font-mono text-[11px]">
                  ICD-10 {activeProvenance.icd10}
                </Badge>
              )}
              <span className="ml-auto font-mono text-[11px] text-muted-foreground tabular-nums">
                Verified {shownProv.lastVerified}
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span>Source: {shownProv.guidelineSource}</span>
              {shownProv.guidelineUrl && (
                <a
                  href={shownProv.guidelineUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                >
                  Open guideline <ExternalLink className="size-3" />
                </a>
              )}
              {inspectedNode && (
                <button
                  type="button"
                  onClick={() => setInspectedNode(null)}
                  className="ml-auto font-medium text-primary hover:underline"
                >
                  Reset to condition
                </button>
              )}
            </div>
          </GlassCard>

          <GlassCard className="overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
              <h2 className="text-sm font-semibold text-foreground">Clinical pathway map</h2>
              <Button variant="outline" size="sm" onClick={() => setShowList(!showList)}>
                {showList ? "Graph view" : "List view"}
              </Button>
            </div>
            {showList ? (
              <div className="max-h-[60vh] divide-y divide-border/70 overflow-auto">
                {Array.from(rawNodeMap.values()).map((node) => (
                  <button
                    type="button"
                    key={node.id}
                    onClick={() => setInspectedNode(node)}
                    aria-pressed={node.id === inspectedNode?.id}
                    className={cn(
                      "flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-surface-subtle/70",
                      node.id === inspectedNode?.id && "bg-secondary/60",
                    )}
                  >
                    <span className="inline-flex w-32 items-center gap-2 text-xs font-medium capitalize text-muted-foreground">
                      <span
                        className="size-2 rounded-full"
                        style={{ backgroundColor: NODE_COLORS[node.type] }}
                      />
                      {node.type}
                    </span>
                    <span className="min-w-40 flex-1 font-medium text-foreground">
                      {node.label}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <CardContent className="h-[54vh] p-0 sm:h-[62vh]">
                <Suspense
                  fallback={
                    <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                      Loading pathway graph…
                    </div>
                  }
                >
                  <ReactFlowGraph
                    key={selected + String(linkConsultEvidence)}
                    nodes={nodes}
                    edges={edges}
                    onNodeClick={(_, node) => {
                      const found = rawNodeMap.get(node.id);
                      if (found) setInspectedNode(found);
                    }}
                  />
                </Suspense>
              </CardContent>
            )}
          </GlassCard>
        </div>
      </div>
    </AppShell>
  );
}
