export function DottedLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        className="relative flex h-7 w-7 items-center justify-center rounded-control border border-border bg-elevated"
        aria-hidden="true"
      >
        <span className="grid grid-cols-2 gap-[3px]">
          <span className="h-1.5 w-1.5 rounded-full bg-text-primary" />
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          <span className="h-1.5 w-1.5 rounded-full bg-text-secondary/50" />
          <span className="h-1.5 w-1.5 rounded-full bg-text-primary" />
        </span>
      </span>
      {!compact && (
        <span className="text-[15px] font-semibold tracking-tight text-text-primary">
          Dotted
        </span>
      )}
    </span>
  );
}
