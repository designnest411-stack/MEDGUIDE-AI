import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ShieldCheck,
  Database,
  Lock,
  ShieldAlert,
  Moon,
  Sun,
  Laptop,
  CheckCircle2,
  Trash2,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { GlassCard, SectionTitle } from "@/components/medical-ui";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { CardContent, CardHeader } from "@/components/ui/card";
import { wipeAll } from "@/lib/db";
import { DISCLAIMER } from "@/lib/agents/types";
import { auth, logout } from "@/lib/firebase";
import { useTheme } from "@/components/theme-provider";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Manage clinician profile, display preferences, clinical safety parameters, and cloud records.",
      },
      { property: "og:title", content: "Settings : MEDGUIDE AI" },
      {
        property: "og:description",
        content: "Account, workspace preferences, and clinical decision support controls.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Settings" subtitle="Workspace controls">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Settings error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to load workspace configuration."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry settings
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: SettingsPage,
});

function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const user = auth.currentUser;

  return (
    <AppShell
      title="Settings"
      subtitle="Manage your clinician profile, appearance and stored data."
    >
      <div className="mx-auto max-w-5xl space-y-5">
        {/* Profile */}
        <GlassCard className="p-5">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3.5">
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt=""
                  className="size-12 rounded-full object-cover ring-1 ring-border"
                />
              ) : (
                <div className="flex size-12 items-center justify-center rounded-full bg-secondary text-base font-semibold text-primary">
                  {(user?.displayName?.[0] || user?.email?.[0] || "C").toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-foreground">
                    {user?.displayName || "MedGuide clinician"}
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-md border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
                    <CheckCircle2 className="size-3" /> Signed in
                  </span>
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {user?.email || "Google OAuth session"}
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => logout()}
              className="self-start border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive sm:self-auto"
            >
              Sign out
            </Button>
          </div>
        </GlassCard>

        {/* Appearance & Safeguards */}
        <div className="grid gap-5 lg:grid-cols-2">
          <GlassCard className="flex flex-col">
            <CardHeader className="pb-3">
              <SectionTitle
                icon={Sun}
                title="Appearance"
                hint="Choose light, darkroom, or system"
              />
            </CardHeader>
            <CardContent className="flex flex-1 flex-col justify-between gap-4">
              <div className="grid grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      id: "light",
                      label: "Porcelain",
                      sub: "Light mode",
                      icon: Sun,
                      previewBg: "bg-[#F5F7F6] border-[#DFE6E3]",
                      previewCard: "bg-white border-[#DFE6E3]",
                      previewAccent: "bg-[#0D6E68]",
                    },
                    {
                      id: "dark",
                      label: "Darkroom",
                      sub: "Dark mode",
                      icon: Moon,
                      previewBg: "bg-[#0A0F11] border-[#212E33]",
                      previewCard: "bg-[#11181B] border-[#212E33]",
                      previewAccent: "bg-[#34C6BA]",
                    },
                    {
                      id: "system",
                      label: "System",
                      sub: "Auto sync",
                      icon: Laptop,
                      previewBg:
                        "bg-gradient-to-r from-[#F5F7F6] 50% to-[#0A0F11] 50% border-border",
                      previewCard: "bg-card border-border",
                      previewAccent: "bg-primary",
                    },
                  ] as const
                ).map((item) => {
                  const active = theme === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTheme(item.id)}
                      className={cn(
                        "flex flex-col items-start rounded-xl border p-2.5 text-left transition-colors",
                        active
                          ? "border-primary bg-secondary/60 ring-1 ring-primary/20"
                          : "border-border bg-card hover:border-primary/35",
                      )}
                    >
                      <div
                        className={cn(
                          "mb-2.5 flex h-12 w-full items-end gap-1.5 rounded-lg border p-2",
                          item.previewBg,
                        )}
                      >
                        <span className={cn("h-5 w-2.5 rounded-sm", item.previewAccent)} />
                        <span className={cn("h-6 flex-1 rounded-sm border", item.previewCard)} />
                      </div>
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <item.icon className="size-3.5 text-primary" />
                        {item.label}
                      </span>
                      <span className="text-[11px] text-muted-foreground">{item.sub}</span>
                    </button>
                  );
                })}
              </div>

              <p className="rounded-lg bg-surface-subtle/70 px-3 py-2 text-xs text-muted-foreground">
                Theme preference is stored locally and applied immediately before first paint.
              </p>
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="pb-3">
              <SectionTitle
                icon={ShieldCheck}
                title="Clinical safeguards"
                hint="Always-on deterministic guardrails"
              />
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              {[
                {
                  title: "Drug allergy interceptor",
                  desc: "Cross-reactivity screening for penicillins, sulfonamides and NSAIDs",
                  status: "Enforced",
                },
                {
                  title: "Evidence grounding",
                  desc: "Verified PubMed ID, Europe PMC and openFDA label provenance",
                  status: "Active",
                },
                {
                  title: "Diagnostic uncertainty",
                  desc: "Qualitative confidence bands with counter-evidence and abstention",
                  status: "Active",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="flex items-center justify-between gap-3 rounded-lg bg-surface-subtle/70 p-3"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground">{item.title}</p>
                    <p className="mt-0.5 text-muted-foreground">{item.desc}</p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
                    <CheckCircle2 className="size-3" /> {item.status}
                  </span>
                </div>
              ))}
            </CardContent>
          </GlassCard>
        </div>

        {/* Data & Governance */}
        <div className="grid gap-5 lg:grid-cols-2">
          <GlassCard className="flex flex-col">
            <CardHeader className="pb-3">
              <SectionTitle
                icon={Database}
                title="Records & cloud storage"
                hint="Per-user isolated Firestore collections"
              />
            </CardHeader>
            <CardContent className="flex flex-1 flex-col justify-between gap-4 text-xs">
              <div className="space-y-2 rounded-xl bg-surface-subtle/70 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Tenant isolation</span>
                  <span className="font-medium text-foreground">Per-UID security rules</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Imaging assets</span>
                  <span className="font-medium text-foreground">
                    Cloud Storage CDN / local fallback
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Transport</span>
                  <span className="font-medium text-success">Cloud Firestore + TLS</span>
                </div>
              </div>

              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" /> Clear all saved clinical records
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete all saved clinical records?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This permanently deletes all patient profiles, saved consultations, timeline
                      events, imaging studies, reports, and local assistant threads from this
                      account. This action cannot be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      onClick={async () => {
                        await wipeAll();
                        toast.success("All clinical records cleared from your account.");
                      }}
                    >
                      Delete everything
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </CardContent>
          </GlassCard>

          <GlassCard className="flex flex-col">
            <CardHeader className="pb-3">
              <SectionTitle
                icon={Lock}
                title="Governance & policies"
                hint="Research prototype boundaries"
              />
            </CardHeader>
            <CardContent className="flex flex-1 flex-col justify-between gap-4 text-xs leading-relaxed text-muted-foreground">
              <p>
                MEDGUIDE AI is an academic clinical decision support prototype. It is not HIPAA,
                DPDP, FDA, or CE certified. Use strictly de-identified or synthetic test data and
                never submit real identifiable protected health information (PHI).
              </p>

              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm" className="flex-1">
                  <Link to="/privacy">
                    Privacy policy <ExternalLink className="size-3 opacity-70" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm" className="flex-1">
                  <Link to="/terms">
                    Terms of use <ExternalLink className="size-3 opacity-70" />
                  </Link>
                </Button>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning/[0.06] p-3 text-xs text-warning">
                <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                <span>{DISCLAIMER}</span>
              </div>
            </CardContent>
          </GlassCard>
        </div>
      </div>
    </AppShell>
  );
}
