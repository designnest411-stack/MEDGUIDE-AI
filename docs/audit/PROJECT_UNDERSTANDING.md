# MEDGUIDE AI — Project Understanding & Architecture Inventory

**Audit Scope:** Full-repository static analysis, build inspection, test execution, and live endpoint probing of `MEDGUIDE AI: Clinical Insight Engine` (`c:\Users\vikra\Desktop\Clinical Insight Engine`).  
**Audit Date:** 2026-12-07

---

## 1. Executive Summary & Tech Stack

MEDGUIDE AI is a TanStack Start full-stack TypeScript web application providing clinical decision-support workflows, biomedical literature search, drug label/allergy checks, chest X-ray review, a curated disease knowledge graph, case comparison, and PDF/EHR report export.

| Layer | Actual Implementation (`package.json` & Configs) | Version / Notes |
| --- | --- | --- |
| **Meta-Framework** | TanStack Start + TanStack Router + Nitro | `@tanstack/react-start` `1.168.60`, `@tanstack/react-router` `1.170.41`, `nitro` `3.0.260603-beta` |
| **Build & Bundler** | Vite + `@lovable.dev/vite-tanstack-config` | `vite` `8.1.5`, TypeScript `5.8.3` (`strict: true`) |
| **Frontend UI** | React + Tailwind CSS v4 + Radix UI / shadcn + Lucide | `react` `19.2.0`, `tailwindcss` `4.2.1` |
| **Data Viz & Graph** | Recharts + React Flow | `recharts` `2.15.4`, `@xyflow/react` `12.11.2` |
| **Client State / Async** | `@tanstack/react-query`, `useSyncExternalStore` (`consultRunStore`), `localStorage` | `src/lib/consult-run-store.ts`, `src/lib/assistant/threads.ts` |
| **Auth & Database** | Firebase Auth (Google OAuth) + Cloud Firestore (client SDK) | `firebase` `12.17.1`, `react-firebase-hooks` `5.1.1` |
| **Media CDN** | Cloudinary (unsigned direct upload + server fn fallback) | `src/lib/cloudinary.ts`, `src/lib/cloudinary.functions.ts` |
| **LLM Provider** | Google AI Studio REST API (`generativelanguage.googleapis.com/v1beta`) | Custom cascading router in `src/lib/ai/llm.server.ts` |
| **In-Browser ML** | `onnxruntime-web` (`1.27.0`) WASM execution provider | `src/lib/imaging/xray.ts` |
| **PDF / Export** | `jspdf` (`4.2.1`) + `qrcode` (`1.5.4`) | `src/lib/reports/report-pdf-generator.ts` |
| **Deployment Config** | `vercel.json` + Nitro (`cloudflare-module` preset detected in build!) | Conflicting targets: see `TECHNICAL_AUDIT.md` |
| **Testing & Lint** | Vitest (`^5.0.5`), ESLint (`9.32.0`), Prettier (`3.7.3`) | 9 test files (55 tests) |

---

## 2. Directory & Module Inventory

### 2.1 Root & Configuration Files
- [package.json](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/package.json): Package scripts (`dev`, `build`, `preview`, `lint`, `format`, `eval`, `test`) and dependencies.
- [vite.config.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/vite.config.ts): Uses `@lovable.dev/vite-tanstack-config`, sets COOP `same-origin-allow-popups` and COEP `unsafe-none`, points TanStack Start server entry to `src/server.ts`.
- [vercel.json](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/vercel.json): Sets `DANGEROUSLY_DEPLOY_VULNERABLE_TANSTACK_START_XSS="1"`, COOP header, and `/(.*) -> /index.html` SPA rewrite.
- [firestore.rules](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/firestore.rules): Multi-tenant user isolation (`match /users/{userId}/{document=**}` requires `request.auth != null && request.auth.uid == userId`).
- [firestore.indexes.json](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/firestore.indexes.json): Composite index on `timeline` (`patientId ASC`, `date DESC`).
- [.env.example](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/.env.example): Declares `GEMINI_API_KEY`, `VITE_FIREBASE_*`, `VITE_CLOUDINARY_*`, and `CLOUDINARY_*`. (Live `.env` has `GEMINI_API_KEY`, `GOOGLE_API_KEY`, all `VITE_FIREBASE_*`, `VITE_CLOUDINARY_*`, and `CLOUDINARY_CLOUD_NAME` set; `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` empty).

### 2.2 Entry Points & Server Runtime
- [src/start.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/start.ts): Configures `createStart` with `errorMiddleware` and `createCsrfMiddleware` (filtered to `handlerType === "serverFn"`).
- [src/server.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/server.ts): Custom SSR fetch wrapper normalizing h3 swallowed 500 JSON errors into HTML error pages.
- [src/router.tsx](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/router.tsx): Creates TanStack Router with `QueryClient`.

### 2.3 Server API Routes & Server Functions
- [src/routes/api/consult.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/routes/api/consult.ts): `POST /api/consult` — verifies Firebase Bearer token (`verifyAuthToken`), enforces rate limit (`15 req / 60s` per UID+IP), bounds string lengths, streams NDJSON `StreamEvent`s from `runConsultation`.
- [src/routes/api/assistant.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/routes/api/assistant.ts): `POST /api/assistant` — verifies Firebase Bearer token, rate limits (`30 req / 60s`), calls `callLlm`.
- [src/routes/api/models.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/routes/api/models.ts): `GET /api/models` (unauthenticated telemetry dump) & `POST /api/models` (unauthenticated LLM probe).
- [src/lib/medical/medical.functions.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/medical/medical.functions.ts): TanStack Start `createServerFn` RPCs `searchLiterature` and `checkDrugs` (unauthenticated).
- [src/lib/imaging/imaging.functions.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/imaging/imaging.functions.ts): `createServerFn` `analyzeXray` — sends base64 chest X-ray to Gemini Vision via `callLlmJson` (unauthenticated).
- [src/lib/cloudinary.functions.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/cloudinary.functions.ts): `createServerFn` `uploadAssetServerFn` — uploads data URLs to Cloudinary (unauthenticated).

### 2.4 Core Domain Libraries (`src/lib/`)
- [src/lib/agents/types.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/agents/types.ts): Declares 12 `AgentId`s, `AGENTS` metadata, `ConsultationInput`, `ConsultationResult`, `StreamEvent`, `DISCLAIMER`.
- [src/lib/agents/orchestrator.server.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/agents/orchestrator.server.ts): Executes `runConsultation` sequentially across stages 1–11 (note: `research` agent is omitted).
- [src/lib/ai/llm.server.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/ai/llm.server.ts): 11-model Gemini/Gemma catalog (`FREE_TIER_MODELS_CATALOG`), `callLlm`, `callLlmJson`, `extractAndParseJson`, in-memory telemetry.
- [src/lib/medical/apis.server.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/medical/apis.server.ts): `searchPubMed`, `searchEuropePmc`, `searchTrials`, `searchFdaLabel`, `rxNormLookup`, `rxNormInteractions` (broken 404 endpoint), `whoGuidelines` (URL generator), `specialtyGuidelines` (URL generator), `gradeEvidence`, `filterRelevant`.
- [src/lib/medical/graph.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/medical/graph.ts): Static 24-disease curated ontology (`DISEASES`), `buildGraph`, `matchDiseases`.
- [src/lib/medical/allergy.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/medical/allergy.ts): Deterministic `ALLERGY_CLASSES` (8 drug classes), `parseAllergies`, `checkAllergies`.
- [src/lib/medical/cases.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/medical/cases.ts): Static 24-case `CASE_LIBRARY` and lexical token matcher `rankCases`.
- [src/lib/imaging/xray.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/imaging/xray.ts): In-browser `onnxruntime-web` loader for ImageNet `densenet-12.onnx` occlusion saliency with raw pixel luminance fallback (`computeContrastSaliency`).
- [src/lib/auth.server.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/auth.server.ts): Custom JWT parser and Google JWK signature verifier (contains critical bypasses).
- [src/lib/rate-limit.server.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/rate-limit.server.ts): In-memory `Map` sliding-window rate limiter.
- [src/lib/db.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/db.ts), [src/lib/firebase.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/firebase.ts): Firestore typed collection helpers (`users/{uid}/patients|consultations|timeline|imaging|reports|settings|assistantThreads`) and `wipeAll`.
- [src/lib/reports/clinical-report-parser.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/reports/clinical-report-parser.ts) & [src/lib/reports/report-pdf-generator.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/reports/report-pdf-generator.ts): Regex-based markdown parser, EHR plain-text formatter, and jsPDF + QR vector exporter.
- [src/lib/research/benchmark-data.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/research/benchmark-data.ts) & [eval/evaluate_benchmark.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/eval/evaluate_benchmark.ts): Simulated Gaussian benchmark generator and 50 vignettes (`eval/benchmark_vignettes.json`).

### 2.5 Frontend Routes (`src/routes/`) & UI Components (`src/components/`)
- `__root.tsx`: Wraps `<Outlet />`, `<AssistantWidget />`, `<ConsultRunIndicator />` inside `<AuthProvider>`.
- `index.tsx` (unreachable login gateway), `dashboard.tsx`, `consultation.tsx`, `patient.tsx` (auto-seeds 6 synthetic Indian cases on empty roster), `pipeline.tsx` (`CircularAgentFlow`), `timeline.tsx`, `literature.tsx`, `drugs.tsx`, `imaging.tsx`, `graph.tsx`, `cases.tsx`, `explainability.tsx`, `research.tsx`, `reports.tsx`, `assistant.index.tsx`, `assistant.$threadId.tsx`, `settings.tsx`, `privacy.tsx`, `terms.tsx`.

---

## 3. End-to-End Execution Flows

### 3.1 Clinical Consultation Flow
```
User fills question + optional patient/imaging on /consultation
  └─> consultRunStore.start(input) [src/lib/consult-run-store.ts]
        └─> POST /api/consult (Bearer Firebase ID Token) [src/routes/api/consult.ts]
              ├─ verifyAuthToken(request) [src/lib/auth.server.ts]
              ├─ checkRateLimit(request, "consult:"+uid) [src/lib/rate-limit.server.ts]
              └─ runConsultation(input, send) [src/lib/agents/orchestrator.server.ts]
                    ├─ 1. Planner: callLlmJson (determines queries/conditions; agents[] ignored)
                    ├─ 2. Retrieval: sequential searchPubMed -> searchEuropePmc -> searchTrials -> specialtyGuidelines -> whoGuidelines -> filterRelevant -> gradeEvidence
                    ├─ 3. Knowledge Graph: local matchDiseases + buildGraph (24 hardcoded diseases)
                    ├─ 4. Drug Intelligence (if meds or allergies): checkAllergies + rxNormInteractions (404!) + searchFdaLabel
                    ├─ 5. Medical Image (if input.imaging passed): formats top 4 labels
                    ├─ 6. Case Similarity: local rankCases (24 hardcoded cases)
                    ├─ 7. Clinical Reasoning: callLlmJson (thinking: true) -> heuristic fallback if empty
                    ├─ 8. Safety: regex ID pruning (badCitations) + callLlmJson audit + deterministic allergy/thin-evidence flags
                    ├─ 9. Explainability: callLlmJson narrative
                    ├─ 10. Confidence: heuristic weighted average -> Band (High/Medium/Low/Insufficient)
                    └─ 11. Report: callLlm Markdown generation
              └─> NDJSON stream events -> UI updates -> manual "Save" writes to Firestore (consultations + reports)
```

### 3.2 Chest X-Ray Analysis Flow
```
User uploads PNG/JPEG on /imaging [src/routes/imaging.tsx]
  └─> Client resizes to max 1024px JPEG -> calls ServerFn analyzeXray [src/lib/imaging/imaging.functions.ts]
        └─> Sends base64 pixels to Google Gemini Vision API (CLOUD TRANSMISSION)
  └─> Returns findings[], conditions[], urgency, nextSteps, quality, narrative
  └─> Client runs computeSaliency(img) [src/lib/imaging/xray.ts]
        ├─ Downloads 33MB ImageNet DenseNet-121 ONNX (12s timeout) -> 50 forward passes -> mean(|logits|) occlusion delta
        └─ On timeout/block: falls back to 7x7 pixel luminance average (computeContrastSaliency)
  └─> Optional upload to Cloudinary CDN + save metadata/URL/flattened heatmap to Firestore users/{uid}/imaging
```

---

## 4. Documented Feature Status Classification

| Documented Feature | Classification | Evidence & File References |
| --- | --- | --- |
| **Twelve specialized clinical intelligence agents** | **Partially implemented / Misrepresented** | `AGENTS` defines 12 IDs (`src/lib/agents/types.ts:24-97`), but `runConsultation` (`orchestrator.server.ts`) only runs/traces 11 (`research` is never executed) and ignores `plan.agents` routing. |
| **Multi-agent planning and reasoning** | **Implemented but unreliable** | Planner runs (`orchestrator.server.ts:113-161`) and Clinical Reasoning runs (`:279-351`), but Planner's `agents` selection is never honored, execution is strictly sequential, and empty LLM outputs trigger generic hardcoded differentials (`:317-343`). |
| **Medical literature retrieval (PubMed, Europe PMC, Trials)** | **Fully implemented and verified** (with gaps) | `searchPubMed`, `searchEuropePmc`, `searchTrials` (`apis.server.ts:30-78,226-299`) query live public APIs (PubMed verified HTTP 200 live). However, `whoGuidelines` and `specialtyGuidelines` (`:185-197,441-450`) only fabricate search URLs without fetching guidelines, and PubMed fetches `esummary` titles only (no abstracts). |
| **Clinical knowledge graph exploration** | **Simulated or hardcoded** | `src/lib/medical/graph.ts:21-903` is a static array of 24 hardcoded diseases matched by naive substring overlap (`matchDiseases`, `:945-963`), with no provenance, UMLS/SNOMED/MeSH IDs, or external KG queries. |
| **Drug intelligence (RxNorm/RxNav & openFDA)** | **Broken (RxNav DDI) / Partially implemented (openFDA)** | `rxNormInteractions` (`apis.server.ts:141-183`) calls `rxnav.nlm.nih.gov/REST/interaction/list.json`, **discontinued Jan 2024** and verified returning **HTTP 404** live. `rxNormLookup` and `searchFdaLabel` return HTTP 200, though `searchFdaLabel` clips fields to 420 chars and adds evidence after `evidence` event was emitted (`orchestrator.server.ts:247`). |
| **Allergy cross-reactivity analysis** | **Fully implemented and verified** | `src/lib/medical/allergy.ts:22-186` deterministically screens 8 allergen classes with negation handling (`NKDA`, `NKA`, etc.); 8/8 unit tests pass. Limited to 8 hardcoded classes. |
| **Browser-based chest X-ray analysis & CAM saliency** | **Implemented but clinically invalid / Misrepresented** | `analyzeXray` (`imaging.functions.ts:27-95`) sends image pixels to **cloud Gemini Vision** (contradicting "zero cloud pixel transmission" claims in `privacy.tsx:107` and `benchmark-data.ts:118`). `xray.ts` uses an **ImageNet-1K** DenseNet-121 (not radiology-trained) with 7x7 occlusion on `mean(|logits|)` and silently falls back to raw pixel luminance (`computeContrastSaliency`) on timeout while keeping the DenseNet label! |
| **Evidence citations and confidence bands** | **Implemented but unreliable** | Citation ID pruning (`orchestrator.server.ts:355-365`) prevents ghost IDs from surviving in `differentials[].citations`, but does not check **claim-source entailment** (or inline report markdown citations). Confidence bands (`:467-524`) use uncalibrated heuristic thresholds (`0.62`, `0.38`). |
| **Structured clinical report generation & PDF/EHR** | **Fully implemented and verified** | `clinical-report-parser.ts` (8/8 unit tests pass) and `report-pdf-generator.ts` generate structured charts, EHR text, and vector PDFs with QR codes. |
| **Firebase Authentication & Cloud Firestore isolation** | **Implemented (Client/Rules) / Broken (Server Auth Verification)** | `firestore.rules` correctly isolates `/users/{userId}/**`. However, `src/lib/auth.server.ts:197-239` allows trivial JWT signature bypass (missing `kid`, unknown `kid`, or JWK fetch failure still return `authenticated: true`), and `AuthProvider` blocks `/privacy`, `/terms`, and `index.tsx` for unauthenticated visitors. |
| **Gemini API integration** | **Fully implemented and verified** (with configuration caveats) | `llm.server.ts` works live (`POST /api/models` succeeded with `gemini-3.5-flash-lite` in 6.9s), but emergency fallback (`:571-591`) emits wrong schema and fabricated citation strings, and telemetry/rate-limits are non-persistent in-memory globals. |
| **Automated empirical benchmark (`eval/`)** | **Simulated / Synthetic** | `eval/evaluate_benchmark.ts:189-294` generates synthetic Gaussian random numbers around hardcoded target means; it does not execute the system against the 50 vignettes. (Disclosed on `/research`, though `LATENCY_STAGES` in `benchmark-data.ts:83-92` presents static numbers). |
| **Vercel deployment** | **Misconfigured / Potentially Broken** | `vercel.json` contains `DANGEROUSLY_DEPLOY_VULNERABLE_TANSTACK_START_XSS="1"` and SPA rewrite `/(.*) -> /index.html` which conflicts with SSR and `/api/*` server routes; `vite build` outputs Nitro `cloudflare-module` preset. |
