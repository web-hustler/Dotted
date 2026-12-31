import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface TourStep {
  title: string;
  description: string;
  tip?: string;
  /** Optional CSS selector (e.g. `[data-tour="frames-rail"]`) to spotlight & anchor beside. */
  target?: string;
  preferredSide?: 'right' | 'left' | 'bottom' | 'top';
}

interface OnboardingTourProps {
  storageKey: string;
  label: string;
  steps: TourStep[];
  forceOpen?: boolean;
  onClose?: () => void;
  onStepChange?: (stepIndex: number | null) => void;
  /** Keep the 3D scene clear (no blur overlay) when no DOM target is spotlighted. */
  clearScene?: boolean;
  /** Match the tour card to Daylight ('light') or Night ('dark'). */
  theme?: 'dark' | 'light';
}

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

const CARD_W = 360;
const CARD_H_EST = 260;
const GAP = 18;
const EDGE = 20;

export function OnboardingTour({ storageKey, label, steps, forceOpen = false, onClose, onStepChange, clearScene = false, theme = 'dark' }: OnboardingTourProps) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const onStepChangeRef = useRef(onStepChange);
  onStepChangeRef.current = onStepChange;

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

  const measureTarget = useCallback(() => {
    if (!open || steps.length === 0) {
      setTargetRect(null);
      return;
    }
    const selector = steps[index]?.target;
    if (!selector) {
      setTargetRect(null);
      return;
    }
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) {
      setTargetRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) {
      setTargetRect(null);
      return;
    }
    setTargetRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [open, index, steps]);

  useEffect(() => {
    if (!open) return;
    onStepChangeRef.current?.(index);
    const raf = window.requestAnimationFrame(measureTarget);
    const t = window.setTimeout(measureTarget, 120);
    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
    };
  }, [open, index, measureTarget]);

  const finish = () => {
    try {
      window.localStorage.setItem(storageKey, 'done');
    } catch {
      // ignore storage errors
    }
    setOpen(false);
    onStepChange?.(null);
    onClose?.();
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open || steps.length === 0) return null;

  const step = steps[index];
  const isFirst = index === 0;
  const isLast = index === steps.length - 1;

  // Smart card placement next to the highlighted element
  const computeCardStyle = (): React.CSSProperties => {
    if (!targetRect) {
      if (clearScene) {
        return {
          bottom: 24,
          left: 24,
          width: 310,
        };
      }
      return {
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: 'min(420px, calc(100vw - 40px))',
      };
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 8;
    const t = {
      top: targetRect.top - pad,
      left: targetRect.left - pad,
      right: targetRect.left + targetRect.width + pad,
      bottom: targetRect.top + targetRect.height + pad,
    };

    const fitsRight = vw - t.right >= CARD_W + GAP + EDGE;
    const fitsLeft = t.left >= CARD_W + GAP + EDGE;
    const fitsBottom = vh - t.bottom >= CARD_H_EST + GAP + EDGE;
    const fitsTop = t.top >= CARD_H_EST + GAP + EDGE;

    let left = EDGE;
    let top = EDGE;
    const pref = step.preferredSide;

    if (pref === 'right' && fitsRight) {
      left = t.right + GAP;
      top = t.top;
    } else if (pref === 'left' && fitsLeft) {
      left = t.left - CARD_W - GAP;
      top = t.top;
    } else if (pref === 'bottom' && fitsBottom) {
      left = t.left;
      top = t.bottom + GAP;
    } else if (pref === 'top' && fitsTop) {
      left = t.left;
      top = t.top - CARD_H_EST - GAP;
    } else if (fitsRight) {
      left = t.right + GAP;
      top = t.top;
    } else if (fitsLeft) {
      left = t.left - CARD_W - GAP;
      top = t.top;
    } else if (fitsBottom) {
      left = t.left;
      top = t.bottom + GAP;
    } else if (fitsTop) {
      left = t.left;
      top = t.top - CARD_H_EST - GAP;
    } else {
      return {
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: 'min(420px, calc(100vw - 40px))',
      };
    }

    left = Math.max(EDGE, Math.min(vw - CARD_W - EDGE, left));
    top = Math.max(EDGE, Math.min(vh - CARD_H_EST - EDGE, top));

    return { top, left, width: CARD_W };
  };

  const pad = 6;
  const spot = targetRect
    ? {
        top: Math.max(0, targetRect.top - pad),
        left: Math.max(0, targetRect.left - pad),
        width: targetRect.width + pad * 2,
        height: targetRect.height + pad * 2,
      }
    : null;

  const isLight = theme === 'light';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${label} guide`}
      className="pointer-events-none fixed inset-0 z-50"
    >
      {/* True 4-panel blurred overlay so the highlighted feature stays 100% sharp & bright */}
      {spot ? (
        <>
          <div
            onClick={finish}
            className="pointer-events-auto fixed left-0 right-0 top-0 transition-all duration-300"
            style={{
              height: spot.top,
              backgroundColor: 'rgba(5, 5, 8, 0.72)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
            }}
          />
          <div
            onClick={finish}
            className="pointer-events-auto fixed bottom-0 left-0 right-0 transition-all duration-300"
            style={{
              top: spot.top + spot.height,
              backgroundColor: 'rgba(5, 5, 8, 0.72)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
            }}
          />
          <div
            onClick={finish}
            className="pointer-events-auto fixed left-0 transition-all duration-300"
            style={{
              top: spot.top,
              height: spot.height,
              width: spot.left,
              backgroundColor: 'rgba(5, 5, 8, 0.72)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
            }}
          />
          <div
            onClick={finish}
            className="pointer-events-auto fixed right-0 transition-all duration-300"
            style={{
              top: spot.top,
              height: spot.height,
              left: spot.left + spot.width,
              backgroundColor: 'rgba(5, 5, 8, 0.72)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed rounded-xl border-2 border-[#6366F1] transition-all duration-300 ease-out"
            style={{
              top: spot.top,
              left: spot.left,
              width: spot.width,
              height: spot.height,
              boxShadow: '0 0 0 4px rgba(99, 102, 241, 0.35)',
            }}
          />
        </>
      ) : clearScene ? null : (
        <div
          onClick={finish}
          className="pointer-events-auto fixed inset-0 transition-all duration-300"
          style={{
            backgroundColor: 'rgba(5, 5, 8, 0.72)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
          }}
        />
      )}

      {/* Solid opaque tour dialog box positioned cleanly beside the highlighted element */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          ...computeCardStyle(),
          backgroundColor: isLight ? '#FFFFFF' : '#181820',
          opacity: 1,
        }}
        className={`pointer-events-auto fixed z-10 rounded-2xl border p-6 transition-all duration-300 ease-out ${
          isLight
            ? 'border-black/10 text-[#18181B] shadow-[0_24px_64px_rgba(0,0,0,0.22)]'
            : 'border-[#343446] text-[#F4F4F5] shadow-[0_32px_96px_rgba(0,0,0,0.9)]'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex h-7 w-7 items-center justify-center rounded-full border font-mono text-xs font-semibold ${
                isLight
                  ? 'border-[#4F46E5]/30 bg-[#4F46E5]/10 text-[#4F46E5]'
                  : 'border-[#6366F1]/40 bg-[#4F46E5]/20 text-[#A5B4FC]'
              }`}
            >
              {index + 1}
            </span>
            <span className={`font-mono text-[11px] tracking-wide ${isLight ? 'text-[#52525B]' : 'text-[#A1A1AA]'}`}>
              {label} · {index + 1} of {steps.length}
            </span>
          </div>
          <button
            type="button"
            onClick={finish}
            aria-label="Close guide"
            className={`rounded-lg p-1.5 transition ${
              isLight
                ? 'text-[#71717A] hover:bg-black/5 hover:text-[#18181B]'
                : 'text-[#71717A] hover:bg-[#1E1E26] hover:text-[#F4F4F5]'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-2.5">
          <h3 className={`text-[17px] font-semibold tracking-tight ${isLight ? 'text-[#18181B]' : 'text-[#F4F4F5]'}`}>
            {step.title}
          </h3>
          <p className={`text-[13.5px] leading-relaxed ${isLight ? 'text-[#3F3F46]' : 'text-[#D4D4D8]'}`}>
            {step.description}
          </p>
          {step.tip && (
            <p
              className={`mt-2 rounded-xl border px-3.5 py-2.5 text-[12px] leading-relaxed ${
                isLight
                  ? 'border-black/10 bg-[#F4F4F5] text-[#52525B]'
                  : 'border-[#24242B] bg-[#0B0B0E] text-[#A1A1AA]'
              }`}
            >
              {step.tip}
            </p>
          )}
        </div>

        {/* Sequence progress dots */}
        <div className="mt-5 flex items-center gap-2">
          {steps.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Go to step ${i + 1}`}
              className={`h-1.5 rounded-full transition-all ${
                i === index
                  ? 'w-7 bg-[#4F46E5]'
                  : i < index
                    ? 'w-2 bg-[#6366F1]/50'
                    : isLight
                      ? 'w-2 bg-black/15'
                      : 'w-2 bg-[#2C2C36]'
              }`}
            />
          ))}
        </div>

        <div className={`mt-5 flex items-center justify-between gap-3 border-t pt-4 ${isLight ? 'border-black/10' : 'border-[#24242B]'}`}>
          <button
            type="button"
            onClick={finish}
            className={`text-xs font-medium transition ${
              isLight ? 'text-[#52525B] hover:text-[#18181B]' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
            }`}
          >
            Skip tour
          </button>
          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
                className={`inline-flex h-8.5 items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  isLight
                    ? 'border-black/15 bg-white text-[#18181B] hover:bg-[#F4F4F5]'
                    : 'border-[#2C2C36] bg-[#1A1A20] text-[#D4D4D8] hover:text-white'
                }`}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Back
              </button>
            )}
            <button
              type="button"
              onClick={() => (isLast ? finish() : setIndex((i) => Math.min(steps.length - 1, i + 1)))}
              className="inline-flex h-8.5 items-center gap-1 rounded-lg bg-[#4F46E5] px-4 py-1.5 text-xs font-medium text-white transition hover:bg-[#4338CA]"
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
