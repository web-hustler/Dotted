import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CircleDot,
  Clock,
  FolderPlus,
  Lock,
  LogOut,
  MapPin,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { DottedLogo } from '@/components/DottedLogo';
import { ConflictBadge, StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/contexts/AuthContext';
import type { ProjectBucket } from '@/lib/domain';
import { MOCK_PROJECTS, type MockProject } from '@/lib/mockData';

const BUCKETS: Array<{
  key: ProjectBucket;
  label: string;
  description: string;
}> = [
  {
    key: 'needs_you',
    label: 'Needs you',
    description: 'Client feedback or conflicts waiting on action',
  },
  {
    key: 'waiting_on_client',
    label: 'Waiting on client',
    description: 'Published links currently in review',
  },
  {
    key: 'approved',
    label: 'Approved',
    description: 'Locked sign-offs with immutable receipts',
  },
];

function formatRelativeDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function ProjectCard({ project }: { project: MockProject }) {
  const limitReached = project.revisionsUsed >= project.revisionLimit;

  return (
    <article className="group flex flex-col rounded-panel border border-border bg-surface p-5 transition-colors hover:border-text-secondary/30">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono-tabular text-[11px] uppercase tracking-wider text-text-secondary">
            {project.id}
          </p>
          <h3 className="mt-1 truncate text-[15px] font-medium text-text-primary">
            {project.title}
          </h3>
          <p className="mt-0.5 text-xs text-text-secondary">{project.clientName}</p>
        </div>
        <span className="font-mono-tabular shrink-0 rounded-control border border-border bg-elevated px-2 py-0.5 text-xs text-text-primary">
          {project.latestVersionLabel}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <StatusBadge status={project.status} />
        <ConflictBadge count={project.conflicts} />
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 border-t border-border pt-4 text-xs">
        <div>
          <span className="text-text-secondary">Open pins</span>
          <p className="font-mono-tabular mt-0.5 flex items-center gap-1.5 text-text-primary">
            <MapPin className="h-3.5 w-3.5 text-status-open" aria-hidden="true" />
            {project.openPins}
          </p>
        </div>
        <div>
          <span className="text-text-secondary">Revisions</span>
          <p className="font-mono-tabular mt-0.5 text-text-primary">
            {limitReached
              ? 'Included revisions used'
              : `${project.revisionsUsed} of ${project.revisionLimit}`}
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-[11px] text-text-secondary">
        <span className="truncate">Approver: {project.finalApproverName}</span>
        <span className="font-mono-tabular shrink-0">{formatRelativeDate(project.updatedAt)}</span>
      </div>
    </article>
  );
}

export function DashboardPage() {
  const { user, signOut } = useAuth();
  const [activeBucket, setActiveBucket] = useState<'all' | ProjectBucket>('all');
  const projects = MOCK_PROJECTS;

  const visibleBuckets =
    activeBucket === 'all' ? BUCKETS : BUCKETS.filter((b) => b.key === activeBucket);

  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <header className="sticky top-0 z-20 border-b border-border bg-canvas/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between px-6">
          <div className="flex items-center gap-6">
            <DottedLogo />
            <nav aria-label="Main navigation" className="flex items-center gap-1">
              <Link
                to="/dashboard"
                className="rounded-control bg-elevated px-3 py-1.5 text-xs font-medium text-text-primary"
              >
                Projects
              </Link>
              <Link
                to="/settings"
                className="inline-flex items-center gap-1.5 rounded-control px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                Settings
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {user?.isDemo && (
              <span className="inline-flex items-center gap-1.5 rounded-control border border-status-open/30 bg-status-open/10 px-2.5 py-1 text-[11px] font-medium text-status-open">
                <CircleDot className="h-3 w-3" aria-hidden="true" />
                Mock data · Phase 1 preview
              </span>
            )}
            <span className="text-xs text-text-secondary">{user?.email}</span>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex h-8 items-center gap-1.5 rounded-control border border-border bg-surface px-3 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-6 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-text-primary">
              Projects
            </h1>
            <p className="mt-1 text-sm text-text-secondary">
              Phase 1 foundation is active. Board uploads, pins, and client magic links arrive in Phase 2.
            </p>
          </div>

          <button
            type="button"
            disabled
            title="Enabled in Phase 2 (uploads & layers)"
            className="inline-flex h-9 items-center gap-2 rounded-control bg-accent-fill/50 px-4 text-sm font-medium text-white/70 cursor-not-allowed"
          >
            <FolderPlus className="h-4 w-4" aria-hidden="true" />
            New project
          </button>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2 border-b border-border pb-4">
          <button
            type="button"
            onClick={() => setActiveBucket('all')}
            className={`rounded-control px-3 py-1.5 text-xs font-medium transition-colors ${
              activeBucket === 'all'
                ? 'bg-elevated text-text-primary border border-border'
                : 'text-text-secondary hover:text-text-primary border border-transparent'
            }`}
          >
            All ({projects.length})
          </button>
          {BUCKETS.map((bucket) => {
            const count = projects.filter((p) => p.bucket === bucket.key).length;
            return (
              <button
                key={bucket.key}
                type="button"
                onClick={() => setActiveBucket(bucket.key)}
                className={`rounded-control px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeBucket === bucket.key
                    ? 'bg-elevated text-text-primary border border-border'
                    : 'text-text-secondary hover:text-text-primary border border-transparent'
                }`}
              >
                {bucket.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="mt-6 space-y-8">
          {visibleBuckets.map((bucket) => {
            const items = projects.filter((p) => p.bucket === bucket.key);
            return (
              <section key={bucket.key}>
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-text-primary">{bucket.label}</h2>
                    <p className="text-xs text-text-secondary">{bucket.description}</p>
                  </div>
                  <span className="font-mono-tabular text-xs text-text-secondary">
                    {items.length} {items.length === 1 ? 'project' : 'projects'}
                  </span>
                </div>

                {items.length === 0 ? (
                  <div className="rounded-panel border border-dashed border-border bg-surface/40 px-6 py-10 text-center text-xs text-text-secondary">
                    No projects in {bucket.label.toLowerCase()}.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {items.map((project) => (
                      <ProjectCard key={project.id} project={project} />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>

        <section className="mt-10 grid grid-cols-1 gap-4 border-t border-border pt-6 md:grid-cols-3">
          <div className="rounded-panel border border-border bg-surface p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-status-resolved">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Schema &amp; RLS Ready
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
              15 domain tables, default-deny RLS policies, and zero anon access defined in{' '}
              <span className="font-mono-tabular text-text-primary">
                supabase/migrations/0001_initial_schema.sql
              </span>
              .
            </p>
          </div>

          <div className="rounded-panel border border-border bg-surface p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-accent-text">
              <Lock className="h-4 w-4" aria-hidden="true" />
              Immutable Lock Triggers
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
              Database triggers reject edits on locked versions, approvals, and events.
              Atomic first-wins approval RPC included.
            </p>
          </div>

          <div className="rounded-panel border border-border bg-surface p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-text-primary">
              <Clock className="h-4 w-4 text-status-open" aria-hidden="true" />
              Next Up: Phase 2
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
              Flat 2D proofing board, layer uploads, numbered percentage pins, magic links,
              and autosaved review docks.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
