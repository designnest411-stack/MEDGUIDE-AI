import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { ImagingCondition, ImagingFinding } from "@/lib/agents/types";

interface XrayAnalysis {
  findings: ImagingFinding[];
  conditions: ImagingCondition[];
  urgency: "routine" | "prompt" | "urgent";
  nextSteps: string[];
  quality: { usable: boolean; note: string };
  narrative: string;
  provider: string;
}

const XrayResponseSchema = z.object({
  findings: z
    .array(
      z.object({
        label: z.string().min(1),
        probability: z.number().default(0),
      }),
    )
    .default([]),
  conditions: z
    .array(
      z.object({
        condition: z.string().min(1),
        likelihood: z.number().default(0),
        rationale: z.string().default(""),
      }),
    )
    .default([]),
  urgency: z.enum(["routine", "prompt", "urgent"]).catch("routine"),
  nextSteps: z.array(z.string()).default([]),
  quality: z
    .object({
      usable: z.boolean().default(true),
      note: z.string().default("Quality reviewed."),
    })
    .default({ usable: true, note: "Quality reviewed." }),
  narrative: z.string().default(""),
});

const FALLBACK: XrayAnalysis = {
  findings: [],
  conditions: [],
  urgency: "routine",
  nextSteps: [],
  quality: { usable: false, note: "Image analysis unavailable: no provider response." },
  narrative: "",
  provider: "fallback",
};

const clamp01 = (n: unknown) =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;

export const analyzeXray = createServerFn({ method: "POST" })
  .validator(
    (input: {
      base64: string;
      mediaType: string;
      context?: string | undefined;
      consentToCloudVlm?: boolean | undefined;
    }) => input,
  )
  .handler(async ({ data }): Promise<XrayAnalysis> => {
    const { requireServerFnUser } = await import("@/lib/server-fn-auth.server");
    await requireServerFnUser({ rateLimitPrefix: "imaging", maxRequests: 10, windowMs: 60_000 });

    if (data.consentToCloudVlm === false) {
      throw new Error(
        "Explicit consent to transmit de-identified image bytes to Gemini Vision API is required.",
      );
    }

    const { callLlmJson } = await import("@/lib/ai/llm.server");

    // Clean and validate MIME type for Gemini Vision
    let mediaType = (data.mediaType || "image/jpeg").toLowerCase().trim();
    if (mediaType === "image/jpg") mediaType = "image/jpeg";
    if (
      !["image/png", "image/jpeg", "image/webp", "image/heic", "image/heif"].includes(mediaType)
    ) {
      throw new Error("Unsupported image MIME type. Upload PNG, JPEG, or WebP.");
    }

    // Clean raw base64 data and enforce 6MB decoded cap (~8MB base64)
    const cleanBase64 = (data.base64 || "")
      .replace(/^data:image\/[a-z0-9+.-]+;base64,/i, "")
      .trim();
    if (!cleanBase64 || cleanBase64.length > 8_000_000) {
      throw new Error("Image payload is empty or exceeds size limit.");
    }

    const { value, provider } = await callLlmJson(
      {
        system:
          "You are the Medical Image Agent inside an educational clinical research prototype. " +
          "You review chest radiographs and report qualitative candidate findings plus candidate " +
          "differentials for qualified review. Never state a definitive diagnosis. " +
          "Scores between 0 and 1 represent qualitative visual saliency heuristics ONLY, NOT calibrated clinical probabilities. " +
          "If the image is not a chest radiograph or is unreadable/clipped, mark quality.usable=false and return empty findings/conditions.",
        messages: [
          {
            role: "user",
            content:
              "Review this chest radiograph. Return JSON of the shape " +
              '{"findings":[{"label":string,"probability":number}],' +
              '"conditions":[{"condition":string,"likelihood":number,"rationale":string}],' +
              '"urgency":"routine"|"prompt"|"urgent","nextSteps":[string],' +
              '"quality":{"usable":boolean,"note":string},"narrative":string}. ' +
              "findings use standard radiological labels (e.g. Consolidation, Pleural effusion, Cardiomegaly, " +
              "Pneumothorax, Atelectasis, Nodule/mass, Interstitial opacities, No acute cardiopulmonary abnormality) (max 6). " +
              "conditions are the candidate diseases those findings suggest (max 4), each with a one-sentence radiological rationale. " +
              "nextSteps are 2-4 concrete confirmatory actions (imaging, labs, clinical correlation). " +
              "The narrative is 3-5 sentences of structured radiological description noting image limitations. " +
              (data.context ? `Clinical context: ${data.context.slice(0, 1200)}` : ""),
          },
        ],
        image: { mediaType, base64: cleanBase64 },
        maxTokens: 4096,
      },
      {
        findings: [],
        conditions: [],
        urgency: "routine" as const,
        nextSteps: [],
        quality: FALLBACK.quality,
        narrative: "",
      },
      XrayResponseSchema,
    );

    const usable = value.quality?.usable ?? true;
    return {
      findings: usable
        ? value.findings.slice(0, 6).map((f) => ({
            label: f.label,
            probability: clamp01(f.probability),
          }))
        : [],
      conditions: usable
        ? value.conditions.slice(0, 4).map((c) => ({
            condition: c.condition,
            likelihood: clamp01(c.likelihood),
            rationale: c.rationale,
          }))
        : [],
      urgency: value.urgency,
      nextSteps: value.nextSteps.slice(0, 4),
      quality: value.quality,
      narrative: value.narrative,
      provider,
    };
  });
