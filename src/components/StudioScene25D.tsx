import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

export type LightingMode = 'daylight' | 'warm' | 'neutral';

export interface StudioScene25DProps {
  lighting: LightingMode;
  projectTitle: string;
  version: string;
  isApproved: boolean;
  openPins: number;
  active: boolean; // false while flat working board is fully open (pauses render loop)
  transitionState: 'idle' | 'opening' | 'open' | 'closing';
  onOpenBoard: () => void;
}

// ---------------------------------------------------------------------------
// Exact 4-corner screen quad measured in public/studio/plate.png (1344 x 756)
// WebGL plate UV origin is bottom-left (u: 0->1 left-to-right, v: 0->1 bottom-to-top).
// ---------------------------------------------------------------------------
const SCREEN_QUAD = {
  tl: { x: 0.3772, y: 0.5079 },
  tr: { x: 0.4531, y: 0.5357 },
  br: { x: 0.4539, y: 0.3558 },
  bl: { x: 0.3802, y: 0.3201 },
};

const BOARD_CENTER_UV = {
  x: (SCREEN_QUAD.tl.x + SCREEN_QUAD.tr.x + SCREEN_QUAD.br.x + SCREEN_QUAD.bl.x) * 0.25,
  y: (SCREEN_QUAD.tl.y + SCREEN_QUAD.tr.y + SCREEN_QUAD.br.y + SCREEN_QUAD.bl.y) * 0.25,
};

const BOARD_LABEL_UV = {
  x: (SCREEN_QUAD.tl.x + SCREEN_QUAD.tr.x) * 0.5,
  y: Math.max(SCREEN_QUAD.tl.y, SCREEN_QUAD.tr.y) + 0.036,
};

// ---------------------------------------------------------------------------
// Exact Projective Homography: maps unit square (0..1)^2 -> quad, then inverts
// so the fragment shader maps plateUv -> thumbnailUv with zero drift.
// ---------------------------------------------------------------------------
function computeInverseHomographyMat3(quad: typeof SCREEN_QUAD): THREE.Matrix3 {
  const { bl, br, tr, tl } = quad;
  // Unit square corners: (0,0)->bl, (1,0)->br, (1,1)->tr, (0,1)->tl
  const dx1 = br.x - tr.x;
  const dx2 = tl.x - tr.x;
  const dx3 = bl.x - br.x + tr.x - tl.x;
  const dy1 = br.y - tr.y;
  const dy2 = tl.y - tr.y;
  const dy3 = bl.y - br.y + tr.y - tl.y;

  const denom = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / denom;
  const h = (dx1 * dy3 - dx3 * dy1) / denom;

  const a = br.x - bl.x + g * br.x;
  const b = tl.x - bl.x + h * tl.x;
  const c = bl.x;
  const d = br.y - bl.y + g * br.y;
  const e = tl.y - bl.y + h * tl.y;
  const f = bl.y;

  // Forward matrix H maps (u,v,1) -> (x*w, y*w, w)
  const forward = new THREE.Matrix3().set(
    a, b, c,
    d, e, f,
    g, h, 1,
  );
  return forward.clone().invert();
}

function isPointInQuad(
  p: { x: number; y: number },
  q: typeof SCREEN_QUAD,
): boolean {
  const pts = [q.bl, q.br, q.tr, q.tl];
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (cross !== 0) {
      const s = Math.sign(cross);
      if (sign === 0) sign = s;
      else if (s !== sign) return false;
    }
  }
  return true;
}

function plateUvToScreenUv(
  plateUv: { x: number; y: number },
  viewportAspect: number,
  imageAspect: number,
  zoom: number,
  panX: number,
  panY: number,
): { x: number; y: number } {
  const rx = viewportAspect > imageAspect ? 1.0 : viewportAspect / imageAspect;
  const ry = viewportAspect > imageAspect ? imageAspect / viewportAspect : 1.0;
  return {
    x: ((plateUv.x - 0.5 - panX) * zoom) / rx + 0.5,
    y: ((plateUv.y - 0.5 - panY) * zoom) / ry + 0.5,
  };
}

function screenUvToPlateUv(
  screenUv: { x: number; y: number },
  viewportAspect: number,
  imageAspect: number,
  zoom: number,
  panX: number,
  panY: number,
): { x: number; y: number } {
  const rx = viewportAspect > imageAspect ? 1.0 : viewportAspect / imageAspect;
  const ry = viewportAspect > imageAspect ? imageAspect / viewportAspect : 1.0;
  return {
    x: ((screenUv.x - 0.5) * rx) / zoom + 0.5 + panX,
    y: ((screenUv.y - 0.5) * ry) / zoom + 0.5 + panY,
  };
}

function clampPanToCover(
  panX: number,
  panY: number,
  zoom: number,
  viewportAspect: number,
  imageAspect: number,
): { panX: number; panY: number } {
  const rx = viewportAspect > imageAspect ? 1.0 : viewportAspect / imageAspect;
  const ry = viewportAspect > imageAspect ? imageAspect / viewportAspect : 1.0;
  const maxPanX = Math.max(0, (1 - rx / Math.max(1, zoom)) * 0.5);
  const maxPanY = Math.max(0, (1 - ry / Math.max(1, zoom)) * 0.5);
  return {
    panX: Math.max(-maxPanX, Math.min(maxPanX, panX)),
    panY: Math.max(-maxPanY, Math.min(maxPanY, panY)),
  };
}

// ---------------------------------------------------------------------------
// Live Portrait Thumbnail Texture (matches tall rectangular board aspect ~0.73)
// ---------------------------------------------------------------------------
function createBoardThumbnailTexture(
  projectTitle: string,
  version: string,
  isApproved: boolean,
  openPins: number,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 720;
  c.height = 980;
  const ctx = c.getContext('2d')!;

  // Matte board backing
  ctx.fillStyle = '#121216';
  ctx.fillRect(0, 0, c.width, c.height);

  // Header strip
  ctx.fillStyle = '#18181F';
  ctx.fillRect(0, 0, c.width, 86);
  ctx.fillStyle = '#272732';
  ctx.fillRect(0, 85, c.width, 2);

  ctx.fillStyle = '#A5B4FC';
  ctx.font = '700 26px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(version, 34, 53);

  const shortTitle = projectTitle.length > 22 ? `${projectTitle.slice(0, 20)}…` : projectTitle;
  ctx.fillStyle = '#F4F4F5';
  ctx.font = '600 24px Inter, system-ui, sans-serif';
  ctx.fillText(shortTitle, 88, 52);

  ctx.fillStyle = isApproved ? '#10B981' : '#F59E0B';
  ctx.font = '600 20px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(isApproved ? 'LOCKED' : `${openPins} PINS`, c.width - 30, 52);
  ctx.textAlign = 'left';

  // 3 Stacked crisp mini-artboards matching portrait screen
  const layers = [
    { label: 'HERO', bg: '#F5F2EB', fg: '#1C1B19', headline: 'Quiet rituals', badge: '#F59E0B', num: '1' },
    { label: 'CARDS', bg: '#EFECE5', fg: '#1C1B19', headline: 'Three blends', badge: '#10B981', num: '✓' },
    { label: 'FOOTER', bg: '#1E1D1B', fg: '#EAE6DE', headline: 'Solstice', badge: '#EF4444', num: '4' },
  ];

  const padX = 36;
  const cardW = c.width - padX * 2;
  const cardH = 248;
  layers.forEach((layer, i) => {
    const y = 118 + i * (cardH + 34);
    ctx.fillStyle = layer.bg;
    ctx.fillRect(padX, y, cardW, cardH);

    ctx.fillStyle = layer.fg;
    ctx.font = '600 32px Inter, system-ui, sans-serif';
    ctx.fillText(layer.headline, padX + 28, y + 60);

    if (i === 0) {
      ctx.fillStyle = '#8A7F6E';
      ctx.fillRect(padX + 28, y + 86, 260, 12);
      ctx.fillRect(padX + 28, y + 110, 190, 12);
      ctx.fillStyle = '#1C1B19';
      ctx.fillRect(padX + 28, y + 148, 146, 40);
      ctx.fillStyle = '#CFC4B2';
      ctx.fillRect(padX + 380, y + 78, 236, 140);
    } else if (i === 1) {
      for (let b = 0; b < 3; b++) {
        ctx.fillStyle = b === 1 ? '#1C1B19' : '#FAF8F4';
        ctx.fillRect(padX + 28 + b * 198, y + 86, 180, 134);
        ctx.fillStyle = b === 1 ? '#C8A97E' : '#DFD7C8';
        ctx.fillRect(padX + 46 + b * 198, y + 104, 144, 58);
      }
    } else {
      ctx.fillStyle = '#A29B8E';
      ctx.fillRect(padX + 28, y + 88, 220, 12);
      ctx.fillStyle = '#3A3732';
      ctx.fillRect(padX + 28, y + 140, cardW - 56, 2);
      ctx.fillRect(padX + 28, y + 196, cardW - 56, 2);
      ctx.fillStyle = '#EAE6DE';
      ctx.fillRect(padX + cardW - 150, y + 152, 122, 34);
    }

    // Status pin dot
    ctx.fillStyle = isApproved ? '#10B981' : layer.badge;
    ctx.beginPath();
    ctx.arc(padX + cardW - 42, y + 46, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = !isApproved && layer.badge === '#EF4444' ? '#FFFFFF' : '#0A0A0B';
    ctx.font = '700 20px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(isApproved ? '✓' : layer.num, padX + cardW - 42, y + 53);
    ctx.textAlign = 'left';

    // Layer label footer
    ctx.fillStyle = '#A1A1AA';
    ctx.font = '600 18px ui-monospace, monospace';
    ctx.fillText(layer.label, padX, y + cardH + 22);
  });

  if (isApproved) {
    ctx.save();
    ctx.translate(c.width * 0.5, c.height - 96);
    ctx.rotate(-0.06);
    ctx.fillStyle = 'rgba(10, 10, 11, 0.94)';
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 6;
    ctx.fillRect(-210, -40, 420, 80);
    ctx.strokeRect(-210, -40, 420, 80);
    ctx.fillStyle = '#10B981';
    ctx.font = '700 28px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LOCKED · #AP-9842F', 0, 10);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  // Keep NoColorSpace so raw sRGB bytes pass straight through shader with zero double-encoding
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Single-Pass Shader: True sRGB Plate + Exact 4-Corner Board Mapping + No Smear
// ---------------------------------------------------------------------------
const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D uPlate;
  uniform sampler2D uBoardThumb;
  uniform mat3 uInvHomography;
  uniform vec2 uPan;
  uniform float uZoom;
  uniform float uViewportAspect;
  uniform float uImageAspect;
  uniform float uLightingMode; // 0 = daylight (ZERO filter), 1 = warm, 2 = neutral

  vec2 computeCoverUv(vec2 uv) {
    vec2 ratio = vec2(1.0);
    if (uViewportAspect > uImageAspect) {
      ratio.y = uImageAspect / uViewportAspect;
    } else {
      ratio.x = uViewportAspect / uImageAspect;
    }
    return (uv - 0.5) * ratio / uZoom + 0.5 + uPan;
  }

  void main() {
    vec2 plateUv = computeCoverUv(vUv);
    // True untouched sRGB plate sample (depth displacement OFF, zero edge smearing)
    vec3 color = texture2D(uPlate, plateUv).rgb;

    // Room-only lighting grade: Daylight (0) applies ZERO filter!
    if (uLightingMode > 0.5 && uLightingMode < 1.5) {
      // Warm Evening: gentle golden evening grade
      color *= vec3(1.0, 0.91, 0.80) * 0.92;
    } else if (uLightingMode >= 1.5) {
      // Neutral Print: even slightly desaturated mid-grey balance
      float g = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(g), color, 0.72) * 0.96;
    }

    // 4-corner perspective homography mapping the live project thumbnail
    // directly onto the blank dark screen baked into plate.png
    vec3 hp = uInvHomography * vec3(plateUv, 1.0);
    vec2 tUv = hp.xy / hp.z;

    float edgeX = smoothstep(0.0, 0.009, tUv.x) * (1.0 - smoothstep(0.991, 1.0, tUv.x));
    float edgeY = smoothstep(0.0, 0.009, tUv.y) * (1.0 - smoothstep(0.991, 1.0, tUv.y));
    float mask = edgeX * edgeY;

    if (mask > 0.001) {
      // Board artwork is NEVER color-graded by room lighting
      vec3 thumb = texture2D(uBoardThumb, clamp(tUv, 0.0, 1.0)).rgb;
      color = mix(color, thumb, mask);
    }

    gl_FragColor = vec4(color, 1.0);
  }
`;

// ---------------------------------------------------------------------------
// Soft, Slowly Drifting Ground Mist (lower 25%, clear around board screen)
// ---------------------------------------------------------------------------
const MIST_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform vec2 uBoardScreen;
  uniform vec3 uMistColor;
  uniform float uIntensity;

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
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.02;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // Lower 25% of the screen only
    float band = 1.0 - smoothstep(0.0, 0.25, vUv.y);
    if (band <= 0.001) discard;

    float n1 = fbm(vec2(vUv.x * 3.4 + uTime * 0.022, vUv.y * 5.2 - uTime * 0.006));
    float n2 = fbm(vec2(vUv.x * 6.0 - uTime * 0.015, vUv.y * 7.5 + uTime * 0.009));
    float wisp = mix(n1, n2, 0.45);

    // Keep the board screen crisp and clear of mist
    float d = length((vUv - uBoardScreen) * vec2(1.4, 1.0));
    float clearMask = smoothstep(0.10, 0.24, d);

    float alpha = band * smoothstep(0.24, 0.82, wisp) * clearMask * uIntensity;
    gl_FragColor = vec4(uMistColor, alpha);
  }
`;

// ---------------------------------------------------------------------------
// R3F Inner Scene
// ---------------------------------------------------------------------------
interface CameraState {
  zoom: number;
  panX: number;
  panY: number;
}

function StudioInner({
  plateTex,
  imageAspect,
  lighting,
  projectTitle,
  version,
  isApproved,
  openPins,
  cameraTargetRef,
  reducedMotion,
  transitionState,
  onLabelPos,
  onFpsSample,
}: {
  plateTex: THREE.Texture;
  imageAspect: number;
  lighting: LightingMode;
  projectTitle: string;
  version: string;
  isApproved: boolean;
  openPins: number;
  cameraTargetRef: React.MutableRefObject<CameraState>;
  reducedMotion: boolean;
  transitionState: 'idle' | 'opening' | 'open' | 'closing';
  onLabelPos: (pos: { x: number; y: number; visible: boolean }) => void;
  onFpsSample: (fps: number) => void;
}) {
  const { size, viewport } = useThree();
  const currentCamRef = useRef<CameraState>({ ...cameraTargetRef.current });
  const dollyRef = useRef(0);
  const fpsRef = useRef({ frames: 0, time: 0 });
  const lastLabelRef = useRef({ x: -1, y: -1 });

  const plateMatRef = useRef<THREE.ShaderMaterial>(null);
  const mistMatRef = useRef<THREE.ShaderMaterial>(null);

  const invHomography = useMemo(() => computeInverseHomographyMat3(SCREEN_QUAD), []);
  const boardThumbTex = useMemo(
    () => createBoardThumbnailTexture(projectTitle, version, isApproved, openPins),
    [projectTitle, version, isApproved, openPins],
  );
  useEffect(() => () => boardThumbTex.dispose(), [boardThumbTex]);

  const plateUniforms = useMemo(
    () => ({
      uPlate: { value: plateTex },
      uBoardThumb: { value: boardThumbTex },
      uInvHomography: { value: invHomography },
      uPan: { value: new THREE.Vector2(0, 0) },
      uZoom: { value: 1.0 },
      uViewportAspect: { value: size.width / Math.max(1, size.height) },
      uImageAspect: { value: imageAspect },
      uLightingMode: { value: 0.0 },
    }),
    [plateTex, imageAspect, invHomography],
  );

  const mistUniforms = useMemo(
    () => ({
      uTime: { value: 0.0 },
      uBoardScreen: { value: new THREE.Vector2(BOARD_CENTER_UV.x, BOARD_CENTER_UV.y) },
      uMistColor: { value: new THREE.Color('#F7F5F0') },
      uIntensity: { value: 0.36 },
    }),
    [],
  );

  useEffect(() => {
    if (plateMatRef.current) {
      plateMatRef.current.uniforms.uBoardThumb.value = boardThumbTex;
    }
  }, [boardThumbTex]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const vpAspect = size.width / Math.max(1, size.height);

    // FPS counter
    fpsRef.current.frames += 1;
    fpsRef.current.time += rawDelta;
    if (fpsRef.current.time >= 0.75) {
      onFpsSample(Math.round(fpsRef.current.frames / fpsRef.current.time));
      fpsRef.current.frames = 0;
      fpsRef.current.time = 0;
    }

    // Strictly clamp pan inside image bounds so edges NEVER show
    const clamped = clampPanToCover(
      cameraTargetRef.current.panX,
      cameraTargetRef.current.panY,
      cameraTargetRef.current.zoom,
      vpAspect,
      imageAspect,
    );
    cameraTargetRef.current.panX = clamped.panX;
    cameraTargetRef.current.panY = clamped.panY;

    const damp = reducedMotion ? 1.0 : 1 - Math.exp(-dt * 6.5);
    currentCamRef.current.zoom += (cameraTargetRef.current.zoom - currentCamRef.current.zoom) * damp;
    currentCamRef.current.panX += (cameraTargetRef.current.panX - currentCamRef.current.panX) * damp;
    currentCamRef.current.panY += (cameraTargetRef.current.panY - currentCamRef.current.panY) * damp;

    // 900ms damped opening dolly straight toward the board
    const dollyTarget = transitionState === 'opening' || transitionState === 'open' ? 1 : 0;
    const dSpeed = reducedMotion ? 1.0 : 1 - Math.exp(-dt * 4.6);
    dollyRef.current += (dollyTarget - dollyRef.current) * dSpeed;

    const rawZoom = currentCamRef.current.zoom + (2.35 - currentCamRef.current.zoom) * dollyRef.current;
    const rawPanX = currentCamRef.current.panX + (BOARD_CENTER_UV.x - 0.5 - currentCamRef.current.panX) * dollyRef.current;
    const rawPanY = currentCamRef.current.panY + (BOARD_CENTER_UV.y - 0.5 - currentCamRef.current.panY) * dollyRef.current;

    const finalPan = clampPanToCover(rawPanX, rawPanY, rawZoom, vpAspect, imageAspect);

    if (plateMatRef.current) {
      const u = plateMatRef.current.uniforms;
      u.uViewportAspect.value = vpAspect;
      u.uZoom.value = rawZoom;
      u.uPan.value.set(finalPan.panX, finalPan.panY);
      u.uLightingMode.value = lighting === 'daylight' ? 0.0 : lighting === 'warm' ? 1.0 : 2.0;
    }

    // Update ground mist (lower 25%, clear around board screen)
    const boardScreen = plateUvToScreenUv(
      BOARD_CENTER_UV,
      vpAspect,
      imageAspect,
      rawZoom,
      finalPan.panX,
      finalPan.panY,
    );
    if (mistMatRef.current) {
      const u = mistMatRef.current.uniforms;
      u.uTime.value = reducedMotion ? 0 : state.clock.elapsedTime;
      u.uBoardScreen.value.set(boardScreen.x, boardScreen.y);
      const mistCol =
        lighting === 'warm'
          ? '#F0DFC8'
          : lighting === 'neutral'
          ? '#E3E5E8'
          : '#F7F5F0';
      u.uMistColor.value.set(mistCol);
      u.uIntensity.value = lighting === 'neutral' ? 0.28 : 0.36;
    }

    // Project the single "Open board" label directly above the board top edge
    const labelScreen = plateUvToScreenUv(
      BOARD_LABEL_UV,
      vpAspect,
      imageAspect,
      rawZoom,
      finalPan.panX,
      finalPan.panY,
    );
    const lx = labelScreen.x * 100;
    const ly = (1 - labelScreen.y) * 100;
    if (
      Math.abs(lx - lastLabelRef.current.x) > 0.05 ||
      Math.abs(ly - lastLabelRef.current.y) > 0.05
    ) {
      lastLabelRef.current = { x: lx, y: ly };
      onLabelPos({
        x: lx,
        y: ly,
        visible: lx > 2 && lx < 98 && ly > 8 && ly < 94,
      });
    }
  });

  return (
    <>
      <mesh position={[0, 0, 0]}>
        <planeGeometry args={[viewport.width, viewport.height, 1, 1]} />
        <shaderMaterial
          ref={plateMatRef}
          vertexShader={VERT}
          fragmentShader={FRAG}
          uniforms={plateUniforms}
          depthWrite={false}
        />
      </mesh>
      <mesh position={[0, 0, 0.02]}>
        <planeGeometry args={[viewport.width, viewport.height, 1, 1]} />
        <shaderMaterial
          ref={mistMatRef}
          vertexShader={VERT}
          fragmentShader={MIST_FRAG}
          uniforms={mistUniforms}
          transparent
          depthWrite={false}
        />
      </mesh>
    </>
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
  componentDidCatch(_err: Error, _info: ErrorInfo) {
    // Graceful static fallback
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------
export default function StudioScene25D({
  lighting,
  projectTitle,
  version,
  isApproved,
  openPins,
  active,
  transitionState,
  onOpenBoard,
}: StudioScene25DProps) {
  const [plateTex, setPlateTex] = useState<THREE.Texture | null>(null);
  const [imageAspect, setImageAspect] = useState(16 / 9);
  const [webglFailed, setWebglFailed] = useState(false);
  const [fps, setFps] = useState<number | null>(null);
  const [labelPos, setLabelPos] = useState({ x: 41.6, y: 44, visible: true });
  const [isDragging, setIsDragging] = useState(false);

  const cameraTargetRef = useRef<CameraState>({ zoom: 1.0, panX: 0.0, panY: 0.0 });
  const dragRef = useRef({ active: false, x: 0, y: 0, moved: false });
  const containerRef = useRef<HTMLDivElement>(null);

  const reducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      const tex = new THREE.Texture(img);
      // True sRGB bytes straight through ShaderMaterial with NoToneMapping
      tex.colorSpace = THREE.NoColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
      setImageAspect(img.naturalWidth / Math.max(1, img.naturalHeight));
      setPlateTex(tex);
    };
    img.onerror = () => {
      if (!cancelled) setWebglFailed(true);
    };
    img.src = '/studio/plate.png';
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => () => plateTex?.dispose(), [plateTex]);

  // Smooth scroll zoom (1.0 -> 2.0) + horizontal pan (Shift/two-finger)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !active || transitionState !== 'idle') return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.65) {
        const s = 0.0007 / Math.max(1, cameraTargetRef.current.zoom);
        cameraTargetRef.current.panX += e.deltaX * s + (e.shiftKey ? e.deltaY * s : 0);
      } else {
        cameraTargetRef.current.zoom = Math.max(
          1.0,
          Math.min(2.0, cameraTargetRef.current.zoom + e.deltaY * 0.0012),
        );
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [active, transitionState]);

  // Keyboard pan/zoom + R reset
  useEffect(() => {
    if (!active || transitionState !== 'idle') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key.toLowerCase() === 'r') {
        cameraTargetRef.current = { zoom: 1.0, panX: 0.0, panY: 0.0 };
      } else if (e.key === '+' || e.key === '=') {
        cameraTargetRef.current.zoom = Math.min(2.0, cameraTargetRef.current.zoom + 0.16);
      } else if (e.key === '-' || e.key === '_') {
        cameraTargetRef.current.zoom = Math.max(1.0, cameraTargetRef.current.zoom - 0.16);
      } else if (e.key === 'ArrowRight') {
        cameraTargetRef.current.zoom = Math.max(cameraTargetRef.current.zoom, 1.25);
        cameraTargetRef.current.panX += 0.06;
      } else if (e.key === 'ArrowLeft') {
        cameraTargetRef.current.zoom = Math.max(cameraTargetRef.current.zoom, 1.25);
        cameraTargetRef.current.panX -= 0.06;
      } else if (e.key === 'ArrowUp') {
        cameraTargetRef.current.zoom = Math.max(cameraTargetRef.current.zoom, 1.25);
        cameraTargetRef.current.panY += 0.06;
      } else if (e.key === 'ArrowDown') {
        cameraTargetRef.current.zoom = Math.max(cameraTargetRef.current.zoom, 1.25);
        cameraTargetRef.current.panY -= 0.06;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, transitionState]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    dragRef.current = { active: true, x: e.clientX, y: e.clientY, moved: false };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    if (Math.hypot(dx, dy) > 4) {
      dragRef.current.moved = true;
      if (cameraTargetRef.current.zoom < 1.15) {
        cameraTargetRef.current.zoom = 1.22;
      }
    }
    dragRef.current.x = e.clientX;
    dragRef.current.y = e.clientY;
    const rect = e.currentTarget.getBoundingClientRect();
    const scale = 1.0 / (Math.max(1, cameraTargetRef.current.zoom) * Math.max(400, rect.width));
    cameraTargetRef.current.panX -= dx * scale * 1.15;
    cameraTargetRef.current.panY += dy * scale * 1.15;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const wasClick = dragRef.current.active && !dragRef.current.moved;
    dragRef.current.active = false;
    setIsDragging(false);

    // Clicking directly on the board screen in plate.png opens the board
    if (wasClick && transitionState === 'idle') {
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = (e.clientX - rect.left) / rect.width;
      const sy = 1 - (e.clientY - rect.top) / rect.height;
      const pUv = screenUvToPlateUv(
        { x: sx, y: sy },
        rect.width / Math.max(1, rect.height),
        imageAspect,
        cameraTargetRef.current.zoom,
        cameraTargetRef.current.panX,
        cameraTargetRef.current.panY,
      );
      if (isPointInQuad(pUv, SCREEN_QUAD)) {
        onOpenBoard();
      }
    }
  };

  const handleLabelPos = useCallback(
    (pos: { x: number; y: number; visible: boolean }) => setLabelPos(pos),
    [],
  );

  const staticFallback = (
    <div className="relative h-screen w-full overflow-hidden bg-[#F4F3EF]">
      <img
        src="/studio/plate.png"
        alt="Sunlit double-height studio atrium with Design Board"
        className="h-full w-full object-cover"
      />
      <button
        type="button"
        onClick={onOpenBoard}
        className="absolute left-1/2 bottom-10 -translate-x-1/2 rounded-full bg-[#4F46E5] px-5 py-2.5 text-xs font-medium text-white shadow-lg hover:bg-[#4338CA]"
      >
        Open board
      </button>
    </div>
  );

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={() => {
        dragRef.current.active = false;
        setIsDragging(false);
      }}
      className={`relative h-screen w-full overflow-hidden bg-[#F4F3EF] select-none ${
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
      data-fps={fps ?? ''}
    >
      {webglFailed ? (
        staticFallback
      ) : !plateTex ? (
        <div className="flex h-full w-full items-center justify-center bg-[#F4F3EF]">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#4F46E5] border-t-transparent" />
        </div>
      ) : (
        <CanvasErrorBoundary fallback={staticFallback}>
          <Canvas
            orthographic
            camera={{ zoom: 1, position: [0, 0, 5], near: 0.1, far: 100 }}
            dpr={[1, 1.5]}
            frameloop={active ? 'always' : 'demand'}
            gl={{
              antialias: true,
              powerPreference: 'high-performance',
              toneMapping: THREE.NoToneMapping,
            }}
            onCreated={({ gl }) => {
              gl.outputColorSpace = THREE.LinearSRGBColorSpace;
              gl.domElement.addEventListener(
                'webglcontextlost',
                (e) => {
                  e.preventDefault();
                  setWebglFailed(true);
                },
                { once: true },
              );
            }}
          >
            <StudioInner
              plateTex={plateTex}
              imageAspect={imageAspect}
              lighting={lighting}
              projectTitle={projectTitle}
              version={version}
              isApproved={isApproved}
              openPins={openPins}
              cameraTargetRef={cameraTargetRef}
              reducedMotion={reducedMotion}
              transitionState={transitionState}
              onLabelPos={handleLabelPos}
              onFpsSample={setFps}
            />
          </Canvas>
        </CanvasErrorBoundary>
      )}

      {/* Single "Open board" label anchored directly above the board in plate coordinates */}
      {active && transitionState === 'idle' && !webglFailed && labelPos.visible && (
        <button
          type="button"
          onClick={onOpenBoard}
          style={{ left: `${labelPos.x}%`, top: `${labelPos.y}%` }}
          className="absolute z-20 -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 rounded-full border border-black/15 bg-white/90 px-3.5 py-1.5 text-xs font-medium text-[#18181B] shadow-md backdrop-blur-md transition hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[#4F46E5]" aria-hidden="true" />
          Open board
        </button>
      )}
    </div>
  );
}
