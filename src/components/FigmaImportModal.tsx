import { useEffect, useState } from 'react';
import { ClipboardPaste, ExternalLink, Figma, Layers, Link2, Loader2, LogOut, X } from 'lucide-react';
import { awsApi, type AwsLayer, type FigmaStatus } from '../lib/awsApi';
import { ensureFreshToken, loadAwsSession } from '../lib/cognitoAuth';

interface FigmaImportModalProps {
  open: boolean;
  projectId: string;
  onClose: () => void;
  onImported: (layers: AwsLayer[], fileName: string) => void;
}

export function FigmaImportModal({ open, projectId, onClose, onImported }: FigmaImportModalProps) {
  const [status, setStatus] = useState<FigmaStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [figmaUrl, setFigmaUrl] = useState('');
  const [importAllPages, setImportAllPages] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);

  const getToken = async () => {
    const session = loadAwsSession();
    if (!session) return null;
    const fresh = await ensureFreshToken(session);
    return fresh?.idToken ?? null;
  };

  const loadStatus = async () => {
    const token = await getToken();
    if (!token) {
      setSignedOut(true);
      setStatus(null);
      return;
    }
    setSignedOut(false);
    setLoadingStatus(true);
    setError(null);
    try {
      const next = await awsApi.figmaStatus(token);
      setStatus(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check Figma status.');
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadStatus();
    }
  }, [open]);

  if (!open) return null;

  const handleConnect = async () => {
    const token = await getToken();
    if (!token) {
      setSignedOut(true);
      return;
    }
    setConnecting(true);
    setError(null);
    try {
      const { authorizeUrl } = await awsApi.figmaConnect(token);
      window.location.href = authorizeUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start Figma OAuth.');
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    const token = await getToken();
    if (!token) return;
    setError(null);
    try {
      await awsApi.figmaDisconnect(token);
      setStatus((prev) => (prev ? { ...prev, connected: false, accountEmail: null, accountHandle: null } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disconnect Figma.');
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getToken();
    if (!token) {
      setSignedOut(true);
      return;
    }
    if (!figmaUrl.trim()) {
      setError('Paste a Figma file or frame link.');
      return;
    }
    setImporting(true);
    setError(null);
    try {
      const res = await awsApi.figmaImport(token, projectId, {
        url: figmaUrl.trim(),
        importAllPages,
      });
      onImported(res.layers, res.fileName);
      setFigmaUrl('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Figma import failed.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="figma-modal-title"
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-[#24242B] bg-[#121215] p-6 text-[#F4F4F5] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#24242B] bg-[#1A1A1F]">
              <Figma className="h-5 w-5 text-[#A5B4FC]" />
            </div>
            <div>
              <h2 id="figma-modal-title" className="text-base font-semibold tracking-tight">
                Import from Figma
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                Snapshots every page and frame as immutable 2x PNGs stored privately in S3.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#A1A1AA] transition hover:bg-[#1A1A1F] hover:text-[#F4F4F5]"
            aria-label="Close Figma import dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {signedOut ? (
          <div className="rounded-xl border border-[#24242B] bg-[#0A0A0B] p-4 text-sm text-[#A1A1AA]">
            Sign in from the dashboard first so Dotted can link your own Figma account securely on the server.
          </div>
        ) : loadingStatus ? (
          <div className="flex items-center gap-2 rounded-xl border border-[#24242B] bg-[#0A0A0B] p-4 text-sm text-[#A1A1AA]">
            <Loader2 className="h-4 w-4 animate-spin text-[#A5B4FC]" />
            Checking Figma connection...
          </div>
        ) : (
          <div className="space-y-4">
            {/* Connection card */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#24242B] bg-[#0A0A0B] p-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-medium">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      status?.connected ? 'bg-[#10B981]' : status?.configured ? 'bg-[#F59E0B]' : 'bg-[#71717A]'
                    }`}
                  />
                  <span>
                    {status?.connected
                      ? `Connected as ${status.accountHandle || status.accountEmail || 'Figma user'}`
                      : status?.configured
                        ? 'Not connected'
                        : 'OAuth app setup needed'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#A1A1AA]">
                  {status?.connected
                    ? 'Read-only access (file_content:read). Tokens stay encrypted on the server.'
                    : status?.configured
                      ? 'Each designer connects their own Figma account via OAuth.'
                      : 'Add /dotted/FIGMA_CLIENT_ID, /dotted/FIGMA_CLIENT_SECRET, and /dotted/FIGMA_REDIRECT_URI in AWS SSM.'}
                </p>
              </div>
              {status?.connected ? (
                <div className="flex shrink-0 items-center gap-2">
                  <a
                    href="https://www.figma.com/files"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1F] border border-[#2C2C38] px-3 py-1.5 text-xs font-medium text-[#F4F4F5] transition hover:border-[#6366F1]/60 hover:text-white"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-[#A5B4FC]" />
                    Open Figma
                  </a>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#24242B] bg-[#1A1A1F] px-3 py-1.5 text-xs text-[#A1A1AA] transition hover:text-[#F4F4F5]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Disconnect
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleConnect}
                  disabled={connecting || !status?.configured}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#4F46E5] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#4338CA] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {connecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ExternalLink className="h-3.5 w-3.5" />}
                  Connect Figma
                </button>
              )}
            </div>

            {status?.connected && (
              <div className="rounded-xl border border-[#24242B] bg-[#1A1A1F]/40 px-3.5 py-2.5 text-[11px] text-[#A1A1AA]">
                <span className="font-medium text-[#F4F4F5]">How to pick a file:</span>{' '}
                Click <span className="text-[#A5B4FC]">Open Figma</span>, open your design file, click{' '}
                <span className="text-[#F4F4F5]">Share → Copy link</span>, then paste it below. (Figma does not offer a public file-browser API for third-party web apps.)
              </div>
            )}

            {/* Import form */}
            <form onSubmit={handleImport} className="space-y-4">
              <div>
                <label htmlFor="figma-url" className="mb-1.5 block text-xs font-medium text-[#F4F4F5]">
                  Figma file or frame link
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71717A]" />
                    <input
                      id="figma-url"
                      type="url"
                      autoFocus={Boolean(status?.connected)}
                      value={figmaUrl}
                      onChange={(e) => setFigmaUrl(e.target.value)}
                      placeholder="https://www.figma.com/design/abc123/Project-Name"
                      disabled={!status?.connected || importing}
                      className="h-10 w-full rounded-lg border border-[#24242B] bg-[#0A0A0B] pl-9 pr-3 text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#6366F1] focus:outline-none disabled:opacity-50"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!status?.connected || importing}
                    onClick={async () => {
                      setError(null);
                      try {
                        const text = await navigator.clipboard.readText();
                        if (text.trim()) {
                          setFigmaUrl(text.trim());
                        } else {
                          setError('Your clipboard is empty. Copy a Figma file link first.');
                        }
                      } catch {
                        setError('Clipboard access blocked. Press Ctrl+V inside the link box.');
                      }
                    }}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-[#24242B] bg-[#1A1A1F] px-3 text-xs font-medium text-[#D4D4D8] transition hover:border-[#3F3F4A] hover:text-white disabled:opacity-50"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5 text-[#A5B4FC]" />
                    Paste
                  </button>
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#24242B] bg-[#1A1A1F]/50 p-3">
                <input
                  type="checkbox"
                  checked={importAllPages}
                  onChange={(e) => setImportAllPages(e.target.checked)}
                  disabled={!status?.connected || importing}
                  className="mt-0.5 h-4 w-4 rounded border-[#24242B] accent-[#6366F1]"
                />
                <div className="text-xs">
                  <div className="flex items-center gap-1.5 font-medium text-[#F4F4F5]">
                    <Layers className="h-3.5 w-3.5 text-[#A5B4FC]" />
                    Import all pages and frames
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#A1A1AA]">
                    Copies every top-level frame across all pages into the canvas (up to 40 frames per import, 2x PNG with SHA-256 fingerprint). Uncheck to import only the linked node.
                  </p>
                </div>
              </label>

              {error && (
                <div className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#FCA5A5]">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-[#24242B] px-3.5 py-2 text-xs text-[#A1A1AA] transition hover:bg-[#1A1A1F] hover:text-[#F4F4F5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!status?.connected || importing || !figmaUrl.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#4338CA] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {importing ? 'Snapshotting frames...' : 'Import PNG snapshots'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
