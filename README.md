# MEDGUIDE AI : Clinical Insight Engine

MEDGUIDE AI is an **educational and pre-clinical research clinical decision support (CDSS) prototype** designed for medical students and healthcare researchers. It combines an adaptive multi-agent clinical DAG, hybrid biomedical literature retrieval (PubMed `efetch` + Europe PMC + ClinicalTrials.gov), medication reconciliation (RxNorm + DailyMed + openFDA), pre-flight chest radiograph quality/OOD gating, and a provenance-tagged clinical knowledge graph into a unified case workbench.

> **Research Prototype Notice:** MEDGUIDE AI is NOT a clinically validated autonomous diagnostic system and is NOT HIPAA, DPDP, FDA, or CE certified. Never input real identifiable protected health information (PHI).

---

## Key Capabilities

- **Adaptive Parallel Clinical DAG**: Routes requests across parallel hybrid retrieval, pharmacovigilance, and provenance knowledge graph branches, runs Zod-validated clinical synthesis (with `thinkingConfig` and abstention on missing evidence), and audits outputs through an independent citation-entailment verifier plus deterministic explainability, confidence calibration, and report builder.
- **Hybrid Medical Evidence Engine**: Retrieves full PubMed abstracts (`efetch.fcgi` XML) and Europe PMC open-access text (`resultType=core`), expands clinical abbreviations (e.g., CAP, ACS, DKA, HFrEF), excludes retracted records, and reranks via Reciprocal Rank Fusion (RRF) without inflating external search portal URLs.
- **Pharmacovigilance & Medication Reconciliation**: Normalizes drugs via NIH RxNorm (`RxCUI`, active ingredients, EPC classes) and DailyMed SPLs, screens openFDA labels for boxed warnings and cross-mentioned interactions, detects duplicate active ingredients and allergy/renal/hepatic/pregnancy hazards, and explicitly reports 5-state evidence coverage (acknowledging that NLM discontinued RxNav DDI endpoints in January 2024).
- **Radiograph QC & Interactive Viewer**: Performs client-side Pre-Flight Out-of-Distribution (OOD) & monochrome quality checks (`assessRadiographPixels`), supports optional local TorchXRayVision-scaled ONNX Web Worker localization (`VITE_CXR_ONNX_MODEL_URL`), and requires explicit PHI de-identification consent before opt-in Gemini Vision review (uncalibrated heuristic scores).
- **Provenance Clinical Knowledge Graph**: Maps 24 curated clinical conditions with MeSH IDs, ICD-10 codes, guideline sources, verification dates, zero-score abstention (`[]` on unrelated queries), and dynamic retrieved-evidence linking.
- **Unified Case Workbench & Security**: Consolidates patient intake, synthesis, evidence audit, drug safety, graph/case comparison, deterministic PDF/Markdown reports, and human-in-the-loop clinician attestation with Firebase Authentication, server-side RS256 token verification, sliding-window rate limits, and strict Firestore per-user rules.

---

## Pre-Launch & Custom Domain Configuration

### 1. Custom Domain DNS Setup

When deploying to production (e.g. Vercel), configure the following DNS records on your domain registrar:

- **Apex Domain (`medguide.ai`)**:
  - Type: `A`
  - Name: `@`
  - Value: `76.76.21.21`
- **Application Subdomain (`app.medguide.ai`)**:
  - Type: `CNAME`
  - Name: `app`
  - Value: `cname.vercel-dns.com`

### 2. Firebase Authentication Authorized Domains

To ensure Google Sign-In succeeds from your custom domain:

1. Open the [Firebase Console](https://console.firebase.google.com/).
2. Navigate to **Authentication** > **Settings** > **Authorized domains**.
3. Add `medguide.ai` and `app.medguide.ai` to the allowlist.

### 3. Pre-Launch Verification Checklist

- [x] Custom Domain & SSL routing documented and configured
- [x] Vector SVG medical CAD favicon created at `/favicon.svg` and linked in `__root.tsx`
- [x] Zero "Made with AI" tags or watermarks anywhere in code or bundles
- [x] Privacy Policy page active at `/privacy`
- [x] Terms and Conditions page active at `/terms`
- [x] Zero em dashes (Unicode U+2014), purple gradients, pill buttons, or fake metrics

---

## Local Development Setup

### 1. Prerequisites

- **Node.js**: v20+ recommended
- **npm** or **bun**

### 2. Installation

```bash
git clone <repository-url>
cd <repository-directory>
npm install
```

### 3. Environment Variables

Copy `.env.example` to `.env` and fill in your keys:

```bash
cp .env.example .env
```

| Variable                            | Description                                           |
| ----------------------------------- | ----------------------------------------------------- |
| `GEMINI_API_KEY`                    | Google AI Studio API Key (Server-only)                |
| `VITE_FIREBASE_API_KEY`             | Firebase Web API Key                                  |
| `VITE_FIREBASE_AUTH_DOMAIN`         | Firebase Auth Domain (e.g. `project.firebaseapp.com`) |
| `VITE_FIREBASE_PROJECT_ID`          | Firebase Project ID                                   |
| `VITE_FIREBASE_STORAGE_BUCKET`      | Firebase Storage Bucket                               |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase Messaging Sender ID                          |
| `VITE_FIREBASE_APP_ID`              | Firebase Web App ID                                   |
| `VITE_FIREBASE_MEASUREMENT_ID`      | Firebase Analytics Measurement ID                     |
| `VITE_CXR_ONNX_MODEL_URL`           | Optional local/CORS-safe Chest X-Ray ONNX model URL   |

### 4. Start Development Server

```bash
npm run dev
```

Open [http://localhost:8080](http://localhost:8080) in your browser.

---

## Firebase Setup

1. **Authentication**: In your Firebase Console, enable **Google** under **Authentication -> Sign-in method**.
2. **Firestore Security Rules**: Deploy the rules in `firestore.rules` or paste them into the Firestore **Rules** tab:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

---

## Deploying to Vercel

1. Push your repository to **GitHub**.
2. Import the repository in **[Vercel](https://vercel.com/)**.
3. In **Project Settings -> Environment Variables**, add your `GEMINI_API_KEY` and `VITE_FIREBASE_*` variables.
4. Click **Deploy**. Vercel will automatically build and deploy the production application.

---

## Available Scripts

- `npm run dev` : Starts the local Vite development server (port 8080)
- `npm run build` : Builds the production bundle
- `npm run preview` : Locally previews the production build
- `npm run test` : Runs the Vitest unit and security test suite
- `npm run lint` : Runs ESLint code quality checks
- `npm run format` : Formats all files with Prettier
- `npm run eval` : Runs the evaluation harness + deterministic 50-vignette verification (`eval/evaluate_benchmark.ts`)
- `npm run eval:live` : Runs optional live end-to-end DAG evaluation against configured Gemini & biomedical APIs (`--limit=5`)
