# MEDGUIDE AI — Deep Research Report

**Scope:** Peer-reviewed literature, official biomedical API documentation, regulatory guidance, and open-source benchmarks verified during Phase C.  
**Note:** Peer-reviewed evidence, preprints, official technical documentation, and regulatory guidance are explicitly distinguished below. No citations, metrics, or URLs are fabricated.

---

## 1. Clinical Decision-Support Systems (CDSS) & Medical AI Evaluation

### 1.1 DECIDE-AI Reporting Guideline (Peer-Reviewed)
- **Source Title:** *DECIDE-AI: new reporting guidelines to bridge the development-to-implementation gap in clinical artificial intelligence* (Vasey et al., *BMJ* 2022;377:e070904)
- **Direct URL:** https://www.bmj.com/content/377/bmj-2022-070904
- **Publication Date:** May 2022
- **Main Research Finding:** Establishes a 17-item + 10-generic-item reporting standard for early-stage, small-scale live clinical evaluation of AI decision-support systems, emphasizing human-AI interaction, workflow integration, safety errors, and human factors before large RCTs.
- **Relevance to MEDGUIDE AI:** MEDGUIDE AI currently has zero human-in-the-loop review logging or clinician override/agreement tracking.
- **Feasibility & Cost:** High feasibility; zero infrastructure cost (schema additions in Firestore + clinician review UI).
- **Expected Benefit & Limitations:** Enables structured academic evaluation of clinician-AI concordance; following a reporting checklist does not itself constitute clinical validation or regulatory clearance.

### 1.2 TRIPOD+AI Statement (Peer-Reviewed)
- **Source Title:** *TRIPOD+AI statement: updated guidance for reporting clinical prediction models that use regression or machine learning methods* (Collins et al., *BMJ* 2024;385:e078378)
- **Direct URL:** https://www.bmj.com/content/385/bmj-e078378
- **Publication Date:** April 2024
- **Main Research Finding:** Provides a 27-item checklist for transparent reporting of ML clinical prediction models, requiring calibration metrics, subgroup fairness reporting, missing-data handling, and explicit model limitations.
- **Relevance to MEDGUIDE AI:** Directly condemns uncalibrated LLM likelihood percentages and ad-hoc confidence formulas; guides our benchmark & imaging calibration plan.
- **Feasibility & Cost:** High feasibility; zero external cost.
- **Expected Benefit & Limitations:** Elevates B.Tech thesis rigor to peer-reviewable reporting standards.

### 1.3 FDA Clinical Decision Support Software Guidance (Regulatory Guidance)
- **Source Title:** *Clinical Decision Support Software — Guidance for Industry and Food and Drug Administration Staff* (U.S. FDA)
- **Direct URL:** https://www.fda.gov/regulatory-information/search-fda-guidance-documents/clinical-decision-support-software
- **Publication Date:** September 2022 (ongoing updates)
- **Main Research Finding:** Under the 21st Century Cures Act, Non-Device CDS must satisfy 4 criteria simultaneously, notably Criterion 4: the software must enable the healthcare professional to **independently review the basis** for recommendations so they do not rely primarily on it, and must **not** acquire/process/analyze medical images or signals (which triggers SaMD device classification).
- **Relevance to MEDGUIDE AI:** The imaging analysis module processes radiographs (which would fall outside Non-Device CDS exemption if deployed clinically), reinforcing that MEDGUIDE AI must be framed strictly as an **educational & research prototype**, and its clinical text module must provide transparent primary-source basis (abstract excerpts, exact label sections) for every claim.

### 1.4 WHO & ICMR Ethical AI Guidance (International & National Guidance)
- **Source Titles:**
  - *Ethics and governance of artificial intelligence for health: Guidance on large multi-modal models* (WHO, Jan 2024) — https://www.who.int/
  - *Ethical Guidelines for Application of Artificial Intelligence in Biomedical Research and Healthcare* (ICMR, 2023) — https://www.icmr.gov.in/
- **Main Findings:** Both highlight automation bias, hallucination risk, demographic representation bias (high-income training data applied to LMIC settings), accountability, and mandatory independent auditing.
- **Relevance & Limitations:** Adopting these principles improves transparency and safety UX for an Indian academic prototype (PCCOE Pune), but self-assessment does not establish legal or regulatory compliance.

---

## 2. Agentic AI & Multi-Agent vs. Single-Agent Trade-Offs

### 2.1 Anthropic — Building Effective Agents (Engineering Guidance / Documentation)
- **Source Title:** *Building Effective Agents* (Anthropic Research / Engineering Blog)
- **Direct URL:** https://www.anthropic.com/research/building-effective-agents
- **Main Finding:** Recommends starting with the simplest composable workflow (augmented LLM, prompt chaining, routing, parallelization, orchestrator-workers, evaluator-optimizer) rather than complex autonomous agent swarms. Multi-agent handoffs increase latency, token cost (5x–15x), and lossy context distortion unless tasks genuinely require parallel breadth or strict context isolation.
- **Relevance to MEDGUIDE AI:** MEDGUIDE AI currently chains 11 sequential steps (5 LLM calls) even when trivial or deterministic tasks suffice. Replacing fixed 12-agent theater with an adaptive, parallelized DAG + independent verifier directly cuts latency and failure modes.

### 2.2 MDAgents (Peer-Reviewed Conference Paper — NeurIPS 2024 Oral / Preprint arXiv:2404.15155)
- **Source Title:** *MDAgents: An Adaptive Collaboration of LLMs for Medical Decision-Making* (Kim et al., April 2024 / NeurIPS 2024)
- **Direct URL:** https://arxiv.org/abs/2404.15155
- **Main Finding:** Complexity-aware routing—sending simple queries to a solo agent and complex multi-system cases to a moderated multi-disciplinary team with external RAG—improved accuracy by up to 11.8% on clinical benchmarks while avoiding unnecessary multi-agent token overhead on simple cases.
- **Relevance to MEDGUIDE AI:** Directly validates replacing MEDGUIDE's broken `Planner` (whose `agents` list is ignored) with true complexity-based adaptive routing + a strict verifier/moderator gate.

---

## 3. Medical Retrieval-Augmented Generation (RAG)

### 3.1 MIRAGE & MedRAG (Preprint / Benchmark Toolkit — arXiv:2402.13178)
- **Source Title:** *Benchmarking Retrieval-Augmented Generation for Medicine* (Xiong et al., Feb 2024)
- **Direct URLs:** https://arxiv.org/abs/2402.13178 | https://github.com/gzxiong/MIRAGE
- **Main Finding:** Evaluated 7,663 questions across MedQA, MedMCQA, PubMedQA, MMLU-Med, and BioASQ under zero-shot, question-only retrieval. Combining diverse corpora (PubMed + textbooks + StatPearls) with hybrid sparse+dense retrieval (BM25 + MedCPT via Reciprocal Rank Fusion) improved LLM accuracy up to 18% over CoT, while exposing "lost-in-the-middle" degradation.
- **Relevance to MEDGUIDE AI:** MEDGUIDE currently fetches only PubMed **titles/journal snippets** (`esummary`, no abstracts!), uses zero query normalization/MeSH expansion, and performs no RRF or reranking.
- **Feasibility & Cost:** PubMed `efetch` (XML abstracts), Europe PMC `resultType=core` (full abstracts + OA full text), and Reciprocal Rank Fusion + lexical/BM25 reranking can all run in TypeScript at **zero cost**.

### 3.2 PubMed E-Utilities, PMC BioC, Europe PMC, ClinicalTrials.gov v2 (Official Documentation)
- **URLs:**
  - PubMed Help / E-Utilities: https://pubmed.ncbi.nlm.nih.gov/help/ (3 req/s without key; **10 req/s** with free NCBI API key + `tool` & `email` params).
  - Europe PMC: https://europepmc.org/ (`resultType=core` returns full abstracts, MeSH, citation counts, open-access flags, and **retractions/errata** metadata; free, no key).
  - PMC BioC REST API: https://www.ncbi.nlm.nih.gov/research/bionlp/RESTful/pmcoa.html (free sentence/section-segmented JSON/XML for PMC Open Access full text, ideal for passage-level citation entailment).
  - ClinicalTrials.gov v2 API: https://clinicaltrials.gov/data-api/api (free, no key).
- **Retraction Detection Note:** PubMed `esummary`/`efetch` (`PublicationType` includes `Retracted Publication` / `Retraction of Publication`) and Europe PMC (`isOpenAccess`, `pubTypeList`, Crossref/Retraction status) allow automated filtering/flagging of retracted studies!

---

## 4. Drug Intelligence & Pharmacovigilance

### 4.1 RxNav DDI Discontinuation (Official NLM Notice)
- **Source Title:** *RxNav & Drug-Drug Interaction API FAQ* (NIH / NLM LHNCBC)
- **Direct URLs:** https://lhncbc.nlm.nih.gov/RxNav/ | https://lhncbc.nlm.nih.gov/RxNav/information/FAQs.html
- **Update Date:** Discontinued **January 2, 2024**
- **Main Finding:** NLM retired all RxNav Drug-Drug Interaction endpoints (`/REST/interaction/*`), which previously relied on ONCHigh and DrugBank. RxNorm (`/rxcui.json`, `/approximateTerm.json`, `/related.json`, `/rxclass`) remains active for **normalization, ingredients, and drug classes**, NOT pairwise interactions.
- **Relevance to MEDGUIDE AI:** **Critical Finding** — `apis.server.ts:161` hits the retired endpoint and gets HTTP 404.

### 4.2 DailyMed & openFDA Drug Labeling (Official NLM / FDA Docs)
- **Direct URLs:**
  - DailyMed Web Services v2: https://dailymed.nlm.nih.gov/dailymed/app-support-web-services.cfm (`/spls.json?rxcui=...`, `/spls/{setid}.xml`)
  - openFDA Drug Label API: https://open.fda.gov/apis/drug/label/ (free, optional free API key raises 240 req/min / 1,000 req/day to 120,000 req/day)
- **Main Finding & Limitations:** Neither openFDA nor DailyMed provides a structured pairwise DDI matrix; they provide **official FDA Structured Product Labeling (SPL)** text sections (`drug_interactions`, `contraindications`, `boxed_warning`, `pregnancy_or_breast_feeding`, `use_in_specific_populations`, `renal_impairment`, `effective_time`). Free open-source DDI datasets (e.g., ONCHigh static list, TWOSIDES/OffSIDES academic datasets, or SPL cross-mention parsing via RxNorm ingredient normalization) have **partial coverage** compared to commercial DrugBank/FDB/Lexicomp licenses. Therefore, the UI **must explicitly distinguish** documented SPL warnings vs. unverified/unknown coverage and never claim safety when no interaction is found.

---

## 5. Biomedical Imaging (Chest X-Ray)

### 5.1 TorchXRayVision & CheXNet (Peer-Reviewed / Open-Source Library)
- **Direct URL:** https://github.com/mlmed/torchxrayvision (Apache 2.0 code; model weights vary by training dataset license)
- **Main Finding:** TorchXRayVision (Cohen et al.) provides DenseNet-121 models trained specifically on chest radiographs (NIH ChestX-ray14, CheXpert, MIMIC-CXR, PadChest, RSNA) with exact preprocessing (`[-1024, 1024]` Hounsfield-scaled intensity normalization, 224x224 center crop, grayscale 1-channel input).
- **Datasets & Licensing:**
  - **NIH ChestX-ray14** (112k frontal CXRs, NLP-mined labels, public/NIH CC0-equivalent).
  - **RSNA Pneumonia** (expert bounding boxes on NIH subset, open academic/research).
  - **PadChest** (160k CXRs, CC BY-SA / BIMCV research agreement).
  - **CheXpert** (Stanford Research Use Agreement — non-commercial constraints).
  - **MIMIC-CXR** (PhysioNet Credentialed Health Data License — requires CITI training + DUA; cannot be redistributed publicly).
- **Relevance to MEDGUIDE AI:** Current `xray.ts` downloads an **ImageNet-1K** DenseNet-121 (RGB ImageNet mean/std normalization, wrong domain!) and falls back to raw pixel brightness. Exporting an **open-license radiology-trained** DenseNet-121 (e.g., NIH ChestX-ray14 / PadChest-compatible TorchXRayVision weights, verified license) to quantized ONNX (~8–15 MB) or running real Grad-CAM on its last conv block via ONNX Runtime Web ([https://onnxruntime.ai/docs/](https://onnxruntime.ai/docs/) with WebGPU/WASM execution providers in a Web Worker) replaces fake ImageNet/luminance saliency with genuine chest X-ray inference—while explicitly flagging out-of-distribution/non-CXR images, calibration error, and localization limits.

---

## 6. Clinical Knowledge Graphs & Terminologies

- **MeSH** (NLM): Public domain / open access; already indexed in PubMed/Europe PMC. Ideal for zero-fee query expansion and KG entity linking.
- **RxNorm** (NLM): Free for US/research normalization via RxNav APIs (note UMLS license terms for bulk downloads).
- **UMLS** (NLM): Free UTS account + Metathesaurus License Agreement required for API/bulk access.
- **SNOMED CT**: Free in SNOMED International member countries (note: India is a member via NRCeS, or Global Patient Set [GPS] is free globally); affiliate license required for redistribution.
- **GraphRAG Assessment:** Maintaining a giant external Neo4j cluster adds cost and ops burden on Vercel free tier; however, upgrading MEDGUIDE's 24-disease hardcoded array to a **provenance-tagged JSON/SQLite/in-memory clinical subgraph** grounded in MeSH/RxNorm/SPL links (plus dynamic subgraph extraction from retrieved evidence) yields high academic and safety value without paid infrastructure.

---

## 7. Security, Privacy & LLM Infrastructure

- **OWASP Top 10 for LLM Applications (2025):** [https://owasp.org/](https://owasp.org/) — Highlights LLM01 (Prompt Injection), LLM02 (Sensitive Info Disclosure), LLM05 (Improper Output Handling), LLM06 (Excessive Agency), LLM09 (Misinformation).
- **Firebase Security Rules Emulator:** [https://firebase.google.com/docs/firestore/security/test-rules-emulator](https://firebase.google.com/docs/firestore/security/test-rules-emulator) — Enables automated CI verification of cross-tenant Firestore isolation.
- **Gemini API Terms & Pricing:** [https://ai.google.dev/gemini-api/docs](https://ai.google.dev/gemini-api/docs) — **Free Tier** permits Google to train/improve models on submitted prompts/images; **Paid Tier** disables model training (55-day abuse logging only); **Vertex AI** offers ZDR/BAA. For a free-tier academic prototype, **strict de-identification** before sending any text/image to Gemini is mandatory.
