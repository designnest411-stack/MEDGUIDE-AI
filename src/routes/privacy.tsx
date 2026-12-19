import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Shield, Lock, FileText, Database, Server, UserCheck } from "lucide-react";

import { PublicHeader } from "@/components/gateway";
import { GlassCard, SectionTitle } from "@/components/medical-ui";
import { CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Privacy policy, data protection, patient confidentiality, and security standards for the MEDGUIDE AI clinical platform.",
      },
      { property: "og:title", content: "Privacy Policy : MEDGUIDE AI" },
      {
        property: "og:description",
        content:
          "Clinical data protection, row-level tenant isolation, and verification architecture.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <main className="p-8">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Privacy notice error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to load policy statement."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry
        </Button>
      </GlassCard>
    </main>
  ),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background pb-14">
      <PublicHeader />
      <main className="mx-auto max-w-3xl px-5 pt-6 sm:px-8">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          <ArrowLeft className="size-4" />
          Back to MedGuide
        </Link>

        <header className="mt-6 mb-8 border-b border-border pb-6">
          <p className="text-xs font-medium text-primary">Effective October 2026</p>
          <h1 className="mt-2 font-atlas text-4xl font-medium tracking-tight text-foreground sm:text-5xl">
            Privacy policy
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            How MEDGUIDE AI handles de-identified clinical queries, local radiograph checks, and
            per-user cloud storage isolation.
          </p>
        </header>

        <div className="space-y-5">
          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle icon={Shield} title="Overview & commitment" />
            </CardHeader>
            <CardContent className="space-y-3 pt-1 text-sm leading-relaxed text-muted-foreground">
              <p className="font-medium text-foreground">
                MEDGUIDE AI operates as an evidence-based clinical decision support prototype for
                medical students, healthcare trainees, and researchers, following strict data
                minimization and tenant isolation principles.
              </p>
              <p>
                This policy describes how submitted information is processed, which public
                biomedical databases are queried, and how you control or delete your records.
              </p>
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle icon={Lock} title="1. Patient data & confidentiality" />
            </CardHeader>
            <CardContent className="space-y-3 pt-1 text-sm leading-relaxed text-muted-foreground">
              <p>
                <strong className="text-foreground">De-identified input only:</strong> Enter only
                synthetic or pseudonymized clinical summaries. Never input patient legal names,
                medical record numbers, national IDs, or contact details.
              </p>
              <p>
                <strong className="text-foreground">Clinical purpose limitation:</strong> Submitted
                case text is used solely for literature retrieval, allergy verification, drug label
                auditing, and differential reasoning.
              </p>
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle icon={Server} title="2. Client-side inference & media storage" />
            </CardHeader>
            <CardContent className="space-y-3 pt-1 text-sm leading-relaxed text-muted-foreground">
              <p>
                <strong className="text-foreground">Imaging processing:</strong> Pre-flight quality
                checks and optional ONNX saliency run inside your browser. Candidate radiological
                findings are processed via Google Gemini Vision only after explicit
                de-identification consent.
              </p>
              <p>
                <strong className="text-foreground">Cloud asset CDN:</strong> When Cloudinary is
                configured, resized de-identified radiographs are stored over TLS to generate study
                thumbnails. When offline or unconfigured, images remain strictly in browser memory.
              </p>
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle icon={Database} title="3. Cloud storage & tenant isolation" />
            </CardHeader>
            <CardContent className="space-y-3 pt-1 text-sm leading-relaxed text-muted-foreground">
              <p>
                Authenticated workspace records are isolated per Google account in Cloud Firestore:
              </p>
              <pre className="overflow-x-auto rounded-lg bg-surface-subtle p-3.5 font-mono text-xs text-foreground">
                {`match /users/{userId}/{document=**} {
  allow read, write: if request.auth != null && request.auth.uid == userId;
}`}
              </pre>
              <p>
                No user can read or modify another user&apos;s records. MEDGUIDE AI is an academic
                prototype and is not certified for regulated hospital EHR deployments.
              </p>
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle icon={FileText} title="4. External biomedical query services" />
            </CardHeader>
            <CardContent className="space-y-3 pt-1 text-sm leading-relaxed text-muted-foreground">
              <p>MEDGUIDE AI queries authoritative public medical APIs:</p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  <strong className="text-foreground">NCBI PubMed &amp; Europe PMC:</strong>{" "}
                  Peer-reviewed biomedical abstracts and open-access articles.
                </li>
                <li>
                  <strong className="text-foreground">NIH RxNorm &amp; DailyMed:</strong> Drug
                  normalization and structured product labeling.
                </li>
                <li>
                  <strong className="text-foreground">U.S. FDA openFDA:</strong> Official drug
                  monographs and boxed warnings.
                </li>
                <li>
                  <strong className="text-foreground">Google Generative AI:</strong> Server-side
                  clinical synthesis and opt-in vision analysis on de-identified inputs.
                </li>
              </ul>
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle icon={UserCheck} title="5. Data retention & deletion" />
            </CardHeader>
            <CardContent className="space-y-3 pt-1 text-sm leading-relaxed text-muted-foreground">
              <p>
                To permanently remove all saved patient records, consultations, timelines, imaging
                studies, and reports, open{" "}
                <Link to="/settings" className="font-medium text-primary underline">
                  Settings
                </Link>{" "}
                and select &ldquo;Clear all saved clinical records.&rdquo;
              </p>
            </CardContent>
          </GlassCard>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-4 text-xs text-muted-foreground">
            <p>Questions about privacy may be directed to your workspace administrator.</p>
            <div className="flex items-center gap-4">
              <Link to="/terms" className="font-medium text-primary hover:underline">
                Terms of use
              </Link>
              <Link to="/settings" className="font-medium text-primary hover:underline">
                Settings
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
