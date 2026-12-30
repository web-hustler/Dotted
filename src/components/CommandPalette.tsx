import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Command,
  FolderKanban,
  LayoutGrid,
  Link2,
  Lock,
  Monitor,
  Search,
  Sparkles,
  Sun,
} from 'lucide-react';

export interface CommandItem {
  id: string;
  group: 'Navigate' | 'Projects' | 'Actions' | 'Lighting';
  label: string;
  hint?: string;
  shortcut?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  items: CommandItem[];
}

const GROUP_ICON: Record<CommandItem['group'], typeof Command> = {
  Navigate: Monitor,
  Projects: FolderKanban,
  Actions: Sparkles,
  Lighting: Sun,
};

export function CommandPalette({ open, onClose, items }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.hint?.toLowerCase().includes(q) ?? false),
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, activeIndex, onClose]);

  if (!open) return null;

  const groups = Array.from(new Set(filtered.map((i) => i.group)));

  let runningIndex = -1;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={onClose}
      className="fixed inset-0 z-[80] flex items-start justify-center bg-black/65 pt-[12vh] px-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[540px] overflow-hidden rounded-2xl border border-[#2C2C36] bg-[#141418] shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
      >
        <div className="flex items-center gap-3 border-b border-[#24242C] px-4 py-3">
          <Search className="h-4 w-4 text-[#71717A]" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to project, frame, lighting, or action…"
            className="flex-1 bg-transparent text-sm text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none"
          />
          <kbd className="rounded border border-[#2C2C36] bg-[#1C1C22] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A1AA]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#71717A]">
              No matching commands for “{query}”.
            </p>
          ) : (
            groups.map((group) => {
              const Icon = GROUP_ICON[group];
              const groupItems = filtered.filter((i) => i.group === group);
              return (
                <div key={group} className="mb-2 last:mb-0">
                  <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                    {group}
                  </p>
                  {groupItems.map((item) => {
                    runningIndex += 1;
                    const idx = runningIndex;
                    const active = idx === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          item.onSelect();
                          onClose();
                        }}
                        className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                          active
                            ? 'bg-[#4F46E5]/20 text-[#F4F4F5]'
                            : 'text-[#D4D4D8] hover:bg-[#1C1C23]'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className={`h-3.5 w-3.5 shrink-0 ${
                              active ? 'text-[#A5B4FC]' : 'text-[#71717A]'
                            }`}
                          />
                          <span className="truncate font-medium">{item.label}</span>
                          {item.hint && (
                            <span className="truncate text-[11px] text-[#71717A]">
                              {item.hint}
                            </span>
                          )}
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {item.shortcut && (
                            <kbd className="rounded border border-[#2C2C36] bg-[#1C1C22] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A1AA]">
                              {item.shortcut}
                            </kbd>
                          )}
                          {active && <ArrowRight className="h-3 w-3 text-[#A5B4FC]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#24242C] bg-[#101014] px-4 py-2 text-[10px] font-mono text-[#71717A]">
          <span className="flex items-center gap-1.5">
            <LayoutGrid className="h-3 w-3" /> ↑↓ Navigate · Enter Select
          </span>
          <span className="flex items-center gap-1.5">
            <Lock className="h-3 w-3" /> <Link2 className="h-3 w-3" /> Ctrl+K anywhere
          </span>
        </div>
      </div>
    </div>
  );
}
