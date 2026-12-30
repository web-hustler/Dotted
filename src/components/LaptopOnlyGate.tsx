import { useState, type ReactNode } from 'react';
import { Check, Copy, Laptop, Mail } from 'lucide-react';

interface LaptopOnlyGateProps {
  children: ReactNode;
}

export function LaptopOnlyGate({ children }: LaptopOnlyGateProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const mailtoHref = `mailto:?subject=${encodeURIComponent(
    'Open Dotted on a laptop',
  )}&body=${encodeURIComponent(`Review link: ${window.location.href}`)}`;

  return (
    <>
      <div className="hidden min-h-screen lg:block">{children}</div>
      <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-6 text-center lg:hidden">
        <div className="w-full max-w-sm rounded-panel border border-border bg-surface p-6">
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-card border border-border bg-elevated">
            <Laptop className="h-5 w-5 text-accent-text" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-semibold tracking-tight text-text-primary">
            Open this on a laptop
          </h1>
          <p className="mt-2 text-sm text-text-secondary">
            Dotted is designed for desktop and laptop displays so artwork, pins,
            and review docks stay accurate.
          </p>
          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-control bg-accent-fill px-4 text-sm font-medium text-white transition-colors hover:bg-accent"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Link copied
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  Copy link
                </>
              )}
            </button>
            <a
              href={mailtoHref}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-control border border-border bg-elevated px-4 text-sm font-medium text-text-primary transition-colors hover:border-text-secondary/40"
            >
              <Mail className="h-4 w-4 text-text-secondary" aria-hidden="true" />
              Email it to me
            </a>
          </div>
        </div>
      </div>
    </>
  );
}
