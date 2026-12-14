import { describe, it, expect } from "vitest";
import {
  DISEASES,
  DISEASE_PROVENANCE,
  NODE_COLORS,
  buildGraph,
  getDiseaseProvenance,
  linkEvidenceToGraph,
  matchDiseases,
} from "@/lib/medical/graph";
import type { EvidenceSource } from "@/lib/agents/types";

describe("Medical Knowledge Graph", () => {
  it("should contain at least 24 comprehensive disease models", () => {
    expect(DISEASES.length).toBeGreaterThanOrEqual(24);
  });

  it("every disease specification should have non-empty relational arrays", () => {
    for (const d of DISEASES) {
      expect(d.id).toBeTruthy();
      expect(d.label).toBeTruthy();
      expect(d.symptoms.length).toBeGreaterThan(0);
      expect(d.risks.length).toBeGreaterThan(0);
      expect(d.labs.length).toBeGreaterThan(0);
      expect(d.drugs.length).toBeGreaterThan(0);
      expect(d.contraindications.length).toBeGreaterThan(0);
      expect(d.treatments.length).toBeGreaterThan(0);
      expect(d.complications.length).toBeGreaterThan(0);
    }
  });

  describe("buildGraph", () => {
    it("should build a graph containing disease nodes and relational child nodes", () => {
      const { nodes, edges } = buildGraph(["acute-coronary-syndrome"], 3);
      expect(nodes.length).toBeGreaterThan(5);
      expect(edges.length).toBeGreaterThan(5);

      const root = nodes.find((n) => n.id === "acute-coronary-syndrome");
      expect(root).toBeDefined();
      expect(root?.type).toBe("disease");

      const edge = edges.find((e) => e.source === "acute-coronary-syndrome");
      expect(edge).toBeDefined();
    });

    it("should cap relations per category according to maxPerRelation", () => {
      const { edges } = buildGraph(["acute-coronary-syndrome"], 2);
      const symptomEdges = edges.filter((e) => e.label === "symptoms");
      expect(symptomEdges.length).toBeLessThanOrEqual(2);
    });
  });

  describe("matchDiseases", () => {
    it("should match pneumonia presentation from symptom query", () => {
      const matches = matchDiseases("elderly patient with productive cough and fever", 2);
      expect(matches.length).toBeGreaterThan(0);
      expect(matches[0]?.id).toBe("community-acquired-pneumonia");
    });

    it("should match acute coronary syndrome from chest pain and troponin query", () => {
      const matches = matchDiseases("crushing chest pain diaphoresis troponin", 2);
      expect(matches.length).toBeGreaterThan(0);
      expect(matches[0]?.id).toBe("acute-coronary-syndrome");
    });
  });

  describe("NODE_COLORS", () => {
    it("should define semantic CSS theme variables for all node types", () => {
      expect(NODE_COLORS.disease).toContain("var(--color-primary)");
      expect(NODE_COLORS.contraindication).toContain("var(--color-destructive)");
      expect(NODE_COLORS.treatment).toContain("var(--color-success)");
      expect(NODE_COLORS.drug).toContain("var(--color-agent)");
    });
  });

  describe("V2.2 Provenance, Abstention & Evidence Linking", () => {
    it("provides MeSH, ICD-10, and guideline provenance for every curated disease", () => {
      for (const d of DISEASES) {
        const prov = getDiseaseProvenance(d.id);
        expect(DISEASE_PROVENANCE[d.id]).toBeDefined();
        expect(prov.meshId).toMatch(/^D\d+/);
        expect(prov.icd10).toBeTruthy();
        expect(prov.guidelineSource.length).toBeGreaterThan(8);
        expect(prov.status).toBe("curated-guideline");
      }
    });

    it("abstains with empty matches when text has zero clinical term overlap", () => {
      expect(matchDiseases("unrelated astronomy nebula orbit telemetry", 3)).toEqual([]);
      expect(matchDiseases("", 3)).toEqual([]);
    });

    it("attaches provenance to graph nodes/edges and links retrieved evidence", () => {
      const matched = matchDiseases("community-acquired pneumonia fever cough", 1);
      const base = buildGraph(
        matched.map((m) => m.id),
        2,
      );
      expect(base.nodes[0]?.provenance?.meshId).toBe("D011014");
      expect(base.edges[0]?.status).toBe("curated-guideline");

      const fakeRetrieved: EvidenceSource[] = [
        {
          id: "pmid:31573350",
          pmid: "31573350",
          title: "ATS/IDSA Community-Acquired Pneumonia Clinical Practice Guideline",
          abstract: "Empiric therapy for community-acquired pneumonia.",
          source: "PubMed",
          year: 2019,
        },
      ];
      const linked = linkEvidenceToGraph(base, matched, fakeRetrieved, 2);
      const evNode = linked.nodes.find((n) => n.type === "evidence");
      const evEdge = linked.edges.find((e) => e.status === "retrieved-evidence");
      expect(evNode).toBeDefined();
      expect(evNode?.provenance?.status).toBe("retrieved-evidence");
      expect(evEdge?.label).toBe("supporting evidence");
    });
  });
});
