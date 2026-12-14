import { describe, it, expect } from "vitest";
import { parseAllergies, checkAllergies, checkPatientDrugContext } from "@/lib/medical/allergy";
import type { NormalizedDrugProfile } from "@/lib/agents/types";

describe("Allergy System", () => {
  describe("parseAllergies", () => {
    it("should return empty array for undefined or empty text", () => {
      expect(parseAllergies()).toEqual([]);
      expect(parseAllergies("")).toEqual([]);
      expect(parseAllergies("   ")).toEqual([]);
    });

    it("should filter out negative statements (NKDA, none known, nil)", () => {
      expect(parseAllergies("NKDA")).toEqual([]);
      expect(parseAllergies("No known drug allergies")).toEqual([]);
      expect(parseAllergies("none")).toEqual([]);
      expect(parseAllergies("NKA")).toEqual([]);
      expect(parseAllergies("denies allergies")).toEqual([]);
    });

    it("should parse multiple comma- or newline-separated allergens and clean markings", () => {
      const input = "• Penicillin (severe anaphylaxis)\n- Sulfa drugs\n* Aspirin";
      const parsed = parseAllergies(input);
      expect(parsed).toEqual(["Penicillin", "Sulfa drugs", "Aspirin"]);
    });

    it("should cap parsed allergens at 8 items", () => {
      const input =
        "Allergen 1, Allergen 2, Allergen 3, Allergen 4, Allergen 5, Allergen 6, Allergen 7, Allergen 8, Allergen 9, Allergen 10";
      const parsed = parseAllergies(input);
      expect(parsed.length).toBe(8);
    });
  });

  describe("checkAllergies", () => {
    it("should return empty findings when no allergies are present", () => {
      const findings = checkAllergies("NKDA", ["Amoxicillin", "Paracetamol"]);
      expect(findings).toEqual([]);
    });

    it("should detect direct and cross-class contraindications for penicillin", () => {
      const findings = checkAllergies("Penicillin", ["Amoxicillin", "Ceftriaxone"]);

      const blocked = findings.find((f) => f.severity === "critical");
      expect(blocked).toBeDefined();
      expect(blocked?.drugs).toContain("Penicillin");
      expect(blocked?.drugs).toContain("amoxicillin");
      expect(blocked?.detail).toContain("must not be given");

      const caution = findings.find((f) => f.kind === "warning");
      expect(caution).toBeDefined();
      expect(caution?.drugs).toContain("ceftriaxone");
      expect(caution?.detail).toContain("Partial cross-reactivity");
    });

    it("should detect NSAID allergy and block ibuprofen and aspirin", () => {
      const findings = checkAllergies("Ibuprofen", ["Aspirin", "Paracetamol"]);
      const blocked = findings.find((f) => f.severity === "critical");
      expect(blocked).toBeDefined();
      expect(blocked?.drugs).toContain("aspirin");
    });

    it("should flag unknown allergen with an informational safety review notice", () => {
      const findings = checkAllergies("Strawberries", ["Amoxicillin"]);
      expect(findings.length).toBe(1);
      expect(findings[0]?.severity).toBe("info");
      expect(findings[0]?.coverageStatus).toBe("unknown-coverage");
      expect(findings[0]?.detail).toContain("Strawberries");
      expect(findings[0]?.detail).toContain("Confirm the agent");
    });

    it("should match brand aliases like Augmentin (penicillin) and Bactrim (sulfa)", () => {
      const pen = checkAllergies("Penicillin", ["Augmentin"]);
      expect(pen.some((f) => f.severity === "critical" && f.drugs.includes("augmentin"))).toBe(
        true,
      );

      const sulfa = checkAllergies("Sulfamethoxazole", ["Bactrim"]);
      expect(sulfa.some((f) => f.severity === "critical" && f.drugs.includes("bactrim"))).toBe(
        true,
      );
    });

    it("should catch glycopeptide and aromatic anticonvulsant cross-reactivity", () => {
      const vanc = checkAllergies("Vancomycin", ["Teicoplanin"]);
      expect(vanc[0]?.severity).toBe("critical");

      const anticonv = checkAllergies("Carbamazepine", ["Lamotrigine"]);
      expect(anticonv[0]?.severity).toBe("critical");
      expect(anticonv[0]?.drugs).toContain("lamotrigine");
    });
  });

  describe("checkPatientDrugContext", () => {
    const stubProfile = (name: string): NormalizedDrugProfile => ({
      inputName: name,
      normalizedName: name.toLowerCase(),
      activeIngredients: [name.toLowerCase()],
      drugClasses: [],
      status: "matched",
    });

    it("flags Metformin and NSAIDs in renal impairment", () => {
      const findings = checkPatientDrugContext(
        [stubProfile("Metformin"), stubProfile("Ibuprofen")],
        ["Metformin", "Ibuprofen"],
        { renalImpairment: true },
      );
      expect(findings.length).toBe(2);
      expect(findings.every((f) => f.severity === "critical")).toBe(true);
    });

    it("flags Acetaminophen dose limits and NSAID avoidance in cirrhosis", () => {
      const findings = checkPatientDrugContext(
        [stubProfile("Paracetamol"), stubProfile("Naproxen")],
        ["Paracetamol", "Naproxen"],
        { rawText: "64M with decompensated cirrhosis and ascites" },
      );
      expect(
        findings.some(
          (f) => f.kind === "dosage" && f.drugs.includes("Acetaminophen / Paracetamol"),
        ),
      ).toBe(true);
      expect(findings.some((f) => f.kind === "contraindication" && f.drugs.includes("NSAID"))).toBe(
        true,
      );
    });

    it("flags teratogenic drugs like ACEi and Warfarin in pregnancy context", () => {
      const findings = checkPatientDrugContext(
        [stubProfile("Lisinopril"), stubProfile("Warfarin")],
        ["Lisinopril", "Warfarin"],
        { pregnantOrLactating: true },
      );
      expect(findings.some((f) => f.kind === "pregnancy" && f.severity === "critical")).toBe(true);
    });
  });
});
