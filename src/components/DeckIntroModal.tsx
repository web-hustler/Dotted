import { useEffect, useRef, useState } from 'react';
import { Mic, RotateCcw, Square, Trash2, X } from 'lucide-react';

export interface DeckIntroAudio {
  id?: string;
  audioDataUrl: string;
  duration: string;
  author: string;
  timestamp: string;
}

interface DeckIntroModalProps {
  open: boolean;
  existing: DeckIntroAudio | null;
  saving?: boolean;
  onClose: () => void;
  onSave: (audioDataUrl: string, duration: string) => void | Promise<void>;
  onDelete?: () => void | Promise<void>;
}

export function DeckIntroModal({ open, existing, saving = false, onClose, onSave, onDelete }: DeckIntroModalProps) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [draftUrl, setDraftUrl] = useState<string | null>(null);
  const [draftDuration, setDraftDuration] = useState<string>('0:00');
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  useEffect(() => {
    if (!open) {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      setRecording(false);
      setSeconds(0);
      setDraftUrl(null);
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const startRecording = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Audio recording is not supported in this browser.');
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
      chunksRef.current = [];
      startRef.current = Date.now();
      setSeconds(0);
      setRecording(true);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const elapsed = Math.max(1, Math.round((Date.now() - startRef.current) / 1000));
        const dur = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setRecording(false);
        setSeconds(0);
        setDraftDuration(dur);

        const reader = new FileReader();
        reader.onloadend = () => {
          const url = typeof reader.result === 'string' ? reader.result : '';
          if (url.length > 260_000) {
            setError('Recording is a bit long to save inline. Try keeping it under 90 seconds.');
            return;
          }
          setDraftUrl(url || null);
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      timerRef.current = window.setInterval(() => {
        const next = Math.floor((Date.now() - startRef.current) / 1000);
        setSeconds(next);
        if (next >= 120) stopRecording();
      }, 400);
    } catch {
      setError('Microphone permission denied. Allow mic access to record an intro.');
      setRecording(false);
    }
  };

  const previewUrl = draftUrl ?? existing?.audioDataUrl ?? null;
  const previewDuration = draftUrl ? draftDuration : existing?.duration ?? '0:00';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Project intro voice note"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ backgroundColor: '#16161D' }}
        className="w-full max-w-md rounded-2xl border border-[#323242] p-6 text-[#F4F4F5] shadow-2xl space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight">Deck intro voice note</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
              Walk your client through the whole deck. Shown at the very top before they explore the frames (never autoplays).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close intro dialog"
            className="rounded-lg p-1.5 text-[#71717A] hover:bg-[#1E1E26] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-xl border border-[#24242B] bg-[#0B0B0E] p-4 space-y-3">
          {recording ? (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-[#FCA5A5]">
                <span className="h-2.5 w-2.5 rounded-full bg-[#EF4444] animate-pulse" />
                <span className="font-mono">
                  Recording {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')} / 2:00
                </span>
              </div>
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#EF4444] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#DC2626]"
              >
                <Square className="h-3 w-3" />
                Stop
              </button>
            </div>
          ) : previewUrl ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-[#A1A1AA]">
                <span>{draftUrl ? 'New recording ready' : 'Current deck intro'}</span>
                <span className="font-mono">{previewDuration}</span>
              </div>
              <audio controls src={previewUrl} className="h-9 w-full" />
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setDraftUrl(null);
                    void startRecording();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs text-[#A5B4FC] hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Re-record
                </button>
                {existing && !draftUrl && onDelete && (
                  <button
                    type="button"
                    onClick={() => void onDelete()}
                    className="inline-flex items-center gap-1 text-xs text-[#EF4444]/85 hover:text-[#EF4444]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center py-4 text-center">
              <button
                type="button"
                onClick={() => void startRecording()}
                className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#4F46E5] text-white shadow-lg transition hover:bg-[#4338CA] active:scale-95"
                aria-label="Start recording intro note"
              >
                <Mic className="h-5 w-5" />
              </button>
              <p className="mt-3 text-xs font-medium text-[#F4F4F5]">Tap to record deck intro</p>
              <p className="mt-0.5 text-[11px] text-[#71717A]">Max 2 min · AI may transcribe audio for tasks</p>
            </div>
          )}
        </div>

        {error && (
          <p className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#FCA5A5]">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#24242B] px-3.5 py-2 text-xs text-[#A1A1AA] hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!draftUrl || saving}
            onClick={() => {
              if (draftUrl) void onSave(draftUrl, draftDuration);
            }}
            className="rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#4338CA] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save intro note'}
          </button>
        </div>
      </div>
    </div>
  );
}
