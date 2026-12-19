import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Pill, Plus, ShieldAlert, X } from "lucide-react";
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
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/drugs")({
  head: () => ({
    meta: [
      { title: "Drug Safety : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Check drug-drug interactions, contraindications and openFDA label warnings for a medication list.",
      },
      { property: "og:title", content: "Drug Safety : MEDGUIDE AI" },
      {
        property: "og:description",
        content:
          "Medication reconciliation, RxNorm normalization, DailyMed SetIDs, openFDA SPL warnings and allergy safety checks.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Drug safety" subtitle="Pharmacological safety">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Drug checker error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to load pharmacological safety data."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry safety check
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: DrugsPage,
});

const PRESET_REGIMENS = [
  {
    label: "Anticoagulation + NSAID",
    drugs: ["warfarin", "ibuprofen", "aspirin"],
    allergies: "",
    renal: false,
  },
  {
    label: "Beta-lactam allergy",
    drugs: ["Augmentin", "azithromycin"],
    allergies: "Penicillin",
    renal: false,
  },
  {
    label: "CKD + Metformin + NSAID",
    drugs: ["metformin", "ibuprofen", "lisinopril"],
    allergies: "",
    renal: true,
  },
] as const;

const severityStyle: Record<DrugFinding["severity"], string> = {
  critical: "border-l-destructive border-destructive/25 bg-destructive/[0.05]",
  major: "border-l-warning border-warning/25 bg-warning/[0.05]",
  moderate: "border-l-warning border-border bg-card",
  minor: "border-l-muted-foreground/40 border-border bg-card",
  info: "border-l-primary border-border bg-card",
};

const severityBadge: Record<DrugFinding["severity"], string> = {
  critical: "border-destructive/30 bg-destructive/10 text-destructive",
  major: "border-warning/30 bg-warning/10 text-warning",
  moderate: "border-warning/25 bg-warning/10 text-warning",
  minor: "border-border bg-muted text-muted-foreground",
  info: "border-primary/25 bg-secondary text-primary",
};

const coverageLabel: Record<DrugCoverageStatus, { text: string; cls: string }> = {
  documented: { text: "Documented", cls: "border-primary/30 text-primary bg-secondary" },
  potential: { text: "Potential review", cls: "border-warning/30 text-warning bg-warning/10" },
  "none-found": {
    text: "None found in SPLs",
    cls: "border-border text-muted-foreground bg-muted",
  },
  "unknown-coverage": {
    text: "Unknown coverage",
    cls: "border-warning/30 text-warning bg-warning/10",
  },
  "source-unavailable": {
    text: "Source unavailable",
    cls: "border-destructive/30 text-destructive bg-destructive/10",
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
  const [checked, setChecked] = useState(false);
  const [profiles, setProfiles] = useState<NormalizedDrugProfile[]>([]);
  const [findings, setFindings] = useState<DrugFinding[]>([]);
  const [evidence, setEvidence] = useState<EvidenceSource[]>([]);

  const clearResults = () => {
    setChecked(false);
    setProfiles([]);
    setFindings([]);
    setEvidence([]);
  };

  const add = () => {
    const v = entry.trim();
    if (!v) return;
    if (drugs.includes(v)) {
      setEntry("");
      return;
    }
    if (drugs.length >= 6) {
      toast.error("Check up to six medications at a time.");
      return;
    }
    clearResults();
    setDrugs([...drugs, v]);
    setEntry("");
  };

  const applyPreset = (preset: (typeof PRESET_REGIMENS)[number]) => {
    clearResults();
    setDrugs([...preset.drugs]);
    setAllergies(preset.allergies);
    setRenalImpairment(preset.renal);
    setHepaticImpairment(false);
    setPregnantOrLactating(false);
    setEntry("");
  };

  const check = async () => {
    const pending = entry.trim();
    const medications = pending && !drugs.includes(pending) ? [...drugs, pending] : drugs;
    if (medications.length > 6) {
      toast.error("Check up to six medications at a time.");
      return;
    }
    if (medications.length === 0 && !allergies.trim()) {
      toast.error("Add at least one medication or recorded allergy.");
      return;
    }
    setEntry("");
    setDrugs(medications);
    clearResults();
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await run({
        data: {
          drugs: medications,
          ...(allergies.trim() ? { allergies: allergies.trim() } : {}),
          renalImpairment,
          hepaticImpairment,
          pregnantOrLactating,
        },
        headers,
      });
      setChecked(true);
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
      title="Drug safety"
      subtitle="Reconcile medications via RxNorm, DailyMed and openFDA labels against recorded allergies."
    >
      <GlassCard>
        <CardHeader className="border-b border-border/70 pb-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SectionTitle
              icon={Pill}
              title="Medication reconciliation"
              hint="Enter up to 6 generic or brand names"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground">Presets:</span>
              {PRESET_REGIMENS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="rounded-md border border-border bg-surface-subtle/70 px-2.5 py-1 text-xs font-medium text-foreground hover:border-primary/40 hover:bg-secondary/60 hover:text-primary"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          <fieldset disabled={loading} className="space-y-4" aria-label="Medication review">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex flex-1 gap-2">
                <Input
                  aria-label="Medication name"
                  value={entry}
                  onChange={(e) => {
                    clearResults();
                    setEntry(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      add();
                    }
                  }}
                  placeholder="Add medication (e.g. warfarin, Augmentin, ibuprofen)…"
                  className="flex-1"
                />
                <Button type="button" variant="outline" onClick={add} className="shrink-0">
                  <Plus className="size-4" /> Add
                </Button>
              </div>
              <Button onClick={check} disabled={loading} className="w-full shrink-0 sm:w-auto">
                {loading ? <Loader2 className="size-4 animate-spin" /> : null}
                Run safety check
              </Button>
            </div>

            {drugs.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {drugs.map((d) => (
                  <span
                    key={d}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-primary/25 bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground"
                  >
                    {d}
                    <button
                      aria-label={`Remove ${d}`}
                      type="button"
                      className="rounded p-0.5 text-secondary-foreground/70 hover:bg-primary/15 hover:text-foreground"
                      onClick={() => {
                        clearResults();
                        setDrugs(drugs.filter((x) => x !== d));
                      }}
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="grid gap-4 border-t border-border/70 pt-4 md:grid-cols-2">
              <div>
                <label
                  htmlFor="recorded-allergies"
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  Recorded allergies (optional)
                </label>
                <Input
                  id="recorded-allergies"
                  aria-label="Recorded allergies"
                  value={allergies}
                  onChange={(e) => {
                    clearResults();
                    setAllergies(e.target.value);
                  }}
                  placeholder="e.g. Penicillin, Sulfa, Ibuprofen"
                />
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                  Organ & physiologic context
                </p>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["Renal / CKD", renalImpairment, setRenalImpairment],
                      ["Hepatic impairment", hepaticImpairment, setHepaticImpairment],
                      ["Pregnancy / lactation", pregnantOrLactating, setPregnantOrLactating],
                    ] as const
                  ).map(([label, active, setter]) => (
                    <button
                      key={label}
                      aria-pressed={active}
                      type="button"
                      onClick={() => {
                        clearResults();
                        setter(!active);
                      }}
                      className={cn(
                        "rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
                        active
                          ? "border-primary bg-secondary text-primary"
                          : "border-border bg-card text-muted-foreground hover:border-primary/35 hover:text-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </fieldset>
        </CardContent>
      </GlassCard>

      {profiles.length > 0 && (
        <GlassCard className="mt-5">
          <CardHeader className="pb-2">
            <SectionTitle
              title="Normalized medication profiles"
              hint="RxNorm RxCUI, active ingredients, EPC classes and DailyMed SPL"
            />
          </CardHeader>
          <CardContent className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-3">
            {profiles.map((p) => (
              <div
                key={p.inputName}
                className="rounded-lg border border-border bg-surface-subtle/50 p-3.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{p.normalizedName}</span>
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {p.rxcui ? `RxCUI ${p.rxcui}` : p.status}
                  </Badge>
                </div>
                {p.activeIngredients.length > 0 && (
                  <p className="mt-1.5 text-muted-foreground">
                    <span className="font-medium text-foreground">Ingredients:</span>{" "}
                    {p.activeIngredients.join(", ")}
                  </p>
                )}
                {p.drugClasses.length > 0 && (
                  <p className="mt-1 text-muted-foreground">
                    <span className="font-medium text-foreground">Classes:</span>{" "}
                    {p.drugClasses.join(", ")}
                  </p>
                )}
                {(p.dailyMedUrl || p.openFdaUrl) && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-3 border-t border-border/60 pt-2 text-xs">
                    {p.dailyMedUrl && (
                      <a
                        href={p.dailyMedUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-primary hover:underline"
                      >
                        DailyMed SPL
                      </a>
                    )}
                    {p.labelDate && (
                      <span className="font-mono text-[11px] text-muted-foreground">
                        Label {p.labelDate}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </GlassCard>
      )}

      {findings.length === 0 ? (
        <div className="mt-5">
          <EmptyState
            icon={ShieldAlert}
            title={
              loading
                ? "Screening medications…"
                : checked
                  ? "No documented findings returned"
                  : "Start a medication review"
            }
            description={
              checked
                ? "Absence of label findings does not establish safety. Confirm against institutional formularies."
                : "Add medications above or select a clinical preset to inspect interactions, duplicate ingredients and label warnings."
            }
          />
        </div>
      ) : (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-4">
            {grouped
              .filter((g) => g.items.length > 0)
              .map((g) => (
                <GlassCard key={g.kind}>
                  <CardHeader className="pb-2">
                    <SectionTitle
                      title={
                        g.kind === "duplicate"
                          ? "Duplicate therapy / active ingredient"
                          : g.kind === "coverage"
                            ? "Coverage & verification notices"
                            : g.kind.charAt(0).toUpperCase() + g.kind.slice(1).replace(/-/g, " ")
                      }
                      hint={`${g.items.length} ${g.items.length === 1 ? "finding" : "findings"}`}
                    />
                  </CardHeader>
                  <CardContent className="space-y-2.5 pt-2">
                    {g.items.map((f, i) => {
                      const cov = f.coverageStatus ? coverageLabel[f.coverageStatus] : undefined;
                      return (
                        <div
                          key={i}
                          className={cn(
                            "rounded-lg border border-l-[3px] p-3.5 text-xs",
                            severityStyle[f.severity],
                          )}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                "rounded border px-1.5 py-0.5 text-[11px] font-semibold capitalize",
                                severityBadge[f.severity],
                              )}
                            >
                              {f.severity}
                            </span>
                            <span className="font-semibold text-foreground">
                              {f.drugs.join(" + ")}
                            </span>
                            {cov && (
                              <span
                                className={cn("rounded border px-1.5 py-0.5 text-[11px]", cov.cls)}
                              >
                                {cov.text}
                              </span>
                            )}
                            <span className="ml-auto text-xs text-muted-foreground">
                              {f.source}
                            </span>
                          </div>
                          <p className="mt-2 text-sm leading-relaxed text-foreground/90">
                            {f.detail}
                          </p>
                        </div>
                      );
                    })}
                  </CardContent>
                </GlassCard>
              ))}
          </div>

          <GlassCard className="h-fit">
            <CardHeader className="pb-2">
              <SectionTitle title="Sources" hint="openFDA & DailyMed labels" />
            </CardHeader>
            <CardContent className="space-y-2.5 pt-2">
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
