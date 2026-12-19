import { useState, type ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDashed,
  ExternalLink,
  Loader2,
  MinusCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  AGENT_MAP,
  type AgentId,
  type AgentStatus,
  type ConfidenceBand,
  type EvidenceSource,
} from "@/lib/agents/types";

export function GlassCard({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <Card
      className={cn(
        "relative min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(17,24,28,0.04)]",
        className,
      )}
    >
      {children}
    </Card>
  );
}

export function SectionTitle({
  icon: Icon,
  title,
  hint,
  right,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  hint?: string;
  right?: ReactNode;
}) {
  return (
    <div className="mb-1 flex flex-wrap items-start justify-between gap-2.5">
      <div className="flex min-w-0 flex-1 basis-40 items-start gap-2.5">
        {Icon && (
          <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-secondary text-primary">
            <Icon className="size-4" />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold leading-snug tracking-[-0.015em] text-foreground">
            {title}
          </h2>
          {hint && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{hint}</p>}
        </div>
      </div>
      {right}
    </div>
  );
}

/** Thin ruled divider with an optional subtle caption, used between report blocks. */
export function Rule({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 py-2">
      <span className="h-px flex-1 bg-border" />
      {label && <span className="text-xs font-medium text-muted-foreground">{label}</span>}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

const BAND_STYLES: Record<ConfidenceBand, string> = {
  High: "border-success/30 bg-success/10 text-success",
  Medium: "border-info/30 bg-info/10 text-info",
  Low: "border-warning/30 bg-warning/10 text-warning",
  "Insufficient evidence": "border-border bg-muted text-muted-foreground",
};

export function ConfidenceBadge({ band }: { band: ConfidenceBand }) {
  const insufficient = band === "Insufficient evidence";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium select-none whitespace-nowrap",
        BAND_STYLES[band],
      )}
      title={
        insufficient
          ? "Too few sources were retrieved to rate this answer."
          : "Confidence band derived from retrieval, agreement and safety signals."
      }
    >
      <span className="size-1.5 rounded-full bg-current" />
      {insufficient ? "Insufficient" : `${band} confidence`}
    </span>
  );
}

/** Marks whether a claim resolves to a retrieved source. */
export function GroundingBadge({ grounded }: { grounded?: boolean | undefined }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium select-none whitespace-nowrap",
        grounded
          ? "border-success/30 bg-success/10 text-success"
          : "border-warning/30 bg-warning/10 text-warning",
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {grounded ? "Sourced" : "Reasoning only"}
    </span>
  );
}

export function AgentPill({
  agent,
  status,
  summary,
  index,
}: {
  agent: AgentId;
  status: AgentStatus;
  summary?: string;
  index?: number;
}) {
  const meta = AGENT_MAP[agent];
  const icons: Record<AgentStatus, ReactNode> = {
    idle: <CircleDashed className="size-3.5 text-muted-foreground" />,
    running: <Loader2 className="size-3.5 animate-spin text-primary" />,
    done: <CheckCircle2 className="size-3.5 text-success" />,
    skipped: <MinusCircle className="size-3.5 text-muted-foreground" />,
    error: <AlertTriangle className="size-3.5 text-destructive" />,
  };
  return (
    <div
      className={cn(
        "group relative flex items-start gap-2.5 rounded-lg border p-3 text-xs transition-[border-color,background-color] duration-150",
        status === "running"
          ? "border-primary/40 bg-secondary/70"
          : status === "done"
            ? "border-success/25 bg-success/[0.05]"
            : status === "error"
              ? "border-destructive/35 bg-destructive/[0.06]"
              : "border-border bg-surface-subtle/60",
      )}
    >
      <span className="mt-0.5 shrink-0">{icons[status]}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          {typeof index === "number" && (
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
              {String(index + 1).padStart(2, "0")}
            </span>
          )}
          <span
            className={cn(
              "truncate font-medium text-foreground",
              status === "skipped" && "text-muted-foreground",
            )}
          >
            {meta?.name ?? agent}
          </span>
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
          {summary ?? meta?.description}
        </span>
      </span>
    </div>
  );
}

const SCOPE_LABELS: Record<
  NonNullable<EvidenceSource["textScope"]>,
  { label: string; style: string }
> = {
  "full-text-oa": {
    label: "Full text",
    style: "border-success/30 bg-success/10 text-success",
  },
  abstract: {
    label: "Abstract",
    style: "border-primary/25 bg-secondary text-secondary-foreground",
  },
  label: {
    label: "FDA label",
    style: "border-info/30 bg-info/10 text-info",
  },
  "metadata-only": {
    label: "Metadata",
    style: "border-border bg-muted text-muted-foreground",
  },
  "search-portal": {
    label: "Portal",
    style: "border-warning/30 bg-warning/10 text-warning",
  },
};

export function EvidenceItem({ source }: { source: EvidenceSource }) {
  const [expanded, setExpanded] = useState(false);
  const scopeMeta = source.textScope ? SCOPE_LABELS[source.textScope] : undefined;
  const bodyText = expanded
    ? (source.abstract ?? source.snippet)
    : (source.snippet ?? source.abstract);
  const canExpand =
    Boolean(source.abstract) &&
    (source.abstract!.length > 210 || (source.snippet && source.abstract !== source.snippet));

  return (
    <article className="group flex flex-col justify-between rounded-lg border border-border bg-card p-3.5 transition-[border-color,background-color] duration-150 hover:border-primary/35 hover:bg-surface-subtle/30">
      <div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-xs font-semibold text-primary">{source.source}</span>
          {source.year && (
            <span className="text-xs text-muted-foreground tabular-nums">{source.year}</span>
          )}
          {source.level && (
            <span
              className="rounded border border-border bg-muted/70 px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground"
              title={`Evidence tier ${source.level.rank}`}
            >
              T{source.level.rank} {source.level.label}
            </span>
          )}
          {scopeMeta && (
            <span
              className={cn(
                "rounded border px-1.5 py-0.5 text-[11px] font-medium",
                scopeMeta.style,
              )}
            >
              {scopeMeta.label}
            </span>
          )}
          <span className="ml-auto font-mono text-[11px] text-muted-foreground">{source.id}</span>
        </div>
        <a
          href={source.url ?? "#"}
          target="_blank"
          rel="noreferrer"
          className="mt-2 flex items-start justify-between gap-2 text-sm font-medium leading-snug text-foreground hover:text-primary"
        >
          <span>{source.title}</span>
          <ExternalLink className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/60 group-hover:text-primary" />
        </a>
        {bodyText && (
          <p
            className={cn(
              "mt-1.5 text-xs leading-relaxed text-muted-foreground",
              !expanded && "line-clamp-3",
            )}
          >
            {bodyText}
          </p>
        )}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-border/50">
        {source.authors && (
          <p className="truncate max-w-[240px] text-xs text-muted-foreground">{source.authors}</p>
        )}
        {source.doi && (
          <span className="font-mono text-[11px] text-muted-foreground">DOI {source.doi}</span>
        )}
        {source.pmcid && <span className="font-mono text-[11px] text-success">{source.pmcid}</span>}
        {canExpand && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium text-primary hover:bg-secondary"
          >
            {expanded ? (
              <>
                Hide abstract <ChevronUp className="size-3.5" />
              </>
            ) : (
              <>
                Read abstract <ChevronDown className="size-3.5" />
              </>
            )}
          </button>
        )}
      </div>
    </article>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 px-6 py-12 text-center">
      <span className="mb-3.5 flex size-11 items-center justify-center rounded-xl bg-secondary text-primary">
        <Icon className="size-5" />
      </span>
      <p className="text-[15px] font-semibold leading-snug text-foreground">{title}</p>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Compact label/value pair used across clinical read-outs. */
export function DataPoint({
  label,
  value,
  className,
}: {
  label: string;
  value: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm leading-relaxed text-foreground">{value}</dd>
    </div>
  );
}

export { Badge };
