import { useState, type FormEvent } from 'react';
import {
  confirmDesignerSignUp,
  confirmPasswordReset,
  requestPasswordReset,
  signInDesigner,
  signUpDesigner,
  type AwsSession,
} from '@/lib/cognitoAuth';

interface AwsAuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (session: AwsSession) => void;
}

type AuthStep = 'signin' | 'signup' | 'confirm' | 'forgot' | 'reset';

export function AwsAuthModal({ open, onClose, onAuthenticated }: AwsAuthModalProps) {
  const [step, setStep] = useState<AuthStep>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (step === 'signin') {
        const session = await signInDesigner(email, password);
        onAuthenticated(session);
        onClose();
      } else if (step === 'signup') {
        const res = await signUpDesigner(email, password);
        if (res.userConfirmed) {
          const session = await signInDesigner(email, password);
          onAuthenticated(session);
          onClose();
        } else {
          setStep('confirm');
          setInfo(`We sent a 6-digit verification code to ${email.trim().toLowerCase()}.`);
        }
      } else if (step === 'confirm') {
        await confirmDesignerSignUp(email, code);
        const session = await signInDesigner(email, password);
        onAuthenticated(session);
        onClose();
      } else if (step === 'forgot') {
        await requestPasswordReset(email);
        setStep('reset');
        setCode('');
        setPassword('');
        setInfo(`We sent a 6-digit password reset code to ${email.trim().toLowerCase()}.`);
      } else {
        await confirmPasswordReset(email, code, password);
        setStep('signin');
        setCode('');
        setInfo('Password updated. You can now sign in with your new password.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AWS Designer Sign In"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-[#24242B] bg-[#121215] p-6 text-[#F4F4F5] shadow-2xl"
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="grid h-8 w-8 grid-cols-2 gap-1 rounded-lg border border-[#2E2E3A] bg-[#18181D] p-1.5">
              <span className="rounded-full bg-[#F4F4F5]" />
              <span className="rounded-full bg-[#6366F1]" />
              <span className="rounded-full bg-[#71717A]" />
              <span className="rounded-full bg-[#F4F4F5]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold">
                {step === 'signin'
                  ? 'Sign in to Dotted'
                  : step === 'signup'
                  ? 'Create designer account'
                  : step === 'forgot'
                  ? 'Reset your password'
                  : step === 'reset'
                  ? 'Choose a new password'
                  : 'Verify your email'}
              </h2>
              <p className="font-mono text-[10px] text-[#71717A]">
                Designer workspace
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md px-1.5 py-0.5 text-xs text-[#A1A1AA] hover:bg-[#1E1E24] hover:text-white"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {step === 'confirm' || step === 'reset' ? (
            <>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[#A1A1AA]">
                  {step === 'reset' ? 'Reset code' : 'Verification code'}
                </span>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="123456"
                  className="h-9 w-full rounded-lg border border-[#24242B] bg-[#0A0A0B] px-3 font-mono text-xs tracking-widest text-[#F4F4F5] placeholder:text-[#52525B] focus:border-[#6366F1] focus:outline-none"
                />
              </label>
              {step === 'reset' && (
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#A1A1AA]">New password</span>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 chars, upper + number"
                    className="h-9 w-full rounded-lg border border-[#24242B] bg-[#0A0A0B] px-3 text-xs text-[#F4F4F5] placeholder:text-[#52525B] focus:border-[#6366F1] focus:outline-none"
                  />
                </label>
              )}
            </>
          ) : (
            <>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[#A1A1AA]">Email</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@studio.com"
                  className="h-9 w-full rounded-lg border border-[#24242B] bg-[#0A0A0B] px-3 text-xs text-[#F4F4F5] placeholder:text-[#52525B] focus:border-[#6366F1] focus:outline-none"
                />
              </label>
              {step !== 'forgot' && (
                <label className="block space-y-1">
                  <span className="flex items-center justify-between text-[11px] font-medium text-[#A1A1AA]">
                    <span>Password</span>
                    {step === 'signin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setInfo(null);
                          setStep('forgot');
                        }}
                        className="font-normal text-[#A5B4FC] hover:text-white"
                      >
                        Forgot password?
                      </button>
                    )}
                  </span>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={step === 'signup' ? 'Min 8 chars, upper + number' : '••••••••'}
                    className="h-9 w-full rounded-lg border border-[#24242B] bg-[#0A0A0B] px-3 text-xs text-[#F4F4F5] placeholder:text-[#52525B] focus:border-[#6366F1] focus:outline-none"
                  />
                </label>
              )}
            </>
          )}

          {info && (
            <p className="rounded-lg border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-2 text-[11px] text-[#10B981]">
              {info}
            </p>
          )}
          {error && (
            <p className="rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 px-3 py-2 text-[11px] text-[#EF4444]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="h-9 w-full rounded-lg bg-[#4F46E5] text-xs font-medium text-white transition hover:bg-[#4338CA] disabled:opacity-60"
          >
            {busy
              ? 'Please wait…'
              : step === 'signin'
              ? 'Sign in'
              : step === 'signup'
              ? 'Create account'
              : step === 'forgot'
              ? 'Send reset code'
              : step === 'reset'
              ? 'Update password'
              : 'Verify & sign in'}
          </button>

          {(step === 'signin' || step === 'signup') && (
            <>
              <div className="relative my-1 flex items-center justify-center">
                <span className="h-px w-full bg-[#24242B]" />
                <span className="absolute bg-[#121215] px-2 font-mono text-[9.5px] uppercase text-[#71717A]">
                  or
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setInfo(
                    'Google Sign-In requires a Google Cloud OAuth Client ID connected to your Cognito User Pool Hosted UI. Use email sign-in right now, or ask me to configure Google OAuth.',
                  )
                }
                className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[#24242B] bg-[#18181D] text-xs font-medium text-[#F4F4F5] transition hover:bg-[#222229]"
              >
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden="true">
                  <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.4H12v4.5h6.5a5.6 5.6 0 01-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z" />
                  <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.2 0-5.8-2.1-6.8-5H1.2v3.1A12 12 0 0012 24z" />
                  <path fill="#FBBC05" d="M5.2 14.2a7.2 7.2 0 010-4.4V6.7H1.2a12 12 0 000 10.6l4-3.1z" />
                  <path fill="#EA4335" d="M12 4.8c1.8 0 3.4.6 4.6 1.8l3.5-3.5A12 12 0 001.2 6.7l4 3.1c1-2.9 3.6-5 6.8-5z" />
                </svg>
                Continue with Google
              </button>
            </>
          )}
        </form>

        <div className="mt-4 flex items-center justify-between border-t border-[#24242B] pt-3 text-[11px] text-[#A1A1AA]">
          {step === 'signin' ? (
            <>
              <span>New to Dotted?</span>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setInfo(null);
                  setStep('signup');
                }}
                className="font-medium text-[#A5B4FC] hover:text-white"
              >
                Create account
              </button>
            </>
          ) : (
            <>
              <span>Already have an account?</span>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setInfo(null);
                  setStep('signin');
                }}
                className="font-medium text-[#A5B4FC] hover:text-white"
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
