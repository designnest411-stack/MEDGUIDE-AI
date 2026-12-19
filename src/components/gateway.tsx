import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Loader2,
  LockKeyhole,
  ScanLine,
  ShieldCheck,
} from "lucide-react";
import { Brand } from "./brand";
import { ThemeToggle } from "./theme-toggle";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
import { DISCLAIMER } from "@/lib/agents/types";
import { cn } from "@/lib/utils";

const PLATES = [
  {
    id: "heart",
    src: "/atlas/heart-atelier.jpg",
    plateNo: "01",
    organ: "Cardiology",
    caption: "Coronary perfusion & acute chest pain workup",
  },
  {
    id: "lungs",
    src: "/atlas/lungs-atelier.jpg",
    plateNo: "02",
    organ: "Pulmonology",
    caption: "Radiograph QC & respiratory evidence synthesis",
  },
  {
    id: "brain",
    src: "/atlas/brain-atelier.jpg",
    plateNo: "03",
    organ: "Neurology",
    caption: "Differential stratification & citation verification",
  },
] as const;

const CAPABILITIES = [
  {
    icon: BookOpen,
    title: "Primary literature",
    text: "PubMed abstracts, Europe PMC full text and active clinical trials ranked by evidence tier.",
  },
  {
    icon: ShieldCheck,
    title: "Medication safety",
    text: "RxNorm normalization, openFDA label warnings, allergy cross-reactivity and coverage gaps.",
  },
  {
    icon: ScanLine,
    title: "Radiograph review",
    text: "Local browser quality and out-of-distribution checks before opt-in vision review.",
  },
];

function AtlasShowcase() {
  const [index, setIndex] = useState(0);
  const current = PLATES[index] ?? PLATES[0];

  const prev = () => setIndex((i) => (i + PLATES.length - 1) % PLATES.length);
  const next = () => setIndex((i) => (i + 1) % PLATES.length);

  return (
    <figure
      className="relative flex flex-col items-center"
      aria-label="Clinical specialty anatomical plates"
    >
      <div className="relative flex aspect-square w-full max-w-[470px] items-center justify-center rounded-2xl border border-border bg-card p-6 shadow-[0_12px_40px_rgba(17,24,28,0.06)] dark:shadow-[0_16px_48px_rgba(0,0,0,0.4)]">
        {/* Subtle technical corner fiducial marks */}
        <svg
          viewBox="0 0 400 400"
          className="pointer-events-none absolute inset-0 size-full text-primary/20"
          fill="none"
          stroke="currentColor"
          aria-hidden="true"
        >
          <circle cx="200" cy="200" r="172" strokeWidth="0.75" strokeDasharray="3 6" />
          <path d="M16 32V16h16M384 32V16h-16M16 368v16h16M384 368v16h-16" strokeWidth="1.2" />
        </svg>

        <img
          key={current.id}
          src={current.src}
          alt={`${current.organ} anatomical illustration`}
          fetchPriority="high"
          className="engraving relative z-10 size-[86%] object-contain transition-opacity duration-200"
        />

        {/* Plate index badge */}
        <span className="absolute left-6 top-6 z-20 rounded-md border border-border/80 bg-background/90 px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground backdrop-blur-xs">
          Plate {current.plateNo}
        </span>
      </div>

      {/* Plate controls */}
      <figcaption className="mt-4 flex w-full max-w-[470px] items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 rounded-lg border border-border bg-card p-1">
          {PLATES.map((plate, i) => (
            <button
              key={plate.id}
              type="button"
              onClick={() => setIndex(i)}
              aria-pressed={i === index}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                i === index
                  ? "bg-secondary text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {plate.organ}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={prev}
            aria-label="Previous anatomical plate"
            className="grid size-8 place-items-center rounded-lg border border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-primary"
          >
            <ArrowLeft className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={next}
            aria-label="Next anatomical plate"
            className="grid size-8 place-items-center rounded-lg border border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-primary"
          >
            <ArrowRight className="size-3.5" />
          </button>
        </div>
      </figcaption>
    </figure>
  );
}

export function PublicHeader() {
  return (
    <header className="public-nav mx-auto flex w-full max-w-[1280px] items-center justify-between gap-4 px-5 sm:px-8">
      <Link to="/" aria-label="MedGuide AI home" className="inline-flex items-center">
        <Brand />
      </Link>
      <nav aria-label="Primary" className="flex items-center gap-5 text-sm font-medium sm:gap-7">
        <Dialog>
          <DialogTrigger className="text-muted-foreground hover:text-foreground">
            How it works
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="font-atlas text-2xl font-medium">
                How MedGuide works
              </DialogTitle>
              <DialogDescription>
                Sign in to work through synthetic or de-identified clinical questions with primary
                biomedical sources.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-1">
              {CAPABILITIES.map(({ icon: Icon, title, text }) => (
                <div key={title} className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
                    <Icon className="size-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">{title}</h3>
                    <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
              <p className="flex-1 leading-relaxed">{DISCLAIMER}</p>
              <a
                className="inline-flex shrink-0 items-center gap-1 font-medium text-primary hover:underline"
                href="/paper/main.pdf"
                target="_blank"
                rel="noreferrer"
              >
                Research paper <ArrowUpRight className="size-3.5" />
              </a>
            </div>
          </DialogContent>
        </Dialog>

        <a
          className="hidden items-center gap-1 text-muted-foreground hover:text-foreground sm:inline-flex"
          href="/paper/main.pdf"
          target="_blank"
          rel="noreferrer"
        >
          Research paper <ArrowUpRight className="size-3.5" />
        </a>

        <ThemeToggle collapsed />
      </nav>
    </header>
  );
}

export function Gateway({
  onLogin,
  pending,
  error,
}: {
  onLogin: () => void;
  pending: boolean;
  error: string | null;
}) {
  return (
    <div className="gateway">
      <PublicHeader />

      <main className="mx-auto grid w-full max-w-[1280px] flex-1 items-center gap-12 px-5 py-8 sm:px-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16 lg:py-10">
        <section className="max-w-xl">
          <div className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-secondary-foreground shadow-[0_1px_2px_rgba(17,24,28,0.03)]">
            <span className="size-1.5 rounded-full bg-primary" />
            <span>Evidence-linked clinical decision support</span>
          </div>

          <h1 className="mt-6 font-atlas text-[clamp(2.6rem,5vw,4.35rem)] font-medium leading-[1.06] tracking-[-0.035em] text-foreground">
            Clinical insight, grounded in primary evidence.
          </h1>

          <p className="mt-5 max-w-[44ch] text-base leading-relaxed text-muted-foreground sm:text-[17px]">
            Investigate differential diagnoses, audit medication safety and inspect chest
            radiographs inside one verifiable research workspace.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onLogin}
              disabled={pending}
              className="inline-flex h-12 items-center justify-center gap-3 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-[0_2px_10px_rgba(13,110,104,0.22),inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-primary/92 disabled:cursor-progress disabled:opacity-80"
            >
              <span className="grid size-7 place-items-center rounded-lg bg-white">
                {pending ? (
                  <Loader2 className="size-4 animate-spin text-[#0D6E68]" />
                ) : (
                  <GoogleIcon className="size-4" />
                )}
              </span>
              <span>{pending ? "Connecting to Google…" : "Continue with Google"}</span>
            </button>
          </div>

          {error && (
            <p
              className="mt-3 max-w-md rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              role="alert"
            >
              {error}
            </p>
          )}

          <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
            <LockKeyhole className="size-3.5 shrink-0 text-primary" />
            <span>Research and education prototype. Never enter identifiable patient data.</span>
          </p>

          {/* Compact capability strip */}
          <dl className="mt-10 grid grid-cols-3 gap-4 border-t border-border pt-6">
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Literature</dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">PubMed & EPMC</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Drug safety</dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">RxNorm & openFDA</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Imaging QC</dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">Local ONNX & VLM</dd>
            </div>
          </dl>
        </section>

        <AtlasShowcase />
      </main>

      <footer className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-3 border-t border-border/80 px-5 py-5 text-xs text-muted-foreground sm:px-8">
        <p>{DISCLAIMER}</p>
        <div className="flex items-center gap-6">
          <Link to="/privacy">Privacy policy</Link>
          <Link to="/terms">Terms of use</Link>
        </div>
      </footer>
    </div>
  );
}

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </svg>
  );
}
