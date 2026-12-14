# MEDGUIDE AI — Medical Safety, Evidence, Drug, Imaging & Privacy Review

**Scope:** Clinical safety posture across evidence retrieval, pharmacovigilance, chest X-ray inference, knowledge graph provenance, uncertainty/abstention, and patient data privacy.

---

## 1. Evidence Grounding & RAG Safety Risks

1. **Title-Only Evidence Context (`apis.server.ts:50-68`):**
   - `searchPubMed` calls `esummary.fcgi`, which returns titles, authors, journal names, and publication dates—**no abstracts**!
   - `searchEuropePmc` calls `resultType=lite`, which returns journal name and `pubType`—again **no abstracts**!
   - Consequence: `clinical-reasoning` (`orchestrator.server.ts:301`) sees only paper titles and pretends to ground diagnostic reasoning in them. Claim-source entailment is impossible without abstracts or full-text excerpts.
2. **Inflated Guideline Search URLs (`apis.server.ts:185-197, 441-450`):**
   - `whoGuidelines` and `specialtyGuidelines` generate search URLs (e.g. `https://www.who.int/publications/who-guidelines?q=...`) rather than retrieving actual guideline documents, yet `gradeEvidence` awards them **Tier 1 (`Guideline`)** and `filterRelevant` assigns score `99`.
   - Consequence: Confidence scoring (`retrievalQuality` in `orchestrator.server.ts:477-481`) artificially inflates even if zero actual clinical text was retrieved from WHO/NICE/ESC.
3. **No Retraction or Correction Filtering:**
   - Neither `searchPubMed` nor `searchEuropePmc` filters out `Retracted Publication` or `Erratum` records.
4. **Silent Synthetic Fallback (`orchestrator.server.ts:317-343` & `llm.server.ts:570-591`):**
   - When LLM reasoning fails or returns empty, `orchestrator.server.ts` fabricates `"Clinical presentation is consistent with diagnostic criteria for..."` and blindly binds `result.evidence.slice(0,3)` as `citations`, setting `grounded: true`!
   - Safety requirement: When LLM or retrieval fails, the system **must abstain explicitly** rather than inventing pseudo-grounded differentials.
5. **Unverified Citations in `reportMarkdown` (`orchestrator.server.ts:527-566`):**
   - `report` runs *after* `safety`, so `safety` never checks whether `reportMarkdown` introduces ghost PMIDs or unsupported treatment claims.

---

## 2. Drug Intelligence & Pharmacovigilance Gaps

1. **Discontinued RxNav DDI API (`apis.server.ts:141-183`):**
   - Verified live on 2026-12-07: `GET https://rxnav.nlm.nih.gov/REST/interaction/list.json?rxcuis=11289+1191` returns **HTTP 404 Not Found** (NLM retired it Jan 2, 2024).
   - `safeJson` silently catches the 404 and returns `[]`.
   - **Critical Hazard:** On `/drugs` and `/consultation`, entering known hazardous pairs (e.g., Warfarin + Aspirin, or Metformin + contrast, or Linezolid + SSRI) yields **zero interaction alerts** from RxNav, creating dangerous false reassurance.
2. **Blind 420-Char Truncation on openFDA Labels (`apis.server.ts:102-113`):**
   - `searchFdaLabel` runs `(s?.[0] ?? "").replace(/\s+/g, " ").slice(0, 420)`, cutting off boxed warnings, renal dosing thresholds, and interaction tables mid-sentence.
   - Only queries `limit=1` and concatenates generic/brand query without RxNorm active-ingredient normalization (fails on combination drugs like `co-amoxiclav`, `sacubitril/valsartan`, or international brand names).
3. **Allergy Cross-Reactivity Coverage (`allergy.ts`):**
   - Deterministic `ALLERGY_CLASSES` (`allergy.ts:22-108`) works well for 8 core classes (penicillins, sulfonamides, macrolides, NSAIDs, fluoroquinolones, tetracyclines, ACE inhibitors, iodinated contrast) and handles `NKDA`/`NKA` negations.
   - Gaps: Missing opioid allergies, local anesthetics, anticonvulsants (phenytoin/carbamazepine aromatic cross-reactivity), glycopeptides, and allergen-to-ingredient mapping (e.g., patient records `"Augmentin"` allergy -> `parseAllergies` does not map `"Augmentin"` to amoxicillin/clavulanate!).
4. **Missing Coverage & Uncertainty Distinction:**
   - The UI must explicitly separate: *(a) Documented SPL/Allergy Warning*, *(b) Potential Interaction Requiring Review*, *(c) Not Found in Free SPL Index (Not Proof of Safety)*, and *(d) Source Unavailable*.

---

## 3. Chest X-Ray Imaging Safety & Validity Risks

1. **False "Local-Only / Zero Cloud Pixel Transmission" Claim:**
   - `src/routes/privacy.tsx:105-108`, `src/lib/research/benchmark-data.ts:118`, and `src/routes/research.tsx:978-984` explicitly state that chest radiograph inference executes locally without sending raw image data to external vision APIs.
   - **Actual behavior (`src/lib/imaging/imaging.functions.ts:27-74`):** `analyzeXray` sends the full base64-encoded radiograph to **Google Gemini Vision API** in the cloud!
2. **Invalid Saliency Model (`src/lib/imaging/xray.ts`):**
   - `DENSENET_URL` (`xray.ts:10-11`) points to `onnx/models/.../densenet-12.onnx` — an **ImageNet-1K** natural-image classifier, NOT a radiology-trained CheXNet / TorchXRayVision model!
   - Preprocessing (`toTensorData`) applies RGB ImageNet normalization (`mean=[0.485,0.456,0.406]`) rather than radiology grayscale windowing.
   - Saliency computes `mean(|logits|)` over 1000 ImageNet classes under 7x7 grid occlusion.
   - On 12s timeout or network block (`:176-183`), `computeContrastSaliency` computes raw 7x7 pixel brightness averages and **still reports `modelName: "DenseNet-121 (ONNX Model Zoo) : occlusion saliency"`**!
   - **Clinical Hazard:** Displaying bright pixel regions (e.g., white bone/diaphragm/subcutaneous fat) under a DenseNet-121 label misleads students and clinicians into thinking a deep learning radiology model localized pathology.
3. **Uncalibrated VLM Probabilities & Missing OOD Rejection Guarantees:**
   - Prompting Gemini Vision for "calibrated probabilities between 0 and 1" yields uncalibrated heuristic numbers; there is no pixel-space OOD / radiograph-gate check before cloud upload.

---

## 4. Knowledge Graph & Uncertainty Handling

1. **Static Unprovenanced KG (`src/lib/medical/graph.ts`):**
   - 24 hardcoded diseases with zero source citations, last-verified dates, or evidence grades.
   - `matchDiseases` (`:960`) returns the first 3 diseases (`CAP`, `ACS`, `HFrEF`) even when `score === 0` (no match at all!).
2. **Confidence Calibration (`orchestrator.server.ts:467-525`):**
   - Positively separates "Insufficient evidence" when `evidenceCount < 3`, and avoids showing disease probability percentages.
   - Weakness: `sourceAgreement` and `guidelineAgreement` measure LLM-generated list lengths rather than real evidence support; a single fabricated search-URL `"Guideline"` boosts `retrievalQuality` and `guidelineAgreement`.

---

## 5. Privacy, Data Governance & Regulatory Posture

1. **External Data Transmission Reality:**
   - Text consultation inputs (`question`, `patient` history/meds/allergies/vitals/labs), assistant chats, and uploaded chest X-rays (`analyzeXray`) are transmitted to Google AI Studio (`generativelanguage.googleapis.com`).
   - Under Google AI Studio **Free Tier** terms ([ai.google.dev/gemini-api/docs](https://ai.google.dev/gemini-api/docs)), inputs/outputs may be used by Google to improve products and train models. Therefore, `privacy.tsx:189-190` claiming *"zero model training on customer data"* is **incorrect** for a Free Tier API key!
2. **Cloudinary Unmasked Asset Exposure (`patient.tsx`, `imaging.tsx`):**
   - Direct unsigned uploads to Cloudinary store images at public `res.cloudinary.com` URLs without signed URL expiry or access control.
3. **Incomplete Data Wipe (`db.ts:193-204`):**
   - `wipeAll()` omits `localStorage` threads and Cloudinary assets, and crashes above 500 Firestore documents.
4. **Regulatory Framing:**
   - Current copy in `settings.tsx:291` (*"operates in strict compliance with clinical decision support (CDS) regulations"*) overclaims compliance. As an academic B.Tech prototype, it must state clearly: **Educational & Research Prototype Only — Not Clinically Validated, Not HIPAA/DPDP/FDA/CDSCO Certified, Never Input Real Identifiable PHI.**
