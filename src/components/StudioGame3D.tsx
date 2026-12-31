import {
  Component,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as THREE from 'three';
import { STUDIO_BOOKS, type StudioBook } from '@/lib/studioBooks';

export type LightingMode = 'daylight' | 'night';

export interface StudioGame3DProps {
  lighting: LightingMode;
  sunHour?: number;
  projectTitle: string;
  version: string;
  isApproved: boolean;
  openPins: number;
  active: boolean;
  transitionState: 'idle' | 'opening' | 'open' | 'closing';
  onOpenBoard: () => void;
  tourStep?: number | null;
}

// ---------------------------------------------------------------------------
// Palette Presets (bright, airy, cozy game-world realism — never heavy)
// ---------------------------------------------------------------------------
function getPalette(mode: LightingMode) {
  if (mode === 'night') {
    return {
      bg: '#040509',
      fog: '#040509',
      wall: '#1A1D26',
      floorBase: '#151820',
      floorLine: 'rgba(60, 72, 95, 0.25)',
      wood: '#4A392B',
      darkWood: '#261D17',
      sunColor: '#6C84B8',
      sunIntensity: 0.05,
      hemiSky: '#141B2D',
      hemiGround: '#06070B',
      hemiIntensity: 0.04,
      beamColor: '#8FB0E8',
      beamOpacity: 0.0,
      globeEmissive: '#FFCF8A',
      globeIntensity: 0.35,
      mistColor: '#121826',
      skyTop: '#020308',
      skyBot: '#090E1C',
      exposure: 0.95,
    };
  }
  return {
    bg: '#CED7DE',
    fog: '#CED7DE',
    wall: '#DCD8D0',
    floorBase: '#B5B1AA',
    floorLine: 'rgba(72, 68, 62, 0.38)',
    wood: '#A9845E',
    darkWood: '#4E3B2B',
    sunColor: '#FFEED2',
    sunIntensity: 2.25,
    hemiSky: '#C8DDF0',
    hemiGround: '#7C7469',
    hemiIntensity: 0.42,
    beamColor: '#FFF1CE',
    beamOpacity: 0.13,
    globeEmissive: '#FFE8BF',
    globeIntensity: 0.72,
    mistColor: '#E8ECEF',
    skyTop: '#9EC3E2',
    skyBot: '#DCE7EE',
    exposure: 0.86,
  };
}

// ---------------------------------------------------------------------------
// Procedural PBR Textures
// ---------------------------------------------------------------------------
function createTerrazzoMaps(baseHex: string, lineColor: string) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const rc = document.createElement('canvas');
  rc.width = size;
  rc.height = size;
  const rctx = rc.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#5c5c5c';
  rctx.fillRect(0, 0, size, size);

  // Subtle soft stone mottling
  for (let i = 0; i < 160; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const rad = 14 + Math.random() * 44;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, rad);
    grad.addColorStop(0, Math.random() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(110,105,95,0.038)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine mineral specks
  for (let i = 0; i < 2800; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.fillStyle = Math.random() > 0.45 ? 'rgba(255,255,255,0.08)' : 'rgba(98,94,88,0.06)';
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  // Grout joints (2x2 large-format tiles)
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 2;
  rctx.strokeStyle = '#c8c8c8';
  rctx.lineWidth = 3;
  [0, size / 2, size].forEach((p) => {
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
    rctx.beginPath(); rctx.moveTo(p, 0); rctx.lineTo(p, size); rctx.stroke();
    rctx.beginPath(); rctx.moveTo(0, p); rctx.lineTo(size, p); rctx.stroke();
  });

  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(9, 9);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(9, 9);
  return { map, roughnessMap };
}

function createMarbleTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#F6F4F0';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 10; i++) {
    ctx.strokeStyle = `rgba(155,150,142,${0.08 + Math.random() * 0.12})`;
    ctx.lineWidth = 1 + Math.random() * 2;
    ctx.beginPath();
    let x = Math.random() * size;
    ctx.moveTo(x, 0);
    for (let s = 1; s <= 6; s++) {
      x += (Math.random() - 0.5) * 60;
      ctx.lineTo(x, (size / 6) * s);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRugTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#EAE5DC';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(150,140,126,0.09)';
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 1);
  }
  ctx.strokeStyle = 'rgba(170,162,148,0.34)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.45, 0, Math.PI * 2);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWoodTexture(base: string) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 36; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(90,60,35,0.06)' : 'rgba(255,240,215,0.05)';
    ctx.fillRect(Math.random() * 128, 0, 2 + Math.random() * 4, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createArtTexture(bg: string, c1: string, c2: string) {
  const c = document.createElement('canvas');
  c.width = 192; c.height = 240;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#F3F0EA';
  ctx.fillRect(0, 0, 192, 240);
  ctx.fillStyle = bg;
  ctx.fillRect(18, 18, 156, 204);
  ctx.fillStyle = c1;
  ctx.beginPath();
  ctx.arc(88, 102, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = c2;
  ctx.fillRect(42, 134, 108, 56);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSignTexture(isNight: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);

  const primary = isNight ? '#F4F4F5' : '#18181B';
  const muted = isNight ? '#A1A1AA' : '#52525B';
  const accent = isNight ? '#818CF8' : '#4F46E5';

  // Crisp 2×2 Dotted brand mark (matches app header & favicon)
  const ox = 152;
  const oy = 166;
  const dotR = 32;
  const gap = 82;
  const drawDot = (cx: number, cy: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
    ctx.fill();
  };
  drawDot(ox, oy, primary);
  drawDot(ox + gap, oy, accent);
  drawDot(ox, oy + gap, isNight ? '#71717A' : '#A1A1AA');
  drawDot(ox + gap, oy + gap, primary);

  // Clean wordmark
  ctx.fillStyle = primary;
  ctx.font = '600 132px Inter, system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('Dotted', 300, 210);

  // Subtle architectural hairline rule
  ctx.fillStyle = isNight ? 'rgba(244,244,245,0.22)' : 'rgba(24,24,27,0.16)';
  ctx.fillRect(120, 306, 784, 3);

  // Minimal product subtitle
  ctx.fillStyle = muted;
  ctx.font = '500 32px ui-monospace, SFMono-Regular, monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText('CLIENT  PROOFING  STUDIO', 120, 356);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createSunbeamTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Soft taper along beam length (bright at window on right, smoothly dissipating left onto floor)
  const lenGrad = ctx.createLinearGradient(w, 0, 0, 0);
  lenGrad.addColorStop(0.0, 'rgba(255, 250, 236, 0.0)');
  lenGrad.addColorStop(0.14, 'rgba(255, 248, 230, 0.85)');
  lenGrad.addColorStop(0.45, 'rgba(255, 246, 224, 0.34)');
  lenGrad.addColorStop(0.82, 'rgba(255, 245, 220, 0.06)');
  lenGrad.addColorStop(1.0, 'rgba(255, 245, 220, 0.0)');
  ctx.fillStyle = lenGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft feathered vertical envelope + subtle mullion streak separation (multiply mask)
  ctx.globalCompositeOperation = 'destination-in';
  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0.0, 'rgba(255,255,255,0)');
  vGrad.addColorStop(0.18, 'rgba(255,255,255,0.75)');
  vGrad.addColorStop(0.32, 'rgba(255,255,255,0.28)'); // soft mullion shadow gap
  vGrad.addColorStop(0.5, 'rgba(255,255,255,1.0)');
  vGrad.addColorStop(0.68, 'rgba(255,255,255,0.32)'); // soft mullion shadow gap
  vGrad.addColorStop(0.84, 'rgba(255,255,255,0.7)');
  vGrad.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDustDotTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 250, 232, 1.0)');
  grad.addColorStop(0.32, 'rgba(255, 246, 220, 0.55)');
  grad.addColorStop(0.7, 'rgba(255, 244, 214, 0.12)');
  grad.addColorStop(1.0, 'rgba(255, 244, 214, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFloorSunPoolTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(w * 0.62, h * 0.5, 16, w * 0.48, h * 0.5, w * 0.52);
  g.addColorStop(0.0, 'rgba(255, 248, 228, 0.95)');
  g.addColorStop(0.45, 'rgba(255, 244, 218, 0.35)');
  g.addColorStop(1.0, 'rgba(255, 244, 218, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMistPuffTexture(hex: string): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Tileable multi-puff organic smoke sheet covering the full floor
  for (let i = 0; i < 48; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 64 + Math.random() * 110;
    // Draw wrapped copies on edges so UV scrolling is seamlessly endless
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const cx = x + ox;
        const cy = y + oy;
        if (cx + r < 0 || cx - r > size || cy + r < 0 || cy - r > size) continue;
        const g = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
        g.addColorStop(0.0, hex);
        g.addColorStop(0.45, hex);
        g.addColorStop(1.0, 'rgba(255,255,255,0)');
        ctx.globalAlpha = 0.18 + Math.random() * 0.14;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.2, 3.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkyTexture(top: string, bot: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, top);
  g.addColorStop(0.55, bot);
  g.addColorStop(0.68, '#B8D4AE');
  g.addColorStop(1.0, '#7AA36E');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 42; i++) {
    const x = Math.random() * 512;
    const y = 325 + Math.random() * 170;
    const r = 24 + Math.random() * 44;
    const grad = ctx.createRadialGradient(x, y, 4, x, y, r);
    grad.addColorStop(0, 'rgba(136, 174, 114, 0.72)');
    grad.addColorStop(1, 'rgba(104, 144, 86, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWorkroomScreenTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 300;
  const ctx = c.getContext('2d')!;
  // Dark design-tool canvas UI
  ctx.fillStyle = '#0E0F14';
  ctx.fillRect(0, 0, c.width, c.height);
  // Top bar
  ctx.fillStyle = '#161820';
  ctx.fillRect(0, 0, c.width, 28);
  ['#EF4444', '#F59E0B', '#10B981'].forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(16 + i * 14, 14, 4, 0, Math.PI * 2);
    ctx.fill();
  });
  // Left layers sidebar
  ctx.fillStyle = '#13151C';
  ctx.fillRect(0, 28, 88, c.height - 28);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i === 1 ? '#2A2F4A' : '#1E212B';
    ctx.fillRect(10, 44 + i * 24, 68, 14);
  }
  // Right inspector sidebar
  ctx.fillStyle = '#13151C';
  ctx.fillRect(418, 28, 94, c.height - 28);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = '#252936';
    ctx.fillRect(428, 46 + i * 32, 74, 16);
  }
  // Center artboards on dot grid
  ctx.fillStyle = '#F5F2EB';
  ctx.fillRect(116, 62, 128, 184);
  ctx.fillStyle = '#23221F';
  ctx.fillRect(130, 86, 86, 12);
  ctx.fillStyle = '#C8B9A2';
  ctx.fillRect(130, 114, 100, 68);
  ctx.fillStyle = '#4F46E5';
  ctx.fillRect(130, 200, 48, 16);

  ctx.fillStyle = '#EFECE5';
  ctx.fillRect(262, 78, 128, 168);
  ctx.fillStyle = '#3B3935';
  ctx.fillRect(276, 98, 98, 10);
  ctx.fillStyle = '#D5CFC3';
  ctx.fillRect(276, 122, 44, 66);
  ctx.fillRect(328, 122, 44, 66);
  ctx.fillStyle = '#10B981';
  ctx.fillRect(276, 206, 62, 14);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createBoardThumbnailTexture(
  projectTitle: string,
  version: string,
  isApproved: boolean,
  openPins: number,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 768; c.height = 500;
  const ctx = c.getContext('2d')!;
  // Dotted Dashboard preview inside the 3D laptop screen
  ctx.fillStyle = '#0A0A0D';
  ctx.fillRect(0, 0, c.width, c.height);

  // Left mini sidebar
  ctx.fillStyle = '#111116';
  ctx.fillRect(0, 0, 148, c.height);
  ctx.fillStyle = '#1F1F28';
  ctx.fillRect(148, 0, 2, c.height);

  // Brand dots
  ctx.fillStyle = '#F4F4F5'; ctx.fillRect(20, 22, 8, 8);
  ctx.fillStyle = '#6366F1'; ctx.fillRect(31, 22, 8, 8);
  ctx.fillStyle = '#71717A'; ctx.fillRect(20, 33, 8, 8);
  ctx.fillStyle = '#F4F4F5'; ctx.fillRect(31, 33, 8, 8);
  ctx.fillStyle = '#F4F4F5';
  ctx.font = '600 18px Inter, system-ui, sans-serif';
  ctx.fillText('Dotted', 50, 38);

  // Sidebar items
  ['Projects', 'Activity', 'Links', 'Plan'].forEach((label, i) => {
    if (i === 0) {
      ctx.fillStyle = '#1D1D26';
      ctx.fillRect(14, 72, 120, 32);
    }
    ctx.fillStyle = i === 0 ? '#A5B4FC' : '#71717A';
    ctx.font = '500 14px Inter, system-ui, sans-serif';
    ctx.fillText(label, 28, 93 + i * 40);
  });

  // Top bar
  ctx.fillStyle = '#181820';
  ctx.fillRect(178, 20, 260, 32);
  ctx.fillStyle = '#71717A';
  ctx.font = '400 13px Inter, system-ui, sans-serif';
  ctx.fillText('Search projects…', 194, 41);

  ctx.fillStyle = '#4F46E5';
  ctx.fillRect(622, 20, 118, 32);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 13px Inter, system-ui, sans-serif';
  ctx.fillText('+ New Project', 636, 41);

  // Heading
  ctx.fillStyle = '#F4F4F5';
  ctx.font = '600 22px Inter, system-ui, sans-serif';
  ctx.fillText('Projects', 178, 96);

  // 3 Kanban columns on laptop screen
  const cols = [
    { label: 'Needs you', color: '#F59E0B', cards: 2 },
    { label: 'In review', color: '#6366F1', cards: 2 },
    { label: 'Approved', color: '#10B981', cards: 2 },
  ];
  cols.forEach((col, ci) => {
    const cx = 178 + ci * 190;
    ctx.fillStyle = col.color;
    ctx.beginPath(); ctx.arc(cx + 6, 130, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#A1A1AA';
    ctx.font = '600 12px ui-monospace, monospace';
    ctx.fillText(col.label.toUpperCase(), cx + 18, 134);

    for (let k = 0; k < col.cards; k++) {
      const cy = 152 + k * 156;
      ctx.fillStyle = '#131318';
      ctx.fillRect(cx, cy, 174, 140);
      ctx.strokeStyle = '#262630';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx, cy, 174, 140);
      // Mini 3-layer artwork thumb
      ctx.fillStyle = '#F5F2EB'; ctx.fillRect(cx + 12, cy + 12, 46, 56);
      ctx.fillStyle = '#EFECE5'; ctx.fillRect(cx + 64, cy + 20, 46, 48);
      ctx.fillStyle = '#1F1E1C'; ctx.fillRect(cx + 116, cy + 28, 46, 40);
      ctx.fillStyle = '#F4F4F5';
      ctx.fillRect(cx + 12, cy + 84, 108, 8);
      ctx.fillStyle = '#52525B';
      ctx.fillRect(cx + 12, cy + 102, 72, 6);
      ctx.fillStyle = col.color;
      ctx.fillRect(cx + 12, cy + 120, k === 0 ? 112 : 68, 4);
    }
  });

  // Subtle version / approval cue
  ctx.fillStyle = '#10B981';
  ctx.font = '600 12px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(isApproved ? 'LOCKED · #AP-9842F' : `${openPins} OPEN · ${version}`, c.width - 28, c.height - 14);
  ctx.textAlign = 'left';
  void projectTitle;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---------------------------------------------------------------------------
// Detailed Procedural Botanicals (Curved Arching Palms & Trailing Vines)
// ---------------------------------------------------------------------------
function DetailedPalm({
  position,
  scale = 1,
  pot = true,
  fronds = 7,
}: {
  position: [number, number, number];
  scale?: number;
  pot?: boolean;
  fronds?: number;
}) {
  const leafGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.quadraticCurveTo(0.06, 0.25, 0.015, 0.56);
    s.quadraticCurveTo(0, 0.64, -0.015, 0.56);
    s.quadraticCurveTo(-0.06, 0.25, 0, 0);
    return new THREE.ShapeGeometry(s, 4);
  }, []);

  const stemGeos = useMemo(() => {
    return Array.from({ length: fronds }).map((_, i) => {
      const ang = (i / fronds) * Math.PI * 2 + (i % 2) * 0.18;
      const spread = 0.5 + (i % 3) * 0.16;
      const h = 1.45 + (i % 3) * 0.34;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(Math.cos(ang) * 0.12 * spread, h * 0.52, Math.sin(ang) * 0.12 * spread),
        new THREE.Vector3(Math.cos(ang) * 0.65 * spread, h * 0.94, Math.sin(ang) * 0.65 * spread),
        new THREE.Vector3(Math.cos(ang) * 1.15 * spread, h * 0.86, Math.sin(ang) * 1.15 * spread),
      ]);
      const blades: Array<{ pos: THREE.Vector3; rot: THREE.Euler; s: number }> = [];
      for (let b = 0; b < 5; b++) {
        const t = 0.42 + (b / 4) * 0.55;
        const pt = curve.getPoint(t);
        const sc = 0.72 + (1 - Math.abs(t - 0.72)) * 0.4;
        blades.push({
          pos: pt,
          rot: new THREE.Euler(0.85, -ang + Math.PI / 2, 0.42),
          s: sc,
        });
        blades.push({
          pos: pt,
          rot: new THREE.Euler(0.85, -ang - Math.PI / 2, -0.42),
          s: sc,
        });
      }
      return { geo: new THREE.TubeGeometry(curve, 6, 0.015, 5, false), blades };
    });
  }, [fronds]);

  useEffect(() => () => {
    leafGeo.dispose();
    stemGeos.forEach((sg) => sg.geo.dispose());
  }, [leafGeo, stemGeos]);

  return (
    <group position={position} scale={scale}>
      {pot && (
        <group>
          <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.34, 0.27, 0.56, 18]} />
            <meshStandardMaterial color="#F2EFEA" roughness={0.82} />
          </mesh>
          <mesh position={[0, 0.55, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.31, 16]} />
            <meshStandardMaterial color="#4D3D2E" roughness={0.95} />
          </mesh>
        </group>
      )}
      <group position={[0, pot ? 0.52 : 0.04, 0]}>
        {stemGeos.map((sg, i) => (
          <group key={i}>
            <mesh geometry={sg.geo} castShadow>
              <meshStandardMaterial color="#4D6E34" roughness={0.72} />
            </mesh>
            {sg.blades.map((b, bi) => (
              <mesh
                key={bi}
                geometry={leafGeo}
                position={b.pos}
                rotation={b.rot}
                scale={[0.9 * b.s, 0.9 * b.s, 1]}
                castShadow
              >
                <meshStandardMaterial
                  color={(i + bi) % 2 === 0 ? '#4B7B36' : '#659845'}
                  roughness={0.58}
                  side={THREE.DoubleSide}
                />
              </mesh>
            ))}
          </group>
        ))}
      </group>
    </group>
  );
}

// Shared stylized architectural planter pot
function PlanterPot({
  color = '#EAE5DC',
  topR = 0.34,
  botR = 0.26,
  height = 0.56,
  rim = true,
}: {
  color?: string;
  topR?: number;
  botR?: number;
  height?: number;
  rim?: boolean;
}) {
  return (
    <group>
      <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[topR, botR, height, 20]} />
        <meshStandardMaterial color={color} roughness={0.78} />
      </mesh>
      {rim && (
        <mesh position={[0, height - 0.03, 0]} castShadow>
          <cylinderGeometry args={[topR + 0.024, topR + 0.014, 0.06, 20]} />
          <meshStandardMaterial color={color} roughness={0.74} />
        </mesh>
      )}
      <mesh position={[0, height - 0.008, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[topR - 0.025, 18]} />
        <meshStandardMaterial color="#3F3226" roughness={0.96} />
      </mesh>
    </group>
  );
}

// 1. Fiddle-Leaf Fig — woody branching trunk with broad glossy violin-shaped leaves
function FiddleLeafFig({
  position,
  scale = 1,
  potColor = '#CFC8BC',
}: {
  position: [number, number, number];
  scale?: number;
  potColor?: string;
}) {
  const leafGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.bezierCurveTo(0.18, 0.08, 0.24, 0.26, 0.16, 0.44);
    s.bezierCurveTo(0.09, 0.54, -0.09, 0.54, -0.16, 0.44);
    s.bezierCurveTo(-0.24, 0.26, -0.18, 0.08, 0, 0);
    return new THREE.ShapeGeometry(s, 6);
  }, []);
  useEffect(() => () => leafGeo.dispose(), [leafGeo]);

  const leaves: Array<{ pos: [number, number, number]; rot: [number, number, number]; s: number; col: string }> = [
    { pos: [0.06, 1.55, 0.04], rot: [-0.85, 0.3, 0.2], s: 1.05, col: '#315C33' },
    { pos: [-0.08, 1.72, -0.02], rot: [-0.75, 2.3, -0.18], s: 1.12, col: '#3D6E3E' },
    { pos: [0.1, 1.88, -0.06], rot: [-0.68, -1.2, 0.25], s: 1.0, col: '#2C532E' },
    { pos: [-0.02, 2.02, 0.1], rot: [-0.82, 0.9, -0.15], s: 1.18, col: '#447A43' },
    { pos: [0.04, 2.16, -0.04], rot: [-0.55, 3.1, 0.12], s: 0.96, col: '#356636' },
    { pos: [-0.14, 1.46, 0.1], rot: [-1.0, 1.8, -0.25], s: 0.92, col: '#2F5B31' },
    { pos: [0.15, 1.62, -0.12], rot: [-0.95, -2.4, 0.22], s: 1.04, col: '#3E7340' },
    { pos: [-0.06, 2.26, 0.05], rot: [-0.42, -0.3, -0.1], s: 0.88, col: '#4C844B' },
    { pos: [0.02, 1.38, -0.14], rot: [-1.05, 3.5, 0.1], s: 0.86, col: '#376838' },
  ];

  return (
    <group position={position} scale={scale}>
      <PlanterPot color={potColor} topR={0.34} botR={0.27} height={0.58} />
      {/* Sculptural woody trunk */}
      <mesh position={[0, 1.24, 0]} rotation={[0.04, 0, -0.03]} castShadow>
        <cylinderGeometry args={[0.028, 0.05, 1.42, 8]} />
        <meshStandardMaterial color="#6D543E" roughness={0.88} />
      </mesh>
      <mesh position={[0.08, 1.55, -0.03]} rotation={[0.08, 0, -0.35]} castShadow>
        <cylinderGeometry args={[0.018, 0.028, 0.62, 7]} />
        <meshStandardMaterial color="#6D543E" roughness={0.88} />
      </mesh>
      {leaves.map((l, i) => (
        <mesh key={i} geometry={leafGeo} position={l.pos} rotation={l.rot} scale={l.s} castShadow>
          <meshStandardMaterial color={l.col} roughness={0.44} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

// 2. Monstera — broad rounded tropical leaves in a warm terracotta planter
function MonsteraPlant({
  position,
  scale = 1,
  potColor = '#B87252',
}: {
  position: [number, number, number];
  scale?: number;
  potColor?: string;
}) {
  const leafGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.bezierCurveTo(0.28, -0.04, 0.34, 0.24, 0.22, 0.44);
    s.bezierCurveTo(0.11, 0.56, 0.03, 0.58, 0, 0.62);
    s.bezierCurveTo(-0.03, 0.58, -0.11, 0.56, -0.22, 0.44);
    s.bezierCurveTo(-0.34, 0.24, -0.28, -0.04, 0, 0);
    return new THREE.ShapeGeometry(s, 6);
  }, []);
  useEffect(() => () => leafGeo.dispose(), [leafGeo]);

  const stems = [
    { ang: 0.2, h: 0.72, spread: 0.42, tilt: -0.95, s: 1.05, col: '#2D6239' },
    { ang: 1.15, h: 0.94, spread: 0.48, tilt: -0.82, s: 1.18, col: '#3B7A47' },
    { ang: 2.05, h: 0.64, spread: 0.38, tilt: -1.06, s: 0.92, col: '#285834' },
    { ang: 2.95, h: 1.02, spread: 0.52, tilt: -0.78, s: 1.12, col: '#336D3E' },
    { ang: 3.9, h: 0.76, spread: 0.44, tilt: -0.98, s: 1.0, col: '#42834F' },
    { ang: 4.85, h: 0.88, spread: 0.46, tilt: -0.88, s: 1.08, col: '#2F653B' },
    { ang: 5.6, h: 0.58, spread: 0.32, tilt: -1.12, s: 0.85, col: '#397445' },
  ];

  return (
    <group position={position} scale={scale}>
      <PlanterPot color={potColor} topR={0.35} botR={0.25} height={0.5} />
      {stems.map((st, i) => {
        const tx = Math.cos(st.ang) * st.spread;
        const tz = Math.sin(st.ang) * st.spread;
        return (
          <group key={i}>
            <mesh position={[tx / 2, 0.46 + st.h / 2, tz / 2]} rotation={[tz * 0.62, 0, -tx * 0.62]} castShadow>
              <cylinderGeometry args={[0.012, 0.018, st.h, 6]} />
              <meshStandardMaterial color="#3B6B38" roughness={0.68} />
            </mesh>
            <mesh
              geometry={leafGeo}
              position={[tx, 0.46 + st.h, tz]}
              rotation={[st.tilt, -st.ang + Math.PI / 2, 0]}
              scale={st.s}
              castShadow
            >
              <meshStandardMaterial color={st.col} roughness={0.46} side={THREE.DoubleSide} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

// 3. Snake Plant (Sansevieria) — crisp upright architectural sword blades in charcoal pot
function SnakePlant({
  position,
  scale = 1,
  potColor = '#34363A',
}: {
  position: [number, number, number];
  scale?: number;
  potColor?: string;
}) {
  const bladeGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-0.065, 0);
    s.quadraticCurveTo(-0.085, 0.45, 0, 1.0);
    s.quadraticCurveTo(0.085, 0.45, 0.065, 0);
    return new THREE.ShapeGeometry(s, 5);
  }, []);
  useEffect(() => () => bladeGeo.dispose(), [bladeGeo]);

  const blades = [
    { x: 0.0, z: 0.0, h: 1.15, ry: 0.2, rx: 0.06, col: '#436B42' },
    { x: -0.09, z: 0.05, h: 0.96, ry: 1.1, rx: 0.12, col: '#567E4E' },
    { x: 0.1, z: -0.04, h: 1.04, ry: -0.8, rx: 0.09, col: '#3A5E3B' },
    { x: 0.05, z: 0.1, h: 0.84, ry: 2.2, rx: 0.14, col: '#698D57' },
    { x: -0.1, z: -0.08, h: 0.92, ry: -2.1, rx: 0.11, col: '#4B7448' },
    { x: 0.13, z: 0.07, h: 0.78, ry: 0.65, rx: 0.16, col: '#3F663F' },
    { x: -0.03, z: -0.12, h: 1.08, ry: 2.8, rx: 0.07, col: '#5D8554' },
    { x: -0.15, z: 0.01, h: 0.72, ry: 1.7, rx: 0.18, col: '#486F45' },
  ];

  return (
    <group position={position} scale={scale}>
      <PlanterPot color={potColor} topR={0.28} botR={0.23} height={0.54} rim={false} />
      {blades.map((b, i) => (
        <mesh
          key={i}
          geometry={bladeGeo}
          position={[b.x, 0.51, b.z]}
          rotation={[b.rx, b.ry, (i % 2 === 0 ? 1 : -1) * 0.06]}
          scale={[1, b.h, 1]}
          castShadow
        >
          <meshStandardMaterial color={b.col} roughness={0.52} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

// 4. Olive Tree — slender pale trunk with soft airy silvery-sage canopy
function OliveTree({
  position,
  scale = 1,
  potColor = '#E6E0D6',
}: {
  position: [number, number, number];
  scale?: number;
  potColor?: string;
}) {
  const tufts: Array<{ pos: [number, number, number]; r: number; col: string }> = [
    { pos: [0.0, 2.15, 0.0], r: 0.34, col: '#7A8D73' },
    { pos: [0.28, 1.98, 0.14], r: 0.28, col: '#8C9E82' },
    { pos: [-0.26, 2.02, -0.12], r: 0.3, col: '#6D8067' },
    { pos: [0.16, 2.34, -0.18], r: 0.26, col: '#95A68C' },
    { pos: [-0.18, 2.26, 0.2], r: 0.24, col: '#74876E' },
    { pos: [0.34, 2.2, -0.06], r: 0.22, col: '#85987C' },
    { pos: [-0.32, 1.84, 0.14], r: 0.22, col: '#7B8F74' },
  ];

  return (
    <group position={position} scale={scale}>
      <PlanterPot color={potColor} topR={0.33} botR={0.26} height={0.56} />
      <mesh position={[0, 1.24, 0]} rotation={[0.05, 0, -0.06]} castShadow>
        <cylinderGeometry args={[0.024, 0.044, 1.48, 8]} />
        <meshStandardMaterial color="#8F8273" roughness={0.86} />
      </mesh>
      <mesh position={[0.14, 1.72, 0.07]} rotation={[0.25, 0, -0.45]} castShadow>
        <cylinderGeometry args={[0.015, 0.024, 0.56, 7]} />
        <meshStandardMaterial color="#8F8273" roughness={0.86} />
      </mesh>
      <mesh position={[-0.14, 1.74, -0.06]} rotation={[-0.2, 0, 0.48]} castShadow>
        <cylinderGeometry args={[0.015, 0.024, 0.54, 7]} />
        <meshStandardMaterial color="#8F8273" roughness={0.86} />
      </mesh>
      {tufts.map((t, i) => (
        <mesh key={i} position={t.pos} scale={[1.15, 0.85, 1.05]} castShadow>
          <dodecahedronGeometry args={[t.r, 1]} />
          <meshStandardMaterial color={t.col} roughness={0.78} />
        </mesh>
      ))}
    </group>
  );
}

function TrailingVine({
  position,
  length = 1.45,
}: {
  position: [number, number, number];
  length?: number;
}) {
  const leafGeo = useMemo(() => new THREE.CircleGeometry(0.11, 6), []);
  useEffect(() => () => leafGeo.dispose(), [leafGeo]);
  return (
    <group position={position}>
      {Array.from({ length: 7 }).map((_, i) => (
        <mesh
          key={i}
          geometry={leafGeo}
          position={[
            Math.sin(i * 1.35) * 0.08,
            -i * (length / 6.5),
            0.09 + Math.cos(i) * 0.03,
          ]}
          rotation={[0.3, i * 0.8, 0.4]}
          scale={[1.15, 0.72, 1]}
        >
          <meshStandardMaterial
            color={i % 2 === 0 ? '#4E7D3A' : '#69994A'}
            roughness={0.62}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// Universal Seat Context (makes every chair, sofa, bench & ottoman sittable)
// ---------------------------------------------------------------------------
interface SeatContextValue {
  sitOnObject: (obj: THREE.Object3D, forwardSign: 1 | -1, label: string, eyeOffsetY?: number) => void;
  setSeatHover: (label: string | null) => void;
}
const SeatContext = createContext<SeatContextValue | null>(null);

// ---------------------------------------------------------------------------
// Detailed Furniture Components
// ---------------------------------------------------------------------------
function DetailedArmchair({
  position,
  rotationY = 0,
  color = '#B8875E',
  legColor = '#55402F',
  scale = 1,
  seatLabel = 'Armchair',
}: {
  position: [number, number, number];
  rotationY?: number;
  color?: string;
  legColor?: string;
  scale?: number;
  seatLabel?: string;
}) {
  const seatCtx = useContext(SeatContext);
  const [hovered, setHovered] = useState(false);
  const seatColor = hovered ? '#D9AC84' : color;

  return (
    <group
      position={position}
      rotation={[0, rotationY, 0]}
      scale={scale}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        seatCtx?.setSeatHover(seatLabel);
      }}
      onPointerOut={() => {
        setHovered(false);
        seatCtx?.setSeatHover(null);
      }}
      onClick={(e) => {
        e.stopPropagation();
        seatCtx?.sitOnObject(e.eventObject, 1, seatLabel, 0.96 * scale + 0.16);
      }}
    >
      {[
        [-0.36, 0.09, -0.32],
        [0.36, 0.09, -0.32],
        [-0.36, 0.09, 0.32],
        [0.36, 0.09, 0.32],
      ].map(([x, y, z], i) => (
        <mesh key={i} position={[x, y, z]} castShadow>
          <cylinderGeometry args={[0.028, 0.018, 0.18, 8]} />
          <meshStandardMaterial color={legColor} roughness={0.6} />
        </mesh>
      ))}
      <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.9, 0.14, 0.84]} />
        <meshStandardMaterial color={seatColor} roughness={0.48} />
      </mesh>
      <mesh position={[0, 0.35, 0.04]} castShadow receiveShadow>
        <boxGeometry args={[0.68, 0.16, 0.72]} />
        <meshStandardMaterial color={seatColor} roughness={0.46} />
      </mesh>
      <mesh position={[0, 0.62, -0.3]} rotation={[-0.14, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.7, 0.48, 0.18]} />
        <meshStandardMaterial color={seatColor} roughness={0.46} />
      </mesh>
      {[-0.39, 0.39].map((x) => (
        <mesh key={x} position={[x, 0.42, 0]} castShadow>
          <boxGeometry args={[0.14, 0.28, 0.82]} />
          <meshStandardMaterial color={seatColor} roughness={0.48} />
        </mesh>
      ))}
    </group>
  );
}

function DetailedCurvedSofa({
  position,
  rotationY = 0,
  scale = 1,
  seatLabel = 'Curved Sofa',
}: {
  position: [number, number, number];
  rotationY?: number;
  scale?: number;
  seatLabel?: string;
}) {
  const seatCtx = useContext(SeatContext);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={scale}>
      {[-2, -1, 0, 1, 2].map((i) => {
        const ang = i * 0.32;
        const isHov = hoveredIdx === i;
        return (
          <group
            key={i}
            position={[Math.sin(ang) * 2.05, 0, Math.cos(ang) * 2.05 - 2.05]}
            rotation={[0, ang, 0]}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHoveredIdx(i);
              seatCtx?.setSeatHover(seatLabel);
            }}
            onPointerOut={() => {
              setHoveredIdx(null);
              seatCtx?.setSeatHover(null);
            }}
            onClick={(e) => {
              e.stopPropagation();
              seatCtx?.sitOnObject(e.eventObject, -1, seatLabel, 1.04 * scale + 0.1);
            }}
          >
            {/* Dark recessed plinth */}
            <mesh position={[0, 0.04, 0]}>
              <boxGeometry args={[0.82, 0.08, 0.84]} />
              <meshStandardMaterial color="#35312C" roughness={0.75} />
            </mesh>
            {/* Seat */}
            <mesh position={[0, 0.25, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.88, 0.36, 0.94]} />
              <meshStandardMaterial color={isHov ? '#FFFFFF' : '#F1ECE2'} roughness={0.94} />
            </mesh>
            {/* Backrest */}
            <mesh position={[0, 0.56, 0.34]} rotation={[0.08, 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.88, 0.44, 0.24]} />
              <meshStandardMaterial color={isHov ? '#FAF8F4' : '#EDE6DA'} roughness={0.94} />
            </mesh>
            {/* Soft throw pillows on alternate segments */}
            {(i === -1 || i === 1) && (
              <mesh position={[0, 0.54, 0.16]} rotation={[-0.28, i * 0.18, 0]} castShadow>
                <boxGeometry args={[0.38, 0.34, 0.12]} />
                <meshStandardMaterial color="#E7DFD2" roughness={0.96} />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
}

function FramedArt({
  position,
  rotationY = 0,
  size = [1.1, 1.4],
  tex,
}: {
  position: [number, number, number];
  rotationY?: number;
  size?: [number, number];
  tex: THREE.CanvasTexture;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh castShadow>
        <boxGeometry args={[size[0] + 0.08, size[1] + 0.08, 0.05]} />
        <meshStandardMaterial color="#594534" roughness={0.62} />
      </mesh>
      <mesh position={[0, 0, 0.028]}>
        <planeGeometry args={size} />
        <meshStandardMaterial map={tex} roughness={0.78} />
      </mesh>
    </group>
  );
}

// ---------------------------------------------------------------------------
// Scattered Non-Uniform Ground Smoke Shader (Daylight ONLY — visible first)
// ---------------------------------------------------------------------------
const DAYLIGHT_SMOKE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const DAYLIGHT_SMOKE_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  uniform float uTime;
  uniform float uOpacity;
  uniform float uLayerOffset;
  uniform float uScale;
  uniform vec2 uDrift;
  uniform vec3 uSmokeColor;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = p * 2.02 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = vWorldPos.xz * uScale + uDrift * uTime + vec2(uLayerOffset, -uLayerOffset * 0.65);

    // Domain-warped fBM for authentic wispy, curling smoke plumes
    vec2 warp = vec2(
      fbm(p + vec2(0.0, uTime * 0.025)),
      fbm(p + vec2(5.2, 1.3 - uTime * 0.02))
    );
    float wisps = fbm(p + warp * 1.35);

    // Macro scatter mask so smoke pools unevenly with clear terrazzo gaps
    float scatter = fbm(vWorldPos.xz * 0.14 + vec2(3.1, -2.4) + uDrift * uTime * 0.35);
    float patchMask = smoothstep(0.26, 0.72, scatter);

    // Soft billowing density with feathery edges
    float density = smoothstep(0.28, 0.76, wisps) * mix(0.22, 1.0, patchMask);

    // Fade plane boundaries smoothly so no straight edges appear
    float edge = (1.0 - smoothstep(0.36, 0.5, abs(vUv.x - 0.5)))
               * (1.0 - smoothstep(0.36, 0.5, abs(vUv.y - 0.5)));

    float alpha = density * edge * uOpacity;
    if (alpha < 0.01) discard;

    // Slight tonal softness inside thicker plumes
    vec3 col = mix(uSmokeColor * 0.90, uSmokeColor, smoothstep(0.3, 0.8, wisps));
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.68));
  }
`;

// ---------------------------------------------------------------------------
// Main 3D Game-Environment World
// ---------------------------------------------------------------------------
const DEFAULT_CAM_POS: [number, number, number] = [1.4, 3.65, 12.2];
const DEFAULT_CAM_TARGET: [number, number, number] = [0.35, 2.15, -2.5];

type InteractiveTarget = null | 'dashboard' | 'lamp' | 'conference' | 'workroom' | 'seat' | 'book';

function StudioWorld({
  lighting,
  sunHour = 10.5,
  projectTitle,
  version,
  isApproved,
  openPins,
  transitionState,
  activeRoom,
  seatedLabel,
  onSitChange,
  onRoomChange,
  onOpenBook,
  onHoverChange,
  onOpenBoard,
  onLabelPos,
  onFpsSample,
  tourStep = null,
}: {
  lighting: LightingMode;
  sunHour?: number;
  projectTitle: string;
  version: string;
  isApproved: boolean;
  openPins: number;
  transitionState: 'idle' | 'opening' | 'open' | 'closing';
  activeRoom: 'atrium' | 'conference' | 'workroom';
  seatedLabel: string | null;
  onSitChange: (label: string | null) => void;
  onRoomChange: (room: 'atrium' | 'conference' | 'workroom') => void;
  onOpenBook: (book: StudioBook) => void;
  onHoverChange: (target: InteractiveTarget, lampOn: boolean, seatLabel?: string | null) => void;
  onOpenBoard: () => void;
  onLabelPos: (pos: { x: number; y: number; visible: boolean }) => void;
  onFpsSample: (fps: number) => void;
  tourStep?: number | null;
}) {
  const { camera, gl, scene } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const scrollAngleRef = useRef(0.0);
  const currentScrollRef = useRef(0.0);
  const dollyRef = useRef(0.0);
  const fpsRef = useRef({ frames: 0, time: 0 });
  const labelRef = useRef({ x: -1, y: -1 });
  const mistRef = useRef<THREE.Group>(null);
  const dustRef = useRef<THREE.Points>(null);
  const cursorLightRef = useRef<THREE.PointLight>(null);
  const cursorTargetRef = useRef(new THREE.Vector3(-1.0, 2.2, 1.0));
  const cursorPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.8), []);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const hitVec = useMemo(() => new THREE.Vector3(), []);
  const [hoveredTarget, setHoveredTarget] = useState<InteractiveTarget>(null);
  const [hoveredSeatLabel, setHoveredSeatLabel] = useState<string | null>(null);
  const [hoveredBookId, setHoveredBookId] = useState<string | null>(null);
  const [deskLampOn, setDeskLampOn] = useState(true);
  const boardHovered = hoveredTarget === 'dashboard';
  const lampHovered = hoveredTarget === 'lamp';
  const confHovered = hoveredTarget === 'conference';
  const workHovered = hoveredTarget === 'workroom';

  const seatContextValue = useMemo<SeatContextValue>(
    () => ({
      setSeatHover: (label) => {
        if (label) {
          setHoveredSeatLabel(label);
          setHoveredTarget('seat');
        } else {
          setHoveredSeatLabel(null);
          setHoveredTarget((cur) => (cur === 'seat' ? null : cur));
        }
      },
      sitOnObject: (obj, forwardSign, label, eyeOffsetY = 1.12) => {
        const worldPos = new THREE.Vector3();
        const worldQuat = new THREE.Quaternion();
        obj.getWorldPosition(worldPos);
        obj.getWorldQuaternion(worldQuat);
        const forward = new THREE.Vector3(0, 0, forwardSign).applyQuaternion(worldQuat).normalize();
        const head = new THREE.Vector3(
          worldPos.x + forward.x * 0.12,
          worldPos.y + eyeOffsetY,
          worldPos.z + forward.z * 0.12,
        );
        // Place camera 0.08m behind head pivot so orbiting turns your head in place 360°
        const eye = head.clone().addScaledVector(forward, -0.08);
        scrollAngleRef.current = 0;
        currentScrollRef.current = 0;
        roomGoalRef.current = { pos: eye, target: head };
        onSitChange(label);
      },
    }),
    [onSitChange],
  );

  // Smoothly fly the 3D camera directly to each live tour stop,
  // and glide back to the default studio overview when the tour ends.
  const prevTourStepRef = useRef<number | null>(null);
  useEffect(() => {
    if (tourStep === null || tourStep === undefined) {
      if (prevTourStepRef.current !== null) {
        roomGoalRef.current = {
          pos: new THREE.Vector3(...DEFAULT_CAM_POS),
          target: new THREE.Vector3(...DEFAULT_CAM_TARGET),
        };
      }
      prevTourStepRef.current = null;
      return;
    }
    prevTourStepRef.current = tourStep;
    const stops: Array<{ pos: [number, number, number]; target: [number, number, number] }> = [
      { pos: DEFAULT_CAM_POS, target: DEFAULT_CAM_TARGET },          // 0: Welcome overview
      { pos: [0.4, 2.35, -3.2], target: [0.4, 2.0, -9.9] },         // 1: Glass doors
      { pos: [-0.8, 2.05, 4.4], target: [3.6, 0.9, 1.8] },          // 2: Curved sofa / seating
      { pos: [-1.6, 2.05, 9.8], target: [-1.6, 1.75, 15.85] },      // 3: Client library books
      { pos: [-1.8, 2.05, 7.2], target: [-4.9, 1.45, 4.95] },         // 4: Reception desk lamp
      { pos: DEFAULT_CAM_POS, target: DEFAULT_CAM_TARGET },          // 5: Daylight / Night View
      { pos: [-0.55, 1.62, 0.45], target: [-1.35, 1.35, -2.0] },    // 6: Mac Studio Display
    ];
    const stop = stops[tourStep];
    if (!stop) return;
    roomGoalRef.current = {
      pos: new THREE.Vector3(...stop.pos),
      target: new THREE.Vector3(...stop.target),
    };
  }, [tourStep]);

  // Stand back up cleanly whenever seatedLabel is cleared externally (Esc / Stand up button)
  const prevSeatedRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevSeatedRef.current && !seatedLabel) {
      if (activeRoom === 'conference') {
        roomGoalRef.current = {
          pos: new THREE.Vector3(0.4, 2.15, -10.3),
          target: new THREE.Vector3(0.4, 1.35, -13.6),
        };
      } else if (activeRoom === 'workroom') {
        roomGoalRef.current = {
          pos: new THREE.Vector3(-9.5, 2.25, -4.95),
          target: new THREE.Vector3(-13.4, 1.25, -5.0),
        };
      } else {
        roomGoalRef.current = {
          pos: new THREE.Vector3(...DEFAULT_CAM_POS),
          target: new THREE.Vector3(...DEFAULT_CAM_TARGET),
        };
      }
    }
    prevSeatedRef.current = seatedLabel;
  }, [seatedLabel, activeRoom]);

  useEffect(() => {
    onHoverChange(hoveredTarget, deskLampOn, hoveredSeatLabel);
  }, [hoveredTarget, deskLampOn, hoveredSeatLabel, onHoverChange]);
  const confDoorLeftRef = useRef<THREE.Group>(null);
  const confDoorRightRef = useRef<THREE.Group>(null);
  const workDoorLeftRef = useRef<THREE.Group>(null);
  const workDoorRightRef = useRef<THREE.Group>(null);
  const roomGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const prevRoomRef = useRef<'atrium' | 'conference' | 'workroom'>('atrium');
  const pendantsRef = useRef<THREE.Group>(null);
  const vinesGroupRef = useRef<THREE.Group>(null);
  const smokeMatARef = useRef<THREE.ShaderMaterial>(null);
  const smokeMatBRef = useRef<THREE.ShaderMaterial>(null);
  const smokeMatCRef = useRef<THREE.ShaderMaterial>(null);
  const sunPoolGroupRef = useRef<THREE.Group>(null);
  const smokeUniformsA = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpacity: { value: 0.62 },
      uLayerOffset: { value: 0.0 },
      uScale: { value: 0.22 },
      uDrift: { value: new THREE.Vector2(0.026, -0.012) },
      uSmokeColor: { value: new THREE.Color('#E8ECEF') },
    }),
    [],
  );
  const smokeUniformsB = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpacity: { value: 0.46 },
      uLayerOffset: { value: 4.7 },
      uScale: { value: 0.30 },
      uDrift: { value: new THREE.Vector2(-0.018, 0.016) },
      uSmokeColor: { value: new THREE.Color('#F0F2F4') },
    }),
    [],
  );
  const smokeUniformsC = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpacity: { value: 0.32 },
      uLayerOffset: { value: 9.2 },
      uScale: { value: 0.17 },
      uDrift: { value: new THREE.Vector2(0.014, 0.02) },
      uSmokeColor: { value: new THREE.Color('#F4F5F3') },
    }),
    [],
  );

  const pal = useMemo(() => getPalette(lighting), [lighting]);

  // Subtle PMREM environment reflections (turned OFF in Night View for true pitch-dark interactivity)
  useEffect(() => {
    if (lighting === 'night') {
      scene.environment = null;
      gl.toneMappingExposure = pal.exposure;
      return;
    }
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const rt = pmrem.fromScene(roomEnv, 0.05);
    scene.environment = rt.texture;
    roomEnv.dispose();
    gl.toneMappingExposure = pal.exposure;
    return () => {
      scene.environment = null;
      rt.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, pal.exposure, lighting]);

  const floorMaps = useMemo(
    () => createTerrazzoMaps(pal.floorBase, pal.floorLine),
    [pal.floorBase, pal.floorLine],
  );
  const marbleTex = useMemo(() => createMarbleTexture(), []);
  const rugTex = useMemo(() => createRugTexture(), []);
  const woodTex = useMemo(() => createWoodTexture(pal.wood), [pal.wood]);
  const skyTex = useMemo(
    () => createSkyTexture(pal.skyTop, pal.skyBot),
    [pal.skyTop, pal.skyBot],
  );
  const signTex = useMemo(() => createSignTexture(lighting === 'night'), [lighting]);
  const mistTex = useMemo(() => createMistPuffTexture(pal.mistColor), [pal.mistColor]);
  const sunbeamTex = useMemo(() => createSunbeamTexture(), []);
  const sunPoolTex = useMemo(() => createFloorSunPoolTexture(), []);
  const dustTex = useMemo(() => createDustDotTexture(), []);
  const artA = useMemo(() => createArtTexture('#E2DCD0', '#B08F6A', '#262421'), []);
  const artB = useMemo(() => createArtTexture('#D8DED6', '#5F7755', '#CAA97D'), []);
  const artC = useMemo(() => createArtTexture('#E5DFD6', '#3A3631', '#A08C76'), []);
  const workroomScreenTex = useMemo(() => createWorkroomScreenTexture(), []);
  const boardTex = useMemo(
    () => createBoardThumbnailTexture(projectTitle, version, isApproved, openPins),
    [projectTitle, version, isApproved, openPins],
  );

  useEffect(() => () => {
    floorMaps.map.dispose();
    floorMaps.roughnessMap.dispose();
  }, [floorMaps]);
  useEffect(() => () => { marbleTex.dispose(); rugTex.dispose(); signTex.dispose(); }, [marbleTex, rugTex, signTex]);
  useEffect(() => () => { woodTex.dispose(); skyTex.dispose(); mistTex.dispose(); sunbeamTex.dispose(); sunPoolTex.dispose(); dustTex.dispose(); }, [woodTex, skyTex, mistTex, sunbeamTex, sunPoolTex, dustTex]);
  useEffect(() => () => { artA.dispose(); artB.dispose(); artC.dispose(); workroomScreenTex.dispose(); }, [artA, artB, artC, workroomScreenTex]);
  useEffect(() => () => boardTex.dispose(), [boardTex]);

  useEffect(() => {
    document.body.style.cursor = hoveredTarget ? 'pointer' : '';
    return () => { document.body.style.cursor = ''; };
  }, [hoveredTarget]);

  // Smooth full 360° scroll-around orbit + gentle zoom with Shift/Ctrl
  useEffect(() => {
    const dom = gl.domElement;
    const onWheel = (e: WheelEvent) => {
      if (transitionState !== 'idle') return;
      if (e.ctrlKey || e.metaKey) return; // let OrbitControls handle pinch zoom
      e.preventDefault();
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      scrollAngleRef.current += delta * 0.0018;
      // Full 360° panoramic sweep around every room
      scrollAngleRef.current = Math.max(-Math.PI, Math.min(Math.PI, scrollAngleRef.current));
    };
    dom.addEventListener('wheel', onWheel, { passive: false });
    return () => dom.removeEventListener('wheel', onWheel);
  }, [gl.domElement, transitionState]);

  // Keyboard orbit (full 360°) + R reset
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        transitionState !== 'idle' ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        scrollAngleRef.current = Math.min(Math.PI, scrollAngleRef.current + 0.28);
      } else if (e.key === 'ArrowLeft') {
        scrollAngleRef.current = Math.max(-Math.PI, scrollAngleRef.current - 0.28);
      } else if (e.key.toLowerCase() === 'r') {
        scrollAngleRef.current = 0;
        if (controlsRef.current) {
          controlsRef.current.target.set(...DEFAULT_CAM_TARGET);
          camera.position.set(...DEFAULT_CAM_POS);
          controlsRef.current.update();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [camera, transitionState]);

  const dustGeo = useMemo(() => {
    const n = 90;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.3) * 14;
      pos[i * 3 + 1] = 0.8 + Math.random() * 6.8;
      pos[i * 3 + 2] = -6 + Math.random() * 14;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  useEffect(() => () => dustGeo.dispose(), [dustGeo]);

  const boardLabelAnchor = useMemo(() => new THREE.Vector3(-1.35, 2.38, -2.0), []);
  const projVec = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);

    fpsRef.current.frames += 1;
    fpsRef.current.time += rawDelta;
    if (fpsRef.current.time >= 0.75) {
      onFpsSample(Math.round(fpsRef.current.frames / fpsRef.current.time));
      fpsRef.current.frames = 0;
      fpsRef.current.time = 0;
    }

    const prevScroll = currentScrollRef.current;
    currentScrollRef.current += (scrollAngleRef.current - currentScrollRef.current) * (1 - Math.exp(-dt * 5));
    const deltaAngle = currentScrollRef.current - prevScroll;
    if (Math.abs(deltaAngle) > 0.00001 && controlsRef.current && transitionState === 'idle') {
      const target = controlsRef.current.target;
      const offset = camera.position.clone().sub(target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), deltaAngle);
      camera.position.copy(target).add(offset);
    }

    const dollyTarget = transitionState === 'opening' || transitionState === 'open' ? 1 : 0;
    dollyRef.current += (dollyTarget - dollyRef.current) * (1 - Math.exp(-dt * 4.8));
    if (dollyRef.current > 0.005 && controlsRef.current) {
      camera.position.lerp(new THREE.Vector3(-0.9, 1.75, 0.65), dollyRef.current * 0.14);
      controlsRef.current.target.lerp(new THREE.Vector3(-1.35, 1.28, -2.0), dollyRef.current * 0.16);
    }

    // Trigger one-shot smooth camera glide when entering/exiting rooms
    if (prevRoomRef.current !== activeRoom) {
      prevRoomRef.current = activeRoom;
      scrollAngleRef.current = 0;
      currentScrollRef.current = 0;
      if (activeRoom === 'conference') {
        roomGoalRef.current = {
          pos: new THREE.Vector3(0.4, 2.15, -10.3),
          target: new THREE.Vector3(0.4, 1.35, -13.6),
        };
      } else if (activeRoom === 'workroom') {
        roomGoalRef.current = {
          pos: new THREE.Vector3(-9.5, 2.25, -4.95),
          target: new THREE.Vector3(-13.4, 1.25, -5.0),
        };
      } else {
        roomGoalRef.current = {
          pos: new THREE.Vector3(...DEFAULT_CAM_POS),
          target: new THREE.Vector3(...DEFAULT_CAM_TARGET),
        };
      }
    }

    if (roomGoalRef.current && controlsRef.current && transitionState === 'idle') {
      const k = 1 - Math.exp(-dt * 4.5);
      camera.position.lerp(roomGoalRef.current.pos, k);
      controlsRef.current.target.lerp(roomGoalRef.current.target, k);
      if (camera.position.distanceTo(roomGoalRef.current.pos) < 0.08) {
        roomGoalRef.current = null;
      }
    }

    // Smoothly swing Conference Room & Design Workroom glass double doors
    const doorEase = 1 - Math.exp(-dt * 5.2);
    const confTarget = activeRoom === 'conference' ? 1.28 : 0;
    if (confDoorLeftRef.current) {
      confDoorLeftRef.current.rotation.y += (-confTarget - confDoorLeftRef.current.rotation.y) * doorEase;
    }
    if (confDoorRightRef.current) {
      confDoorRightRef.current.rotation.y += (confTarget - confDoorRightRef.current.rotation.y) * doorEase;
    }
    const workTarget = activeRoom === 'workroom' ? 1.28 : 0;
    if (workDoorLeftRef.current) {
      workDoorLeftRef.current.rotation.y += (-workTarget - workDoorLeftRef.current.rotation.y) * doorEase;
    }
    if (workDoorRightRef.current) {
      workDoorRightRef.current.rotation.y += (workTarget - workDoorRightRef.current.rotation.y) * doorEase;
    }

    controlsRef.current?.update();

    const elapsed = state.clock.elapsedTime;

    // Gentle slow drift for scattered Daylight ground smoke (mouse interaction deferred)
    if (lighting === 'daylight') {
      [smokeMatARef.current, smokeMatBRef.current, smokeMatCRef.current].forEach((mat) => {
        if (mat) mat.uniforms.uTime.value = elapsed;
      });
    }

    // Gentle cloud drift modulating floor sunlight pools
    if (sunPoolGroupRef.current && lighting === 'daylight') {
      const cloudPulse = 0.86 + Math.sin(elapsed * 0.28) * 0.14;
      sunPoolGroupRef.current.children.forEach((child) => {
        const m = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
        m.opacity = 0.26 * cloudPulse;
      });
    }

    // Gentle breeze sway on mezzanine vines & botanicals
    if (vinesGroupRef.current) {
      vinesGroupRef.current.children.forEach((child, i) => {
        child.rotation.z = Math.sin(elapsed * 0.85 + i * 0.9) * 0.025;
      });
    }

    // Subtle pendant micro-sway linked to scroll speed & idle breath
    if (pendantsRef.current) {
      pendantsRef.current.children.forEach((child, i) => {
        child.rotation.z = Math.sin(elapsed * 0.65 + i * 1.4) * 0.015 + deltaAngle * 0.6;
      });
    }

    // Gently drifting ambient dust motes (mouse interaction paused for now)
    if (dustRef.current) {
      const attr = dustRef.current.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        let x = attr.getX(i) + Math.sin(elapsed * 0.4 + i) * dt * 0.04;
        let y = attr.getY(i) + dt * 0.07;
        const z = attr.getZ(i);
        if (y > 7.6) y = 0.8;
        attr.setXYZ(i, x, y, z);
      }
      attr.needsUpdate = true;
    }

    // Interactive mouse-pointer light source in Night View (reaches ground floor AND upper mezzanine)
    if (lighting === 'night' && cursorLightRef.current) {
      raycaster.setFromCamera(state.pointer, camera);
      // Lift light elevation smoothly as the cursor moves toward the upper half of the screen
      const upperBlend = Math.max(0, Math.min(1, (state.pointer.y - 0.05) / 0.85));
      const dynamicY = 1.9 + upperBlend * 5.6; // 1.9 (ground floor) -> 7.5 (upper mezzanine / beams)
      cursorPlane.constant = -dynamicY;
      if (raycaster.ray.intersectPlane(cursorPlane, hitVec)) {
        cursorTargetRef.current.set(
          Math.max(-9.5, Math.min(9.5, hitVec.x)),
          dynamicY,
          Math.max(-12, Math.min(14, hitVec.z)),
        );
      } else {
        // Fallback so sweeping very high still keeps the light illuminating the upper mezzanine
        cursorTargetRef.current.set(
          Math.max(-8.5, Math.min(8.5, state.pointer.x * 8.5)),
          dynamicY,
          -2.0,
        );
      }
      cursorLightRef.current.position.lerp(cursorTargetRef.current, 1 - Math.exp(-dt * 12));
    }

    projVec.copy(boardLabelAnchor).project(camera);
    const lx = (projVec.x * 0.5 + 0.5) * 100;
    const ly = (-projVec.y * 0.5 + 0.5) * 100;
    const inFront = projVec.z < 1 && lx > 4 && lx < 96 && ly > 8 && ly < 92;
    if (Math.abs(lx - labelRef.current.x) > 0.08 || Math.abs(ly - labelRef.current.y) > 0.08) {
      labelRef.current = { x: lx, y: ly };
      onLabelPos({ x: lx, y: ly, visible: inFront });
    }
  });

  return (
    <SeatContext.Provider value={seatContextValue}>
      <color attach="background" args={[pal.bg]} />
      <fog attach="fog" args={[pal.fog, 22, 48]} />

      <hemisphereLight args={[pal.hemiSky, pal.hemiGround, pal.hemiIntensity]} />
      <directionalLight
        position={[
          18 - Math.max(0, (sunHour - 8) / 9) * 4,
          6.5 + Math.sin(((sunHour - 8) / 9) * Math.PI) * 9.5,
          10 - ((sunHour - 8) / 9) * 14,
        ]}
        intensity={pal.sunIntensity}
        color={lighting === 'daylight' && sunHour > 15 ? '#FFE5C2' : pal.sunColor}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-radius={4}
        shadow-camera-left={-18}
        shadow-camera-right={18}
        shadow-camera-top={18}
        shadow-camera-bottom={-18}
        shadow-bias={-0.00025}
        shadow-normalBias={0.015}
      />
      <directionalLight
        position={[-10, 7, 10]}
        intensity={lighting === 'night' ? 0.02 : lighting === 'daylight' ? 0.16 : 0.34}
        color="#CFE0F5"
      />

      {/* Interactive mouse-pointer light source (active ONLY in full-dark Night View) */}
      {lighting === 'night' && (
        <>
          <pointLight
            ref={cursorLightRef}
            position={[-1.0, 2.2, 1.0]}
            color="#FFE2B8"
            intensity={34}
            distance={16}
            decay={1.45}
            castShadow
          />
          {/* Soft ambient screen glow on the laptop pedestal so it stays inviting in the dark */}
          <pointLight position={[-1.35, 1.55, -1.7]} color="#A5B4FC" intensity={3.4} distance={6.5} decay={2} />
        </>
      )}

      <OrbitControls
        ref={controlsRef}
        target={DEFAULT_CAM_TARGET}
        enableDamping
        dampingFactor={0.06}
        enableZoom={!seatedLabel}
        zoomToCursor={false}
        rotateSpeed={seatedLabel ? -0.55 : 0.9}
        minDistance={seatedLabel ? 0.05 : activeRoom === 'atrium' ? 5.5 : 1.6}
        maxDistance={seatedLabel ? 0.16 : activeRoom === 'atrium' ? 21 : 8.5}
        minPolarAngle={seatedLabel ? 0.12 : 0.38}
        maxPolarAngle={seatedLabel ? Math.PI - 0.12 : Math.PI / 2 - 0.07}
      />

      {/* ---------------- Honed Terrazzo Tile Floor + Baked AO Contact Shadows ---------------- */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[42, 42]} />
        <meshStandardMaterial
          map={floorMaps.map}
          roughnessMap={floorMaps.roughnessMap}
          roughness={0.34}
          metalness={0.06}
        />
      </mesh>
      <ContactShadows
        position={[0, 0.008, 1]}
        frames={1}
        opacity={lighting === 'daylight' ? 0.46 : 0.32}
        scale={34}
        blur={2.0}
        far={6}
        color="#2B251E"
      />

      {/* Architectural shadow-gap skirting / baseboards along perimeter walls */}
      <mesh position={[0, 0.08, -9.98]}>
        <boxGeometry args={[28, 0.16, 0.06]} />
        <meshStandardMaterial color="#2D2B28" roughness={0.62} />
      </mesh>
      <mesh position={[-8.58, 0.08, 2]}>
        <boxGeometry args={[0.06, 0.16, 28]} />
        <meshStandardMaterial color="#2D2B28" roughness={0.62} />
      </mesh>
      <mesh position={[0, 0.08, 15.98]}>
        <boxGeometry args={[28, 0.16, 0.06]} />
        <meshStandardMaterial color="#2D2B28" roughness={0.62} />
      </mesh>
      {/* Curtain-wall concrete sill curb */}
      <mesh position={[8.65, 0.14, 2]} receiveShadow castShadow>
        <boxGeometry args={[0.45, 0.28, 28]} />
        <meshStandardMaterial color="#CFCBC4" roughness={0.78} />
      </mesh>

      {/* Recessed ceiling LED downlights along the atrium */}
      {[-6, -2, 2, 6, 10].map((lz) => (
        <group key={`dl-${lz}`}>
          {[-1.5, 2.5, 6.2].map((lx) => (
            <group key={`dl-${lz}-${lx}`} position={[lx, 11.38, lz]}>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.14, 16]} />
                <meshBasicMaterial color={pal.globeEmissive} />
              </mesh>
              <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.005, 0]}>
                <ringGeometry args={[0.14, 0.19, 16]} />
                <meshStandardMaterial color="#2B2C30" roughness={0.5} />
              </mesh>
            </group>
          ))}
        </group>
      ))}

      {/* ---------------- Back Wall (OPEN around Glass Conference Room) ---------------- */}
      <mesh position={[-8.6, 6.2, -10.2]} receiveShadow>
        <boxGeometry args={[10.8, 12.4, 0.4]} />
        <meshStandardMaterial color={pal.wall} roughness={0.88} />
      </mesh>
      <mesh position={[9.4, 6.2, -10.2]} receiveShadow>
        <boxGeometry args={[10.8, 12.4, 0.4]} />
        <meshStandardMaterial color={pal.wall} roughness={0.88} />
      </mesh>
      <mesh position={[0.4, 8.4, -10.2]} receiveShadow>
        <boxGeometry args={[7.4, 8.0, 0.4]} />
        <meshStandardMaterial color={pal.wall} roughness={0.88} />
      </mesh>
      {/* Fixed side glass panels flanking the interactive conference room double doors */}
      <mesh position={[-2.375, 2.2, -9.96]}>
        <planeGeometry args={[1.85, 4.4]} />
        <meshPhysicalMaterial color="#E6F0F5" transparent opacity={0.18} roughness={0.08} metalness={0.12} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[3.175, 2.2, -9.96]}>
        <planeGeometry args={[1.85, 4.4]} />
        <meshPhysicalMaterial color="#E6F0F5" transparent opacity={0.18} roughness={0.08} metalness={0.12} side={THREE.DoubleSide} />
      </mesh>
      {[-3.3, -1.45, 2.25, 4.1].map((mx) => (
        <mesh key={mx} position={[mx, 2.2, -9.9]}>
          <boxGeometry args={[0.1, 4.4, 0.1]} />
          <meshStandardMaterial color="#23252A" roughness={0.38} metalness={0.65} />
        </mesh>
      ))}
      <mesh position={[0.4, 4.35, -9.9]}>
        <boxGeometry args={[7.5, 0.1, 0.1]} />
        <meshStandardMaterial color="#23252A" roughness={0.38} metalness={0.65} />
      </mesh>
      {/* Interactive Hinged Double Glass Doors: Conference Room (click to open & enter) */}
      <group
        ref={confDoorLeftRef}
        position={[-1.45, 0, -9.9]}
        onPointerOver={(e) => { e.stopPropagation(); setHoveredTarget('conference'); }}
        onPointerOut={() => setHoveredTarget(null)}
        onClick={(e) => {
          e.stopPropagation();
          onRoomChange(activeRoom === 'conference' ? 'atrium' : 'conference');
        }}
      >
        <mesh position={[0.925, 2.15, 0]}>
          <planeGeometry args={[1.81, 4.28]} />
          <meshPhysicalMaterial
            color={confHovered ? '#DCE4FF' : '#E6F0F5'}
            transparent
            opacity={confHovered ? 0.34 : 0.22}
            roughness={0.06}
            metalness={0.12}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* Slim dark door frame stile */}
        <mesh position={[1.81, 2.15, 0]}>
          <boxGeometry args={[0.045, 4.3, 0.05]} />
          <meshStandardMaterial color={confHovered ? '#6366F1' : '#23252A'} roughness={0.38} metalness={0.65} />
        </mesh>
        {/* Brushed-steel pull handle attached to left door leaf */}
        <mesh position={[1.66, 1.35, 0.07]}>
          <cylinderGeometry args={[0.02, 0.02, 0.78, 10]} />
          <meshStandardMaterial
            color={confHovered ? '#FFFFFF' : '#C8CCD2'}
            emissive={confHovered ? '#6366F1' : '#000000'}
            emissiveIntensity={confHovered ? 0.45 : 0}
            roughness={0.22}
            metalness={0.88}
          />
        </mesh>
      </group>
      <group
        ref={confDoorRightRef}
        position={[2.25, 0, -9.9]}
        onPointerOver={(e) => { e.stopPropagation(); setHoveredTarget('conference'); }}
        onPointerOut={() => setHoveredTarget(null)}
        onClick={(e) => {
          e.stopPropagation();
          onRoomChange(activeRoom === 'conference' ? 'atrium' : 'conference');
        }}
      >
        <mesh position={[-0.925, 2.15, 0]}>
          <planeGeometry args={[1.81, 4.28]} />
          <meshPhysicalMaterial
            color={confHovered ? '#DCE4FF' : '#E6F0F5'}
            transparent
            opacity={confHovered ? 0.34 : 0.22}
            roughness={0.06}
            metalness={0.12}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh position={[-1.81, 2.15, 0]}>
          <boxGeometry args={[0.045, 4.3, 0.05]} />
          <meshStandardMaterial color={confHovered ? '#6366F1' : '#23252A'} roughness={0.38} metalness={0.65} />
        </mesh>
        {/* Brushed-steel pull handle attached to right door leaf */}
        <mesh position={[-1.66, 1.35, 0.07]}>
          <cylinderGeometry args={[0.02, 0.02, 0.78, 10]} />
          <meshStandardMaterial
            color={confHovered ? '#FFFFFF' : '#C8CCD2'}
            emissive={confHovered ? '#6366F1' : '#000000'}
            emissiveIntensity={confHovered ? 0.45 : 0}
            roughness={0.22}
            metalness={0.88}
          />
        </mesh>
      </group>
      {/* Complete Furnished Conference Room Interior (clearly visible through glass) */}
      <mesh position={[0.4, 2.25, -15.6]} receiveShadow>
        <boxGeometry args={[10.4, 4.6, 0.4]} />
        <meshStandardMaterial color="#EAE5DC" roughness={0.88} />
      </mesh>
      <mesh position={[-4.6, 2.25, -12.8]}>
        <boxGeometry args={[0.4, 4.6, 5.8]} />
        <meshStandardMaterial color={pal.wall} roughness={0.88} />
      </mesh>
      <mesh position={[5.4, 2.25, -12.8]}>
        <boxGeometry args={[0.4, 4.6, 5.8]} />
        <meshStandardMaterial color={pal.wall} roughness={0.88} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0.4, 4.5, -12.8]}>
        <planeGeometry args={[10.4, 5.8]} />
        <meshStandardMaterial color={pal.wall} roughness={0.92} />
      </mesh>
      {/* Oak slat accent + presentation screen on boardroom back wall */}
      <mesh position={[0.4, 2.2, -15.32]}>
        <boxGeometry args={[3.8, 2.1, 0.08]} />
        <meshStandardMaterial color="#1B1C21" roughness={0.35} />
      </mesh>
      <mesh position={[0.4, 2.2, -15.27]}>
        <planeGeometry args={[3.5, 1.85]} />
        <meshBasicMaterial color="#252836" />
      </mesh>
      {/* Conference room warm linear pendant bar */}
      <mesh position={[0.4, 3.6, -12.6]}>
        <boxGeometry args={[3.2, 0.08, 0.14]} />
        <meshBasicMaterial color={pal.globeEmissive} />
      </mesh>
      {/* Boardroom rug, oak table, 6 chairs & corner plant */}
      <mesh position={[0.4, 0.02, -12.6]} receiveShadow>
        <boxGeometry args={[5.4, 0.04, 3.4]} />
        <meshStandardMaterial map={rugTex} roughness={0.96} />
      </mesh>
      <mesh position={[0.4, 0.78, -12.6]} castShadow>
        <boxGeometry args={[3.8, 0.08, 1.3]} />
        <meshStandardMaterial map={woodTex} roughness={0.58} />
      </mesh>
      {[-1.4, 2.2].map((lx) => (
        <mesh key={lx} position={[lx, 0.39, -12.6]}>
          <boxGeometry args={[0.12, 0.78, 0.95]} />
          <meshStandardMaterial color="#26282E" roughness={0.45} />
        </mesh>
      ))}
      {[-0.9, 0.4, 1.7].map((cx) => (
        <group key={cx}>
          <DetailedArmchair position={[cx, 0, -13.6]} rotationY={0} scale={0.66} />
          <DetailedArmchair position={[cx, 0, -11.6]} rotationY={Math.PI} scale={0.66} />
        </group>
      ))}
      <DetailedPalm position={[-3.4, 0, -14.4]} scale={0.95} fronds={6} />
      {/* Framed prints flanking glass conference wall */}
      <FramedArt position={[-5.2, 2.5, -9.94]} tex={artB} size={[1.25, 1.65]} />
      <FramedArt position={[5.8, 2.5, -9.94]} tex={artC} size={[1.25, 1.65]} />

      {/* ---------------- Rear Wall: Client Library, Café Corner & Entry Doors ---------------- */}
      <mesh position={[0, 6.2, 16.2]} receiveShadow>
        <boxGeometry args={[28, 12.4, 0.4]} />
        <meshStandardMaterial color={pal.wall} roughness={0.88} />
      </mesh>
      {/* Rear Wall: Curated Client Library (clickable readable hardcover books!) */}
      <group position={[-1.6, 0, 15.85]}>
        <mesh position={[0, 1.8, 0]}>
          <boxGeometry args={[6.4, 3.4, 0.25]} />
          <meshStandardMaterial color={pal.darkWood} roughness={0.72} />
        </mesh>
        {[0.6, 1.35, 2.1, 2.85].map((sy) => (
          <mesh key={sy} position={[0, sy, -0.2]} castShadow>
            <boxGeometry args={[6.4, 0.07, 0.45]} />
            <meshStandardMaterial map={woodTex} roughness={0.64} />
          </mesh>
        ))}
        {/* Warm recessed shelf LED strips */}
        <mesh position={[0, 2.8, -0.22]}>
          <boxGeometry args={[6.0, 0.03, 0.04]} />
          <meshBasicMaterial color={pal.globeEmissive} />
        </mesh>
        <mesh position={[0, 2.05, -0.22]}>
          <boxGeometry args={[6.0, 0.025, 0.04]} />
          <meshBasicMaterial color={pal.globeEmissive} />
        </mesh>
        {/* Aesthetic filler books & leaning stacks filling ALL 3 shelves with exact contact physics */}
        {(() => {
          // Exact resting center-Y so rotated book's lowest corner kisses the wooden shelf (zero float/clip)
          const restY = (shelfTop: number, w: number, h: number, rz: number) =>
            shelfTop + (h / 2) * Math.abs(Math.cos(rz)) + (w / 2) * Math.abs(Math.sin(rz));

          const fillers: Array<{ x: number; shelfTop: number; w: number; h: number; d?: number; c: string; rz?: number }> = [
            // ---- TOP SHELF (shelfTop = 2.135) ----
            { x: -2.92, shelfTop: 2.135, w: 0.12, h: 0.38, c: '#2E3A36' },
            { x: -2.78, shelfTop: 2.135, w: 0.11, h: 0.32, c: '#B8A992' },
            { x: -2.65, shelfTop: 2.135, w: 0.13, h: 0.36, c: '#3A4240' },
            { x: -2.51, shelfTop: 2.135, w: 0.11, h: 0.31, c: '#C8B9A3' },
            { x: -2.37, shelfTop: 2.135, w: 0.12, h: 0.39, c: '#2C2F36' },
            { x: -1.16, shelfTop: 2.135, w: 0.13, h: 0.37, c: '#54463B' },
            { x: -1.01, shelfTop: 2.135, w: 0.12, h: 0.34, c: '#8F6F52' },
            { x: -0.88, shelfTop: 2.135, w: 0.11, h: 0.31, c: '#2C2F36' },
            { x: -0.71, shelfTop: 2.135, w: 0.12, h: 0.35, c: '#A38B70', rz: 0.18 },
            { x: 1.54, shelfTop: 2.135, w: 0.12, h: 0.37, c: '#4B5B6E' },
            { x: 1.69, shelfTop: 2.135, w: 0.13, h: 0.34, c: '#8F6F52' },
            { x: 1.84, shelfTop: 2.135, w: 0.11, h: 0.39, c: '#2E3A36' },
            { x: 2.38, shelfTop: 2.135, w: 0.13, h: 0.36, c: '#54463B' },
            { x: 2.53, shelfTop: 2.135, w: 0.12, h: 0.32, c: '#DBD4C7' },
            { x: 2.69, shelfTop: 2.135, w: 0.13, h: 0.38, c: '#24302C', rz: -0.16 },
            { x: 2.88, shelfTop: 2.135, w: 0.11, h: 0.31, c: '#8B4D3C' },

            // ---- MIDDLE SHELF (shelfTop = 1.385) ----
            { x: -2.92, shelfTop: 1.385, w: 0.13, h: 0.41, c: '#2B2F3A' },
            { x: -2.78, shelfTop: 1.385, w: 0.11, h: 0.35, c: '#C8B9A3' },
            { x: -0.22, shelfTop: 1.385, w: 0.12, h: 0.39, c: '#6B5A49' },
            { x: -0.07, shelfTop: 1.385, w: 0.11, h: 0.34, c: '#DBD4C7' },
            { x: 0.72, shelfTop: 1.385, w: 0.12, h: 0.38, c: '#2E3A36' },
            { x: 0.87, shelfTop: 1.385, w: 0.13, h: 0.33, c: '#B87252' },
            { x: 1.44, shelfTop: 1.385, w: 0.11, h: 0.37, c: '#3A4240' },
            { x: 2.02, shelfTop: 1.385, w: 0.12, h: 0.41, c: '#4E3B2B' },
            { x: 2.16, shelfTop: 1.385, w: 0.11, h: 0.35, c: '#C8B9A3' },

            // ---- BOTTOM SHELF (shelfTop = 0.635) — richly filled! ----
            { x: -2.88, shelfTop: 0.635, w: 0.14, h: 0.44, c: '#24302C' },
            { x: -2.72, shelfTop: 0.635, w: 0.13, h: 0.39, c: '#D8CFC2' },
            { x: -2.57, shelfTop: 0.635, w: 0.14, h: 0.42, c: '#6D3330' },
            { x: -2.41, shelfTop: 0.635, w: 0.12, h: 0.36, c: '#2C2F36' },
            { x: -2.23, shelfTop: 0.635, w: 0.13, h: 0.41, c: '#8F6F52', rz: -0.2 },
            { x: -0.58, shelfTop: 0.635, w: 0.14, h: 0.43, c: '#1E2D3D' },
            { x: -0.42, shelfTop: 0.635, w: 0.12, h: 0.37, c: '#C8B9A3' },
            { x: -0.28, shelfTop: 0.635, w: 0.14, h: 0.45, c: '#2E5954' },
            { x: -0.12, shelfTop: 0.635, w: 0.13, h: 0.4, c: '#5B4E40' },
            { x: 0.04, shelfTop: 0.635, w: 0.12, h: 0.35, c: '#EAE6DC' },
            { x: 1.56, shelfTop: 0.635, w: 0.13, h: 0.42, c: '#3B4A3F' },
            { x: 1.72, shelfTop: 0.635, w: 0.14, h: 0.45, c: '#2B2624' },
            { x: 1.88, shelfTop: 0.635, w: 0.12, h: 0.38, c: '#D47B2B' },
            { x: 2.04, shelfTop: 0.635, w: 0.14, h: 0.43, c: '#4B5B6E' },
            { x: 2.22, shelfTop: 0.635, w: 0.13, h: 0.39, c: '#C8B9A3', rz: 0.18 },
            { x: 2.72, shelfTop: 0.635, w: 0.14, h: 0.42, c: '#2C2F36' },
            { x: 2.88, shelfTop: 0.635, w: 0.13, h: 0.37, c: '#8B4D3C' },
          ];

          const stacks: Array<{ x: number; shelfTop: number; books: Array<{ w: number; h: number; d: number; c: string; ry?: number }> }> = [
            // Bottom shelf horizontal stacks
            {
              x: -1.45,
              shelfTop: 0.635,
              books: [
                { w: 0.54, h: 0.12, d: 0.35, c: '#2B2F3A', ry: 0.04 },
                { w: 0.48, h: 0.1, d: 0.32, c: '#D8CFC2', ry: -0.06 },
                { w: 0.42, h: 0.09, d: 0.3, c: '#8B4D3C', ry: 0.09 },
              ],
            },
            {
              x: 0.85,
              shelfTop: 0.635,
              books: [
                { w: 0.52, h: 0.11, d: 0.34, c: '#3B4A3F', ry: -0.05 },
                { w: 0.46, h: 0.095, d: 0.31, c: '#EAE6DC', ry: 0.06 },
              ],
            },
            // Middle shelf right decorative stack
            {
              x: 2.66,
              shelfTop: 1.385,
              books: [
                { w: 0.52, h: 0.11, d: 0.34, c: '#3A4240', ry: 0.06 },
                { w: 0.46, h: 0.095, d: 0.31, c: '#C8B9A3', ry: -0.08 },
              ],
            },
            // Top shelf center horizontal stack beside Show Your Work
            {
              x: -0.35,
              shelfTop: 2.135,
              books: [
                { w: 0.48, h: 0.1, d: 0.33, c: '#24302C', ry: -0.04 },
                { w: 0.42, h: 0.09, d: 0.3, c: '#E6E0D6', ry: 0.07 },
              ],
            },
          ];

          return (
            <>
              {fillers.map((fb, idx) => {
                const rz = fb.rz ?? 0;
                return (
                  <mesh
                    key={`fb-${idx}`}
                    position={[fb.x, restY(fb.shelfTop, fb.w, fb.h, rz), -0.22]}
                    rotation={[0, 0, rz]}
                    castShadow
                    receiveShadow
                  >
                    <boxGeometry args={[fb.w, fb.h, fb.d ?? 0.27]} />
                    <meshStandardMaterial color={fb.c} roughness={0.78} />
                  </mesh>
                );
              })}
              {stacks.map((st, si) => {
                let yCursor = st.shelfTop;
                return st.books.map((bk, bi) => {
                  const cy = yCursor + bk.h / 2;
                  yCursor += bk.h;
                  return (
                    <mesh
                      key={`stk-${si}-${bi}`}
                      position={[st.x, cy, -0.2]}
                      rotation={[0, bk.ry ?? 0, 0]}
                      castShadow
                      receiveShadow
                    >
                      <boxGeometry args={[bk.w, bk.h, bk.d]} />
                      <meshStandardMaterial color={bk.c} roughness={0.74} />
                    </mesh>
                  );
                });
              })}
            </>
          );
        })()}
        {/* Sculpted matte ceramic vessels firmly seated on all 3 shelves */}
        {[
          { x: -1.56, y: 2.135, rTop: 0.075, rBot: 0.125, h: 0.34, c: '#EAE5DC' },
          { x: 1.05, y: 2.135, rTop: 0.095, rBot: 0.085, h: 0.3, c: '#B87252' },
          { x: -1.78, y: 1.385, rTop: 0.07, rBot: 0.115, h: 0.34, c: '#6A7B6D' },
          { x: 1.15, y: 1.385, rTop: 0.085, rBot: 0.12, h: 0.28, c: '#E6E0D6' },
          { x: -1.45, y: 0.945, rTop: 0.06, rBot: 0.09, h: 0.22, c: '#C8A97E' },
          { x: 0.85, y: 0.84, rTop: 0.075, rBot: 0.105, h: 0.26, c: '#B87252' },
        ].map((v, i) => (
          <mesh key={`vase-${i}`} position={[v.x, v.y + v.h / 2, -0.22]} castShadow receiveShadow>
            <cylinderGeometry args={[v.rTop, v.rBot, v.h, 16]} />
            <meshStandardMaterial color={v.c} roughness={0.58} />
          </mesh>
        ))}
        {/* Interactive Featured Hardcover Books with exact shelf-contact physics */}
        {STUDIO_BOOKS.map((book) => {
          const isHov = hoveredBookId === book.id;
          const rot = book.shelfRot ?? [0, 0, 0];
          const shelfTop = book.shelfPos[1] > 1.9 ? 2.135 : 1.385;
          const isFlatTopStack = book.id === 'book-power-of-now';
          const physY = isFlatTopStack
            ? 1.385 + 0.14 + book.width / 2
            : shelfTop +
              (book.height / 2) * Math.abs(Math.cos(rot[2])) +
              (book.width / 2) * Math.abs(Math.sin(rot[2]));
          return (
            <group
              key={book.id}
              position={[
                book.shelfPos[0],
                physY + (isHov ? 0.04 : 0),
                book.shelfPos[2] - (isHov ? 0.22 : 0),
              ]}
              rotation={[rot[0] + (isHov ? -0.06 : 0), rot[1], rot[2]]}
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredBookId(book.id);
                setHoveredSeatLabel(book.title);
                setHoveredTarget('book');
              }}
              onPointerOut={() => {
                setHoveredBookId(null);
                setHoveredSeatLabel(null);
                setHoveredTarget((cur) => (cur === 'book' ? null : cur));
              }}
              onClick={(e) => {
                e.stopPropagation();
                onOpenBook(book);
              }}
            >
              {/* Hardcover shell */}
              <mesh castShadow>
                <boxGeometry args={[book.width, book.height, book.depth]} />
                <meshStandardMaterial
                  color={book.coverColor}
                  emissive={isHov ? book.accentColor : '#000000'}
                  emissiveIntensity={isHov ? 0.22 : 0}
                  roughness={0.62}
                />
              </mesh>
              {/* Spine accent foil band facing into the studio (-Z) */}
              <mesh position={[0, book.height * 0.22, -book.depth / 2 - 0.004]}>
                <boxGeometry args={[book.width * 0.72, 0.025, 0.006]} />
                <meshStandardMaterial color={book.accentColor} roughness={0.35} metalness={0.4} />
              </mesh>
              <mesh position={[0, -book.height * 0.28, -book.depth / 2 - 0.004]}>
                <boxGeometry args={[book.width * 0.52, 0.018, 0.006]} />
                <meshStandardMaterial color={book.accentColor} roughness={0.35} metalness={0.4} />
              </mesh>
              {/* Cream paper page block along top edge */}
              <mesh position={[0, book.height / 2 + 0.002, 0.01]}>
                <boxGeometry args={[book.width - 0.024, 0.01, book.depth - 0.03]} />
                <meshStandardMaterial color="#F2ECE1" roughness={0.9} />
              </mesh>
            </group>
          );
        })}
      </group>
      {/* Cozy café bistro corner near rear library */}
      <group position={[-1.8, 0, 12.6]}>
        <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.72, 0.72, 0.06, 28]} />
          <meshStandardMaterial map={marbleTex} roughness={0.18} />
        </mesh>
        <mesh position={[0, 0.36, 0]}>
          <cylinderGeometry args={[0.07, 0.09, 0.72, 12]} />
          <meshStandardMaterial color="#25272C" roughness={0.45} metalness={0.65} />
        </mesh>
        <mesh position={[0, 0.02, 0]}>
          <cylinderGeometry args={[0.36, 0.38, 0.04, 24]} />
          <meshStandardMaterial color="#25272C" roughness={0.45} metalness={0.65} />
        </mesh>
        <DetailedArmchair position={[-1.15, 0, 0]} rotationY={Math.PI / 2} scale={0.74} />
        <DetailedArmchair position={[1.15, 0, 0]} rotationY={-Math.PI / 2} scale={0.74} />
      </group>
      {/* Entry double glass doors + handles */}
      <mesh position={[4.2, 1.7, 15.95]}>
        <boxGeometry args={[3.2, 3.4, 0.12]} />
        <meshStandardMaterial color="#23252A" roughness={0.42} metalness={0.65} />
      </mesh>
      <mesh position={[4.2, 1.7, 15.88]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[2.9, 3.15]} />
        <meshPhysicalMaterial color="#E6F0F5" transparent opacity={0.36} roughness={0.08} />
      </mesh>
      {[4.05, 4.35].map((hx) => (
        <mesh key={hx} position={[hx, 1.35, 15.82]}>
          <cylinderGeometry args={[0.018, 0.018, 0.68, 10]} />
          <meshStandardMaterial color="#B5BAC0" roughness={0.25} metalness={0.85} />
        </mesh>
      ))}
      <DetailedPalm position={[6.5, 0, 14.2]} scale={1.1} fronds={7} />
      <FramedArt position={[-6.4, 2.5, 15.94]} rotationY={Math.PI} tex={artA} size={[1.3, 1.65]} />

      {/* ---------------- Ceiling & Warm Oak Beams ---------------- */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 11.4, 3]}>
        <planeGeometry args={[30, 34]} />
        <meshStandardMaterial color={pal.wall} roughness={0.94} />
      </mesh>
      {[-8, -4, 0, 4, 8, 12].map((bz) => (
        <mesh key={bz} position={[0, 11.15, bz]}>
          <boxGeometry args={[22, 0.3, 0.26]} />
          <meshStandardMaterial map={woodTex} roughness={0.68} />
        </mesh>
      ))}

      {/* ---------------- Left Wall + OPEN Glass Design Workroom ---------------- */}
      {/* Front solid segment behind fluted wood wall */}
      <mesh position={[-8.8, 6.2, 8.2]} receiveShadow>
        <boxGeometry args={[0.4, 12.4, 16.0]} />
        <meshStandardMaterial color={pal.wall} roughness={0.88} />
      </mesh>
      {/* Upper wall above ground-level glass workroom partition */}
      <mesh position={[-8.8, 8.6, -4.8]} receiveShadow>
        <boxGeometry args={[0.4, 7.6, 10.6]} />
        <meshStandardMaterial color={pal.wall} roughness={0.88} />
      </mesh>
      {/* Fixed side glass panels flanking the interactive Design Workroom double doors */}
      <mesh position={[-8.78, 2.3, -8.05]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[3.1, 4.4]} />
        <meshPhysicalMaterial color="#E6F0F5" transparent opacity={0.18} roughness={0.08} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[-8.78, 2.3, -1.85]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[3.1, 4.4]} />
        <meshPhysicalMaterial color="#E6F0F5" transparent opacity={0.18} roughness={0.08} side={THREE.DoubleSide} />
      </mesh>
      {[-9.6, -6.5, -3.4, -0.3].map((wz) => (
        <mesh key={wz} position={[-8.75, 2.25, wz]}>
          <boxGeometry args={[0.1, 4.5, 0.1]} />
          <meshStandardMaterial color="#23252A" roughness={0.4} metalness={0.68} />
        </mesh>
      ))}
      <mesh position={[-8.75, 4.45, -4.95]}>
        <boxGeometry args={[0.1, 0.1, 9.4]} />
        <meshStandardMaterial color="#23252A" roughness={0.4} metalness={0.68} />
      </mesh>
      {/* Interactive Hinged Double Glass Doors: Design Workroom (click to open & enter) */}
      <group
        ref={workDoorLeftRef}
        position={[-8.75, 0, -6.5]}
        onPointerOver={(e) => { e.stopPropagation(); setHoveredTarget('workroom'); }}
        onPointerOut={() => setHoveredTarget(null)}
        onClick={(e) => {
          e.stopPropagation();
          onRoomChange(activeRoom === 'workroom' ? 'atrium' : 'workroom');
        }}
      >
        <mesh position={[0, 2.2, 0.775]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[1.51, 4.34]} />
          <meshPhysicalMaterial
            color={workHovered ? '#DCE4FF' : '#E6F0F5'}
            transparent
            opacity={workHovered ? 0.34 : 0.22}
            roughness={0.06}
            metalness={0.12}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh position={[0, 2.2, 1.51]}>
          <boxGeometry args={[0.05, 4.36, 0.045]} />
          <meshStandardMaterial color={workHovered ? '#6366F1' : '#23252A'} roughness={0.4} metalness={0.68} />
        </mesh>
        {/* Brushed-steel pull handle on far door leaf */}
        <mesh position={[0.07, 1.35, 1.36]}>
          <cylinderGeometry args={[0.02, 0.02, 0.78, 10]} />
          <meshStandardMaterial
            color={workHovered ? '#FFFFFF' : '#C8CCD2'}
            emissive={workHovered ? '#6366F1' : '#000000'}
            emissiveIntensity={workHovered ? 0.45 : 0}
            roughness={0.22}
            metalness={0.88}
          />
        </mesh>
      </group>
      <group
        ref={workDoorRightRef}
        position={[-8.75, 0, -3.4]}
        onPointerOver={(e) => { e.stopPropagation(); setHoveredTarget('workroom'); }}
        onPointerOut={() => setHoveredTarget(null)}
        onClick={(e) => {
          e.stopPropagation();
          onRoomChange(activeRoom === 'workroom' ? 'atrium' : 'workroom');
        }}
      >
        <mesh position={[0, 2.2, -0.775]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[1.51, 4.34]} />
          <meshPhysicalMaterial
            color={workHovered ? '#DCE4FF' : '#E6F0F5'}
            transparent
            opacity={workHovered ? 0.34 : 0.22}
            roughness={0.06}
            metalness={0.12}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh position={[0, 2.2, -1.51]}>
          <boxGeometry args={[0.05, 4.36, 0.045]} />
          <meshStandardMaterial color={workHovered ? '#6366F1' : '#23252A'} roughness={0.4} metalness={0.68} />
        </mesh>
        {/* Brushed-steel pull handle on near door leaf */}
        <mesh position={[0.07, 1.35, -1.36]}>
          <cylinderGeometry args={[0.02, 0.02, 0.78, 10]} />
          <meshStandardMaterial
            color={workHovered ? '#FFFFFF' : '#C8CCD2'}
            emissive={workHovered ? '#6366F1' : '#000000'}
            emissiveIntensity={workHovered ? 0.45 : 0}
            roughness={0.22}
            metalness={0.88}
          />
        </mesh>
      </group>
      {/* Complete Spacious Furnished Design Workroom Interior (x: -8.8 to -16.2) */}
      <mesh position={[-16.2, 2.35, -5.0]} receiveShadow>
        <boxGeometry args={[0.4, 4.9, 11.4]} />
        <meshStandardMaterial color="#E6E0D6" roughness={0.88} />
      </mesh>
      <mesh position={[-12.5, 2.35, -10.5]}>
        <boxGeometry args={[7.8, 4.9, 0.4]} />
        <meshStandardMaterial color={pal.wall} roughness={0.88} />
      </mesh>
      <mesh position={[-12.5, 2.35, 0.5]}>
        <boxGeometry args={[7.8, 4.9, 0.4]} />
        <meshStandardMaterial color={pal.wall} roughness={0.88} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[-12.5, 4.7, -5.0]}>
        <planeGeometry args={[7.8, 11.4]} />
        <meshStandardMaterial color={pal.wall} roughness={0.92} />
      </mesh>
      {/* Woven area rug grounding the collaborative desk */}
      <mesh position={[-12.4, 0.02, -5.0]} receiveShadow>
        <boxGeometry args={[4.4, 0.04, 8.2]} />
        <meshStandardMaterial map={rugTex} roughness={0.96} />
      </mesh>
      {/* Spacious collaborative oak desk */}
      <mesh position={[-12.4, 0.76, -5.0]} castShadow receiveShadow>
        <boxGeometry args={[1.65, 0.08, 6.8]} />
        <meshStandardMaterial map={woodTex} roughness={0.54} />
      </mesh>
      {[-7.8, -5.0, -2.2].map((dz) => (
        <mesh key={dz} position={[-12.4, 0.38, dz]}>
          <boxGeometry args={[1.35, 0.76, 0.08]} />
          <meshStandardMaterial color="#25272C" roughness={0.48} />
        </mesh>
      ))}
      {/* Dual sleek aluminum Mac-style Studio Displays with realistic UI + peripherals */}
      {[-6.5, -3.5].map((mz) => (
        <group key={mz}>
          <group position={[-12.78, 0.8, mz]} rotation={[0, Math.PI / 2, 0]}>
            {/* Aluminum foot plate */}
            <mesh position={[0, 0.01, -0.06]} castShadow receiveShadow>
              <boxGeometry args={[0.36, 0.018, 0.24]} />
              <meshStandardMaterial color="#D4D6DA" roughness={0.22} metalness={0.86} />
            </mesh>
            {/* Slim angled aluminum stand neck */}
            <mesh position={[0, 0.2, -0.11]} rotation={[0.16, 0, 0]} castShadow>
              <boxGeometry args={[0.2, 0.4, 0.024]} />
              <meshStandardMaterial color="#CFD2D7" roughness={0.24} metalness={0.86} />
            </mesh>
            {/* Monitor housing (silver aluminum back + black glass front bezel + UI screen) */}
            <group position={[0, 0.56, -0.06]} rotation={[-0.04, 0, 0]}>
              <mesh castShadow>
                <boxGeometry args={[1.22, 0.72, 0.036]} />
                <meshStandardMaterial color="#D5D7DC" roughness={0.24} metalness={0.86} />
              </mesh>
              <mesh position={[0, 0, 0.017]}>
                <boxGeometry args={[1.19, 0.69, 0.008]} />
                <meshStandardMaterial color="#141518" roughness={0.18} metalness={0.35} />
              </mesh>
              <mesh position={[0, -0.002, 0.022]}>
                <planeGeometry args={[1.13, 0.64]} />
                <meshBasicMaterial map={workroomScreenTex} toneMapped={false} />
              </mesh>
            </group>
            {/* Dark wool desk mat */}
            <mesh position={[0, 0.004, 0.28]}>
              <boxGeometry args={[0.88, 0.006, 0.34]} />
              <meshStandardMaterial color="#2C2E33" roughness={0.92} />
            </mesh>
            {/* Slim silver wireless keyboard & mouse */}
            <mesh position={[-0.06, 0.012, 0.27]} castShadow>
              <boxGeometry args={[0.52, 0.012, 0.17]} />
              <meshStandardMaterial color="#E4E6EA" roughness={0.35} metalness={0.6} />
            </mesh>
            <mesh position={[0.32, 0.012, 0.27]} scale={[1, 0.5, 1.6]}>
              <sphereGeometry args={[0.038, 14, 10]} />
              <meshStandardMaterial color="#ECEEF0" roughness={0.25} metalness={0.2} />
            </mesh>
          </group>
          {/* Studio desk chair */}
          <DetailedArmchair position={[-11.05, 0, mz]} rotationY={-Math.PI / 2} scale={0.72} />
        </group>
      ))}
      {/* Warm architectural linear pendant bar above collaborative desk */}
      <mesh position={[-12.4, 3.65, -5.0]}>
        <boxGeometry args={[0.16, 0.08, 6.0]} />
        <meshBasicMaterial color={pal.globeEmissive} />
      </mesh>
      {/* Back wall shelving / moodboard art */}
      <FramedArt position={[-15.92, 2.35, -6.4]} rotationY={Math.PI / 2} tex={artC} size={[1.7, 1.3]} />
      <FramedArt position={[-15.92, 2.35, -3.5]} rotationY={Math.PI / 2} tex={artA} size={[1.7, 1.3]} />
      {/* Varied corner botanicals inside spacious workroom */}
      <FiddleLeafFig position={[-14.9, 0, -9.2]} scale={0.98} potColor="#CFC8BC" />
      <SnakePlant position={[-14.9, 0, -0.8]} scale={1.08} potColor="#2F3236" />
      {Array.from({ length: 24 }).map((_, i) => (
        <mesh key={i} position={[-8.5, 2.2, 0.2 + i * 0.3]} receiveShadow>
          <boxGeometry args={[0.1, 4.4, 0.16]} />
          <meshStandardMaterial map={woodTex} roughness={0.72} />
        </mesh>
      ))}
      <mesh position={[-8.42, 0.05, 3.6]}>
        <boxGeometry args={[0.1, 0.06, 7.2]} />
        <meshBasicMaterial color={pal.globeEmissive} />
      </mesh>
      <mesh position={[-7.2, 6.2, 0.1]} castShadow receiveShadow>
        <boxGeometry args={[1.4, 12.4, 2.2]} />
        <meshStandardMaterial color={pal.wall} roughness={0.86} />
      </mesh>
      <mesh position={[-6.485, 2.9, 0.1]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[1.95, 0.98]} />
        <meshStandardMaterial
          map={signTex}
          transparent
          roughness={0.55}
          metalness={0.05}
          depthWrite={false}
          emissive={lighting === 'night' ? '#E4E4E7' : '#000000'}
          emissiveMap={lighting === 'night' ? signTex : undefined}
          emissiveIntensity={lighting === 'night' ? 0.35 : 0}
        />
      </mesh>
      <mesh position={[-7.2, 6.2, -5.8]} castShadow receiveShadow>
        <boxGeometry args={[1.1, 12.4, 1.3]} />
        <meshStandardMaterial color={pal.wall} roughness={0.86} />
      </mesh>

      {/* ---------------- Planted Left Mezzanine Balcony ---------------- */}
      <mesh position={[-6.0, 4.6, 2]} castShadow receiveShadow>
        <boxGeometry args={[5.2, 0.48, 26]} />
        <meshStandardMaterial color={pal.wall} roughness={0.86} />
      </mesh>
      <mesh position={[-3.38, 4.38, 2]}>
        <boxGeometry args={[0.08, 0.06, 26]} />
        <meshBasicMaterial color={pal.globeEmissive} />
      </mesh>
      <mesh position={[-3.39, 4.84, 2]}>
        <boxGeometry args={[0.05, 0.06, 26]} />
        <meshStandardMaterial color="#26282E" roughness={0.4} metalness={0.75} />
      </mesh>
      <mesh position={[-3.52, 5.42, 2]}>
        <boxGeometry args={[0.06, 1.15, 26]} />
        <meshPhysicalMaterial color="#E6F2FA" transparent opacity={0.28} roughness={0.08} metalness={0.14} />
      </mesh>
      <mesh position={[-3.52, 6.02, 2]} castShadow>
        <boxGeometry args={[0.12, 0.08, 26]} />
        <meshStandardMaterial map={woodTex} roughness={0.56} />
      </mesh>
      {[-7, -4, -1, 2, 5, 8, 11].map((pz) => (
        <mesh key={pz} position={[-3.52, 5.42, pz]}>
          <boxGeometry args={[0.05, 1.2, 0.05]} />
          <meshStandardMaterial color="#25282D" roughness={0.42} metalness={0.7} />
        </mesh>
      ))}
      {/* Static grounded mezzanine plants: varied species firmly seated on balcony floor y = 4.84 */}
      <FiddleLeafFig position={[-4.2, 4.84, -6.5]} scale={0.76} potColor="#C8C1B5" />
      <SnakePlant position={[-4.2, 4.84, -3.2]} scale={0.86} potColor="#2F3236" />
      <OliveTree position={[-4.2, 4.84, 0.2]} scale={0.72} potColor="#E4DED3" />
      <MonsteraPlant position={[-4.2, 4.84, 3.6]} scale={0.84} potColor="#B87252" />
      <DetailedPalm position={[-4.2, 4.84, 7.0]} scale={0.76} fronds={6} />
      {/* Only the hanging vines sway from their own top anchor pivots */}
      <group ref={vinesGroupRef}>
        {[-6.5, -3.2, 0.2, 3.6, 7.0].flatMap((vz) => [
          <group key={`v1-${vz}`} position={[-3.45, 4.65, vz]}>
            <TrailingVine position={[0, 0, 0]} length={1.55} />
          </group>,
          <group key={`v2-${vz}`} position={[-3.45, 4.65, vz + 0.35]}>
            <TrailingVine position={[0, 0, 0]} length={1.1} />
          </group>,
        ])}
      </group>
      <DetailedCurvedSofa position={[-6.4, 4.84, 2.4]} rotationY={Math.PI / 2} scale={0.78} />
      {/* Mezzanine executive lounge coffee table, armchair & floor lamp */}
      <mesh position={[-6.2, 5.22, -3.4]} castShadow>
        <cylinderGeometry args={[0.68, 0.68, 0.06, 24]} />
        <meshStandardMaterial map={marbleTex} roughness={0.2} />
      </mesh>
      <mesh position={[-6.2, 5.02, -3.4]}>
        <cylinderGeometry args={[0.24, 0.28, 0.36, 16]} />
        <meshStandardMaterial color={pal.darkWood} roughness={0.7} />
      </mesh>
      <DetailedArmchair position={[-7.3, 4.84, -3.4]} rotationY={Math.PI / 2} scale={0.78} />
      <DetailedArmchair position={[-5.1, 4.84, -3.4]} rotationY={-Math.PI / 2} scale={0.78} />
      <FramedArt position={[-8.55, 6.8, 2.0]} rotationY={Math.PI / 2} tex={artB} size={[1.4, 1.75]} />
      <FramedArt position={[-8.55, 6.8, -3.2]} rotationY={Math.PI / 2} tex={artA} size={[1.4, 1.75]} />

      {/* Exterior timber terrace deck beyond right curtain wall */}
      <mesh position={[10.4, -0.02, 2]} receiveShadow>
        <boxGeometry args={[3.4, 0.08, 30]} />
        <meshStandardMaterial map={woodTex} roughness={0.78} />
      </mesh>

      {/* ---------------- Right Tall Window Curtain Wall ---------------- */}
      <mesh position={[9.6, 5.8, 2]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[28, 12.4]} />
        <meshBasicMaterial map={skyTex} />
      </mesh>
      {[-10, -7, -4, -1, 2, 5, 8, 11, 14].map((mz) => (
        <mesh key={mz} position={[8.6, 5.8, mz]} castShadow>
          <boxGeometry args={[0.2, 12.4, 0.14]} />
          <meshStandardMaterial color="#23262C" roughness={0.36} metalness={0.72} />
        </mesh>
      ))}
      {[2.6, 5.8, 8.9].map((my) => (
        <mesh key={my} position={[8.6, my, 2]} castShadow>
          <boxGeometry args={[0.2, 0.14, 28]} />
          <meshStandardMaterial color="#23262C" roughness={0.36} metalness={0.72} />
        </mesh>
      ))}

      {/* Planter trough with dark soil bed + varied potted botanicals seated on top */}
      <mesh position={[7.6, 0.28, 1.4]} castShadow receiveShadow>
        <boxGeometry args={[1.15, 0.56, 8.2]} />
        <meshStandardMaterial color={pal.wall} roughness={0.82} />
      </mesh>
      <mesh position={[7.6, 0.565, 1.4]}>
        <boxGeometry args={[0.92, 0.03, 7.9]} />
        <meshStandardMaterial color="#3E3125" roughness={0.96} />
      </mesh>
      <MonsteraPlant position={[7.6, 0.56, -1.75]} scale={1.12} potColor="#B87252" />
      <SnakePlant position={[7.6, 0.56, 0.25]} scale={1.18} potColor="#2F3236" />
      <FiddleLeafFig position={[7.6, 0.56, 2.2]} scale={1.08} potColor="#CFC8BC" />
      <DetailedPalm position={[7.6, 0.56, 4.15]} scale={1.06} pot={true} fronds={7} />

      {/* Natural feathered diagonal sunlight shafts (no hard rectangle edges) */}
      {[-3.2, 0.2, 3.4, 6.6].map((sz, i) => (
        <mesh
          key={sz}
          position={[3.8, 3.35 + (i % 2) * 0.35, sz]}
          rotation={[0, -0.18, 0.56]}
        >
          <planeGeometry args={[12.4, 3.6]} />
          <meshBasicMaterial
            map={sunbeamTex}
            color={pal.beamColor}
            transparent
            opacity={pal.beamOpacity * 1.45}
            depthWrite={false}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}

      {/* Soft warm window sunlight pools with gentle cloud drift */}
      <group ref={sunPoolGroupRef}>
        {[-2.4, 0.9, 4.2, 7.2].map((pz) => (
          <mesh
            key={`pool-${pz}`}
            position={[3.1, 0.024, pz]}
            rotation={[-Math.PI / 2, 0, -0.24]}
          >
            <planeGeometry args={[10.5, 3.2]} />
            <meshBasicMaterial
              map={sunPoolTex}
              color={pal.beamColor}
              transparent
              opacity={lighting === 'night' ? 0 : 0.26}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        ))}
      </group>

      {/* ---------------- Hanging Frosted Globe Pendants (pivoted at ceiling y = 11.4) ---------------- */}
      <group ref={pendantsRef}>
      {[
        [3.6, 5.3, -1.6, 0.42],
        [4.5, 6.2, -0.1, 0.34],
        [2.7, 6.0, -3.2, 0.36],
        [4.1, 4.8, 1.6, 0.46],
        [3.2, 7.0, -1.2, 0.3],
      ].map(([px, py, pz, r], idx) => {
        const drop = 11.4 - py;
        return (
          <group key={idx} position={[px, 11.4, pz]}>
            <mesh position={[0, -drop / 2, 0]}>
              <cylinderGeometry args={[0.015, 0.015, drop, 6]} />
              <meshStandardMaterial color="#27292E" roughness={0.48} metalness={0.65} />
            </mesh>
            <mesh position={[0, -drop, 0]}>
              <sphereGeometry args={[r, 24, 24]} />
              <meshStandardMaterial
                color="#FFFFFF"
                emissive={pal.globeEmissive}
                emissiveIntensity={pal.globeIntensity}
                roughness={0.22}
              />
            </mesh>
          </group>
        );
      })}
      </group>
      {/* ---------------- Foreground Lounge Island ---------------- */}
      <mesh position={[2.2, 0.018, 1.8]} receiveShadow>
        <cylinderGeometry args={[3.15, 3.15, 0.036, 48]} />
        <meshStandardMaterial map={rugTex} roughness={0.96} />
      </mesh>
      <DetailedCurvedSofa position={[3.6, 0, 1.8]} rotationY={Math.PI * 0.56} />
      {/* Fluted oak drum coffee table with Carrara marble top & styling props */}
      <mesh position={[1.95, 0.22, 2.0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.56, 0.56, 0.42, 28]} />
        <meshStandardMaterial color={pal.darkWood} roughness={0.66} />
      </mesh>
      <mesh position={[1.95, 0.45, 2.0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.92, 0.92, 0.06, 36]} />
        <meshStandardMaterial map={marbleTex} roughness={0.18} metalness={0.05} />
      </mesh>
      <mesh position={[1.76, 0.54, 1.86]} castShadow>
        <cylinderGeometry args={[0.1, 0.08, 0.12, 14]} />
        <meshStandardMaterial color="#F1EFEA" roughness={0.68} />
      </mesh>
      <mesh position={[2.16, 0.52, 2.1]} castShadow>
        <cylinderGeometry args={[0.055, 0.05, 0.08, 12]} />
        <meshStandardMaterial color="#F4F2ED" roughness={0.5} />
      </mesh>
      <mesh position={[2.0, 0.5, 1.72]} rotation={[0, -0.35, 0]} castShadow>
        <boxGeometry args={[0.32, 0.04, 0.24]} />
        <meshStandardMaterial color="#2D2A26" roughness={0.75} />
      </mesh>
      <DetailedArmchair position={[0.15, 0, 0.7]} rotationY={0.75} />
      <mesh
        position={[2.65, 0.22, 3.6]}
        castShadow
        receiveShadow
        onPointerOver={(e) => {
          e.stopPropagation();
          seatContextValue.setSeatHover('Ottoman');
        }}
        onPointerOut={() => seatContextValue.setSeatHover(null)}
        onClick={(e) => {
          e.stopPropagation();
          seatContextValue.sitOnObject(e.eventObject, -1, 'Ottoman', 0.92);
        }}
      >
        <cylinderGeometry args={[0.52, 0.52, 0.4, 28]} />
        <meshStandardMaterial color={hoveredSeatLabel === 'Ottoman' ? '#FFFFFF' : '#F1ECE2'} roughness={0.94} />
      </mesh>
      <mesh position={[2.65, 0.03, 3.6]}>
        <cylinderGeometry args={[0.49, 0.49, 0.05, 28]} />
        <meshStandardMaterial color={pal.darkWood} roughness={0.7} />
      </mesh>

      {/* Rear Lounge Island */}
      <mesh position={[0.6, 0.018, -5.8]} receiveShadow>
        <cylinderGeometry args={[2.3, 2.3, 0.036, 40]} />
        <meshStandardMaterial map={rugTex} roughness={0.96} />
      </mesh>
      <DetailedCurvedSofa position={[0.6, 0, -7.1]} rotationY={Math.PI} scale={0.72} />
      <mesh position={[0.6, 0.36, -5.6]} castShadow>
        <cylinderGeometry args={[0.68, 0.68, 0.06, 28]} />
        <meshStandardMaterial map={marbleTex} roughness={0.18} />
      </mesh>

      {/* Right Tufted Leather Bench + Marble Side Table (sittable!) */}
      <group position={[5.6, 0, 5.2]}>
        <mesh position={[0, 0.24, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.05, 0.24, 3.6]} />
          <meshStandardMaterial map={woodTex} roughness={0.62} />
        </mesh>
        {[-1.3, -0.45, 0.45, 1.3].map((bz) => (
          <group
            key={bz}
            position={[0, 0.44, bz]}
            onPointerOver={(e) => {
              e.stopPropagation();
              seatContextValue.setSeatHover('Leather Bench');
            }}
            onPointerOut={() => seatContextValue.setSeatHover(null)}
            onClick={(e) => {
              e.stopPropagation();
              seatContextValue.sitOnObject(e.eventObject, -1, 'Leather Bench', 0.98);
            }}
          >
            <mesh position={[-0.24, 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.46, 0.18, 0.78]} />
              <meshStandardMaterial color={hoveredSeatLabel === 'Leather Bench' ? '#D6A47A' : '#B8875E'} roughness={0.48} />
            </mesh>
            <mesh position={[0.24, 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.46, 0.18, 0.78]} />
              <meshStandardMaterial color={hoveredSeatLabel === 'Leather Bench' ? '#D6A47A' : '#B8875E'} roughness={0.48} />
            </mesh>
          </group>
        ))}
      </group>
      <mesh position={[4.25, 0.54, 5.4]} castShadow>
        <cylinderGeometry args={[0.38, 0.38, 0.04, 24]} />
        <meshStandardMaterial map={marbleTex} roughness={0.18} />
      </mesh>
      <mesh position={[4.25, 0.27, 5.4]}>
        <cylinderGeometry args={[0.03, 0.03, 0.52, 10]} />
        <meshStandardMaterial color="#26282E" roughness={0.45} metalness={0.7} />
      </mesh>

      {/* Foreground Reception Desk + Laptop + Globe Lamp + Chair */}
      <mesh position={[-5.2, 0.52, 5.6]} castShadow receiveShadow>
        <boxGeometry args={[1.3, 1.04, 3.4]} />
        <meshStandardMaterial color={pal.wall} roughness={0.78} />
      </mesh>
      <mesh position={[-5.2, 1.06, 5.6]} castShadow receiveShadow>
        <boxGeometry args={[1.36, 0.05, 3.48]} />
        <meshStandardMaterial map={marbleTex} roughness={0.18} />
      </mesh>
      <mesh position={[-4.54, 0.04, 5.6]}>
        <boxGeometry args={[0.06, 0.06, 3.4]} />
        <meshBasicMaterial color={pal.globeEmissive} />
      </mesh>
      <mesh position={[-5.25, 1.1, 6.0]} rotation={[0, 0.24, 0]}>
        <boxGeometry args={[0.32, 0.02, 0.24]} />
        <meshStandardMaterial color="#222429" roughness={0.4} metalness={0.7} />
      </mesh>
      <mesh position={[-5.36, 1.2, 5.96]} rotation={[0, 0.24, 0.22]}>
        <boxGeometry args={[0.32, 0.22, 0.015]} />
        <meshStandardMaterial color="#222429" roughness={0.3} metalness={0.6} />
      </mesh>
      <DetailedArmchair position={[-6.45, 0, 5.5]} rotationY={Math.PI / 2 - 0.15} scale={0.9} />
      <mesh position={[-4.9, 1.22, 4.95]} castShadow>
        <cylinderGeometry args={[0.085, 0.105, 0.28, 16]} />
        <meshStandardMaterial color="#24262B" roughness={0.42} metalness={0.7} />
      </mesh>
      <mesh
        position={[-4.9, 1.54, 4.95]}
        onClick={(e) => {
          e.stopPropagation();
          setDeskLampOn((v) => !v);
        }}
        onPointerOver={(e) => { e.stopPropagation(); setHoveredTarget('lamp'); }}
        onPointerOut={() => setHoveredTarget(null)}
      >
        <sphereGeometry args={[lampHovered ? 0.235 : 0.22, 22, 22]} />
        <meshStandardMaterial
          color="#FFFFFF"
          emissive={lampHovered ? '#FFD89A' : pal.globeEmissive}
          emissiveIntensity={lampHovered ? 1.85 : deskLampOn ? pal.globeIntensity * 1.35 : 0.08}
          roughness={0.2}
        />
      </mesh>
      {deskLampOn && (
        <pointLight
          position={[-4.9, 1.72, 4.95]}
          color="#FFE1B0"
          intensity={lighting === 'night' ? 8 : 3.2}
          distance={7}
          decay={2}
        />
      )}

      {/* Freestanding Accent Plants (varied species across the atrium) */}
      <OliveTree position={[-5.4, 0, 0.1]} scale={1.12} potColor="#E6E0D6" />
      <FiddleLeafFig position={[-3.2, 0, -8.2]} scale={1.08} potColor="#C8C1B5" />
      <MonsteraPlant position={[4.5, 0, -6.5]} scale={1.12} potColor="#B87252" />

      {/* ---------------- Interactive Mac Studio Display on Pedestal Desk ---------------- */}
      <group position={[-1.35, 0, -2.0]} rotation={[0, 0.28, 0]}>
        {/* Sculptural oak & marble pedestal table */}
        <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.1, 0.88, 1.1]} />
          <meshStandardMaterial color="#EFECE6" roughness={0.82} />
        </mesh>
        <mesh position={[0, 0.9, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.22, 0.06, 1.2]} />
          <meshStandardMaterial map={marbleTex} roughness={0.18} />
        </mesh>
        <mesh position={[0, 0.03, 0]}>
          <boxGeometry args={[1.96, 0.06, 0.98]} />
          <meshStandardMaterial color={pal.darkWood} roughness={0.68} />
        </mesh>

        {/* Sleek Aluminum Mac Display (click to open Dashboard) */}
        <group
          position={[0, 0.93, -0.02]}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHoveredTarget('dashboard');
          }}
          onPointerOut={() => setHoveredTarget(null)}
          onClick={(e) => {
            e.stopPropagation();
            onOpenBoard();
          }}
        >
          {/* Minimal silver foot plate */}
          <mesh position={[0, 0.012, -0.06]} castShadow receiveShadow>
            <boxGeometry args={[0.42, 0.02, 0.3]} />
            <meshStandardMaterial color="#D4D6DA" roughness={0.22} metalness={0.88} />
          </mesh>
          {/* Slim angled aluminum stand neck */}
          <mesh position={[0, 0.24, -0.14]} rotation={[0.16, 0, 0]} castShadow>
            <boxGeometry args={[0.24, 0.48, 0.026]} />
            <meshStandardMaterial color="#CFD2D7" roughness={0.24} metalness={0.88} />
          </mesh>

          {/* Elevated Mac Screen housing (brushed silver aluminum chassis + black glass front) */}
          <group position={[0, 0.72, -0.08]} rotation={[-0.06, 0, 0]}>
            {/* Silver aluminum back & side chassis */}
            <mesh castShadow receiveShadow>
              <boxGeometry args={[1.48, 0.94, 0.044]} />
              <meshStandardMaterial
                color={boardHovered ? '#E5E7EE' : '#D5D7DC'}
                roughness={0.24}
                metalness={0.86}
              />
            </mesh>
            {/* Subtle signature chin / front edge bezel */}
            <mesh position={[0, 0, 0.02]}>
              <boxGeometry args={[1.45, 0.91, 0.01]} />
              <meshStandardMaterial color="#141518" roughness={0.18} metalness={0.35} />
            </mesh>
            {/* Hover accent halo */}
            {boardHovered && (
              <mesh position={[0, 0, -0.012]}>
                <boxGeometry args={[1.54, 1.0, 0.02]} />
                <meshBasicMaterial color="#6366F1" />
              </mesh>
            )}
            {/* Subtle camera notch dot */}
            <mesh position={[0, 0.432, 0.027]}>
              <circleGeometry args={[0.008, 12]} />
              <meshBasicMaterial color="#3F424A" />
            </mesh>
            {/* Live Dotted Dashboard display panel */}
            <mesh position={[0, -0.005, 0.027]}>
              <planeGeometry args={[1.38, 0.84]} />
              <meshBasicMaterial map={boardTex} toneMapped={false} />
            </mesh>
          </group>

          {/* Slim silver Magic Keyboard */}
          <group position={[-0.08, 0.014, 0.3]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[0.68, 0.016, 0.22]} />
              <meshStandardMaterial color="#DCDEE2" roughness={0.3} metalness={0.78} />
            </mesh>
            <mesh position={[0, 0.009, 0]}>
              <boxGeometry args={[0.64, 0.004, 0.18]} />
              <meshStandardMaterial color="#F4F5F7" roughness={0.5} />
            </mesh>
          </group>
          {/* Minimalist Magic Mouse */}
          <mesh position={[0.42, 0.014, 0.3]} scale={[1, 0.55, 1.65]} castShadow>
            <sphereGeometry args={[0.048, 16, 12]} />
            <meshStandardMaterial color="#EAECEF" roughness={0.22} metalness={0.25} />
          </mesh>
        </group>

        {/* Small coffee mug beside Mac display */}
        <mesh position={[0.84, 0.99, 0.22]} castShadow>
          <cylinderGeometry args={[0.055, 0.05, 0.11, 14]} />
          <meshStandardMaterial color="#F5F3EE" roughness={0.45} />
        </mesh>
      </group>

      {/* ---------------- Scattered Layered Ground Smoke (DAYLIGHT ONLY) ---------------- */}
      {lighting === 'daylight' && (
        <group ref={mistRef}>
          <mesh position={[0, 0.08, 2]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[40, 40, 1, 1]} />
            <shaderMaterial
              ref={smokeMatARef}
              vertexShader={DAYLIGHT_SMOKE_VERT}
              fragmentShader={DAYLIGHT_SMOKE_FRAG}
              uniforms={smokeUniformsA}
              transparent
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, 0.24, 2]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[38, 38, 1, 1]} />
            <shaderMaterial
              ref={smokeMatBRef}
              vertexShader={DAYLIGHT_SMOKE_VERT}
              fragmentShader={DAYLIGHT_SMOKE_FRAG}
              uniforms={smokeUniformsB}
              transparent
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, 0.44, 2]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[36, 36, 1, 1]} />
            <shaderMaterial
              ref={smokeMatCRef}
              vertexShader={DAYLIGHT_SMOKE_VERT}
              fragmentShader={DAYLIGHT_SMOKE_FRAG}
              uniforms={smokeUniformsC}
              transparent
              depthWrite={false}
            />
          </mesh>
        </group>
      )}

      {/* ---------------- Floating Soft Round Sunlight Dust Motes ---------------- */}
      <points ref={dustRef} geometry={dustGeo}>
        <pointsMaterial
          map={dustTex}
          color="#FFF7E2"
          size={0.11}
          transparent
          opacity={lighting === 'night' ? 0.14 : 0.42}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </SeatContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Error Boundary Fallback
// ---------------------------------------------------------------------------
class CanvasErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  componentDidCatch(err: Error, info: ErrorInfo) {
    console.error('[StudioGame3D] ErrorBoundary caught:', err, info);
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

// ---------------------------------------------------------------------------
// Exported Lazy-Loaded Component
// ---------------------------------------------------------------------------
export default function StudioGame3D({
  lighting,
  sunHour = 10.5,
  projectTitle,
  version,
  isApproved,
  openPins,
  active,
  transitionState,
  onOpenBoard,
  tourStep = null,
}: StudioGame3DProps) {
  const [webglFailed, setWebglFailed] = useState(false);
  const [fps, setFps] = useState<number | null>(null);
  const [labelPos, setLabelPos] = useState({ x: 42, y: 42, visible: true });
  const [activeRoom, setActiveRoom] = useState<'atrium' | 'conference' | 'workroom'>('atrium');
  const [seatedLabel, setSeatedLabel] = useState<string | null>(null);
  const [openBook, setOpenBook] = useState<StudioBook | null>(null);
  const [bookPage, setBookPage] = useState(0);
  const [hoverHint, setHoverHint] = useState<{
    target: InteractiveTarget;
    lampOn: boolean;
    seatLabel?: string | null;
  }>({
    target: null,
    lampOn: true,
    seatLabel: null,
  });

  const handleHoverChange = useCallback(
    (target: InteractiveTarget, lampOn: boolean, seatLabel?: string | null) => {
      setHoverHint({ target, lampOn, seatLabel });
    },
    [],
  );

  const handleOpenBook = useCallback((book: StudioBook) => {
    setOpenBook(book);
    setBookPage(0);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (openBook) {
        if (e.key === 'Escape') {
          setOpenBook(null);
        } else if (e.key === 'ArrowRight') {
          setBookPage((p) => Math.min(openBook.pages.length - 1, p + 1));
        } else if (e.key === 'ArrowLeft') {
          setBookPage((p) => Math.max(0, p - 1));
        }
        return;
      }
      if (e.key === 'Escape') {
        if (seatedLabel) {
          setSeatedLabel(null);
        } else if (activeRoom !== 'atrium') {
          setActiveRoom('atrium');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeRoom, seatedLabel, openBook]);

  const handleLabelPos = useCallback(
    (pos: { x: number; y: number; visible: boolean }) => setLabelPos(pos),
    [],
  );

  const fallback = (
    <div
      className={`relative flex h-screen w-full flex-col items-center justify-center gap-4 px-6 text-center ${
        lighting === 'night'
          ? 'bg-[#0A0A0B] text-[#F4F4F5]'
          : 'bg-[#E7EEF3] text-[#18181B]'
      }`}
    >
      <div className="grid h-10 w-10 grid-cols-2 gap-1 rounded-xl border border-[#2C2C36] bg-[#18181D] p-2.5">
        <span className="rounded-full bg-[#F4F4F5]" />
        <span className="rounded-full bg-[#6366F1]" />
        <span className="rounded-full bg-[#71717A]" />
        <span className="rounded-full bg-[#F4F4F5]" />
      </div>
      <div>
        <h2 className="text-base font-semibold tracking-tight">3D studio paused</h2>
        <p className="mt-1 text-xs opacity-70">
          Your browser reset the WebGL context. Reload the studio or jump straight to your dashboard.
        </p>
      </div>
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => setWebglFailed(false)}
          className="rounded-full border border-[#2C2C36] bg-white/90 px-4 py-2 text-xs font-medium text-[#18181B] shadow-sm hover:bg-white"
        >
          Reload 3D view
        </button>
        <button
          type="button"
          onClick={onOpenBoard}
          className="rounded-full bg-[#4F46E5] px-5 py-2 text-xs font-medium text-white shadow-md hover:bg-[#4338CA]"
        >
          Open dashboard
        </button>
      </div>
    </div>
  );

  return (
    <div
      className="relative h-screen w-full overflow-hidden bg-[#E7EEF3] select-none"
      data-fps={fps ?? ''}
    >
      {webglFailed ? (
        fallback
      ) : (
        <CanvasErrorBoundary fallback={fallback}>
          <Canvas
            shadows="percentage"
            dpr={[1, 1.5]}
            frameloop={active ? 'always' : 'demand'}
            camera={{ position: DEFAULT_CAM_POS, fov: 42, near: 0.1, far: 120 }}
            gl={{
              antialias: true,
              powerPreference: 'high-performance',
              toneMapping: THREE.ACESFilmicToneMapping,
            }}
            onCreated={({ gl }) => {
              gl.domElement.addEventListener('webglcontextlost', (e) => {
                e.preventDefault();
                setWebglFailed(true);
              });
              gl.domElement.addEventListener('webglcontextrestored', () => {
                setWebglFailed(false);
              });
            }}
          >
            <StudioWorld
              lighting={lighting}
              sunHour={sunHour}
              projectTitle={projectTitle}
              version={version}
              isApproved={isApproved}
              openPins={openPins}
              transitionState={transitionState}
              activeRoom={activeRoom}
              seatedLabel={seatedLabel}
              onSitChange={setSeatedLabel}
              onRoomChange={(room) => {
                setSeatedLabel(null);
                setActiveRoom(room);
              }}
              onOpenBook={handleOpenBook}
              onHoverChange={handleHoverChange}
              onOpenBoard={onOpenBoard}
              onLabelPos={handleLabelPos}
              onFpsSample={setFps}
              tourStep={tourStep}
            />
          </Canvas>
        </CanvasErrorBoundary>
      )}

      {/* Contextual interactive hover badge (shows exact action before clicking) */}
      {active && transitionState === 'idle' && !webglFailed && hoverHint.target && (
        <div
          role="status"
          className={`pointer-events-none fixed left-1/2 z-30 -translate-x-1/2 inline-flex items-center gap-2 rounded-full border border-black/15 bg-white/95 px-4 py-1.5 text-xs font-medium text-[#18181B] shadow-lg backdrop-blur-md transition-opacity ${
            activeRoom !== 'atrium' || seatedLabel ? 'bottom-16' : 'bottom-6'
          }`}
        >
          <span className="h-2 w-2 rounded-full bg-[#4F46E5]" aria-hidden="true" />
          <span>
            {hoverHint.target === 'dashboard'
              ? 'Click to open Dashboard'
              : hoverHint.target === 'lamp'
              ? hoverHint.lampOn
                ? 'Click to turn off desk lamp'
                : 'Click to turn on desk lamp'
              : hoverHint.target === 'seat'
              ? `Click to sit · ${hoverHint.seatLabel ?? 'Seat'}`
              : hoverHint.target === 'book'
              ? `Click to pick up & read · "${hoverHint.seatLabel ?? 'Book'}"`
              : hoverHint.target === 'conference'
              ? activeRoom === 'conference'
                ? 'Click to close & exit Conference Room'
                : 'Click doors to enter Conference Room'
              : activeRoom === 'workroom'
              ? 'Click to close & exit Design Workroom'
              : 'Click doors to enter Design Workroom'}
          </span>
        </div>
      )}

      {/* Stand up pill when seated anywhere in the studio */}
      {active && transitionState === 'idle' && !webglFailed && seatedLabel && (
        <button
          type="button"
          onClick={() => setSeatedLabel(null)}
          className="fixed bottom-6 left-1/2 z-30 -translate-x-1/2 inline-flex items-center gap-2 rounded-full border border-black/15 bg-white/90 px-4 py-2 text-xs font-medium text-[#18181B] shadow-lg backdrop-blur-md transition hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
        >
          <span>←</span>
          <span>Stand up from {seatedLabel}</span>
          <span className="font-mono text-[10px] text-[#71717A]">Esc</span>
        </button>
      )}

      {/* Exit Room pill when inside Conference Room or Design Workroom (and standing) */}
      {active && transitionState === 'idle' && !webglFailed && !seatedLabel && activeRoom !== 'atrium' && (
        <button
          type="button"
          onClick={() => setActiveRoom('atrium')}
          className="fixed bottom-6 left-1/2 z-30 -translate-x-1/2 inline-flex items-center gap-2 rounded-full border border-black/15 bg-white/90 px-4 py-2 text-xs font-medium text-[#18181B] shadow-lg backdrop-blur-md transition hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
        >
          <span>←</span>
          <span>
            Exit {activeRoom === 'conference' ? 'Conference Room' : 'Design Workroom'}
          </span>
          <span className="font-mono text-[10px] text-[#71717A]">Esc</span>
        </button>
      )}

      {/* Open Hardcover Book Reader Modal (triggered by clicking any library book) */}
      {openBook && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={openBook.title}
          onClick={() => setOpenBook(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-6 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative grid w-full max-w-3xl grid-cols-1 overflow-hidden rounded-2xl border border-[#2C2A27]/20 bg-[#F7F3EB] text-[#1C1B19] shadow-2xl md:grid-cols-2"
          >
            {/* Left page: Book cover / chapter title */}
            <div
              className="flex flex-col justify-between p-8"
              style={{
                backgroundColor: openBook.coverColor,
                color: openBook.darkText ? '#1C1B19' : '#F5F2EB',
              }}
            >
              <div className="flex items-center justify-between">
                <span
                  className="font-mono text-[10px] font-semibold tracking-[0.2em]"
                  style={{ color: openBook.accentColor }}
                >
                  {openBook.category}
                </span>
                <span className="font-mono text-[10px] opacity-70">
                  {bookPage + 1} / {openBook.pages.length}
                </span>
              </div>
              <div className="my-10 space-y-3">
                <div
                  className="h-0.5 w-12"
                  style={{ backgroundColor: openBook.accentColor }}
                />
                <h2 className="font-serif text-3xl font-medium leading-tight tracking-tight">
                  {openBook.title}
                </h2>
                <p className="text-xs opacity-75">by {openBook.author}</p>
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono opacity-70">
                <span>DOTTED STUDIO LIBRARY</span>
                <span>← / → to flip</span>
              </div>
            </div>

            {/* Right page: Readable archival paper page */}
            <div className="flex flex-col justify-between p-8 bg-[#F7F3EB] md:border-l md:border-black/10">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#7A7265]">
                    {openBook.pages[bookPage]?.heading}
                  </p>
                  <button
                    type="button"
                    aria-label="Close book"
                    onClick={() => setOpenBook(null)}
                    className="rounded-full px-2 py-0.5 text-xs text-[#6B655B] hover:bg-black/5 hover:text-[#1C1B19]"
                  >
                    ✕
                  </button>
                </div>
                <div className="space-y-3 font-serif text-[14.5px] leading-[1.72] text-[#2A2824]">
                  {(openBook.pages[bookPage]?.body ?? '').split('\n\n').map((para, idx) => (
                    <p key={idx}>{para}</p>
                  ))}
                </div>
              </div>

              <div className="mt-8 flex items-center justify-between border-t border-black/10 pt-4">
                <button
                  type="button"
                  disabled={bookPage === 0}
                  onClick={() => setBookPage((p) => Math.max(0, p - 1))}
                  className="rounded-lg border border-black/15 px-3 py-1.5 text-xs font-medium text-[#2A2824] transition hover:bg-black/5 disabled:opacity-35"
                >
                  ← Previous
                </button>
                <button
                  type="button"
                  onClick={() => setOpenBook(null)}
                  className="text-[11px] font-medium text-[#6B655B] hover:text-[#1C1B19]"
                >
                  Put back on shelf
                </button>
                <button
                  type="button"
                  disabled={bookPage === openBook.pages.length - 1}
                  onClick={() => setBookPage((p) => Math.min(openBook.pages.length - 1, p + 1))}
                  className="rounded-lg bg-[#1C1B19] px-3 py-1.5 text-xs font-medium text-[#F5F2EB] transition hover:bg-[#32302C] disabled:opacity-35"
                >
                  Next →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Single "Open dashboard" label hovering cleanly above the Mac screen */}
      {active && transitionState === 'idle' && !webglFailed && activeRoom === 'atrium' && labelPos.visible && (
        <button
          type="button"
          onClick={onOpenBoard}
          style={{ left: `${labelPos.x}%`, top: `${labelPos.y}%` }}
          className="absolute z-20 -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 rounded-full border border-black/15 bg-white/90 px-3.5 py-1.5 text-xs font-medium text-[#18181B] shadow-md backdrop-blur-md transition hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[#4F46E5]" aria-hidden="true" />
          Open dashboard
        </button>
      )}
    </div>
  );
}
