import { describe, expect, it } from "vitest";
import {
  deduplicateAndMergeEvidence,
  expandMedicalQuery,
  isRetractedRecord,
  parsePubMedXml,
  rankEvidenceWithRRF,
} from "@/lib/medical/retrieval";
import type { EvidenceSource } from "@/lib/agents/types";

describe("Medical Retrieval Engine (V2.0)", () => {
  describe("expandMedicalQuery", () => {
    it("expands common clinical abbreviations and builds a targeted guideline query", () => {
      const res = expandMedicalQuery("CAP with AKI management");
      expect(res.expanded.toLowerCase()).toContain("community-acquired pneumonia");
      expect(res.expanded.toLowerCase()).toContain("acute kidney injury");
      expect(res.expansionsApplied.length).toBeGreaterThanOrEqual(2);
      expect(res.guidelineQuery).toContain("guideline[pt]");
      expect(res.guidelineQuery).toContain("systematic review[pt]");
    });

    it("does not duplicate an already expanded term", () => {
      const res = expandMedicalQuery("community-acquired pneumonia CAP");
      expect(res.expansionsApplied).toEqual([]);
    });
  });

  describe("isRetractedRecord", () => {
    it("detects PubMed Retracted Publication types and Retraction prefixes", () => {
      expect(isRetractedRecord(["Retracted Publication", "Journal Article"], "Study X")).toBe(true);
      expect(isRetractedRecord(["Journal Article"], "RETRACTED: Study X")).toBe(true);
      expect(isRetractedRecord(["Journal Article", "Meta-Analysis"], "Normal title")).toBe(false);
    });
  });

  describe("parsePubMedXml", () => {
    it("parses structured abstracts, authors, year, DOI, PMCID, and publication types", () => {
      const sampleXml = `
        <PubmedArticleSet>
          <PubmedArticle>
            <MedlineCitation>
              <PMID Version="1">12345678</PMID>
              <Article>
                <Journal>
                  <JournalIssue><PubDate><Year>2024</Year></PubDate></JournalIssue>
                  <Title>New England Journal of Medicine</Title>
                  <ISOAbbreviation>N Engl J Med</ISOAbbreviation>
                </Journal>
                <ArticleTitle>Randomized Trial of Early Therapy in Sepsis.</ArticleTitle>
                <Abstract>
                  <AbstractText Label="BACKGROUND">Sepsis carries high mortality.</AbstractText>
                  <AbstractText Label="RESULTS">Early fluid stewardship &amp; timely antibiotics improved survival.</AbstractText>
                </Abstract>
                <AuthorList>
                  <Author><LastName>Smith</LastName><Initials>JA</Initials></Author>
                  <Author><LastName>Patel</LastName><Initials>RK</Initials></Author>
                </AuthorList>
                <PublicationTypeList>
                  <PublicationType>Randomized Controlled Trial</PublicationType>
                </PublicationTypeList>
              </Article>
            </MedlineCitation>
            <PubmedData>
              <ArticleIdList>
                <ArticleId IdType="doi">10.1056/nejm.test.123</ArticleId>
                <ArticleId IdType="pmc">PMC9999999</ArticleId>
              </ArticleIdList>
            </PubmedData>
          </PubmedArticle>
          <PubmedArticle>
            <MedlineCitation>
              <PMID Version="1">99999999</PMID>
              <Article>
                <ArticleTitle>Withdrawn: Flawed Sepsis Study</ArticleTitle>
                <PublicationTypeList>
                  <PublicationType>Retracted Publication</PublicationType>
                </PublicationTypeList>
              </Article>
            </MedlineCitation>
          </PubmedArticle>
        </PubmedArticleSet>
      `;

      const parsed = parsePubMedXml(sampleXml);
      expect(parsed).toHaveLength(2);

      const first = parsed[0]!;
      expect(first.id).toBe("pmid:12345678");
      expect(first.pmid).toBe("12345678");
      expect(first.year).toBe(2024);
      expect(first.doi).toBe("10.1056/nejm.test.123");
      expect(first.pmcid).toBe("PMC9999999");
      expect(first.authors).toBe("Smith JA, Patel RK");
      expect(first.pubTypes).toContain("Randomized Controlled Trial");
      expect(first.abstract).toContain("BACKGROUND: Sepsis carries high mortality.");
      expect(first.abstract).toContain("RESULTS: Early fluid stewardship & timely antibiotics");
      expect(first.textScope).toBe("abstract");
      expect(first.retracted).toBe(false);

      const retracted = parsed[1]!;
      expect(retracted.retracted).toBe(true);
    });
  });

  describe("deduplicateAndMergeEvidence & rankEvidenceWithRRF", () => {
    it("merges duplicate PMID entries across PubMed and Europe PMC while preserving richer metadata", () => {
      const pubmedHit: EvidenceSource = {
        id: "pmid:111",
        pmid: "111",
        title: "Sepsis Guidelines 2024",
        source: "PubMed",
        year: 2024,
        textScope: "metadata-only",
      };
      const epmcHit: EvidenceSource = {
        id: "epmc:111",
        pmid: "111",
        pmcid: "PMC111",
        doi: "10.1000/sepsis",
        title: "Sepsis Guidelines 2024",
        source: "Europe PMC",
        abstract: "Detailed open-access guideline summary for sepsis resuscitation.",
        textScope: "full-text-oa",
      };

      const merged = deduplicateAndMergeEvidence([pubmedHit, epmcHit]);
      expect(merged).toHaveLength(1);
      expect(merged[0]?.id).toBe("pmid:111");
      expect(merged[0]?.pmcid).toBe("PMC111");
      expect(merged[0]?.textScope).toBe("full-text-oa");
      expect(merged[0]?.abstract).toContain("resuscitation");
    });

    it("filters retracted items and external search portals, and boosts multi-list consensus via RRF", () => {
      const consensus: EvidenceSource = {
        id: "pmid:200",
        pmid: "200",
        title: "Community-acquired pneumonia antibiotic guideline",
        abstract: "Systematic guideline on pneumonia empiric therapy.",
        source: "PubMed",
        year: 2024,
        level: { rank: 1, label: "Guideline" },
        textScope: "abstract",
      };
      const singleList: EvidenceSource = {
        id: "pmid:201",
        pmid: "201",
        title: "Observational pneumonia cohort",
        source: "PubMed",
        year: 2020,
        level: { rank: 3, label: "Cohort" },
      };
      const retracted: EvidenceSource = {
        id: "pmid:202",
        pmid: "202",
        title: "Retracted pneumonia study",
        source: "PubMed",
        retracted: true,
      };
      const portal: EvidenceSource = {
        id: "portal:nice",
        title: "NICE guideline search portal",
        source: "Guideline",
        level: { rank: 5, label: "External search portal" },
        textScope: "search-portal",
      };

      const ranked = rankEvidenceWithRRF(
        [
          [singleList, consensus, retracted],
          [consensus, portal],
        ],
        "community-acquired pneumonia guideline",
        10,
      );

      expect(ranked.map((r) => r.id)).toEqual(["pmid:200", "pmid:201"]);
      expect(ranked[0]?.rrfScore).toBeGreaterThan(ranked[1]?.rrfScore ?? 0);
    });
  });
});
