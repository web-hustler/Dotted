import React, { Suspense, lazy, useState, useEffect, useRef, useMemo } from 'react';

import { StudioDashboard } from './StudioDashboard';
import { AwsAuthModal } from './AwsAuthModal';
import { FigmaImportModal } from './FigmaImportModal';
import { DeckIntroModal, type DeckIntroAudio } from './DeckIntroModal';
import { OnboardingTour, type TourStep } from './OnboardingTour';
import { DottedLoader } from './DottedLoader';
import { CommandPalette, type CommandItem } from './CommandPalette';
import { validateArtworkUpload } from '@/lib/uploads';
import { awsApi, awsEnv, type AwsLayer } from '@/lib/awsApi';
import {
  ensureFreshToken,
  loadAwsSession,
  signOutDesigner,
  type AwsSession,
} from '@/lib/cognitoAuth';
import {
  clearAllLocalData,
  loadLocalState,
  saveLocalState,
  STORAGE_KEYS,
} from '@/lib/localStore';

const StudioGame3D = lazy(() => import('./StudioGame3D'));

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type LightingMode = 'daylight' | 'night';
type ScreenMode = 'dashboard' | 'overview' | 'board';
type RoleMode = 'designer' | 'client';
type ToolMode = 'select' | 'pin' | 'pan' | 'compare';
type SidebarTab = 'pins' | 'tasks' | 'conflicts' | 'layers';
type ArtboardId = string;
type PinStatus = 'open' | 'conflict' | 'resolved';

interface ArtboardMeta {
  id: ArtboardId;
  label: string;
  dims: string;
}

interface ProjectItem {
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

interface PinItem {
  id: string;
  num: number;
  artboardId: ArtboardId;
  x: number;
  y: number;
  status: PinStatus;
  author: string;
  text: string;
  conflictNote?: string;
  timestamp: string;
  version: string;
}

type CommentTag = 'note' | 'question' | 'urgent';

interface CommentItem {
  id: string;
  author: string;
  type: 'text' | 'audio';
  text?: string;
  tag?: CommentTag;
  duration?: string;
  audioDataUrl?: string;
  transcript?: string;
  draftTask?: string;
  timestamp: string;
}

// ---------------------------------------------------------------------------
// Inline Minimal Icons (Zero external icon dependencies)
// ---------------------------------------------------------------------------
const Icon = ({
  d,
  className = 'w-4 h-4',
  strokeWidth = 1.75,
}: {
  d: string | string[];
  className?: string;
  strokeWidth?: number;
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {Array.isArray(d) ? d.map((p, i) => <path key={i} d={p} />) : <path d={d} />}
  </svg>
);

const ICONS = {
  check: 'M20 6L9 17l-5-5',
  pin: [
    'M12 21s-6-5.3-6-10a6 6 0 1112 0c0 4.7-6 10-6 10z',
    'M12 13a2 2 0 100-4 2 2 0 000 4z',
  ],
  mic: [
    'M12 2a3 3 0 00-3 3v6a3 3 0 006 0V5a3 3 0 00-3-3z',
    'M19 10v1a7 7 0 01-14 0v-1',
    'M12 18v4',
    'M8 22h8',
  ],
  stop: 'M6 6h12v12H6z',
  play: 'M6 4l14 8-14 8V4z',
  pause: ['M6 4h4v16H6z', 'M14 4h4v16h-4z'],
  lock: ['M5 11h14v10H5z', 'M8 11V7a4 4 0 118 0v4'],
  arrowLeft: ['M19 12H5', 'M12 19l-7-7 7-7'],
  cursor: 'M4 4l7 16 2.5-6.5L20 11 4 4z',
  hand: [
    'M18 11V6a2 2 0 00-4 0v4',
    'M14 10V4a2 2 0 00-4 0v6',
    'M10 10V5a2 2 0 00-4 0v8',
    'M6 13l-1.5-1.5a2 2 0 00-2.8 2.8L7 20a6 6 0 004.2 1.8H14a6 6 0 006-6v-5a2 2 0 00-4 0',
  ],
  zoomIn: [
    'M11 19a8 8 0 100-16 8 8 0 000 16z',
    'M21 21l-4.35-4.35',
    'M11 8v6',
    'M8 11h6',
  ],
  zoomOut: [
    'M11 19a8 8 0 100-16 8 8 0 000 16z',
    'M21 21l-4.35-4.35',
    'M8 11h6',
  ],
  compare: ['M12 3v18', 'M5 7h4v10H5z', 'M15 7h4v10h-4z'],
  upload: [
    'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4',
    'M17 8l-5-5-5 5',
    'M12 3v12',
  ],
  link: [
    'M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71',
    'M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71',
  ],
  sun: [
    'M12 17a5 5 0 100-10 5 5 0 000 10z',
    'M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42',
  ],
  moon: 'M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z',
  lamp: ['M9 21h6', 'M12 17v4', 'M5 17h14l-2-10H7L5 17z'],
  layers: ['M12 2L2 7l10 5 10-5-10-5z', 'M2 17l10 5 10-5', 'M2 12l10 5 10-5'],
  alert: [
    'M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z',
    'M12 9v4',
    'M12 17h.01',
  ],
  send: ['M22 2L11 13', 'M22 2l-7 20-4-9-9-4 20-7z'],
  x: ['M18 6L6 18', 'M6 6l12 12'],
  shield: [
    'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
    'M9 12l2 2 4-4',
  ],
  copy: [
    'M9 9h13v13H9z',
    'M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1',
  ],
  figma: [
    'M5 5.5A3.5 3.5 0 018.5 2H12v7H8.5A3.5 3.5 0 015 5.5z',
    'M12 2h3.5a3.5 3.5 0 110 7H12V2z',
    'M12 12.5a3.5 3.5 0 117 0 3.5 3.5 0 11-7 0z',
    'M5 19.5A3.5 3.5 0 018.5 16H12v3.5a3.5 3.5 0 11-7 0z',
    'M5 12.5A3.5 3.5 0 018.5 9H12v7H8.5A3.5 3.5 0 015 12.5z',
  ],
  trash: [
    'M3 6h18',
    'M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6',
    'M10 11v6',
    'M14 11v6',
    'M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2',
  ],
};

// ---------------------------------------------------------------------------
// Mock Project Data
// ---------------------------------------------------------------------------
const ARTBOARDS: ArtboardMeta[] = [
  { id: 'hero', label: 'Hero', dims: '1440 × 900' },
  { id: 'cards', label: 'Cards', dims: '1440 × 820' },
  { id: 'footer', label: 'Footer', dims: '1440 × 420' },
];

const BULK_SCREENS: Array<{ id: string; label: string; dims: string; theme: 'light' | 'warm' | 'dark' }> = [
  { id: 'bs-01', label: '01 · Splash', dims: '390 × 844', theme: 'dark' },
  { id: 'bs-02', label: '02 · Onboarding', dims: '390 × 844', theme: 'light' },
  { id: 'bs-03', label: '03 · Sign In', dims: '390 × 844', theme: 'warm' },
  { id: 'bs-04', label: '04 · Home Hero', dims: '1440 × 900', theme: 'light' },
  { id: 'bs-05', label: '05 · Catalog Grid', dims: '1440 × 1020', theme: 'warm' },
  { id: 'bs-06', label: '06 · Product Detail', dims: '1440 × 980', theme: 'light' },
  { id: 'bs-07', label: '07 · Cart Drawer', dims: '480 × 900', theme: 'warm' },
  { id: 'bs-08', label: '08 · Checkout', dims: '1440 × 900', theme: 'light' },
  { id: 'bs-09', label: '09 · Order Tracking', dims: '1440 × 820', theme: 'dark' },
  { id: 'bs-10', label: '10 · Profile', dims: '1440 × 800', theme: 'warm' },
  { id: 'bs-11', label: '11 · Settings', dims: '1440 × 760', theme: 'light' },
  { id: 'bs-12', label: '12 · Footer', dims: '1440 × 420', theme: 'dark' },
];

const INITIAL_PROJECTS: ProjectItem[] = [
  {
    id: 'proj-solstice',
    title: 'Solstice Botanicals · Web Launch',
    client: 'Solstice Studio',
    status: 'needs-you',
    version: 'V2',
    openPins: 3,
    revisionsUsed: 1,
    revisionsLimit: 2,
    updatedAt: '14m ago',
    accent: '#C8A97E',
    screenCount: 3,
    sizeMb: 22.4,
  },
  {
    id: 'proj-helios',
    title: 'Helios Commerce · Full App (12 screens)',
    client: 'Helios Retail',
    status: 'needs-you',
    version: 'V3',
    openPins: 9,
    revisionsUsed: 2,
    revisionsLimit: 2,
    updatedAt: '38m ago',
    accent: '#6366F1',
    screenCount: 12,
    sizeMb: 84.6,
  },
  {
    id: 'proj-kinetik',
    title: 'Kinetik Audio · Product Page',
    client: 'Kinetik Labs',
    status: 'waiting',
    version: 'V1',
    openPins: 1,
    revisionsUsed: 0,
    revisionsLimit: 2,
    updatedAt: '2h ago',
    accent: '#94A3B8',
    screenCount: 4,
    sizeMb: 28.2,
  },
  {
    id: 'proj-nora',
    title: 'Nora Health · Patient Portal',
    client: 'Nora Clinic',
    status: 'waiting',
    version: 'V2',
    openPins: 2,
    revisionsUsed: 1,
    revisionsLimit: 3,
    updatedAt: '5h ago',
    accent: '#38BDF8',
    screenCount: 6,
    sizeMb: 41.8,
  },
  {
    id: 'proj-verge',
    title: 'Atelier Verge · Lookbook',
    client: 'Verge Architecture',
    status: 'approved',
    version: 'V2',
    openPins: 0,
    revisionsUsed: 2,
    revisionsLimit: 2,
    updatedAt: 'Dec 21, 2026',
    accent: '#6EE7B7',
    screenCount: 5,
    sizeMb: 36.5,
  },
  {
    id: 'proj-meridian',
    title: 'Meridian Pay · Brand System',
    client: 'Meridian FinTech',
    status: 'approved',
    version: 'V4',
    openPins: 0,
    revisionsUsed: 2,
    revisionsLimit: 4,
    updatedAt: 'Dec 18, 2026',
    accent: '#F59E0B',
    screenCount: 8,
    sizeMb: 54.0,
  },
];

const INITIAL_PINS: PinItem[] = [
  {
    id: 'pin-1',
    num: 1,
    artboardId: 'hero',
    x: 24,
    y: 42,
    status: 'open',
    author: 'Meera (Client)',
    text: 'Make the main headline feel calmer and give it a bit more breathing room above the button.',
    timestamp: '10:14 AM',
    version: 'V2',
  },
  {
    id: 'pin-2',
    num: 2,
    artboardId: 'hero',
    x: 68,
    y: 66,
    status: 'conflict',
    author: 'Rohan (Co-founder)',
    text: 'Keep the CTA button dark & minimal.',
    conflictNote:
      "Conflicts with Meera's note asking for a higher-contrast warm gold button.",
    timestamp: '10:28 AM',
    version: 'V2',
  },
  {
    id: 'pin-3',
    num: 3,
    artboardId: 'cards',
    x: 50,
    y: 52,
    status: 'resolved',
    author: 'Meera (Client)',
    text: 'Align the middle card height with the outer two cards.',
    timestamp: 'Yesterday',
    version: 'V2',
  },
  {
    id: 'pin-4',
    num: 4,
    artboardId: 'footer',
    x: 78,
    y: 38,
    status: 'open',
    author: 'Meera (Client)',
    text: 'Add our Bengaluru studio address beside the contact email.',
    timestamp: '11:02 AM',
    version: 'V2',
  },
];

const INITIAL_COMMENTS: Record<ArtboardId, CommentItem[]> = {
  hero: [
    {
      id: 'c-1',
      author: 'Meera (Client)',
      type: 'text',
      text: 'Overall mood is spot on. Just refining the hero headline spacing.',
      timestamp: '10:12 AM',
    },
  ],
  cards: [
    {
      id: 'c-2',
      author: 'Meera (Client)',
      type: 'audio',
      duration: '0:18',
      transcript:
        'I love the middle card elevation now, maybe bump the border contrast up slightly so it reads on bright laptop screens.',
      draftTask: 'Increase card border opacity from 8% to 14% on #121215 surfaces.',
      timestamp: '10:40 AM',
    },
  ],
  footer: [],
  uploaded: [],
};

// ---------------------------------------------------------------------------
// Simulated Artwork Component (HTML/CSS/SVG — zero external images)
// ---------------------------------------------------------------------------
function SampleArtboard({ id, version }: { id: ArtboardId; version: string }) {
  const isV1 = version === 'V1';

  if (id === 'hero') {
    return (
      <div className="w-full h-full bg-[#F5F2EB] text-[#1C1B19] flex flex-col justify-between p-6 select-none overflow-hidden font-sans">
        <div className="flex items-center justify-between text-[10px] tracking-[0.18em] uppercase text-[#6B655B]">
          <span>Solstice</span>
          <div className="flex gap-4">
            <span>Collection</span>
            <span>Journal</span>
            <span>Bag (0)</span>
          </div>
        </div>

        <div className="my-auto flex flex-col gap-3">
          <span className="text-[9px] tracking-[0.2em] uppercase text-[#8A7F6E]">
            {isV1 ? 'Autumn Botanicals' : 'Botanical Study No. 04'}
          </span>
          <h3
            className={`font-medium leading-[1.05] tracking-[-0.03em] text-[#1C1B19] ${isV1 ? 'text-[26px]' : 'text-[31px]'
              }`}
          >
            {isV1 ? 'Pure scents for quiet spaces.' : 'Quiet rituals crafted in small batches.'}
          </h3>
          <p className="text-[11px] leading-relaxed text-[#5C574E] max-w-[82%]">
            {isV1
              ? 'Cold-pressed oils distilled in Bengaluru and bottled in amber glass.'
              : 'Mineral-rich botanical blends designed to settle into morning light.'}
          </p>
          <div className="pt-1 flex items-center gap-3">
            <div
              className={`px-3.5 py-1.5 rounded-full text-[10px] font-medium tracking-wide ${isV1 ? 'bg-[#3A352E] text-[#F5F2EB]' : 'bg-[#1C1B19] text-[#F5F2EB]'
                }`}
            >
              {isV1 ? 'Shop now' : 'Explore Collection'}
            </div>
            <span className="text-[10px] text-[#7D766A] underline underline-offset-4">
              Read notes
            </span>
          </div>
        </div>

        <div className="h-[58px] rounded-md bg-gradient-to-r from-[#DFD7C8] via-[#CEC3B0] to-[#BFAF99] relative overflow-hidden flex items-center justify-end pr-4">
          <svg viewBox="0 0 120 50" className="w-24 h-10 opacity-40">
            <circle cx="90" cy="25" r="20" fill="#8E7D65" />
            <circle cx="65" cy="30" r="12" fill="#A9977E" />
          </svg>
          <span className="absolute left-3 bottom-2 font-mono text-[8px] tracking-widest uppercase text-[#5C5346]">
            {isV1 ? 'Draft v1' : 'Refined v2'}
          </span>
        </div>
      </div>
    );
  }

  if (id === 'cards') {
    const cards = [
      { title: 'Cedar Mist', note: 'Woody · Dry', price: '₹2,400', featured: false },
      { title: 'Neroli Salt', note: 'Citrus · Mineral', price: '₹2,950', featured: !isV1 },
      { title: 'Vetiver Rain', note: 'Earthy · Calm', price: '₹2,600', featured: false },
    ];
    return (
      <div className="w-full h-full bg-[#EFECE5] text-[#1C1B19] p-5 flex flex-col justify-between select-none overflow-hidden">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[9px] tracking-[0.18em] uppercase text-[#8A7F6E]">Core Line</p>
            <h4 className="text-[16px] font-medium tracking-[-0.02em]">Three signature blends</h4>
          </div>
          <span className="font-mono text-[9px] text-[#6B655B]">{isV1 ? 'GRID-A' : 'GRID-B'}</span>
        </div>

        <div className="grid grid-cols-3 gap-2.5 my-auto">
          {cards.map((c, idx) => (
            <div
              key={idx}
              className={`rounded-md p-2.5 flex flex-col justify-between border transition-all ${c.featured
                ? 'bg-[#1C1B19] text-[#F5F2EB] border-[#1C1B19] -translate-y-1 shadow-md'
                : 'bg-[#FAF8F4] text-[#1C1B19] border-[#DDD6C8]'
                } ${isV1 && idx === 1 ? 'h-[118px]' : 'h-[132px]'}`}
            >
              <div
                className={`h-11 rounded-sm ${c.featured ? 'bg-[#302D27]' : 'bg-[#E6DFD2]'
                  } flex items-center justify-center`}
              >
                <div
                  className={`w-4 h-7 rounded-t-full ${c.featured ? 'bg-[#C8A97E]' : 'bg-[#8A7F6E]/60'
                    }`}
                />
              </div>
              <div className="mt-2">
                <p className="text-[10px] font-medium leading-tight">{c.title}</p>
                <p
                  className={`text-[8.5px] mt-0.5 ${c.featured ? 'text-[#B8B0A2]' : 'text-[#766F63]'
                    }`}
                >
                  {c.note}
                </p>
              </div>
              <p className="font-mono text-[9px] mt-1.5 opacity-85">{c.price}</p>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between text-[9px] text-[#6B655B] border-t border-[#DCD5C7] pt-2">
          <span>Complimentary glass refill</span>
          <span className="font-mono">{isV1 ? '3 ITEMS' : '03 / 03'}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full bg-[#1C1B19] text-[#EAE6DE] p-5 flex flex-col justify-between select-none overflow-hidden">
      <div className="flex justify-between items-start gap-4">
        <div>
          <p className="text-[14px] font-medium tracking-[-0.02em]">Solstice</p>
          <p className="text-[9.5px] text-[#A29B8E] mt-1 max-w-[160px] leading-relaxed">
            Small-batch botanical goods formulated for calm interior spaces.
          </p>
        </div>
        <div className="text-right text-[9px] text-[#A29B8E] space-y-1">
          <p className="text-[#EAE6DE] font-medium">Studio</p>
          <p>hello@solstice.in</p>
          <p>{isV1 ? 'India' : 'Indiranagar, Bengaluru'}</p>
        </div>
      </div>

      <div className="my-auto py-3 border-y border-[#32302B] flex items-center justify-between">
        <span className="text-[9.5px] text-[#B8B0A2]">Seasonal letter</span>
        <div className="flex items-center gap-2">
          <div className="w-28 h-6 rounded border border-[#45423B] px-2 flex items-center text-[8.5px] text-[#7D766A]">
            you@email.com
          </div>
          <div className="h-6 px-2.5 rounded bg-[#EAE6DE] text-[#1C1B19] text-[8.5px] font-medium flex items-center">
            Join
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between text-[8.5px] text-[#7D766A] font-mono">
        <span>© 2026 SOLSTICE</span>
        <span>{isV1 ? 'DRAFT FOOTER' : 'FINAL FOOTER'}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Simulated Audio Waveform Bars
// ---------------------------------------------------------------------------
function Waveform({ active = false, color = 'bg-[#A5B4FC]' }: { active?: boolean; color?: string }) {
  const bars = [35, 70, 50, 90, 60, 40, 80, 55, 95, 45, 70, 30, 65, 85, 50];
  return (
    <div className="flex items-center gap-[2px] h-5" aria-hidden="true">
      {bars.map((h, i) => (
        <span
          key={i}
          className={`w-[2px] rounded-full transition-all duration-300 ${color}`}
          style={{
            height: active ? `${Math.max(20, (h + i * 17) % 100)}%` : `${h * 0.65}%`,
            opacity: active ? 1 : 0.65,
          }}
        />
      ))}
    </div>
  );
}


// ---------------------------------------------------------------------------
// Main Application Component
// ---------------------------------------------------------------------------
export default function DottedPrototype() {
  const [isTooNarrow, setIsTooNarrow] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false,
  );

  const [screen, setScreen] = useState<ScreenMode>(() => {
    if (typeof window !== 'undefined') {
      if (window.location.search.includes('view=dashboard')) return 'dashboard';
      try {
        const saved = window.localStorage.getItem('dotted.lastScreen.v1');
        if (saved === 'overview' || saved === 'dashboard' || saved === 'board') return saved;
      } catch {
        // ignore storage errors
      }
    }
    return 'overview';
  });
  useEffect(() => {
    try {
      window.localStorage.setItem('dotted.lastScreen.v1', screen);
    } catch {
      // ignore storage errors
    }
  }, [screen]);
  const [role, setRole] = useState<RoleMode>('designer');
  const getLocalLighting = (): LightingMode => {
    const h = new Date().getHours();
    return h >= 6 && h < 18 ? 'daylight' : 'night';
  };
  const getLocalSunHour = (): number => {
    const h = new Date().getHours() + new Date().getMinutes() / 60;
    return Math.max(8, Math.min(17, Math.round(h * 4) / 4));
  };
  const formatLocalTime = () =>
    new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const [localTimeLabel, setLocalTimeLabel] = useState<string>(() => formatLocalTime());
  useEffect(() => {
    const id = window.setInterval(() => setLocalTimeLabel(formatLocalTime()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  const [lightingOverride, setLightingOverride] = useState<LightingMode | null>(() => {
    try {
      const saved = window.sessionStorage.getItem('dotted.lightingOverride.v1');
      return saved === 'daylight' || saved === 'night' ? saved : null;
    } catch {
      return null;
    }
  });
  const [lighting, setLighting] = useState<LightingMode>(() => {
    try {
      const saved = window.sessionStorage.getItem('dotted.lightingOverride.v1');
      if (saved === 'daylight' || saved === 'night') return saved;
    } catch {
      // ignore storage errors
    }
    return getLocalLighting();
  });
  const [sunHour, setSunHour] = useState<number>(() => getLocalSunHour());
  const selectLightingManual = (mode: LightingMode) => {
    setLighting(mode);
    setLightingOverride(mode);
    try {
      window.sessionStorage.setItem('dotted.lightingOverride.v1', mode);
    } catch {
      // ignore storage errors
    }
  };
  const resetLightingAuto = () => {
    setLightingOverride(null);
    const localMode = getLocalLighting();
    setLighting(localMode);
    setSunHour(getLocalSunHour());
    try {
      window.sessionStorage.removeItem('dotted.lightingOverride.v1');
    } catch {
      // ignore storage errors
    }
    showToast(`Switched to local time (${localMode === 'night' ? 'Night View' : 'Daylight'})`);
  };
  const [lightingMenuOpen, setLightingMenuOpen] = useState(false);
  const lightingMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!lightingMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (lightingMenuRef.current && !lightingMenuRef.current.contains(e.target as Node)) {
        setLightingMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightingMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [lightingMenuOpen]);
  const [activeProjectId, setActiveProjectId] = useState<string>(() =>
    loadLocalState(STORAGE_KEYS.activeProjectId, 'proj-solstice'),
  );
  const [isLoadingBoard, setIsLoadingBoard] = useState(false);
  const [studioTransition, setStudioTransition] = useState<'idle' | 'opening' | 'open' | 'closing'>('idle');
  const [boardVisible, setBoardVisible] = useState(() => {
    try {
      return (
        typeof window !== 'undefined' &&
        !window.location.search.includes('view=dashboard') &&
        window.localStorage.getItem('dotted.lastScreen.v1') === 'board'
      );
    } catch {
      return false;
    }
  });
  const transitionTimersRef = useRef<number[]>([]);

const STUDIO_TOUR_STEPS: TourStep[] = [
  {
    title: 'Welcome to Dotted',
    description: 'Your interactive 3D design studio.',
  },
  {
    title: 'Open glass doors',
    description: 'Click the doors to enter the rooms.',
  },
  {
    title: 'Sit anywhere',
    description: 'Click any sofa or chair. Turn 360°.',
  },
  {
    title: 'Read library books',
    description: 'Click any book on the shelf to read it.',
  },
  {
    title: 'Toggle lamps & props',
    description: 'Hover items to see actions. Click to toggle.',
  },
  {
    title: 'Daylight & Night',
    description: 'Switch lighting or drag the sun slider.',
    target: '[data-tour="studio-lighting"]',
    preferredSide: 'bottom',
  },
  {
    title: 'Open Dashboard',
    description: 'Click the Mac display on the desk.',
    tip: 'Press ? anytime to replay this tour.',
  },
];

const DESIGNER_TOUR_STEPS: TourStep[] = [
  {
    title: 'Your frames live on the left',
    description: 'Every Figma frame or uploaded screen appears here by its real name with its open pin count.',
    tip: 'Click any frame name to jump straight to it and center it on the canvas.',
    target: '[data-tour="frames-rail"]',
    preferredSide: 'right',
  },
  {
    title: 'Tools & instant uploads',
    description: 'Switch between Select, Pin, Pan, and Compare, or upload PNG/JPG/WebP screens straight onto the endless canvas.',
    target: '[data-tour="canvas-toolbar"]',
    preferredSide: 'top',
  },
  {
    title: 'Pins, tasks & conflicts rail',
    description: 'Review every client pin, AI draft task, and conflict here. Filter by reviewer, resolve, or delete cleanly.',
    target: '[data-tour="right-rail"]',
    preferredSide: 'left',
  },
  {
    title: 'Approve & lock versions',
    description: 'Share a no-login link from the Layers tab. Once approved with a verified email code, the version locks permanently.',
    target: '[data-tour="header-approve"]',
    preferredSide: 'bottom',
  },
];

  const [version, setVersion] = useState('V1');
  const [replayTour, setReplayTour] = useState(false);
  const [replayStudioTour, setReplayStudioTour] = useState(false);
  const [studioTourStep, setStudioTourStep] = useState<number | null>(null);
  const [isFlipping, setIsFlipping] = useState(false);
  const [tool, setTool] = useState<ToolMode>('pin');
  const [zoom, setZoom] = useState(0.92);
  const [canvasPan, setCanvasPan] = useState({ x: 0, y: 0 });
  const [isPanningCanvas, setIsPanningCanvas] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [activeFrameId, setActiveFrameId] = useState<ArtboardId>('hero');
  const canvasDragRef = useRef<{ active: boolean; x: number; y: number; origX: number; origY: number }>({
    active: false,
    x: 0,
    y: 0,
    origX: 0,
    origY: 0,
  });
  const canvasContainerRef = useRef<HTMLElement | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(canvasPan);
  panRef.current = canvasPan;
  const [compareSlider, setCompareSlider] = useState(50);

  const [awsSession, setAwsSession] = useState<AwsSession | null>(() => loadAwsSession());
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [pendingPin, setPendingPin] = useState<{ artboardId: ArtboardId; x: number; y: number } | null>(null);
  const [pendingPinText, setPendingPinText] = useState('');

  const [projects, setProjects] = useState<ProjectItem[]>(() =>
    loadAwsSession() ? loadLocalState(STORAGE_KEYS.projects, [] as ProjectItem[]) : [],
  );
  const [pins, setPins] = useState<PinItem[]>(() =>
    loadAwsSession() ? loadLocalState(STORAGE_KEYS.pins, [] as PinItem[]) : [],
  );
  const [selectedPinId, setSelectedPinId] = useState('');
  const [comments, setComments] = useState<Record<ArtboardId, CommentItem[]>>(() =>
    loadAwsSession()
      ? loadLocalState(STORAGE_KEYS.comments, { hero: [], cards: [], footer: [], uploaded: [] })
      : { hero: [], cards: [], footer: [], uploaded: [] },
  );
  const [draftTexts, setDraftTexts] = useState<Record<ArtboardId, string>>(() =>
    loadLocalState(STORAGE_KEYS.drafts, { hero: '', cards: '', footer: '', uploaded: '' }),
  );

  useEffect(() => {
    saveLocalState(STORAGE_KEYS.activeProjectId, activeProjectId);
  }, [activeProjectId]);
  useEffect(() => {
    if (!awsSession) saveLocalState(STORAGE_KEYS.projects, projects);
  }, [projects, awsSession]);
  useEffect(() => {
    if (!awsSession) saveLocalState(STORAGE_KEYS.pins, pins);
  }, [pins, awsSession]);
  useEffect(() => {
    if (!awsSession) saveLocalState(STORAGE_KEYS.comments, comments);
  }, [comments, awsSession]);
  useEffect(() => {
    saveLocalState(STORAGE_KEYS.drafts, draftTexts);
  }, [draftTexts]);
  const [recordingFor, setRecordingFor] = useState<ArtboardId | null>(null);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);


  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('pins');
  const [showLeftPanel, setShowLeftPanel] = useState(true);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [draftTags, setDraftTags] = useState<Record<ArtboardId, CommentTag>>({
    hero: 'note',
    cards: 'note',
    footer: 'note',
    uploaded: 'note',
  });
  const [audioSpeed, setAudioSpeed] = useState<Record<string, number>>({});
  const [hiddenTranscripts, setHiddenTranscripts] = useState<Record<string, boolean>>({});
  const [revisionLimit, setRevisionLimit] = useState(2);
  const [waiveRevision, setWaiveRevision] = useState(false);
  const [waiverNote, setWaiverNote] = useState('Typo fix (not counted)');
  const [compareMode, setCompareMode] = useState<'slider' | 'side'>('slider');
  const [showSamples, setShowSamples] = useState(false);
  const [figmaModalOpen, setFigmaModalOpen] = useState(false);
  const [introModalOpen, setIntroModalOpen] = useState(false);
  const [introSaving, setIntroSaving] = useState(false);
  const [deckIntro, setDeckIntro] = useState<DeckIntroAudio | null>(() => {
    try {
      const raw = window.localStorage.getItem(`dotted.deckIntro.${activeProjectId}`);
      return raw ? (JSON.parse(raw) as DeckIntroAudio) : null;
    } catch {
      return null;
    }
  });
  const [importedLayers, setImportedLayers] = useState<AwsLayer[]>([]);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [reviewerFilter, setReviewerFilter] = useState('all');
  const [manualTasks, setManualTasks] = useState<Array<{ id: string; artboardId: string; task: string; source: string }>>(() =>
    loadLocalState(STORAGE_KEYS.tasks, []),
  );
  const [changeRequests, setChangeRequests] = useState<Array<{ id: string; body: string; createdAt: string }>>(() =>
    loadLocalState(STORAGE_KEYS.changeRequests, []),
  );
  const [showChangeForm, setShowChangeForm] = useState(false);
  const [changeDraft, setChangeDraft] = useState('');
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(() =>
    loadLocalState<string | null>(STORAGE_KEYS.uploadedPreview, null),
  );
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const revisionsUsed = waiveRevision ? 0 : 1;
  const [toast, setToast] = useState<string | null>(null);

  const [showApproveModal, setShowApproveModal] = useState(false);
  const [approverName, setApproverName] = useState('Meera Kapoor');
  const [approverEmail, setApproverEmail] = useState('meera@solsticestudio.in');
  const [isApproved, setIsApproved] = useState<boolean>(() =>
    loadLocalState(STORAGE_KEYS.approvals, false),
  );

  useEffect(() => {
    saveLocalState(STORAGE_KEYS.tasks, manualTasks);
  }, [manualTasks]);
  useEffect(() => {
    saveLocalState(STORAGE_KEYS.changeRequests, changeRequests);
  }, [changeRequests]);
  useEffect(() => {
    saveLocalState(STORAGE_KEYS.approvals, isApproved);
  }, [isApproved]);
  useEffect(() => {
    if (uploadedPreviewUrl && uploadedPreviewUrl.startsWith('data:')) {
      saveLocalState(STORAGE_KEYS.uploadedPreview, uploadedPreviewUrl);
    }
  }, [uploadedPreviewUrl]);
  const [showReceipt, setShowReceipt] = useState(false);
  const [stampDropped, setStampDropped] = useState(false);

  const recordingTimerRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef<number>(0);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  const activeProject = useMemo<ProjectItem>(
    () =>
      projects.find((p) => p.id === activeProjectId) ||
      projects[0] || {
        id: 'empty',
        title: 'Dotted Studio',
        client: '',
        status: 'needs-you',
        version: 'V1',
        openPins: 0,
        revisionsUsed: 0,
        revisionsLimit: 2,
        updatedAt: 'Now',
        accent: '#6366F1',
      },
    [projects, activeProjectId],
  );
  const hasV2 = activeProject.version === 'V2' || version === 'V2';

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  };

  // Load real projects from AWS DynamoDB whenever signed in with Cognito
  useEffect(() => {
    if (!awsSession || !awsEnv.isConfigured) return;
    let cancelled = false;
    (async () => {
      const fresh = await ensureFreshToken(awsSession);
      if (!fresh) {
        setAwsSession(null);
        return;
      }
      if (fresh.idToken !== awsSession.idToken) setAwsSession(fresh);
      try {
        const res = await awsApi.listProjects(fresh.idToken);
        if (!cancelled && Array.isArray(res.projects)) {
          setProjects(res.projects as ProjectItem[]);
          if (res.projects.length > 0) {
            setActiveProjectId(res.projects[0].id);
          }
        }
      } catch (err) {
        if (!cancelled) {
          showToast(err instanceof Error ? `AWS sync error: ${err.message}` : 'AWS sync failed');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [awsSession?.email]);

  // Load real pins, comments & Figma layers from AWS DynamoDB when opening an AWS project
  useEffect(() => {
    if (!awsSession || !awsEnv.isConfigured || !activeProjectId) return;
    let cancelled = false;
    (async () => {
      const fresh = await ensureFreshToken(awsSession);
      if (!fresh || cancelled) return;
      try {
        const [pinsRes, commentsRes, layersRes] = await Promise.all([
          awsApi.listPins(fresh.idToken, activeProjectId),
          awsApi.listComments(fresh.idToken, activeProjectId),
          awsApi.listLayers(fresh.idToken, activeProjectId).catch(() => ({ layers: [] as AwsLayer[] })),
        ]);
        if (cancelled) return;
        const mappedPins: PinItem[] = (pinsRes.pins ?? []).map((p, idx) => ({
          id: p.id,
          num: idx + 1,
          artboardId: p.artboardId || 'hero',
          x: p.x,
          y: p.y,
          status: p.status === 'resolved' ? 'resolved' : p.status === 'conflict' ? 'conflict' : 'open',
          author: p.author || 'Designer',
          text: p.text || '',
          timestamp: p.timestamp ? new Date(p.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Just now',
          version: p.version || version,
        }));
        const grouped: Record<ArtboardId, CommentItem[]> = { hero: [], cards: [], footer: [], uploaded: [] };
        let loadedIntro: DeckIntroAudio | null = null;
        (commentsRes.comments ?? []).forEach((c) => {
          if (c.artboardId === '__deck_intro__' && c.type === 'audio' && c.audioDataUrl) {
            loadedIntro = {
              id: c.id,
              audioDataUrl: c.audioDataUrl,
              duration: c.duration || '0:00',
              author: c.author || 'Designer',
              timestamp: c.timestamp ? new Date(c.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Just now',
            };
            return;
          }
          const aid = c.artboardId || 'hero';
          if (!grouped[aid]) grouped[aid] = [];
          grouped[aid].push({
            id: c.id,
            author: c.author || 'Designer',
            type: c.type === 'audio' ? 'audio' : 'text',
            text: c.text,
            tag: c.tag,
            duration: c.duration,
            audioDataUrl: c.audioDataUrl,
            timestamp: c.timestamp ? new Date(c.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Just now',
          });
        });
        setPins(mappedPins);
        setComments(grouped);
        if (loadedIntro) {
          setDeckIntro(loadedIntro);
        } else {
          try {
            const raw = window.localStorage.getItem(`dotted.deckIntro.${activeProjectId}`);
            setDeckIntro(raw ? (JSON.parse(raw) as DeckIntroAudio) : null);
          } catch {
            setDeckIntro(null);
          }
        }
        const loadedLayers = layersRes.layers ?? [];
        setImportedLayers(loadedLayers);
        if (loadedLayers.length > 0) {
          setActiveFrameId(loadedLayers[0].id);
          setCanvasPan({ x: 0, y: 0 });
        }
      } catch (err) {
        if (!cancelled) {
          showToast(err instanceof Error ? `AWS load error: ${err.message}` : 'Could not load project feedback');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [awsSession?.email, activeProjectId]);

  // Show feedback toast when returning from Figma OAuth
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const figmaState = params.get('figma');
    if (!figmaState) return;
    if (figmaState === 'connected') {
      showToast('Figma account connected. Ready to import frames.');
      setFigmaModalOpen(true);
    } else if (figmaState === 'error') {
      const reason = params.get('reason') || 'unknown';
      showToast(`Figma connection failed (${reason}).`);
    }
    params.delete('figma');
    params.delete('reason');
    const clean = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
    window.history.replaceState({}, '', clean);
  }, []);

  const handleCopyShareLink = async (projectId: string) => {
    if (awsSession && awsEnv.isConfigured) {
      const fresh = await ensureFreshToken(awsSession);
      if (!fresh) {
        showToast('Session expired. Please sign in again.');
        return;
      }
      try {
        const res = await awsApi.createShareLink(fresh.idToken, projectId);
        const url = `${window.location.origin}/r/${res.token}`;
        navigator.clipboard?.writeText(url).catch(() => {});
        showToast(`Copied live client link! Open it in an incognito tab.`);
      } catch (err) {
        showToast(err instanceof Error ? `Share link error: ${err.message}` : 'Could not create share link');
      }
      return;
    }
    showToast('Sign in first to generate a shareable client link.');
  };

  const handleAwsToggleArchive = async (projectId: string, archived: boolean) => {
    if (!awsSession || !awsEnv.isConfigured) return;
    try {
      const fresh = await ensureFreshToken(awsSession);
      if (!fresh) return;
      await awsApi.updateProject(fresh.idToken, projectId, { archived });
      showToast(archived ? 'Project archived in AWS DynamoDB' : 'Project restored in AWS DynamoDB');
    } catch (err) {
      showToast(err instanceof Error ? `AWS archive error: ${err.message}` : 'Could not update archive state');
    }
  };

  const handleAwsCreateProject = async (proj: ProjectItem) => {
    if (!awsSession || !awsEnv.isConfigured) {
      setProjects((prev) => [proj, ...prev]);
      showToast(`Created project "${proj.title}" (saved locally)`);
      return;
    }
    try {
      const fresh = await ensureFreshToken(awsSession);
      if (!fresh) {
        setAwsSession(null);
        showToast('AWS session expired. Please sign in again.');
        return;
      }
      const res = await awsApi.createProject(fresh.idToken, {
        title: proj.title,
        client: proj.client,
        revisionsLimit: proj.revisionsLimit,
        accent: proj.accent,
      });
      setProjects((prev) => [res.project as ProjectItem, ...prev]);
      setActiveProjectId((res.project as ProjectItem).id);
      showToast(`Saved "${proj.title}" to AWS DynamoDB`);
    } catch (err) {
      showToast(err instanceof Error ? `AWS error: ${err.message}` : 'Could not save to AWS');
    }
  };

  useEffect(() => {
    const onResize = () => setIsTooNarrow(window.innerWidth < 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const clearTransitionTimers = () => {
    transitionTimersRef.current.forEach((id) => window.clearTimeout(id));
    transitionTimersRef.current = [];
  };

  useEffect(() => () => clearTransitionTimers(), []);

  const closeBoardView = () => {
    if (studioTransition === 'closing' || screen !== 'board') return;
    clearTransitionTimers();
    setBoardVisible(false);
    setStudioTransition('closing');
    setScreen('overview');
    const t = window.setTimeout(() => {
      setStudioTransition('idle');
    }, 340);
    transitionTimersRef.current.push(t);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && screen === 'board' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        setSpaceHeld(true);
      }
      if (e.key === 'Escape') {
        if (showApproveModal) setShowApproveModal(false);
        else if (showReceipt) setShowReceipt(false);
        else if (screen === 'board') closeBoardView();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [screen, showApproveModal, showReceipt, studioTransition]);

  const allCanvasFrames = useMemo(() => {
    const items: Array<{ id: ArtboardId; label: string; pageName?: string; kind: 'figma' | 'upload' | 'sample' }> = [];
    importedLayers.forEach((l) => items.push({ id: l.id, label: l.name, pageName: l.pageName, kind: 'figma' }));
    if (uploadedPreviewUrl) items.push({ id: 'uploaded', label: 'Uploaded Artwork', kind: 'upload' });
    if (showSamples) ARTBOARDS.forEach((b) => items.push({ id: b.id, label: b.label, kind: 'sample' }));
    return items;
  }, [importedLayers, uploadedPreviewUrl, showSamples]);

  const getFrameLabel = (artboardId: ArtboardId) => {
    const fig = importedLayers.find((l) => l.id === artboardId);
    if (fig) return fig.name;
    if (artboardId === 'uploaded') return 'Uploaded Artwork';
    const sample = ARTBOARDS.find((b) => b.id === artboardId);
    return sample ? sample.label : artboardId;
  };

  const focusFrameOnCanvas = (frameId: ArtboardId) => {
    setActiveFrameId(frameId);
    const container = canvasContainerRef.current;
    if (!container) return;

    const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(frameId) : frameId;
    const el = container.querySelector<HTMLElement>(`[data-frame-id="${escaped}"]`);
    if (el) {
      const cRect = container.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      const dx = cRect.left + cRect.width / 2 - (eRect.left + eRect.width / 2);
      const dy = cRect.top + 80 + Math.min(260, cRect.height * 0.35) - (eRect.top + Math.min(220, eRect.height / 2));
      setCanvasPan((prev) => ({
        x: Math.round(prev.x + dx),
        y: Math.round(prev.y + dy),
      }));
      return;
    }

    const idx = allCanvasFrames.findIndex((f) => f.id === frameId);
    if (idx >= 0) {
      const center = (allCanvasFrames.length - 1) / 2;
      setCanvasPan({ x: Math.round((center - idx) * 390), y: 0 });
      setZoom(0.95);
    }
  };

  const resetCanvasView = () => {
    setCanvasPan({ x: 0, y: 0 });
    setZoom(0.92);
  };

  // Native non-passive wheel listener so trackpad pinch-to-zoom works properly in Chrome/Brave/Edge
  useEffect(() => {
    const el = canvasContainerRef.current;
    if (!el || screen !== 'board') return;
    const onNativeWheel = (e: WheelEvent) => {
      if (tool === 'compare') return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const oldZoom = zoomRef.current;
        const factor = Math.exp(-e.deltaY * 0.0085);
        const nextZoom = Math.max(0.35, Math.min(2.2, +(oldZoom * factor).toFixed(3)));
        // Zoom toward the cursor position (Figma feel)
        const rect = el.getBoundingClientRect();
        const cx = e.clientX - (rect.left + rect.width / 2);
        const cy = e.clientY - (rect.top + rect.height / 2);
        const ratio = nextZoom / oldZoom;
        setZoom(nextZoom);
        setCanvasPan({
          x: cx - (cx - panRef.current.x) * ratio,
          y: cy - (cy - panRef.current.y) * ratio,
        });
      } else {
        setCanvasPan((p) => ({
          x: p.x - e.deltaX,
          y: p.y - e.deltaY,
        }));
      }
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [screen, tool]);

  // Global Command Palette shortcut (Ctrl+K / Cmd+K)
  useEffect(() => {
    const onCmd = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onCmd);
    return () => window.removeEventListener('keydown', onCmd);
  }, []);

  // Keyboard +/- zoom + pin triage shortcuts (N next pin, P prev pin, R resolve, C compare)
  useEffect(() => {
    if (screen !== 'board') return;
    const onZoomKey = (e: KeyboardEvent) => {
      if (
        cmdOpen ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) return;
      const k = e.key.toLowerCase();
      if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)));
      } else if (e.key === '-' || e.key === '_') {
        setZoom((z) => Math.max(0.35, +(z - 0.15).toFixed(2)));
      } else if (e.key === '0') {
        resetCanvasView();
      } else if (k === 'c') {
        setTool((t) => (t === 'compare' ? 'pin' : 'compare'));
      } else if (k === 'n' && pins.length > 0) {
        const idx = pins.findIndex((p) => p.id === selectedPinId);
        const next = pins[(idx + 1) % pins.length];
        setSelectedPinId(next.id);
        focusFrameOnCanvas(next.artboardId);
      } else if (k === 'p' && pins.length > 0) {
        const idx = pins.findIndex((p) => p.id === selectedPinId);
        const prev = pins[(idx - 1 + pins.length) % pins.length];
        setSelectedPinId(prev.id);
        focusFrameOnCanvas(prev.artboardId);
      } else if (k === 'r' && !isApproved && selectedPinId) {
        toggleResolvePin(selectedPinId);
      }
    };
    window.addEventListener('keydown', onZoomKey);
    return () => window.removeEventListener('keydown', onZoomKey);
  }, [screen, cmdOpen, pins, selectedPinId, isApproved]);

  const openBoardView = () => {
    if (studioTransition === 'opening' || studioTransition === 'open') return;
    clearTransitionTimers();
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || screen !== 'overview') {
      setIsLoadingBoard(false);
      setStudioTransition('open');
      setScreen('board');
      setBoardVisible(true);
      return;
    }

    // 900ms damped dolly into the laptop screen; opens the Dashboard first, then individual projects
    setStudioTransition('opening');
    setIsLoadingBoard(false);

    const t1 = window.setTimeout(() => {
      setRole('designer');
      setScreen('dashboard');
      setBoardVisible(false);
    }, 600);

    const t2 = window.setTimeout(() => {
      setStudioTransition('idle');
    }, 900);

    transitionTimersRef.current.push(t1, t2);
  };

  const handleRoleToggle = (nextRole: RoleMode) => {
    setRole(nextRole);
    if (nextRole === 'client' && screen === 'dashboard') setScreen('overview');
    showToast(
      nextRole === 'client'
        ? 'Client view active (feedback & approval only)'
        : 'Designer studio view active',
    );
  };

  const switchVersion = (target: string) => {
    if (target === version || isFlipping) return;
    setIsFlipping(true);
    window.setTimeout(() => {
      setVersion(target);
      window.setTimeout(() => setIsFlipping(false), 220);
    }, 180);
  };

  const handleArtboardClick = (
    e: React.MouseEvent<HTMLDivElement>,
    artboardId: ArtboardId,
  ) => {
    if (tool !== 'pin' || isApproved || screen !== 'board') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(8, Math.min(92, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const y = Math.max(10, Math.min(90, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    setPendingPinText('');
    setPendingPin({ artboardId, x, y });
  };

  const confirmPendingPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPin) return;
    const text = pendingPinText.trim();
    if (!text) return;
    const { artboardId, x, y } = pendingPin;
    setPendingPin(null);
    setPendingPinText('');

    const nextNum = pins.length + 1;
    const author = role === 'client' ? 'Meera (Client)' : awsSession?.email ?? 'You (Designer)';

    if (awsSession && awsEnv.isConfigured) {
      void (async () => {
        const fresh = await ensureFreshToken(awsSession);
        if (!fresh) return showToast('Session expired. Please sign in again.');
        try {
          const res = await awsApi.createPin(fresh.idToken, activeProjectId, {
            artboardId,
            x,
            y,
            text,
            author,
          });
          const savedPin: PinItem = {
            id: res.pin.id,
            num: nextNum,
            artboardId,
            x: res.pin.x,
            y: res.pin.y,
            status: 'open',
            author,
            text,
            timestamp: 'Just now',
            version: res.pin.version || version,
          };
          setPins((prev) => [...prev, savedPin]);
          setSelectedPinId(savedPin.id);
          if (role === 'designer') setSidebarTab('pins');
          showToast(`Saved pin #${nextNum}`);
        } catch (err) {
          showToast(err instanceof Error ? `Pin error: ${err.message}` : 'Failed to save pin');
        }
      })();
      return;
    }

    const newPin: PinItem = {
      id: `pin-${Date.now()}`,
      num: nextNum,
      artboardId,
      x,
      y,
      status: 'open',
      author,
      text,
      timestamp: 'Just now',
      version,
    };
    setPins((prev) => [...prev, newPin]);
    setSelectedPinId(newPin.id);
    if (role === 'designer') setSidebarTab('pins');
    showToast(`Dropped pin #${nextNum} on ${artboardId.toUpperCase()}`);
  };

  const deletePin = (pinId: string) => {
    if (isApproved) return;
    const previous = pins;
    setPins((prev) => prev.filter((p) => p.id !== pinId));
    if (selectedPinId === pinId) setSelectedPinId('');
    if (awsSession && awsEnv.isConfigured) {
      void (async () => {
        const fresh = await ensureFreshToken(awsSession);
        if (!fresh) return;
        try {
          await awsApi.deletePin(fresh.idToken, activeProjectId, pinId);
          showToast('Deleted pin');
        } catch (err) {
          setPins(previous);
          showToast(err instanceof Error ? `Delete pin error: ${err.message}` : 'Could not delete pin');
        }
      })();
      return;
    }
    showToast('Deleted pin');
  };

  const toggleResolvePin = (pinId: string) => {
    if (isApproved) return;
    const current = pins.find((p) => p.id === pinId);
    if (!current) return;
    const nextStatus: 'open' | 'resolved' = current.status === 'resolved' ? 'open' : 'resolved';

    setPins((prev) =>
      prev.map((p) => (p.id === pinId ? { ...p, status: nextStatus } : p)),
    );

    if (awsSession && awsEnv.isConfigured) {
      void (async () => {
        const fresh = await ensureFreshToken(awsSession);
        if (!fresh) return;
        try {
          await awsApi.updatePinStatus(fresh.idToken, activeProjectId, pinId, nextStatus);
        } catch (err) {
          setPins((prev) =>
            prev.map((p) => (p.id === pinId ? { ...p, status: current.status } : p)),
          );
          showToast(err instanceof Error ? `AWS error: ${err.message}` : 'Could not update pin');
        }
      })();
    }
  };

  const handleAddTextComment = (artboardId: ArtboardId) => {
    if (isApproved) return;
    const text = (draftTexts[artboardId] || '').trim();
    if (!text) return;
    const tag = draftTags[artboardId] || 'note';
    const author = role === 'client' ? 'Meera (Client)' : awsSession?.email ?? 'You (Designer)';

    if (awsSession && awsEnv.isConfigured) {
      void (async () => {
        const fresh = await ensureFreshToken(awsSession);
        if (!fresh) return showToast('AWS session expired. Please sign in again.');
        try {
          const res = await awsApi.createComment(fresh.idToken, activeProjectId, {
            artboardId,
            text,
            tag,
            author,
          });
          const saved: CommentItem = {
            id: res.comment.id,
            author,
            type: 'text',
            text,
            tag,
            timestamp: 'Just now',
          };
          setComments((prev) => ({
            ...prev,
            [artboardId]: [...(prev[artboardId] || []), saved],
          }));
          setDraftTexts((prev) => ({ ...prev, [artboardId]: '' }));
          showToast(`Saved ${tag.toUpperCase()} to AWS DynamoDB`);
        } catch (err) {
          showToast(err instanceof Error ? `AWS comment error: ${err.message}` : 'Could not save comment');
        }
      })();
      return;
    }

    const entry: CommentItem = {
      id: `c-${Date.now()}`,
      author,
      type: 'text',
      text,
      tag,
      timestamp: 'Just now',
    };
    setComments((prev) => ({
      ...prev,
      [artboardId]: [...(prev[artboardId] || []), entry],
    }));
    setDraftTexts((prev) => ({ ...prev, [artboardId]: '' }));
    showToast(`${tag.toUpperCase()} added to ${artboardId}`);
  };

  const deleteComment = (artboardId: ArtboardId, commentId: string) => {
    const previous = comments[artboardId] || [];
    setComments((prev) => ({
      ...prev,
      [artboardId]: (prev[artboardId] || []).filter((c) => c.id !== commentId),
    }));

    if (awsSession && awsEnv.isConfigured) {
      void (async () => {
        const fresh = await ensureFreshToken(awsSession);
        if (!fresh) return;
        try {
          await awsApi.deleteComment(fresh.idToken, activeProjectId, commentId);
          showToast('Deleted comment from AWS DynamoDB');
        } catch (err) {
          setComments((prev) => ({ ...prev, [artboardId]: previous }));
          showToast(err instanceof Error ? `AWS delete error: ${err.message}` : 'Could not delete comment');
        }
      })();
      return;
    }
    showToast('Removed comment');
  };

  const cycleAudioSpeed = (commentId: string) => {
    const speeds = [1, 1.25, 1.5, 2];
    setAudioSpeed((prev) => {
      const cur = prev[commentId] ?? 1;
      const next = speeds[(speeds.indexOf(cur) + 1) % speeds.length];
      if (playingAudioId === commentId && audioElRef.current) {
        audioElRef.current.playbackRate = next;
      }
      showToast(`Playback speed: ${next}×`);
      return { ...prev, [commentId]: next };
    });
  };

  const togglePlayAudio = (comment: CommentItem) => {
    if (playingAudioId === comment.id) {
      audioElRef.current?.pause();
      audioElRef.current = null;
      setPlayingAudioId(null);
      return;
    }
    audioElRef.current?.pause();
    audioElRef.current = null;
    if (comment.audioDataUrl) {
      const audio = new Audio(comment.audioDataUrl);
      audio.playbackRate = audioSpeed[comment.id] ?? 1;
      audio.onended = () => {
        setPlayingAudioId(null);
        audioElRef.current = null;
      };
      audioElRef.current = audio;
      setPlayingAudioId(comment.id);
      audio.play().catch(() => {
        setPlayingAudioId(null);
        showToast('Could not play audio clip in this browser');
      });
    } else {
      // Sample audio entry without binary data
      setPlayingAudioId(comment.id);
      showToast('Sample voice note (record a new clip for real audio)');
    }
  };

  const handleDownloadAudio = (comment: CommentItem) => {
    if (!comment.audioDataUrl) {
      showToast('No recorded audio file on this sample note');
      return;
    }
    const a = document.createElement('a');
    a.href = comment.audioDataUrl;
    a.download = `dotted-voice-${comment.id}.webm`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('Downloaded voice note');
  };

  const toggleVoiceRecord = (artboardId: ArtboardId) => {
    if (isApproved) return;
    if (recordingFor === artboardId) {
      if (recordingTimerRef.current !== null) {
        window.clearTimeout(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      } else {
        setRecordingFor(null);
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      showToast('Microphone recording is not supported in this browser');
      return;
    }

    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
        const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;
        mediaChunksRef.current = [];
        recordStartRef.current = Date.now();

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) mediaChunksRef.current.push(ev.data);
        };

        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const elapsedSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
          const mins = Math.floor(elapsedSec / 60);
          const secs = String(elapsedSec % 60).padStart(2, '0');
          const durationLabel = `${mins}:${secs}`;
          const blob = new Blob(mediaChunksRef.current, { type: recorder.mimeType || 'audio/webm' });

          const saveEntry = (audioDataUrl?: string) => {
            const entry: CommentItem = {
              id: `a-${Date.now()}`,
              author: role === 'client' ? 'Meera (Client)' : 'You (Designer)',
              type: 'audio',
              duration: durationLabel,
              audioDataUrl,
              transcript: 'Audio note recorded locally (add Gemini in Supabase for auto-transcription).',
              timestamp: 'Just now',
            };
            setComments((prev) => ({
              ...prev,
              [artboardId]: [...(prev[artboardId] || []), entry],
            }));
            setRecordingFor(null);
            showToast(`Saved ${durationLabel} voice note on this device`);
          };

          if (blob.size <= 1.2 * 1024 * 1024) {
            const reader = new FileReader();
            reader.onload = () => saveEntry(typeof reader.result === 'string' ? reader.result : undefined);
            reader.onerror = () => saveEntry(undefined);
            reader.readAsDataURL(blob);
          } else {
            saveEntry(URL.createObjectURL(blob));
          }
        };

        recorder.start();
        setRecordingFor(artboardId);
        // 2-minute hard limit per AGENTS.md
        recordingTimerRef.current = window.setTimeout(() => {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop();
          }
        }, 120000);
        showToast('Recording audio… click mic again to stop & save');
      })
      .catch(() => {
        showToast('Microphone access denied. Allow mic permission or add a text note.');
      });
  };

  const handleConfirmApproval = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setShowApproveModal(false);
    setIsApproved(true);
    setStampDropped(true);
    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProjectId ? { ...p, status: 'approved', openPins: 0 } : p,
      ),
    );
    window.setTimeout(() => setShowReceipt(true), 520);
  };

  const derivedTasks = useMemo(() => {
    const items: Array<{ id: string; artboardId: string; task: string; source: string }> = [];
    Object.entries(comments).forEach(([boardId, list]) => {
      list.forEach((c) => {
        if (c.type === 'audio' && c.draftTask) {
          items.push({
            id: c.id,
            artboardId: boardId,
            task: c.draftTask,
            source: c.transcript ?? '',
          });
        }
      });
    });
    return [...manualTasks, ...items];
  }, [comments, manualTasks]);

  const activeFrameIds = useMemo(
    () => new Set(allCanvasFrames.map((f) => f.id)),
    [allCanvasFrames],
  );
  const visiblePins = useMemo(
    () => pins.filter((p) => activeFrameIds.has(p.artboardId)),
    [pins, activeFrameIds],
  );
  const conflictPins = useMemo(() => visiblePins.filter((p) => p.status === 'conflict'), [visiblePins]);
  const reviewerNames = useMemo(
    () => Array.from(new Set(visiblePins.map((p) => p.author))),
    [visiblePins],
  );
  const filteredPins = useMemo(
    () => (reviewerFilter === 'all' ? visiblePins : visiblePins.filter((p) => p.author === reviewerFilter)),
    [visiblePins, reviewerFilter],
  );

  const handleResolveAllOpen = () => {
    if (isApproved) return;
    setPins((prev) => prev.map((p) => ({ ...p, status: 'resolved' })));
    showToast('Marked all open pins as resolved');
  };

  const handlePromotePinToTask = (pin: PinItem) => {
    const id = `task-${pin.id}`;
    if (manualTasks.some((t) => t.id === id)) {
      showToast(`Pin #${pin.num} is already a task`);
      return;
    }
    setManualTasks((prev) => [
      { id, artboardId: pin.artboardId, task: pin.text, source: `From Pin #${pin.num} · ${pin.author}` },
      ...prev,
    ]);
    setSidebarTab('tasks');
    showToast(`Added Pin #${pin.num} to Tasks`);
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateArtworkUpload({ name: file.name, type: file.type, size: file.size });
    if (!check.ok) {
      showToast(check.error ?? 'Upload rejected');
      e.target.value = '';
      return;
    }
    if (uploadedPreviewUrl?.startsWith('blob:')) URL.revokeObjectURL(uploadedPreviewUrl);

    if (awsSession && awsEnv.isConfigured) {
      e.target.value = '';
      void (async () => {
        const fresh = await ensureFreshToken(awsSession);
        if (!fresh) return showToast('AWS session expired. Please sign in again.');
        showToast(`Uploading "${file.name}" to private S3…`);
        try {
          const { uploadUrl, objectKey } = await awsApi.presignUpload(fresh.idToken, activeProjectId, {
            fileName: file.name,
            contentType: file.type,
            size: file.size,
          });
          const putRes = await fetch(uploadUrl, {
            method: 'PUT',
            headers: { 'content-type': file.type },
            body: file,
          });
          if (!putRes.ok) throw new Error(`S3 upload failed (HTTP ${putRes.status})`);
          const { downloadUrl } = await awsApi.signDownload(fresh.idToken, activeProjectId, objectKey);
          setUploadedPreviewUrl(downloadUrl);
          showToast(`Uploaded "${file.name}" to private AWS S3`);
        } catch (err) {
          showToast(err instanceof Error ? `S3 error: ${err.message}` : 'Upload to S3 failed');
        }
      })();
      return;
    }

    if (file.size <= 2 * 1024 * 1024) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setUploadedPreviewUrl(reader.result);
          showToast(`Saved "${file.name}" locally on this device`);
        }
      };
      reader.readAsDataURL(file);
    } else {
      setUploadedPreviewUrl(URL.createObjectURL(file));
      showToast(`Uploaded "${file.name}" (preview only, >2 MB)`);
    }
    e.target.value = '';
  };

  const handleSubmitChangeRequest = (e: React.FormEvent) => {
    e.preventDefault();
    const body = changeDraft.trim();
    if (!body) return;
    setChangeRequests((prev) => [
      { id: `cr-${Date.now()}`, body, createdAt: 'Just now' },
      ...prev,
    ]);
    setChangeDraft('');
    setShowChangeForm(false);
    showToast('Change request recorded separately (locked version untouched)');
  };

  const commandItems: CommandItem[] = useMemo(
    () => [
      { id: 'nav-dash', group: 'Navigate', label: 'Open Dashboard', shortcut: 'G D', onSelect: () => { setRole('designer'); setScreen('dashboard'); } },
      { id: 'nav-studio', group: 'Navigate', label: 'Open 3D Studio', shortcut: 'G S', onSelect: () => { setBoardVisible(false); setStudioTransition('idle'); setScreen('overview'); } },
      { id: 'nav-board', group: 'Navigate', label: 'Open Endless Canvas', shortcut: 'G B', onSelect: () => { setBoardVisible(true); setStudioTransition('open'); setScreen('board'); } },
      ...projects.map((p) => ({
        id: `proj-${p.id}`,
        group: 'Projects' as const,
        label: p.title,
        hint: p.client,
        onSelect: () => { setActiveProjectId(p.id); setBoardVisible(true); setStudioTransition('open'); setScreen('board'); },
      })),
      { id: 'act-compare', group: 'Actions', label: 'Toggle Compare Mode', shortcut: 'C', onSelect: () => { setBoardVisible(true); setStudioTransition('open'); setScreen('board'); setTool((t) => (t === 'compare' ? 'pin' : 'compare')); } },
      { id: 'act-v1', group: 'Actions', label: 'Switch to Version V1', onSelect: () => switchVersion('V1') },
      { id: 'act-v2', group: 'Actions', label: 'Switch to Version V2', onSelect: () => switchVersion('V2') },
      { id: 'act-left', group: 'Actions', label: showLeftPanel ? 'Hide Left Panel' : 'Show Left Panel', onSelect: () => setShowLeftPanel((v) => !v) },
      { id: 'act-right', group: 'Actions', label: showRightPanel ? 'Hide Right Panel' : 'Show Right Panel', onSelect: () => setShowRightPanel((v) => !v) },
      { id: 'act-role', group: 'Actions', label: role === 'designer' ? 'Switch to Client View' : 'Switch to Designer View', onSelect: () => handleRoleToggle(role === 'designer' ? 'client' : 'designer') },
      {
        id: 'act-link',
        group: 'Actions',
        label: 'Copy Client Share Link',
        onSelect: () => {
          void handleCopyShareLink(activeProjectId);
        },
      },
      {
        id: 'act-reset-local',
        group: 'Actions',
        label: 'Reset Local Data to Defaults',
        onSelect: () => {
          clearAllLocalData();
          setProjects(INITIAL_PROJECTS);
          setPins(INITIAL_PINS);
          setComments(INITIAL_COMMENTS);
          setDraftTexts({ hero: '', cards: '', footer: '', uploaded: '' });
          setManualTasks([]);
          setChangeRequests([]);
          setIsApproved(false);
          setUploadedPreviewUrl(null);
          setActiveProjectId('proj-solstice');
          showToast('Local data reset to defaults');
        },
      },
      { id: 'lit-day', group: 'Lighting', label: 'Daylight', onSelect: () => selectLightingManual('daylight') },
      { id: 'lit-night', group: 'Lighting', label: 'Night View', onSelect: () => selectLightingManual('night') },
    ],
    [projects, showLeftPanel, showRightPanel, role, activeProjectId],
  );
  const revisionsRemaining = Math.max(0, revisionLimit - revisionsUsed);

  if (isTooNarrow) {
    return (
      <div className="min-h-screen bg-[#0A0A0B] text-[#F4F4F5] flex flex-col items-center justify-center p-8 text-center font-sans">
        <div className="w-10 h-10 rounded-full border border-[#24242B] bg-[#121215] flex items-center justify-center mb-5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#4F46E5]" />
        </div>
        <h1 className="text-xl font-medium tracking-tight">Open this on a laptop</h1>
        <p className="text-sm text-[#A1A1AA] mt-2 max-w-xs leading-relaxed">
          Dotted is a 16:9 spatial proofing studio designed for desktop displays (1024px and wider).
        </p>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen w-full bg-[#0A0A0B] text-[#F4F4F5] flex flex-col overflow-hidden relative selection:bg-[#4F46E5]/30"
      style={{ fontFamily: "'Inter', system-ui, -apple-system, sans-serif" }}
    >
      <style>{`
        .font-mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace; }
        @keyframes stampDrop {
          0% { transform: scale(2.1) rotate(-14deg); opacity: 0; }
          65% { transform: scale(0.95) rotate(-6deg); opacity: 1; }
          100% { transform: scale(1) rotate(-6deg); opacity: 1; }
        }
        .stamp-drop { animation: stampDrop 420ms cubic-bezier(0.22, 1, 0.36, 1) forwards; }
      `}</style>

      <AwsAuthModal
        open={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onAuthenticated={(session) => {
          setAwsSession(session);
          showToast(`Signed in as ${session.email}`);
        }}
      />

      {/* New Pin Comment Composer Modal */}
      {pendingPin && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add feedback pin"
          onClick={() => setPendingPin(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={confirmPendingPin}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-[#24242B] bg-[#121215] p-5 text-[#F4F4F5] shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">
                New pin on <span className="font-mono uppercase text-[#A5B4FC]">{pendingPin.artboardId}</span>
              </span>
              <span className="font-mono text-[10px] text-[#71717A]">
                {pendingPin.x}%, {pendingPin.y}%
              </span>
            </div>
            <textarea
              autoFocus
              rows={3}
              required
              value={pendingPinText}
              onChange={(e) => setPendingPinText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  confirmPendingPin(e);
                } else if (e.key === 'Escape') {
                  setPendingPin(null);
                }
              }}
              placeholder="Write your feedback for this exact spot…"
              className="w-full resize-none rounded-lg border border-[#24242B] bg-[#0A0A0B] px-3 py-2 text-xs text-[#F4F4F5] placeholder:text-[#52525B] focus:border-[#6366F1] focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingPin(null)}
                className="rounded-lg border border-[#24242B] px-3 py-1.5 text-xs text-[#A1A1AA] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#4F46E5] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#4338CA]"
              >
                Save pin
              </button>
            </div>
          </form>
        </div>
      )}

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        items={commandItems}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-lg bg-[#1A1A1F] border border-[#24242B] text-xs text-[#F4F4F5] shadow-2xl flex items-center gap-2"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
          {toast}
        </div>
      )}

      {/* ================================================================= */}
      {/* SCREEN 1: STUDIO DASHBOARD (Designer Only)                         */}
      {/* ================================================================= */}
      {screen === 'dashboard' && role === 'designer' && (
        <StudioDashboard
          projects={projects}
          awsEmail={awsSession?.email ?? null}
          onOpenAuth={() => setShowAuthModal(true)}
          onSignOut={() => {
            signOutDesigner();
            setAwsSession(null);
            setProjects([]);
            setPins([]);
            setComments({ hero: [], cards: [], footer: [], uploaded: [] });
            setImportedLayers([]);
            showToast('Signed out');
          }}
          onToggleArchive={(id, archived) => {
            void handleAwsToggleArchive(id, archived);
          }}
          onRenameProject={(id, title) => {
            setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, title } : p)));
            if (awsSession && awsEnv.isConfigured) {
              void (async () => {
                const fresh = await ensureFreshToken(awsSession);
                if (fresh) {
                  await awsApi.updateProject(fresh.idToken, id, { title }).catch(() => {});
                }
              })();
            }
            showToast(`Renamed project to "${title}"`);
          }}
          onDuplicateProject={(id) => {
            const src = projects.find((p) => p.id === id);
            if (!src) return;
            void handleAwsCreateProject({
              ...src,
              id: `proj-${Date.now()}`,
              title: `${src.title} (Copy)`,
              status: 'needs-you',
              openPins: 0,
              revisionsUsed: 0,
              updatedAt: 'Just now',
            });
          }}
          onDeleteProject={(id) => {
            setProjects((prev) => prev.filter((p) => p.id !== id));
            if (activeProjectId === id) {
              setImportedLayers([]);
              setPins([]);
              setComments({ hero: [], cards: [], footer: [], uploaded: [] });
            }
            if (awsSession && awsEnv.isConfigured) {
              void (async () => {
                const fresh = await ensureFreshToken(awsSession);
                if (fresh) {
                  await awsApi.deleteProject(fresh.idToken, id).catch(() => {});
                }
              })();
            }
            showToast('Project deleted');
          }}
          onCopyShareLink={(id) => {
            void handleCopyShareLink(id);
          }}
          onCreateProject={(proj) => {
            void handleAwsCreateProject(proj);
          }}
          onOpenStudio={(id) => {
            setActiveProjectId(id);
            setScreen('overview');
          }}
          onOpenBoard={(id) => {
            setActiveProjectId(id);
            setBoardVisible(true);
            setStudioTransition('open');
            setScreen('board');
          }}
          onToast={showToast}
        />
      )}

      {/* ================================================================= */}
      {/* SCREEN 2: 2.5D PHOTOREALISTIC ATRIUM STUDIO (Lazy-loaded R3F)      */}
      {/* ================================================================= */}
      {(screen === 'overview' || studioTransition === 'opening') && (
        <div
          className={`fixed inset-0 h-screen w-full overflow-hidden transition-[filter,opacity] duration-300 ease-out ${boardVisible || (screen === 'board' && studioTransition === 'opening')
            ? 'blur-md opacity-25 pointer-events-none'
            : 'blur-0 opacity-100'
            }`}
        >
          <Suspense fallback={<DottedLoader label="Opening 3D studio…" />}>
            <StudioGame3D
              lighting={lighting}
              sunHour={sunHour}
              projectTitle={activeProject.title}
              version={version}
              isApproved={isApproved}
              openPins={pins.filter((p) => p.status !== 'resolved').length}
              active={screen === 'overview' || studioTransition === 'opening'}
              transitionState={studioTransition}
              onOpenBoard={openBoardView}
              tourStep={studioTourStep}
            />
          </Suspense>

          <header className="fixed top-0 inset-x-0 h-16 px-6 flex items-center justify-between z-30 pointer-events-none">
            <div className="flex items-center gap-2.5 pointer-events-auto">
              <div className="px-3.5 py-1.5 rounded-full bg-white/80 border border-black/10 backdrop-blur-md shadow-sm flex items-center gap-2 text-[#18181B]">
                <span className="w-2 h-2 rounded-full bg-[#4F46E5]" />
                <span className="text-xs font-medium">{activeProject.title}</span>
                <span className="font-mono text-[10px] text-[#52525B]">{version}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 pointer-events-auto">
              <button
                type="button"
                onClick={() => setReplayStudioTour(true)}
                title="Show 3D Studio guide"
                aria-label="Show 3D Studio guide"
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-medium backdrop-blur-md shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${lighting === 'night'
                  ? 'border-white/15 bg-[#121218]/80 text-[#F4F4F5] hover:bg-[#1A1A22]'
                  : 'border-black/10 bg-white/80 text-[#18181B] hover:bg-white'
                  }`}
              >
                Guide
              </button>
              {/* Lighting dropdown menu (adapts cleanly to Night dark mode) */}
              <div ref={lightingMenuRef} data-tour="studio-lighting" className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={lightingMenuOpen}
                  onClick={() => setLightingMenuOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium backdrop-blur-md shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${lighting === 'night'
                    ? 'border-white/15 bg-[#121218]/80 text-[#F4F4F5] hover:bg-[#1A1A22]'
                    : 'border-black/10 bg-white/80 text-[#18181B] hover:bg-white'
                    }`}
                >
                  <Icon
                    d={lighting === 'night' ? ICONS.moon : ICONS.sun}
                    className={`w-3.5 h-3.5 ${lighting === 'night' ? 'text-[#A5B4FC]' : 'text-[#52525B]'}`}
                  />
                  <span>{lighting === 'night' ? 'Night View' : 'Daylight'}</span>
                </button>
                {lightingMenuOpen && (
                  <div
                    role="menu"
                    className={`absolute right-0 mt-2 w-52 rounded-xl border p-1 shadow-xl backdrop-blur-md ${lighting === 'night'
                      ? 'border-white/15 bg-[#14141A]/95'
                      : 'border-black/10 bg-white/95'
                      }`}
                  >
                    {([
                      { id: 'daylight', label: 'Daylight', icon: ICONS.sun },
                      { id: 'night', label: 'Night View', icon: ICONS.moon },
                    ] as Array<{ id: LightingMode; label: string; icon: string | string[] }>).map(
                      (opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={lighting === opt.id}
                          onClick={() => {
                            selectLightingManual(opt.id);
                            if (opt.id !== 'daylight') setLightingMenuOpen(false);
                          }}
                          className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${lighting === opt.id
                            ? lighting === 'night'
                              ? 'bg-[#4F46E5] text-white'
                              : 'bg-[#18181B] text-white'
                            : lighting === 'night'
                              ? 'text-[#D4D4D8] hover:bg-white/10'
                              : 'text-[#3F3F46] hover:bg-black/5'
                            }`}
                        >
                          <Icon d={opt.icon} className="w-3.5 h-3.5" />
                          <span>{opt.label}</span>
                        </button>
                      ),
                    )}
                    {lighting === 'daylight' && (
                      <div className="mt-1 border-t border-black/10 px-2.5 pt-2.5 pb-2">
                        <div className="mb-1.5 flex items-center justify-between text-[10px] font-medium text-[#52525B]">
                          <span>Sun Angle</span>
                          <span className="font-mono text-[#18181B]">
                            {(() => {
                              const h = Math.floor(sunHour);
                              const m = Math.round((sunHour - h) * 60);
                              const ampm = h >= 12 ? 'PM' : 'AM';
                              const h12 = h > 12 ? h - 12 : h;
                              return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
                            })()}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={8}
                          max={17}
                          step={0.25}
                          value={sunHour}
                          onChange={(e) => setSunHour(parseFloat(e.target.value))}
                          aria-label="Time of day sun angle"
                          className="h-1 w-full cursor-pointer appearance-none rounded-full bg-black/15 accent-[#4F46E5]"
                        />
                        <div className="mt-1 flex justify-between font-mono text-[9px] text-[#71717A]">
                          <span>8 AM</span>
                          <span>12 PM</span>
                          <span>5 PM</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Always-visible local time lighting notice */}
          <div className="fixed bottom-5 right-6 z-20 flex items-center gap-2">
            <div
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] backdrop-blur-md shadow-sm transition ${
                lighting === 'night'
                  ? 'border-white/15 bg-[#121218]/80 text-[#D4D4D8]'
                  : 'border-black/10 bg-white/85 text-[#3F3F46]'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${lighting === 'night' ? 'bg-[#A5B4FC]' : 'bg-[#F59E0B]'}`} />
              <span>
                {lightingOverride
                  ? `Manual · ${lighting === 'night' ? 'Night View' : 'Daylight'} · ${localTimeLabel}`
                  : `Auto · ${lighting === 'night' ? 'Night View' : 'Daylight'} · ${localTimeLabel}`}
              </span>
              {lightingOverride && (
                <button
                  type="button"
                  onClick={resetLightingAuto}
                  className={`ml-1 rounded-full px-2 py-0.5 text-[10px] font-medium transition ${
                    lighting === 'night'
                      ? 'bg-white/10 text-[#A5B4FC] hover:bg-white/20'
                      : 'bg-black/5 text-[#4F46E5] hover:bg-black/10'
                  }`}
                >
                  Use auto
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SCREEN 3: FLAT BOARD VIEW (100% sharp HTML, zero effects/filters)  */}
      {/* ================================================================= */}
      {screen === 'board' && (
        <div
          className={`fixed inset-0 z-40 flex-1 flex flex-col h-screen bg-[#0A0A0B] overflow-hidden transition-opacity duration-300 ease-out ${boardVisible ? 'opacity-100' : 'opacity-0'
            }`}
        >
          <header className="h-12 shrink-0 border-b border-[#26262E] bg-[#16161A] px-4 flex items-center justify-between gap-4 z-30">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => {
                  if (role === 'designer') {
                    clearTransitionTimers();
                    setBoardVisible(false);
                    setStudioTransition('idle');
                    setScreen('dashboard');
                  } else {
                    closeBoardView();
                  }
                }}
                className="px-2.5 py-1 rounded-md border border-[#2C2C36] bg-[#1E1E24] text-xs text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
              >
                <Icon d={ICONS.arrowLeft} className="w-3.5 h-3.5" />
                {role === 'designer' ? 'Back to dashboard' : 'Back to studio'}
              </button>
              <span className="h-4 w-px bg-[#2C2C36]" />
              <span className="text-[13px] font-medium truncate text-[#F4F4F5]">{activeProject.title}</span>

              {/* Version badge / switcher grouped beside the project name */}
              {hasV2 ? (
                <div className="flex items-center rounded-md bg-[#0E0E12] border border-[#26262E] p-0.5">
                  {['V1', 'V2'].map((v) => (
                    <button
                      key={v}
                      onClick={() => switchVersion(v)}
                      className={`px-2 py-0.5 rounded font-mono text-[10.5px] transition ${version === v
                        ? 'bg-[#23232C] text-[#F4F4F5]'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                        }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="rounded-md bg-[#0E0E12] border border-[#26262E] px-2 py-0.5 font-mono text-[10.5px] text-[#A5B4FC]">
                  {version}
                </span>
              )}

              <span className="hidden xl:inline font-mono text-[10.5px] px-2 py-0.5 rounded bg-[#202028] border border-[#2C2C36] text-[#A1A1AA]">
                {waiveRevision
                  ? `Waived (${waiverNote})`
                  : revisionsRemaining === 0
                    ? 'Included revisions used'
                    : `${revisionsRemaining} of ${revisionLimit} revisions left`}
              </span>

              {/* Whole-deck intro audio button (never stored in frame #1) */}
              {allCanvasFrames.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIntroModalOpen(true)}
                  title="Record or edit the whole-deck intro voice note"
                  className={`hidden md:inline-flex px-2.5 py-1 rounded-md border text-[11px] items-center gap-1.5 transition ${
                    deckIntro
                      ? 'bg-[#4F46E5]/15 border-[#6366F1]/40 text-[#A5B4FC] hover:bg-[#4F46E5]/25'
                      : 'bg-[#1E1E24] border-[#2C2C36] text-[#D4D4D8] hover:border-[#6366F1]/50 hover:text-white'
                  }`}
                >
                  <Icon d={ICONS.mic} className="w-3 h-3 text-[#A5B4FC]" />
                  <span>{deckIntro ? `Deck intro · ${deckIntro.duration}` : 'Add intro note'}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReplayTour(true)}
                title="Show quick guide"
                aria-label="Show quick guide"
                className="inline-flex h-7 items-center justify-center rounded-md bg-[#1E1E24] border border-[#2C2C36] px-2.5 text-[11px] font-medium text-[#A1A1AA] hover:text-[#F4F4F5]"
              >
                Guide
              </button>
              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                title="Open command palette (Ctrl+K)"
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#1E1E24] border border-[#2C2C36] font-mono text-[10px] text-[#A1A1AA] hover:text-[#F4F4F5]"
              >
                <span>⌘K</span>
              </button>
              <button
                type="button"
                onClick={resetCanvasView}
                title="Fit all frames"
                className="px-2 py-1 rounded-md bg-[#1E1E24] border border-[#2C2C36] font-mono text-[11px] text-[#A1A1AA] hover:text-[#F4F4F5]"
              >
                {Math.round(zoom * 100)}%
              </button>
              {isApproved ? (
                <button
                  onClick={() => setShowReceipt(true)}
                  className="px-3 py-1 rounded-md text-xs font-medium bg-[#10B981]/15 border border-[#10B981]/40 text-[#10B981] flex items-center gap-1.5"
                >
                  <Icon d={ICONS.shield} className="w-3.5 h-3.5" />
                  #AP-9842F
                </button>
              ) : (
                <button
                  data-tour="header-approve"
                  onClick={() => setShowApproveModal(true)}
                  className="px-3.5 py-1 rounded-md text-xs font-medium bg-[#4F46E5] hover:bg-[#4338CA] text-[#F4F4F5] flex items-center gap-1.5"
                >
                  <Icon d={ICONS.lock} className="w-3.5 h-3.5" />
                  Approve
                </button>
              )}
            </div>
          </header>

          <div className="flex-1 flex min-h-0 overflow-hidden">
            {/* LEFT FIGMA LAYERS / PAGES RAIL (Designer only, collapsible) */}
            {role === 'designer' && showLeftPanel && (
              <aside data-tour="frames-rail" className="w-[216px] shrink-0 border-r border-[#26262E] bg-[#16161A] flex flex-col overflow-hidden text-xs select-none">
                <div className="px-3.5 py-2.5 border-b border-[#26262E]">
                  <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[#71717A] mb-2">
                    Versions
                  </p>
                  <div className="space-y-0.5">
                    {(hasV2
                      ? [
                          { id: 'V2', label: 'V2 · Current' },
                          { id: 'V1', label: 'V1 · First Draft' },
                        ]
                      : [{ id: 'V1', label: 'V1 · First Draft' }]
                    ).map((pg) => (
                      <button
                        key={pg.id}
                        type="button"
                        onClick={() => switchVersion(pg.id)}
                        className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md text-left transition ${version === pg.id
                          ? 'bg-[#23232C] text-[#F4F4F5] font-medium'
                          : 'text-[#A1A1AA] hover:bg-[#1E1E24] hover:text-[#F4F4F5]'
                          }`}
                      >
                        <span>{pg.label}</span>
                        {version === pg.id && <span className="h-1.5 w-1.5 rounded-full bg-[#6366F1]" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto px-3.5 py-3">
                  <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[#71717A] mb-2">
                    Frames ({allCanvasFrames.length})
                  </p>
                  {allCanvasFrames.length === 0 ? (
                    <p className="px-1 text-[11px] leading-relaxed text-[#71717A]">
                      No frames yet. Import from Figma or upload a screen.
                    </p>
                  ) : (
                    <div className="space-y-0.5">
                      {allCanvasFrames.map((f) => {
                        const count = pins.filter((p) => p.artboardId === f.id).length;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => focusFrameOnCanvas(f.id)}
                            className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-left transition ${activeFrameId === f.id
                              ? 'bg-[#4F46E5]/15 text-[#A5B4FC] border border-[#6366F1]/40'
                              : 'text-[#A1A1AA] border border-transparent hover:bg-[#1E1E24] hover:text-[#F4F4F5]'
                              }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span className="text-[10px] font-mono opacity-75 shrink-0">#</span>
                              <span className="font-medium truncate" title={f.pageName ? `${f.pageName} · ${f.label}` : f.label}>
                                {f.label}
                              </span>
                            </span>
                            <span className="font-mono text-[10px] text-[#71717A] shrink-0">{count}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="px-3 py-2 border-t border-[#26262E] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowLeftPanel(false)}
                    title="Hide left panel"
                    aria-label="Hide left panel"
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#2C2C36] bg-[#1E1E24] text-[#A5B4FC] hover:bg-[#262630] transition"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5" aria-hidden="true">
                      <rect x="3" y="3" width="18" height="18" rx="2" />
                      <path d="M9 3v18" />
                    </svg>
                  </button>
                  <span className="text-[10px] font-mono text-[#71717A]">Space+drag · Pinch</span>
                </div>
              </aside>
            )}

            {/* ENDLESS FIGMA-STYLE DESIGN CANVAS */}
            <main
              ref={canvasContainerRef}
              onPointerDown={(e) => {
                const canPan = tool === 'pan' || spaceHeld || e.button === 1;
                if (!canPan) return;
                if ((e.target as HTMLElement).closest('input, textarea, button')) return;
                e.preventDefault();
                canvasDragRef.current = {
                  active: true,
                  x: e.clientX,
                  y: e.clientY,
                  origX: canvasPan.x,
                  origY: canvasPan.y,
                };
                setIsPanningCanvas(true);
              }}
              onPointerMove={(e) => {
                if (!canvasDragRef.current.active) return;
                const dx = e.clientX - canvasDragRef.current.x;
                const dy = e.clientY - canvasDragRef.current.y;
                setCanvasPan({
                  x: canvasDragRef.current.origX + dx,
                  y: canvasDragRef.current.origY + dy,
                });
              }}
              onPointerUp={() => {
                canvasDragRef.current.active = false;
                setIsPanningCanvas(false);
              }}
              onPointerLeave={() => {
                canvasDragRef.current.active = false;
                setIsPanningCanvas(false);
              }}
              className={`flex-1 relative overflow-hidden bg-[#121216] flex items-start justify-start ${isPanningCanvas
                ? 'cursor-grabbing'
                : tool === 'pan' || spaceHeld
                  ? 'cursor-grab'
                  : 'cursor-default'
                }`}
              style={{
                backgroundImage:
                  'radial-gradient(rgba(255, 255, 255, 0.075) 1px, transparent 1px)',
                backgroundSize: `${Math.max(14, Math.round(24 * zoom))}px ${Math.max(14, Math.round(24 * zoom))}px`,
                backgroundPosition: `${canvasPan.x}px ${canvasPan.y}px`,
              }}
            >
              {isLoadingBoard ? (
                <DottedLoader label="Opening endless canvas…" fullScreen={false} />
              ) : (
                <>
                  {isApproved && (
                    <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-full bg-[#10B981]/15 border border-[#10B981]/40 backdrop-blur-md text-xs text-[#10B981] flex items-center gap-3 shadow-lg">
                      <span>Version {version} is locked.</span>
                      <button
                        type="button"
                        onClick={() => setShowReceipt(true)}
                        className="underline font-mono text-[11px]"
                      >
                        Receipt #AP-9842F
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowChangeForm(true)}
                        className="rounded-full border border-[#10B981]/40 bg-[#0A0A0B]/70 px-2.5 py-0.5 text-[11px] text-[#F4F4F5] hover:bg-[#0A0A0B]"
                      >
                        Request a change{changeRequests.length > 0 ? ` (${changeRequests.length})` : ''}
                      </button>
                    </div>
                  )}

              {/* Whole-deck Designer Intro Banner (prominent at top above frames) */}
              {deckIntro && (
                <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 rounded-2xl border border-[#6366F1]/40 bg-[#14141C]/95 px-4 py-2.5 shadow-2xl backdrop-blur-md">
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#4F46E5]/20 text-[#A5B4FC]">
                      <Icon d={ICONS.mic} className="w-3.5 h-3.5" />
                    </span>
                    <div className="leading-tight">
                      <p className="text-[11px] font-semibold text-[#F4F4F5]">Deck intro</p>
                      <p className="font-mono text-[9.5px] text-[#A5B4FC]">{deckIntro.duration}</p>
                    </div>
                  </div>
                  <audio controls src={deckIntro.audioDataUrl} className="h-8 w-56 sm:w-64" />
                  {role === 'designer' && (
                    <button
                      type="button"
                      onClick={() => setIntroModalOpen(true)}
                      className="shrink-0 rounded-md border border-[#2C2C36] bg-[#1E1E24] px-2.5 py-1 text-[10.5px] text-[#D4D4D8] hover:text-white"
                    >
                      Edit
                    </button>
                  )}
                </div>
              )}

              <div
                className={`relative flex items-start justify-start transition-transform duration-150 will-change-transform ${deckIntro ? 'pt-16' : ''}`}
                style={{
                  transform: `translate3d(${canvasPan.x}px, ${canvasPan.y}px, 0) scale(${zoom})`,
                  transformOrigin: 'top left',
                  perspective: '1400px',
                }}
              >
                    {stampDropped && (
                      <div className="stamp-drop absolute -top-10 right-0 z-30 px-3.5 py-2 rounded-md border-2 border-[#10B981] bg-[#0A0A0B] text-[#10B981] font-mono text-[11px] tracking-wider uppercase shadow-2xl flex items-center gap-2 pointer-events-none">
                        <Icon d={ICONS.lock} className="w-3.5 h-3.5" />
                        Locked · #AP-9842F
                      </div>
                    )}

                    {tool === 'compare' ? (
                      <div className="w-[820px] rounded-2xl bg-[#16161B] border border-[#2C2C36] p-6 space-y-4 shadow-2xl">
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="text-[#A1A1AA]">
                            COMPARE: <span className="text-[#F4F4F5]">V1</span> vs{' '}
                            <span className="text-[#A5B4FC]">V2</span>
                          </span>
                          <div className="flex items-center gap-2">
                            {(['slider', 'side'] as const).map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setCompareMode(m)}
                                className={`rounded px-2 py-0.5 text-[10px] border transition ${compareMode === m
                                  ? 'border-[#6366F1]/50 bg-[#4F46E5]/20 text-[#A5B4FC]'
                                  : 'border-[#2C2C36] text-[#71717A] hover:text-[#F4F4F5]'
                                  }`}
                              >
                                {m === 'slider' ? 'Overlay Slider' : 'Side-by-Side'}
                              </button>
                            ))}
                            {compareMode === 'slider' && <span className="text-[#71717A]">{compareSlider}%</span>}
                          </div>
                        </div>
                        {compareMode === 'slider' ? (
                          <>
                            <div className="relative h-[400px] rounded-lg overflow-hidden border border-[#2C2C36]">
                              <div className="absolute inset-0">
                                <SampleArtboard id="hero" version="V1" />
                              </div>
                              <div
                                className="absolute inset-0"
                                style={{ clipPath: `inset(0 ${100 - compareSlider}% 0 0)` }}
                              >
                                <SampleArtboard id="hero" version="V2" />
                              </div>
                              <div
                                className="absolute top-0 bottom-0 w-0.5 bg-[#4F46E5] pointer-events-none"
                                style={{ left: `${compareSlider}%` }}
                              />
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={compareSlider}
                              onChange={(e) => setCompareSlider(Number(e.target.value))}
                              className="w-full accent-[#4F46E5]"
                            />
                          </>
                        ) : (
                          <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <span className="font-mono text-[10px] text-[#A1A1AA]">V1 · Previous</span>
                              <div className="h-[360px] rounded-lg overflow-hidden border border-[#2C2C36]">
                                <SampleArtboard id="hero" version="V1" />
                              </div>
                            </div>
                            <div className="space-y-1.5">
                              <span className="font-mono text-[10px] text-[#A5B4FC]">V2 · Current</span>
                              <div className="h-[360px] rounded-lg overflow-hidden border border-[#6366F1]/50">
                                <SampleArtboard id="hero" version="V2" />
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : activeProject.id === 'proj-helios' ? (
                      <div className="px-16 py-12 space-y-6">
                        <div className="flex items-center justify-between px-1 text-xs">
                          <span className="font-semibold text-[#F4F4F5]">
                            Helios Commerce · 12 Design Screens (Bulk Memory Stress Preview)
                          </span>
                          <span className="font-mono text-[11px] text-[#A5B4FC]">
                            12 frames · est. 84.6 MB · pinch/drag to explore
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-8">
                          {BULK_SCREENS.map((bs, idx) => (
                            <div key={bs.id} className="w-[260px] flex flex-col gap-2">
                              <div className="flex items-center justify-between px-0.5 text-[11px]">
                                <span className="font-medium text-[#A5B4FC]">{bs.label}</span>
                                <span className="font-mono text-[10px] text-[#71717A]">{bs.dims}</span>
                              </div>
                              <div
                                className={`h-[210px] rounded-md border border-[#2C2C36] p-4 flex flex-col justify-between shadow-xl ${bs.theme === 'dark'
                                  ? 'bg-[#19191D] text-[#EAE6DE]'
                                  : bs.theme === 'warm'
                                    ? 'bg-[#EFECE5] text-[#1C1B19]'
                                    : 'bg-[#F6F4EF] text-[#1C1B19]'
                                  }`}
                              >
                                <div className="flex items-center justify-between text-[9px] font-mono opacity-60">
                                  <span>HELIOS</span>
                                  <span>{version}</span>
                                </div>
                                <div className="space-y-2">
                                  <p className="text-sm font-semibold tracking-tight">{bs.label.slice(5)}</p>
                                  <div className="h-2 w-2/3 rounded-full bg-current opacity-15" />
                                  <div className="h-2 w-1/2 rounded-full bg-current opacity-10" />
                                </div>
                                <div className="flex items-center justify-between pt-2 border-t border-current/10 text-[9px] font-mono opacity-75">
                                  <span>{idx % 3 === 0 ? '2 open pins' : idx % 3 === 1 ? 'Approved' : 'In review'}</span>
                                  <span>{(5.2 + (idx % 4) * 1.4).toFixed(1)} MB</span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-10 px-16 py-12">
                        {!uploadedPreviewUrl && !showSamples && importedLayers.length === 0 && (
                          <div className="mx-auto my-8 flex w-[420px] flex-col items-center rounded-2xl border border-dashed border-[#2E2E3A] bg-[#121215]/90 p-10 text-center shadow-2xl">
                            <div className="mb-4 grid h-11 w-11 grid-cols-2 gap-1 rounded-xl border border-[#2E2E3A] bg-[#18181D] p-2">
                              <span className="rounded-full bg-[#F4F4F5]" />
                              <span className="rounded-full bg-[#6366F1]" />
                              <span className="rounded-full bg-[#71717A]" />
                              <span className="rounded-full bg-[#F4F4F5]" />
                            </div>
                            <h2 className="text-base font-semibold tracking-tight text-[#F4F4F5]">
                              Your canvas is empty
                            </h2>
                            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#A1A1AA]">
                              Upload your own design screens to collect pins, text notes, and audio feedback.
                            </p>
                            <div className="mt-6 flex w-full flex-col gap-2.5">
                              <button
                                type="button"
                                onClick={() => uploadInputRef.current?.click()}
                                className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#4F46E5] px-4 text-xs font-medium text-white transition hover:-translate-y-px hover:bg-[#4338CA] active:scale-[0.98]"
                              >
                                <Icon d={ICONS.upload} className="w-4 h-4" />
                                Upload design screen (PNG / JPG / WebP)
                              </button>
                              <button
                                type="button"
                                onClick={() => setFigmaModalOpen(true)}
                                className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[#24242B] bg-[#1A1A1F] px-4 text-xs font-medium text-[#D4D4D8] transition hover:border-[#3F3F4A] hover:text-white active:scale-[0.98]"
                              >
                                <Icon d={ICONS.figma} className="w-3.5 h-3.5" />
                                Connect Figma
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => setShowSamples(true)}
                              className="mt-4 text-[11px] text-[#71717A] underline underline-offset-4 hover:text-[#A1A1AA]"
                            >
                              Or load sample Solstice screens
                            </button>
                          </div>
                        )}
                        {showSamples && ARTBOARDS.map((board) => {
                          const boardPins = pins.filter((p) => p.artboardId === board.id);
                          const boardComments = comments[board.id] || [];
                          const isRec = recordingFor === board.id;
                          const isActiveFrame = activeFrameId === board.id;

                          return (
                            <div
                              key={board.id}
                              data-frame-id={board.id}
                              onClick={() => setActiveFrameId(board.id)}
                              className="w-[340px] shrink-0 flex flex-col gap-3"
                            >
                              {/* Figma-style frame name header */}
                              <div className="flex items-center justify-between px-0.5">
                                <span
                                  className={`text-xs font-medium flex items-center gap-1.5 ${isActiveFrame ? 'text-[#A5B4FC]' : 'text-[#A1A1AA]'
                                    }`}
                                >
                                  <span className="font-mono text-[10px] opacity-80">#</span>
                                  {board.label}
                                </span>
                                <span className="font-mono text-[10px] text-[#71717A]">
                                  {board.dims} · {version}
                                </span>
                              </div>

                              <div
                                onClick={(e) => handleArtboardClick(e, board.id)}
                                className={`h-[340px] rounded-md overflow-hidden border bg-[#F5F2EB] relative shadow-[0_24px_60px_rgba(0,0,0,0.55)] transition-colors ${isActiveFrame
                                  ? 'border-[#6366F1] ring-1 ring-[#6366F1]/40'
                                  : 'border-[#2C2C36] hover:border-[#6366F1]/60'
                                  } ${tool === 'pin' && !isApproved
                                    ? 'cursor-crosshair'
                                    : tool === 'pan' || spaceHeld
                                      ? 'cursor-grab'
                                      : 'cursor-default'
                                  }`}
                                style={{
                                  transform: isFlipping ? 'rotateY(90deg) scale(0.96)' : 'rotateY(0deg)',
                                  transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                                }}
                              >
                                <SampleArtboard id={board.id} version={version} />
                                {boardPins.map((pin) => (
                                  <button
                                    key={pin.id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedPinId(pin.id);
                                      if (role === 'designer') setSidebarTab('pins');
                                    }}
                                    style={{
                                      left: `${pin.x}%`,
                                      top: `${pin.y}%`,
                                      animation: 'pinPop 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                                    }}
                                    className={`absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center shadow-lg border transition ${pin.status === 'resolved'
                                      ? 'bg-[#10B981] text-[#0A0A0B] border-[#065F46]'
                                      : pin.status === 'conflict'
                                        ? 'bg-[#EF4444] text-white border-[#991B1B]'
                                        : 'bg-[#F59E0B] text-[#0A0A0B] border-[#92400E]'
                                      } ${selectedPinId === pin.id ? 'scale-125 ring-2 ring-white/80 z-20' : 'z-10'}`}
                                  >
                                    {pin.status === 'resolved' ? '✓' : pin.num}
                                  </button>
                                ))}
                              </div>

                              {/* Per-Layer Review Dock (Bigger, calmer, low cognitive load) */}
                              <div className="rounded-xl bg-[#121215] border border-[#24242B] p-4 space-y-3 shadow-[0_12px_32px_rgba(0,0,0,0.35)]">
                                {!isApproved && (
                                  <div className="flex items-center justify-between gap-2 text-[11px]">
                                    <div className="flex items-center gap-1.5">
                                      {(['note', 'question', 'urgent'] as CommentTag[]).map((tg) => (
                                        <button
                                          key={tg}
                                          type="button"
                                          onClick={() => setDraftTags((prev) => ({ ...prev, [board.id]: tg }))}
                                          className={`px-2.5 py-1 rounded-md capitalize font-medium border transition active:scale-[0.97] ${draftTags[board.id] === tg
                                            ? tg === 'urgent'
                                              ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-[#EF4444]'
                                              : tg === 'question'
                                                ? 'border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#F59E0B]'
                                                : 'border-[#6366F1]/40 bg-[#4F46E5]/15 text-[#A5B4FC]'
                                            : 'border-transparent text-[#71717A] hover:text-[#D4D4D8]'
                                            }`}
                                        >
                                          {tg}
                                        </button>
                                      ))}
                                    </div>
                                    <div className="flex items-center gap-1 font-mono">
                                      <button
                                        type="button"
                                        title="Insert bullet"
                                        onClick={() =>
                                          setDraftTexts((prev) => ({
                                            ...prev,
                                            [board.id]: `${prev[board.id]}${prev[board.id] ? ' ' : ''}• `,
                                          }))
                                        }
                                        className="px-1.5 py-0.5 rounded bg-[#1A1A1F] text-[#A1A1AA] hover:text-white"
                                      >
                                        •
                                      </button>
                                      <button
                                        type="button"
                                        title="Mention client"
                                        onClick={() =>
                                          setDraftTexts((prev) => ({
                                            ...prev,
                                            [board.id]: `${prev[board.id]}${prev[board.id] ? ' ' : ''}@Meera `,
                                          }))
                                        }
                                        className="px-1.5 py-0.5 rounded bg-[#1A1A1F] text-[#A1A1AA] hover:text-white"
                                      >
                                        @
                                      </button>
                                      <button
                                        type="button"
                                        title="Insert bold"
                                        onClick={() =>
                                          setDraftTexts((prev) => ({
                                            ...prev,
                                            [board.id]: `${prev[board.id]}**text**`,
                                          }))
                                        }
                                        className="px-1.5 py-0.5 rounded bg-[#1A1A1F] font-bold text-[#A1A1AA] hover:text-white"
                                      >
                                        B
                                      </button>
                                    </div>
                                  </div>
                                )}
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    disabled={isApproved}
                                    value={draftTexts[board.id]}
                                    onChange={(e) =>
                                      setDraftTexts((prev) => ({
                                        ...prev,
                                        [board.id]: e.target.value,
                                      }))
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') handleAddTextComment(board.id);
                                    }}
                                    placeholder={isApproved ? 'Locked' : `Write a ${draftTags[board.id]} on ${board.label}…`}
                                    className="flex-1 min-w-0 h-10 bg-[#0A0A0B] border border-[#24242B] rounded-lg px-3 text-[13px] text-[#F4F4F5] placeholder:text-[#71717A] transition focus:outline-none focus:border-[#6366F1] disabled:opacity-50"
                                  />
                                  <button
                                    onClick={() => handleAddTextComment(board.id)}
                                    disabled={isApproved}
                                    className="p-1.5 rounded-lg bg-[#1A1A1F] border border-[#24242B] text-[#A1A1AA] hover:text-[#F4F4F5] disabled:opacity-40"
                                  >
                                    <Icon d={ICONS.send} className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => toggleVoiceRecord(board.id)}
                                    disabled={isApproved}
                                    className={`p-1.5 rounded-lg border transition disabled:opacity-40 ${isRec
                                      ? 'bg-[#EF4444]/20 border-[#EF4444] text-[#EF4444]'
                                      : 'bg-[#1A1A1F] border-[#24242B] text-[#A5B4FC]'
                                      }`}
                                  >
                                    <Icon d={isRec ? ICONS.stop : ICONS.mic} className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                {!isApproved && (
                                  <div className="flex items-center justify-between text-[9.5px] text-[#71717A]">
                                    <span>AI transcribes audio notes</span>
                                    <div className="flex items-center gap-2 font-mono">
                                      <span>{draftTexts[board.id].length}/280</span>
                                      {draftTexts[board.id].length > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => setDraftTexts((prev) => ({ ...prev, [board.id]: '' }))}
                                          className="text-[#A1A1AA] hover:text-white"
                                        >
                                          Clear
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                )}
                                {isRec && (
                                  <div className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-[11px] text-[#EF4444]">
                                    <span>Recording… tap stop</span>
                                    <Waveform active color="bg-[#EF4444]" />
                                  </div>
                                )}

                                {boardComments.length > 0 && (
                                  <div className="space-y-1.5 pt-1 border-t border-[#24242B]">
                                    {boardComments.map((c) => (
                                      <div
                                        key={c.id}
                                        className="rounded-lg bg-[#1A1A1F] border border-[#24242B] p-2 text-[11px] space-y-1"
                                      >
                                        <div className="flex justify-between text-[10px] text-[#A1A1AA]">
                                          <div className="flex items-center gap-1.5">
                                            <span className="font-medium text-[#F4F4F5]">{c.author}</span>
                                            {c.tag && c.tag !== 'note' && (
                                              <span
                                                className={`rounded px-1 text-[9px] font-medium capitalize ${c.tag === 'urgent'
                                                  ? 'bg-[#EF4444]/20 text-[#EF4444]'
                                                  : 'bg-[#F59E0B]/20 text-[#F59E0B]'
                                                  }`}
                                              >
                                                {c.tag}
                                              </span>
                                            )}
                                          </div>
                                          <span className="font-mono">{c.timestamp}</span>
                                        </div>
                                        {c.type === 'audio' ? (
                                          <div className="space-y-1.5">
                                            <div className="flex items-center justify-between gap-2 bg-[#121215] rounded px-2 py-1 border border-[#24242B]">
                                              <button
                                                type="button"
                                                onClick={() => togglePlayAudio(c)}
                                                className="text-[#A5B4FC]"
                                              >
                                                <Icon
                                                  d={playingAudioId === c.id ? ICONS.pause : ICONS.play}
                                                  className="w-3 h-3"
                                                />
                                              </button>
                                              <Waveform active={playingAudioId === c.id} />
                                              <span className="font-mono text-[10px] text-[#A1A1AA]">
                                                {c.duration}
                                              </span>
                                            </div>
                                            <div className="flex items-center justify-between text-[9.5px] font-mono text-[#71717A]">
                                              <div className="flex items-center gap-2">
                                                <button
                                                  type="button"
                                                  onClick={() => cycleAudioSpeed(c.id)}
                                                  className="rounded bg-[#121215] px-1.5 py-0.5 text-[#D4D4D8] hover:text-white"
                                                >
                                                  {audioSpeed[c.id] ?? 1}×
                                                </button>
                                                {role === 'designer' && (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setHiddenTranscripts((prev) => ({
                                                        ...prev,
                                                        [c.id]: !prev[c.id],
                                                      }))
                                                    }
                                                    className="hover:text-[#D4D4D8]"
                                                  >
                                                    {hiddenTranscripts[c.id] ? 'Show text' : 'Hide text'}
                                                  </button>
                                                )}
                                              </div>
                                              <div className="flex items-center gap-2">
                                                <button
                                                  type="button"
                                                  onClick={() => handleDownloadAudio(c)}
                                                  className="hover:text-[#D4D4D8]"
                                                >
                                                  Save
                                                </button>
                                                {!isApproved && (
                                                  <button
                                                    type="button"
                                                    onClick={() => deleteComment(board.id, c.id)}
                                                    className="text-[#EF4444]/80 hover:text-[#EF4444]"
                                                  >
                                                    Delete
                                                  </button>
                                                )}
                                              </div>
                                            </div>
                                            {role === 'designer' && !hiddenTranscripts[c.id] && (
                                              <p className="text-[10.5px] text-[#A1A1AA] italic">
                                                “{c.transcript}”
                                              </p>
                                            )}
                                          </div>
                                        ) : (
                                          <div className="space-y-1.5">
                                            <p className="text-[#D4D4D8] leading-snug">{c.text}</p>
                                            <div className="flex items-center justify-end gap-2 text-[9.5px] font-mono text-[#71717A]">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  navigator.clipboard?.writeText(c.text ?? '').catch(() => { });
                                                  showToast('Copied note text');
                                                }}
                                                className="hover:text-[#D4D4D8]"
                                              >
                                                Copy
                                              </button>
                                              {!isApproved && (
                                                <button
                                                  type="button"
                                                  onClick={() => deleteComment(board.id, c.id)}
                                                  className="text-[#EF4444]/80 hover:text-[#EF4444]"
                                                >
                                                  Delete
                                                </button>
                                              )}
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}

                        {/* Automatically render uploaded image right on the endless artboard! */}
                        {/* Imported Figma frames (immutable 2x PNG snapshots stored in private S3) */}
                        {importedLayers.map((layer) => {
                          const layerPins = pins.filter((p) => p.artboardId === layer.id);
                          const layerComments = comments[layer.id] || [];
                          const currentTag = draftTags[layer.id] || 'note';
                          const isRec = recordingFor === layer.id;
                          const isActiveFrame = activeFrameId === layer.id;
                          return (
                            <div
                              key={layer.id}
                              data-frame-id={layer.id}
                              onClick={() => setActiveFrameId(layer.id)}
                              className="w-[360px] shrink-0 flex flex-col gap-3"
                            >
                              <div className="flex items-center justify-between gap-2 px-1">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="inline-flex items-center rounded bg-[#1A1A1F] border border-[#24242B] px-1.5 py-0.5 text-[10px] font-medium text-[#A5B4FC] shrink-0">
                                    {layer.pageName}
                                  </span>
                                  <span className="text-xs font-medium text-[#F4F4F5] truncate">
                                    {layer.name}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[10px] font-mono text-[#71717A]">
                                    {layer.width}x{layer.height}
                                  </span>
                                  {role === 'designer' && (
                                    <button
                                      type="button"
                                      onClick={async (e) => {
                                        e.stopPropagation();
                                        setImportedLayers((prev) => prev.filter((item) => item.id !== layer.id));
                                        setPins((prev) => prev.filter((p) => p.artboardId !== layer.id));
                                        setComments((prev) => {
                                          const next = { ...prev };
                                          delete next[layer.id];
                                          return next;
                                        });
                                        if (awsSession && awsEnv.isConfigured) {
                                          const fresh = await ensureFreshToken(awsSession);
                                          if (fresh) {
                                            await awsApi.deleteLayer(fresh.idToken, activeProjectId, layer.id).catch(() => {});
                                          }
                                        }
                                        showToast(`Deleted frame: ${layer.name}`);
                                      }}
                                      className="inline-flex items-center gap-1 rounded-md border border-[#24242B] bg-[#1A1A1F] px-2 py-1 text-[10px] text-[#A1A1AA] hover:border-[#EF4444]/60 hover:bg-[#EF4444]/10 hover:text-[#FCA5A5] transition"
                                      title="Delete frame from canvas"
                                    >
                                      <Icon d={ICONS.trash} className="w-3 h-3" />
                                      Delete
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Interactive Figma PNG snapshot frame with pin drop */}
                              <div
                                onClick={(e) => handleArtboardClick(e, layer.id)}
                                className={`relative rounded-xl border bg-[#121215] overflow-hidden shadow-2xl transition ${
                                  isActiveFrame
                                    ? 'border-[#6366F1] ring-1 ring-[#6366F1]/40'
                                    : 'border-[#24242B] hover:border-[#6366F1]/60'
                                } ${tool === 'pin' && !isApproved ? 'cursor-crosshair' : 'cursor-default'}`}
                              >
                                <img
                                  src={layer.imageUrl}
                                  alt={`${layer.pageName} - ${layer.name}`}
                                  className="w-full h-auto block select-none pointer-events-none"
                                  draggable={false}
                                />
                                {layerPins.map((pin) => (
                                  <button
                                    key={pin.id}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedPinId(pin.id);
                                      if (role === 'designer') setSidebarTab('pins');
                                    }}
                                    style={{
                                      left: `${pin.x}%`,
                                      top: `${pin.y}%`,
                                      animation: 'pinPop 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                                    }}
                                    className={`absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center shadow-lg border transition ${
                                      pin.status === 'resolved'
                                        ? 'bg-[#10B981] text-[#0A0A0B] border-[#065F46]'
                                        : 'bg-[#F59E0B] text-[#0A0A0B] border-[#92400E]'
                                    } ${selectedPinId === pin.id ? 'scale-125 ring-2 ring-white/80 z-20' : 'z-10'}`}
                                  >
                                    {pin.status === 'resolved' ? '✓' : pin.num}
                                  </button>
                                ))}
                                <div className="flex items-center justify-between border-t border-[#24242B] bg-[#0A0A0B]/90 px-3 py-1.5 text-[10px] font-mono text-[#71717A]">
                                  <span>PNG 2x snapshot</span>
                                  <span title={layer.sha256}>SHA {layer.sha256.slice(0, 8)}</span>
                                </div>
                              </div>

                              {/* Full interactive bottom review dock (tags, text, audio, thread) */}
                              <div className="rounded-xl bg-[#121215] border border-[#24242B] p-4 space-y-3">
                                {!isApproved && (
                                  <>
                                    <div className="flex items-center gap-1.5">
                                      {(['note', 'question', 'urgent'] as CommentTag[]).map((t) => (
                                        <button
                                          key={t}
                                          type="button"
                                          onClick={() =>
                                            setDraftTags((prev) => ({ ...prev, [layer.id]: t }))
                                          }
                                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize border transition active:scale-[0.97] ${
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
                                    <div className="flex items-center gap-2">
                                      <input
                                        type="text"
                                        value={draftTexts[layer.id] || ''}
                                        onChange={(e) =>
                                          setDraftTexts((prev) => ({ ...prev, [layer.id]: e.target.value }))
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') handleAddTextComment(layer.id);
                                        }}
                                        placeholder={`Write a ${currentTag} on ${layer.name}...`}
                                        className="flex-1 min-w-0 h-10 bg-[#0A0A0B] border border-[#24242B] rounded-lg px-3 text-[13px] text-[#F4F4F5] placeholder:text-[#71717A] transition focus:outline-none focus:border-[#6366F1]"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => handleAddTextComment(layer.id)}
                                        className="h-10 px-3 rounded-lg bg-[#1A1A1F] border border-[#24242B] hover:border-[#3F3F4A] text-[#F4F4F5] text-xs font-medium transition active:scale-[0.97]"
                                      >
                                        Send
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => toggleVoiceRecord(layer.id)}
                                        title={isRec ? 'Stop recording' : 'Record audio note'}
                                        className={`h-10 w-10 flex items-center justify-center rounded-lg border transition active:scale-[0.97] ${
                                          isRec
                                            ? 'bg-[#EF4444]/15 border-[#EF4444] text-[#EF4444] animate-pulse'
                                            : 'bg-[#1A1A1F] border-[#24242B] text-[#A5B4FC] hover:border-[#3F3F4A]'
                                        }`}
                                      >
                                        <Icon d={isRec ? ICONS.stop : ICONS.mic} className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </>
                                )}
                                {layerComments.length === 0 ? (
                                  <p className="text-[11px] text-[#71717A]">
                                    No comments yet. Select Pin mode to drop a pin or add a note above.
                                  </p>
                                ) : (
                                  <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                                    {layerComments.map((c) => (
                                      <div
                                        key={c.id}
                                        className="rounded-lg bg-[#0A0A0B] border border-[#24242B] p-2.5 text-[11px] space-y-1.5"
                                      >
                                        <div className="flex items-center justify-between gap-2 text-[10px] text-[#A1A1AA]">
                                          <div className="flex items-center gap-1.5 min-w-0">
                                            <span className="font-medium text-[#F4F4F5] truncate">{c.author}</span>
                                            {c.tag && (
                                              <span
                                                className={`px-1.5 py-0.5 rounded text-[9px] uppercase font-mono ${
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
                                          <span className="font-mono shrink-0">{c.timestamp}</span>
                                        </div>
                                        {c.type === 'audio' && c.audioDataUrl ? (
                                          <audio controls src={c.audioDataUrl} className="w-full h-8" />
                                        ) : (
                                          <p className="text-[#D4D4D8]">{c.text}</p>
                                        )}
                                        {!isApproved && (
                                          <div className="flex justify-end">
                                            <button
                                              type="button"
                                              onClick={() => deleteComment(layer.id, c.id)}
                                              className="font-mono text-[9.5px] text-[#EF4444]/80 hover:text-[#EF4444]"
                                            >
                                              Delete
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                        {uploadedPreviewUrl && (() => {
                          const upPins = pins.filter((p) => p.artboardId === 'uploaded');
                          const upComments = comments.uploaded ?? [];
                          return (
                            <div data-frame-id="uploaded" className="w-[340px] shrink-0 flex flex-col gap-3">
                              <div className="flex items-center justify-between text-[11px] font-mono">
                                <span className="font-semibold text-[#F4F4F5]"># Uploaded Artwork</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setUploadedPreviewUrl(null);
                                    setPins((prev) => prev.filter((p) => p.artboardId !== 'uploaded'));
                                    setComments((prev) => ({ ...prev, uploaded: [] }));
                                    showToast('Deleted uploaded frame');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#24242B] bg-[#1A1A1F] px-2 py-1 text-[10px] text-[#A1A1AA] hover:border-[#EF4444]/60 hover:bg-[#EF4444]/10 hover:text-[#FCA5A5] transition"
                                  title="Delete uploaded frame"
                                >
                                  <Icon d={ICONS.trash} className="w-3 h-3" />
                                  Delete
                                </button>
                              </div>
                              <div
                                onClick={(e) => handleArtboardClick(e, 'uploaded')}
                                className={`h-[340px] overflow-hidden rounded-md border bg-[#121215] relative shadow-[0_24px_60px_rgba(0,0,0,0.55)] ${
                                  activeFrameId === 'uploaded'
                                    ? 'border-[#6366F1] ring-1 ring-[#6366F1]/40'
                                    : 'border-[#2C2C36] hover:border-[#6366F1]/60'
                                } ${tool === 'pin' && !isApproved ? 'cursor-crosshair' : 'cursor-default'}`}
                              >
                                <img
                                  src={uploadedPreviewUrl}
                                  alt="Uploaded design layer"
                                  className="h-full w-full object-contain bg-[#0A0A0B] select-none pointer-events-none"
                                />
                                {upPins.map((pin) => (
                                  <button
                                    key={pin.id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedPinId(pin.id);
                                      if (role === 'designer') setSidebarTab('pins');
                                    }}
                                    style={{
                                      left: `${pin.x}%`,
                                      top: `${pin.y}%`,
                                      animation: 'pinPop 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                                    }}
                                    className={`absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center shadow-lg border transition ${
                                      pin.status === 'resolved'
                                        ? 'bg-[#10B981] text-[#0A0A0B] border-[#065F46]'
                                        : 'bg-[#F59E0B] text-[#0A0A0B] border-[#92400E]'
                                    } ${selectedPinId === pin.id ? 'scale-125 ring-2 ring-white/80 z-20' : 'z-10'}`}
                                  >
                                    {pin.status === 'resolved' ? '✓' : pin.num}
                                  </button>
                                ))}
                              </div>
                              <div className="rounded-xl bg-[#121215] border border-[#24242B] p-3 space-y-2.5">
                                {!isApproved && (
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    value={draftTexts.uploaded || ''}
                                    onChange={(e) =>
                                      setDraftTexts((prev) => ({ ...prev, uploaded: e.target.value }))
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') handleAddTextComment('uploaded');
                                    }}
                                    placeholder={isApproved ? 'Locked' : `Write a ${draftTags.uploaded} on Uploaded Artwork…`}
                                    className="flex-1 min-w-0 h-10 bg-[#0A0A0B] border border-[#24242B] rounded-lg px-3 text-[13px] text-[#F4F4F5] placeholder:text-[#71717A] transition focus:outline-none focus:border-[#6366F1] disabled:opacity-50"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleAddTextComment('uploaded')}
                                    className="h-10 px-3 rounded-lg bg-[#1A1A1F] border border-[#24242B] hover:border-[#3F3F4A] text-[#F4F4F5] text-xs transition active:scale-[0.97]"
                                  >
                                    Send
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleVoiceRecord('uploaded')}
                                    title={recordingFor === 'uploaded' ? 'Stop recording' : 'Record audio note'}
                                    className={`h-10 w-10 flex items-center justify-center rounded-lg border transition active:scale-[0.97] ${
                                      recordingFor === 'uploaded'
                                        ? 'bg-[#EF4444]/15 border-[#EF4444] text-[#EF4444] animate-pulse'
                                        : 'bg-[#1A1A1F] border-[#24242B] text-[#A5B4FC] hover:border-[#3F3F4A]'
                                    }`}
                                  >
                                    <Icon d={recordingFor === 'uploaded' ? ICONS.stop : ICONS.mic} className="w-4 h-4" />
                                  </button>
                                </div>
                                )}
                                {upComments.length === 0 ? (
                                  <p className="text-[11px] text-[#71717A]">
                                    No comments yet. Click the artwork in Pin mode or write a note above.
                                  </p>
                                ) : (
                                  <div className="space-y-1.5 max-h-28 overflow-y-auto pr-1">
                                    {upComments.map((c) => (
                                      <div key={c.id} className="rounded-lg bg-[#0A0A0B] border border-[#24242B] p-2 text-[11px] space-y-1">
                                        <div className="flex items-center justify-between text-[10px] text-[#A1A1AA]">
                                          <span className="font-medium text-[#F4F4F5]">{c.author}</span>
                                          <span className="font-mono">{c.timestamp}</span>
                                        </div>
                                        <p className="text-[#D4D4D8]">{c.text}</p>
                                        {!isApproved && (
                                          <div className="flex justify-end">
                                            <button
                                              type="button"
                                              onClick={() => deleteComment('uploaded', c.id)}
                                              className="font-mono text-[9.5px] text-[#EF4444]/80 hover:text-[#EF4444]"
                                            >
                                              Delete
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>

                  {/* Bottom Floating Figma Toolbar */}
                  <div data-tour="canvas-toolbar" className="absolute bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 rounded-xl bg-[#1A1A20]/95 border border-[#2C2C36] p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.65)] backdrop-blur-md">
                    {([
                      { id: 'select', label: 'Select', icon: ICONS.cursor },
                      { id: 'pin', label: 'Pin', icon: ICONS.pin },
                      { id: 'pan', label: 'Pan', icon: ICONS.hand },
                      { id: 'compare', label: 'Compare', icon: ICONS.compare },
                    ] as Array<{ id: ToolMode; label: string; icon: string | string[] }>).map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setTool(t.id)}
                        className={`px-3 py-1.5 rounded-full text-xs flex items-center gap-1.5 ${tool === t.id ? 'bg-[#4F46E5] text-[#F4F4F5]' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                          }`}
                      >
                        <Icon d={t.icon} className="w-3.5 h-3.5" />
                        {t.label}
                      </button>
                    ))}
                    <div className="w-px h-4 bg-[#24242B] mx-1" />
                    <button
                      type="button"
                      onClick={() => uploadInputRef.current?.click()}
                      title="Upload screen to canvas"
                      className="px-3 py-1.5 rounded-full text-xs flex items-center gap-1.5 text-[#A5B4FC] hover:bg-[#23232C] transition active:scale-[0.97]"
                    >
                      <Icon d={ICONS.upload} className="w-3.5 h-3.5" />
                      Upload
                    </button>
                    <div className="w-px h-4 bg-[#24242B] mx-1" />
                    <button
                      onClick={() => setZoom((z) => Math.max(0.35, +(z - 0.15).toFixed(2)))}
                      className="p-1.5 rounded-full text-[#A1A1AA] hover:text-[#F4F4F5]"
                    >
                      <Icon d={ICONS.zoomOut} className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={resetCanvasView}
                      title="Reset view"
                      className="font-mono text-[11px] text-[#A1A1AA] hover:text-[#F4F4F5] w-11 text-center"
                    >
                      {Math.round(zoom * 100)}%
                    </button>
                    <button
                      onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}
                      className="p-1.5 rounded-full text-[#A1A1AA] hover:text-[#F4F4F5]"
                    >
                      <Icon d={ICONS.zoomIn} className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Edge-anchored open-panel buttons (shown only while panel is collapsed) */}
                  {role === 'designer' && !showLeftPanel && (
                    <button
                      type="button"
                      onClick={() => setShowLeftPanel(true)}
                      title="Show left panel"
                      aria-label="Show left panel"
                      className="absolute bottom-5 left-5 z-30 flex h-9 w-9 items-center justify-center rounded-xl border border-[#2C2C36] bg-[#1A1A20]/95 text-[#A1A1AA] shadow-lg backdrop-blur-md transition hover:text-[#F4F4F5]"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4" aria-hidden="true">
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                        <path d="M9 3v18" />
                      </svg>
                    </button>
                  )}
                  {role === 'designer' && !showRightPanel && (
                    <button
                      type="button"
                      onClick={() => setShowRightPanel(true)}
                      title="Show right panel"
                      aria-label="Show right panel"
                      className="absolute bottom-5 right-5 z-30 flex h-9 w-9 items-center justify-center rounded-xl border border-[#2C2C36] bg-[#1A1A20]/95 text-[#A1A1AA] shadow-lg backdrop-blur-md transition hover:text-[#F4F4F5]"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4" aria-hidden="true">
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                        <path d="M15 3v18" />
                      </svg>
                    </button>
                  )}
                </>
              )}
            </main>

            {/* DESIGNER ONLY: 360px Sidebar (collapsible) */}
            {role === 'designer' && showRightPanel && (
              <aside data-tour="right-rail" className="w-[360px] shrink-0 border-l border-[#24242B] bg-[#121215] flex flex-col overflow-hidden">
                <div className="grid grid-cols-4 border-b border-[#24242B] text-[11px] font-medium">
                  {([
                    { id: 'pins', label: `Pins (${visiblePins.length})` },
                    { id: 'tasks', label: `Tasks (${derivedTasks.length})` },
                    { id: 'conflicts', label: `Conflicts (${conflictPins.length})` },
                    { id: 'layers', label: 'Layers' },
                  ] as Array<{ id: SidebarTab; label: string }>).map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setSidebarTab(tab.id)}
                      className={`py-3 border-b-2 transition ${sidebarTab === tab.id
                        ? 'border-[#4F46E5] text-[#F4F4F5]'
                        : 'border-transparent text-[#A1A1AA] hover:text-[#F4F4F5]'
                        }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {sidebarTab === 'pins' && (
                    <div className="flex items-center justify-between gap-2 pb-1">
                      <select
                        aria-label="Filter by reviewer"
                        value={reviewerFilter}
                        onChange={(e) => setReviewerFilter(e.target.value)}
                        className="h-7 flex-1 rounded-md border border-[#24242B] bg-[#0A0A0B] px-2 text-[11px] text-[#D4D4D8] focus:border-[#6366F1] focus:outline-none"
                      >
                        <option value="all">All reviewers</option>
                        {reviewerNames.map((name) => (
                          <option key={name} value={name}>{name}</option>
                        ))}
                      </select>
                      {!isApproved && (
                        <button
                          type="button"
                          onClick={handleResolveAllOpen}
                          className="h-7 shrink-0 rounded-md border border-[#24242B] bg-[#1A1A1F] px-2 text-[10.5px] font-medium text-[#A1A1AA] hover:text-[#10B981]"
                        >
                          Resolve all
                        </button>
                      )}
                    </div>
                  )}
                  {sidebarTab === 'pins' && filteredPins.length === 0 && (
                    <div className="rounded-xl border border-dashed border-[#24242B] bg-[#0A0A0B]/70 px-4 py-8 text-center">
                      <p className="text-xs font-medium text-[#D4D4D8]">No pins yet</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#71717A]">
                        Select Pin mode in the bottom bar and click any spot on a frame.
                      </p>
                    </div>
                  )}
                  {sidebarTab === 'pins' &&
                    filteredPins.map((pin) => (
                      <div
                        key={pin.id}
                        onClick={() => {
                          setSelectedPinId(pin.id);
                          focusFrameOnCanvas(pin.artboardId);
                        }}
                        className={`rounded-xl p-3 border cursor-pointer transition ${selectedPinId === pin.id
                          ? 'bg-[#1A1A1F] border-[#6366F1]/50'
                          : 'bg-[#0A0A0B] border-[#24242B] hover:border-[#3F3F4A]'
                          }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-5 h-5 shrink-0 rounded-full text-[10px] font-bold flex items-center justify-center ${pin.status === 'resolved'
                                ? 'bg-[#10B981] text-[#0A0A0B]'
                                : pin.status === 'conflict'
                                  ? 'bg-[#EF4444] text-white'
                                  : 'bg-[#F59E0B] text-[#0A0A0B]'
                                }`}
                            >
                              {pin.status === 'resolved' ? '✓' : pin.num}
                            </span>
                            <span className="text-xs font-medium truncate">{pin.author}</span>
                          </div>
                          <span className="font-mono text-[10px] text-[#A5B4FC] truncate max-w-[110px]" title={getFrameLabel(pin.artboardId)}>
                            {getFrameLabel(pin.artboardId)}
                          </span>
                        </div>
                        <p className="text-xs text-[#D4D4D8]">{pin.text}</p>
                        <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-[#24242B]">
                          <span className="font-mono text-[10px] text-[#A1A1AA]">{pin.timestamp}</span>
                          <div className="flex items-center gap-2.5">
                            {!isApproved && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deletePin(pin.id);
                                }}
                                className="text-[10.5px] font-medium text-[#EF4444]/80 hover:text-[#EF4444]"
                              >
                                Delete
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handlePromotePinToTask(pin);
                              }}
                              className="text-[10.5px] font-medium text-[#A1A1AA] hover:text-[#F4F4F5]"
                            >
                              + Task
                            </button>
                            <button
                              disabled={isApproved}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleResolvePin(pin.id);
                              }}
                              className="text-[11px] font-medium text-[#A5B4FC] hover:underline disabled:opacity-40"
                            >
                              {pin.status === 'resolved' ? 'Reopen' : 'Mark resolved'}
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}

                  {sidebarTab === 'tasks' &&
                    derivedTasks.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-xl p-3 bg-[#0A0A0B] border border-[#24242B] space-y-1.5"
                      >
                        <span className="font-mono text-[10px] uppercase text-[#A5B4FC]">
                          Draft Task · {t.artboardId}
                        </span>
                        <p className="text-xs text-[#F4F4F5] font-medium">{t.task}</p>
                        <p className="text-[11px] text-[#A1A1AA] italic">“{t.source}”</p>
                      </div>
                    ))}

                  {sidebarTab === 'conflicts' &&
                    conflictPins.map((pin) => (
                      <div
                        key={pin.id}
                        className="rounded-xl p-3 bg-[#EF4444]/10 border border-[#EF4444]/30 space-y-1.5"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-medium text-[#EF4444]">
                          <Icon d={ICONS.alert} className="w-3.5 h-3.5" />
                          Conflict on Pin #{pin.num}
                        </div>
                        <p className="text-xs text-[#F4F4F5]">{pin.text}</p>
                        <p className="text-[11px] text-[#FCA5A5]">{pin.conflictNote}</p>
                      </div>
                    ))}

                  {sidebarTab === 'layers' && (
                    <div className="space-y-4">
                      <div className="space-y-2">
                        {ARTBOARDS.map((b) => (
                          <div
                            key={b.id}
                            className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0A0A0B] border border-[#24242B] text-xs"
                          >
                            <span className="flex items-center gap-2">
                              <Icon d={ICONS.layers} className="w-3.5 h-3.5 text-[#A1A1AA]" />
                              {b.label}
                            </span>
                            <span className="font-mono text-[10px] text-[#A1A1AA]">{b.dims}</span>
                          </div>
                        ))}
                      </div>
                      <div className="pt-3 border-t border-[#24242B] space-y-2.5">
                        <label className="block text-[11px] text-[#A1A1AA]">
                          Revision limit:{' '}
                          <span className="font-mono text-[#F4F4F5]">{revisionLimit}</span>
                        </label>
                        <input
                          type="range"
                          min={1}
                          max={5}
                          value={revisionLimit}
                          onChange={(e) => setRevisionLimit(Number(e.target.value))}
                          className="w-full accent-[#4F46E5]"
                        />
                        <label className="flex items-start gap-2 rounded-lg border border-[#24242B] bg-[#0A0A0B] p-2.5 text-[11px] text-[#A1A1AA] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={waiveRevision}
                            onChange={(e) => setWaiveRevision(e.target.checked)}
                            className="mt-0.5 accent-[#4F46E5]"
                          />
                          <span>
                            Waive V2 as designer error
                            <input
                              type="text"
                              value={waiverNote}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setWaiverNote(e.target.value)}
                              className="mt-1 block w-full rounded border border-[#24242B] bg-[#121215] px-2 py-1 text-[10.5px] text-[#F4F4F5]"
                            />
                          </span>
                        </label>
                        <input
                          ref={uploadInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleUploadFile}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => uploadInputRef.current?.click()}
                          className="w-full py-2 rounded-lg bg-[#1A1A1F] border border-[#24242B] text-xs flex items-center justify-center gap-2 hover:border-[#3F3F4A] transition active:scale-[0.98]"
                        >
                          <Icon d={ICONS.upload} className="w-3.5 h-3.5" />
                          Upload PNG / JPG / WebP
                        </button>
                        <button
                          type="button"
                          onClick={() => setFigmaModalOpen(true)}
                          className="w-full py-2 rounded-lg bg-[#1A1A1F] border border-[#24242B] text-xs flex items-center justify-center gap-2 hover:border-[#3F3F4A] transition active:scale-[0.98]"
                        >
                          <Icon d={ICONS.figma} className="w-3.5 h-3.5" />
                          Import from Figma
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void handleCopyShareLink(activeProjectId);
                          }}
                          className="w-full py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-medium flex items-center justify-center gap-2"
                        >
                          <Icon d={ICONS.link} className="w-3.5 h-3.5" />
                          Create client link
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                <div className="px-3 py-2 border-t border-[#24242B] flex items-center justify-between">
                  <span className="text-[10px] font-mono text-[#71717A]">Inspector</span>
                  <button
                    type="button"
                    onClick={() => setShowRightPanel(false)}
                    title="Hide right panel"
                    aria-label="Hide right panel"
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#2C2C36] bg-[#1E1E24] text-[#A5B4FC] hover:bg-[#262630] transition"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5" aria-hidden="true">
                      <rect x="3" y="3" width="18" height="18" rx="2" />
                      <path d="M15 3v18" />
                    </svg>
                  </button>
                </div>
              </aside>
            )}
          </div>
        </div>
      )}

      {/* APPROVAL MODAL */}
      {showApproveModal && (
        <div className="fixed inset-0 z-50 bg-[#0A0A0B]/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmApproval}
            className="w-full max-w-[460px] rounded-2xl bg-[#1A1A1F] border border-[#24242B] p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-medium">Approve &amp; lock {version}?</h2>
                <p className="text-xs text-[#A1A1AA] mt-1">
                  Drops a permanent lock stamp and disables new comments on this version.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowApproveModal(false)}
                className="text-[#A1A1AA] hover:text-[#F4F4F5]"
              >
                <Icon d={ICONS.x} className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                required
                value={approverName}
                onChange={(e) => setApproverName(e.target.value)}
                placeholder="Full name"
                className="w-full rounded-lg bg-[#0A0A0B] border border-[#24242B] px-3 py-2 text-xs text-[#F4F4F5]"
              />
              <input
                required
                type="email"
                value={approverEmail}
                onChange={(e) => setApproverEmail(e.target.value)}
                placeholder="Email address"
                className="w-full rounded-lg bg-[#0A0A0B] border border-[#24242B] px-3 py-2 text-xs text-[#F4F4F5]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowApproveModal(false)}
                className="px-4 py-2 rounded-lg text-xs text-[#A1A1AA]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-medium bg-[#10B981] text-[#0A0A0B] flex items-center gap-1.5"
              >
                <Icon d={ICONS.lock} className="w-3.5 h-3.5" />
                Lock &amp; generate receipt
              </button>
            </div>
          </form>
        </div>
      )}

      {/* POST-LOCK CHANGE REQUEST MODAL */}
      {showChangeForm && (
        <div className="fixed inset-0 z-50 bg-[#0A0A0B]/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitChangeRequest}
            className="w-full max-w-[440px] rounded-2xl bg-[#1A1A1F] border border-[#24242B] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-base font-medium text-[#F4F4F5]">Request a change</h2>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  Creates a separate record. Locked {version} remains immutable.
                </p>
              </div>
              <button type="button" onClick={() => setShowChangeForm(false)} className="text-[#A1A1AA] hover:text-[#F4F4F5]">
                <Icon d={ICONS.x} className="w-4 h-4" />
              </button>
            </div>
            <textarea
              required
              rows={3}
              value={changeDraft}
              onChange={(e) => setChangeDraft(e.target.value)}
              placeholder="Describe the change needed for the next version…"
              className="w-full rounded-lg bg-[#0A0A0B] border border-[#24242B] px-3 py-2 text-xs text-[#F4F4F5] focus:border-[#6366F1] focus:outline-none"
            />
            {changeRequests.length > 0 && (
              <div className="space-y-1.5 border-t border-[#24242B] pt-3">
                <p className="text-[10px] font-mono uppercase text-[#71717A]">Recorded requests</p>
                {changeRequests.map((cr) => (
                  <div key={cr.id} className="rounded bg-[#0A0A0B] border border-[#24242B] p-2 text-[11px] text-[#D4D4D8]">
                    {cr.body}
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowChangeForm(false)} className="px-3 py-1.5 rounded-lg text-xs text-[#A1A1AA]">
                Close
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-lg text-xs font-medium bg-[#4F46E5] text-white hover:bg-[#4338CA]">
                Record request
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RECEIPT MODAL */}
      {showReceipt && (
        <div className="fixed inset-0 z-50 bg-[#0A0A0B]/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-[460px] rounded-2xl bg-[#1A1A1F] border border-[#24242B] p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#10B981]/15 border border-[#10B981]/40 text-[#10B981] flex items-center justify-center">
                  <Icon d={ICONS.shield} className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-medium">Approval Receipt</h2>
                  <p className="font-mono text-[11px] text-[#10B981]">#AP-9842F</p>
                </div>
              </div>
              <button
                onClick={() => setShowReceipt(false)}
                className="text-[#A1A1AA] hover:text-[#F4F4F5]"
              >
                <Icon d={ICONS.x} className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-xl bg-[#0A0A0B] border border-[#24242B] p-4 space-y-2.5 text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-[#A1A1AA]">Project</span>
                <span>{activeProject.title}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A1A1AA]">Locked Version</span>
                <span>{version} (3 artboards)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A1A1AA]">Approved By</span>
                <span>{approverName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A1A1AA]">Email</span>
                <span>{approverEmail}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#24242B]">
                <span className="text-[#A1A1AA]">Timestamp</span>
                <span className="text-[#A5B4FC]">2026-12-23 · 19:50 IST</span>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2 rounded-lg bg-[#121215] border border-[#24242B] text-xs flex items-center justify-center gap-1.5 hover:bg-[#1A1A1F]"
              >
                Print / Save PDF
              </button>
              <button
                onClick={() => showToast('Copied receipt ID #AP-9842F')}
                className="flex-1 py-2 rounded-lg bg-[#121215] border border-[#24242B] text-xs flex items-center justify-center gap-1.5"
              >
                <Icon d={ICONS.copy} className="w-3.5 h-3.5" />
                Copy ID
              </button>
              <button
                onClick={() => setShowReceipt(false)}
                className="flex-1 py-2 rounded-lg bg-[#4F46E5] text-xs font-medium"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
      <DeckIntroModal
        open={introModalOpen}
        existing={deckIntro}
        saving={introSaving}
        onClose={() => setIntroModalOpen(false)}
        onSave={async (audioDataUrl, duration) => {
          setIntroSaving(true);
          const author = awsSession?.email ?? 'You (Designer)';
          const localEntry: DeckIntroAudio = {
            audioDataUrl,
            duration,
            author,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          try {
            if (awsSession && awsEnv.isConfigured) {
              const fresh = await ensureFreshToken(awsSession);
              if (fresh) {
                if (deckIntro?.id) {
                  await awsApi.deleteComment(fresh.idToken, activeProjectId, deckIntro.id).catch(() => {});
                }
                const res = await awsApi.createComment(fresh.idToken, activeProjectId, {
                  artboardId: '__deck_intro__',
                  type: 'audio',
                  text: `Deck intro (${duration})`,
                  duration,
                  audioDataUrl,
                  author,
                });
                localEntry.id = res.comment.id;
              }
            }
            setDeckIntro(localEntry);
            try {
              window.localStorage.setItem(`dotted.deckIntro.${activeProjectId}`, JSON.stringify(localEntry));
            } catch {
              // ignore quota errors
            }
            setIntroModalOpen(false);
            showToast('Deck intro saved. Clients will see it at the top of the board.');
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Could not save deck intro.');
          } finally {
            setIntroSaving(false);
          }
        }}
        onDelete={async () => {
          if (deckIntro?.id && awsSession && awsEnv.isConfigured) {
            const fresh = await ensureFreshToken(awsSession);
            if (fresh) {
              await awsApi.deleteComment(fresh.idToken, activeProjectId, deckIntro.id).catch(() => {});
            }
          }
          setDeckIntro(null);
          try {
            window.localStorage.removeItem(`dotted.deckIntro.${activeProjectId}`);
          } catch {
            // ignore
          }
          setIntroModalOpen(false);
          showToast('Deck intro removed');
        }}
      />
      <FigmaImportModal
        open={figmaModalOpen}
        projectId={activeProjectId}
        onClose={() => setFigmaModalOpen(false)}
        onImported={(layers, fileName) => {
          setImportedLayers((prev) => [...prev, ...layers]);
          if (layers[0]) {
            setActiveFrameId(layers[0].id);
            setCanvasPan({ x: 0, y: 0 });
          }
          showToast(`Imported ${layers.length} frame${layers.length === 1 ? '' : 's'} from ${fileName}.`);
        }}
      />
      {screen === 'overview' && (
        <OnboardingTour
          storageKey="dotted.tour.studio.v1"
          label="3D Studio"
          steps={STUDIO_TOUR_STEPS}
          forceOpen={replayStudioTour}
          theme={lighting === 'night' ? 'dark' : 'light'}
          onStepChange={(idx) => {
            setStudioTourStep(idx);
            if (idx === 5) {
              setLightingMenuOpen(true);
            } else if (idx !== null) {
              setLightingMenuOpen(false);
            }
          }}
          clearScene
          onClose={() => {
            setReplayStudioTour(false);
            setStudioTourStep(null);
            setLightingMenuOpen(false);
          }}
        />
      )}
      {screen === 'board' && role === 'designer' && (
        <OnboardingTour
          storageKey="dotted.tour.designer.v1"
          label="Quick tour"
          steps={DESIGNER_TOUR_STEPS}
          forceOpen={replayTour}
          onClose={() => setReplayTour(false)}
        />
      )}
    </div>
  );
}
