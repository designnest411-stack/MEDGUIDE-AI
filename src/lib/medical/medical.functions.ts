import { createServerFn } from "@tanstack/react-start";
import type { DrugFinding, EvidenceSource, NormalizedDrugProfile } from "@/lib/agents/types";

export const searchLiterature = createServerFn({ method: "POST" })
  .validator((input: { query: string }) => input)
  .handler(
    async ({
      data,
    }): Promise<{
      pubmed: EvidenceSource[];
      who: EvidenceSource[];
      retractedFilteredCount: number;
    }> => {
      const { requireServerFnUser } = await import("@/lib/server-fn-auth.server");
      await requireServerFnUser({
        rateLimitPrefix: "literature",
        maxRequests: 30,
        windowMs: 60_000,
      });

      const q = typeof data.query === "string" ? data.query.trim().slice(0, 300) : "";
      if (!q) return { pubmed: [], who: [], retractedFilteredCount: 0 };

      const { detectSpecialty, searchMedicalEvidence } = await import("@/lib/medical/apis.server");
      const specialty = detectSpecialty(q, q);
      const res = await searchMedicalEvidence({
        queries: [q],
        specialty,
        maxResults: 16,
      });
      return {
        pubmed: res.evidence,
        who: res.portals,
        retractedFilteredCount: res.retractedFilteredCount,
      };
    },
  );

export const checkDrugs = createServerFn({ method: "POST" })
  .validator(
    (input: {
      drugs: string[];
      allergies?: string | undefined;
      renalImpairment?: boolean | undefined;
      hepaticImpairment?: boolean | undefined;
      pregnantOrLactating?: boolean | undefined;
    }) => input,
  )
  .handler(
    async ({
      data,
    }): Promise<{
      profiles: NormalizedDrugProfile[];
      findings: DrugFinding[];
      evidence: EvidenceSource[];
    }> => {
      const { requireServerFnUser } = await import("@/lib/server-fn-auth.server");
      await requireServerFnUser({ rateLimitPrefix: "drugs", maxRequests: 30, windowMs: 60_000 });

      const { analyzeDrugSafety } = await import("@/lib/medical/apis.server");
      const drugs = (Array.isArray(data.drugs) ? data.drugs : [])
        .map((d) => (typeof d === "string" ? d.trim().slice(0, 100) : ""))
        .filter(Boolean)
        .slice(0, 6);
      const allergies =
        typeof data.allergies === "string" ? data.allergies.trim().slice(0, 300) : undefined;
      if (drugs.length === 0 && !allergies) {
        return { profiles: [], findings: [], evidence: [] };
      }

      return analyzeDrugSafety({
        drugs,
        allergies,
        clinicalContext: {
          renalImpairment: Boolean(data.renalImpairment),
          hepaticImpairment: Boolean(data.hepaticImpairment),
          pregnantOrLactating: Boolean(data.pregnantOrLactating),
        },
      });
    },
  );
