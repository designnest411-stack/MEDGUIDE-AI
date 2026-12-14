import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Library, Loader2, Search } from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { EmptyState, EvidenceItem, GlassCard, SectionTitle } from "@/components/medical-ui";
import { Button } from "@/components/ui/button";
import { CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { searchLiterature } from "@/lib/medical/medical.functions";
import { getAuthHeaders } from "@/lib/auth-headers";
import type { EvidenceSource } from "@/lib/agents/types";

export const Route = createFileRoute("/literature")({
  head: () => ({
    meta: [
      { title: "Literature Explorer : MEDGUIDE AI" },
      {
        name: "description",
        content: "Search PubMed and WHO guidance for evidence relevant to your clinical question.",
      },
      { property: "og:title", content: "Literature Explorer : MEDGUIDE AI" },
      {
        property: "og:description",
        content: "Peer-reviewed evidence retrieval from PubMed and WHO for clinical questions.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Literature Explorer" subtitle="Medical literature retrieval">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Literature Search Error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to query biomedical literature databases."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry Search
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: LiteraturePage,
});

const suggestions = [
  "community acquired pneumonia antibiotic guideline",
  "metformin contraindication renal impairment",
  "NSTEMI early invasive strategy",
  "DKA fluid resuscitation protocol",
];

function LiteraturePage() {
  const run = useServerFn(searchLiterature);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [pubmed, setPubmed] = useState<EvidenceSource[]>([]);
  const [who, setWho] = useState<EvidenceSource[]>([]);
  const [retractedFiltered, setRetractedFiltered] = useState(0);
  const [filter, setFilter] = useState<"all" | "tier1" | "abstract">("all");

  const search = async (q: string) => {
    if (!q.trim()) return;
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await run({ data: { query: q }, headers });
      setPubmed(res.pubmed);
      setWho(res.who);
      setRetractedFiltered(res.retractedFilteredCount ?? 0);
      if (res.pubmed.length === 0) toast.info("No PubMed or Europe PMC results for that query.");
    } catch {
      toast.error("Literature search failed. Try again.");
    } finally {
      setLoading(false);
    }
  };

  const filteredPubmed = pubmed.filter((item) => {
    if (filter === "tier1") return (item.level?.rank ?? 9) <= 2;
    if (filter === "abstract") {
      return (
        item.textScope === "abstract" || item.textScope === "full-text-oa" || Boolean(item.abstract)
      );
    }
    return true;
  });

  return (
    <AppShell
      title="Literature Explorer"
      subtitle="Hybrid PubMed E-utilities, Europe PMC open-access abstracts & RRF reranking"
    >
      <GlassCard>
        <CardContent className="p-4">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void search(query);
            }}
          >
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search clinical literature (abbreviations like CAP, ACS, DKA, HFrEF auto-expand)..."
            />
            <Button type="submit" disabled={loading}>
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
            </Button>
          </form>
          <div className="mt-3 flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setQuery(s);
                  void search(s);
                }}
                className="rounded-md border border-border/70 px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary"
              >
                {s}
              </button>
            ))}
          </div>
        </CardContent>
      </GlassCard>

      {pubmed.length === 0 && who.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            icon={Library}
            title="No results yet"
            description="Search a clinical topic to retrieve RRF-ranked peer-reviewed abstracts, open-access articles, and clinical trials."
          />
        </div>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_320px]">
          <GlassCard>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionTitle
                  title="Retrieved Evidence"
                  hint={`${filteredPubmed.length} of ${pubmed.length} RRF-ranked articles${
                    retractedFiltered > 0 ? ` · ${retractedFiltered} retracted excluded` : ""
                  }`}
                />
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["all", "All"],
                      ["tier1", "T1-T2 Studies"],
                      ["abstract", "Full Abstract"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFilter(key)}
                      className={`rounded-md border px-2.5 py-1 font-mono text-[0.68rem] transition-colors ${
                        filter === key
                          ? "border-primary/60 bg-primary/10 text-primary"
                          : "border-border/60 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent className="grid gap-2 md:grid-cols-2">
              {filteredPubmed.map((e) => (
                <EvidenceItem key={e.id} source={e} />
              ))}
            </CardContent>
          </GlassCard>
          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle
                title="External Guideline Portals"
                hint="Search links (open external databases)"
              />
            </CardHeader>
            <CardContent className="space-y-2">
              {who.map((e) => (
                <EvidenceItem key={e.id} source={e} />
              ))}
            </CardContent>
          </GlassCard>
        </div>
      )}
    </AppShell>
  );
}
