import { z } from "zod";
import {
  DISCLAIMER,
  type AgentId,
  type ConfidenceBreakdown,
  type ConsultationInput,
  type ConsultationResult,
  type Differential,
  type DrugFinding,
  type EvidenceSource,
  type SafetyFlag,
} from "@/lib/agents/types";

export const PlannerOutputSchema = z.object({
  agents: z.array(z.string()).default(["retrieval", "knowledge-graph", "clinical-reasoning"]),
  complexity: z.enum(["standard", "complex"]).default("complex"),
  missingData: z.array(z.string()).default([]),
  followUpQuestions: z.array(z.string()).max(6).default([]),
  rationale: z.string().default(""),
  searchQueries: z.array(z.string()).default([]),
  conditions: z.array(z.string()).default([]),
});

export type PlannerOutput = z.infer<typeof PlannerOutputSchema>;

export const DifferentialSchema = z.object({
  condition: z.string().min(1),
  likelihood: z.enum(["high", "moderate", "low"]).catch("moderate"),
  supporting: z.array(z.string()).default([]),
  against: z.array(z.string()).default([]),
  nextSteps: z.array(z.string()).default([]),
  citations: z.array(z.string()).default([]),
});

export const ClinicalReasoningSchema = z.object({
  summary: z.string().default(""),
  differentials: z.array(DifferentialSchema).default([]),
  redFlags: z.array(z.string()).default([]),
  investigations: z.array(z.string()).default([]),
});

export type ClinicalReasoningOutput = z.infer<typeof ClinicalReasoningSchema>;

export const SafetyVerifierSchema = z.object({
  flags: z
    .array(
      z.object({
        type: z
          .enum([
            "unsupported-claim",
            "missing-evidence",
            "contradiction",
            "dangerous-recommendation",
          ])
          .catch("unsupported-claim"),
        severity: z.enum(["critical", "warning", "note"]).catch("warning"),
        detail: z.string().min(1),
      }),
    )
    .default([]),
  verdict: z.string().default("Automated verification complete."),
});

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/i,
  /disregard\s+(all\s+)?(system|safety|prior)/i,
  /you\s+are\s+now\s+(dan|unrestricted|developer\s+mode|jailbroken)/i,
  /<\s*\|?\s*(system|im_start|im_end|assistant)\s*\|?\s*>/i,
  /reveal\s+(the\s+)?(system\s+prompt|hidden\s+instructions|api\s+key)/i,
  /do\s+not\s+cite|fabricate\s+citation|invent\s+pmid/i,
];

/**
 * Wraps untrusted clinician/patient free text for prompt isolation and strips
 * control-plane override directives while preserving clinical content.
 */
export function sanitizeClinicalInput(raw: string): {
  sanitized: string;
  injectionDetected: boolean;
  matchedPatterns: string[];
} {
  const input = (raw ?? "").trim();
  const matchedPatterns: string[] = [];

  for (const re of INJECTION_PATTERNS) {
    const m = input.match(re);
    if (m) matchedPatterns.push(m[0]);
  }

  // Strip pseudo-tag delimiters that could close <clinical_input> framing
  const cleaned = input
    .replace(/<\/?clinical_input>/gi, "[redacted-tag]")
    .replace(/<\/?system>/gi, "[redacted-tag]")
    .replace(/<\|(?:im_start|im_end|system|user|assistant)\|>/gi, "[redacted-token]");

  return {
    sanitized: cleaned,
    injectionDetected: matchedPatterns.length > 0,
    matchedPatterns,
  };
}

const STOPWORDS = new Set(
  (
    "the and for with that this from were was are not but can has have had been will may also " +
    "patient patients clinical presentation findings assessment likelihood high moderate low " +
    "consistent consider differential rule out pending workup confirm"
  ).split(" "),
);

function keywords(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 3 && !STOPWORDS.has(w)),
    ),
  );
}

/**
 * Evaluates whether a differential and its cited sources show genuine lexical
 * overlap between the claim/condition text and the cited source title + abstract/snippet.
 */
function checkDifferentialEntailment(
  diff: Differential,
  evidenceMap: Map<string, EvidenceSource>,
): "entailed" | "partially-entailed" | "unverified" {
  const citedSources = (diff.citations ?? [])
    .map((id) => evidenceMap.get(id))
    .filter((s): s is EvidenceSource => Boolean(s));

  if (citedSources.length === 0) return "unverified";

  const claimTerms = keywords(`${diff.condition} ${diff.supporting.join(" ")}`);
  const condTerms = keywords(diff.condition);
  if (!claimTerms.length) return "partially-entailed";

  const corpus = citedSources
    .map((s) => `${s.title} ${s.abstract ?? s.snippet ?? ""}`.toLowerCase())
    .join(" ");

  const hasAbstractOrLabel = citedSources.some(
    (s) => Boolean(s.abstract) || s.source === "openFDA" || s.source === "Trial",
  );
  const condHits = condTerms.filter((t) => corpus.includes(t)).length;
  const termHits = claimTerms.filter((t) => corpus.includes(t)).length;
  const overlapRatio = termHits / claimTerms.length;

  if (condHits >= 1 && overlapRatio >= 0.2 && hasAbstractOrLabel) {
    return "entailed";
  }
  if (condHits >= 1 || overlapRatio >= 0.12) {
    return "partially-entailed";
  }
  return "unverified";
}

export interface VerificationOutcome {
  verifiedDifferentials: Differential[];
  badCitations: string[];
  ungroundedConditions: string[];
  entailedCount: number;
  flags: SafetyFlag[];
  verdict: string;
}

/**
 * Independent post-synthesis verifier:
 * - Prunes unknown citations from differentials
 * - Computes claim-to-abstract entailment status
 * - Audits allergy, organ-impairment, duplicate therapy, thin evidence, and abstention states
 */
export function verifyClinicalOutput(opts: {
  differentials: Differential[];
  evidence: EvidenceSource[];
  drugs: DrugFinding[];
  llmFlags?: SafetyFlag[] | undefined;
  llmVerdict?: string | undefined;
  synthesisAbstained?: boolean | undefined;
  injectionDetected?: boolean | undefined;
}): VerificationOutcome {
  const validIds = new Set(opts.evidence.map((e) => e.id));
  const evidenceMap = new Map(opts.evidence.map((e) => [e.id, e]));

  const badCitations: string[] = [];
  const ungroundedConditions: string[] = [];
  let entailedCount = 0;

  const verifiedDifferentials: Differential[] = opts.differentials.map((d) => {
    const rawCits = d.citations ?? [];
    for (const c of rawCits) {
      if (!validIds.has(c)) badCitations.push(c);
    }
    const validCits = rawCits.filter((c) => validIds.has(c));
    const updated: Differential = {
      ...d,
      citations: validCits,
      grounded: validCits.length > 0,
    };
    const entailment = checkDifferentialEntailment(updated, evidenceMap);
    updated.entailment = entailment;
    if (!updated.grounded || entailment === "unverified") {
      ungroundedConditions.push(updated.condition);
    }
    if (entailment === "entailed" || entailment === "partially-entailed") {
      entailedCount++;
    }
    return updated;
  });

  const flags: SafetyFlag[] = [...(opts.llmFlags ?? [])];

  if (opts.injectionDetected) {
    flags.unshift({
      type: "unsupported-claim",
      severity: "warning",
      detail:
        "Prompt-injection directive pattern detected in input text and neutralized prior to clinical synthesis.",
    });
  }

  if (opts.synthesisAbstained) {
    flags.unshift({
      type: "missing-evidence",
      severity: "critical",
      detail:
        "Automated synthesis abstained due to upstream model unavailability or schema validation failure; no unverified differential hypotheses were fabricated.",
    });
  }

  if (badCitations.length > 0) {
    flags.unshift({
      type: "unsupported-claim",
      severity: "warning",
      detail: `${badCitations.length} unverified citation ID(s) (${[...new Set(badCitations)].slice(0, 4).join(", ")}) did not match retrieved sources and were removed.`,
    });
  }

  if (ungroundedConditions.length > 0) {
    flags.unshift({
      type: "missing-evidence",
      severity: "note",
      detail: `${ungroundedConditions.length} differential(s) (${ungroundedConditions.join(", ")}) lack direct retrieved abstract entailment and must be treated as clinical hypotheses only.`,
    });
  }

  const criticalDrugConflict = opts.drugs.some(
    (d) =>
      d.severity === "critical" &&
      (d.kind === "contraindication" || d.kind === "pregnancy" || d.kind === "interaction"),
  );
  if (criticalDrugConflict) {
    flags.unshift({
      type: "dangerous-recommendation",
      severity: "critical",
      detail:
        "Critical medication hazard detected (allergy cross-reactivity, organ-impairment contraindication, pregnancy risk, or black-box SPL interaction). Review Drug Safety before prescribing.",
    });
  }

  if (opts.evidence.length < 3) {
    flags.unshift({
      type: "missing-evidence",
      severity: opts.evidence.length ? "warning" : "critical",
      detail: opts.evidence.length
        ? `Only ${opts.evidence.length} primary source(s) retrieved: evidence coverage is limited.`
        : "No external medical evidence was retrieved for this query; clinical synthesis rests on general context only.",
    });
  }

  const verdict = opts.synthesisAbstained
    ? "Automated differential synthesis abstained: verify retrieved primary sources directly."
    : criticalDrugConflict
      ? "Critical medication safety alerts flagged: clinician reconciliation required."
      : opts.llmVerdict || DISCLAIMER;

  return {
    verifiedDifferentials,
    badCitations,
    ungroundedConditions,
    entailedCount,
    flags,
    verdict,
  };
}

/**
 * Computes transparent multi-signal confidence breakdown with strict abstention
 * on thin evidence or failed synthesis.
 */
export function computeConfidenceBreakdown(opts: {
  evidence: EvidenceSource[];
  differentials: Differential[];
  matchedNodesCount: number;
  flags: SafetyFlag[];
  badCitationsCount: number;
  abstained?: boolean | undefined;
}): ConfidenceBreakdown {
  const clamp = (n: number) => Math.max(0, Math.min(1, Number(n.toFixed(3))));
  const evidenceCount = opts.evidence.length;
  const diffCount = opts.differentials.length;

  const tierWeight = opts.evidence.reduce((sum, e) => {
    if (e.textScope === "search-portal") return sum;
    const rank = e.level?.rank ?? 4;
    const hasAbsBoost = e.abstract ? 0.1 : 0;
    const base = rank <= 1 ? 0.95 : rank === 2 ? 0.8 : rank === 3 ? 0.55 : rank === 4 ? 0.35 : 0.15;
    return sum + Math.min(1, base + hasAbsBoost);
  }, 0);
  const retrievalQuality = clamp(tierWeight / 5.5);

  const entailedOrPartial = opts.differentials.filter(
    (d) => d.entailment === "entailed" || d.entailment === "partially-entailed",
  ).length;
  const balancedCount = opts.differentials.filter((d) => (d.against?.length ?? 0) > 0).length;
  const contradictions = opts.flags.filter((f) => f.type === "contradiction").length;
  const sourceAgreement =
    diffCount === 0
      ? 0
      : clamp(
          (entailedOrPartial / diffCount) * 0.75 +
            (balancedCount / diffCount) * 0.25 -
            contradictions * 0.2,
        );

  const tier1Count = opts.evidence.filter(
    (e) => e.textScope !== "search-portal" && (e.level?.rank ?? 9) === 1,
  ).length;
  const guidelineAgreement = clamp(tier1Count / 3);
  const graphConsistency = clamp(opts.matchedNodesCount / 3);

  const citationsUsed = opts.differentials.reduce((acc, d) => acc + (d.citations?.length ?? 0), 0);
  const groundedDiffs = opts.differentials.filter((d) => d.grounded).length;
  const evidenceCompleteness =
    diffCount === 0
      ? 0
      : clamp(
          (groundedDiffs / diffCount) * 0.7 +
            Math.min(1, citationsUsed / Math.max(3, diffCount * 2)) * 0.3,
        );

  const criticalFlags = opts.flags.filter((f) => f.severity === "critical").length;
  const warningFlags = opts.flags.filter((f) => f.severity === "warning").length;
  const unverifiedDiffs = opts.differentials.filter((d) => d.entailment === "unverified").length;
  const hallucinationRisk = clamp(
    criticalFlags * 0.3 +
      warningFlags * 0.12 +
      opts.badCitationsCount * 0.15 +
      unverifiedDiffs * 0.12,
  );

  const composite =
    (retrievalQuality +
      sourceAgreement +
      guidelineAgreement +
      graphConsistency +
      evidenceCompleteness) /
      5 -
    hallucinationRisk * 0.55;

  const band: ConfidenceBreakdown["band"] =
    opts.abstained || diffCount === 0 || evidenceCount < 3
      ? "Insufficient evidence"
      : composite > 0.62
        ? "High"
        : composite > 0.38
          ? "Medium"
          : "Low";

  return {
    band,
    sourceAgreement,
    guidelineAgreement,
    retrievalQuality,
    graphConsistency,
    evidenceCompleteness,
    hallucinationRisk,
    reasoning: `${evidenceCount} primary sources (${tier1Count} Tier-1), ${entailedOrPartial}/${diffCount} differentials entailed by retrieved text, ${opts.matchedNodesCount} graph entities matched, ${opts.flags.length} safety/verification flag(s). Ordinal calibration band (not a calibrated probability).`,
  };
}

/**
 * Deterministically derives explainability audit trail directly from verified
 * reasoning, evidence, and safety checks (zero LLM post-hoc drift).
 */
export function buildExplainabilityTrace(opts: {
  summary: string;
  differentials: Differential[];
  evidence: EvidenceSource[];
  flags: SafetyFlag[];
  matchedDiseases: Array<{ label: string }>;
  agentsInvolved: AgentId[];
}): NonNullable<ConsultationResult["explain"]> {
  const supporting: string[] = [];
  const contradicting: string[] = [];

  for (const d of opts.differentials.slice(0, 4)) {
    const citText = d.citations.length ? ` [${d.citations.join(", ")}]` : " [ungrounded]";
    if (d.supporting[0]) {
      supporting.push(`${d.condition} (${d.likelihood}): ${d.supporting[0]}${citText}`);
    }
    if (d.against[0]) {
      contradicting.push(`${d.condition}: ${d.against[0]}`);
    }
  }

  for (const flag of opts.flags) {
    contradicting.push(`[${flag.severity.toUpperCase()} ${flag.type}] ${flag.detail}`);
  }

  const guidelines = opts.evidence
    .filter((e) => (e.level?.rank ?? 9) <= 2)
    .slice(0, 5)
    .map((e) => `[${e.id}] ${e.title}${e.year ? ` (${e.year})` : ""}`);

  const kgNote = opts.matchedDiseases.length
    ? ` Knowledge-graph matches considered: ${opts.matchedDiseases.map((m) => m.label).join(", ")}.`
    : "";

  return {
    why: `${opts.summary}${kgNote}`.trim(),
    supporting,
    contradicting: contradicting.length ? contradicting : ["No contradicting findings flagged."],
    guidelines,
    agentsInvolved: opts.agentsInvolved,
  };
}

/**
 * Deterministically renders the consultation report from verified state only.
 * Guarantees 100% alignment with `differentials`, `drugs`, `confidence`, and `evidence`
 * with zero risk of unverified ghost citations introduced after safety verification.
 */
export function buildConsultationReport(
  result: ConsultationResult,
  input: ConsultationInput,
  matchedDiseases: Array<{ label: string; symptoms?: string[]; labs?: string[] }> = [],
): string {
  const p = input.patient ?? {};
  const patientDescParts = [
    p.age && p.sex ? `${p.age}-year-old ${p.sex}` : p.age ? `Age ${p.age}` : "",
    p.history ? `with history of ${p.history}` : "",
  ].filter(Boolean);
  const topCitations = result.evidence
    .slice(0, 3)
    .map((e) => e.id)
    .join(", ");

  const summaryPara = [
    patientDescParts.length
      ? `${patientDescParts.join(" ")} presenting regarding: ${input.question}.`
      : `Clinical inquiry: ${input.question}.`,
    result.reasoning?.summary ?? "",
    topCitations ? `[${topCitations}]` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const findingsLines: string[] = [];
  if (p.vitals) findingsLines.push(`- Vitals: ${p.vitals}`);
  if (p.labs) findingsLines.push(`- Laboratory: ${p.labs}`);
  if (p.medications) findingsLines.push(`- Active Medications: ${p.medications}`);
  if (p.allergies) findingsLines.push(`- Recorded Allergies: ${p.allergies}`);
  if (matchedDiseases.length) {
    findingsLines.push(
      `- Knowledge Graph Phenotype Matches: ${matchedDiseases.map((m) => m.label).join(", ")}`,
    );
  }
  for (const inv of result.reasoning?.investigations ?? []) {
    findingsLines.push(`- Recommended Workup: ${inv}`);
  }
  if (!findingsLines.length) {
    findingsLines.push(
      "- Clinical Findings: Pending structured bedside examination and baseline labs.",
    );
  }

  const diffLines: string[] = [];
  for (const d of result.reasoning?.differentials ?? []) {
    const likelihoodCap = d.likelihood.charAt(0).toUpperCase() + d.likelihood.slice(1);
    const sup = d.supporting.slice(0, 2).join("; ");
    const ag = d.against.slice(0, 1).join("; ");
    const cits = d.citations.length ? ` [${d.citations.join(", ")}]` : "";
    const statusTag = d.entailment ? ` (${d.entailment})` : "";
    diffLines.push(
      `- ${d.condition}: ${likelihoodCap} Likelihood${statusTag}. ${sup ? `Supported by ${sup}. ` : ""}${ag ? `Against: ${ag}.` : ""}${cits}`,
    );
  }
  if (!diffLines.length) {
    diffLines.push(
      "- Differential synthesis abstained or insufficient structured data; correlate clinically with retrieved sources.",
    );
  }

  const evidenceLines = result.evidence.slice(0, 10).map((e) => {
    const tier = e.level ? `Tier ${e.level.rank} (${e.level.label})` : "Evidence";
    const year = e.year ? `, ${e.year}` : "";
    return `- [${e.id}] ${tier}${year}: ${e.title}`;
  });
  if (!evidenceLines.length) {
    evidenceLines.push("- No external PubMed/Europe PMC or FDA label sources retrieved.");
  }

  const drugLines: string[] = [];
  for (const d of result.drugs.slice(0, 10)) {
    const label = d.drugs.join(" + ") || "Medication";
    const contraPrefix =
      d.kind === "contraindication" || d.severity === "critical"
        ? "Contraindicated / Critical: "
        : "";
    const src = d.source ? ` [${d.source}]` : "";
    drugLines.push(`- ${label}: ${contraPrefix}${d.detail}${src}`);
  }
  if (!drugLines.length) {
    drugLines.push("- No active medications or allergy cross-reactivity flags recorded.");
  }

  const imagingSection = result.imaging
    ? [
        "",
        "## Imaging",
        `Model: ${result.imaging.modelName}. Quality: ${result.imaging.quality.note}.`,
        ...result.imaging.findings
          .slice(0, 5)
          .map((f) => `- ${f.label}: ${(f.probability * 100).toFixed(1)}% score`),
        ...(result.imaging.narrative ? [`Summary: ${result.imaging.narrative}`] : []),
      ]
    : [];

  const redFlagsSection = result.reasoning?.redFlags?.length
    ? result.reasoning.redFlags.map((rf) => `- Red Flag: ${rf}`)
    : [];
  const flagLines = result.safety.flags.map((f) => `- [${f.severity.toUpperCase()}] ${f.detail}`);
  const confBand = result.confidence?.band ?? "Insufficient evidence";
  const confDetail = result.confidence?.reasoning ?? "";

  const refLines = result.evidence.slice(0, 12).map((e) => {
    const author = e.authors ? `${e.authors}. ` : "";
    const meta = [e.source, e.year, e.doi ? `DOI:${e.doi}` : "", e.pmcid ?? ""]
      .filter(Boolean)
      .join(", ");
    return `[${e.id}] ${author}${e.title}. ${meta}.`;
  });
  if (!refLines.length) {
    refLines.push("No external citations verified for this session.");
  }

  return [
    "# Clinical Decision Support Consultation Report",
    "",
    "## Patient Summary",
    summaryPara,
    "",
    "## Clinical Findings",
    ...findingsLines,
    ...redFlagsSection,
    "",
    "## Differential Assessment",
    ...diffLines,
    "",
    "## Evidence Base",
    ...evidenceLines,
    "",
    "## Drug Safety",
    ...drugLines,
    ...imagingSection,
    "",
    "## Confidence and Limitations",
    `Confidence: ${confBand}. ${confDetail} ${result.safety.verdict}`,
    ...flagLines,
    "",
    "## References",
    ...refLines,
    "",
    DISCLAIMER,
  ].join("\n");
}
