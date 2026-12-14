import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Pill, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { EmptyState, EvidenceItem, GlassCard, SectionTitle } from "@/components/medical-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { checkDrugs } from "@/lib/medical/medical.functions";
import { getAuthHeaders } from "@/lib/auth-headers";
import type {
  DrugCoverageStatus,
  DrugFinding,
  EvidenceSource,
  NormalizedDrugProfile,
} from "@/lib/agents/types";

export const Route = createFileRoute("/drugs")({
  head: () => ({
    meta: [
      { title: "Drug Intelligence : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Check drug-drug interactions, contraindications and openFDA label warnings for a medication list.",
      },
      { property: "og:title", content: "Drug Intelligence : MEDGUIDE AI" },
      {
        property: "og:description",
        content:
          "Medication reconciliation, RxNorm normalization, DailyMed SetIDs, openFDA SPL warnings and allergy safety checks.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Drug Intelligence" subtitle="Pharmacological safety">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Drug Checker Error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to load pharmacological safety data."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry Safety Check
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: DrugsPage,
});

const severityStyle: Record<DrugFinding["severity"], string> = {
  critical: "border-destructive/50 text-destructive bg-destructive/10",
  major: "border-warning/50 text-warning bg-warning/10",
  moderate: "border-warning/40 text-warning bg-warning/5",
  minor: "border-border text-muted-foreground",
  info: "border-primary/40 text-primary bg-primary/5",
};

const coverageLabel: Record<DrugCoverageStatus, { text: string; cls: string }> = {
  documented: { text: "Documented", cls: "border-primary/40 text-primary bg-primary/10" },
  potential: { text: "Potential Review", cls: "border-warning/40 text-warning bg-warning/10" },
  "none-found": {
    text: "None Found in SPLs",
    cls: "border-border text-muted-foreground bg-muted/40",
  },
  "unknown-coverage": {
    text: "Unknown Coverage",
    cls: "border-warning/40 text-warning bg-warning/10",
  },
  "source-unavailable": {
    text: "Source Unavailable",
    cls: "border-destructive/40 text-destructive bg-destructive/10",
  },
};

function DrugsPage() {
  const run = useServerFn(checkDrugs);
  const [drugs, setDrugs] = useState<string[]>([]);
  const [entry, setEntry] = useState("");
  const [allergies, setAllergies] = useState("");
  const [renalImpairment, setRenalImpairment] = useState(false);
  const [hepaticImpairment, setHepaticImpairment] = useState(false);
  const [pregnantOrLactating, setPregnantOrLactating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [profiles, setProfiles] = useState<NormalizedDrugProfile[]>([]);
  const [findings, setFindings] = useState<DrugFinding[]>([]);
  const [evidence, setEvidence] = useState<EvidenceSource[]>([]);

  const add = () => {
    const v = entry.trim();
    if (!v) return;
    if (drugs.includes(v)) return;
    setDrugs([...drugs, v]);
    setEntry("");
  };

  const check = async () => {
    if (drugs.length === 0 && !allergies.trim()) {
      toast.error("Add at least one medication or recorded allergy.");
      return;
    }
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await run({
        data: {
          drugs,
          ...(allergies.trim() ? { allergies: allergies.trim() } : {}),
          renalImpairment,
          hepaticImpairment,
          pregnantOrLactating,
        },
        headers,
      });
      setProfiles(res.profiles ?? []);
      setFindings(res.findings);
      setEvidence(res.evidence);
      if (res.findings.length === 0) toast.info("No documented findings returned for this list.");
    } catch {
      toast.error("Drug check failed. Try again.");
    } finally {
      setLoading(false);
    }
  };

  const grouped = [
    "duplicate",
    "contraindication",
    "interaction",
    "warning",
    "pregnancy",
    "dosage",
    "side-effect",
    "coverage",
  ].map((kind) => ({ kind, items: findings.filter((f) => f.kind === kind) }));

  return (
    <AppShell
      title="Drug Intelligence"
      subtitle="RxNorm normalization, DailyMed SPLs, openFDA safety labels & allergy/context checks"
    >
      <GlassCard>
        <CardHeader className="pb-2">
          <SectionTitle
            icon={Pill}
            title="Medication & Allergy Reconciliation"
            hint="Enter generic or brand names (up to 6 medications)"
          />
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="flex flex-1 gap-2">
              <Input
                value={entry}
                onChange={(e) => setEntry(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    add();
                  }
                }}
                placeholder="Add medication (e.g. warfarin, Augmentin, ibuprofen)"
                className="flex-1"
              />
              <Button variant="outline" onClick={add} className="shrink-0">
                Add
              </Button>
            </div>
            <Button onClick={check} disabled={loading} className="w-full sm:w-auto shrink-0">
              {loading ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              Run safety check
            </Button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <p className="mb-1 text-[0.7rem] font-medium uppercase tracking-wider text-muted-foreground">
                Recorded Allergies (optional)
              </p>
              <Input
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                placeholder="e.g. Penicillin, Sulfa, Ibuprofen (or leave blank)"
              />
            </div>
            <div>
              <p className="mb-1 text-[0.7rem] font-medium uppercase tracking-wider text-muted-foreground">
                Clinical Context Modifiers
              </p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["Renal impairment / CKD", renalImpairment, setRenalImpairment],
                    ["Hepatic impairment", hepaticImpairment, setHepaticImpairment],
                    ["Pregnancy / Lactation", pregnantOrLactating, setPregnantOrLactating],
                  ] as const
                ).map(([label, active, setter]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setter(!active)}
                    className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                      active
                        ? "border-primary/60 bg-primary/10 text-primary"
                        : "border-border/70 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {drugs.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {drugs.map((d) => (
                <Badge key={d} variant="outline" className="gap-1.5 border-primary/40 text-primary">
                  {d}
                  <button type="button" onClick={() => setDrugs(drugs.filter((x) => x !== d))}>
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </GlassCard>

      {profiles.length > 0 && (
        <GlassCard className="mt-4">
          <CardHeader className="pb-2">
            <SectionTitle
              title="Normalized Medication Profiles"
              hint="RxNorm RxCUI, active ingredients, EPC classes & DailyMed SPL"
            />
          </CardHeader>
          <CardContent className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {profiles.map((p) => (
              <div
                key={p.inputName}
                className="rounded-xl border border-border/70 bg-card/60 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{p.normalizedName}</span>
                  <Badge variant="outline" className="font-mono text-[0.62rem]">
                    {p.rxcui ? `RxCUI ${p.rxcui}` : p.status}
                  </Badge>
                </div>
                {p.activeIngredients.length > 0 && (
                  <p className="mt-1.5 text-muted-foreground">
                    <span className="font-medium text-foreground/80">Ingredients:</span>{" "}
                    {p.activeIngredients.join(", ")}
                  </p>
                )}
                {p.drugClasses.length > 0 && (
                  <p className="mt-1 text-muted-foreground">
                    <span className="font-medium text-foreground/80">Classes:</span>{" "}
                    {p.drugClasses.join(", ")}
                  </p>
                )}
                {(p.dailyMedUrl || p.openFdaUrl) && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[0.65rem]">
                    {p.dailyMedUrl && (
                      <a
                        href={p.dailyMedUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary underline-offset-2 hover:underline"
                      >
                        DailyMed SPL
                      </a>
                    )}
                    {p.labelDate && (
                      <span className="text-muted-foreground">Label date: {p.labelDate}</span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </GlassCard>
      )}

      {findings.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            icon={ShieldAlert}
            title="No safety findings loaded"
            description="Add medications, allergies, or organ impairment flags to run normalization, SPL cross-mention checks, and deterministic safety rules."
          />
        </div>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="space-y-4">
            {grouped
              .filter((g) => g.items.length > 0)
              .map((g) => (
                <GlassCard key={g.kind}>
                  <CardHeader className="pb-2">
                    <SectionTitle
                      title={
                        g.kind === "duplicate"
                          ? "Duplicate Therapy / Active Ingredient"
                          : g.kind === "coverage"
                            ? "Coverage & Verification Notices"
                            : g.kind.replace(/-/g, " ")
                      }
                      hint={`${g.items.length} findings`}
                    />
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {g.items.map((f, i) => {
                      const cov = f.coverageStatus ? coverageLabel[f.coverageStatus] : undefined;
                      return (
                        <div
                          key={i}
                          className={`rounded-lg border p-3 text-xs ${severityStyle[f.severity]}`}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium uppercase tracking-wider">
                              {f.severity}
                            </span>
                            <span className="opacity-80">{f.drugs.join(" + ")}</span>
                            {cov && (
                              <span
                                className={`rounded-md border px-1.5 py-0.5 font-mono text-[0.6rem] ${cov.cls}`}
                              >
                                {cov.text}
                              </span>
                            )}
                            <span className="ml-auto text-[0.65rem] opacity-70">{f.source}</span>
                          </div>
                          <p className="mt-1.5 leading-relaxed text-foreground/90">{f.detail}</p>
                        </div>
                      );
                    })}
                  </CardContent>
                </GlassCard>
              ))}
          </div>
          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle title="Sources" hint="openFDA & DailyMed labels" />
            </CardHeader>
            <CardContent className="space-y-2">
              {evidence.map((e) => (
                <EvidenceItem key={e.id} source={e} />
              ))}
            </CardContent>
          </GlassCard>
        </div>
      )}
    </AppShell>
  );
}
