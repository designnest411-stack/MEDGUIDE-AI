export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2.5 text-foreground select-none">
      <img
        alt={compact ? "MedGuide AI" : ""}
        src="/atlas/mark.svg"
        width="32"
        height="32"
        className="size-8 shrink-0 rounded-lg shadow-[0_1px_2px_rgba(13,110,104,0.22)]"
      />
      {!compact && (
        <span className="flex items-baseline gap-1.5 text-[18px] font-semibold tracking-[-0.03em]">
          <span>MedGuide</span>
          <span className="rounded bg-secondary px-1.5 py-0.5 text-[11px] font-semibold tracking-normal text-primary">
            AI
          </span>
        </span>
      )}
    </span>
  );
}
