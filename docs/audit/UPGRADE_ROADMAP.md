# MEDGUIDE AI — Prioritized Upgrade Roadmap & Engineering Plan

**Prioritization Scale:**
- **P0:** Critical security, safety, or broken core functionality.
- **P1:** High-impact clinical intelligence, AI architecture, and product quality upgrades.
- **P2:** Workflow consolidation, performance, UX polish, and academic rigor enhancements.
- **P3:** Optional future capabilities (implemented only if core phases succeed).

**Scoring Dimensions (1–5):** User Impact (UI) · Academic Value (AV) · Reliability Improvement (RI) · Implementation Complexity (IC) · Maintenance Burden (MB).

---

## 1. Prioritized Findings & Recommendations Matrix

| ID | Priority | Recommendation | UI | AV | RI | IC | MB | Scoring Rationale |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **R1** | **P0** | **Fix `verifyAuthToken` cryptographic bypass & secure all serverFns / `/api/models`** (`auth.server.ts`, `imaging.functions.ts`, `cloudinary.functions.ts`, `medical.functions.ts`, `api/models.ts`) | 4 | 2 | 5 | 2 | 1 | Closes active authentication bypass and unauthenticated Gemini/Cloudinary quota abuse with small focused server guards. |
| **R2** | **P0** | **Replace dead RxNav DDI (`404`) with RxNorm normalization + DailyMed SPL / openFDA structured safety + transparent coverage states** | 5 | 4 | 5 | 3 | 2 | Fixes silent 100% failure of DDI checks; prevents false reassurance by separating documented warnings vs unknown coverage. |
| **R3** | **P0** | **Fix Chest X-Ray truth & model validity**: remove false "zero cloud" claims, remove ImageNet DenseNet / luminance fake fallback, deploy real radiology-trained ONNX (or honest server-opt-in VLM with explicit consent) | 5 | 5 | 5 | 4 | 3 | Eliminates deceptive pixel-brightness "heatmaps" and restores privacy/medical accuracy; moderate complexity for ONNX export & Grad-CAM. |
| **R4** | **P0** | **Fix `AuthProvider` gating on `/privacy`, `/terms`, `index.tsx` + fix `vercel.json` XSS flag & Nitro preset mismatch** | 4 | 1 | 5 | 2 | 1 | Restores legal transparency pages, eliminates dead `index.tsx`, removes `DANGEROUSLY_DEPLOY_VULNERABLE_TANSTACK_START_XSS`, and fixes deployment config. |
| **R5** | **P0** | **Fix `eslint.config.js` ignore hang, `report-parser.test.ts` lint error, `timeline.tsx` date sorting, `consultation.tsx` cross-patient imaging leak & missing `patientId`, and `wipeAll()` 500-doc/localStorage gap** | 4 | 1 | 5 | 2 | 1 | Resolves confirmed functional bugs and data-integrity defects quickly with minimal maintenance cost. |
| **R6** | **P1** | **Upgrade Medical RAG Engine**: PubMed `efetch` abstracts + Europe PMC `core` + MeSH query expansion + RRF reranking + retraction detection + drop fake search-URL Tier-1 inflation | 5 | 5 | 5 | 3 | 2 | Grounds reasoning in real abstracts instead of titles; directly improves MIRAGE/benchmark grounding scores at zero API cost. |
| **R7** | **P1** | **Redesign AI Pipeline to 7-Stage Adaptive Parallel DAG + Independent Entailment Verifier** (fix `thinkingConfig`, Zod schemas, prompt-injection delimiters, remove redundant `explainability`/`report`/`case-similarity` LLM overhead, abstain on thin evidence) | 5 | 5 | 5 | 4 | 2 | Cuts latency & token burn (2–3 LLM calls vs 5), executes `research`-honest pipeline, and catches claim-source hallucinations. |
| **R8** | **P1** | **Upgrade Knowledge Graph to Provenance-Tagged Clinical Subgraph** (remove `score=0` fallback, attach source/date/evidence status, link MeSH/RxNorm IDs, fix Light Mode React Flow styling) | 4 | 4 | 4 | 3 | 2 | Turns static hardcoded 24-disease array into verifiable GraphRAG evidence without heavy Neo4j infra. |
| **R9** | **P1** | **Real Empirical Evaluation Harness (`eval/`) + Gemini Token/Latency Instrumentation** (replace Gaussian simulation with live execution on 50 vignettes + adversarial + MIRAGE subset + offline CXR metrics) | 3 | 5 | 4 | 3 | 2 | Essential for defensible B.Tech thesis & paper defense; proves real architectural gains via ablations. |
| **R10** | **P2** | **Unified Clinical Case Workbench UI/UX Redesign** (consolidate 15 fragmented pages into case-centric tabs, fix violet/em-dash/pill/emoji rule violations, add Evidence Inspector & Assistant context passing) | 5 | 3 | 3 | 4 | 2 | Transforms generic multi-page dashboard into a cohesive clinical research workbench. |
| **R11** | **P2** | **Security & Reliability Hardening**: Firestore Rules Emulator tests in CI, persistent/edge-safe rate limiting, `AbortSignal` propagation, prompt-injection test suite, update vulnerable deps (`dompurify`, `zod`, `vite`) | 3 | 2 | 5 | 3 | 2 | Prevents regressions and secures serverless execution under load. |
| **R12** | **P2** | **Performance & Bundle Optimization**: Web Worker for ONNX + WebGPU fallback, lazy-load `jspdf`/`html2canvas`, LRU bounded caching, SSE/NDJSON token streaming | 4 | 2 | 4 | 3 | 2 | Keeps 26MB WASM and PDF libs off initial load and main UI thread. |
| **R13** | **P3** | **Candidates Evaluated & Decision** (see Section 2 below): Clinician Review/Attestation Log (Implement P2), Structured Lab Trend Charts (Postpone P3), FHIR JSON Export (Implement P2/P3 lightweight), DICOM `.dcm` parser (Postpone P3), Full EHR Writeback / Autonomous Rx (Reject). | — | — | — | — | — | Focuses scope on high-value academic and clinical features while rejecting unsafe/bloated scope. |

---

## 2. Candidate New Features Evaluation (Phase M)

| Candidate Feature | Problem Solved & Value | Difficulty / Deps | Privacy & Safety | Decision |
| --- | --- | --- | --- | --- |
| **Claim-Level Evidence Inspector** | Lets clinicians click any differential claim to read the exact abstract/SPL excerpt, PMID/DOI, date, and entailment status. | Medium (no new paid deps) | Reduces automation bias (FDA Criteria 4). | **IMPLEMENT (P1)** |
| **Clinician Review & Override Workflow** | Captures clinician agreement/correction/notes per differential & safety flag for human-in-the-loop accountability (DECIDE-AI). | Low–Medium (Firestore subcollection) | Must warn against real PHI; pure audit trail. | **IMPLEMENT (P2)** |
| **Structured Medication Reconciliation** | Normalizes multi-drug lists via RxNorm, highlights duplicates, allergy cross-reactivity, renal/hepatic label flags, and coverage gaps. | Medium (RxNorm + openFDA + DailyMed) | Must abstain when coverage missing. | **IMPLEMENT (P1)** |
| **Evidence Timeline & Lab Visualization** | Fixes broken date strings into ISO timestamps and charts key labs (Cr/eGFR, HbA1c, Trop-I) on patient timeline. | Low–Medium (Recharts already installed) | Pseudonymized cases only. | **POSTPONE (P3)** (Fix date bug in P0 first) |
| **FHIR-Compatible Case Bundle Export (JSON)** | Academic interoperability (`Bundle` of `Patient`, `Condition`, `MedicationStatement`, `Observation` synthetic resources). | Low (pure TS mapper) | Strips local secrets; adds synthetic-only tag. | **POSTPONE / P2** |
| **DICOM Support** | Clinical imaging realism, but adds `dicom-parser` bundle weight and high risk of burned-in/header PHI upload! | High | High PHI risk in DICOM tags (`0010,0010` PatientName). | **REJECT / POSTPONE (P3)** until local tag scrubber exists |
| **Autonomous Prescribing / Dosing Calculator** | High clinical liability; unsupported by free-tier unstructured labels. | High | Severe patient harm risk without validated engine. | **REJECT** |
| **Multi-User Hospital Admin / Billing** | Unnecessary complexity for a single-clinician-tenant B.Tech research prototype. | High | Expands attack surface. | **REJECT** |

---

## 3. Recommended Version-by-Version Roadmap (Adjusted for Dependencies)

> **Why adjusted:** Security (`auth.server.ts`), broken RxNav DDI, fake imaging fallback, and `timeline`/`consultation` data bugs are **P0 blockers** and must land in `V1.1` before building new intelligence on top. Evidence & Drug Intelligence (`V2.0`) precedes Agent Orchestration (`V2.1`) because the Reasoning & Verifier agents depend on real abstracts and SPL data!

### V1.1 — Critical Security, Bug Fixes & Truthful Disclosures (P0)
- **Changes:** Fix `verifyAuthToken` fail-open bypass & update `auth-server.test.ts` with real RS256 signed test keys; enforce `verifyAuthToken` + rate limits + size caps on `analyzeXray`, `uploadAssetServerFn`, `searchLiterature`, `checkDrugs`, `POST /api/models`; remove `DANGEROUSLY_DEPLOY_VULNERABLE_TANSTACK_START_XSS` and align Nitro/Vercel config; fix `AuthProvider` so `/privacy`, `/terms`, and `/` work cleanly; fix `eslint.config.js` ignores & `report-parser.test.ts` error; fix `consultation.tsx` `patientId` & cross-patient `latestImaging` leak; fix `wipeAll()` chunking + `localStorage` clear; align `privacy.tsx`, `settings.tsx`, `research.tsx`, `xray.ts` disclosures with actual behavior (remove ImageNet luminance fake label & RxNav DDI 404 call).
- **Acceptance Criteria:** `npx eslint` exits 0; forged/unsigned JWTs return `401`; unauthenticated serverFn calls return `401`; `/privacy` and `/terms` render when signed out; zero cross-patient imaging attachment.

### V2.0 — Medical Evidence Engine & Drug Intelligence Upgrade (P0/P1)
- **Changes:** Upgrade `apis.server.ts` with PubMed `efetch` abstracts, Europe PMC `core` abstracts/OA flags, retraction filtering, MeSH expansion, RRF reranking, and remove fake search-URL Tier-1 inflation. Replace dead RxNav DDI with RxNorm `/rxcui` + `/rxclass` normalization, openFDA full-section SPL parsing + DailyMed `/spls.json`, expanded `allergy.ts` ingredient aliases, and explicit 4-state coverage badges.
- **Acceptance Criteria:** Every retrieved PubMed/EPMC source includes abstract text or explicit "Title-only" flag; retracted articles flagged/excluded; drug safety distinguishes documented warning vs unverified pair with 100% pass on synthetic drug hazard tests.

### V2.1 — Adaptive Agentic DAG & Independent Verifier (P1)
- **Changes:** Refactor `orchestrator.server.ts` to the 7-stage adaptive parallel DAG (Router -> parallel Retrieval + Drug/SPL + KG -> Zod-validated Clinical Synthesis -> Independent Entailment & Safety Verifier -> Deterministic Scorer & Report). Fix `llm.server.ts` `thinkingConfig`, `usageMetadata` telemetry, Zod schema enforcement, prompt-injection delimiters, and explicit abstention when evidence `< 3` or synthesis fails. Remove fake `research` runtime agent claims.
- **Acceptance Criteria:** Zero ghost citations in both `differentials` AND `reportMarkdown`; parallel execution cuts p50 runtime; structured JSON validity 100% with explicit abstention fallback.

### V2.2 — Chest X-Ray Intelligence & Provenance Knowledge Graph (P0/P1)
- **Changes:** Replace ImageNet DenseNet-121 with a verified open-license radiology-trained DenseNet-121 ONNX (e.g., TorchXRayVision NIH/PadChest-compatible export) in a **Web Worker** with WebGPU/WASM fallback, real Grad-CAM over final conv features, radiograph OOD/quality gate, zoom/pan, opacity slider, and side-by-side comparison. Make cloud VLM narrative strictly **opt-in** with explicit disclosure. Upgrade `graph.ts` with provenance (`source`, `verifiedDate`, `status`), MeSH/RxNorm links, zero-score abstention, and Light/Dark-safe React Flow styling.
- **Acceptance Criteria:** No ImageNet/pixel-luminance fallback masquerading as medical CAM; non-CXR test images trigger OOD rejection; KG nodes show provenance and render legibly in both Light and Dark themes.

### V3.0 — Unified Clinical Workbench & Design Polish (P2)
- **Changes:** Consolidate fragmented case views into a unified Patient Case Workbench (`Intake`, `Synthesis`, `Evidence Inspector`, `Drug Safety`, `Imaging`, `Graph`, `Report + Clinician Review`), streamline sidebar navigation, pass active page/case context to `AssistantChat`, fix all remaining violet/em-dash/pill/emoji violations, replace native `confirm()` with `AlertDialog`, and implement responsive mobile fixes.
- **Acceptance Criteria:** Full clinical workflow executable inside one case workspace without losing context; zero em-dashes, purple gradients, pill buttons, or raw emojis; WCAG AA contrast verified across Light/Dark themes.

### V3.1 — Performance, Security Hardening & Live Academic Benchmarking (P1/P2)
- **Changes:** Lazy-load PDF/chart heavy chunks, fix `npm audit` vulnerabilities, add Firebase Firestore Emulator rules tests & prompt-injection/citation-entailment tests in CI. Replace simulated `eval/evaluate_benchmark.ts` with live runner executing B0–B5 across all 50 vignettes + adversarial cases + MIRAGE subset + offline CXR evaluation, capturing latency, tokens, cost, and statistical tests.
- **Acceptance Criteria:** Reproducible `eval/` run artifacts generated from live model/API calls; zero simulated benchmark tables presented as empirical results; Firestore rules & auth bypass tests run in Vitest.

### V3.2 — Final End-to-End QA & Release Preparation (P1/P2)
- **Changes:** Full E2E Playwright/Chrome DevTools verification across desktop and mobile viewports, network failure & expired-auth recovery checks, final `README.md` & academic manuscript (`paper/main.tex`) alignment so every claim matches verified code and real measured results.
- **Acceptance Criteria:** 100% pass across unit, integration, Firestore emulator, E2E, lint, typecheck, and production build; zero discrepancies between docs/paper and codebase.

---

## 4. Migration & Rollback Strategy
- **Backward Compatibility:** Keep existing Firestore collection paths (`users/{uid}/patients|consultations|timeline|imaging|reports|assistantThreads`); add optional versioned fields (`schemaVersion: 2`, `patientId`, `claimMap`) so legacy saved consultations render safely without destructive database migrations.
- **Rollback Safety:** Gate major AI pipeline changes behind a server feature flag (`PIPELINE_MODE=v2|v1`) during V2.1 rollout, and test all Firestore rule/schema updates against the local Firebase Emulator Suite before touching production Firebase/Vercel.
