import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, MapPin, Mic, MousePointer2, Send, Square, X } from 'lucide-react';
import { awsApi, type AwsComment, type AwsLayer, type AwsPin, type AwsProject } from '@/lib/awsApi';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { DottedLoader } from '@/components/DottedLoader';
import { OnboardingTour, type TourStep } from '@/components/OnboardingTour';

const CLIENT_TOUR_STEPS: TourStep[] = [
  {
    title: 'Enter your name first',
    description: 'No account needed. Add your name here so your designer knows who left each comment or pin.',
    target: '[data-tour="client-name"]',
    preferredSide: 'bottom',
  },
  {
    title: 'Drop numbered pins anywhere',
    description: 'Switch to Pin mode, then click directly on any spot of a frame to point out an exact change.',
    target: '[data-tour="client-tools"]',
    preferredSide: 'bottom',
  },
  {
    title: 'Approve & lock when ready',
    description: 'Click Approve & Lock to confirm via emailed code and receive an immutable Approval Receipt.',
    target: '[data-tour="client-approve"]',
    preferredSide: 'bottom',
  },
];

type CommentTag = 'note' | 'question' | 'urgent';

const FALLBACK_LAYERS: Array<{ id: string; name: string; pageName: string; dims: string; sha256?: string; imageUrl?: string }> = [
  { id: 'hero', name: 'Hero', pageName: 'Sample', dims: '1440 x 900' },
  { id: 'cards', name: 'Cards', pageName: 'Sample', dims: '1440 x 820' },
  { id: 'footer', name: 'Footer', pageName: 'Sample', dims: '1440 x 420' },
];

export function GuestReviewPage({ token }: { token: string }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [project, setProject] = useState<AwsProject | null>(null);
  const [locked, setLocked] = useState(false);
  const [receipt, setReceipt] = useState<{ receiptId: string; approverName: string; approvedAtUtc: string } | null>(null);
  const [layers, setLayers] = useState<AwsLayer[]>([]);
  const [pins, setPins] = useState<AwsPin[]>([]);
  const [comments, setComments] = useState<AwsComment[]>([]);
  const [deckIntro, setDeckIntro] = useState<AwsComment | null>(null);
  const [authorName, setAuthorName] = useState<string>(() => {
    try {
      return window.localStorage.getItem('dotted.guestName.v1') || '';
    } catch {
      return '';
    }
  });

  // Tool & interaction state
  const [tool, setTool] = useState<'select' | 'pin'>('pin');
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [pendingPin, setPendingPin] = useState<{ layerId: string; layerName: string; x: number; y: number } | null>(null);
  const [pendingPinText, setPendingPinText] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  // Per-frame dock state
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [draftTags, setDraftTags] = useState<Record<string, CommentTag>>({});
  const [busyLayer, setBusyLayer] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Audio recording state (2 min limit)
  const [recordingFor, setRecordingFor] = useState<string | null>(null);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);

  // Approval OTP modal state
  const [showApprove, setShowApprove] = useState(false);
  const [approveStep, setApproveStep] = useState<'email' | 'code'>('email');
  const [approverName, setApproverName] = useState('');
  const [approverEmail, setApproverEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [approveBusy, setApproveBusy] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);
  const [showReceipt, setShowReceipt] = useState(false);
  const [replayTour, setReplayTour] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await awsApi.guestGetBoard(token);
        if (cancelled) return;
        setProject(res.project);
        setLocked(res.locked);
        setReceipt(res.receipt);
        setLayers(res.layers ?? []);
        setPins(res.pins ?? []);
        const allComments = res.comments ?? [];
        const intro = allComments.find(
          (c) => c.artboardId === '__deck_intro__' && c.type === 'audio' && Boolean(c.audioDataUrl),
        ) ?? null;
        setDeckIntro(intro);
        setComments(allComments.filter((c) => c.artboardId !== '__deck_intro__'));
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'This review link is invalid or expired.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, [token]);

  const displayLayers =
    layers.length > 0
      ? layers.map((l) => ({
          id: l.id,
          name: l.name,
          pageName: l.pageName,
          dims: `${l.width}x${l.height}`,
          sha256: l.sha256,
          imageUrl: l.imageUrl,
        }))
      : FALLBACK_LAYERS;

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 3000);
  };

  const rememberName = (val: string) => {
    setAuthorName(val);
    try {
      window.localStorage.setItem('dotted.guestName.v1', val);
    } catch {
      // ignore storage errors
    }
  };

  const handleAddComment = async (e: FormEvent, layerId: string, layerName: string) => {
    e.preventDefault();
    if (locked) return;
    const name = authorName.trim();
    const text = (drafts[layerId] || '').trim();
    if (!name) {
      showNotice('Enter your name in the top bar before commenting.');
      return;
    }
    if (!text) return;
    const tag: CommentTag = draftTags[layerId] || 'note';
    setBusyLayer(layerId);
    try {
      const res = await awsApi.guestAddComment(token, {
        artboardId: layerId,
        text,
        tag,
        type: 'text',
        authorName: name,
      });
      setComments((prev) => [...prev, res.comment]);
      setDrafts((prev) => ({ ...prev, [layerId]: '' }));
      showNotice(`${tag.toUpperCase()} added on ${layerName}`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Could not post comment.');
    } finally {
      setBusyLayer(null);
    }
  };

  const stopRecording = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const toggleVoiceRecord = async (layerId: string, layerName: string) => {
    if (locked) return;
    if (recordingFor === layerId) {
      stopRecording();
      return;
    }
    if (recordingFor) {
      stopRecording();
    }
    const name = authorName.trim();
    if (!name) {
      showNotice('Enter your name in the top bar before recording an audio note.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showNotice('Audio recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 16000 })
        : new MediaRecorder(stream);
      recordChunksRef.current = [];
      recordStartRef.current = Date.now();
      setRecordSeconds(0);
      setRecordingFor(layerId);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const elapsedSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const duration = `${Math.floor(elapsedSec / 60)}:${String(elapsedSec % 60).padStart(2, '0')}`;
        const blob = new Blob(recordChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setRecordingFor(null);
        setRecordSeconds(0);

        const reader = new FileReader();
        reader.onloadend = async () => {
          const audioDataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!audioDataUrl) return;
          const tag: CommentTag = draftTags[layerId] || 'note';
          setBusyLayer(layerId);
          try {
            const res = await awsApi.guestAddComment(token, {
              artboardId: layerId,
              type: 'audio',
              tag,
              text: `Voice note (${duration})`,
              duration,
              audioDataUrl,
              authorName: name,
            });
            setComments((prev) => [...prev, res.comment]);
            showNotice(`Audio note saved on ${layerName}`);
          } catch (err) {
            showNotice(err instanceof Error ? err.message : 'Audio note was too large to save.');
          } finally {
            setBusyLayer(null);
          }
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      recordTimerRef.current = window.setInterval(() => {
        const next = Math.floor((Date.now() - recordStartRef.current) / 1000);
        setRecordSeconds(next);
        if (next >= 120) stopRecording();
      }, 500);
    } catch {
      showNotice('Microphone access denied. Allow mic permissions to record.');
      setRecordingFor(null);
    }
  };

  const handleFrameClick = (e: React.MouseEvent<HTMLDivElement>, layerId: string, layerName: string) => {
    if (locked || tool !== 'pin') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(4, Math.min(96, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const y = Math.max(4, Math.min(96, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    setPendingPinText('');
    setPendingPin({ layerId, layerName, x, y });
  };

  const handleConfirmPin = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!pendingPin) return;
    const name = authorName.trim();
    if (!name) {
      showNotice('Please enter your name to save this pin.');
      return;
    }
    const text = pendingPinText.trim();
    if (!text) return;
    setSavingPin(true);
    try {
      const res = await awsApi.guestAddPin(token, {
        artboardId: pendingPin.layerId,
        x: pendingPin.x,
        y: pendingPin.y,
        text,
        authorName: name,
      });
      setPins((prev) => [...prev, res.pin]);
      setSelectedPinId(res.pin.id);
      showNotice(`Dropped pin #${pins.length + 1} on ${pendingPin.layerName}`);
      setPendingPin(null);
      setPendingPinText('');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Could not save pin.');
    } finally {
      setSavingPin(false);
    }
  };

  const computeLayerFingerprints = async (): Promise<Record<string, string>> => {
    const out: Record<string, string> = {};
    for (const layer of displayLayers) {
      if (layer.sha256) {
        out[layer.id] = layer.sha256.slice(0, 16);
        continue;
      }
      const payload = `${project?.id ?? ''}|${project?.version ?? 'V1'}|${layer.id}|${layer.dims}`;
      if (typeof crypto !== 'undefined' && crypto.subtle) {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
        out[layer.id] = Array.from(new Uint8Array(buf))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('')
          .slice(0, 16);
      }
    }
    return out;
  };

  const handleRequestOtp = async (e: FormEvent) => {
    e.preventDefault();
    setApproveError(null);
    setApproveBusy(true);
    try {
      await awsApi.requestApprovalCode(token, {
        name: approverName.trim() || authorName.trim(),
        email: approverEmail.trim().toLowerCase(),
      });
      setApproveStep('code');
      showNotice(`Approval code sent to ${approverEmail.trim()}`);
    } catch (err) {
      setApproveError(err instanceof Error ? err.message : 'Could not send code.');
    } finally {
      setApproveBusy(false);
    }
  };

  const handleConfirmOtp = async (e: FormEvent) => {
    e.preventDefault();
    setApproveError(null);
    setApproveBusy(true);
    try {
      const layerFingerprints = await computeLayerFingerprints();
      const res = await awsApi.confirmApproval(token, {
        code: otpCode.trim(),
        layerFingerprints,
      });
      const r = res.receipt as {
        receiptId: string;
        approverName: string;
        approverEmail: string;
        approvedAtUtc: string;
      };
      setReceipt(r);
      setLocked(true);
      setShowApprove(false);
      setShowReceipt(true);
      showNotice(`Approved & locked (${r.receiptId})`);
    } catch (err) {
      setApproveError(err instanceof Error ? err.message : 'Invalid or expired code.');
    } finally {
      setApproveBusy(false);
    }
  };

  if (loading) {
    return <DottedLoader label="Opening client review board..." />;
  }

  if (error || !project) {
    return (
      <NotFoundPage
        title="Review link unavailable"
        description={error || 'This client review link may have expired, been revoked, or does not exist.'}
      />
    );
  }

  const selectedPin = pins.find((p) => p.id === selectedPinId) ?? null;

  return (
    <div className="min-h-screen bg-[#0A0A0B] text-[#F4F4F5]">
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-[#24242B] bg-[#121215]/95 px-6 backdrop-blur-md">
        <div className="flex items-center gap-3 min-w-0">
          <div className="grid h-6 w-6 shrink-0 grid-cols-2 gap-0.5 rounded-md border border-[#2E2E3A] bg-[#18181D] p-1">
            <span className="rounded-full bg-[#F4F4F5]" />
            <span className="rounded-full bg-[#6366F1]" />
            <span className="rounded-full bg-[#71717A]" />
            <span className="rounded-full bg-[#F4F4F5]" />
          </div>
          <span className="truncate text-sm font-medium">{project.title}</span>
          <span className="font-mono text-[10px] rounded border border-[#24242B] bg-[#1A1A1F] px-1.5 py-0.5 text-[#A5B4FC]">
            {project.version}
          </span>
          <span className="hidden lg:inline font-mono text-[10px] text-[#71717A]">
            {project.revisionsUsed} / {project.revisionsLimit} revisions
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setReplayTour(true)}
            title="Show quick guide"
            aria-label="Show quick guide"
            className="inline-flex h-8 items-center justify-center rounded-lg border border-[#24242B] bg-[#0A0A0B] px-3 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5]"
          >
            Guide
          </button>
          {!locked && (
            <>
              <div data-tour="client-tools" className="hidden sm:flex items-center rounded-lg border border-[#24242B] bg-[#0A0A0B] p-0.5">
                <button
                  type="button"
                  onClick={() => setTool('select')}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                    tool === 'select' ? 'bg-[#1A1A1F] text-[#F4F4F5]' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                  }`}
                >
                  <MousePointer2 className="h-3.5 w-3.5" />
                  Select
                </button>
                <button
                  type="button"
                  onClick={() => setTool('pin')}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                    tool === 'pin' ? 'bg-[#4F46E5] text-white' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                  }`}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  Pin
                </button>
              </div>
              <input
                type="text"
                data-tour="client-name"
                value={authorName}
                onChange={(e) => rememberName(e.target.value)}
                placeholder="Your name to comment..."
                aria-label="Your name"
                className="h-8 w-44 rounded-lg border border-[#24242B] bg-[#0A0A0B] px-2.5 text-xs text-[#F4F4F5] placeholder:text-[#52525B] focus:border-[#6366F1] focus:outline-none"
              />
            </>
          )}
          {locked && receipt ? (
            <button
              type="button"
              onClick={() => setShowReceipt(true)}
              className="rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-1 font-mono text-[11px] text-[#10B981] hover:bg-[#10B981]/20"
            >
              Receipt · {receipt.receiptId}
            </button>
          ) : (
            <button
              type="button"
              data-tour="client-approve"
              onClick={() => {
                setApproveError(null);
                setApproveStep('email');
                setApproverName((n) => n || authorName);
                setShowApprove(true);
              }}
              className="rounded-lg bg-[#4F46E5] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#4338CA] transition active:scale-[0.98]"
            >
              Approve &amp; Lock
            </button>
          )}
        </div>
      </header>

      {notice && (
        <div role="status" className="fixed bottom-4 right-4 z-40 rounded-lg border border-[#24242B] bg-[#1A1A1F] px-3.5 py-2 text-xs text-[#F4F4F5] shadow-xl">
          {notice}
        </div>
      )}

      {/* Selected Pin Details Card */}
      {selectedPin && (
        <div className="fixed bottom-4 left-4 z-30 w-80 rounded-xl border border-[#24242B] bg-[#121215]/95 p-3.5 shadow-2xl backdrop-blur-md">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <span
                className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                  selectedPin.status === 'resolved'
                    ? 'bg-[#10B981] text-[#0A0A0B]'
                    : 'bg-[#F59E0B] text-[#0A0A0B]'
                }`}
              >
                {selectedPin.status === 'resolved' ? <Check className="h-3 w-3" /> : pins.indexOf(selectedPin) + 1}
              </span>
              <span className="font-medium text-[#F4F4F5]">{selectedPin.author}</span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedPinId(null)}
              className="text-[#71717A] hover:text-[#F4F4F5]"
              aria-label="Close pin details"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#D4D4D8]">{selectedPin.text}</p>
          <p className="mt-1.5 font-mono text-[10px] text-[#71717A]">
            {selectedPin.status === 'resolved' ? 'Resolved' : 'Open'} · {Math.round(selectedPin.x)}%, {Math.round(selectedPin.y)}%
          </p>
        </div>
      )}

      {/* Prominent Whole-Deck Designer Intro Banner (first thing clients see, never autoplays) */}
      {deckIntro && deckIntro.audioDataUrl && (
        <div className="border-b border-[#6366F1]/25 bg-gradient-to-r from-[#141422] via-[#12121A] to-[#141422] px-6 py-3.5">
          <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#6366F1]/40 bg-[#4F46E5]/20 text-[#A5B4FC]">
                <Mic className="h-4 w-4" />
              </span>
              <div>
                <p className="flex items-center gap-2 text-xs font-semibold text-[#F4F4F5]">
                  <span>Start here · Designer intro</span>
                  {deckIntro.duration && (
                    <span className="rounded bg-[#4F46E5]/20 px-1.5 py-0.5 font-mono text-[10px] text-[#A5B4FC]">
                      {deckIntro.duration}
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  Quick overview from {deckIntro.author} before you review the frames below.
                </p>
              </div>
            </div>
            <audio controls src={deckIntro.audioDataUrl} className="h-9 w-full max-w-md" />
          </div>
        </div>
      )}

      {/* Horizontal / Wrapped Frame Canvas */}
      <main className="overflow-x-auto px-8 py-10">
        <div className="flex items-start gap-8 pb-8">
          {displayLayers.map((layer) => {
            const layerPins = pins.filter((p) => p.artboardId === layer.id);
            const layerComments = comments.filter((c) => c.artboardId === layer.id);
            const currentTag: CommentTag = draftTags[layer.id] || 'note';
            const isRec = recordingFor === layer.id;

            return (
              <section key={layer.id} className="w-[380px] shrink-0 flex flex-col gap-3">
                {/* Frame header */}
                <div className="flex items-center justify-between gap-2 px-0.5 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="shrink-0 rounded border border-[#24242B] bg-[#1A1A1F] px-1.5 py-0.5 text-[10px] font-medium text-[#A5B4FC]">
                      {layer.pageName}
                    </span>
                    <span className="truncate font-medium text-[#F4F4F5]">{layer.name}</span>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-[#71717A]">{layer.dims}</span>
                </div>

                {/* Interactive Frame with Pin Drop */}
                <div
                  onClick={(e) => handleFrameClick(e, layer.id, layer.name)}
                  title={locked ? 'Version is locked' : tool === 'pin' ? 'Click anywhere to drop a pin' : 'Switch to Pin mode to drop a pin'}
                  className={`relative w-full overflow-hidden rounded-xl border border-[#24242B] shadow-2xl transition ${
                    layer.imageUrl
                      ? 'bg-[#121215]'
                      : layer.id === 'footer'
                        ? 'aspect-[4/3] bg-[#1C1B19] p-5 text-[#EAE6DE]'
                        : 'aspect-[4/3] bg-[#F5F2EB] p-5 text-[#1C1B19]'
                  } ${!locked && tool === 'pin' ? 'cursor-crosshair hover:border-[#6366F1]/70' : 'cursor-default'}`}
                >
                  {layer.imageUrl ? (
                    <>
                      <img
                        src={layer.imageUrl}
                        alt={`${layer.pageName} - ${layer.name}`}
                        className="block h-auto w-full select-none pointer-events-none"
                        draggable={false}
                      />
                      <div className="flex items-center justify-between border-t border-[#24242B] bg-[#0A0A0B]/90 px-3 py-1.5 text-[10px] font-mono text-[#71717A]">
                        <span>PNG 2x snapshot</span>
                        {layer.sha256 && <span title={layer.sha256}>SHA {layer.sha256.slice(0, 8)}</span>}
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-[10px] font-mono uppercase tracking-widest opacity-60">{layer.name}</p>
                      <h2 className="mt-2 text-lg font-medium tracking-tight">
                        {layer.id === 'hero'
                          ? project.title
                          : layer.id === 'cards'
                            ? 'Key highlights & layout'
                            : 'Contact & footer'}
                      </h2>
                      <p className="mt-1 text-xs opacity-65">
                        {locked ? 'Approved and locked.' : 'Click in Pin mode to leave exact feedback.'}
                      </p>
                    </>
                  )}

                  {layerPins.map((p, idx) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPinId(p.id);
                      }}
                      style={{
                        left: `${p.x}%`,
                        top: `${p.y}%`,
                        animation: 'pinPop 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                      }}
                      title={`${p.author}: ${p.text}`}
                      className={`absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border text-[10px] font-bold shadow-lg transition ${
                        p.status === 'resolved'
                          ? 'bg-[#10B981] text-[#0A0A0B] border-[#065F46]'
                          : 'bg-[#F59E0B] text-[#0A0A0B] border-[#92400E]'
                      } ${selectedPinId === p.id ? 'z-20 scale-125 ring-2 ring-white/80' : 'z-10 hover:scale-110'}`}
                    >
                      {p.status === 'resolved' ? '✓' : idx + 1}
                    </button>
                  ))}
                </div>

                {/* Full Interactive Bottom Review Dock */}
                <div className="rounded-xl border border-[#24242B] bg-[#121215] p-4 space-y-3">
                  {!locked && (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {(['note', 'question', 'urgent'] as CommentTag[]).map((t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => setDraftTags((prev) => ({ ...prev, [layer.id]: t }))}
                              className={`rounded-md border px-2.5 py-1 text-[11px] font-medium capitalize transition active:scale-[0.97] ${
                                currentTag === t
                                  ? t === 'urgent'
                                    ? 'bg-[#EF4444]/15 border-[#EF4444]/60 text-[#FCA5A5]'
                                    : t === 'question'
                                      ? 'bg-[#F59E0B]/15 border-[#F59E0B]/60 text-[#FCD34D]'
                                      : 'bg-[#6366F1]/15 border-[#6366F1]/60 text-[#A5B4FC]'
                                  : 'bg-[#1A1A1F] border-[#24242B] text-[#A1A1AA] hover:text-[#F4F4F5]'
                              }`}
                            >
                              {t}
                            </button>
                          ))}
                        </div>
                        {isRec && (
                          <span className="font-mono text-[10px] text-[#EF4444] animate-pulse">
                            REC {Math.floor(recordSeconds / 60)}:{String(recordSeconds % 60).padStart(2, '0')} / 2:00
                          </span>
                        )}
                      </div>

                      <form onSubmit={(e) => void handleAddComment(e, layer.id, layer.name)} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={drafts[layer.id] || ''}
                          onChange={(e) => setDrafts((prev) => ({ ...prev, [layer.id]: e.target.value }))}
                          placeholder={`Write a ${currentTag} on ${layer.name}...`}
                          className="h-10 min-w-0 flex-1 rounded-lg border border-[#24242B] bg-[#0A0A0B] px-3 text-[13px] text-[#F4F4F5] placeholder:text-[#71717A] transition focus:border-[#6366F1] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={busyLayer === layer.id}
                          className="flex h-10 items-center justify-center rounded-lg border border-[#24242B] bg-[#1A1A1F] px-3 text-xs font-medium text-[#F4F4F5] transition hover:border-[#3F3F4A] active:scale-[0.97] disabled:opacity-50"
                          title="Send comment"
                        >
                          <Send className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleVoiceRecord(layer.id, layer.name)}
                          disabled={busyLayer === layer.id}
                          title={isRec ? 'Stop and send audio note' : 'Record audio note (AI transcribes audio, max 2 min)'}
                          className={`flex h-10 w-10 items-center justify-center rounded-lg border transition active:scale-[0.97] disabled:opacity-50 ${
                            isRec
                              ? 'bg-[#EF4444]/15 border-[#EF4444] text-[#EF4444] animate-pulse'
                              : 'bg-[#1A1A1F] border-[#24242B] text-[#A5B4FC] hover:border-[#3F3F4A]'
                          }`}
                        >
                          {isRec ? <Square className="h-3.5 w-3.5" /> : <Mic className="h-4 w-4" />}
                        </button>
                      </form>
                      <p className="text-[10px] text-[#71717A]">
                        AI may transcribe recorded audio notes for the designer (2 min max).
                      </p>
                    </>
                  )}

                  {layerComments.length === 0 ? (
                    <p className="text-[11px] text-[#71717A]">
                      No comments yet on {layer.name}.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {layerComments.map((c) => (
                        <div key={c.id} className="rounded-lg border border-[#24242B] bg-[#0A0A0B] p-2.5 text-[11px] space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[10px] text-[#A1A1AA]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="truncate font-medium text-[#E4E4E7]">{c.author}</span>
                              {c.tag && (
                                <span
                                  className={`rounded px-1.5 py-0.5 font-mono text-[9px] uppercase ${
                                    c.tag === 'urgent'
                                      ? 'bg-[#EF4444]/15 text-[#FCA5A5]'
                                      : c.tag === 'question'
                                        ? 'bg-[#F59E0B]/15 text-[#FCD34D]'
                                        : 'bg-[#6366F1]/15 text-[#A5B4FC]'
                                  }`}
                                >
                                  {c.tag}
                                </span>
                              )}
                            </div>
                            <span className="shrink-0 font-mono">
                              {new Date(c.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          {c.type === 'audio' && c.audioDataUrl ? (
                            <audio controls src={c.audioDataUrl} className="h-8 w-full" />
                          ) : (
                            <p className="text-[#D4D4D8]">{c.text}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </main>

      {/* New Pin Comment Composer Modal */}
      {pendingPin && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add pin comment"
          onClick={() => setPendingPin(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={(e) => void handleConfirmPin(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-[#24242B] bg-[#121215] p-5 text-[#F4F4F5] shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#F59E0B] text-[11px] font-bold text-[#0A0A0B]">
                  {pins.length + 1}
                </span>
                <h2 className="text-sm font-semibold">New pin on {pendingPin.layerName}</h2>
              </div>
              <button
                type="button"
                onClick={() => setPendingPin(null)}
                className="text-[#A1A1AA] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {!authorName.trim() && (
              <input
                type="text"
                required
                value={authorName}
                onChange={(e) => rememberName(e.target.value)}
                placeholder="Your name"
                className="h-9 w-full rounded-lg border border-[#24242B] bg-[#0A0A0B] px-3 text-xs text-[#F4F4F5] focus:border-[#6366F1] focus:outline-none"
              />
            )}
            <textarea
              autoFocus
              required
              rows={3}
              value={pendingPinText}
              onChange={(e) => setPendingPinText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  void handleConfirmPin();
                }
              }}
              placeholder="What should change at this spot?"
              className="w-full resize-none rounded-lg border border-[#24242B] bg-[#0A0A0B] p-3 text-xs text-[#F4F4F5] placeholder:text-[#71717A] focus:border-[#6366F1] focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="font-mono text-[10px] text-[#71717A]">Ctrl+Enter to save</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPendingPin(null)}
                  className="rounded-lg border border-[#24242B] px-3 py-1.5 text-xs text-[#A1A1AA] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPin || !pendingPinText.trim()}
                  className="rounded-lg bg-[#4F46E5] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#4338CA] disabled:opacity-50"
                >
                  {savingPin ? 'Saving...' : 'Save pin'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Approval OTP Modal */}
      {showApprove && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Approve and lock version"
          onClick={() => setShowApprove(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-[#24242B] bg-[#121215] p-6 text-[#F4F4F5] shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {approveStep === 'email' ? 'Approve & Lock Version' : 'Enter 6-digit Code'}
              </h2>
              <button
                type="button"
                onClick={() => setShowApprove(false)}
                className="rounded px-1.5 py-0.5 text-xs text-[#A1A1AA] hover:text-white"
              >
                ✕
              </button>
            </div>

            {approveStep === 'email' ? (
              <form onSubmit={(e) => void handleRequestOtp(e)} className="space-y-3">
                <p className="text-[11px] text-[#A1A1AA]">
                  We&apos;ll email a one-time code to verify your approval and lock{' '}
                  <span className="font-mono text-[#F4F4F5]">{project.version}</span>.
                </p>
                <input
                  type="text"
                  required
                  value={approverName}
                  onChange={(e) => setApproverName(e.target.value)}
                  placeholder="Full name"
                  className="h-9 w-full rounded-lg border border-[#24242B] bg-[#0A0A0B] px-3 text-xs text-[#F4F4F5] focus:border-[#6366F1] focus:outline-none"
                />
                <input
                  type="email"
                  required
                  value={approverEmail}
                  onChange={(e) => setApproverEmail(e.target.value)}
                  placeholder="approver@company.com"
                  className="h-9 w-full rounded-lg border border-[#24242B] bg-[#0A0A0B] px-3 text-xs text-[#F4F4F5] focus:border-[#6366F1] focus:outline-none"
                />
                {approveError && <p className="text-[11px] text-[#EF4444]">{approveError}</p>}
                <button
                  type="submit"
                  disabled={approveBusy}
                  className="h-9 w-full rounded-lg bg-[#4F46E5] text-xs font-medium text-white hover:bg-[#4338CA] disabled:opacity-50"
                >
                  {approveBusy ? 'Sending code...' : 'Email verification code'}
                </button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleConfirmOtp(e)} className="space-y-3">
                <p className="text-[11px] text-[#A1A1AA]">
                  Enter the 6-digit code sent to <span className="text-[#F4F4F5]">{approverEmail}</span>.
                </p>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="123456"
                  className="h-9 w-full rounded-lg border border-[#24242B] bg-[#0A0A0B] px-3 font-mono text-xs tracking-widest text-[#F4F4F5] focus:border-[#6366F1] focus:outline-none"
                />
                {approveError && <p className="text-[11px] text-[#EF4444]">{approveError}</p>}
                <button
                  type="submit"
                  disabled={approveBusy}
                  className="h-9 w-full rounded-lg bg-[#10B981] text-xs font-semibold text-[#0A0A0B] hover:opacity-90 disabled:opacity-50"
                >
                  {approveBusy ? 'Locking version...' : 'Confirm & Lock Approval'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Immutable Approval Receipt Modal */}
      {showReceipt && receipt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Approval Receipt"
          onClick={() => setShowReceipt(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[#10B981]/30 bg-[#121215] p-6 text-[#F4F4F5] shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-widest text-[#10B981]">
                  Approval Receipt
                </p>
                <h2 className="mt-1 font-mono text-xl font-semibold">{receipt.receiptId}</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowReceipt(false)}
                className="rounded px-1.5 py-0.5 text-xs text-[#A1A1AA] hover:text-white"
              >
                ✕
              </button>
            </div>
            <dl className="space-y-2 border-y border-[#24242B] py-3 text-xs">
              <div className="flex justify-between gap-4">
                <dt className="text-[#71717A]">Project</dt>
                <dd className="text-right font-medium">{project.title}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#71717A]">Version</dt>
                <dd className="font-mono text-[#A5B4FC]">{project.version}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#71717A]">Approved by</dt>
                <dd className="text-right">{receipt.approverName}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#71717A]">Timestamp (UTC)</dt>
                <dd className="font-mono text-[11px]">{receipt.approvedAtUtc}</dd>
              </div>
            </dl>
            <p className="text-[10.5px] text-[#71717A]">
              This Approval Receipt records a locked design sign-off inside Dotted. It is not a legal e-signature.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg bg-[#4F46E5] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#4338CA]"
              >
                Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}
      <OnboardingTour
        storageKey="dotted.tour.client.v1"
        label="Client guide"
        steps={CLIENT_TOUR_STEPS}
        forceOpen={replayTour}
        onClose={() => setReplayTour(false)}
      />
    </div>
  );
}
