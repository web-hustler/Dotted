interface DottedLoaderProps {
  label?: string;
  fullScreen?: boolean;
}

export function DottedLoader({
  label = 'Loading workspace…',
  fullScreen = true,
}: DottedLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-4 bg-[#0A0A0B] text-[#F4F4F5] ${
        fullScreen ? 'fixed inset-0 z-50 min-h-screen w-full' : 'py-16 w-full'
      }`}
    >
      <div className="grid h-12 w-12 grid-cols-2 gap-1.5 rounded-2xl border border-[#2E2E3A] bg-[#18181D] p-2.5 shadow-2xl">
        <span
          className="rounded-full bg-[#F4F4F5] animate-[dottedPulse_1.2s_ease-in-out_infinite]"
          style={{ animationDelay: '0ms' }}
        />
        <span
          className="rounded-full bg-[#6366F1] animate-[dottedPulse_1.2s_ease-in-out_infinite]"
          style={{ animationDelay: '180ms' }}
        />
        <span
          className="rounded-full bg-[#71717A] animate-[dottedPulse_1.2s_ease-in-out_infinite]"
          style={{ animationDelay: '360ms' }}
        />
        <span
          className="rounded-full bg-[#F4F4F5] animate-[dottedPulse_1.2s_ease-in-out_infinite]"
          style={{ animationDelay: '540ms' }}
        />
      </div>
      <div className="space-y-1 text-center">
        <p className="text-xs font-medium tracking-tight text-[#F4F4F5]">Dotted</p>
        <p className="font-mono text-[10.5px] text-[#71717A]">{label}</p>
      </div>
    </div>
  );
}
