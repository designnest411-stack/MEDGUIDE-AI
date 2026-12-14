# MEDGUIDE AI — UI/UX & Product Design Review

**Audit Method:** Direct code & CSS inspection of all 19 routes and components, SSR HTML inspection (`curl` against `http://localhost:8080`), and design-constraint checks.  
**Browser Automation Note:** Live Chrome visual screenshot capture via `chrome_devtools` MCP was **blocked** (`DevToolsActivePort` ENOENT — Chrome remote debugging not running on host). Visual layout issues below are documented directly from JSX/Tailwind/CSS source analysis and SSR output; visual verification in Chrome DevTools remains an open verification item for Phase 2.

---

## 1. Systemic UI/UX & Product Architecture Issues

### 1.1 Auth Wall Blocks Legal Pages & Renders Dead Landing Route
- **Files:** [src/components/auth-provider.tsx](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/components/auth-provider.tsx#L103-L312), [src/routes/__root.tsx](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/routes/__root.tsx#L142-L147), [src/routes/index.tsx](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/routes/index.tsx)
- **Defect:** `AuthProvider` wraps `<Outlet />` globally in `__root.tsx`. When unauthenticated (`!user`), it intercepts **all routes** and renders its own `"Welcome back"` login screen. Consequently:
  1. Clicking **Privacy Policy** (`/privacy`) or **Terms and Conditions** (`/terms`) from the login card loops back to the login card.
  2. `src/routes/index.tsx` (a full 266-line landing/login page) is completely unreachable dead UI.
  3. SSR renders only a spinning loader (`<Loader2 />`) on every route (`body` contains zero content on initial HTML load).

### 1.2 Fragmented 15-Item Sidebar Navigation (Disconnected Clinical Workflow)
- **File:** [src/components/app-sidebar.tsx](file:///c:/Users/vikra/Desktop/Clinical%20Insight%20Engine/src/components/app-sidebar.tsx#L38-L60)
- **Defect:** Users must jump across 15 independent routes (`Dashboard`, `AI Consultation`, `Patient Workspace`, `Agent Pipeline`, `Clinical Timeline`, `Literature`, `Drug Intelligence`, `Chest X-ray`, `Knowledge Graph`, `Case Similarity`, `Explainability`, `Research`, `Report Center`, `Ask MedGuide`, `Settings`) to work through one clinical case.
- **Cross-Module Disconnects:**
  - `/consultation` silently grabs `limit(1)` from global `imaging` across **all** patients (`consultation.tsx:106-109`), rather than scoping to the selected patient.
  - `/graph` and `/cases` auto-seed from the latest consultation independently, rather than opening inside the active case context.
  - `/explainability` requires navigating away from `/consultation` after saving, splitting differential reasoning from its audit trail and confidence radar.
  - `AssistantChat` (`assistant-chat.tsx:132-135`) never passes on-screen `context` to `/api/assistant` even though the API explicitly supports it.

### 1.3 Violations of Documented Design Rules (`README.md:47`)
`README.md` commits to: *"Zero em dashes (Unicode U+2014), purple gradients, pill buttons, or fake metrics"*. Codebase scan revealed:
- **Em dash:** `src/routes/research.tsx:195` (`Scientific Disclosure — Simulated Illustrative Benchmark`).
- **Violet/Purple palette & gradient:** `src/styles.css:116,179,339` (`--agent: #7c3aed / #8b5cf6`, `text-gradient` ending in `#7c3aed`), `src/components/pipeline/circular-agent-flow.tsx:72-77,202-203,227`, `src/routes/pipeline.tsx:399-401`, `src/routes/timeline.tsx:109-110`.
- **Pill-shaped buttons:** `src/components/assistant-widget.tsx:49` (`rounded-full` floating launcher), `src/routes/timeline.tsx:369,387` (`rounded-full` filter buttons).
- **Emojis in clinical UI:** `src/routes/consultation.tsx:317,325,330` and `src/routes/patient.tsx:701,709` (`💊`, `⚠️`, `🫀`) instead of clean Lucide iconography / monospace clinical badges.
- **Simulated/static metrics presented alongside operational UI:** `src/lib/research/benchmark-data.ts:83-92` (`LATENCY_STAGES`), `src/routes/pipeline.tsx:126,131` (claims "Grad-CAM" and "50 curated vignettes").

---

## 2. Page-by-Page Interface Audit

| Route | Strengths | Weaknesses & Specific Defects |
| --- | --- | --- |
| **Login (`auth-provider.tsx` / `index.tsx`)** | Clean 2-column layout, theme toggle, clear Google button. | Duplicate dead login route (`index.tsx`); blurry decorative blobs (`blur-[100px]`); blocks `/privacy` & `/terms`. |
| **`/dashboard`** | Clear stats grid, consultation search + pagination, confidence bar chart, skeleton loaders. | 4 quick-action cards duplicate the 5 stat cards immediately below (visual redundancy, 9 cards before seeing recent consultations!). `evidenceCount` sums across all consults without deduplication. |
| **`/consultation`** | Persistent run store across route changes; collapsible manual override; clean differential cards with Grounded/Reasoning-only badges. | No live streaming text/step progress on page (sends user to `/pipeline` to see agents); hides `cases`, `graph`, `explain`, and `report` tabs that `/api/assistant` claims exist on `/consultation` (`assistant.ts:20`); global `latestImaging` bug; `save()` forgets `patientId`. |
| **`/patient`** | Complete cohort seeding, Cloudinary integration, card grid with search. | Auto-seeds 6 patients silently inside `useEffect` (`patient.tsx:108-117`) without explicit user opt-in if they deleted all records; raw emojis (`💊`, `⚠️`) in summary chips; no pagination on large rosters; patient photos stored unencrypted/public on Cloudinary. |
| **`/pipeline`** | Interactive SVG orbit inspector dialog, standby/live/historical selector. | `CircularAgentFlow` constantly runs `animate-ping` and spinning SVG rings (`14s`, `28s`) even when idle—visual clutter/distraction for clinical software; hardcodes "12 Autonomous" & "Consensus Architecture" even when agents are skipped/unimplemented. |
| **`/timeline`** | Clean vertical timeline with kind filtering and patient selector. | Lexicographical date sort bug (`"Today, 06:30 AM"` vs `"2026-12-07"`); `rounded-full` pill filter buttons; violet badge on imaging events. |
| **`/literature`** | Clean search bar, suggestion chips, `EvidenceItem` cards with T1–T5 badges. | No abstract preview/expand (since backend omits abstracts); Guidelines sidebar shows synthetic search URLs pretending to be retrieved WHO/NICE guidelines; no filter by evidence tier, year, or study type. |
| **`/drugs`** | Clean chip-based medication input + grouped severity cards. | **No allergy input** on `/drugs` standalone page; **no drug-disease / renal / pregnancy context**; silently shows "No documented findings" when RxNav DDI 404s; no autocomplete/RxNorm normalization feedback. |
| **`/imaging`** | Side-by-side layout, heatmap toggle, quality warning banner, saved studies list. | 7x7 blocky grid overlay (`gridTemplateColumns: repeat(7, 1fr)`) with no opacity slider, zoom/pan, or side-by-side original comparison; misleads user about client-only vs cloud Gemini Vision processing. |
| **`/graph`** | Lazy-loads React Flow; color-coded legend; auto-selects from last consult. | Fixed naive grid (`x: col*230, y: row*78`) causes overlapping/tall vertical columns without dagre/elk layout; only explores 24 hardcoded diseases; dark-themed hardcoded node styles (`rgba(14,22,34,0.85)`, `#e6edf6`) clash in Light Mode! |
| **`/cases`** | Clean 2-column comparison cards with match score badges. | Only 24 static cases; standalone search disconnected from active consultation case. |
| **`/explainability`** | Clear supporting/contradicting split, radar chart, agent trace list. | Radar chart mixes unrelated uncalibrated scales (`sourceAgreement` vs `hallucinationRisk` inversion); disconnected from `/consultation` live view. |
| **`/reports`** | Strong structured Clinical Chart view, EHR plain-text copy, QR code, vector PDF export (`report-pdf-generator.ts`), raw markdown toggle. | Left sidebar uses `h-[calc(100vh-140px)]` which can clip/feel cramped on tablet/mobile; Print stylesheet (`styles.css:417-445`) hides `button` and `[role="tablist"]` globally cleanly, but relies on structured parser heuristics. |
| **`/research`** | Transparent simulation disclosure banner, interactive 50-vignette explorer, domain breakdown. | Still contains em-dash (`line 195`); mixes simulated stats (`90.3%`) with static latency table (`14.80s`) in a way that looks empirical at a glance; `993` lines in one route file. |
| **`/assistant`** | Clean split thread sidebar + markdown chat with clickable `[pmid:...]` badges. | Floating `AssistantWidget` uses glowing `rounded-full` pill + `animate-pulse` + `animate-ping` (`assistant-widget.tsx:49-63`), overlapping `ConsultRunIndicator` on mobile bottom-right (`bottom-16` vs `bottom-5`); lacks active case context. |
| **`/settings`** | Clean theme selector (`Clinical Light`, `Obsidian Dark`, `System Sync`), clear account card. | Overclaims *"AES-256 at Rest"* and *"strict compliance with CDS regulations"* (`settings.tsx:252,291`); "Clear All" uses native `confirm()` dialog instead of Radix `AlertDialog` and fails to clear `localStorage` threads. |

---

## 3. Recommended Design Direction: Unified Clinical Research Workbench

1. **Aesthetic & Token Cleanup:**
   - Keep the **IBM Plex Sans / Space Grotesk / IBM Plex Mono** typographic hierarchy and **Clinical Porcelain (Light) / Obsidian Slate (Dark)** surface system (`src/styles.css`).
   - Replace all **violet/purple** accents (`#7c3aed`, `#8b5cf6`, `text-gradient`) with restrained **Medical Slate + Surgical Teal/Cyan** (`#0d9488`, `#0284c7`, `#059669`) and amber/crimson reserved strictly for clinical caution/contraindications.
   - Remove decorative `animate-ping` / `animate-pulse` on static badges, `rounded-full` launcher/filter pills (use crisp `rounded-lg` / `rounded-md` controls), excessive `backdrop-blur` glass stacking, and raw emojis.
2. **Unified Case Workspace Architecture (`/cases/$caseId` or unified `/consultation` Workbench):**
   - Consolidate the fragmented single-case workflow into a **single master-detail Clinical Case Workbench** with synchronized tabs/panes:
     - **Left Rail (Persistent Patient & Case Context):** Demographics, vitals, structured labs, active meds, allergies, attached scan thumbnail.
     - **Main Workspace Tabs:** `1. Clinical Synthesis` | `2. Evidence Inspector (Claim -> Abstract)` | `3. Drug & Allergy Safety` | `4. Imaging & Saliency` | `5. Knowledge Subgraph` | `6. Report & Clinician Review`.
   - Keep standalone utility tools (`/literature`, `/drugs`, `/research`, `/settings`) as quick-access reference tools in a **streamlined 6–7 item sidebar** instead of 15 fragmented entries.
3. **Accessibility & Mobile Fixes:**
   - Replace `confirm()` with accessible `AlertDialog`.
   - Fix React Flow node contrast in Light Mode (`graph.tsx:101-109` currently hardcodes dark `#0e1622` background!).
   - Ensure `AssistantWidget` and `ConsultRunIndicator` never collide on `390px` mobile viewports, and ensure `/privacy` and `/terms` render publicly without authentication.
