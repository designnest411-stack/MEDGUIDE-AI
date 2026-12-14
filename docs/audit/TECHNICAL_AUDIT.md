# MEDGUIDE AI — Technical, Security, Performance & Reliability Audit

**Audit Methodology:** Line-by-line source inspection, static pattern analysis, Vitest suite, `tsc --noEmit`, ESLint, Vite/Nitro production build, `npm audit`, and live dev-server HTTP probing.

---

## 1. Baseline Verification Results (Observed)

| Check | Command | Result | Observed Details |
| --- | --- | --- | --- |
| **Unit Tests** | `npm test` (`vitest run`) | **PASS** (9 files, 55/55 tests, 2.64s) | `tests/cloudinary.test.ts` performs a live external HTTP upload to Cloudinary; `tests/auth-server.test.ts:72-97` asserts an **unsigned fake JWT** must pass `verifyAuthToken`. |
| **Type Check** | `npx tsc --noEmit` | **PASS** (0 errors) | Strict mode enabled (`tsconfig.json`). |
| **Linting** | `npm run lint` (`eslint .`) | **TIMEOUT / HANG** (>48s) | Crawls generated `.tanstack` / `.vercel` / `.wrangler` dirs (not in `ignores` of `eslint.config.js`). |
| **Scoped Lint** | `npx eslint src tests eval` | **FAIL** (exit code 1) | 1 error (`tests/report-parser.test.ts:181` `@typescript-eslint/no-explicit-any`), 7 `react-refresh/only-export-components` warnings (`theme-provider.tsx`, 6 `src/components/ui/*` files). |
| **Prod Build** | `npm run build` (`vite build`) | **PASS** (client 5.79s, ssr 1.89s, nitro 1.42s) | Emits Nitro `cloudflare-module` preset! Client assets include **26.8 MB** `.wasm` (`6.4 MB` gzip), **499.8 kB** main JS (`153.2 kB` gzip), **472.2 kB** Firebase chunk, **455.2 kB** Reports/jsPDF chunk. |
| **Dep Security** | `npm audit --omit=dev` | **12 vulnerabilities** | **1 critical** (`websocket-driver <=0.8.2`), **10 high** (`dompurify`, `zod`, `vite`, `js-yaml`, `re2js`, `@grpc/grpc-js`, `source-map-js`), **1 moderate** (`seroval`). |
| **Dev Server** | `npm run dev` | **PASS** (3.76s startup) | Listens on `http://localhost:8080/` (contrary to `README.md` stating `3000`). |
| **API Probes** | HTTP requests to `:8080` | **Mixed** | `POST /api/consult` (unauth) -> `401`; `POST /api/assistant` (unauth) -> `401`; `GET /api/models` -> `200` (unauth); `POST /api/models` -> `200` (`gemini-3.5-flash-lite`, 6,898 ms, unauth!). |
| **External APIs** | Live HTTP probes | **Mixed** | RxNorm `/rxcui.json` -> `200`; **RxNav `/interaction/list.json` -> `404 Not Found`**; openFDA label -> `200`; PubMed `esearch` -> `200`. |
| **Browser UI Audit** | `browser` subagent | **BLOCKED** | `chrome_devtools` MCP failed: `DevToolsActivePort` ENOENT (Chrome remote debugging not active). SSR HTML verified via HTTP instead. |

---

## 2. Confirmed Security Findings (Severity-Ranked)

### [P0 / Critical] Server-Side JWT Signature Verification Bypass (`src/lib/auth.server.ts`)
- **Location:** [src/lib/auth.server.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/auth.server.ts#L171-L249)
- **Root Cause:**
  1. Line 197: `if (header.kid && globalThis.crypto?.subtle)` — omitting `kid` from a forged JWT header completely skips signature verification.
  2. Line 201: `if (matchingKey)` — supplying an arbitrary `kid` not in Google's JWKS skips signature verification and falls through to `authenticated: true` (line 241).
  3. Lines 235-238: `catch (cryptoErr)` logs a warning and **falls through** to `authenticated: true` (fail-open!).
  4. Line 179: `if (expectedProjectId)` — if `VITE_FIREBASE_PROJECT_ID` / `FIREBASE_PROJECT_ID` is unset in the server environment, `aud` and `iss` are never validated.
  5. `header.alg` is never checked to equal `"RS256"`.
- **Proof in repo:** [tests/auth-server.test.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/tests/auth-server.test.ts#L72-L97) passes a forged token with `"fake-sig"` and no `kid`, asserting `expect(res.authenticated).toBe(true)`.
- **Impact:** Any attacker knowing or guessing the Firebase project ID can forge an unsigned JWT for any `uid` and bypass authentication on `/api/consult` and `/api/assistant`.

### [P0 / Critical] Unauthenticated Server Functions & API Endpoints
- **`analyzeXray`** ([src/lib/imaging/imaging.functions.ts:27](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/imaging/imaging.functions.ts#L27)): `createServerFn` has **no auth check**, **no rate limiting**, and **no base64 payload size cap**. Any unauthenticated caller can invoke Gemini Vision API at the owner's quota/cost.
- **`uploadAssetServerFn`** ([src/lib/cloudinary.functions.ts:16](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/cloudinary.functions.ts#L16)): `createServerFn` has **no auth check**, **no MIME/size validation**, and accepts arbitrary `dataUrl` strings (SSRF/abuse vector if `CLOUDINARY_API_KEY`/`SECRET` or unsigned preset is set).
- **`searchLiterature` & `checkDrugs`** ([src/lib/medical/medical.functions.ts:4,34](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/medical/medical.functions.ts#L4)): Unauthenticated and unthrottled server functions can be abused as an open proxy to NCBI E-utilities / openFDA / RxNav, risking IP bans from NCBI.
- **`POST /api/models` & `GET /api/models`** ([src/routes/api/models.ts:7-83](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/routes/api/models.ts#L7)): `POST` lets any unauthenticated user run Gemini prompts (`body.testPrompt`) against the server's `GEMINI_API_KEY` (only IP-rate-limited at 20 req/min); `GET` exposes internal model error strings and telemetry unauthenticated.

### [P0 / High] Vulnerable TanStack Start XSS Build Flag & Misconfigured `vercel.json`
- **Location:** [vercel.json](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/vercel.json#L4-L25)
- **Findings:**
  1. Line 6 sets `"DANGEROUSLY_DEPLOY_VULNERABLE_TANSTACK_START_XSS": "1"`, disabling TanStack Start's XSS safety guard during build.
  2. Lines 20-24 rewrite all routes (`/(.*)`) to `/index.html`, which breaks SSR and `/api/*` server endpoints on Vercel deployments unless handled ahead of rewrites, while `vite build` builds for Nitro `cloudflare-module`.

### [P1 / High] Prompt Injection & Unbounded External Text Injection
- **Location:** [src/lib/agents/orchestrator.server.ts](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/agents/orchestrator.server.ts#L52-L60), [src/routes/api/assistant.ts:114](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/routes/api/assistant.ts#L114)
- **Findings:** Untrusted external article titles/journal names/snippets from PubMed/Europe PMC/openFDA and user-supplied `body.context` / `patient` fields are interpolated directly into LLM prompts without delimiter isolation or prompt-injection sanitization. `body.context` in `/api/assistant` is appended straight into `system` instruction (`assistant.ts:114`)!

### [P1 / Medium-High] Client-Side Rate Limit & Cache Volatility + IP Spoofing
- **Location:** [src/lib/rate-limit.server.ts:47-52](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/rate-limit.server.ts#L47)
- **Findings:** Trusts `cf-connecting-ip` / `x-forwarded-for` headers blindly (trivial header spoofing when not behind Cloudflare/Vercel edge normalization). In-memory `Map` resets on every serverless cold start and does not share state across instances.

### [P1 / Medium] Data Deletion & Privacy Inconsistencies
- **`wipeAll()` batch overflow & incomplete wipe** ([src/lib/db.ts:193-204](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/db.ts#L193)): Single `writeBatch` fails above 500 documents; does not delete `localStorage` (`medguide.assistant.threads.v1`), nor Cloudinary remote assets (`publicId` is orphaned).
- **Contradictory Privacy Disclosures** ([src/routes/privacy.tsx:104-109](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/routes/privacy.tsx#L104)): Claims radiography runs purely in-browser *"without sending raw image tensors to external vision APIs"*, whereas `analyzeXray` sends the base64 radiograph directly to Google Gemini Vision. Also claims Google AI Studio has *"zero model training on customer data"*, whereas Google's Gemini API **Free Tier** terms explicitly permit Google to use inputs/outputs to improve products and train models.

### [P2 / Medium] Dependency Vulnerabilities & Security Headers
- `npm audit --omit=dev` flags 12 vulnerabilities (notably `dompurify <=3.4.18` XSS bypasses, `zod <4.6.6` DoS, `websocket-driver` DoS, `@grpc/grpc-js` cert check).
- Missing CSP, HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy` headers in `vercel.json` / `server.ts`.

---

## 3. Confirmed Bugs & Technical Debt

| ID | Bug / Defect | Location | Impact |
| --- | --- | --- | --- |
| **B1** | Discontinued RxNav DDI endpoint (`/REST/interaction/list.json`) returns HTTP 404 | [src/lib/medical/apis.server.ts:141-183](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/medical/apis.server.ts#L141) | Drug-drug interaction checks silently return `[]` everywhere (`/consultation` and `/drugs`), risking false reassurance. |
| **B2** | `AuthProvider` blocks `/privacy`, `/terms`, and renders dead `index.tsx` unreachable | [src/components/auth-provider.tsx:111-310](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/components/auth-provider.tsx#L111), [src/routes/index.tsx](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/routes/index.tsx) | Unauthenticated users clicking Privacy/Terms links from login are looped back to login; SSR renders only a spinner (`<Loader2 />`) on every route. |
| **B3** | `ImageNet` DenseNet-121 + luminance fallback masquerading as chest X-ray saliency | [src/lib/imaging/xray.ts:10-184](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/imaging/xray.ts#L10) | Loads a 33MB general-object DenseNet-121 (not radiology weights), computes `mean(|logits|)` over 1000 ImageNet classes, and silently falls back to 7x7 raw luminance while reporting `"DenseNet-121 (ONNX Model Zoo) : occlusion saliency"`. |
| **B4** | Orchestrator ignores `plan.agents`, skips `research` agent, and executes sequentially | [src/lib/agents/orchestrator.server.ts:151-568](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/agents/orchestrator.server.ts#L151) | Only 11/12 agents ever trace; Planner's agent selection is dead data; `fda.evidence` is pushed after `emit("partial", "evidence")` (`:247`). |
| **B5** | `CircularAgentFlow` comments/UI mismatch & unused/stale references | [src/components/pipeline/circular-agent-flow.tsx:143,405](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/components/pipeline/circular-agent-flow.tsx#L143) | Comments say "11 items"; `AGENT_ENGINE_SPECS` (`pipeline.tsx:125,131`) claims "DenseNet-121 chest radiograph classifier with Grad-CAM" and "50 curated vignettes" (actually 24 in `CASE_LIBRARY`). |
| **B6** | `timeline.tsx` date format mismatch between seed data and UI/Firestore query | [src/lib/clinical-seed-data.ts:44](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/clinical-seed-data.ts#L44), [src/routes/timeline.tsx:146-148](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/routes/timeline.tsx#L146) | Seeded timeline events use human strings (`"Today, 06:30 AM"`, `"4 days ago"`, `"3 months ago"`) while new events use ISO `YYYY-MM-DD`; `orderBy("date", "desc")` sorts lexicographically (`"Today..." > "4 days..." > "2026-..."`), scrambling chronology! |
| **B7** | `npm run lint` hangs indefinitely on generated folders | [eslint.config.js:9](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/eslint.config.js#L9) | `ignores` omits `.tanstack`, `.vercel`, `.wrangler`; `tests/report-parser.test.ts:181` has an ESLint error (`no-explicit-any`). |
| **B8** | `consultation.tsx` `save()` omits `patientId` when saving `ConsultationRecord` | [src/routes/consultation.tsx:184-188](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/routes/consultation.tsx#L184) | `ConsultationRecord` schema defines `patientId?: string`, yet `save()` does not persist `selectedPatient` as `patientId`, breaking patient-level consultation linkage. |
| **B9** | `Consultation.tsx` attaches `latestImaging` automatically across ALL patients | [src/routes/consultation.tsx:106-109,162](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/routes/consultation.tsx#L106) | Any consultation silently attaches the user's most recent uploaded X-ray (`limit(1)` globally, not filtered by `patientId`), leaking imaging from Patient A into Patient B's consult! |
| **B10** | `AssistantWidget` & `AssistantChat` never pass `context` to `/api/assistant` | [src/components/assistant-chat.tsx:132-135](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/components/assistant-chat.tsx#L132) | `/api/assistant` accepts `context` (`assistant.ts:8,114`), but the client only sends `page` and `messages`, so the copilot has zero awareness of the open consultation/patient. |
| **B11** | `callLlm` emergency fallback returns incompatible JSON schema & fake citation | [src/lib/ai/llm.server.ts:570-591](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/ai/llm.server.ts#L570) | Emits `confidence: "Medium"` and `evidence: "Primary clinical guidelines (UpToDate / NICE)..."` instead of `likelihood`, `supporting`, `against`, `nextSteps`, `citations`. |
| **B12** | Unbounded in-memory `pubmedCache` and `clients` maps | [src/lib/medical/apis.server.ts:12](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/lib/medical/apis.server.ts#L12) | `pubmedCache` has TTL check on read only, no max size or eviction; unbounded growth in long-lived Node servers. |
| **B13** | `README.md` port & script inaccuracies | [README.md:91,126-131](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/README.md#L91) | Claims `localhost:3000` (actual dev server runs on `:8080`) and omits `test` and `eval` scripts. |

---

## 4. Performance & Bundle Bottlenecks

1. **Sequential Consultation Pipeline:** `orchestrator.server.ts` awaits PubMed queries (3x sequential), Europe PMC queries (2x sequential), Trials, WHO, RxNav (3-6 lookups + 404), FDA labels (up to 3 sequential), then 4 sequential LLM JSON calls + 1 LLM markdown call. Total latency is sum of all network RTTs rather than max of parallel branches.
2. **Oversized Client Assets:** `onnxruntime-web` emits a **26.8 MB** `.wasm` file (`6.4 MB` gzip), plus a 33 MB remote DenseNet-121 ONNX download on first `/imaging` use. `reports` chunk pulls `jspdf` + `html2canvas` + `canvg` (455 kB + 199 kB). `firebase` + `@firebase/firestore` client SDK is 472 kB+.
3. **No Streaming UI for Differentials/Report:** `/api/consult` streams NDJSON per-agent events, but `clinical-reasoning` and `report` wait for full 3500-6000 token LLM generation before emitting a single `partial` event.
4. **Main-Thread Saliency Blocking:** `computeSaliency` runs 50 synchronous-await ONNX runs (`7x7 + 1`) on the main UI thread without a Web Worker or `requestIdleCallback` yielding.
