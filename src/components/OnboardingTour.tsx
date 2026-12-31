import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface TourStep {
  title: string;
  description: string;
  tip?: string;
}

interface OnboardingTourProps {
  storageKey: string;
  label: string;
  steps: TourStep[];
  forceOpen?: boolean;
  onClose?: () => void;
}

export function OnboardingTour({ storageKey, label, steps, forceOpen = false, onClose }: OnboardingTourProps) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (forceOpen) {
      setIndex(0);
      setOpen(true);
      return;
    }
    try {
      const seen = window.localStorage.getItem(storageKey);
      if (!seen) {
        setIndex(0);
        setOpen(true);
      }
    } catch {
      // ignore storage errors
    }
  }, [storageKey, forceOpen]);

  const finish = () => {
    try {
      window.localStorage.setItem(storageKey, 'done');
    } catch {
      // ignore storage errors
    }
    setOpen(false);
    onClose?.();
  };

  if (!open || steps.length === 0) return null;

  const step = steps[index];
  const isFirst = index === 0;
  const isLast = index === steps.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={`${label} guide`}
      className="fixed bottom-6 right-6 z-50 w-[340px] rounded-2xl border border-[#2C2C38] bg-[#141419]/95 p-5 text-[#F4F4F5] shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-md"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#4F46E5]/20 border border-[#6366F1]/40 font-mono text-[11px] font-semibold text-[#A5B4FC]">
            {index + 1}
          </span>
          <span className="font-mono text-[11px] text-[#A1A1AA]">
            {label} · {index + 1} of {steps.length}
          </span>
        </div>
        <button
          type="button"
          onClick={finish}
          aria-label="Skip guide"
          className="rounded-md p-1 text-[#71717A] transition hover:bg-[#1E1E26] hover:text-[#F4F4F5]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <h3 className="mt-3 text-[14px] font-semibold tracking-tight text-[#F4F4F5]">
        {step.title}
      </h3>
      <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#D4D4D8]">
        {step.description}
      </p>
      {step.tip && (
        <p className="mt-2.5 rounded-lg border border-[#24242B] bg-[#0D0D10] px-3 py-2 text-[11.5px] leading-relaxed text-[#A1A1AA]">
          {step.tip}
        </p>
      )}

      {/* Sequence progress dots */}
      <div className="mt-4 flex items-center gap-1.5">
        {steps.map((_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => setIndex(i)}
            aria-label={`Go to step ${i + 1}`}
            className={`h-1.5 rounded-full transition-all ${
              i === index ? 'w-6 bg-[#6366F1]' : i < index ? 'w-2 bg-[#A5B4FC]/60' : 'w-2 bg-[#2C2C36]'
            }`}
          />
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#24242B] pt-3">
        <button
          type="button"
          onClick={finish}
          className="text-[11.5px] text-[#A1A1AA] hover:text-[#F4F4F5] transition"
        >
          Skip
        </button>
        <div className="flex items-center gap-1.5">
          {!isFirst && (
            <button
              type="button"
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#2C2C36] bg-[#1A1A20] px-2.5 text-xs text-[#D4D4D8] hover:text-white transition"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Back
            </button>
          )}
          <button
            type="button"
            onClick={() => (isLast ? finish() : setIndex((i) => Math.min(steps.length - 1, i + 1)))}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#4F46E5] px-3.5 text-xs font-medium text-white hover:bg-[#4338CA] transition"
          >
            {isLast ? 'Got it' : 'Next'}
            {!isLast && <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
