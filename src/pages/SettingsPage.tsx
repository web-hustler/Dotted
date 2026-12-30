import { Link } from 'react-router-dom';
import { ArrowLeft, Settings } from 'lucide-react';
import { DottedLogo } from '@/components/DottedLogo';
import { useAuth } from '@/contexts/AuthContext';

export function SettingsPage() {
  const { user, isConfigured } = useAuth();

  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <header className="border-b border-border bg-canvas">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between px-6">
          <div className="flex items-center gap-6">
            <DottedLogo />
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to projects
            </Link>
          </div>
          <span className="text-xs text-text-secondary">{user?.email}</span>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-6 py-8">
        <div className="flex items-center gap-2.5">
          <Settings className="h-5 w-5 text-accent-text" aria-hidden="true" />
          <h1 className="text-xl font-semibold tracking-tight">Studio settings</h1>
        </div>

        <div className="mt-6 space-y-4">
          <section className="rounded-panel border border-border bg-surface p-5">
            <h2 className="text-sm font-medium text-text-primary">Profile</h2>
            <dl className="mt-3 grid grid-cols-2 gap-4 text-xs">
              <div>
                <dt className="text-text-secondary">Display name</dt>
                <dd className="mt-1 text-text-primary">{user?.fullName ?? '-'}</dd>
              </div>
              <div>
                <dt className="text-text-secondary">Email</dt>
                <dd className="font-mono-tabular mt-1 text-text-primary">{user?.email ?? '-'}</dd>
              </div>
              <div>
                <dt className="text-text-secondary">Plan tier</dt>
                <dd className="mt-1 text-text-primary">Free (1 active project, 2 revisions)</dd>
              </div>
              <div>
                <dt className="text-text-secondary">Task language</dt>
                <dd className="mt-1 text-text-primary">English (en)</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-panel border border-border bg-surface p-5">
            <h2 className="text-sm font-medium text-text-primary">Environment</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
              Supabase connection:{' '}
              <span
                className={
                  isConfigured ? 'font-medium text-status-resolved' : 'font-medium text-status-open'
                }
              >
                {isConfigured ? 'Connected' : 'Not configured (local mock preview)'}
              </span>
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
