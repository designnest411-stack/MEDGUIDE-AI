# MEDGUIDE AI — AI & Multi-Agent Architecture Review

**Target Files Audited:** `src/lib/agents/types.ts`, `src/lib/agents/orchestrator.server.ts`, `src/lib/ai/llm.server.ts`, `src/routes/api/consult.ts`, `src/routes/api/assistant.ts`, `src/routes/api/models.ts`, `src/lib/imaging/imaging.functions.ts`.

---

## 1. Individual Audit of All 12 Documented Agents

| # | Agent (`AgentId`) | Current Role & Execution | Inputs / Outputs | Tools / Dependencies | Prompt / Logic Quality | Failure Modes & Overlap | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `planner` | Calls `callLlmJson` (workhorse tier) to output `agents[]`, `missingData[]`, `followUpQuestions[]`, `searchQueries[]`, `conditions[]`. | Input: `question`, `patientBlock`. Output: `result.plan`. | Gemini JSON call. | Decent schema, but `agents[]` output is **ignored** downstream (`orchestrator.server.ts:151-161` only pushes `medical-image`/`drug-intelligence`, never skips unselected agents). | High: If JSON fails, fallback uses raw `input.question` as search query. Overlap with Query Decomposition. | **Replace** with lightweight **Intent & Complexity Router + Query Rewriter** that actually gates downstream branches. |
| 2 | `retrieval` | Sequentially searches PubMed, Europe PMC, Trials, plus hardcoded WHO & specialty search URLs; filters & grades. | Input: `queries`, `conditions`. Output: `result.evidence[]`. | `apis.server.ts` (PubMed `esummary` only, Europe PMC `lite`, CT.gov v2). | **No abstracts fetched** (`esummary` returns title+journal only!). `whoGuidelines`/`specialtyGuidelines` inject fake Tier-1 search links (`filterRelevant` score 99). | Sequential loops add 3-6s latency. Thin abstracts prevent genuine evidence grounding. | **Upgrade & Retain** (parallelize, fetch abstracts via `efetch`/`core`, add MeSH expansion, RRF reranking, retraction check, drop fake search-URL Tier-1 inflation). |
| 3 | `knowledge-graph` | Runs `matchDiseases` & `buildGraph` synchronously over 24 hardcoded diseases. | Input: `question`, `patient`, `conditions`. Output: `result.graph`. | `src/lib/medical/graph.ts` (local static array). | Naive substring matching (`word.length > 4`); defaults to top 3 diseases even if score=0! | Returns irrelevant diseases (e.g. CAP, ACS, HFrEF) on unmatched queries; zero provenance or dates. | **Replace / Upgrade** to provenance-linked curated subgraph + MeSH/RxNorm entity linking. |
| 4 | `clinical-reasoning` | Calls `callLlmJson` (`thinking: true`, `effort: "medium"`, `maxTokens: 6000`) with patient, evidence titles, KG labels, imaging, drugs. | Input: aggregated context. Output: `result.reasoning`. | Gemini reasoning tier. | Good structure (`supporting`, `against`, `nextSteps`, `citations`), **but** only sees article titles/journal names, not abstracts! Fallback (`:317-343`) fabricates generic reasoning and binds `evidence.slice(0,3)` blindly! | Silent fallback produces hallucinated grounding; `thinking: true` & `effort` are unused in `callSingleGeminiModel` (`llm.server.ts:294-302` never sets `thinkingConfig`!). | **Retain & Upgrade** (ground on real abstract excerpts, use Zod schema validation, abstain on insufficient evidence instead of fake fallback). |
| 5 | `drug-intelligence` | Conditional on `medications` or `candidateDrugs` allergy matches. Runs `checkAllergies`, `rxNormInteractions`, `searchFdaLabel`. | Input: `patient.medications`, `patient.allergies`, `matched` drugs. Output: `result.drugs[]`, appends `fda.evidence`. | `allergy.ts`, `apis.server.ts`. | `allergy.ts` is solid deterministic rule logic (8 classes). `rxNormInteractions` hits **dead 404 endpoint**. `searchFdaLabel` clips text blindly at 420 chars. | **Critical:** Silently returns 0 DDIs. Appends `fda.evidence` after `evidence` partial stream event already fired. | **Retain & Rebuild** (remove dead RxNav DDI, normalize via RxNorm `/rxcui` + `/rxclass`, query DailyMed/openFDA SPLs, expand allergy/renal/hepatic rules). |
| 6 | `medical-image` | Does **not** analyze images during consultation! Only formats `input.imaging.findings.slice(0,4)` if pre-uploaded. Actual vision inference is in `/imaging` `analyzeXray` serverFn. | Input: `input.imaging`. Output: trace summary only. | None in orchestrator; Gemini Vision in `imaging.functions.ts`. | Prompt in `imaging.functions.ts` asks Gemini Vision for "calibrated probabilities" (LLMs cannot output calibrated radiology probabilities!). | Cross-patient leak in `consultation.tsx:106-109` (auto-attaches global latest image). | **Refactor** into an explicit **Imaging Adapter** combining local radiology-trained ONNX inference + optional opt-in VLM synthesis with strict patient scoping. |
| 7 | `case-similarity` | Runs `rankCases` synchronously over 24 static vignettes. | Input: `question + patient`. Output: `result.cases[]`. | `src/lib/medical/cases.ts`. | Simple lexical token matching; 0% overlap with LLM reasoning (not even passed to `clinical-reasoning`!). | Dead weight in consultation pipeline: computed, stored, and **never used by reasoning or displayed on `/consultation`**! | **Remove from live consult path** (keep as standalone educational Case Explorer `/cases`, or feed only if retrieved with high match). |
| 8 | `safety` | Prunes invalid `citations` IDs from differentials, adds deterministic flags (allergy, `<3` evidence, badCitations), then runs `callLlmJson` audit. | Input: `result.reasoning`, `validIds`, `patient`. Output: `result.safety`. | Gemini workhorse tier. | Checks ID existence, **not** whether the cited paper actually supports the claim (entailment). Only audits `result.reasoning`, never audits `result.reportMarkdown`! | Ghost citations can still appear in `reportMarkdown` (`step 11` runs AFTER `safety`!). | **Upgrade to Claim-Level Evidence & Safety Verifier** running **after** synthesis and gating final output. |
| 9 | `explainability` | Separate LLM call (`callLlmJson`) summarizing `result.reasoning` into `why`, `supporting`, `contradicting`, `guidelines`. | Input: `result.reasoning`, `result.evidence`. Output: `result.explain`. | Gemini workhorse tier. | **Redundant!** `clinical-reasoning` already generated `summary`, `supporting`, `against`, and `citations`. Adds ~2s latency & extra LLM call that can diverge from `reasoning`. | Wastes tokens/quota and risks contradiction with `clinical-reasoning`. | **Merge / Remove LLM call** — derive `explain` deterministically from structured `reasoning` + `evidence` + `trace` + `claimMap`. |
| 10 | `confidence` | Pure TypeScript math computing 6 signals (`retrievalQuality`, `sourceAgreement`, `guidelineAgreement`, `graphConsistency`, `evidenceCompleteness`, `hallucinationRisk`) -> band. | Input: counts from prior steps. Output: `result.confidence`. | Local TS math (`orchestrator.server.ts:467-525`). | `sourceAgreement` and `guidelineAgreement` count array lengths from `explainability` (`supporting.length`, `guidelines.length`), NOT true agreement! Arbitrary thresholds `0.62`, `0.38`. | Can rate "High" confidence with contradictory sources if `supporting.length` is padded. | **Retain as deterministic Scorer, Redesign Formula** (separate retrieval score, entailment ratio, missing-info penalty, and abstention trigger). |
| 11 | `research` | **NEVER EXECUTED** in `orchestrator.server.ts`! Exists only as metadata in `types.ts` and UI card on `/research`. | None in runtime pipeline. | None. | Misleadingly advertised as one of "12 synchronized agents" active in every consultation. | Breaks user trust & academic accuracy. | **Remove from 12-agent runtime roster** (keep `/research` as Offline Evaluation Suite). |
| 12 | `report` | Calls `callLlm` (reasoning tier, `maxTokens: 3500`) to rewrite everything into Markdown. | Input: truncated JSON slices (`.slice(0,5000)`, `.slice(0,2500)`). Output: `result.reportMarkdown`. | Gemini reasoning tier. | Truncation slices JSON mid-string; runs **after** Safety Audit so unverified claims/citations introduced in Markdown are never checked! | Redundant re-generation of structured data already computed in steps 4, 7, 8, 10! | **Replace LLM call with Deterministic Template + Optional Prose Summary** rendered directly from verified structured JSON. |

---

## 2. Critical Weaknesses in Current LLM Router (`src/lib/ai/llm.server.ts`)

1. **Silent `thinking` / `effort` No-Op:** `orchestrator.server.ts:288-289` passes `thinking: true, effort: "medium"`, yet `callSingleGeminiModel` (`llm.server.ts:294-302`) never maps those options to Gemini's `thinkingConfig`.
2. **Broken Emergency Fallback Schema (`:570-591`):** Returns `{ condition, confidence: "Medium", evidence: "Primary clinical guidelines (UpToDate / NICE)..." }`, mismatching `Differential` and inventing citations.
3. **Unvalidated JSON Shapes:** `extractAndParseJson` repairs syntax only; there is no Zod schema validation on LLM JSON responses, allowing missing fields or wrong types to propagate silently.
4. **Sequential 11-Model Failover:** If an account lacks access to early preview/model IDs, every call burns `150-300ms` jitter per 404 before reaching a working model, and in-memory `cooldownUntil` is lost between serverless requests.

---

## 3. Recommended Target Architecture (Evidence-First Adaptive DAG)

Instead of 12 nominal sequential steps (5 LLM calls + 1 missing + 1 fake), consolidate into **7 genuine, high-signal modules** with **adaptive routing**, **parallel execution**, and **post-generation verification**:

```
                     ┌───────────────────────────┐
                     │ 1. Case Context & Intake  │ (Zod validation, PHI warning,
                     │    Normalization          │  structured vitals/labs/meds/allergies)
                     └─────────────┬─────────────┘
                                   ▼
                     ┌───────────────────────────┐
                     │ 2. Intent & Complexity    │ (Fast Workhorse LLM + rules:
                     │    Router + Query Planner │  Solo vs Full MDT, MeSH queries)
                     └─────────────┬─────────────┘
          ┌────────────────────────┼────────────────────────┐ (Parallel Execution)
          ▼                        ▼                        ▼
┌──────────────────┐    ┌──────────────────┐    ┌──────────────────┐
│ 3a. Hybrid Med   │    │ 3b. Drug &       │    │ 3c. Provenance   │
│ RAG Engine       │    │ Allergy Safety   │    │ Clinical KG      │
│ (PubMed+EPMC+    │    │ (RxNorm+openFDA+ │    │ (Curated + MeSH  │
│  Trials + RRF +  │    │  DailyMed +      │    │  evidence-linked │
│  Retraction chk) │    │  Allergy rules)  │    │  subgraph)       │
└────────┬─────────┘    └────────┬─────────┘    └────────┬─────────┘
         │                       │                       │
         └───────────────────────┼───────────────────────┘
                                 │ (+ Local CXR Inference if attached to THIS patient)
                                 ▼
                   ┌───────────────────────────┐
                   │ 4. Clinical Synthesis     │ (Reasoning LLM: Zod-enforced
                   │    Engine                 │  claim -> citation_id[] mapping)
                   └─────────────┬─────────────┘
                                 ▼
                   ┌───────────────────────────┐
                   │ 5. Independent Verifier & │ (Deterministic ID + Entailment check
                   │    Safety Gate            │  against abstracts/SPLs; prunes/flags
                   └─────────────┬─────────────┘  unsupported claims; abstains if thin)
                                 ▼
                   ┌───────────────────────────┐
                   │ 6. Uncertainty Scorer &   │ (Deterministic multi-axis calibration +
                   │    Deterministic Report   │  template-rendered Markdown/PDF/EHR)
                   └───────────────────────────┘
```

### Why This Architecture Is Superior
- **LLM Calls Reduced from 5 to 2–3** (Router + Synthesis + Entailment Verifier; Explainability & Report become 100% deterministic and faithful to verified claims).
- **Parallel I/O:** Retrieval, Drug/FDA/DailyMed checks, and KG lookup run concurrently (`Promise.allSettled` with per-branch timeouts and `AbortSignal` cancellation).
- **Zero Post-Audit Drift:** The report is deterministically serialized from the **verified** structured state, eliminating unverified hallucinations in `reportMarkdown`.
- **Honest Agent Count:** Document the true 7-stage adaptive architecture instead of claiming 12 autonomous agents when `research` never runs and `explainability`/`case-similarity` add little or no value.
