import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { DottedLogo } from '@/components/DottedLogo';
import { getSupabaseClient } from '@/lib/supabase';

export function ResetPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const supabase = getSupabaseClient();
    if (!supabase) {
      setError('Password reset requires Supabase configuration in .env.local.');
      return;
    }
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    });
    if (resetError) {
      setError(resetError.message);
      return;
    }
    setSent(true);
  };

  return (
    <div className="dotted-grid-bg flex min-h-screen flex-col items-center justify-center bg-canvas px-6 py-12">
      <div className="w-full max-w-[400px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <DottedLogo />
          <h1 className="mt-5 text-xl font-semibold tracking-tight text-text-primary">
            Reset your password
          </h1>
          <p className="mt-1.5 text-sm text-text-secondary">
            We will send a reset link to your studio email.
          </p>
        </div>

        <div className="rounded-panel border border-border bg-surface p-6">
          {sent ? (
            <div className="flex flex-col items-center py-4 text-center">
              <CheckCircle2 className="h-8 w-8 text-status-resolved" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-text-primary">Check your email</p>
              <p className="mt-1 text-xs text-text-secondary">
                If an account exists for {email}, a reset link is on the way.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-text-secondary">
                  Work email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@studio.com"
                  className="h-10 w-full rounded-control border border-border bg-elevated px-3 text-sm text-text-primary placeholder:text-text-secondary/50 focus:border-accent focus:outline-none"
                />
              </div>
              {error && (
                <p role="alert" className="text-xs text-status-conflict">
                  {error}
                </p>
              )}
              <button
                type="submit"
                className="flex h-10 w-full items-center justify-center rounded-control bg-accent-fill px-4 text-sm font-medium text-white transition-colors hover:bg-accent"
              >
                Send reset link
              </button>
            </form>
          )}
        </div>

        <p className="mt-5 text-center text-xs text-text-secondary">
          <Link to="/login" className="font-medium text-accent-text hover:underline">
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
