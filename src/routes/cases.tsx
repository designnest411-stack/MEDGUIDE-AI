import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Microscope, Search } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { EmptyState, GlassCard, SectionTitle } from "@/components/medical-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardContent, CardHeader } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { query, orderBy, limit } from "firebase/firestore";
import { useAuthState } from "react-firebase-hooks/auth";
import { getCollections, useTypedCollection, type ConsultationRecord } from "@/lib/db";
import { auth } from "@/lib/firebase";
import { CASE_LIBRARY, rankCases } from "@/lib/medical/cases";

export const Route = createFileRoute("/cases")({
  head: () => ({
    meta: [
      { title: "Reference Cases : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Find clinically similar reference cases with their diagnosis, treatment and outcome.",
      },
      { property: "og:title", content: "Reference Cases : MEDGUIDE AI" },
      {
        property: "og:description",
        content: "Compare a presentation against a curated library of reference clinical cases.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Reference cases" subtitle="Case similarity library">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Case library error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to load clinical cases."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry cases
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: CasesPage,
});

function CasesPage() {
  const [searchQuery, setSearchQuery] = useState("");

  const [user] = useAuthState(auth);
  const cols = user ? getCollections(user.uid) : null;
  const [consultationsDocs] = useTypedCollection<ConsultationRecord>(
    cols ? query(cols.consultations, orderBy("createdAt", "desc"), limit(1)) : null,
  );
  const lastConsult = consultationsDocs?.[0];

  const seededRef = useRef(false);
  useEffect(() => {
    if (seededRef.current || !lastConsult?.question) return;
    seededRef.current = true;
    setSearchQuery(lastConsult.question.slice(0, 200));
  }, [lastConsult]);

  const results = useMemo(
    () => (searchQuery.trim() ? rankCases(searchQuery, 8) : CASE_LIBRARY),
    [searchQuery],
  );

  return (
    <AppShell
      title="Reference cases"
      subtitle="Rank curated teaching vignettes by overlap with a clinical presentation."
    >
      <GlassCard>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionTitle
              icon={Search}
              title="Clinical presentation"
              hint={
                searchQuery.trim()
                  ? "Reference cases ordered by keyword and feature overlap"
                  : "Enter symptoms, age, or risk factors to rank matching cases"
              }
            />
            {searchQuery.trim() && (
              <Button size="sm" variant="ghost" onClick={() => setSearchQuery("")}>
                Clear
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="pt-2">
          <Textarea
            rows={3}
            aria-label="Clinical presentation"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="e.g. 62M smoker, fever, productive cough, hypoxia…"
          />
        </CardContent>
      </GlassCard>

      {results.length === 0 ? (
        <div className="mt-5">
          <EmptyState
            icon={Microscope}
            title="No similar cases"
            description="Describe the presentation with more clinical symptoms or findings."
          />
        </div>
      ) : (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          {results.map((c) => (
            <GlassCard key={c.id} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-3 border-b border-border/70 pb-3">
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                      {c.title}
                    </h3>
                    <p className="mt-1 text-xs font-medium text-primary">
                      {c.age}
                      {c.sex} · {c.diagnosis}
                    </p>
                  </div>
                  {typeof c.score === "number" && c.score > 0 ? (
                    <Badge variant="default" className="shrink-0 font-mono tabular-nums">
                      {Math.round(c.score * 100)}% match
                    </Badge>
                  ) : searchQuery.trim() ? (
                    <Badge variant="secondary" className="shrink-0">
                      No overlap
                    </Badge>
                  ) : null}
                </div>

                <dl className="mt-3.5 space-y-3 text-sm">
                  <Row label="Presentation" value={c.presentation} />
                  <Row label="Management" value={c.treatment} />
                  <Row label="Outcome" value={c.outcome} />
                </dl>
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5 border-t border-border/60 pt-3">
                {c.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-md bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </GlassCard>
          ))}
        </div>
      )}
    </AppShell>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-[13.5px] leading-relaxed text-foreground">{value}</dd>
    </div>
  );
}
