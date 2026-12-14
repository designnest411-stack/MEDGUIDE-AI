/** Free medical data sources. Server-only (avoids browser CORS issues). */

import type { DrugFinding, EvidenceSource, NormalizedDrugProfile } from "@/lib/agents/types";
import {
  checkAllergies,
  checkPatientDrugContext,
  type DrugClinicalContext,
} from "@/lib/medical/allergy";
import {
  deduplicateAndMergeEvidence,
  expandMedicalQuery,
  isRetractedRecord,
  parsePubMedXml,
  rankEvidenceWithRRF,
} from "@/lib/medical/retrieval";

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
const UA = { "User-Agent": "MedGuideAI/2.0 (academic clinical decision support)" };

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}
const pubmedCache = new Map<string, CacheEntry<EvidenceSource[]>>();
const PUBMED_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const PUBMED_CACHE_MAX_ENTRIES = 200;

async function safeJson<T>(url: string, fallback: T, attempts = 2): Promise<T> {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { headers: UA });
      if (res.ok) return (await res.json()) as T;
      if (res.status !== 429 && res.status < 500) return fallback;
    } catch {
      /* retry */
    }
    if (i < attempts - 1) await new Promise((r) => setTimeout(r, 350 * (i + 1)));
  }
  return fallback;
}

async function safeText(url: string, fallback = "", attempts = 2): Promise<string> {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { headers: UA });
      if (res.ok) return await res.text();
      if (res.status !== 429 && res.status < 500) return fallback;
    } catch {
      /* retry */
    }
    if (i < attempts - 1) await new Promise((r) => setTimeout(r, 350 * (i + 1)));
  }
  return fallback;
}

function ncbiParams(): string {
  const key = process.env["NCBI_API_KEY"];
  const base = "&tool=medguide_ai&email=research@medguide.local";
  return key ? `${base}&api_key=${encodeURIComponent(key)}` : base;
}

function setBoundedCache(key: string, data: EvidenceSource[]) {
  if (pubmedCache.size >= PUBMED_CACHE_MAX_ENTRIES) {
    const oldestKey = pubmedCache.keys().next().value;
    if (oldestKey !== undefined) pubmedCache.delete(oldestKey);
  }
  pubmedCache.set(key, {
    data,
    expiresAt: Date.now() + PUBMED_CACHE_TTL_MS,
  });
}

/**
 * Searches PubMed and retrieves full structured XML abstracts, DOIs, PMCIDs,
 * publication types, and retraction flags via efetch.fcgi.
 */
export async function searchPubMed(query: string, limit = 8): Promise<EvidenceSource[]> {
  const { expanded } = expandMedicalQuery(query);
  const cacheKey = `pm:${expanded.toLowerCase()}:${limit}`;
  const cached = pubmedCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  const term = encodeURIComponent(expanded);
  const search = await safeJson<{ esearchresult?: { idlist?: string[] } }>(
    `${EUTILS}/esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax=${limit}&term=${term}${ncbiParams()}`,
    {},
  );
  const ids = search.esearchresult?.idlist ?? [];
  if (!ids.length) return [];

  const xml = await safeText(
    `${EUTILS}/efetch.fcgi?db=pubmed&retmode=xml&id=${ids.join(",")}${ncbiParams()}`,
    "",
  );
  const parsed = parsePubMedXml(xml).filter((e) => !e.retracted);

  setBoundedCache(cacheKey, parsed);
  return parsed;
}

/**
 * Europe PMC (`resultType=core`): returns full abstracts, PMIDs, DOIs, PMCIDs,
 * open-access flags, and publication types for retraction filtering.
 */
export async function searchEuropePmc(query: string, limit = 6): Promise<EvidenceSource[]> {
  const { expanded } = expandMedicalQuery(query);
  const cacheKey = `epmc:${expanded.toLowerCase()}:${limit}`;
  const cached = pubmedCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  const data = await safeJson<{
    resultList?: {
      result?: {
        id?: string;
        source?: string;
        pmid?: string;
        pmcid?: string;
        title?: string;
        authorString?: string;
        pubYear?: string;
        journalTitle?: string;
        journalInfo?: { journal?: { title?: string } };
        abstractText?: string;
        pubTypeList?: { pubType?: string[] };
        isOpenAccess?: string;
        doi?: string;
      }[];
    };
  }>(
    `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(
      expanded,
    )}&format=json&pageSize=${limit}&resultType=core`,
    {},
  );

  const out: EvidenceSource[] = [];
  for (const r of data.resultList?.result ?? []) {
    if (!r.title) continue;
    const title = r.title.replace(/<\/?[^>]+>/g, "").replace(/\.$/, "");
    const pubTypes = r.pubTypeList?.pubType ?? [];
    if (isRetractedRecord(pubTypes, title)) continue;

    const abstract = r.abstractText
      ? r.abstractText
          .replace(/<\/?[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
      : undefined;
    const journal = r.journalInfo?.journal?.title ?? r.journalTitle;
    const year = Number(r.pubYear) || undefined;
    const isOA = r.isOpenAccess === "Y";

    out.push({
      id: r.pmid ? `pmid:${r.pmid}` : `epmc:${r.source ?? "MED"}${r.id ?? ""}`,
      pmid: r.pmid,
      pmcid: r.pmcid,
      doi: r.doi,
      title,
      source: "Europe PMC",
      url: r.pmid
        ? `https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/`
        : r.doi
          ? `https://doi.org/${r.doi}`
          : `https://europepmc.org/article/${r.source ?? "MED"}/${r.id ?? ""}`,
      year,
      authors: (r.authorString ?? "").split(",").slice(0, 3).join(",").trim() || undefined,
      pubTypes: pubTypes.length ? pubTypes : undefined,
      abstract,
      snippet: abstract
        ? abstract.slice(0, 320) + (abstract.length > 320 ? "..." : "")
        : [journal, pubTypes[0]].filter(Boolean).join(" · ") || undefined,
      textScope: isOA && r.pmcid ? "full-text-oa" : abstract ? "abstract" : "metadata-only",
      retracted: false,
    });
  }

  setBoundedCache(cacheKey, out);
  return out;
}

/** ClinicalTrials.gov v2: free, no key. Surfaces active/recruiting/completed studies. */
export async function searchTrials(condition: string, limit = 3): Promise<EvidenceSource[]> {
  if (!condition.trim()) return [];
  const { expanded } = expandMedicalQuery(condition);
  const data = await safeJson<{
    studies?: {
      protocolSection?: {
        identificationModule?: { nctId?: string; briefTitle?: string };
        statusModule?: { overallStatus?: string; startDateStruct?: { date?: string } };
        designModule?: { phases?: string[]; enrollmentInfo?: { count?: number } };
        descriptionModule?: { briefSummary?: string };
      };
    }[];
  }>(
    `https://clinicaltrials.gov/api/v2/studies?query.cond=${encodeURIComponent(
      expanded,
    )}&filter.overallStatus=RECRUITING|ACTIVE_NOT_RECRUITING|COMPLETED&pageSize=${limit}&sort=LastUpdatePostDate:desc`,
    {},
  );
  return (data.studies ?? [])
    .map((s) => {
      const p = s.protocolSection;
      const id = p?.identificationModule?.nctId;
      const title = p?.identificationModule?.briefTitle;
      if (!id || !title) return null;
      const phase = p?.designModule?.phases?.join("/");
      const n = p?.designModule?.enrollmentInfo?.count;
      const summary = p?.descriptionModule?.briefSummary?.replace(/\s+/g, " ").trim();
      return {
        id: `nct:${id}`,
        title,
        source: "Trial" as const,
        url: `https://clinicaltrials.gov/study/${id}`,
        year: Number((p?.statusModule?.startDateStruct?.date ?? "").slice(0, 4)) || undefined,
        abstract: summary,
        snippet:
          summary?.slice(0, 260) ??
          ([p?.statusModule?.overallStatus, phase, n ? `n=${n}` : ""].filter(Boolean).join(" · ") ||
            undefined),
        textScope: summary ? "abstract" : "metadata-only",
      } satisfies EvidenceSource;
    })
    .filter(Boolean) as EvidenceSource[];
}

/**
 * External WHO search portal link (not retrieved guideline text).
 * Tagged as `search-portal` so it does not inflate Tier-1 evidence scoring.
 */
export async function whoGuidelines(query: string): Promise<EvidenceSource[]> {
  return [
    {
      id: `who:${query.slice(0, 40)}`,
      title: `WHO guidelines portal search: ${query}`,
      source: "WHO",
      url: `https://www.who.int/publications/who-guidelines?q=${encodeURIComponent(query)}`,
      snippet: "External WHO guideline search link (open in browser to verify primary guidance).",
      textScope: "search-portal",
    },
  ];
}

/* ------------------------------------------------------------------ *
 * Evidence grading: Oxford-style tiers inferred from publication types,
 * source metadata, and title/abstract markers.
 * ------------------------------------------------------------------ */

export function gradeEvidence(source: EvidenceSource): EvidenceSource {
  if (source.textScope === "search-portal") {
    return {
      ...source,
      level: { rank: 5, label: "External search portal" },
    };
  }

  const pubTypesText = (source.pubTypes ?? []).join(" ").toLowerCase();
  const t = `${pubTypesText} ${source.title} ${source.snippet ?? ""}`.toLowerCase();

  let level = { rank: 4, label: "Observational / narrative" };
  if (source.source === "openFDA" || source.source === "DailyMed") {
    level = { rank: 1, label: "Regulatory label" };
  } else if (/preprint/.test(pubTypesText) || source.id.startsWith("epmc:PPR")) {
    level = { rank: 5, label: "Preprint (non-peer-reviewed)" };
  } else if (
    source.source === "Guideline" ||
    /practice guideline|guideline|consensus statement|recommendation/.test(t)
  ) {
    level = { rank: 1, label: "Guideline" };
  } else if (/systematic review|meta-analysis|cochrane/.test(t)) {
    level = { rank: 1, label: "Systematic review" };
  } else if (/randomi[sz]ed|randomised controlled|rct\b|double-blind|placebo-controlled/.test(t)) {
    level = { rank: 2, label: "Randomised trial" };
  } else if (source.source === "Trial") {
    level = { rank: 2, label: "Registered trial" };
  } else if (/cohort|prospective|case-control|registry/.test(t)) {
    level = { rank: 3, label: "Cohort / case-control" };
  } else if (/case report|case series/.test(t)) {
    level = { rank: 5, label: "Case report" };
  }

  return { ...source, level };
}

/**
 * Multi-source hybrid medical retrieval with MeSH/abbreviation expansion,
 * targeted guideline querying, retraction filtering, cross-source merge,
 * and Reciprocal Rank Fusion (RRF) reranking.
 */
export async function searchMedicalEvidence(opts: {
  queries: string[];
  conditions?: string[];
  specialty?: Specialty;
  maxResults?: number;
}): Promise<{
  evidence: EvidenceSource[];
  portals: EvidenceSource[];
  retractedFilteredCount: number;
}> {
  const cleanQueries = (opts.queries.length ? opts.queries : [""]).filter(Boolean).slice(0, 3);
  const leadCondition = opts.conditions?.[0] || cleanQueries[0] || "";
  const { guidelineQuery } = expandMedicalQuery(leadCondition);

  // Run primary PubMed + Europe PMC + guideline query + trials with bounded concurrency
  const rankedLists: EvidenceSource[][] = [];
  for (const q of cleanQueries) {
    const [pm, ep] = await Promise.all([
      searchPubMed(q, 6).catch(() => [] as EvidenceSource[]),
      searchEuropePmc(q, 5).catch(() => [] as EvidenceSource[]),
    ]);
    rankedLists.push(pm, ep);
  }

  // Targeted PubMed guideline / systematic review retrieval for genuine Tier-1 abstracts
  if (leadCondition) {
    const [guidePm, trials] = await Promise.all([
      searchPubMed(guidelineQuery, 4).catch(() => [] as EvidenceSource[]),
      searchTrials(leadCondition, 3).catch(() => [] as EvidenceSource[]),
    ]);
    rankedLists.push(guidePm, trials);
  }

  // Fallback condition queries if combined hits are sparse
  const rawCombined = rankedLists.flat();
  if (deduplicateAndMergeEvidence(rawCombined).length < 4 && opts.conditions?.length) {
    for (const c of opts.conditions.slice(0, 2)) {
      const [pm, ep] = await Promise.all([
        searchPubMed(`${c} diagnosis management`, 5).catch(() => [] as EvidenceSource[]),
        searchEuropePmc(`${c} management review`, 5).catch(() => [] as EvidenceSource[]),
      ]);
      rankedLists.push(pm, ep);
    }
  }

  const retractedFilteredCount = rankedLists.flat().filter((e) => e.retracted).length;
  const gradedLists = rankedLists.map((list) => list.map(gradeEvidence));
  const queryContext = `${cleanQueries.join(" ")} ${(opts.conditions ?? []).join(" ")}`;
  const evidence = rankEvidenceWithRRF(gradedLists, queryContext, opts.maxResults ?? 10);

  const portals = [
    ...specialtyGuidelines(opts.specialty ?? "general", leadCondition),
    ...(await whoGuidelines(leadCondition)),
  ].map(gradeEvidence);

  return { evidence, portals, retractedFilteredCount };
}

/* ------------------------------------------------------------------ *
 * Drug Normalization (RxNorm + RxClass + DailyMed) & openFDA SPL Safety
 * ------------------------------------------------------------------ */

export async function rxNormLookup(
  drug: string,
): Promise<{ rxcui?: string | undefined; name?: string | undefined }> {
  const exact = await safeJson<{ idGroup?: { rxnormId?: string[]; name?: string } }>(
    `https://rxnav.nlm.nih.gov/REST/rxcui.json?name=${encodeURIComponent(drug)}&search=2`,
    {},
  );
  if (exact.idGroup?.rxnormId?.[0]) {
    return { rxcui: exact.idGroup.rxnormId[0], name: exact.idGroup.name ?? drug };
  }

  // Approximate term fallback for typos or brand+strength strings
  const approx = await safeJson<{
    approximateGroup?: { candidate?: { rxcui?: string; name?: string }[] };
  }>(
    `https://rxnav.nlm.nih.gov/REST/approximateTerm.json?term=${encodeURIComponent(drug)}&maxEntries=1`,
    {},
  );
  const top = approx.approximateGroup?.candidate?.[0];
  return { rxcui: top?.rxcui, name: top?.name ?? drug };
}

export async function normalizeMedication(drug: string): Promise<NormalizedDrugProfile> {
  const lookup = await rxNormLookup(drug);
  if (!lookup.rxcui) {
    return {
      inputName: drug,
      normalizedName: drug,
      activeIngredients: [],
      drugClasses: [],
      status: "unmatched",
    };
  }

  const rxcui = lookup.rxcui;
  const [relData, classData, dmData] = await Promise.all([
    safeJson<{
      relatedGroup?: {
        conceptGroup?: { tty?: string; conceptProperties?: { name?: string }[] }[];
      };
    }>(`https://rxnav.nlm.nih.gov/REST/rxcui/${rxcui}/related.json?tty=IN+PIN`, {}),
    safeJson<{
      rxclassDrugInfoList?: {
        rxclassDrugInfo?: { rxclassMinConceptItem?: { className?: string } }[];
      };
    }>(
      `https://rxnav.nlm.nih.gov/REST/rxclass/class/byRxcui.json?rxcui=${rxcui}&relaSource=FDASPL`,
      {},
    ),
    safeJson<{
      data?: { setid?: string; title?: string; published_date?: string }[];
    }>(`https://dailymed.nlm.nih.gov/dailymed/services/v2/spls.json?rxcui=${rxcui}&pagesize=1`, {}),
  ]);

  const activeIngredients = Array.from(
    new Set(
      (relData.relatedGroup?.conceptGroup ?? [])
        .flatMap((g) => g.conceptProperties ?? [])
        .map((c) => c.name ?? "")
        .filter(Boolean),
    ),
  );

  const drugClasses = Array.from(
    new Set(
      (classData.rxclassDrugInfoList?.rxclassDrugInfo ?? [])
        .map((d) => d.rxclassMinConceptItem?.className ?? "")
        .filter(Boolean),
    ),
  ).slice(0, 5);

  const dm = dmData.data?.[0];

  return {
    inputName: drug,
    normalizedName: lookup.name ?? drug,
    rxcui,
    activeIngredients: activeIngredients.length ? activeIngredients : [lookup.name ?? drug],
    drugClasses,
    dailyMedSetId: dm?.setid,
    dailyMedUrl: dm?.setid
      ? `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${dm.setid}`
      : undefined,
    labelDate: dm?.published_date,
    status: "matched",
  };
}

function clipSection(sections?: string[], maxLen = 780): string {
  const raw = (sections?.[0] ?? "").replace(/\s+/g, " ").trim();
  if (!raw) return "";
  if (raw.length <= maxLen) return raw;
  const cut = raw.slice(0, maxLen);
  const lastPeriod = cut.lastIndexOf(". ");
  return lastPeriod > maxLen * 0.55 ? cut.slice(0, lastPeriod + 1) : `${cut}...`;
}

function formatFdaDate(effectiveTime?: string): string | undefined {
  if (!effectiveTime || effectiveTime.length < 8) return effectiveTime;
  return `${effectiveTime.slice(0, 4)}-${effectiveTime.slice(4, 6)}-${effectiveTime.slice(6, 8)}`;
}

interface FdaLabelRaw {
  set_id?: string;
  effective_time?: string;
  boxed_warning?: string[];
  warnings?: string[];
  warnings_and_cautions?: string[];
  contraindications?: string[];
  drug_interactions?: string[];
  adverse_reactions?: string[];
  pregnancy?: string[];
  pregnancy_or_breast_feeding?: string[];
  use_in_specific_populations?: string[];
  dosage_and_administration?: string[];
  openfda?: {
    generic_name?: string[];
    brand_name?: string[];
    pharm_class_epc?: string[];
    rxcui?: string[];
  };
}

export async function searchFdaLabel(
  drug: string,
  rxcui?: string,
): Promise<{
  evidence: EvidenceSource[];
  findings: DrugFinding[];
  rawInteractionText?: string | undefined;
  rawContraText?: string | undefined;
  labelDate?: string | undefined;
  labelUrl?: string | undefined;
}> {
  let data: { results?: FdaLabelRaw[] } = {};

  if (rxcui) {
    data = await safeJson<{ results?: FdaLabelRaw[] }>(
      `https://api.fda.gov/drug/label.json?search=openfda.rxcui:"${encodeURIComponent(rxcui)}"&limit=1`,
      {},
    );
  }

  if (!data.results?.length) {
    data = await safeJson<{ results?: FdaLabelRaw[] }>(
      `https://api.fda.gov/drug/label.json?search=openfda.generic_name:"${encodeURIComponent(
        drug,
      )}"+openfda.brand_name:"${encodeURIComponent(drug)}"&limit=1`,
      {},
    );
  }

  const r = data.results?.[0];
  if (!r) return { evidence: [], findings: [] };

  const labelDate = formatFdaDate(r.effective_time);
  const labelUrl = r.set_id
    ? `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${r.set_id}`
    : `https://labels.fda.gov/?query=${encodeURIComponent(drug)}`;
  const sourceTag = `openFDA SPL${labelDate ? ` (${labelDate})` : ""}`;

  const findings: DrugFinding[] = [];
  const push = (kind: DrugFinding["kind"], severity: DrugFinding["severity"], text: string) => {
    if (text) {
      findings.push({
        kind,
        severity,
        drugs: [drug],
        detail: text,
        source: sourceTag,
        coverageStatus: "documented",
        labelDate,
        url: labelUrl,
      });
    }
  };

  push("warning", "critical", clipSection(r.boxed_warning));
  push("contraindication", "critical", clipSection(r.contraindications));
  push("interaction", "major", clipSection(r.drug_interactions));
  push("warning", "major", clipSection(r.warnings_and_cautions) || clipSection(r.warnings));
  push(
    "pregnancy",
    "major",
    clipSection(r.pregnancy_or_breast_feeding) || clipSection(r.pregnancy),
  );
  push(
    "dosage",
    "info",
    clipSection(r.use_in_specific_populations) || clipSection(r.dosage_and_administration),
  );
  push("side-effect", "moderate", clipSection(r.adverse_reactions));

  const labelName = r.openfda?.generic_name?.[0] ?? drug;
  const snippet =
    clipSection(r.boxed_warning, 300) ||
    clipSection(r.contraindications, 300) ||
    clipSection(r.warnings, 300);

  return {
    evidence: [
      {
        id: `fda:${drug.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        title: `FDA Structured Product Label: ${labelName}`,
        source: "openFDA",
        url: labelUrl,
        year: labelDate ? Number(labelDate.slice(0, 4)) || undefined : undefined,
        abstract: [
          clipSection(r.boxed_warning, 400),
          clipSection(r.contraindications, 400),
          clipSection(r.drug_interactions, 400),
        ]
          .filter(Boolean)
          .join(" "),
        snippet,
        textScope: "label",
      },
    ],
    findings,
    rawInteractionText: (r.drug_interactions ?? []).join(" ").toLowerCase(),
    rawContraText:
      `${(r.contraindications ?? []).join(" ")} ${(r.boxed_warning ?? []).join(" ")}`.toLowerCase(),
    labelDate,
    labelUrl,
  };
}

/**
 * Legacy wrapper preserved for backwards compatibility.
 * NLM discontinued RxNav /REST/interaction/list.json on Jan 2, 2024;
 * multi-drug safety now uses `analyzeDrugSafety` (RxNorm + DailyMed + openFDA SPL).
 */
export async function rxNormInteractions(drugs: string[]): Promise<DrugFinding[]> {
  if (drugs.length < 2) return [];
  const res = await analyzeDrugSafety({ drugs });
  return res.findings.filter(
    (f) => f.kind === "interaction" || f.kind === "duplicate" || f.kind === "coverage",
  );
}

const CLASS_KEYWORDS: Array<[RegExp, string]> = [
  [/nonsteroidal anti-inflammatory|nsaid/i, "nsaid"],
  [/anticoagulant|factor xa|vitamin k antagonist/i, "anticoagulant"],
  [/antiplatelet|platelet aggregation/i, "antiplatelet"],
  [/angiotensin converting enzyme|ace inhibitor/i, "ace inhibitor"],
  [/angiotensin.*receptor blocker|arb\b/i, "angiotensin receptor blocker"],
  [/beta-adrenergic blocker|beta blocker/i, "beta blocker"],
  [/macrolide/i, "macrolide"],
  [/fluoroquinolone/i, "fluoroquinolone"],
  [/proton pump inhibitor/i, "proton pump inhibitor"],
  [/loop diuretic/i, "loop diuretic"],
  [/thiazide/i, "thiazide"],
  [/ssri|serotonin reuptake/i, "ssri"],
  [/sulfonylurea/i, "sulfonylurea"],
  [/hmg-coa reductase|statin/i, "statin"],
];

/**
 * Full Medication Reconciliation & Multi-Drug Safety Engine:
 * - Normalizes drugs to RxCUI + active ingredients + EPC classes + DailyMed SetIDs
 * - Detects duplicate active ingredients or overlapping classes
 * - Scans official FDA SPL `drug_interactions` & `contraindications` for cross-mentions
 * - Runs deterministic allergy cross-reactivity & patient renal/hepatic/pregnancy context guards
 * - Explicitly reports coverage gaps when SPL cross-mentions are absent or sources unavailable
 */
export async function analyzeDrugSafety(opts: {
  drugs: string[];
  allergies?: string | undefined;
  candidateTreatments?: string[] | undefined;
  clinicalContext?: DrugClinicalContext | undefined;
}): Promise<{
  profiles: NormalizedDrugProfile[];
  findings: DrugFinding[];
  evidence: EvidenceSource[];
}> {
  const cleanDrugs = opts.drugs
    .map((d) => d.trim())
    .filter(Boolean)
    .slice(0, 6);

  const profiles = await Promise.all(cleanDrugs.map((d) => normalizeMedication(d)));
  const fdaResults = await Promise.all(profiles.map((p) => searchFdaLabel(p.inputName, p.rxcui)));

  // Enrich profiles with openFDA URL/date if DailyMed didn't return one
  profiles.forEach((p, idx) => {
    const fda = fdaResults[idx];
    if (fda?.labelUrl) p.openFdaUrl = fda.labelUrl;
    if (!p.labelDate && fda?.labelDate) p.labelDate = fda.labelDate;
  });

  const findings: DrugFinding[] = [];
  const evidence: EvidenceSource[] = fdaResults.flatMap((r) => r.evidence);

  // 1. Deterministic Allergy Cross-Reactivity (checking active drugs, resolved ingredients, and candidate treatments)
  const allDrugTokens = Array.from(
    new Set([
      ...cleanDrugs,
      ...profiles.flatMap((p) => [p.normalizedName, ...p.activeIngredients]),
      ...(opts.candidateTreatments ?? []),
    ]),
  );
  findings.push(...checkAllergies(opts.allergies, allDrugTokens));

  // 2. Deterministic Renal / Hepatic / Pregnancy Context Rules
  findings.push(...checkPatientDrugContext(profiles, cleanDrugs, opts.clinicalContext));

  // 3. Duplicate Active Ingredient Detection
  if (profiles.length >= 2) {
    const ingMap = new Map<string, string[]>();
    for (const p of profiles) {
      for (const ing of p.activeIngredients) {
        const key = ing.toLowerCase();
        if (!ingMap.has(key)) ingMap.set(key, []);
        ingMap.get(key)!.push(p.inputName);
      }
    }
    for (const [ing, owners] of ingMap.entries()) {
      const uniqueOwners = Array.from(new Set(owners));
      if (uniqueOwners.length >= 2) {
        findings.push({
          kind: "duplicate",
          severity: "major",
          drugs: uniqueOwners,
          detail: `Duplicate active ingredient detected (${ing}) across: ${uniqueOwners.join(" + ")}. Verify whether intentional titration or therapeutic duplication.`,
          source: "RxNorm Ingredient Reconciliation",
          coverageStatus: "documented",
        });
      }
    }

    // 4. Cross-Mention SPL Interaction Screening
    let crossMatchesFound = 0;
    for (let i = 0; i < profiles.length; i++) {
      const sourceDrug = profiles[i]!;
      const sourceFda = fdaResults[i];
      const hay = `${sourceFda?.rawContraText ?? ""} ${sourceFda?.rawInteractionText ?? ""}`;
      if (!hay.trim()) continue;

      for (let j = 0; j < profiles.length; j++) {
        if (i === j) continue;
        const targetDrug = profiles[j]!;
        const searchTerms = new Set<string>([
          targetDrug.inputName.toLowerCase(),
          targetDrug.normalizedName.toLowerCase(),
          ...targetDrug.activeIngredients.map((x) => x.toLowerCase()),
        ]);
        for (const cls of targetDrug.drugClasses) {
          for (const [re, kw] of CLASS_KEYWORDS) {
            if (re.test(cls)) searchTerms.add(kw);
          }
        }

        const matchedTerm = [...searchTerms].find(
          (term) =>
            term.length >= 4 &&
            new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(hay),
        );

        if (matchedTerm) {
          crossMatchesFound++;
          const idxPos = hay.indexOf(matchedTerm);
          const excerpt = hay.slice(Math.max(0, idxPos - 90), idxPos + 220).trim();
          findings.push({
            kind: "interaction",
            severity: sourceFda?.rawContraText?.includes(matchedTerm) ? "critical" : "major",
            drugs: [sourceDrug.inputName, targetDrug.inputName],
            detail: `FDA label for ${sourceDrug.inputName} mentions "${matchedTerm}" in safety/interaction sections: "...${excerpt}..."`,
            source: `openFDA SPL Cross-Reference${sourceFda?.labelDate ? ` (${sourceFda.labelDate})` : ""}`,
            coverageStatus: "documented",
            labelDate: sourceFda?.labelDate,
            url: sourceFda?.labelUrl,
          });
        }
      }
    }

    if (crossMatchesFound === 0) {
      const missingLabels = profiles.filter((_, i) => !fdaResults[i]?.evidence.length);
      findings.push({
        kind: "coverage",
        severity: "info",
        drugs: cleanDrugs,
        detail:
          missingLabels.length === profiles.length
            ? "Could not retrieve openFDA labels for these entries. Pairwise interaction coverage is unavailable."
            : "No direct cross-mentions were found across retrieved openFDA SPL interaction sections. Note: Free openFDA/DailyMed label matching has partial coverage compared to commercial DDI matrices and does NOT confirm absence of interaction.",
        source: "SPL Coverage Guard",
        coverageStatus:
          missingLabels.length === profiles.length ? "source-unavailable" : "none-found",
      });
    }
  }

  // 5. Add individual label warnings/contraindications
  for (const r of fdaResults) {
    findings.push(...r.findings);
  }

  // Flag unmatched drugs explicitly so clinician knows label coverage was missing
  for (let i = 0; i < profiles.length; i++) {
    const p = profiles[i]!;
    if (!fdaResults[i]?.evidence.length) {
      findings.push({
        kind: "coverage",
        severity: "info",
        drugs: [p.inputName],
        detail: `No matching openFDA product label found for "${p.inputName}"${p.rxcui ? ` (RxCUI ${p.rxcui})` : ""}. Check spelling or generic ingredient name.`,
        source: "openFDA / RxNorm Coverage",
        coverageStatus: "unknown-coverage",
      });
    }
  }

  return { profiles, findings, evidence };
}

/* ------------------------------------------------------------------ *
 * Specialty-aware guideline routing: external search portals.
 * ------------------------------------------------------------------ */

export type Specialty =
  | "cardiology"
  | "pulmonology"
  | "infectious-disease"
  | "neurology"
  | "oncology"
  | "pediatrics"
  | "obstetrics"
  | "psychiatry"
  | "endocrinology"
  | "nephrology"
  | "gastroenterology"
  | "dermatology"
  | "rheumatology"
  | "emergency"
  | "general";

const SPECIALTY_TERMS: Record<Exclude<Specialty, "general">, RegExp> = {
  cardiology:
    /chest pain|myocardial|angina|heart failure|arrhythmi|atrial fibrillation|hypertens|acs\b|stemi|troponin/i,
  pulmonology: /cough|dyspn|pneumon|asthma|copd|pulmonary|tuberculosis|pleural|hypox/i,
  "infectious-disease":
    /fever|sepsis|infection|malaria|dengue|hiv|covid|antibiotic|abscess|meningitis/i,
  neurology:
    /seizure|stroke|headache|migraine|neuropath|parkinson|epilep|weakness|paresis|dementia/i,
  oncology: /cancer|tumou?r|carcinoma|lymphoma|leukemi|metasta|chemotherap|oncolog/i,
  pediatrics: /child|infant|neonat|p(a)?ediatric|toddler|newborn|\b\d{1,2}\s*(month|week)s?\s*old/i,
  obstetrics: /pregnan|obstetric|postpartum|gestation|preeclamp|labour|labor\b|fetal/i,
  psychiatry: /depress|anxiety|psychosis|schizophren|bipolar|suicid|substance use/i,
  endocrinology: /diabet|thyroid|insulin|hba1c|adrenal|pituitary|obesity|hypoglyc/i,
  nephrology: /renal|kidney|creatinine|dialysis|nephro|proteinuria|aki\b|ckd\b/i,
  gastroenterology: /abdominal pain|liver|hepat|gastro|diarrh|ulcer|pancreat|jaundice|ibd|colitis/i,
  dermatology: /rash|skin lesion|dermat|eczema|psoria|urticaria|pruritus/i,
  rheumatology: /arthrit|lupus|joint pain|vasculitis|rheumat|autoimmune|gout/i,
  emergency: /trauma|shock|resuscitat|unconscious|collapse|overdose|cardiac arrest/i,
};

export function detectSpecialty(text: string, primaryText?: string): Specialty {
  const context = text.toLowerCase();
  const primary = (primaryText ?? "").toLowerCase();
  let best: Specialty = "general";
  let bestScore = 0;

  for (const [key, re] of Object.entries(SPECIALTY_TERMS) as [
    Exclude<Specialty, "general">,
    RegExp,
  ][]) {
    const global = new RegExp(re.source, "gi");
    const contextHits = (context.match(global) ?? []).length;
    if (!contextHits) continue;
    const primaryHits = primary ? (primary.match(new RegExp(re.source, "gi")) ?? []).length : 0;
    const score = contextHits + primaryHits * 4;
    if (score > bestScore) {
      bestScore = score;
      best = key;
    }
  }

  return best;
}

const SPECIALTY_SOURCES: Record<Specialty, { name: string; url: (q: string) => string }[]> = {
  cardiology: [
    {
      name: "ESC clinical practice guidelines",
      url: (q) => `https://www.escardio.org/Guidelines/Clinical-Practice-Guidelines?q=${q}`,
    },
  ],
  pulmonology: [
    {
      name: "WHO respiratory guidance",
      url: (q) => `https://www.who.int/publications/who-guidelines?q=${q}`,
    },
  ],
  "infectious-disease": [
    { name: "CDC clinical guidance", url: (q) => `https://search.cdc.gov/search/?query=${q}` },
  ],
  neurology: [
    { name: "NICE neurological guidance", url: (q) => `https://www.nice.org.uk/search?q=${q}` },
  ],
  oncology: [
    {
      name: "NCI PDQ cancer information",
      url: (q) => `https://www.cancer.gov/search/results?swKeyword=${q}`,
    },
  ],
  pediatrics: [
    {
      name: "WHO pocket book of hospital care for children",
      url: (q) => `https://www.who.int/publications/who-guidelines?q=${q}+child`,
    },
  ],
  obstetrics: [
    {
      name: "WHO maternal health guidelines",
      url: (q) => `https://www.who.int/publications/who-guidelines?q=${q}+pregnancy`,
    },
  ],
  psychiatry: [
    {
      name: "WHO mhGAP intervention guide",
      url: (q) => `https://www.who.int/publications/who-guidelines?q=${q}+mental+health`,
    },
  ],
  endocrinology: [
    { name: "NICE endocrine guidance", url: (q) => `https://www.nice.org.uk/search?q=${q}` },
  ],
  nephrology: [{ name: "KDIGO guidelines", url: (q) => `https://kdigo.org/?s=${q}` }],
  gastroenterology: [
    { name: "NICE gastroenterology guidance", url: (q) => `https://www.nice.org.uk/search?q=${q}` },
  ],
  dermatology: [
    { name: "DermNet clinical reference", url: (q) => `https://dermnetnz.org/search?q=${q}` },
  ],
  rheumatology: [
    { name: "EULAR recommendations", url: (q) => `https://www.eular.org/search?q=${q}` },
  ],
  emergency: [
    {
      name: "WHO emergency care guidance",
      url: (q) => `https://www.who.int/publications/who-guidelines?q=${q}+emergency`,
    },
  ],
  general: [
    { name: "NICE clinical guidance", url: (q) => `https://www.nice.org.uk/search?q=${q}` },
  ],
};

/** Returns guideline portal search links for the detected specialty (not retrieved text). */
export function specialtyGuidelines(specialty: Specialty, query: string): EvidenceSource[] {
  const q = encodeURIComponent(query.slice(0, 80));
  return SPECIALTY_SOURCES[specialty].map((s, i) => ({
    id: `guide:${specialty}:${i}`,
    title: `${s.name}: ${query.slice(0, 70)}`,
    source: "Guideline" as const,
    url: s.url(q),
    snippet: `External ${specialty.replace("-", " ")} guideline portal link (search surface only).`,
    textScope: "search-portal",
  }));
}

/** Legacy relevance filter preserved for direct callers. */
export function filterRelevant(
  sources: EvidenceSource[],
  queryText: string,
  minKeep = 4,
): EvidenceSource[] {
  return rankEvidenceWithRRF([sources], queryText, Math.max(minKeep, sources.length));
}
