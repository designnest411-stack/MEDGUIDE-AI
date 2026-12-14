import type { DrugFinding, NormalizedDrugProfile } from "@/lib/agents/types";

/**
 * Allergy cross-reactivity checking.
 *
 * Each entry maps an allergen keyword (including common brand/combination aliases)
 * to the drug classes and named agents that carry documented cross-reactivity risk.
 * This is a deterministic safety net that runs before any model output is shown.
 */
interface AllergyClass {
  /** Words in the recorded allergy that trigger this class. */
  match: string[];
  label: string;
  /** Agents that must not be given. */
  avoid: string[];
  /** Agents with partial cross-reactivity: use with caution. */
  caution?: string[];
  note: string;
}

export const ALLERGY_CLASSES: AllergyClass[] = [
  {
    match: [
      "penicillin",
      "amoxicillin",
      "co-amoxiclav",
      "augmentin",
      "ampicillin",
      "flucloxacillin",
      "benzylpenicillin",
      "piperacillin",
      "tazocin",
      "zosyn",
    ],
    label: "Penicillin / beta-lactam",
    avoid: [
      "penicillin",
      "amoxicillin",
      "co-amoxiclav",
      "amoxicillin-clavulanate",
      "augmentin",
      "ampicillin",
      "flucloxacillin",
      "piperacillin",
      "tazocin",
      "zosyn",
      "benzylpenicillin",
    ],
    caution: [
      "cefalexin",
      "cefuroxime",
      "ceftriaxone",
      "cefotaxime",
      "ceftazidime",
      "meropenem",
      "ertapenem",
      "imipenem",
    ],
    note: "Cephalosporins and carbapenems carry low but real cross-reactivity (roughly 1-2% for later-generation cephalosporins). Avoid entirely in documented IgE-mediated anaphylaxis; a non-severe rash history does not preclude a structurally dissimilar cephalosporin.",
  },
  {
    match: [
      "sulfa",
      "sulphonamide",
      "sulfonamide",
      "co-trimoxazole",
      "trimethoprim-sulfamethoxazole",
      "septrin",
      "bactrim",
      "sulfamethoxazole",
    ],
    label: "Sulfonamide",
    avoid: ["co-trimoxazole", "sulfamethoxazole", "sulfasalazine", "sulfadiazine", "bactrim"],
    caution: ["furosemide", "hydrochlorothiazide", "acetazolamide", "celecoxib", "glipizide"],
    note: "Non-antibiotic sulfonamides rarely cross-react, but review is warranted where the reaction was severe (e.g. SJS/TEN or fixed drug eruption).",
  },
  {
    match: ["macrolide", "erythromycin", "clarithromycin", "azithromycin", "zithromax"],
    label: "Macrolide",
    avoid: ["erythromycin", "clarithromycin", "azithromycin"],
    note: "Choose a structurally unrelated class such as a tetracycline or respiratory fluoroquinolone.",
  },
  {
    match: [
      "nsaid",
      "ibuprofen",
      "advil",
      "motrin",
      "aspirin",
      "ecospirin",
      "naproxen",
      "aleve",
      "diclofenac",
      "voltaren",
      "ketorolac",
    ],
    label: "NSAID / salicylate",
    avoid: ["ibuprofen", "naproxen", "diclofenac", "aspirin", "indometacin", "ketorolac"],
    caution: ["celecoxib", "etoricoxib"],
    note: "In aspirin-exacerbated respiratory disease or NSAID anaphylaxis, all COX-1 inhibitors must be avoided; a selective COX-2 inhibitor may be tolerated under supervision.",
  },
  {
    match: ["quinolone", "fluoroquinolone", "ciprofloxacin", "levofloxacin", "moxifloxacin"],
    label: "Fluoroquinolone",
    avoid: ["ciprofloxacin", "levofloxacin", "moxifloxacin", "ofloxacin"],
    note: "Class avoidance is advised; fluoroquinolone cross-reactivity within the class is high.",
  },
  {
    match: ["tetracycline", "doxycycline", "minocycline"],
    label: "Tetracycline",
    avoid: ["doxycycline", "tetracycline", "minocycline", "lymecycline"],
    note: "Avoid the whole class; consider a macrolide alternative where the indication allows.",
  },
  {
    match: ["ace inhibitor", "ramipril", "lisinopril", "enalapril", "perindopril", "captopril"],
    label: "ACE inhibitor",
    avoid: ["ramipril", "lisinopril", "enalapril", "perindopril", "captopril"],
    caution: ["losartan", "candesartan", "valsartan", "irbesartan", "telmisartan"],
    note: "After ACE-inhibitor angioedema, an ARB may still be used with caution and counselling; after cough alone an ARB is a standard substitution.",
  },
  {
    match: ["contrast", "iodinated contrast", "iodine"],
    label: "Iodinated contrast",
    avoid: ["iodinated contrast"],
    note: "Discuss premedication and alternative imaging with radiology before contrast-enhanced studies.",
  },
  {
    match: ["vancomycin", "glycopeptide", "teicoplanin"],
    label: "Glycopeptide",
    avoid: ["vancomycin", "teicoplanin"],
    note: "Distinguish infusion-rate-related flushing from true IgE-mediated hypersensitivity; consider daptomycin or linezolid if true allergy.",
  },
  {
    match: ["phenytoin", "carbamazepine", "oxcarbazepine", "lamotrigine", "phenobarbital"],
    label: "Aromatic anticonvulsant",
    avoid: ["phenytoin", "carbamazepine", "oxcarbazepine", "phenobarbital", "lamotrigine"],
    note: "High cross-reactivity among aromatic anticonvulsants (hypersensitivity syndrome / SJS-TEN); consider levetiracetam or valproate.",
  },
];

/** Entries that record the ABSENCE of an allergy: never treat these as allergens. */
const NEGATIONS =
  /^(nkda|nka|none(\s+known)?|nil|no\b|not\b|denies\b|negative\b|unknown\b|n\/a)|no\s+(known|other|reported|documented)\b/i;

export function parseAllergies(text?: string): string[] {
  if (!text) return [];
  return text
    .split(/[,;\n]+/)
    .map((s) =>
      s
        .replace(/\(.*?\)/g, "")
        // strip bullet glyphs / list markers pasted from notes
        .replace(/^[\s•·*\-–\u2014>\u2022]+/, "")
        .replace(/^\d+[.)]\s*/, "")
        .trim(),
    )
    .filter((s) => s.length > 2 && !NEGATIONS.test(s))
    .slice(0, 8);
}

/**
 * Cross-check recorded allergies against candidate treatments, active medications,
 * and normalized active ingredients.
 */
export function checkAllergies(
  allergyText: string | undefined,
  candidateDrugs: string[],
): DrugFinding[] {
  const allergies = parseAllergies(allergyText);
  if (!allergies.length) return [];

  const findings: DrugFinding[] = [];
  const candidates = candidateDrugs.map((d) => d.toLowerCase());

  for (const allergy of allergies) {
    const lower = allergy.toLowerCase();
    const cls = ALLERGY_CLASSES.find((c) => c.match.some((m) => lower.includes(m)));

    if (!cls) {
      findings.push({
        kind: "contraindication",
        severity: "info",
        drugs: [allergy],
        detail: `Recorded allergy "${allergy}" is not in the cross-reactivity library. Confirm the agent, the reaction type and its severity before prescribing.`,
        source: "Allergy cross-check",
        coverageStatus: "unknown-coverage",
      });
      continue;
    }

    const blocked = cls.avoid.filter((d) => candidates.some((c) => c.includes(d) || d.includes(c)));
    const cautioned = (cls.caution ?? []).filter((d) =>
      candidates.some((c) => c.includes(d) || d.includes(c)),
    );

    findings.push({
      kind: "contraindication",
      severity: blocked.length ? "critical" : "major",
      drugs: [allergy, ...blocked],
      detail: blocked.length
        ? `${cls.label} allergy recorded. Candidate/active medication(s) ${blocked.join(", ")} are in the same class and must not be given. ${cls.note}`
        : `${cls.label} allergy recorded. Avoid: ${cls.avoid.slice(0, 5).join(", ")}. ${cls.note}`,
      source: "Allergy cross-check",
      coverageStatus: "documented",
    });

    if (cautioned.length) {
      findings.push({
        kind: "warning",
        severity: "major",
        drugs: [allergy, ...cautioned],
        detail: `Partial cross-reactivity: ${cautioned.join(", ")} may be considered only after the reaction severity is confirmed. ${cls.note}`,
        source: "Allergy cross-check",
        coverageStatus: "potential",
      });
    }
  }

  return findings;
}

export interface DrugClinicalContext {
  renalImpairment?: boolean | undefined;
  hepaticImpairment?: boolean | undefined;
  pregnantOrLactating?: boolean | undefined;
  rawText?: string | undefined;
}

/**
 * Deterministic patient-context medication safety rules (renal, hepatic, pregnancy).
 * Operates over normalized ingredients and input drug names.
 */
export function checkPatientDrugContext(
  profiles: NormalizedDrugProfile[],
  rawDrugs: string[],
  context?: DrugClinicalContext,
): DrugFinding[] {
  if (!context) return [];
  const raw = (context.rawText ?? "").toLowerCase();
  const hasRenal =
    Boolean(context.renalImpairment) ||
    /\b(ckd|aki|renal failure|kidney injury|egfr\s*[<=]?\s*[12]?\d|creatinine\s*[>=]?\s*[2-9])\b/i.test(
      raw,
    );
  const hasHepatic =
    Boolean(context.hepaticImpairment) ||
    /\b(cirrhosis|hepatic failure|liver failure|decompensated liver|encephalopathy|child-pugh)\b/i.test(
      raw,
    );
  const hasPregnancy =
    Boolean(context.pregnantOrLactating) ||
    /\b(pregnan|gestation|trimester|lactat|breastfeed)\b/i.test(raw);

  const tokens = Array.from(
    new Set([
      ...rawDrugs.map((d) => d.toLowerCase()),
      ...profiles.flatMap((p) => [
        p.normalizedName.toLowerCase(),
        ...p.activeIngredients.map((i) => i.toLowerCase()),
        ...p.drugClasses.map((c) => c.toLowerCase()),
      ]),
    ]),
  );

  const hasAny = (terms: string[]) =>
    terms.some((term) => tokens.some((tok) => tok.includes(term)));

  const findings: DrugFinding[] = [];

  if (hasRenal) {
    if (hasAny(["metformin"])) {
      findings.push({
        kind: "contraindication",
        severity: "critical",
        drugs: ["Metformin"],
        detail:
          "Renal context detected: Metformin is contraindicated at eGFR < 30 mL/min/1.73m2 and in acute kidney injury due to lactic acidosis risk. Verify eGFR and hold if acutely impaired.",
        source: "Clinical Context Guard (Renal)",
        coverageStatus: "documented",
      });
    }
    if (hasAny(["ibuprofen", "naproxen", "diclofenac", "ketorolac", "nsaid"])) {
      findings.push({
        kind: "contraindication",
        severity: "critical",
        drugs: ["NSAID"],
        detail:
          "Renal context detected: Systemic NSAIDs reduce afferent arteriolar perfusion and can precipitate acute-on-chronic kidney injury and hyperkalemia.",
        source: "Clinical Context Guard (Renal)",
        coverageStatus: "documented",
      });
    }
    if (hasAny(["spironolactone", "eplerenone", "amiloride"])) {
      findings.push({
        kind: "warning",
        severity: "major",
        drugs: ["Potassium-sparing diuretic"],
        detail:
          "Renal context detected: Monitor serum potassium and creatinine closely; avoid if eGFR < 30 or hyperkalemic.",
        source: "Clinical Context Guard (Renal)",
        coverageStatus: "documented",
      });
    }
    if (hasAny(["enoxaparin", "apixaban", "rivaroxaban", "dabigatran", "nitrofurantoin"])) {
      findings.push({
        kind: "dosage",
        severity: "major",
        drugs: ["Renally cleared agent"],
        detail:
          "Renal context detected: Anticoagulants (DOACs/LMWH) and nitrofurantoin require eGFR-based dose adjustment or avoidance in severe renal impairment.",
        source: "Clinical Context Guard (Renal)",
        coverageStatus: "documented",
      });
    }
  }

  if (hasHepatic) {
    if (hasAny(["ibuprofen", "naproxen", "diclofenac", "nsaid"])) {
      findings.push({
        kind: "contraindication",
        severity: "critical",
        drugs: ["NSAID"],
        detail:
          "Hepatic cirrhosis/impairment context detected: NSAIDs precipitate hepatorenal syndrome, GI bleeding, and fluid retention.",
        source: "Clinical Context Guard (Hepatic)",
        coverageStatus: "documented",
      });
    }
    if (hasAny(["acetaminophen", "paracetamol"])) {
      findings.push({
        kind: "dosage",
        severity: "major",
        drugs: ["Acetaminophen / Paracetamol"],
        detail:
          "Hepatic impairment context detected: Restrict maximum daily dose (typically <= 2 g/day in chronic liver disease) and monitor LFTs.",
        source: "Clinical Context Guard (Hepatic)",
        coverageStatus: "documented",
      });
    }
  }

  if (hasPregnancy) {
    if (
      hasAny([
        "ramipril",
        "lisinopril",
        "enalapril",
        "losartan",
        "valsartan",
        "telmisartan",
        "warfarin",
        "apixaban",
        "rivaroxaban",
        "atorvastatin",
        "rosuvastatin",
        "doxycycline",
        "ciprofloxacin",
      ])
    ) {
      findings.push({
        kind: "pregnancy",
        severity: "critical",
        drugs: ["Pregnancy-restricted medication"],
        detail:
          "Pregnancy/lactation context detected: RAAS blockers (ACEi/ARB), warfarin, DOACs, statins, tetracyclines, and fluoroquinolones carry documented fetal/lactation risks. Confirm pregnancy status and FDA PLLR labeling.",
        source: "Clinical Context Guard (Pregnancy)",
        coverageStatus: "documented",
      });
    }
  }

  return findings;
}
