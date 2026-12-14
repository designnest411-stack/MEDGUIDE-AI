import type { EvidenceSource } from "@/lib/agents/types";

const CLINICAL_EXPANSIONS: Array<[RegExp, string]> = [
  [/\bcap\b/i, "community-acquired pneumonia"],
  [/\bacs\b/i, "acute coronary syndrome"],
  [/\bstemi\b/i, "ST elevation myocardial infarction"],
  [/\bnstemi\b/i, "non-ST elevation myocardial infarction"],
  [/\bdka\b/i, "diabetic ketoacidosis"],
  [/\bhhs\b/i, "hyperosmolar hyperglycemic state"],
  [/\bhfref\b/i, "heart failure with reduced ejection fraction"],
  [/\baki\b/i, "acute kidney injury"],
  [/\bckd\b/i, "chronic kidney disease"],
  [/\bafib\b|\baf\b/i, "atrial fibrillation"],
  [/\bcopd\b/i, "chronic obstructive pulmonary disease"],
  [/\bsah\b/i, "subarachnoid hemorrhage"],
  [/\bpe\b/i, "pulmonary embolism"],
  [/\bdvt\b/i, "deep vein thrombosis"],
  [/\buti\b/i, "urinary tract infection"],
  [/\bhtn\b/i, "hypertension"],
  [/\bt2dm\b/i, "type 2 diabetes mellitus"],
  [/\bsle\b/i, "systemic lupus erythematosus"],
  [/\bgi bleed(ing)?\b/i, "gastrointestinal hemorrhage"],
  [/\bsbp\b/i, "spontaneous bacterial peritonitis"],
];

/**
 * Expands common clinical abbreviations into canonical biomedical terms
 * for higher recall in PubMed and Europe PMC queries.
 */
export function expandMedicalQuery(rawQuery: string): {
  expanded: string;
  guidelineQuery: string;
  expansionsApplied: string[];
} {
  let expanded = rawQuery.trim();
  const expansionsApplied: string[] = [];

  for (const [pattern, replacement] of CLINICAL_EXPANSIONS) {
    if (pattern.test(expanded) && !expanded.toLowerCase().includes(replacement.toLowerCase())) {
      expanded = expanded.replace(pattern, replacement);
      expansionsApplied.push(replacement);
    }
  }

  // Strip conversational filler for cleaner guideline search
  const coreTerms = expanded
    .replace(
      /\b(what is the|most likely|evidence-based|next step|workup|please|for this patient)\b/gi,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();

  const guidelineQuery = `(${coreTerms || expanded}) AND (guideline[pt] OR practice guideline[pt] OR systematic review[pt] OR meta-analysis[pt])`;

  return { expanded, guidelineQuery, expansionsApplied };
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/<\/?[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isRetractedRecord(pubTypes: string[] = [], title = ""): boolean {
  const joinedTypes = pubTypes.join(" ").toLowerCase();
  if (/retracted publication|retraction of publication|retraction notice/.test(joinedTypes)) {
    return true;
  }
  return /^\s*(retracted|retraction:|withdrawn):?\s/i.test(title);
}

/**
 * Parses PubMed efetch XML (`<PubmedArticleSet>`) into structured EvidenceSource entries
 * including full structured abstracts, DOIs, PMCIDs, publication types, and retraction flags.
 */
export function parsePubMedXml(xml: string): EvidenceSource[] {
  if (!xml || !xml.includes("<PubmedArticle>")) return [];
  const articles = xml.match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/g) ?? [];
  const out: EvidenceSource[] = [];

  for (const article of articles) {
    const pmid = article.match(/<MedlineCitation[\s\S]*?<PMID[^>]*>(\d+)<\/PMID>/)?.[1];
    const titleRaw = article.match(/<ArticleTitle>([\s\S]*?)<\/ArticleTitle>/)?.[1];
    if (!pmid || !titleRaw) continue;

    const title = decodeXmlEntities(titleRaw).replace(/\.$/, "");

    // Collect structured or unstructured abstract sections
    const abstractParts: string[] = [];
    const absRegex = /<AbstractText(?:\s+[^>]*Label="([^"]+)"[^>]*)?>([\s\S]*?)<\/AbstractText>/g;
    let absMatch: RegExpExecArray | null;
    while ((absMatch = absRegex.exec(article)) !== null) {
      const label = absMatch[1]?.trim();
      const body = decodeXmlEntities(absMatch[2] ?? "");
      if (!body) continue;
      abstractParts.push(label ? `${label}: ${body}` : body);
    }
    const abstract = abstractParts.join(" ").trim() || undefined;

    const yearStr =
      article.match(/<JournalIssue[\s\S]*?<PubDate>[\s\S]*?<Year>(\d{4})<\/Year>/)?.[1] ??
      article.match(/<PubDate>[\s\S]*?<MedlineDate>(\d{4})/)?.[1];
    const year = yearStr ? Number(yearStr) : undefined;

    const journal =
      decodeXmlEntities(
        article.match(/<Journal>[\s\S]*?<ISOAbbreviation>([\s\S]*?)<\/ISOAbbreviation>/)?.[1] ??
          article.match(/<Journal>[\s\S]*?<Title>([\s\S]*?)<\/Title>/)?.[1] ??
          "",
      ) || undefined;

    const authors: string[] = [];
    const authorMatches = article.match(/<Author\b[\s\S]*?<\/Author>/g) ?? [];
    for (const a of authorMatches.slice(0, 3)) {
      const last = a.match(/<LastName>([\s\S]*?)<\/LastName>/)?.[1]?.trim();
      const initials = a.match(/<Initials>([\s\S]*?)<\/Initials>/)?.[1]?.trim();
      if (last) authors.push(initials ? `${last} ${initials}` : last);
    }

    const pubTypes: string[] = [];
    const ptMatches = article.match(/<PublicationType[^>]*>([\s\S]*?)<\/PublicationType>/g) ?? [];
    for (const pt of ptMatches) {
      const val = decodeXmlEntities(pt);
      if (val) pubTypes.push(val);
    }

    const doi =
      article.match(/<ArticleId IdType="doi">([\s\S]*?)<\/ArticleId>/)?.[1]?.trim() || undefined;
    const pmcid =
      article.match(/<ArticleId IdType="pmc">([\s\S]*?)<\/ArticleId>/)?.[1]?.trim() || undefined;

    const retracted = isRetractedRecord(pubTypes, title);

    out.push({
      id: `pmid:${pmid}`,
      pmid,
      doi,
      pmcid,
      title,
      source: "PubMed",
      url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
      year,
      authors: authors.join(", ") || undefined,
      pubTypes: pubTypes.length ? pubTypes : undefined,
      abstract,
      snippet: abstract
        ? abstract.slice(0, 320) + (abstract.length > 320 ? "..." : "")
        : journal
          ? `${journal}${year ? `, ${year}` : ""}`
          : undefined,
      textScope: pmcid && abstract ? "abstract" : abstract ? "abstract" : "metadata-only",
      retracted,
    });
  }

  return out;
}

/**
 * Deduplicates evidence across PubMed and Europe PMC by PMID, DOI, or normalized title,
 * merging richer metadata (abstracts, DOIs, PMCIDs, OA full-text flags) into one entry.
 */
export function deduplicateAndMergeEvidence(sources: EvidenceSource[]): EvidenceSource[] {
  const byKey = new Map<string, EvidenceSource>();

  const keyFor = (e: EvidenceSource): string => {
    if (e.pmid) return `pmid:${e.pmid}`;
    if (e.id.startsWith("pmid:")) return e.id;
    if (e.doi) return `doi:${e.doi.toLowerCase().trim()}`;
    return `title:${e.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "")
      .slice(0, 72)}`;
  };

  for (const item of sources) {
    if (item.retracted) continue;
    const k = keyFor(item);
    const existing = byKey.get(k);
    if (!existing) {
      byKey.set(k, { ...item });
      continue;
    }

    // Prefer PubMed ID when merging PubMed + Europe PMC records
    const merged: EvidenceSource = {
      ...existing,
      id: existing.id.startsWith("pmid:")
        ? existing.id
        : item.id.startsWith("pmid:")
          ? item.id
          : existing.id,
      pmid: existing.pmid ?? item.pmid,
      doi: existing.doi ?? item.doi,
      pmcid: existing.pmcid ?? item.pmcid,
      abstract:
        (existing.abstract?.length ?? 0) >= (item.abstract?.length ?? 0)
          ? existing.abstract
          : item.abstract,
      snippet:
        (existing.snippet?.length ?? 0) >= (item.snippet?.length ?? 0)
          ? existing.snippet
          : item.snippet,
      authors: existing.authors ?? item.authors,
      year: existing.year ?? item.year,
      pubTypes: existing.pubTypes?.length ? existing.pubTypes : item.pubTypes,
      textScope:
        existing.textScope === "full-text-oa" || item.textScope === "full-text-oa"
          ? "full-text-oa"
          : existing.abstract || item.abstract
            ? "abstract"
            : (existing.textScope ?? item.textScope),
    };
    byKey.set(k, merged);
  }

  return [...byKey.values()];
}

const RANK_STOPWORDS = new Set(
  (
    "a an and or of the for with in on to is are was were what which who how why patient patients " +
    "male female year years old man woman history presents presenting management diagnosis diagnostic " +
    "treatment evidence based next step steps most likely clinical case review study report update " +
    "guideline guidelines report data"
  ).split(" "),
);

function tokenize(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 2 && !RANK_STOPWORDS.has(w)),
    ),
  );
}

/**
 * Fuses multiple retrieval lists using Reciprocal Rank Fusion (RRF, k=60),
 * lexical overlap over title + abstract, and Oxford evidence tier weighting.
 * Excludes search portals from competing with real retrieved literature.
 */
export function rankEvidenceWithRRF(
  rankedLists: EvidenceSource[][],
  queryText: string,
  limit = 12,
): EvidenceSource[] {
  const k = 60;
  const rrfScores = new Map<string, number>();
  const allItems: EvidenceSource[] = [];

  for (const list of rankedLists) {
    list.forEach((item, index) => {
      if (item.retracted || item.textScope === "search-portal") return;
      const canonicalId = item.pmid
        ? `pmid:${item.pmid}`
        : item.doi
          ? `doi:${item.doi.toLowerCase()}`
          : item.id;
      rrfScores.set(canonicalId, (rrfScores.get(canonicalId) ?? 0) + 1 / (k + index + 1));
      allItems.push(item);
    });
  }

  const merged = deduplicateAndMergeEvidence(allItems);
  const terms = tokenize(queryText);

  const scored = merged.map((item) => {
    const canonicalId = item.pmid
      ? `pmid:${item.pmid}`
      : item.doi
        ? `doi:${item.doi.toLowerCase()}`
        : item.id;
    const rrf = rrfScores.get(canonicalId) ?? 0;

    const titleLower = item.title.toLowerCase();
    const absLower = (item.abstract ?? item.snippet ?? "").toLowerCase();
    let titleHits = 0;
    let absHits = 0;
    for (const t of terms) {
      if (titleLower.includes(t)) titleHits++;
      if (absLower.includes(t)) absHits++;
    }
    const lexicalScore = terms.length > 0 ? (titleHits * 2 + absHits) / (terms.length * 3) : 0;

    const rank = item.level?.rank ?? 4;
    const tierBoost = rank <= 1 ? 0.03 : rank === 2 ? 0.02 : rank === 3 ? 0.01 : 0;
    const abstractBoost = item.abstract ? 0.015 : 0;

    const combined = Number((rrf + lexicalScore * 0.05 + tierBoost + abstractBoost).toFixed(5));
    return {
      ...item,
      rrfScore: combined,
    };
  });

  return scored
    .filter((s) => !terms.length || s.rrfScore! > 0.012 || s.source === "openFDA")
    .sort((a, b) => (b.rrfScore ?? 0) - (a.rrfScore ?? 0) || (b.year ?? 0) - (a.year ?? 0))
    .slice(0, limit);
}
