import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowUpRight, Library, Loader2, Search } from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { EmptyState, EvidenceItem, GlassCard, SectionTitle } from "@/components/medical-ui";
import { Button } from "@/components/ui/button";
import { CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { searchLiterature } from "@/lib/medical/medical.functions";
import { getAuthHeaders } from "@/lib/auth-headers";
import type { EvidenceSource } from "@/lib/agents/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/literature")({
  head: () => ({
    meta: [
      { title: "Literature Search : MEDGUIDE AI" },
      {
        name: "description",
        content: "Search PubMed, Europe PMC and clinical trials for primary biomedical evidence.",
      },
      { property: "og:title", content: "Literature Search : MEDGUIDE AI" },
      {
        property: "og:description",
        content: "Peer-reviewed evidence retrieval from PubMed and Europe PMC.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Literature search" subtitle="Medical literature retrieval">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Literature search error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to query biomedical literature databases."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry search
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: LiteraturePage,
});

const SUGGESTIONS = [
  {
    tag: "Pulmonology",
    query: "community acquired pneumonia antibiotic guideline",
  },
  {
    tag: "Nephrology",
    query: "metformin contraindication renal impairment",
  },
  {
    tag: "Cardiology",
    query: "NSTEMI early invasive strategy",
  },
  {
    tag: "Endocrinology",
    query: "DKA fluid resuscitation protocol",
  },
] as const;

function LiteraturePage() {
  const run = useServerFn(searchLiterature);
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pubmed, setPubmed] = useState<EvidenceSource[]>([]);
  const [who, setWho] = useState<EvidenceSource[]>([]);
  const [retractedFiltered, setRetractedFiltered] = useState(0);
  const [filter, setFilter] = useState<"all" | "tier1" | "abstract">("all");

  const search = async (q: string) => {
    if (!q.trim()) return;
    setLoading(true);
    setPubmed([]);
    setWho([]);
    setSearched(false);
    try {
      const headers = await getAuthHeaders();
      const res = await run({ data: { query: q }, headers });
      setSearched(true);
      setFilter("all");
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
    <AppShell title="Literature search">
      <div className={searched ? "space-y-4" : "mx-auto max-w-3xl py-6 sm:py-12"}>
        {!searched && (
          <div className="mb-7 text-center">
            <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl bg-secondary text-primary">
              <Library className="size-6" />
            </div>
            <h2 className="font-atlas text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
              Search primary evidence
            </h2>
            <p className="mx-auto mt-2.5 max-w-lg text-sm leading-relaxed text-muted-foreground">
              Query PubMed abstracts, Europe PMC open-access papers and clinical trials with
              automatic abbreviation expansion and retraction filtering.
            </p>
          </div>
        )}

        <form
          className="flex items-center gap-2 rounded-xl border border-input bg-card p-2 shadow-[0_2px_8px_rgba(17,24,28,0.04)] focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/15"
          onSubmit={(e) => {
            e.preventDefault();
            void search(query);
          }}
        >
          <Search className="ml-2 size-4 shrink-0 text-muted-foreground" />
          <Input
            aria-label="Search clinical literature"
            className="h-10 border-none bg-transparent shadow-none focus-visible:ring-0 sm:text-[15px]"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search condition, intervention, or abbreviation (CAP, ACS, DKA)…"
          />
          <Button
            aria-label="Search literature"
            type="submit"
            disabled={loading || !query.trim()}
            className="h-10 shrink-0 px-4"
          >
            {loading ? <Loader2 className="size-4 animate-spin" /> : "Search"}
          </Button>
        </form>

        {!searched && (
          <div className="mt-8">
            <p className="mb-3 text-xs font-medium text-muted-foreground">Example queries</p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s.query}
                  type="button"
                  onClick={() => {
                    setQuery(s.query);
                    void search(s.query);
                  }}
                  disabled={loading}
                  className="group flex items-start justify-between gap-3 rounded-xl border border-border bg-card p-3.5 text-left transition-[border-color,background-color] hover:border-primary/40 hover:bg-secondary/35"
                >
                  <div>
                    <span className="block text-[11px] font-semibold text-primary">{s.tag}</span>
                    <span className="mt-0.5 block text-sm font-medium text-foreground group-hover:text-primary">
                      {s.query.charAt(0).toUpperCase() + s.query.slice(1)}
                    </span>
                  </div>
                  <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-muted-foreground group-hover:text-primary" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {loading ? (
        <div
          className="mt-8 flex items-center justify-center gap-2.5 py-10 text-sm text-muted-foreground"
          role="status"
        >
          <Loader2 className="size-4 animate-spin text-primary" />
          <span>Retrieving and ranking biomedical abstracts…</span>
        </div>
      ) : pubmed.length === 0 && who.length === 0 ? (
        searched && (
          <div className="mt-6">
            <EmptyState
              icon={Library}
              title="No matching articles"
              description="Try broadening the condition or removing specific modifiers."
            />
          </div>
        )
      ) : (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <GlassCard>
            <CardHeader className="border-b border-border/70 pb-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SectionTitle
                  title="Search results"
                  hint={`${filteredPubmed.length} of ${pubmed.length} RRF-ranked articles${
                    retractedFiltered > 0 ? ` · ${retractedFiltered} retracted excluded` : ""
                  }`}
                />
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["all", "All"],
                      ["tier1", "T1-T2 studies"],
                      ["abstract", "Full abstract"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={filter === key}
                      onClick={() => setFilter(key)}
                      className={cn(
                        "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                        filter === key
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:border-primary/35 hover:text-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 pt-4 md:grid-cols-2">
              {filteredPubmed.map((e) => (
                <EvidenceItem key={e.id} source={e} />
              ))}
            </CardContent>
          </GlassCard>

          <GlassCard className="h-fit">
            <CardHeader className="border-b border-border/70 pb-3.5">
              <SectionTitle title="Guideline portals" hint="External database links" />
            </CardHeader>
            <CardContent className="space-y-2.5 pt-4">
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
