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
      aria-modal="true"
      aria-label={`${label} guide`}
      onClick={finish}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6 backdrop-blur-md transition-opacity"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[460px] rounded-3xl border border-[#2E2E3B] bg-[#141419]/95 p-8 text-[#F4F4F5] shadow-[0_32px_90px_rgba(0,0,0,0.75)]"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#6366F1]/40 bg-[#4F46E5]/20 font-mono text-xs font-semibold text-[#A5B4FC]">
              {index + 1}
            </span>
            <span className="font-mono text-xs tracking-wide text-[#A1A1AA]">
              {label} · {index + 1} of {steps.length}
            </span>
          </div>
          <button
            type="button"
            onClick={finish}
            aria-label="Close guide"
            className="rounded-lg p-1.5 text-[#71717A] transition hover:bg-[#1E1E26] hover:text-[#F4F4F5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-7 space-y-3.5">
          <h3 className="text-xl font-semibold tracking-tight text-[#F4F4F5]">
            {step.title}
          </h3>
          <p className="text-[14px] leading-7 text-[#D4D4D8]">
            {step.description}
          </p>
          {step.tip && (
            <p className="mt-2 rounded-xl border border-[#24242B] bg-[#0B0B0E] px-4 py-3 text-[12.5px] leading-relaxed text-[#A1A1AA]">
              {step.tip}
            </p>
          )}
        </div>

        {/* Sequence progress dots */}
        <div className="mt-7 flex items-center gap-2">
          {steps.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Go to step ${i + 1}`}
              className={`h-1.5 rounded-full transition-all ${
                i === index ? 'w-8 bg-[#6366F1]' : i < index ? 'w-2.5 bg-[#A5B4FC]/60' : 'w-2.5 bg-[#2C2C36]'
              }`}
            />
          ))}
        </div>

        <div className="mt-7 flex items-center justify-between gap-3 border-t border-[#24242B] pt-5">
          <button
            type="button"
            onClick={finish}
            className="text-xs font-medium text-[#A1A1AA] transition hover:text-[#F4F4F5]"
          >
            Skip tour
          </button>
          <div className="flex items-center gap-2.5">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#2C2C36] bg-[#1A1A20] px-3.5 text-xs font-medium text-[#D4D4D8] transition hover:text-white"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Back
              </button>
            )}
            <button
              type="button"
              onClick={() => (isLast ? finish() : setIndex((i) => Math.min(steps.length - 1, i + 1)))}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#4F46E5] px-5 text-xs font-medium text-white transition hover:bg-[#4338CA]"
            >
              {isLast ? 'Got it' : 'Next'}
              {!isLast && <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
