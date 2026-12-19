import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ShieldAlert,
  AlertTriangle,
  Scale,
  Stethoscope,
  CheckCircle2,
} from "lucide-react";

import { PublicHeader } from "@/components/gateway";
import { GlassCard, SectionTitle } from "@/components/medical-ui";
import { CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DISCLAIMER } from "@/lib/agents/types";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Use : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Terms of service, clinical decision support disclaimer, professional scope, and liability conditions for MEDGUIDE AI.",
      },
      { property: "og:title", content: "Terms of Use : MEDGUIDE AI" },
      {
        property: "og:description",
        content:
          "Statutory clinical decision support terms, user responsibilities, and medical disclaimers.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <main className="p-8">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Terms document error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to load terms and conditions."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry
        </Button>
      </GlassCard>
    </main>
  ),
  component: TermsPage,
});

function TermsPage() {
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
          <p className="text-xs font-medium text-primary">Clinical decision support boundaries</p>
          <h1 className="mt-2 font-atlas text-4xl font-medium tracking-tight text-foreground sm:text-5xl">
            Terms of use
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Intended scope, emergency exclusions, and verification obligations for MEDGUIDE AI.
          </p>
        </header>

        <div className="space-y-5">
          <GlassCard className="border-warning/35 bg-warning/[0.05]">
            <CardHeader className="pb-2">
              <SectionTitle
                icon={ShieldAlert}
                title="Statutory clinical decision support disclaimer"
                hint="Mandatory notice"
              />
            </CardHeader>
            <CardContent className="space-y-2.5 pt-1 text-sm leading-relaxed">
              <p className="font-semibold text-warning">{DISCLAIMER}</p>
              <p className="text-muted-foreground">
                MEDGUIDE AI is an educational and research evidence-aggregation prototype. It is not
                an autonomous diagnostic device, does not establish a clinician-patient
                relationship, and never substitutes for physical examination and professional
                clinical judgment.
              </p>
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle icon={AlertTriangle} title="1. Emergency medical exclusion" />
            </CardHeader>
            <CardContent className="pt-1 text-sm leading-relaxed text-muted-foreground">
              <p>
                <strong className="text-foreground">Do not use in acute emergencies:</strong> For
                cardiovascular collapse, respiratory arrest, severe hemorrhage, or any immediate
                life-threatening emergency, bypass software tools and activate local emergency
                protocols immediately.
              </p>
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle icon={Stethoscope} title="2. Intended users & verification" />
            </CardHeader>
            <CardContent className="pt-1 text-sm leading-relaxed text-muted-foreground">
              <p>
                <strong className="text-foreground">Clinician responsibility:</strong> The treating
                clinician retains sole legal and ethical responsibility for care decisions. Every
                differential, medication alert, lab suggestion, and radiographic finding must be
                verified against primary literature and institutional guidelines.
              </p>
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle icon={Scale} title="3. Limitation of liability" />
            </CardHeader>
            <CardContent className="space-y-3 pt-1 text-sm leading-relaxed text-muted-foreground">
              <p>
                To the fullest extent permitted by law, MEDGUIDE AI and its contributors shall not
                be liable for damages arising from:
              </p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>Clinical decisions or prescriptions made using system outputs.</li>
                <li>Omissions, inaccuracies, or outages in external biomedical APIs.</li>
                <li>Uncalibrated vision scores or browser-side saliency overlays.</li>
                <li>Temporary unavailability of third-party cloud services.</li>
              </ul>
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle icon={CheckCircle2} title="4. Scientific integrity & sourcing" />
            </CardHeader>
            <CardContent className="space-y-3 pt-1 text-sm leading-relaxed text-muted-foreground">
              <p>
                Algorithmic verification identifies and prunes ungrounded citation IDs. Items marked
                &ldquo;Reasoning only&rdquo; lack an attached peer-reviewed document ID and require
                heightened scrutiny.
              </p>
              <p>
                Qualitative confidence bands reflect retrieval and concordance heuristics, not
                statistical guarantees of diagnostic accuracy.
              </p>
            </CardContent>
          </GlassCard>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-4 text-xs text-muted-foreground">
            <p>Using MEDGUIDE AI constitutes acknowledgment of these clinical boundaries.</p>
            <div className="flex items-center gap-4">
              <Link to="/privacy" className="font-medium text-primary hover:underline">
                Privacy policy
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
