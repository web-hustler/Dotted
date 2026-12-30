interface NotFoundPageProps {
  title?: string;
  description?: string;
  onBack?: () => void;
}

export function NotFoundPage({
  title = 'Page not found',
  description = 'This link may have been moved, revoked, or expired. Double-check the URL or head back to your Dotted workspace.',
  onBack,
}: NotFoundPageProps) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#0A0A0B] px-6 text-center text-[#F4F4F5]">
      {/* Subtle architectural dot-grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-35"
        style={{
          backgroundImage: 'radial-gradient(#24242B 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      <div className="relative z-10 flex flex-col items-center">
        {/* Animated floating 4-dot brand mark */}
        <div className="mb-7 grid h-14 w-14 grid-cols-2 gap-1.5 rounded-2xl border border-[#2E2E3A] bg-[#18181D] p-3 shadow-2xl motion-safe:animate-[dottedFloat_3.6s_ease-in-out_infinite]">
          <span
            className="rounded-full bg-[#F4F4F5] motion-safe:animate-[dottedPulse_2.2s_ease-in-out_infinite]"
            style={{ animationDelay: '0ms' }}
          />
          <span
            className="rounded-full bg-[#6366F1] motion-safe:animate-[dottedPulse_2.2s_ease-in-out_infinite]"
            style={{ animationDelay: '240ms' }}
          />
          <span
            className="rounded-full bg-[#71717A] motion-safe:animate-[dottedPulse_2.2s_ease-in-out_infinite]"
            style={{ animationDelay: '480ms' }}
          />
          <span
            className="rounded-full bg-[#F4F4F5] motion-safe:animate-[dottedPulse_2.2s_ease-in-out_infinite]"
            style={{ animationDelay: '720ms' }}
          />
        </div>

        <p className="font-mono text-xs tracking-[0.26em] text-[#A5B4FC] motion-safe:animate-[dottedFadeUp_420ms_ease-out_both]">
          ERROR · 404
        </p>
        <h1
          className="mt-2.5 text-2xl font-semibold tracking-tight motion-safe:animate-[dottedFadeUp_520ms_ease-out_both]"
          style={{ animationDelay: '60ms' }}
        >
          {title}
        </h1>
        <p
          className="mt-2 max-w-sm text-xs leading-relaxed text-[#A1A1AA] motion-safe:animate-[dottedFadeUp_600ms_ease-out_both]"
          style={{ animationDelay: '120ms' }}
        >
          {description}
        </p>

        <div
          className="mt-7 flex items-center gap-3 motion-safe:animate-[dottedFadeUp_680ms_ease-out_both]"
          style={{ animationDelay: '180ms' }}
        >
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-medium text-white transition hover:-translate-y-0.5 hover:bg-[#4338CA] active:translate-y-0 active:scale-[0.98]"
            >
              Back to Dotted
            </button>
          ) : (
            <a
              href="/"
              className="rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-medium text-white transition hover:-translate-y-0.5 hover:bg-[#4338CA] active:translate-y-0 active:scale-[0.98]"
            >
              Back to Dotted
            </a>
          )}
          <a
            href="/?view=dashboard"
            className="rounded-lg border border-[#24242B] bg-[#121215] px-4 py-2 text-xs font-medium text-[#D4D4D8] transition hover:-translate-y-0.5 hover:border-[#3F3F4A] hover:bg-[#1A1A1F] hover:text-white active:translate-y-0 active:scale-[0.98]"
          >
            Open Dashboard
          </a>
        </div>
      </div>
    </div>
  );
}
