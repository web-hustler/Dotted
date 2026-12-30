import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertCircle, ArrowRight, Info } from 'lucide-react';
import { DottedLogo } from '@/components/DottedLogo';
import { useAuth } from '@/contexts/AuthContext';

export function LoginPage() {
  const navigate = useNavigate();
  const { signIn, signInDemo, isConfigured } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    const result = await signIn(email, password);
    setSubmitting(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    navigate('/dashboard', { replace: true });
  };

  const handleDemo = () => {
    signInDemo();
    navigate('/dashboard', { replace: true });
  };

  return (
    <div className="dotted-grid-bg flex min-h-screen flex-col items-center justify-center bg-canvas px-6 py-12">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="w-full max-w-[400px]"
      >
        <div className="mb-8 flex flex-col items-center text-center">
          <DottedLogo />
          <h1 className="mt-5 text-xl font-semibold tracking-tight text-text-primary">
            Sign in to your studio
          </h1>
          <p className="mt-1.5 text-sm text-text-secondary">
            Client proofing, structured feedback, and locked sign-off.
          </p>
        </div>

        <div className="rounded-panel border border-border bg-surface p-6">
          {!isConfigured && (
            <div className="mb-5 flex gap-2.5 rounded-card border border-status-open/30 bg-status-open/10 p-3 text-xs leading-relaxed text-text-primary">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-status-open" aria-hidden="true" />
              <div>
                <p className="font-medium text-status-open">Local preview mode</p>
                <p className="mt-0.5 text-text-secondary">
                  Supabase env keys are not set yet. Sample projects on the dashboard are
                  mock data until you add <span className="font-mono-tabular">VITE_SUPABASE_URL</span>{' '}
                  and <span className="font-mono-tabular">VITE_SUPABASE_ANON_KEY</span>.
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-text-secondary">
                Work email
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@studio.com"
                className="h-10 w-full rounded-control border border-border bg-elevated px-3 text-sm text-text-primary placeholder:text-text-secondary/50 focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="password" className="text-xs font-medium text-text-secondary">
                  Password
                </label>
                <Link
                  to="/reset-password"
                  className="text-xs text-accent-text hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="h-10 w-full rounded-control border border-border bg-elevated px-3 text-sm text-text-primary placeholder:text-text-secondary/50 focus:border-accent focus:outline-none"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-control border border-status-conflict/30 bg-status-conflict/10 p-2.5 text-xs text-status-conflict"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex h-10 w-full items-center justify-center rounded-control bg-accent-fill px-4 text-sm font-medium text-white transition-colors hover:bg-accent disabled:opacity-50"
            >
              {submitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          {!isConfigured && (
            <button
              type="button"
              onClick={handleDemo}
              className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-control border border-border bg-elevated px-4 text-sm font-medium text-text-primary transition-colors hover:border-text-secondary/40"
            >
              Open local preview (mock data)
              <ArrowRight className="h-4 w-4 text-accent-text" aria-hidden="true" />
            </button>
          )}
        </div>

        <p className="mt-5 text-center text-xs text-text-secondary">
          New to Dotted?{' '}
          <Link to="/signup" className="font-medium text-accent-text hover:underline">
            Create a designer account
          </Link>
        </p>
      </motion.div>
    </div>
  );
}
