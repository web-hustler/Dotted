import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { loadLocalState, saveLocalState, STORAGE_KEYS } from '@/lib/localStore';
import { OnboardingTour, type TourStep } from '@/components/OnboardingTour';

const DASHBOARD_TOUR_STEPS: TourStep[] = [
  {
    title: 'Sign in to save your work',
    description: 'Create your designer account or sign in to sync projects, Figma frames, and client feedback in the cloud.',
    target: '[data-tour="dash-auth"]',
    preferredSide: 'bottom',
  },
  {
    title: 'Create your first project',
    description: 'Start a fresh review board with its own revision limit, share link, and version history.',
    target: '[data-tour="dash-new"]',
    preferredSide: 'bottom',
  },
  {
    title: 'Switch between Board, Bulk & List',
    description: 'Use Board view for client status columns, Bulk for large multi-screen sets, or List for quick scanning.',
    target: '[data-tour="dash-views"]',
    preferredSide: 'bottom',
  },
];
import {
  Activity,
  Archive,
  ArrowUpRight,
  Check,
  CheckCircle2,
  CircleDot,
  Clock,
  Copy,
  CreditCard,
  FolderKanban,
  Info,
  LayoutGrid,
  Link2,
  List,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';

export interface DashboardProject {
  id: string;
  title: string;
  client: string;
  status: 'needs-you' | 'waiting' | 'approved';
  version: string;
  openPins: number;
  revisionsUsed: number;
  revisionsLimit: number;
  updatedAt: string;
  accent: string;
  screenCount?: number;
  sizeMb?: number;
}

type DashSection = 'projects' | 'activity' | 'links' | 'plan';
type DashSort = 'updated' | 'pins' | 'title';
type DashTemplate = 'Web Launch' | 'Product Page' | 'Brand Lookbook' | 'Blank';

interface ShareLinkRow {
  projectId: string;
  projectTitle: string;
  tokenPreview: string;
  expiresIn: string;
  status: 'active' | 'revoked';
  views: number;
}

interface ActivityRow {
  id: string;
  projectTitle: string;
  actor: string;
  action: string;
  timestamp: string;
  tone: 'amber' | 'indigo' | 'emerald' | 'red';
}

interface StudioDashboardProps {
  projects: DashboardProject[];
  awsEmail: string | null;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onToggleArchive?: (projectId: string, archived: boolean) => void;
  onRenameProject?: (projectId: string, title: string) => void;
  onDuplicateProject?: (projectId: string) => void;
  onDeleteProject?: (projectId: string) => void;
  onCopyShareLink?: (projectId: string) => void;
  onCreateProject: (proj: DashboardProject) => void;
  onOpenStudio: (projectId: string) => void;
  onOpenBoard: (projectId: string) => void;
  onToast: (msg: string) => void;
}

const INITIAL_ACTIVITY: ActivityRow[] = [
  {
    id: 'act-1',
    projectTitle: 'Solstice Botanicals · Web Launch',
    actor: 'Rohan (Co-founder)',
    action: 'Flagged a possible conflict on Pin #2 regarding CTA button contrast.',
    timestamp: '10:28 AM',
    tone: 'red',
  },
  {
    id: 'act-2',
    projectTitle: 'Solstice Botanicals · Web Launch',
    actor: 'Meera (Client)',
    action: 'Left a 0:18 voice note on Cards layer (auto-transcribed, 1 draft task).',
    timestamp: '10:40 AM',
    tone: 'indigo',
  },
  {
    id: 'act-3',
    projectTitle: 'Solstice Botanicals · Web Launch',
    actor: 'Meera (Client)',
    action: 'Dropped Pin #4 on Footer requesting the Bengaluru studio address.',
    timestamp: '11:02 AM',
    tone: 'amber',
  },
  {
    id: 'act-4',
    projectTitle: 'Atelier Verge · Lookbook',
    actor: 'Ananya Verma',
    action: 'Approved & locked V2 with immutable receipt #AP-9842F.',
    timestamp: 'Dec 21, 2026',
    tone: 'emerald',
  },
];

const COLUMNS: Array<{
  key: 'needs-you' | 'waiting' | 'approved';
  title: string;
  dot: string;
  badgeText: string;
  badgeCls: string;
}> = [
  {
    key: 'needs-you',
    title: 'Needs you',
    dot: 'bg-[#F59E0B]',
    badgeText: 'Needs you',
    badgeCls: 'border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#F59E0B]',
  },
  {
    key: 'waiting',
    title: 'Waiting on client',
    dot: 'bg-[#A5B4FC]',
    badgeText: 'In review',
    badgeCls: 'border-[#6366F1]/30 bg-[#6366F1]/10 text-[#A5B4FC]',
  },
  {
    key: 'approved',
    title: 'Approved',
    dot: 'bg-[#10B981]',
    badgeText: 'Locked',
    badgeCls: 'border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]',
  },
];

export function StudioDashboard({
  projects,
  awsEmail,
  onOpenAuth,
  onSignOut,
  onToggleArchive,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onCopyShareLink,
  onCreateProject,
  onOpenStudio,
  onOpenBoard,
  onToast,
}: StudioDashboardProps) {
  const [section, setSection] = useState<DashSection>('projects');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'needs-you' | 'waiting' | 'approved'>('all');
  const [sortBy, setSortBy] = useState<DashSort>('updated');
  const [viewMode, setViewMode] = useState<'board' | 'list' | 'bulk'>('board');
  const [showArchived, setShowArchived] = useState(false);
  const [replayTour, setReplayTour] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<DashboardProject | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<DashboardProject | null>(null);
  const [archivedIds, setArchivedIds] = useState<string[]>(() =>
    loadLocalState(STORAGE_KEYS.archivedProjects, []),
  );
  useEffect(() => {
    saveLocalState(STORAGE_KEYS.archivedProjects, archivedIds);
  }, [archivedIds]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [revokedLinks, setRevokedLinks] = useState<string[]>(() =>
    loadLocalState(STORAGE_KEYS.revokedLinks, []),
  );
  useEffect(() => {
    saveLocalState(STORAGE_KEYS.revokedLinks, revokedLinks);
  }, [revokedLinks]);

  // New project modal
  const [showNewModal, setShowNewModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newClient, setNewClient] = useState('');
  const [newTemplate, setNewTemplate] = useState<DashTemplate>('Web Launch');
  const [newLimit, setNewLimit] = useState(2);

  const liveProjects = useMemo(
    () => projects.filter((p) => (showArchived ? archivedIds.includes(p.id) : !archivedIds.includes(p.id))),
    [projects, archivedIds, showArchived],
  );

  const filteredProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = liveProjects.filter((p) => {
      const okFilter = filter === 'all' || p.status === filter;
      const okQuery =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.client.toLowerCase().includes(q) ||
        p.version.toLowerCase().includes(q);
      return okFilter && okQuery;
    });
    if (sortBy === 'pins') return [...list].sort((a, b) => b.openPins - a.openPins);
    if (sortBy === 'title') return [...list].sort((a, b) => a.title.localeCompare(b.title));
    return list;
  }, [liveProjects, filter, query, sortBy]);

  const shareLinks: ShareLinkRow[] = useMemo(
    () =>
      projects.map((p, idx) => ({
        projectId: p.id,
        projectTitle: p.title,
        tokenPreview: `${window.location.host}/r/${p.id.slice(-6)}…${['9f2a', '4c1b', '7e8d'][idx % 3]}`,
        expiresIn: idx === 2 ? 'Locked' : `${30 - idx * 6} days`,
        status: revokedLinks.includes(p.id) ? 'revoked' : 'active',
        views: 14 - idx * 4,
      })),
    [projects, revokedLinks],
  );

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId],
  );

  const totalOpenPins = projects.reduce((s, p) => s + p.openPins, 0);
  const needsYouCount = projects.filter((p) => p.status === 'needs-you' && !archivedIds.includes(p.id)).length;
  const approvedCount = projects.filter((p) => p.status === 'approved' && !archivedIds.includes(p.id)).length;
  const activeCount = projects.filter((p) => !archivedIds.includes(p.id)).length;
  const visibleColumns = filter === 'all' ? COLUMNS : COLUMNS.filter((c) => c.key === filter);

  const handleCopyLink = (projectId: string) => {
    setCopiedId(projectId);
    if (onCopyShareLink) {
      onCopyShareLink(projectId);
    } else {
      const url = `${window.location.origin}/r/${projectId}`;
      navigator.clipboard?.writeText(url).catch(() => {});
      onToast(`Copied link: ${url}`);
    }
    window.setTimeout(() => setCopiedId((cur) => (cur === projectId ? null : cur)), 1800);
  };

  const toggleArchive = (projectId: string) => {
    const willArchive = !archivedIds.includes(projectId);
    setArchivedIds((prev) =>
      willArchive ? [...prev, projectId] : prev.filter((id) => id !== projectId),
    );
    if (selectedProjectId === projectId) setSelectedProjectId(null);
    setOpenMenuId(null);
    onToggleArchive?.(projectId, willArchive);
    if (!onToggleArchive) {
      onToast(willArchive ? 'Archived project' : 'Restored project from archive');
    }
  };

  const toggleRevokeLink = (projectId: string) => {
    setRevokedLinks((prev) => {
      const next = prev.includes(projectId) ? prev.filter((id) => id !== projectId) : [...prev, projectId];
      onToast(
        next.includes(projectId)
          ? 'Client link revoked (saved locally)'
          : 'Client link regenerated & active (saved locally)',
      );
      return next;
    });
  };

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const accentMap: Record<DashTemplate, string> = {
      'Web Launch': '#C8A97E',
      'Product Page': '#A5B4FC',
      'Brand Lookbook': '#6EE7B7',
      Blank: '#94A3B8',
    };
    onCreateProject({
      id: `proj-${Date.now()}`,
      title: `${title} · ${newTemplate}`,
      client: newClient.trim() || 'Client Studio',
      status: 'waiting',
      version: 'V1',
      openPins: 0,
      revisionsUsed: 0,
      revisionsLimit: newLimit,
      updatedAt: 'Just now',
      accent: accentMap[newTemplate],
    });
    setNewTitle('');
    setNewClient('');
    setShowNewModal(false);
    setSection('projects');
  };

  return (
    <div className="flex min-h-screen w-full bg-[#0A0A0B] text-[#F4F4F5]">
      {/* Left Studio Sidebar */}
      <aside className="sticky top-0 flex h-screen w-[232px] shrink-0 flex-col border-r border-[#1F1F26] bg-[#0F0F12]">
        <div className="flex h-16 items-center gap-2.5 px-5 border-b border-[#1F1F26]">
          <div className="grid h-7 w-7 grid-cols-2 gap-[3px] rounded-lg border border-[#2A2A34] bg-[#18181D] p-[7px]">
            <span className="rounded-full bg-[#F4F4F5]" />
            <span className="rounded-full bg-[#6366F1]" />
            <span className="rounded-full bg-[#52525B]" />
            <span className="rounded-full bg-[#F4F4F5]" />
          </div>
          <div>
            <p className="text-sm font-semibold leading-none tracking-tight">Dotted</p>
            <p className="mt-1 font-mono text-[10px] text-[#71717A]">Studio Workspace</p>
          </div>
        </div>

        <nav aria-label="Dashboard sections" className="flex-1 space-y-1 p-3">
          {([
            { id: 'projects', label: 'Projects', icon: FolderKanban, count: activeCount },
            { id: 'activity', label: 'Recent Activity', icon: Activity, count: INITIAL_ACTIVITY.length },
            { id: 'links', label: 'Client Links', icon: Link2, count: shareLinks.filter((l) => l.status === 'active').length },
            { id: 'plan', label: 'Studio & Plan', icon: CreditCard },
          ] as Array<{ id: DashSection; label: string; icon: typeof FolderKanban; count?: number }>).map(
            (item) => {
              const IconComp = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition ${
                    active
                      ? 'bg-[#1A1A22] text-[#F4F4F5] border border-[#2A2A35]'
                      : 'border border-transparent text-[#A1A1AA] hover:bg-[#16161B] hover:text-[#F4F4F5]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <IconComp className={`h-4 w-4 ${active ? 'text-[#A5B4FC]' : 'text-[#71717A]'}`} />
                    {item.label}
                  </span>
                  {item.count !== undefined && (
                    <span className="font-mono text-[10px] text-[#71717A]">{item.count}</span>
                  )}
                </button>
              );
            },
          )}
        </nav>

        {/* Bottom Plan Usage Card */}
        <div className="m-3 rounded-xl border border-[#24242B] bg-[#141419] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#F4F4F5]">Free Plan</span>
            <span className="font-mono text-[10px] text-[#A5B4FC]">Preview</span>
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[10px] text-[#A1A1AA]">
              <span>Active projects</span>
              <span className="font-mono">{activeCount} / 3 mock</span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-[#24242B]">
              <div
                className="h-full rounded-full bg-[#6366F1]"
                style={{ width: `${Math.min(100, (activeCount / 3) * 100)}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSection('plan')}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#2C2C36] bg-[#1B1B22] py-1.5 text-[11px] font-medium text-[#F4F4F5] hover:bg-[#23232C] transition"
          >
            <Sparkles className="h-3 w-3 text-[#A5B4FC]" />
            View Studio Pro
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#1F1F26] bg-[#0A0A0B]/90 px-8 backdrop-blur-md">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717A]" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (section !== 'projects') setSection('projects');
              }}
              placeholder="Search projects, clients, or versions…"
              aria-label="Search projects"
              className="h-9 w-full rounded-lg border border-[#24242B] bg-[#121216] pl-9 pr-3 text-xs text-[#F4F4F5] placeholder:text-[#71717A] focus:border-[#6366F1] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2.5">
            {awsEmail ? (
              <div className="hidden xl:inline-flex items-center gap-2 rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-1 text-[10.5px] font-medium text-[#10B981]">
                <CircleDot className="h-3 w-3" />
                <span className="max-w-[160px] truncate">{awsEmail}</span>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="ml-1 rounded px-1.5 py-0.5 text-[10px] text-[#A1A1AA] hover:bg-white/10 hover:text-white"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-tour="dash-auth"
                onClick={onOpenAuth}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#6366F1]/40 bg-[#4F46E5]/15 px-3 text-xs font-medium text-[#A5B4FC] hover:bg-[#4F46E5]/25 transition"
              >
                <CircleDot className="h-3 w-3" />
                Sign in
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenStudio(projects[0]?.id ?? 'proj-solstice')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#24242B] bg-[#141419] px-3.5 text-xs font-medium text-[#F4F4F5] hover:bg-[#1C1C23] transition"
            >
              Open 3D Studio
              <ArrowUpRight className="h-3.5 w-3.5 text-[#A1A1AA]" />
            </button>
            <button
              type="button"
              onClick={() => setReplayTour(true)}
              title="Show Dashboard guide"
              aria-label="Show Dashboard guide"
              className="inline-flex h-9 items-center justify-center rounded-lg border border-[#24242B] bg-[#141419] px-3 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-[#1C1C23] transition"
            >
              Guide
            </button>
            <button
              type="button"
              data-tour="dash-new"
              onClick={() => setShowNewModal(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#4F46E5] px-3.5 text-xs font-medium text-white hover:bg-[#4338CA] transition"
            >
              <Plus className="h-3.5 w-3.5" />
              New Project
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1260px] flex-1 space-y-7 px-8 py-8">
          {/* PROJECTS SECTION */}
          {section === 'projects' && (
            <>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold tracking-[-0.02em]">
                    {showArchived ? 'Archived Projects' : 'Projects'}
                  </h1>
                  <p className="mt-1 text-xs text-[#A1A1AA]">
                    Manage client proofs, review revision limits, and jump into any board&apos;s 3D studio.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowArchived((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#24242B] bg-[#121216] px-3 py-1.5 text-xs text-[#A1A1AA] hover:text-[#F4F4F5] transition"
                >
                  <Archive className="h-3.5 w-3.5" />
                  {showArchived ? 'Back to active' : `Archived (${archivedIds.length})`}
                </button>
              </div>

              {/* Clean KPI Strip */}
              {!showArchived && (
                <div className="grid grid-cols-4 gap-4">
                  {[
                    { label: 'Active boards', value: activeCount, sub: 'In workspace', color: 'text-[#F4F4F5]', icon: FolderKanban },
                    { label: 'Needs you', value: needsYouCount, sub: 'Feedback waiting', color: 'text-[#F59E0B]', icon: CircleDot },
                    { label: 'Open pins', value: totalOpenPins, sub: 'Across all layers', color: 'text-[#A5B4FC]', icon: Info },
                    { label: 'Approved & locked', value: approvedCount, sub: 'Immutable receipts', color: 'text-[#10B981]', icon: Lock },
                  ].map((stat) => {
                    const StatIcon = stat.icon;
                    return (
                      <div
                        key={stat.label}
                        className="rounded-xl border border-[#1F1F26] bg-[#111115] p-4 flex items-start justify-between"
                      >
                        <div>
                          <p className="text-[11px] font-medium text-[#A1A1AA]">{stat.label}</p>
                          <p className={`mt-1.5 font-mono text-2xl font-semibold ${stat.color}`}>
                            {stat.value}
                          </p>
                          <p className="mt-1 text-[10.5px] text-[#71717A]">{stat.sub}</p>
                        </div>
                        <span className="rounded-lg border border-[#24242B] bg-[#18181E] p-2 text-[#71717A]">
                          <StatIcon className="h-4 w-4" />
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Filter + Sort + Layout Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F1F26] pb-3.5">
                <div className="flex items-center gap-1">
                  {([
                    { key: 'all', label: 'All', count: liveProjects.length },
                    { key: 'needs-you', label: 'Needs you', count: liveProjects.filter((p) => p.status === 'needs-you').length },
                    { key: 'waiting', label: 'Waiting on client', count: liveProjects.filter((p) => p.status === 'waiting').length },
                    { key: 'approved', label: 'Approved', count: liveProjects.filter((p) => p.status === 'approved').length },
                  ] as const).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setFilter(tab.key)}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        filter === tab.key
                          ? 'border-[#32323D] bg-[#1A1A22] text-[#F4F4F5]'
                          : 'border-transparent text-[#A1A1AA] hover:text-[#F4F4F5]'
                      }`}
                    >
                      {tab.label}
                      <span className="font-mono text-[10px] text-[#71717A]">{tab.count}</span>
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <select
                    aria-label="Sort projects"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as DashSort)}
                    className="h-8 rounded-lg border border-[#24242B] bg-[#121216] px-2.5 text-xs text-[#D4D4D8] focus:border-[#6366F1] focus:outline-none"
                  >
                    <option value="updated">Sort: Last updated</option>
                    <option value="pins">Sort: Most open pins</option>
                    <option value="title">Sort: Alphabetical</option>
                  </select>

                  <div data-tour="dash-views" className="flex items-center rounded-lg border border-[#24242B] bg-[#121216] p-0.5">
                    <button
                      type="button"
                      aria-label="Board view"
                      aria-pressed={viewMode === 'board'}
                      onClick={() => setViewMode('board')}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition flex items-center gap-1 ${
                        viewMode === 'board' ? 'bg-[#202028] text-[#F4F4F5]' : 'text-[#71717A] hover:text-[#F4F4F5]'
                      }`}
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                      Board
                    </button>
                    <button
                      type="button"
                      aria-label="Bulk projects shelf"
                      aria-pressed={viewMode === 'bulk'}
                      onClick={() => setViewMode('bulk')}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition flex items-center gap-1 ${
                        viewMode === 'bulk' ? 'bg-[#202028] text-[#F4F4F5]' : 'text-[#71717A] hover:text-[#F4F4F5]'
                      }`}
                    >
                      <FolderKanban className="h-3.5 w-3.5" />
                      Bulk
                    </button>
                    <button
                      type="button"
                      aria-label="List view"
                      aria-pressed={viewMode === 'list'}
                      onClick={() => setViewMode('list')}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition flex items-center gap-1 ${
                        viewMode === 'list' ? 'bg-[#202028] text-[#F4F4F5]' : 'text-[#71717A] hover:text-[#F4F4F5]'
                      }`}
                    >
                      <List className="h-3.5 w-3.5" />
                      List
                    </button>
                  </div>
                </div>
              </div>

              {/* Bulk Shelf View (all projects lined up + workspace memory/screen footprint) */}
              {viewMode === 'bulk' ? (() => {
                const totalScreens = filteredProjects.reduce((s, p) => s + (p.screenCount ?? 3), 0);
                const totalMb = filteredProjects.reduce((s, p) => s + (p.sizeMb ?? 18.4), 0);
                const capPct = Math.min(100, Math.round((totalMb / 500) * 100));
                return (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#22222A] bg-[#111115] px-5 py-3.5">
                      <div className="flex flex-wrap items-center gap-6 text-xs">
                        <div>
                          <span className="text-[#71717A]">Projects lined up</span>
                          <p className="font-mono text-sm font-semibold text-[#F4F4F5]">{filteredProjects.length}</p>
                        </div>
                        <div>
                          <span className="text-[#71717A]">Total design screens</span>
                          <p className="font-mono text-sm font-semibold text-[#A5B4FC]">{totalScreens} screens</p>
                        </div>
                        <div>
                          <span className="text-[#71717A]">Est. asset footprint</span>
                          <p className="font-mono text-sm font-semibold text-[#F4F4F5]">{totalMb.toFixed(1)} MB / 500 MB</p>
                        </div>
                      </div>
                      <div className="w-48 space-y-1">
                        <div className="flex justify-between font-mono text-[10px] text-[#71717A]">
                          <span>Local storage</span>
                          <span>{capPct}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1E1E26]">
                          <div className="h-full rounded-full bg-[#6366F1]" style={{ width: `${capPct}%` }} />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">
                      {filteredProjects.map((proj) => {
                        const sc = proj.screenCount ?? 3;
                        const mb = proj.sizeMb ?? 18.4;
                        const colMeta = COLUMNS.find((c) => c.key === proj.status) ?? COLUMNS[0];
                        return (
                          <article
                            key={proj.id}
                            onClick={() => onOpenBoard(proj.id)}
                            className="flex cursor-pointer flex-col gap-3 rounded-xl border border-[#22222A] bg-[#111115] p-3.5 transition hover:border-[#3A3A4A]"
                          >
                            <div className="relative grid h-24 w-full grid-cols-4 gap-1.5 overflow-hidden rounded-lg border border-[#23232C] bg-[#0A0A0C] p-2 text-left">
                              {Array.from({ length: Math.min(8, sc) }).map((_, i) => (
                                <span
                                  key={i}
                                  className={`rounded-[3px] ${
                                    i % 3 === 0 ? 'bg-[#F5F2EB]/90' : i % 3 === 1 ? 'bg-[#EFECE5]/80' : 'bg-[#22211F]'
                                  }`}
                                  style={i === 0 ? { borderTop: `2px solid ${proj.accent}` } : undefined}
                                />
                              ))}
                              <span className="absolute bottom-1.5 right-1.5 rounded bg-[#121216]/95 border border-[#2C2C38] px-1.5 py-0.5 font-mono text-[9.5px] text-[#A5B4FC]">
                                {sc} screens · {mb.toFixed(0)} MB
                              </span>
                            </div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h3 className="truncate text-xs font-semibold text-[#F4F4F5]">{proj.title}</h3>
                                <p className="text-[11px] text-[#71717A]">{proj.client} · {proj.version}</p>
                              </div>
                              <div className="relative flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${colMeta.badgeCls}`}>
                                  {colMeta.badgeText}
                                </span>
                                <button
                                  type="button"
                                  aria-label="Project options"
                                  onClick={() => setOpenMenuId((cur) => (cur === proj.id ? null : proj.id))}
                                  className="rounded-md p-1 text-[#71717A] hover:bg-[#1E1E26] hover:text-[#F4F4F5]"
                                >
                                  <MoreHorizontal className="h-3.5 w-3.5" />
                                </button>
                                {openMenuId === proj.id && (
                                  <div className="absolute right-0 top-7 z-40 w-48 rounded-xl border border-[#2C2C38] bg-[#16161C] p-1 shadow-2xl">
                                    <button type="button" onClick={() => { setOpenMenuId(null); onOpenBoard(proj.id); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[#E4E4E7] hover:bg-[#22222B]">
                                      <ArrowUpRight className="h-3.5 w-3.5 text-[#A5B4FC]" /> Open canvas
                                    </button>
                                    <button type="button" onClick={() => { setOpenMenuId(null); handleCopyLink(proj.id); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[#E4E4E7] hover:bg-[#22222B]">
                                      <Copy className="h-3.5 w-3.5 text-[#A1A1AA]" /> Copy client link
                                    </button>
                                    <button type="button" onClick={() => { setOpenMenuId(null); setRenameValue(proj.title); setRenameTarget(proj); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[#E4E4E7] hover:bg-[#22222B]">
                                      <Pencil className="h-3.5 w-3.5 text-[#A1A1AA]" /> Rename project
                                    </button>
                                    <button type="button" onClick={() => { setOpenMenuId(null); onDuplicateProject?.(proj.id); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[#E4E4E7] hover:bg-[#22222B]">
                                      <Plus className="h-3.5 w-3.5 text-[#A1A1AA]" /> Duplicate project
                                    </button>
                                    <button type="button" onClick={() => toggleArchive(proj.id)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[#E4E4E7] hover:bg-[#22222B]">
                                      <Archive className="h-3.5 w-3.5 text-[#A1A1AA]" /> {archivedIds.includes(proj.id) ? 'Restore project' : 'Archive project'}
                                    </button>
                                    <div className="my-1 h-px bg-[#24242B]" />
                                    <button type="button" onClick={() => { setOpenMenuId(null); setDeleteTarget(proj); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[#FCA5A5] hover:bg-[#EF4444]/15">
                                      <Trash2 className="h-3.5 w-3.5 text-[#EF4444]" /> Delete project
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </div>
                );
              })() : viewMode === 'board' ? (
                <div className={`grid gap-5 ${visibleColumns.length === 1 ? 'max-w-md grid-cols-1' : 'grid-cols-3'}`}>
                  {visibleColumns.map((col) => {
                    const items = filteredProjects.filter((p) => p.status === col.key);
                    return (
                      <section key={col.key} className="space-y-3">
                        <div className="flex items-center justify-between px-1">
                          <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                            <span className={`h-2 w-2 rounded-full ${col.dot}`} />
                            {col.title}
                          </span>
                          <span className="font-mono text-[11px] text-[#71717A]">{items.length}</span>
                        </div>

                        {items.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-[#24242B] bg-[#111115]/50 px-5 py-10 text-center text-xs text-[#71717A]">
                            Nothing here yet.
                          </div>
                        ) : (
                          items.map((proj) => {
                            const usedPct = Math.min(100, Math.round((proj.revisionsUsed / Math.max(1, proj.revisionsLimit)) * 100));
                            const limitReached = proj.revisionsUsed >= proj.revisionsLimit;
                            const initials = proj.client.slice(0, 2).toUpperCase();

                            return (
                              <article
                                key={proj.id}
                                onClick={() => onOpenBoard(proj.id)}
                                className="flex cursor-pointer flex-col gap-3 rounded-xl border border-[#22222A] bg-[#111115] p-4 transition hover:border-[#3A3A4A]"
                              >
                                {/* Mini 3-layer artwork preview */}
                                <div className="relative grid h-28 w-full grid-cols-3 items-end gap-2 overflow-hidden rounded-lg border border-[#23232C] bg-[#0A0A0C] p-3 text-left">
                                  <div
                                    className="flex h-[88%] flex-col justify-between rounded-[4px] bg-[#F5F2EB] p-1.5"
                                    style={{ borderTop: `3px solid ${proj.accent}` }}
                                  >
                                    <span className="h-1.5 w-7 rounded-full bg-[#1C1B19]/75" />
                                    <span className="h-5 rounded-sm bg-[#DFD7C8]" />
                                  </div>
                                  <div className="grid h-[74%] grid-cols-3 gap-1 rounded-[4px] bg-[#EFECE5] p-1.5">
                                    <span className="rounded-[2px] bg-[#D8D0C2]" />
                                    <span className="rounded-[2px] bg-[#1C1B19]" />
                                    <span className="rounded-[2px] bg-[#D8D0C2]" />
                                  </div>
                                  <div className="flex h-[58%] flex-col justify-between rounded-[4px] bg-[#1C1B19] p-1.5">
                                    <span className="h-1 w-6 rounded-full bg-[#EAE6DE]/60" />
                                    <span className="h-1 w-full rounded-full bg-[#3A3732]" />
                                  </div>
                                  <span className="absolute right-2.5 top-2.5 rounded border border-[#2C2C38] bg-[#121216]/90 px-1.5 py-0.5 font-mono text-[10px] text-[#A5B4FC]">
                                    {proj.version}
                                  </span>
                                </div>

                                {/* Header row */}
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <h3 className="truncate text-sm font-medium text-[#F4F4F5]">
                                      {proj.title}
                                    </h3>
                                    <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#A1A1AA]">
                                      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#1E1E26] font-mono text-[9px] text-[#D4D4D8]">
                                        {initials}
                                      </span>
                                      <span className="truncate">{proj.client}</span>
                                    </div>
                                  </div>
                                  <div
                                    className="relative flex items-center gap-0.5"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      title="Copy client link"
                                      onClick={() => handleCopyLink(proj.id)}
                                      className="rounded-md p-1 text-[#71717A] hover:bg-[#1E1E26] hover:text-[#F4F4F5]"
                                    >
                                      {copiedId === proj.id ? (
                                        <Check className="h-3.5 w-3.5 text-[#10B981]" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      title="Project details"
                                      onClick={() => setSelectedProjectId(proj.id)}
                                      className="rounded-md p-1 text-[#71717A] hover:bg-[#1E1E26] hover:text-[#F4F4F5]"
                                    >
                                      <Info className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label="Project options"
                                      title="More options"
                                      onClick={() => setOpenMenuId((cur) => (cur === proj.id ? null : proj.id))}
                                      className="rounded-md p-1 text-[#71717A] hover:bg-[#1E1E26] hover:text-[#F4F4F5]"
                                    >
                                      <MoreHorizontal className="h-3.5 w-3.5" />
                                    </button>
                                    {openMenuId === proj.id && (
                                      <div className="absolute right-0 top-7 z-40 w-48 rounded-xl border border-[#2C2C38] bg-[#16161C] p-1 shadow-2xl">
                                        <button type="button" onClick={() => { setOpenMenuId(null); onOpenBoard(proj.id); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[#E4E4E7] hover:bg-[#22222B]">
                                          <ArrowUpRight className="h-3.5 w-3.5 text-[#A5B4FC]" /> Open canvas
                                        </button>
                                        <button type="button" onClick={() => { setOpenMenuId(null); handleCopyLink(proj.id); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[#E4E4E7] hover:bg-[#22222B]">
                                          <Copy className="h-3.5 w-3.5 text-[#A1A1AA]" /> Copy client link
                                        </button>
                                        <button type="button" onClick={() => { setOpenMenuId(null); setRenameValue(proj.title); setRenameTarget(proj); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[#E4E4E7] hover:bg-[#22222B]">
                                          <Pencil className="h-3.5 w-3.5 text-[#A1A1AA]" /> Rename project
                                        </button>
                                        <button type="button" onClick={() => { setOpenMenuId(null); onDuplicateProject?.(proj.id); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[#E4E4E7] hover:bg-[#22222B]">
                                          <Plus className="h-3.5 w-3.5 text-[#A1A1AA]" /> Duplicate project
                                        </button>
                                        <button type="button" onClick={() => { setOpenMenuId(null); setSelectedProjectId(proj.id); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[#E4E4E7] hover:bg-[#22222B]">
                                          <Info className="h-3.5 w-3.5 text-[#A1A1AA]" /> Project details
                                        </button>
                                        <button type="button" onClick={() => toggleArchive(proj.id)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[#E4E4E7] hover:bg-[#22222B]">
                                          <Archive className="h-3.5 w-3.5 text-[#A1A1AA]" /> {archivedIds.includes(proj.id) ? 'Restore project' : 'Archive project'}
                                        </button>
                                        <div className="my-1 h-px bg-[#24242B]" />
                                        <button type="button" onClick={() => { setOpenMenuId(null); setDeleteTarget(proj); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[#FCA5A5] hover:bg-[#EF4444]/15">
                                          <Trash2 className="h-3.5 w-3.5 text-[#EF4444]" /> Delete project
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Revision meter */}
                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between text-[11px]">
                                    <span className={limitReached ? 'font-medium text-[#F59E0B]' : 'text-[#A1A1AA]'}>
                                      {limitReached
                                        ? 'Included revisions used'
                                        : `${proj.revisionsUsed} of ${proj.revisionsLimit} revisions`}
                                    </span>
                                    <span className="font-mono text-[#71717A]">{proj.openPins} pins</span>
                                  </div>
                                  <div className="h-1 w-full overflow-hidden rounded-full bg-[#1E1E26]">
                                    <div
                                      className={`h-full rounded-full ${limitReached ? 'bg-[#F59E0B]' : 'bg-[#6366F1]'}`}
                                      style={{ width: `${usedPct}%` }}
                                    />
                                  </div>
                                </div>
                              </article>
                            );
                          })
                        )}
                      </section>
                    );
                  })}
                </div>
              ) : (
                /* List Table View */
                <div className="overflow-hidden rounded-xl border border-[#22222A] bg-[#111115]">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#22222A] text-[10.5px] font-semibold uppercase tracking-wider text-[#71717A]">
                        <th className="px-4 py-3">Project</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Version</th>
                        <th className="px-4 py-3">Revisions</th>
                        <th className="px-4 py-3">Pins</th>
                        <th className="px-4 py-3">Updated</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1F1F26] text-xs">
                      {filteredProjects.map((proj) => {
                        const colMeta = COLUMNS.find((c) => c.key === proj.status) ?? COLUMNS[0];
                        const limitReached = proj.revisionsUsed >= proj.revisionsLimit;
                        return (
                          <tr
                            key={proj.id}
                            onClick={() => setSelectedProjectId(proj.id)}
                            className="cursor-pointer transition hover:bg-[#17171D]"
                          >
                            <td className="px-4 py-3.5">
                              <p className="font-medium text-[#F4F4F5]">{proj.title}</p>
                              <p className="text-[11px] text-[#71717A]">{proj.client}</p>
                            </td>
                            <td className="px-4 py-3.5">
                              <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium ${colMeta.badgeCls}`}>
                                {colMeta.badgeText}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[#A5B4FC]">{proj.version}</td>
                            <td className={`px-4 py-3.5 font-mono ${limitReached ? 'text-[#F59E0B]' : 'text-[#D4D4D8]'}`}>
                              {limitReached ? 'Limit used' : `${proj.revisionsUsed}/${proj.revisionsLimit}`}
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[#D4D4D8]">{proj.openPins}</td>
                            <td className="px-4 py-3.5 font-mono text-[#71717A]">{proj.updatedAt}</td>
                            <td
                              className="px-4 py-3.5 text-right space-x-1.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => onOpenStudio(proj.id)}
                                className="rounded-md border border-[#2C2C36] bg-[#18181F] px-2.5 py-1 text-[11px] font-medium text-[#F4F4F5] hover:bg-[#23232C]"
                              >
                                Studio
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenBoard(proj.id)}
                                className="rounded-md border border-[#6366F1]/30 bg-[#4F46E5]/15 px-2.5 py-1 text-[11px] font-medium text-[#A5B4FC] hover:bg-[#4F46E5]/25"
                              >
                                Canvas
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {/* RECENT ACTIVITY SECTION */}
          {section === 'activity' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-semibold tracking-[-0.02em]">Recent Activity</h1>
                <p className="mt-1 text-xs text-[#A1A1AA]">
                  Live feed of pins, voice notes, conflicts, and locked approval receipts across your studio.
                </p>
              </div>
              <div className="divide-y divide-[#1F1F26] rounded-xl border border-[#22222A] bg-[#111115]">
                {INITIAL_ACTIVITY.map((row) => (
                  <div key={row.id} className="flex items-start justify-between gap-4 p-4">
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-1.5 h-2 w-2 rounded-full ${
                          row.tone === 'red'
                            ? 'bg-[#EF4444]'
                            : row.tone === 'amber'
                            ? 'bg-[#F59E0B]'
                            : row.tone === 'emerald'
                            ? 'bg-[#10B981]'
                            : 'bg-[#6366F1]'
                        }`}
                      />
                      <div>
                        <p className="text-xs text-[#F4F4F5]">
                          <span className="font-medium">{row.actor}</span>{' '}
                          <span className="text-[#A1A1AA]">{row.action}</span>
                        </p>
                        <p className="mt-1 font-mono text-[10.5px] text-[#71717A]">{row.projectTitle}</p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-[#71717A]">{row.timestamp}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* CLIENT LINKS SECTION */}
          {section === 'links' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-semibold tracking-[-0.02em]">Client Share Links</h1>
                <p className="mt-1 text-xs text-[#A1A1AA]">
                  Long, random, expiring magic links. Clients review without creating an account.
                </p>
              </div>
              <div className="overflow-hidden rounded-xl border border-[#22222A] bg-[#111115]">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#22222A] text-[10.5px] font-semibold uppercase tracking-wider text-[#71717A]">
                      <th className="px-4 py-3">Project</th>
                      <th className="px-4 py-3">Magic link</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Expiry</th>
                      <th className="px-4 py-3">Views</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1F1F26] text-xs">
                    {shareLinks.map((link) => (
                      <tr key={link.projectId} className="hover:bg-[#17171D]">
                        <td className="px-4 py-3.5 font-medium text-[#F4F4F5]">{link.projectTitle}</td>
                        <td className="px-4 py-3.5 font-mono text-[11px] text-[#A5B4FC]">{link.tokenPreview}</td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${
                              link.status === 'active'
                                ? 'border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]'
                                : 'border-[#EF4444]/30 bg-[#EF4444]/10 text-[#EF4444]'
                            }`}
                          >
                            {link.status === 'active' ? 'Active' : 'Revoked'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-[#A1A1AA]">{link.expiresIn}</td>
                        <td className="px-4 py-3.5 font-mono text-[#D4D4D8]">{link.views}</td>
                        <td className="px-4 py-3.5 text-right space-x-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyLink(link.projectId)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#2C2C36] bg-[#18181F] px-2.5 py-1 text-[11px] text-[#F4F4F5] hover:bg-[#23232C]"
                          >
                            <Copy className="h-3 w-3" />
                            Copy
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleRevokeLink(link.projectId)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#2C2C36] bg-[#18181F] px-2.5 py-1 text-[11px] text-[#A1A1AA] hover:text-[#F4F4F5]"
                          >
                            {link.status === 'active' ? (
                              <>
                                <Trash2 className="h-3 w-3" />
                                Revoke
                              </>
                            ) : (
                              <>
                                <RefreshCw className="h-3 w-3" />
                                Restore
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STUDIO & PLAN SECTION */}
          {section === 'plan' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-semibold tracking-[-0.02em]">Studio &amp; Plan</h1>
                <p className="mt-1 text-xs text-[#A1A1AA]">
                  Billing is stubbed behind an interface until a payment provider is connected.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-5 max-w-3xl">
                <div className="rounded-xl border border-[#2C2C36] bg-[#111115] p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold">Free</h2>
                    <span className="rounded-full border border-[#2C2C36] bg-[#1A1A22] px-2.5 py-0.5 text-[10px] font-medium text-[#A1A1AA]">
                      Current
                    </span>
                  </div>
                  <p className="font-mono text-2xl font-semibold">
                    $0 <span className="text-xs font-normal text-[#71717A]">/ month</span>
                  </p>
                  <ul className="space-y-2 text-xs text-[#A1A1AA]">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                      1 active project
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                      2 included revisions per project
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                      Immutable Approval Receipts
                    </li>
                  </ul>
                </div>

                <div className="rounded-xl border border-[#6366F1]/40 bg-[#13131A] p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold">Studio Pro</h2>
                    <span className="rounded-full border border-[#6366F1]/30 bg-[#4F46E5]/15 px-2.5 py-0.5 text-[10px] font-medium text-[#A5B4FC]">
                      Recommended
                    </span>
                  </div>
                  <p className="font-mono text-2xl font-semibold">
                    $24 <span className="text-xs font-normal text-[#71717A]">/ month</span>
                  </p>
                  <ul className="space-y-2 text-xs text-[#D4D4D8]">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#A5B4FC]" />
                      Unlimited active projects
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#A5B4FC]" />
                      Custom revision limits &amp; waivers
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#A5B4FC]" />
                      Voice transcription &amp; conflict detection
                    </li>
                  </ul>
                  <button
                    type="button"
                    onClick={() => onToast('Billing provider not connected yet (stubbed in AGENTS.md)')}
                    className="w-full rounded-lg bg-[#4F46E5] py-2 text-xs font-medium text-white hover:bg-[#4338CA] transition"
                  >
                    Upgrade (Stubbed)
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Right Project Details Slide-Over Drawer */}
      {selectedProject && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/45 backdrop-blur-[2px]">
          <div className="flex h-full w-[380px] flex-col border-l border-[#24242B] bg-[#121216] shadow-2xl">
            <div className="flex items-start justify-between border-b border-[#1F1F26] p-5">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                  {selectedProject.id}
                </p>
                <h2 className="mt-1 text-base font-semibold text-[#F4F4F5]">
                  {selectedProject.title}
                </h2>
                <p className="text-xs text-[#A1A1AA]">{selectedProject.client}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProjectId(null)}
                className="rounded-md p-1 text-[#A1A1AA] hover:bg-[#1E1E26] hover:text-[#F4F4F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
              <div className="rounded-xl border border-[#22222A] bg-[#0C0C0F] p-4 space-y-2.5 font-mono">
                <div className="flex justify-between">
                  <span className="text-[#71717A]">Current version</span>
                  <span className="text-[#A5B4FC]">{selectedProject.version}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#71717A]">Open pins</span>
                  <span className="text-[#F4F4F5]">{selectedProject.openPins}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#71717A]">Revisions</span>
                  <span className="text-[#F4F4F5]">
                    {selectedProject.revisionsUsed} / {selectedProject.revisionsLimit}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#71717A]">Updated</span>
                  <span className="text-[#D4D4D8]">{selectedProject.updatedAt}</span>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                  Security &amp; Approver
                </p>
                <div className="flex items-start gap-2.5 rounded-xl border border-[#22222A] bg-[#16161C] p-3.5 text-[#A1A1AA]">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                  <p className="leading-relaxed">
                    Final approval requires an emailed one-time code. Once locked, edits and comments are disabled at the database layer.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                  Quick actions
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const id = selectedProject.id;
                      setSelectedProjectId(null);
                      onOpenStudio(id);
                    }}
                    className="h-9 rounded-lg border border-[#2C2C36] bg-[#1A1A22] font-medium text-[#F4F4F5] hover:bg-[#23232C]"
                  >
                    Open 3D Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const id = selectedProject.id;
                      setSelectedProjectId(null);
                      onOpenBoard(id);
                    }}
                    className="h-9 rounded-lg bg-[#4F46E5] font-medium text-white hover:bg-[#4338CA]"
                  >
                    Inspect Canvas
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyLink(selectedProject.id)}
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-[#24242B] bg-[#0E0E12] text-[#D4D4D8] hover:text-white"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy client review link
                </button>
                <button
                  type="button"
                  onClick={() => toggleArchive(selectedProject.id)}
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-[#24242B] bg-[#0E0E12] text-[#A1A1AA] hover:text-[#F4F4F5]"
                >
                  <Archive className="h-3.5 w-3.5" />
                  {archivedIds.includes(selectedProject.id) ? 'Restore project' : 'Archive project'}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 border-t border-[#1F1F26] px-5 py-3 text-[10.5px] text-[#71717A]">
              <Clock className="h-3.5 w-3.5" />
              All changes are saved locally in this browser.
            </div>
          </div>
        </div>
      )}

      {/* + New Project Modal */}
      {/* Rename project modal */}
      {renameTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Rename project"
          onClick={() => setRenameTarget(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = renameValue.trim();
              if (!trimmed) return;
              onRenameProject?.(renameTarget.id, trimmed);
              setRenameTarget(null);
            }}
            className="w-full max-w-sm rounded-2xl border border-[#24242B] bg-[#121215] p-5 text-[#F4F4F5] shadow-2xl space-y-3"
          >
            <h2 className="text-sm font-semibold">Rename project</h2>
            <input
              type="text"
              autoFocus
              required
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="h-9 w-full rounded-lg border border-[#24242B] bg-[#0A0A0B] px-3 text-xs text-[#F4F4F5] focus:border-[#6366F1] focus:outline-none"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="rounded-lg border border-[#24242B] px-3 py-1.5 text-xs text-[#A1A1AA] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#4F46E5] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#4338CA]"
              >
                Save name
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete project confirmation modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete project"
          onClick={() => setDeleteTarget(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-[#EF4444]/30 bg-[#121215] p-5 text-[#F4F4F5] shadow-2xl space-y-3"
          >
            <h2 className="text-sm font-semibold">Delete project?</h2>
            <p className="text-xs leading-relaxed text-[#A1A1AA]">
              This will permanently remove <span className="font-medium text-[#F4F4F5]">{deleteTarget.title}</span> from your dashboard.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-[#24242B] px-3 py-1.5 text-xs text-[#A1A1AA] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = deleteTarget.id;
                  setDeleteTarget(null);
                  onDeleteProject?.(id);
                }}
                className="rounded-lg bg-[#EF4444] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#DC2626]"
              >
                Delete project
              </button>
            </div>
          </div>
        </div>
      )}

      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-[460px] space-y-5 rounded-2xl border border-[#24242B] bg-[#16161B] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-semibold text-[#F4F4F5]">Create new project</h2>
                <p className="mt-0.5 text-xs text-[#A1A1AA]">
                  Saves a new project locally in this browser so you can open and review it right away.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="text-[#A1A1AA] hover:text-[#F4F4F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="mb-1.5 block text-xs text-[#A1A1AA]">Project name</label>
                <input
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Luma Studio"
                  className="h-9 w-full rounded-lg border border-[#24242B] bg-[#0C0C0F] px-3 text-xs text-[#F4F4F5] focus:border-[#6366F1] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-[#A1A1AA]">Client name</label>
                <input
                  value={newClient}
                  onChange={(e) => setNewClient(e.target.value)}
                  placeholder="e.g. Luma Design Co."
                  className="h-9 w-full rounded-lg border border-[#24242B] bg-[#0C0C0F] px-3 text-xs text-[#F4F4F5] focus:border-[#6366F1] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-[#A1A1AA]">Board template</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['Web Launch', 'Product Page', 'Brand Lookbook', 'Blank'] as const).map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      onClick={() => setNewTemplate(tpl)}
                      className={`h-9 rounded-lg border text-xs font-medium transition ${
                        newTemplate === tpl
                          ? 'border-[#6366F1] bg-[#4F46E5]/15 text-[#A5B4FC]'
                          : 'border-[#24242B] bg-[#0C0C0F] text-[#A1A1AA] hover:text-[#F4F4F5]'
                      }`}
                    >
                      {tpl}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-[#A1A1AA]">
                  Included revisions: <span className="font-mono text-[#F4F4F5]">{newLimit}</span>
                </label>
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={newLimit}
                  onChange={(e) => setNewLimit(Number(e.target.value))}
                  className="w-full accent-[#4F46E5]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="rounded-lg px-4 py-2 text-xs text-[#A1A1AA] hover:text-[#F4F4F5]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-medium text-white hover:bg-[#4338CA]"
              >
                Create project
              </button>
            </div>
          </form>
        </div>
      )}
      <OnboardingTour
        storageKey="dotted.tour.dashboard.v1"
        label="Dashboard"
        steps={DASHBOARD_TOUR_STEPS}
        forceOpen={replayTour}
        onClose={() => setReplayTour(false)}
      />
    </div>
  );
}
