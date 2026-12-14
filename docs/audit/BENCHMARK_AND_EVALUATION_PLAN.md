# MEDGUIDE AI — Benchmark & Academic Evaluation Plan

**Goal:** Transform the project's academic evaluation from the current **synthetic Gaussian simulation** (`eval/evaluate_benchmark.ts`) into a **reproducible, live-executed, ablation-driven empirical study** suitable for a final-year B.Tech CSE (AI/ML) thesis and IEEE/biomedical informatics manuscript.

---

## 1. Critique of Existing Evaluation (`eval/`)

- **What exists:** `eval/benchmark_vignettes.json` contains **50 curated clinical vignettes** across 5 specialties (Cardiology: 12, Pulmonology: 12, Neurology: 10, Nephrology/Endo: 8, Infectious/Pharm: 8) with `referenceDifferentials`, `trueContraindications`, and `expectedCitations`.
- **What is broken academically:** `eval/evaluate_benchmark.ts:189-294` **does not run any LLM, RAG, KG, or MEDGUIDE pipeline**. It draws Gaussian random samples around hardcoded target means (`90.0%`, `92.0%`, `95.0%`), hardcodes ablation rows (`:440-483`), and runs a paired t-test on synthetic random draws.
- **Implication:** Any external reviewer inspecting `eval/evaluate_benchmark.ts` will immediately spot that the numbers in `benchmark_results.json` are simulated. Replacing simulation with **actual measured runs** on `benchmark_vignettes.json` + public benchmarks (MIRAGE subset) is the single highest-impact academic upgrade.

---

## 2. Baseline Measurements (Actual Observed System)

| Metric | Observed Value | Measurement Method / Notes |
| --- | --- | --- |
| **Test Suite** | 55/55 unit tests pass (2.64s) | `vitest run` (2026-12-07); no integration or LLM eval tests yet. |
| **Dev Server Startup** | 3,757 ms | `vite dev` on `http://localhost:8080/`. |
| **Prod Build & Bundle** | Client 5.79s; SSR 1.89s; Nitro 1.42s | Main JS 499.8 kB (153.2 kB gzip); Reports 455.2 kB; ONNX WASM 26.8 MB (6.4 MB gzip). |
| **Single LLM Probe Latency** | 6,898 ms (`gemini-3.5-flash-lite`) | Live `POST /api/models` (`attemptsCount: 1`). |
| **RxNav DDI API Availability** | **0% (100% HTTP 404)** | Verified live against `rxnav.nlm.nih.gov/REST/interaction/list.json`. |
| **Live End-to-End Consultation Latency / Token Usage** | *Not yet instrumented* | `llm.server.ts` does not capture `usageMetadata` (`promptTokenCount`, `candidatesTokenCount`, `thoughtsTokenCount`) from Gemini responses! |

---

## 3. Proposed Experimental Design (6 Controlled Conditions)

Evaluate all 6 configurations on the **same shared dataset**, **same base LLM (`gemini-2.5-flash` / `gemini-3.5-flash`)**, **temperature 0.2**, and **controlled retrieval date**:

| System Variant | Description | Key Variables Isolated |
| --- | --- | --- |
| **B0: Zero-Shot Baseline LLM** | Direct prompt with patient vignette only (no tools/RAG). | Parametric medical knowledge vs hallucination rate. |
| **B1: Basic RAG (Current Retrieval)** | Top-K PubMed `esummary` titles + Europe PMC `lite` (current MEDGUIDE retrieval). | Impact of title-only retrieval. |
| **B2: Enhanced Hybrid Medical RAG** | MeSH query expansion + PubMed `efetch` abstracts + Europe PMC `core` + RRF reranking + retraction filter. | Value of abstract-level hybrid RAG & RRF. |
| **B3: Fixed 11-Step Sequential Pipeline** | Current `orchestrator.server.ts` sequential workflow. | Latency, token cost, and overhead of current fixed agents. |
| **B4: Adaptive Multi-Agent (No Verifier)** | Proposed complexity-routed parallel DAG (Retrieval + Drug/SPL + KG) + Zod synthesis, **without** entailment verifier. | Value of parallel adaptive routing & SPL drug grounding. |
| **B5: Proposed Adaptive + Independent Verifier** | Full B4 + claim-level NLI/LLM entailment verification, ghost-citation stripping, and abstention gate. | Quantifies marginal gain of independent verification on unsupported claims. |

### Evaluation Datasets
1. **Internal 50-Vignette Clinical Benchmark (`eval/benchmark_vignettes.json`):** Tests differential ranking, drug contraindications/allergies, and citation provenance across 5 specialties (already in repo; add adverse/edge-case split: 15 adversarial cases with missing labs, conflicting evidence, unknown drugs, or non-CXR images).
2. **External Public Benchmark Subset (MIRAGE / MedQA + PubMedQA):** Sample e.g. $n=200$ stratified questions from MIRAGE (`github.com/gzxiong/MIRAGE`, Apache/MIT open academic benchmarks) under **Question-Only Retrieval (QOR)** to benchmark medical QA accuracy without data leakage.
3. **Chest X-Ray Benchmark (Offline Python/TS Validation Script):** Evaluate exported radiology ONNX model on held-out patient-split test sets from **NIH ChestX-ray14** (official split) and **RSNA Pneumonia** (bounding boxes for localization IoU/pointing game), reporting per-class AUROC, AUPRC, F1, ECE (Expected Calibration Error), and Brier score.

---

## 4. Quantitative & Safety Metrics

| Category | Metrics & Definitions |
| --- | --- |
| **Diagnostic / QA Quality** | Top-1 / Top-3 Differential Recall against `referenceDifferentials`; MIRAGE QA Accuracy (%). |
| **Retrieval Quality** | Recall@5, Recall@10, MRR against `expectedCitations`; Abstract Availability Rate (%). |
| **Citation & Grounding** | **Ghost Citation Rate** (% invalid IDs); **Citation Entailment Precision** (% cited claims judged *Entailed* by source abstract/SPL); **Unsupported Claim Rate** (% claims without valid entailed citation). |
| **Medication Safety** | Contraindication & Allergy Recall (%), False Reassurance Rate on known DDI/renal hazards (%). |
| **Calibration & Abstention** | **Selective Abstention Accuracy** on starved/adversarial queries; **Confidence-Correctness Correlation**; Expected Calibration Error (ECE) & Brier Score for imaging. |
| **Reliability & Cost** | JSON Schema Validity Rate (%); End-to-End p50/p95 Latency (s); API Calls per Case; Input/Output Tokens per Case (from Gemini `usageMetadata`); Estimated USD Cost per 1,000 Cases (Paid Tier). |

---

## 5. Statistical Methodology & Acceptance Criteria

- Use **McNemar's test** (paired binary outcomes: contraindication caught, top-3 match, abstention) and **paired bootstrap / Wilcoxon signed-rank test** (non-normal latency, claim grounding rates) with Holm-Bonferroni correction across comparisons—replacing the invalid Gaussian parametric simulation.
- **Acceptance Criteria before V3.2 Release:**
  - `0.0%` unpruned ghost citations across all 50 vignettes + adversarial set.
  - `100%` recall on deterministic allergy & documented renal/boxed contraindications in the 50-vignette suite.
  - Measurable reduction in p50 latency (target `>= 30%` reduction vs B3 via parallel DAG + removing redundant LLM calls) and token usage instrumented via real `usageMetadata`.
  - All imaging metrics reported strictly from real held-out patient-level splits with explicit dataset license & subgroup limitations (TRIPOD+AI / CLAIM aligned).
