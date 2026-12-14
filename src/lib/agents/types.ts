export type AgentId =
  | "planner"
  | "retrieval"
  | "knowledge-graph"
  | "clinical-reasoning"
  | "drug-intelligence"
  | "medical-image"
  | "case-similarity"
  | "safety"
  | "explainability"
  | "confidence"
  | "research"
  | "report";

export type AgentStatus = "idle" | "running" | "done" | "skipped" | "error";

export interface AgentMeta {
  id: AgentId;
  name: string;
  short: string;
  description: string;
}

export const AGENTS: AgentMeta[] = [
  {
    id: "planner",
    name: "Planner Agent",
    short: "Planner",
    description: "Chooses which agents run, and what clinical data is still missing.",
  },
  {
    id: "retrieval",
    name: "Retrieval Agent",
    short: "Retrieval",
    description: "Pulls PubMed abstracts, Europe PMC articles, trials & FDA labels.",
  },
  {
    id: "knowledge-graph",
    name: "Knowledge Graph Agent",
    short: "Graph",
    description: "Traverses disease, symptom, drug and treatment relationships.",
  },
  {
    id: "clinical-reasoning",
    name: "Clinical Reasoning Agent",
    short: "Reasoning",
    description: "Builds evidence-backed differentials from retrieved abstracts.",
  },
  {
    id: "drug-intelligence",
    name: "Drug Intelligence Agent",
    short: "Drugs",
    description: "Normalizes drugs via RxNorm/DailyMed and checks SPL warnings & allergies.",
  },
  {
    id: "medical-image",
    name: "Medical Image Agent",
    short: "Imaging",
    description: "Analyses chest X-rays with explainable heatmaps.",
  },
  {
    id: "case-similarity",
    name: "Case Similarity Agent",
    short: "Cases",
    description: "Matches comparable reference vignettes from local teaching library.",
  },
  {
    id: "safety",
    name: "Verifier & Safety Agent",
    short: "Verifier",
    description: "Verifies citation entailment, contradictions, and safety conflicts.",
  },
  {
    id: "explainability",
    name: "Explainability Builder",
    short: "Explain",
    description:
      "Deterministically derives causal trace and source attribution from verified claims.",
  },
  {
    id: "confidence",
    name: "Confidence Calibrator",
    short: "Confidence",
    description: "Rates High, Medium, Low, or Insufficient evidence from deterministic signals.",
  },
  {
    id: "research",
    name: "Offline Research Suite",
    short: "Research",
    description:
      "Standalone evaluation & ablation harness on /research (not run in live consults).",
  },
  {
    id: "report",
    name: "Deterministic Report Builder",
    short: "Report",
    description: "Renders the Markdown/PDF clinical report directly from verified output.",
  },
];

export const AGENT_MAP = Object.fromEntries(AGENTS.map((a) => [a.id, a])) as Record<
  AgentId,
  AgentMeta
>;

export interface EvidenceSource {
  id: string;
  title: string;
  source:
    | "PubMed"
    | "Europe PMC"
    | "Trial"
    | "WHO"
    | "openFDA"
    | "DailyMed"
    | "RxNorm"
    | "Guideline"
    | "Textbook"
    | "Case";
  url?: string | undefined;
  year?: number | undefined;
  snippet?: string | undefined;
  abstract?: string | undefined;
  authors?: string | undefined;
  pmid?: string | undefined;
  doi?: string | undefined;
  pmcid?: string | undefined;
  pubTypes?: string[] | undefined;
  textScope?: "abstract" | "full-text-oa" | "metadata-only" | "label" | "search-portal" | undefined;
  retracted?: boolean | undefined;
  rrfScore?: number | undefined;
  /** Oxford-style evidence tier: 1 = systematic review / guideline, 5 = expert opinion. */
  level?: { rank: number; label: string } | undefined;
}

export interface ClinicalProvenance {
  meshId?: string | undefined;
  icd10?: string | undefined;
  guidelineSource: string;
  guidelineUrl?: string | undefined;
  lastVerified: string;
  status: "curated-guideline" | "retrieved-evidence" | "inferred";
}

export interface GraphNode {
  id: string;
  label: string;
  type:
    | "disease"
    | "symptom"
    | "risk"
    | "lab"
    | "drug"
    | "contraindication"
    | "treatment"
    | "complication"
    | "evidence";
  provenance?: ClinicalProvenance | undefined;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  label?: string | undefined;
  status?: "curated-guideline" | "retrieved-evidence" | "inferred" | undefined;
  provenance?: string | undefined;
}

export interface Differential {
  condition: string;
  likelihood: "high" | "moderate" | "low";
  supporting: string[];
  against: string[];
  nextSteps: string[];
  citations: string[];
  /** True when at least one citation resolves to a retrieved source. */
  grounded?: boolean | undefined;
  /** Verified claim-to-abstract overlap status computed by V2.1 verifier. */
  entailment?: "entailed" | "partially-entailed" | "unverified" | undefined;
}

export type DrugCoverageStatus =
  | "documented"
  | "potential"
  | "none-found"
  | "unknown-coverage"
  | "source-unavailable";

export interface DrugFinding {
  kind:
    | "interaction"
    | "contraindication"
    | "side-effect"
    | "pregnancy"
    | "dosage"
    | "warning"
    | "duplicate"
    | "coverage";
  severity: "critical" | "major" | "moderate" | "minor" | "info";
  drugs: string[];
  detail: string;
  source?: string | undefined;
  coverageStatus?: DrugCoverageStatus | undefined;
  labelDate?: string | undefined;
  url?: string | undefined;
}

export interface NormalizedDrugProfile {
  inputName: string;
  normalizedName: string;
  rxcui?: string | undefined;
  activeIngredients: string[];
  drugClasses: string[];
  dailyMedSetId?: string | undefined;
  dailyMedUrl?: string | undefined;
  openFdaUrl?: string | undefined;
  labelDate?: string | undefined;
  status: "matched" | "unmatched" | "source-unavailable";
}

export interface SafetyFlag {
  type: "unsupported-claim" | "missing-evidence" | "contradiction" | "dangerous-recommendation";
  severity: "critical" | "warning" | "note";
  detail: string;
}

export type ConfidenceBand = "High" | "Medium" | "Low" | "Insufficient evidence";

export interface ConfidenceBreakdown {
  band: ConfidenceBand;
  sourceAgreement: number;
  guidelineAgreement: number;
  retrievalQuality: number;
  graphConsistency: number;
  evidenceCompleteness: number;
  hallucinationRisk: number;
  reasoning: string;
}

export interface ImagingFinding {
  label: string;
  probability: number;
}

export interface ImagingCondition {
  condition: string;
  likelihood: number;
  rationale: string;
}

export interface RadiographQcSummary {
  passed: boolean;
  width: number;
  height: number;
  saturation: number;
  contrastRange: number;
  warnings: string[];
  rejectionReason?: string | undefined;
}

export interface ImagingResult {
  findings: ImagingFinding[];
  quality: { usable: boolean; note: string };
  heatmap?: (number[] | number[][]) | undefined;
  heatmapGridSize?: number | undefined;
  saliencyMode?: "onnx-radiology" | "unavailable" | undefined;
  qcReport?: RadiographQcSummary | undefined;
  consentToCloudVlm?: boolean | undefined;
  narrative?: string | undefined;
  modelName: string;
  /** Candidate disease-level interpretations derived from the findings. */
  conditions?: ImagingCondition[] | undefined;
  urgency?: "routine" | "prompt" | "urgent" | undefined;
  nextSteps?: string[] | undefined;
}

export interface SimilarCase {
  id: string;
  title: string;
  age: number;
  sex: "M" | "F";
  presentation: string;
  diagnosis: string;
  treatment: string;
  outcome: string;
  tags: string[];
  score?: number | undefined;
}

export interface AgentTrace {
  agent: AgentId;
  status: AgentStatus;
  startedAt?: number | undefined;
  finishedAt?: number | undefined;
  summary?: string | undefined;
  detail?: string | undefined;
  error?: string | undefined;
}

export interface PipelineMetrics {
  pipelineMode: "v2-dag" | "v1-sequential";
  latencyMs: number;
  llmCallsCount: number;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  abstained?: boolean | undefined;
  abstentionReason?: string | undefined;
}

export interface ConsultationResult {
  question: string;
  plan?: {
    agents: AgentId[];
    missingData: string[];
    followUpQuestions: string[];
    rationale: string;
  };
  evidence: EvidenceSource[];
  graph: { nodes: GraphNode[]; edges: GraphEdge[]; path: string[] };
  reasoning?: {
    summary: string;
    differentials: Differential[];
    redFlags: string[];
    investigations: string[];
  };
  drugs: DrugFinding[];
  imaging?: ImagingResult | undefined;
  cases: SimilarCase[];
  safety: { flags: SafetyFlag[]; verdict: string };
  explain?: {
    why: string;
    supporting: string[];
    contradicting: string[];
    guidelines: string[];
    agentsInvolved: AgentId[];
  };
  confidence?: ConfidenceBreakdown | undefined;
  traces: AgentTrace[];
  provider?: string | undefined;
  reportMarkdown?: string | undefined;
  metrics?: PipelineMetrics | undefined;
  createdAt: number;
}

export interface ConsultationInput {
  question: string;
  patient?: {
    age?: string;
    sex?: string;
    history?: string;
    medications?: string;
    allergies?: string;
    vitals?: string;
    labs?: string;
  };
  answers?: { question: string; answer: string }[];
  imaging?: ImagingResult | null | undefined;
}

export type StreamEvent =
  | { type: "agent"; trace: AgentTrace }
  | { type: "partial"; key: keyof ConsultationResult; value: unknown }
  | { type: "done"; result: ConsultationResult }
  | { type: "error"; message: string };

export const DISCLAIMER =
  "Clinical decisions should be confirmed by a qualified healthcare professional.";
