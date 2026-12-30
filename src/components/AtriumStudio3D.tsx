import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type LightingMode = 'daylight' | 'warm' | 'neutral';

interface AtriumStudio3DProps {
  lighting: LightingMode;
  onCycleLighting: () => void;
  onOpenBoard: () => void;
  version: string;
  isApproved: boolean;
}

// ---------------------------------------------------------------------------
// Procedural Texture Generators (PBR Maps + Signage + Exterior View)
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Procedural Smokey Ground Mist & Gallery Art Textures
// ---------------------------------------------------------------------------
function createMistTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Soft overlapping radial puffs for organic drifting floor smoke/haze
  for (let i = 0; i < 42; i++) {
    const x = 64 + Math.random() * (size - 128);
    const y = 64 + Math.random() * (size - 128);
    const r = 65 + Math.random() * 110;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    const alpha = 0.06 + Math.random() * 0.09;
    grad.addColorStop(0, `rgba(242, 239, 232, ${alpha})`);
    grad.addColorStop(0.5, `rgba(232, 229, 222, ${alpha * 0.45})`);
    grad.addColorStop(1, 'rgba(232, 229, 222, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createArtPrintTexture(palette: [string, string, string]): THREE.CanvasTexture {
  const w = 256;
  const h = 320;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f2efe9';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = palette[0];
  ctx.fillRect(26, 26, w - 52, h - 52);
  ctx.fillStyle = palette[1];
  ctx.beginPath();
  ctx.arc(w * 0.46, h * 0.42, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = palette[2];
  ctx.fillRect(54, h * 0.54, w - 108, 72);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTerrazzoTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  // Base light architectural concrete / honed stone (mid-light so shadows read clearly)
  ctx.fillStyle = '#c8c6c1';
  ctx.fillRect(0, 0, size, size);

  rctx.fillStyle = '#5c5c5c'; // ~0.36 roughness for honed polished feel
  rctx.fillRect(0, 0, size, size);

  // Large-format tile tonal variation (2x2 tiles per texture)
  const tileSize = size / 2;
  const tints = ['#cbc9c4', '#c3c1bc', '#c8c6c0', '#c5c3be'];
  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      ctx.fillStyle = tints[(ty * 2 + tx) % tints.length];
      ctx.fillRect(tx * tileSize, ty * tileSize, tileSize, tileSize);
      const rv = 70 + ((ty * 2 + tx) % 3) * 8;
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(tx * tileSize, ty * tileSize, tileSize, tileSize);
    }
  }

  // Soft cloudy stone mottling
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const rad = 18 + Math.random() * 64;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const bright = Math.random() > 0.5;
    grad.addColorStop(0, bright ? 'rgba(255,255,255,0.035)' : 'rgba(130,126,118,0.032)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine mineral specks
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const w = 1 + Math.random() * 2;
    ctx.fillStyle =
      Math.random() > 0.45 ? 'rgba(255,255,255,0.09)' : 'rgba(110,106,99,0.065)';
    ctx.fillRect(x, y, w, w);
  }

  // Crisp subtle tile grout joints
  ctx.strokeStyle = 'rgba(148,144,136,0.34)';
  ctx.lineWidth = 2;
  rctx.strokeStyle = 'rgb(200,200,200)';
  rctx.lineWidth = 3;
  for (let g = 0; g <= size; g += tileSize) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(size, g);
    ctx.stroke();

    rctx.beginPath();
    rctx.moveTo(g, 0);
    rctx.lineTo(g, size);
    rctx.stroke();
    rctx.beginPath();
    rctx.moveTo(0, g);
    rctx.lineTo(size, g);
    rctx.stroke();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(7, 7);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(7, 7);
  roughnessMap.anisotropy = 4;

  return { map, roughnessMap };
}

function createRugTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e8e4dc';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(155,146,132,0.1)';
    ctx.fillRect(x, y, 2, 1);
  }
  // Subtle woven concentric border
  ctx.strokeStyle = 'rgba(175,168,155,0.35)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.46, 0, Math.PI * 2);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createExteriorCanopyTexture(): THREE.CanvasTexture {
  const w = 2048;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // Soft bright daylight sky + misty distant hillside
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0.0, '#cfe0f0');
  sky.addColorStop(0.28, '#e8f0f6');
  sky.addColorStop(0.45, '#f2f4f0');
  sky.addColorStop(0.56, '#c7d8c2');
  sky.addColorStop(0.75, '#9ab98c');
  sky.addColorStop(1.0, '#6c8f5e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Soft hazy hills
  for (let layer = 0; layer < 4; layer++) {
    const baseY = 470 + layer * 85;
    const colors = [
      'rgba(182, 200, 178, 0.55)',
      'rgba(148, 176, 138, 0.62)',
      'rgba(116, 152, 98, 0.72)',
      'rgba(86, 124, 68, 0.85)',
    ];
    ctx.fillStyle = colors[layer];
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 64) {
      const wave =
        Math.sin(x * 0.004 + layer * 2.1) * 28 +
        Math.cos(x * 0.011 + layer) * 16;
      ctx.lineTo(x, baseY + wave);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  }

  // Layered soft sunlit tree canopy clusters (radial gradients for realistic bokeh/depth)
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * w;
    const t = Math.random();
    const y = 430 + t * 570;
    const r = 24 + t * 72 + Math.random() * 28;
    const g = 104 + Math.floor(Math.random() * 64);
    const rv = 70 + Math.floor(Math.random() * 48);
    const bv = 48 + Math.floor(Math.random() * 38);
    const alpha = 0.22 + t * 0.34;
    const grad = ctx.createRadialGradient(x - r * 0.18, y - r * 0.2, r * 0.08, x, y, r);
    grad.addColorStop(0, `rgba(${Math.min(255, rv + 46)},${Math.min(255, g + 44)},${Math.min(255, bv + 24)},${alpha})`);
    grad.addColorStop(0.55, `rgba(${rv},${g},${bv},${alpha * 0.72})`);
    grad.addColorStop(1, `rgba(${rv},${g},${bv},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle sunlit road/clearing hint far outside
  ctx.fillStyle = 'rgba(232, 228, 220, 0.22)';
  ctx.fillRect(0, 810, w, 26);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createStudioSignTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f2f1ed';
  ctx.fillRect(0, 0, w, h);

  // Soft warm backlit halo behind letters
  ctx.save();
  ctx.fillStyle = 'rgba(255, 198, 128, 0.55)';
  ctx.font = '600 132px Inter, system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(255, 184, 102, 0.95)';
  ctx.shadowBlur = 32;
  ctx.fillText('The', 110, 185);
  ctx.fillText('Studio', 110, 325);
  ctx.restore();

  // Crisp charcoal architectural letters on top
  ctx.fillStyle = '#252320';
  ctx.font = '600 132px Inter, system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('The', 110, 185);
  ctx.fillText('Studio', 110, 325);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createMarbleTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f4f2ee';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 14; i++) {
    ctx.strokeStyle = `rgba(170,165,156,${0.08 + Math.random() * 0.14})`;
    ctx.lineWidth = 1 + Math.random() * 2.5;
    ctx.beginPath();
    let x = Math.random() * size;
    let y = 0;
    ctx.moveTo(x, y);
    for (let s = 0; s < 10; s++) {
      x += (Math.random() - 0.5) * 90;
      y += size / 9;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBoardTexture(version: string, isApproved: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const bctx = c.getContext('2d')!;

  bctx.fillStyle = '#121215';
  bctx.fillRect(0, 0, 1024, 512);
  bctx.strokeStyle = '#2E2E38';
  bctx.lineWidth = 4;
  bctx.strokeRect(10, 10, 1004, 492);

  bctx.fillStyle = '#A5B4FC';
  bctx.font = '600 18px ui-monospace, monospace';
  bctx.fillText(`SOLSTICE BOTANICALS · ${version} · CLICK TO INSPECT FLAT`, 40, 54);

  const labels = ['HERO', 'CARDS', 'FOOTER'];
  labels.forEach((lbl, idx) => {
    const ax = 40 + idx * 320;
    const ay = 82;
    bctx.fillStyle = idx === 2 ? '#1C1B19' : '#F5F2EB';
    bctx.fillRect(ax, ay, 296, 360);
    bctx.fillStyle = idx === 2 ? '#EAE6DE' : '#1C1B19';
    bctx.font = '600 26px Inter, system-ui, sans-serif';
    bctx.fillText(
      idx === 0 ? 'Quiet rituals' : idx === 1 ? 'Three blends' : 'Solstice',
      ax + 24,
      ay + 72,
    );
    if (idx === 1) {
      for (let card = 0; card < 3; card++) {
        bctx.fillStyle = card === 1 ? '#1C1B19' : '#E6DFD2';
        bctx.fillRect(ax + 24 + card * 84, ay + 130, 74, 150);
      }
    } else {
      bctx.fillStyle = idx === 0 ? '#CEC3B0' : '#32302B';
      bctx.fillRect(ax + 24, ay + 115, 248, 22);
      bctx.fillRect(ax + 24, ay + 150, 180, 14);
      bctx.fillStyle = '#1C1B19';
      bctx.fillRect(ax + 24, ay + 280, 108, 36);
    }
    bctx.fillStyle = idx === 1 ? '#10B981' : idx === 0 ? '#F59E0B' : '#EF4444';
    bctx.beginPath();
    bctx.arc(ax + 220, ay + 120, 14, 0, Math.PI * 2);
    bctx.fill();
    bctx.fillStyle = '#A1A1AA';
    bctx.font = '600 15px ui-monospace, monospace';
    bctx.fillText(lbl, ax, ay + 390);
  });

  if (isApproved) {
    bctx.save();
    bctx.translate(820, 415);
    bctx.rotate(-0.12);
    bctx.fillStyle = '#0A0A0B';
    bctx.strokeStyle = '#10B981';
    bctx.lineWidth = 5;
    bctx.fillRect(-130, -30, 260, 56);
    bctx.strokeRect(-130, -30, 260, 56);
    bctx.fillStyle = '#10B981';
    bctx.font = '700 20px ui-monospace, monospace';
    bctx.textAlign = 'center';
    bctx.fillText('LOCKED · #AP-9842F', 0, 6);
    bctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// ---------------------------------------------------------------------------
// Realistic Procedural Botanicals (Multi-frond Areca Palms & Trailing Vines)
// ---------------------------------------------------------------------------
function createPalmLeafGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.055, 0.22, 0.02, 0.48);
  shape.quadraticCurveTo(0.008, 0.56, 0, 0.62);
  shape.quadraticCurveTo(-0.008, 0.56, -0.02, 0.48);
  shape.quadraticCurveTo(-0.055, 0.22, 0, 0);
  return new THREE.ShapeGeometry(shape, 4);
}

function createArecaPalm(
  leafGeo: THREE.BufferGeometry,
  stemMat: THREE.Material,
  leafMatA: THREE.Material,
  leafMatB: THREE.Material,
  height = 2.0,
  frondCount = 11,
): THREE.Group {
  const palm = new THREE.Group();
  for (let i = 0; i < frondCount; i++) {
    const angle = (i / frondCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
    const tilt = 0.24 + (i % 3) * 0.16 + Math.random() * 0.12;
    const h = height * (0.68 + (i % 3) * 0.17 + Math.random() * 0.08);

    // Curved cane stem using TubeGeometry
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(Math.cos(angle) * 0.12 * tilt, h * 0.45, Math.sin(angle) * 0.12 * tilt),
      new THREE.Vector3(Math.cos(angle) * 0.42 * tilt, h * 0.85, Math.sin(angle) * 0.42 * tilt),
      new THREE.Vector3(Math.cos(angle) * 0.82 * tilt, h * 0.96, Math.sin(angle) * 0.82 * tilt),
    ]);
    const stemMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 6, 0.014, 5, false), stemMat);
    stemMesh.castShadow = true;
    palm.add(stemMesh);

    // Feathery leaflets arranged along the upper 60% of the arching frond
    const pairs = 6;
    for (let p = 0; p < pairs; p++) {
      const t = 0.36 + (p / (pairs - 1)) * 0.62;
      const pt = curve.getPoint(t);
      const tangent = curve.getTangent(t);
      const side = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
      const s = 0.7 + (1 - Math.abs(t - 0.68) * 1.4) * 0.48;

      for (const dir of [-1, 1]) {
        const blade = new THREE.Mesh(leafGeo, (i + p) % 2 === 0 ? leafMatA : leafMatB);
        blade.position.copy(pt);
        blade.scale.set(0.75 * s, 0.88 * s, 1);
        const look = pt
          .clone()
          .addScaledVector(tangent, 0.45)
          .addScaledVector(side, dir * 0.55)
          .add(new THREE.Vector3(0, -0.18, 0));
        blade.lookAt(look);
        blade.rotateX(Math.PI / 2);
        blade.rotateZ(dir * 0.2);
        blade.castShadow = true;
        palm.add(blade);
      }
    }
  }
  return palm;
}

function createTrailingVine(
  leafGeo: THREE.BufferGeometry,
  stemMat: THREE.Material,
  leafMatA: THREE.Material,
  leafMatB: THREE.Material,
  dropLength = 1.6,
): THREE.Group {
  const vine = new THREE.Group();
  const swayX = (Math.random() - 0.5) * 0.16;
  const swayZ = (Math.random() - 0.5) * 0.12;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(swayX * 0.5, -dropLength * 0.33, 0.12 + swayZ * 0.5),
    new THREE.Vector3(-swayX * 0.4, -dropLength * 0.66, 0.18 + swayZ),
    new THREE.Vector3(swayX * 0.3, -dropLength, 0.14),
  ]);
  const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 6, 0.008, 4, false), stemMat);
  vine.add(stem);

  const count = Math.floor(dropLength * 6);
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const pt = curve.getPoint(t);
    const leaf = new THREE.Mesh(leafGeo, i % 2 === 0 ? leafMatA : leafMatB);
    leaf.position.copy(pt);
    leaf.scale.set(0.95, 0.34, 1);
    leaf.rotation.set(
      Math.PI * 0.65 + (Math.random() - 0.5) * 0.5,
      (Math.random() - 0.5) * 1.4,
      (i % 2 === 0 ? 1 : -1) * (0.45 + Math.random() * 0.35),
    );
    vine.add(leaf);
  }
  return vine;
}

// ---------------------------------------------------------------------------
// Realistic Curved Seating Lounge Builder
// ---------------------------------------------------------------------------
function createCurvedSofa(fabricMat: THREE.Material, baseMat: THREE.Material): THREE.Group {
  const sofa = new THREE.Group();
  const segs = 6;
  const radius = 2.05;
  const startAng = -0.82;
  const endAng = 0.88;

  for (let i = 0; i < segs; i++) {
    const t = i / (segs - 1);
    const ang = startAng + (endAng - startAng) * t;
    const unit = new THREE.Group();
    unit.position.set(Math.sin(ang) * radius, 0, Math.cos(ang) * radius - radius);
    unit.rotation.y = ang;

    // Dark recessed plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.06, 0.86), baseMat);
    plinth.position.y = 0.03;
    unit.add(plinth);

    // Rounded seat cushion
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.36, 0.94), fabricMat);
    seat.position.y = 0.24;
    seat.castShadow = true;
    seat.receiveShadow = true;
    unit.add(seat);

    // Soft top seat bolster
    const bolster = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.46, 0.84, 12, 1, false, 0, Math.PI),
      fabricMat,
    );
    bolster.rotation.z = Math.PI / 2;
    bolster.scale.set(0.18, 1, 1);
    bolster.position.y = 0.41;
    unit.add(bolster);

    // Curved backrest
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.44, 0.24), fabricMat);
    back.position.set(0, 0.56, 0.36);
    back.rotation.x = 0.1;
    back.castShadow = true;
    back.receiveShadow = true;
    unit.add(back);

    const backTop = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.84, 12), fabricMat);
    backTop.rotation.z = Math.PI / 2;
    backTop.position.set(0, 0.77, 0.39);
    unit.add(backTop);

    sofa.add(unit);
  }
  return sofa;
}

function createArmchair(leatherMat: THREE.Material, woodMat: THREE.Material): THREE.Group {
  const chair = new THREE.Group();
  const legGeo = new THREE.CylinderGeometry(0.025, 0.018, 0.18, 10);
  [
    [-0.36, 0.09, -0.34],
    [0.36, 0.09, -0.34],
    [-0.36, 0.09, 0.34],
    [0.36, 0.09, 0.34],
  ].forEach(([lx, ly, lz]) => {
    const leg = new THREE.Mesh(legGeo, woodMat);
    leg.position.set(lx, ly, lz);
    leg.castShadow = true;
    chair.add(leg);
  });

  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.1, 0.84), leatherMat);
  frame.position.y = 0.2;
  frame.castShadow = true;
  chair.add(frame);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.72), leatherMat);
  seat.position.set(0, 0.34, 0.04);
  seat.castShadow = true;
  seat.receiveShadow = true;
  chair.add(seat);

  const back = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.48, 0.19), leatherMat);
  back.position.set(0, 0.62, -0.31);
  back.rotation.x = -0.14;
  back.castShadow = true;
  chair.add(back);

  [-0.39, 0.39].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.82), leatherMat);
    arm.position.set(ax, 0.41, 0);
    arm.castShadow = true;
    chair.add(arm);
  });
  return chair;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export function AtriumStudio3D({
  lighting,
  onCycleLighting,
  onOpenBoard,
  version,
  isApproved,
}: AtriumStudio3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let animationId = 0;
    let renderer: THREE.WebGLRenderer | undefined;
    let controls: OrbitControls | undefined;
    let pmremGenerator: THREE.PMREMGenerator | undefined;
    let envRT: THREE.WebGLRenderTarget | undefined;
    let onResize: (() => void) | undefined;
    let onPointerDown: ((e: PointerEvent) => void) | undefined;
    let onPointerMove: ((e: PointerEvent) => void) | undefined;
    let onPointerUp: ((e: PointerEvent) => void) | undefined;

    try {
      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;

      const scene = new THREE.Scene();
      const bgHex =
        lighting === 'warm'
          ? 0xe8e2d8
          : lighting === 'daylight'
          ? 0xeef3f7
          : 0xe6e7ea;
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.Fog(bgHex, 26, 56);

      // Opening camera angle matching the user's framed atrium composition
      const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 120);
      camera.position.set(1.15, 4.15, 13.8);

      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure =
        lighting === 'warm' ? 0.84 : lighting === 'daylight' ? 0.88 : 0.8;
      renderer.outputColorSpace = THREE.SRGBColorSpace;

      // Physically-based environment reflections (PMREM RoomEnvironment)
      pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envRT = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      roomEnv.dispose();

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0.35, 2.35, -3.5);
      controls.enableDamping = true;
      controls.dampingFactor = 0.055;
      controls.minDistance = 5.5;
      controls.maxDistance = 24.0;
      controls.maxPolarAngle = Math.PI / 2 - 0.04;
      controls.minPolarAngle = 0.28;
      controls.update();

      // ---------------- Lighting Rig ----------------
      const hemiLight = new THREE.HemisphereLight(
        lighting === 'warm' ? 0xfff3e0 : 0xeaf2fb,
        0x8a7f70,
        0.52,
      );
      scene.add(hemiLight);

      // Strong angled sunlight streaming right -> left through curtain-wall mullions
      const sunLight = new THREE.DirectionalLight(
        lighting === 'warm' ? 0xffedd0 : lighting === 'daylight' ? 0xfafcff : 0xf4f5f7,
        lighting === 'warm' ? 2.65 : lighting === 'daylight' ? 2.85 : 2.1,
      );
      sunLight.position.set(20, 10.5, 4.5);
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.width = 4096;
      sunLight.shadow.mapSize.height = 4096;
      sunLight.shadow.camera.near = 2;
      sunLight.shadow.camera.far = 48;
      const d = 18;
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.bias = -0.0003;
      sunLight.shadow.normalBias = 0.018;
      scene.add(sunLight);

      // Cool sky bounce fill from the window side (subtle so shadows hold depth)
      const windowBounce = new THREE.DirectionalLight(0xd4e6ff, 0.34);
      windowBounce.position.set(12, 5, 10);
      scene.add(windowBounce);

      // Warm local accent lights for cove + reception globe lamp
      const receptionLampLight = new THREE.PointLight(
        0xffe4bc,
        lighting === 'warm' ? 3.2 : 1.6,
        9,
      );
      receptionLampLight.position.set(-5.0, 1.9, 6.2);
      scene.add(receptionLampLight);

      const backOfficeGlow = new THREE.PointLight(0xffdfb0, 2.2, 12);
      backOfficeGlow.position.set(0.8, 2.6, -12.6);
      scene.add(backOfficeGlow);

      // ---------------- Textures & Materials ----------------
      const { map: floorMap, roughnessMap: floorRough } = createTerrazzoTextures();
      const rugTex = createRugTexture();
      const skyTex = createExteriorCanopyTexture();
      const signTex = createStudioSignTexture();
      const marbleTex = createMarbleTexture();
      const boardTex = createBoardTexture(version, isApproved);

      const floorMat = new THREE.MeshStandardMaterial({
        map: floorMap,
        roughnessMap: floorRough,
        roughness: 0.34,
        metalness: 0.08,
        envMapIntensity: 1.05,
      });
      const whiteWallMat = new THREE.MeshStandardMaterial({
        color: 0xe6e3dd,
        roughness: 0.88,
        metalness: 0.01,
      });
      const flutedWoodMat = new THREE.MeshStandardMaterial({
        color: 0xd0c1ad,
        roughness: 0.68,
      });
      const warmOakMat = new THREE.MeshStandardMaterial({
        color: 0xb18f6d,
        roughness: 0.5,
      });
      const darkOakMat = new THREE.MeshStandardMaterial({
        color: 0x5c4634,
        roughness: 0.55,
      });
      const darkMullionMat = new THREE.MeshStandardMaterial({
        color: 0x202226,
        roughness: 0.32,
        metalness: 0.78,
      });
      const creamFabricMat = new THREE.MeshStandardMaterial({
        color: 0xf1ece3,
        roughness: 0.94,
      });
      const camelLeatherMat = new THREE.MeshStandardMaterial({
        color: 0xb0825a,
        roughness: 0.42,
        metalness: 0.04,
      });
      const marbleMat = new THREE.MeshStandardMaterial({
        map: marbleTex,
        roughness: 0.16,
        metalness: 0.05,
        envMapIntensity: 1.15,
      });
      const glassBalustradeMat = new THREE.MeshPhysicalMaterial({
        color: 0xebf4ff,
        transparent: true,
        opacity: 0.28,
        roughness: 0.06,
        metalness: 0.12,
        reflectivity: 0.95,
      });
      const warmLedMat = new THREE.MeshBasicMaterial({
        color: lighting === 'warm' ? 0xffd59c : 0xffe8c6,
      });
      const stemMat = new THREE.MeshStandardMaterial({
        color: 0x45632f,
        roughness: 0.72,
      });
      const leafMatA = new THREE.MeshStandardMaterial({
        color: 0x3b6e28,
        roughness: 0.54,
        side: THREE.DoubleSide,
      });
      const leafMatB = new THREE.MeshStandardMaterial({
        color: 0x528836,
        roughness: 0.5,
        side: THREE.DoubleSide,
      });
      const palmLeafGeo = createPalmLeafGeometry();

      // ---------------- Floor & Atrium Shell ----------------
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 44), floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      scene.add(floor);

      // Far back structural wall with large black-framed glass conference room opening
      const backWallTop = new THREE.Mesh(new THREE.BoxGeometry(24, 9.5, 0.5), whiteWallMat);
      backWallTop.position.set(0.5, 9.25, -10.8);
      backWallTop.receiveShadow = true;
      scene.add(backWallTop);

      const backWallLeft = new THREE.Mesh(new THREE.BoxGeometry(6.5, 5.2, 0.5), whiteWallMat);
      backWallLeft.position.set(-6.8, 2.6, -10.8);
      backWallLeft.receiveShadow = true;
      scene.add(backWallLeft);

      const backWallRight = new THREE.Mesh(new THREE.BoxGeometry(6.5, 5.2, 0.5), whiteWallMat);
      backWallRight.position.set(7.8, 2.6, -10.8);
      backWallRight.receiveShadow = true;
      scene.add(backWallRight);

      // Conference room glass partition wall (back center)
      const confGroup = new THREE.Group();
      confGroup.position.set(0.5, 0, -10.8);
      const confGlass = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 4.4), glassBalustradeMat);
      confGlass.position.set(0, 2.2, 0.05);
      confGroup.add(confGlass);
      [-4.05, -2.05, 0, 2.05, 4.05].forEach((mx) => {
        const mull = new THREE.Mesh(new THREE.BoxGeometry(0.11, 4.5, 0.14), darkMullionMat);
        mull.position.set(mx, 2.25, 0);
        mull.castShadow = true;
        confGroup.add(mull);
      });
      [0.08, 3.3, 4.45].forEach((my) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.11, 0.14), darkMullionMat);
        rail.position.set(0, my, 0);
        confGroup.add(rail);
      });
      // Conference room interior behind glass
      const confBack = new THREE.Mesh(
        new THREE.BoxGeometry(10, 5.5, 0.3),
        new THREE.MeshStandardMaterial({ color: 0xeae5dc, roughness: 0.9 }),
      );
      confBack.position.set(0, 2.75, -4.5);
      confGroup.add(confBack);
      const confTable = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.08, 1.4), warmOakMat);
      confTable.position.set(0, 0.78, -2.4);
      confGroup.add(confTable);
      scene.add(confGroup);

      // Upper-level clerestory glass above conference room (fully framed)
      const upperConfBacking = new THREE.Mesh(
        new THREE.PlaneGeometry(8.2, 3.2),
        new THREE.MeshStandardMaterial({ color: 0xc9c3b8, roughness: 0.85 }),
      );
      upperConfBacking.position.set(0.5, 6.8, -10.58);
      scene.add(upperConfBacking);
      const upperConfGlass = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 3.2), glassBalustradeMat);
      upperConfGlass.position.set(0.5, 6.8, -10.52);
      scene.add(upperConfGlass);
      [-4.1, -2.05, 0, 2.05, 4.1].forEach((mx) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.3, 0.12), darkMullionMat);
        m.position.set(0.5 + mx, 6.8, -10.5);
        scene.add(m);
      });
      [5.2, 8.4].forEach((my) => {
        const r = new THREE.Mesh(new THREE.BoxGeometry(8.3, 0.1, 0.12), darkMullionMat);
        r.position.set(0.5, my, -10.5);
        scene.add(r);
      });

      // Left perimeter wall
      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 14, 30), whiteWallMat);
      leftWall.position.set(-10.2, 7, 0);
      leftWall.receiveShadow = true;
      scene.add(leftWall);

      // Ground-level left fluted wood slat wall with warm bottom cove glow
      for (let i = 0; i < 36; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.65, 0.16), flutedWoodMat);
        slat.position.set(-8.65, 2.32, 0.2 + i * 0.24);
        slat.receiveShadow = true;
        scene.add(slat);
      }
      const leftCoveLed = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 8.8), warmLedMat);
      leftCoveLed.position.set(-8.55, 0.04, 4.5);
      scene.add(leftCoveLed);

      // Main left structural columns
      const signCol = new THREE.Mesh(new THREE.BoxGeometry(1.45, 14, 2.4), whiteWallMat);
      signCol.position.set(-7.45, 7, 0.35);
      signCol.castShadow = true;
      signCol.receiveShadow = true;
      scene.add(signCol);

      // Crisp backlit "The Studio" signage on column face
      const signPlate = new THREE.Mesh(
        new THREE.PlaneGeometry(2.05, 1.02),
        new THREE.MeshStandardMaterial({
          map: signTex,
          emissive: 0xffd5a2,
          emissiveMap: signTex,
          emissiveIntensity: lighting === 'warm' ? 0.35 : 0.22,
          roughness: 0.7,
        }),
      );
      signPlate.position.set(-6.71, 2.95, 0.35);
      signPlate.rotation.y = Math.PI / 2;
      scene.add(signPlate);

      // Mid & rear colonnade pillars + recessed black-framed office glass
      [-4.2, -8.5].forEach((cz) => {
        const col = new THREE.Mesh(new THREE.BoxGeometry(1.2, 14, 1.5), whiteWallMat);
        col.position.set(-7.2, 7, cz);
        col.castShadow = true;
        col.receiveShadow = true;
        scene.add(col);
      });
      const sideGlass = new THREE.Mesh(new THREE.PlaneGeometry(10, 4.5), glassBalustradeMat);
      sideGlass.rotation.y = Math.PI / 2;
      sideGlass.position.set(-7.6, 2.25, -4.6);
      scene.add(sideGlass);
      [-6.5, -4.8, -3.1, -1.4].forEach((gz) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 4.5, 0.1), darkMullionMat);
        m.position.set(-7.58, 2.25, gz);
        scene.add(m);
      });

      // ---------------- Upper Mezzanine Balcony + Glass Rail + Vines ----------------
      const mezzFloor = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.56, 30), whiteWallMat);
      mezzFloor.position.set(-6.8, 4.95, 0);
      mezzFloor.castShadow = true;
      mezzFloor.receiveShadow = true;
      scene.add(mezzFloor);

      // Warm linear LED strip along mezzanine edge
      const mezzLed = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 30), warmLedMat);
      mezzLed.position.set(-3.52, 4.72, 0);
      scene.add(mezzLed);

      // Glass balustrade panels + slim oak top handrail + steel spigots
      const mezzGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.22, 30), glassBalustradeMat);
      mezzGlass.position.set(-3.62, 5.84, 0);
      scene.add(mezzGlass);

      const mezzHandrail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.07, 30), warmOakMat);
      mezzHandrail.position.set(-3.62, 6.46, 0);
      mezzHandrail.castShadow = true;
      scene.add(mezzHandrail);

      for (let sz = -10; sz <= 12; sz += 2.2) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.25, 0.05), darkMullionMat);
        post.position.set(-3.62, 5.84, sz);
        scene.add(post);
      }

      // Upper mezzanine furniture + lush cascading vines + palms
      const mezzSofa = createCurvedSofa(creamFabricMat, darkMullionMat);
      mezzSofa.position.set(-6.4, 5.23, 2.2);
      mezzSofa.rotation.y = Math.PI / 2;
      mezzSofa.scale.setScalar(0.82);
      scene.add(mezzSofa);

      for (let vz = -8.5; vz <= 10.5; vz += 2.6) {
        const planter = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.42, 1.2), whiteWallMat);
        planter.position.set(-4.15, 5.44, vz);
        scene.add(planter);

        const mPalm = createArecaPalm(palmLeafGeo, stemMat, leafMatA, leafMatB, 1.65, 7);
        mPalm.position.set(-4.15, 5.65, vz);
        scene.add(mPalm);

        // Trailing vines cascading gracefully over mezzanine slab edge
        for (let k = 0; k < 3; k++) {
          const vine = createTrailingVine(
            palmLeafGeo,
            stemMat,
            leafMatA,
            leafMatB,
            1.15 + Math.random() * 1.15,
          );
          vine.position.set(-3.55, 5.25, vz + (k - 1) * 0.34);
          scene.add(vine);
        }
      }

      // ---------------- Right-Side Floor-to-Ceiling Curtain Wall ----------------
      const exteriorPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(42, 17),
        new THREE.MeshBasicMaterial({ map: skyTex }),
      );
      exteriorPlane.rotation.y = -Math.PI / 2;
      exteriorPlane.position.set(11.8, 7.2, 0);
      scene.add(exteriorPlane);

      // Subtle window glass tint plane inside mullions
      const windowGlass = new THREE.Mesh(
        new THREE.PlaneGeometry(30, 14),
        new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.08,
          roughness: 0.05,
          reflectivity: 0.9,
        }),
      );
      windowGlass.rotation.y = -Math.PI / 2;
      windowGlass.position.set(9.1, 7, 0);
      scene.add(windowGlass);

      // Heavy cast-shadowing black aluminum mullions creating diagonal sunbeams on the floor
      for (let mz = -12; mz <= 14; mz += 2.6) {
        const vMull = new THREE.Mesh(new THREE.BoxGeometry(0.24, 14, 0.14), darkMullionMat);
        vMull.position.set(9.0, 7, mz);
        vMull.castShadow = true;
        scene.add(vMull);
      }
      [0.2, 3.2, 6.4, 9.6, 12.6].forEach((my) => {
        const hMull = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 30), darkMullionMat);
        hMull.position.set(9.0, my, 0);
        hMull.castShadow = true;
        scene.add(hMull);
      });

      // Right-side stone planter troughs packed with lush Areca Palms
      const trough1 = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.48, 7.2), whiteWallMat);
      trough1.position.set(7.95, 0.24, 1.4);
      trough1.castShadow = true;
      trough1.receiveShadow = true;
      scene.add(trough1);
      [-1.3, 0.4, 2.0, 3.6].forEach((pz) => {
        const p = createArecaPalm(palmLeafGeo, stemMat, leafMatA, leafMatB, 2.3 + Math.random() * 0.55, 11);
        p.position.set(7.95, 0.46, pz);
        scene.add(p);
      });

      const trough2 = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.48, 4.4), whiteWallMat);
      trough2.position.set(7.95, 0.24, -5.8);
      trough2.castShadow = true;
      trough2.receiveShadow = true;
      scene.add(trough2);
      [-7.1, -5.6, -4.3].forEach((pz) => {
        const p = createArecaPalm(palmLeafGeo, stemMat, leafMatA, leafMatB, 2.25 + Math.random() * 0.5, 10);
        p.position.set(7.95, 0.46, pz);
        scene.add(p);
      });

      // Standalone potted palms framing left signage column, back corner, and foreground right
      const placePottedPalm = (x: number, z: number, height = 2.4, potRadius = 0.42) => {
        const pot = new THREE.Mesh(
          new THREE.CylinderGeometry(potRadius, potRadius * 0.82, 0.58, 22),
          whiteWallMat,
        );
        pot.position.set(x, 0.29, z);
        pot.castShadow = true;
        pot.receiveShadow = true;
        scene.add(pot);
        const soil = new THREE.Mesh(
          new THREE.CircleGeometry(potRadius * 0.9, 18),
          darkOakMat,
        );
        soil.rotation.x = -Math.PI / 2;
        soil.position.set(x, 0.57, z);
        scene.add(soil);
        const palm = createArecaPalm(palmLeafGeo, stemMat, leafMatA, leafMatB, height, 11);
        palm.position.set(x, 0.54, z);
        scene.add(palm);
      };
      placePottedPalm(-5.6, 0.35, 2.65, 0.42);
      placePottedPalm(-3.4, -8.5, 2.55, 0.45);
      placePottedPalm(4.6, -6.9, 2.05, 0.38);
      placePottedPalm(8.0, 7.6, 2.9, 0.48);

      // ---------------- Hanging Frosted Globe Pendant Cluster ----------------
      const pendantMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xfff3dc,
        emissiveIntensity: lighting === 'warm' ? 1.15 : 0.72,
        roughness: 0.22,
      });
      [
        [4.8, 5.4, 1.4, 0.44],
        [4.3, 6.2, -0.4, 0.36],
        [5.1, 7.0, -2.0, 0.32],
        [3.6, 6.5, -2.9, 0.35],
        [3.9, 7.8, -1.2, 0.28],
        [5.4, 7.4, 0.3, 0.3],
        [2.6, 6.9, -4.4, 0.32],
        [4.4, 8.2, -3.5, 0.26],
      ].forEach(([px, py, pz, r]) => {
        const cord = new THREE.Mesh(
          new THREE.CylinderGeometry(0.012, 0.012, 14 - py, 6),
          darkMullionMat,
        );
        cord.position.set(px, py + (14 - py) / 2, pz);
        scene.add(cord);
        const globe = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 24), pendantMat);
        globe.position.set(px, py, pz);
        scene.add(globe);
      });

      // ---------------- Foreground Lounge Seating Island ----------------
      const rug1 = new THREE.Mesh(
        new THREE.CylinderGeometry(3.25, 3.25, 0.025, 64),
        new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.98 }),
      );
      rug1.position.set(1.3, 0.013, 1.8);
      rug1.receiveShadow = true;
      scene.add(rug1);

      const mainSofa = createCurvedSofa(creamFabricMat, darkMullionMat);
      mainSofa.position.set(2.9, 0, 1.6);
      mainSofa.rotation.y = Math.PI * 0.56;
      scene.add(mainSofa);

      // Round fluted-base marble coffee table
      const tableBase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.58, 0.58, 0.42, 32),
        darkOakMat,
      );
      tableBase.position.set(1.15, 0.21, 1.9);
      tableBase.castShadow = true;
      scene.add(tableBase);
      const tableTop = new THREE.Mesh(
        new THREE.CylinderGeometry(0.92, 0.92, 0.055, 40),
        marbleMat,
      );
      tableTop.position.set(1.15, 0.44, 1.9);
      tableTop.castShadow = true;
      tableTop.receiveShadow = true;
      scene.add(tableTop);
      // Small ceramic planter & coffee cups on table
      const miniPot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.12, 16), whiteWallMat);
      miniPot.position.set(0.95, 0.53, 1.75);
      scene.add(miniPot);
      const miniPlant = createArecaPalm(palmLeafGeo, stemMat, leafMatA, leafMatB, 0.36, 5);
      miniPlant.position.set(0.95, 0.58, 1.75);
      scene.add(miniPlant);
      const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.09, 14), whiteWallMat);
      mug.position.set(1.42, 0.51, 2.02);
      scene.add(mug);

      // Tufted camel leather armchair facing coffee table
      const armChair = createArmchair(camelLeatherMat, darkOakMat);
      armChair.position.set(-0.95, 0, 0.65);
      armChair.rotation.y = 0.85;
      scene.add(armChair);

      // Round ivory ottoman
      const ottoman = new THREE.Mesh(
        new THREE.CylinderGeometry(0.52, 0.52, 0.4, 32),
        creamFabricMat,
      );
      ottoman.position.set(1.75, 0.22, 3.65);
      ottoman.castShadow = true;
      ottoman.receiveShadow = true;
      scene.add(ottoman);
      const ottoPlinth = new THREE.Mesh(
        new THREE.CylinderGeometry(0.49, 0.49, 0.05, 32),
        darkOakMat,
      );
      ottoPlinth.position.set(1.75, 0.025, 3.65);
      scene.add(ottoPlinth);

      // ---------------- Rear Lounge Seating Island ----------------
      const rug2 = new THREE.Mesh(
        new THREE.CylinderGeometry(2.5, 2.5, 0.025, 48),
        new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.98 }),
      );
      rug2.position.set(0.1, 0.013, -4.6);
      rug2.receiveShadow = true;
      scene.add(rug2);

      const rearSofa = createCurvedSofa(creamFabricMat, darkMullionMat);
      rearSofa.position.set(-0.2, 0, -6.2);
      rearSofa.rotation.y = 0.12;
      rearSofa.scale.setScalar(0.76);
      scene.add(rearSofa);

      const rearTable = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.05, 32), marbleMat);
      rearTable.position.set(0.25, 0.4, -4.5);
      rearTable.castShadow = true;
      scene.add(rearTable);
      const rearTableBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.38, 20), warmOakMat);
      rearTableBase.position.set(0.25, 0.19, -4.5);
      scene.add(rearTableBase);

      // ---------------- Right Window Tufted Leather Bench + Side Table ----------------
      const benchGroup = new THREE.Group();
      benchGroup.position.set(5.4, 0, 5.4);
      const benchBase = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.24, 3.8), warmOakMat);
      benchBase.position.y = 0.24;
      benchBase.castShadow = true;
      benchGroup.add(benchBase);
      for (let row = -3; row <= 3; row++) {
        for (let col = -0.24; col <= 0.24; col += 0.48) {
          const cushion = new THREE.Mesh(
            new THREE.BoxGeometry(0.45, 0.18, 0.49),
            camelLeatherMat,
          );
          cushion.position.set(col, 0.44, row * 0.52);
          cushion.castShadow = true;
          cushion.receiveShadow = true;
          benchGroup.add(cushion);
        }
      }
      scene.add(benchGroup);

      // Tiny round marble side table next to bench
      const sideTop = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.04, 24), marbleMat);
      sideTop.position.set(4.15, 0.56, 5.6);
      sideTop.castShadow = true;
      scene.add(sideTop);
      const sideLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.54, 12), darkMullionMat);
      sideLeg.position.set(4.15, 0.27, 5.6);
      scene.add(sideLeg);
      const sideFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.025, 20), warmOakMat);
      sideFoot.position.set(4.15, 0.013, 5.6);
      scene.add(sideFoot);

      // ---------------- Foreground Left Reception Desk + CLICKABLE Globe Lamp ----------------
      const desk = new THREE.Mesh(
        new THREE.BoxGeometry(1.32, 1.04, 3.55),
        new THREE.MeshStandardMaterial({ color: 0xe3dfd7, roughness: 0.72 }),
      );
      desk.position.set(-5.3, 0.52, 6.2);
      desk.castShadow = true;
      desk.receiveShadow = true;
      scene.add(desk);

      const deskMarbleTop = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.05, 3.62), marbleMat);
      deskMarbleTop.position.set(-5.3, 1.055, 6.2);
      deskMarbleTop.receiveShadow = true;
      scene.add(deskMarbleTop);

      const deskLed = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 3.55), warmLedMat);
      deskLed.position.set(-4.62, 0.035, 6.2);
      scene.add(deskLed);

      // Leather chair tucked behind reception desk
      const recChair = createArmchair(camelLeatherMat, darkOakMat);
      recChair.position.set(-6.55, 0, 5.8);
      recChair.rotation.y = Math.PI / 2 - 0.15;
      recChair.scale.setScalar(0.92);
      scene.add(recChair);

      const lampStand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.1, 0.28, 18),
        darkMullionMat,
      );
      lampStand.position.set(-4.95, 1.22, 5.4);
      lampStand.castShadow = true;
      scene.add(lampStand);

      const lampGlobe = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 24, 24),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: 0xffe4b8,
          emissiveIntensity: lighting === 'warm' ? 1.4 : 0.85,
          roughness: 0.18,
        }),
      );
      lampGlobe.position.set(-4.95, 1.54, 5.4);
      lampGlobe.userData = { interactive: 'lamp' };
      scene.add(lampGlobe);

      // ---------------- Floating Clickable 3D Design Board (Back Center) ----------------
      const boardGroup = new THREE.Group();
      boardGroup.position.set(0.5, 2.75, -8.35);

      const boardFrame = new THREE.Mesh(
        new THREE.BoxGeometry(6.6, 3.4, 0.14),
        darkMullionMat,
      );
      boardFrame.castShadow = true;
      boardFrame.receiveShadow = true;
      boardGroup.add(boardFrame);

      const boardFace = new THREE.Mesh(
        new THREE.PlaneGeometry(6.36, 3.18),
        new THREE.MeshBasicMaterial({ map: boardTex }),
      );
      boardFace.position.z = 0.075;
      boardFace.userData = { interactive: 'board' };
      boardGroup.add(boardFace);
      scene.add(boardGroup);

      [-2.5, 2.5].forEach((sx) => {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.04, 0.04, 1.1, 12),
          darkMullionMat,
        );
        post.position.set(0.5 + sx, 0.55, -8.35);
        scene.add(post);
      });

      // ---------------- Studio Vibe Props, Furnished Adjacent Rooms & Ceiling ----------------
      const mistTex = createMistTexture();
      const artTexA = createArtPrintTexture(['#dfd8cb', '#a88a68', '#262421']);
      const artTexB = createArtPrintTexture(['#d6dbd4', '#5c7352', '#c8a97e']);
      const artTexC = createArtPrintTexture(['#e2dcd2', '#35322e', '#9c8a76']);

      const addFramedArt = (
        x: number,
        y: number,
        z: number,
        rotY: number,
        tex: THREE.CanvasTexture,
        w = 1.05,
        h = 1.35,
      ) => {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        g.rotation.y = rotY;
        const frame = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.08, h + 0.08, 0.05),
          darkOakMat,
        );
        frame.castShadow = true;
        g.add(frame);
        const canvas = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78 }),
        );
        canvas.position.z = 0.028;
        g.add(canvas);
        scene.add(g);
      };

      // High architectural ceiling slab with oak slats/beams (zero sky void above)
      const ceilingSlab = new THREE.Mesh(
        new THREE.PlaneGeometry(34, 42),
        new THREE.MeshStandardMaterial({ color: 0xe6e4df, roughness: 0.92 }),
      );
      ceilingSlab.rotation.x = Math.PI / 2;
      ceilingSlab.position.set(-0.5, 13.4, 2);
      scene.add(ceilingSlab);
      for (let bz = -10; bz <= 14; bz += 4) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(22, 0.35, 0.28), warmOakMat);
        beam.position.set(0, 13.15, bz);
        scene.add(beam);
      }

      // 1. Rear wall behind camera (+Z = 16.5): Client Library & Entry Gallery (zero rear void)
      const rearWall = new THREE.Mesh(new THREE.BoxGeometry(26, 13.8, 0.5), whiteWallMat);
      rearWall.position.set(-0.5, 6.9, 16.8);
      rearWall.receiveShadow = true;
      scene.add(rearWall);

      // Walnut bookcase bays + ceramics + rolled blueprints
      const bookShelfBack = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.6, 0.15), darkOakMat);
      bookShelfBack.position.set(-1.5, 1.8, 16.45);
      scene.add(bookShelfBack);
      for (let sy = 0.5; sy <= 3.3; sy += 0.7) {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.07, 0.48), warmOakMat);
        shelf.position.set(-1.5, sy, 16.25);
        shelf.castShadow = true;
        scene.add(shelf);
        // Books & studio vessels on each shelf
        for (let bx = -4.2; bx <= 1.2; bx += 0.65) {
          if (Math.random() > 0.35) {
            const bh = 0.28 + Math.random() * 0.18;
            const bCol = [0x2c2a27, 0xa89279, 0x6f7a68, 0xd8d2c7, 0x8b6b4c][
              Math.floor(Math.random() * 5)
            ];
            const book = new THREE.Mesh(
              new THREE.BoxGeometry(0.18 + Math.random() * 0.16, bh, 0.26),
              new THREE.MeshStandardMaterial({ color: bCol, roughness: 0.78 }),
            );
            book.position.set(bx, sy + bh / 2 + 0.035, 16.22);
            scene.add(book);
          } else {
            const vase = new THREE.Mesh(
              new THREE.CylinderGeometry(0.09, 0.12, 0.28, 14),
              whiteWallMat,
            );
            vase.position.set(bx, sy + 0.175, 16.22);
            scene.add(vase);
          }
        }
      }
      // Glass studio entry double-doors beside library wall
      const entryDoorFrame = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, 3.4, 0.16),
        darkMullionMat,
      );
      entryDoorFrame.position.set(4.6, 1.7, 16.52);
      scene.add(entryDoorFrame);
      const entryDoorGlass = new THREE.Mesh(
        new THREE.PlaneGeometry(3.1, 3.2),
        glassBalustradeMat,
      );
      entryDoorGlass.rotation.y = Math.PI;
      entryDoorGlass.position.set(4.6, 1.7, 16.43);
      scene.add(entryDoorGlass);
      addFramedArt(-6.2, 2.5, 16.48, Math.PI, artTexA, 1.25, 1.6);
      addFramedArt(1.5, 7.6, 16.48, Math.PI, artTexB, 2.1, 1.4);

      // 2. Furnished Left Design Workroom (visible through colonnade glass)
      const workDesk = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.07, 5.8), warmOakMat);
      workDesk.position.set(-8.8, 0.76, -4.4);
      workDesk.castShadow = true;
      scene.add(workDesk);
      [-6.8, -4.4, -2.0].forEach((mz) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.76, 0.08), darkMullionMat);
        leg.position.set(-8.8, 0.38, mz);
        scene.add(leg);
      });
      [-5.6, -3.3].forEach((pz) => {
        const mon = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.76), darkMullionMat);
        mon.position.set(-9.05, 1.12, pz);
        scene.add(mon);
        const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.14), darkMullionMat);
        stand.position.set(-9.05, 0.85, pz);
        scene.add(stand);
        const chair = createArmchair(camelLeatherMat, darkOakMat);
        chair.position.set(-8.15, 0, pz);
        chair.rotation.y = -Math.PI / 2;
        chair.scale.setScalar(0.68);
        scene.add(chair);
      });
      // Moodboard pin-up art in workroom
      addFramedArt(-9.92, 2.25, -4.6, Math.PI / 2, artTexC, 1.6, 1.2);
      const workPendant = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.08, 4.4),
        warmLedMat,
      );
      workPendant.position.set(-8.8, 3.35, -4.4);
      scene.add(workPendant);

      // 3. Furnished Back Conference Room (behind Design Board)
      [-1.1, 0.5, 2.1].forEach((cx) => {
        [-3.25, -1.55].forEach((czOffset) => {
          const ch = createArmchair(camelLeatherMat, darkOakMat);
          ch.position.set(cx, 0, -10.8 + czOffset);
          ch.rotation.y = czOffset < -2.4 ? 0 : Math.PI;
          ch.scale.setScalar(0.68);
          scene.add(ch);
        });
      });
      const confChandelier = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 0.08, 0.18),
        warmLedMat,
      );
      confChandelier.position.set(0.5, 3.15, -13.2);
      scene.add(confChandelier);
      addFramedArt(0.5, 2.3, -15.1, 0, artTexA, 1.8, 1.25);

      // 4. Furnished Upper Mezzanine Executive Lounge
      const mezzTable = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.05, 28), marbleMat);
      mezzTable.position.set(-6.4, 5.88, -3.4);
      scene.add(mezzTable);
      const mezzTableBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.66, 16), darkOakMat);
      mezzTableBase.position.set(-6.4, 5.55, -3.4);
      scene.add(mezzTableBase);
      const mezzChairA = createArmchair(camelLeatherMat, darkOakMat);
      mezzChairA.position.set(-7.35, 5.23, -3.4);
      mezzChairA.rotation.y = Math.PI / 2;
      mezzChairA.scale.setScalar(0.75);
      scene.add(mezzChairA);
      const mezzChairB = createArmchair(camelLeatherMat, darkOakMat);
      mezzChairB.position.set(-5.45, 5.23, -3.4);
      mezzChairB.rotation.y = -Math.PI / 2;
      mezzChairB.scale.setScalar(0.75);
      scene.add(mezzChairB);
      addFramedArt(-9.9, 7.2, 1.8, Math.PI / 2, artTexB, 1.5, 1.8);
      addFramedArt(-9.9, 7.2, -3.4, Math.PI / 2, artTexA, 1.5, 1.8);

      // 5. Studio Vibe Props on Reception Counter & Coffee Table
      const laptopBase = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.018, 0.24),
        darkMullionMat,
      );
      laptopBase.position.set(-5.25, 1.09, 6.45);
      laptopBase.rotation.y = 0.22;
      scene.add(laptopBase);
      const laptopScreen = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.22, 0.012),
        darkMullionMat,
      );
      laptopScreen.position.set(-5.36, 1.19, 6.42);
      laptopScreen.rotation.y = 0.22;
      laptopScreen.rotation.z = 0.22;
      scene.add(laptopScreen);

      const artBook = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.04, 0.24),
        new THREE.MeshStandardMaterial({ color: 0x2b2824, roughness: 0.72 }),
      );
      artBook.position.set(1.22, 0.485, 1.68);
      artBook.rotation.y = -0.35;
      scene.add(artBook);

      // Subtle framed studio prints flanking the main Design Board back wall
      addFramedArt(-4.8, 2.75, -10.52, 0, artTexB, 1.35, 1.75);
      addFramedArt(5.8, 2.75, -10.52, 0, artTexC, 1.35, 1.75);

      // ---------------- Drifting Smokey Ground Mist Layers ----------------
      const mistLayers: Array<{ mesh: THREE.Mesh; speedX: number; speedZ: number; rotSpeed: number }> = [];
      const mistConfigs = [
        { y: 0.07, size: 34, opacity: lighting === 'warm' ? 0.34 : 0.26, speedX: 0.008, speedZ: 0.004, rotSpeed: 0.00018 },
        { y: 0.22, size: 30, opacity: lighting === 'warm' ? 0.26 : 0.2, speedX: -0.006, speedZ: 0.005, rotSpeed: -0.00014 },
        { y: 0.42, size: 28, opacity: lighting === 'warm' ? 0.16 : 0.12, speedX: 0.004, speedZ: -0.004, rotSpeed: 0.0001 },
      ];
      mistConfigs.forEach((cfg, idx) => {
        const texClone = mistTex.clone();
        texClone.needsUpdate = true;
        texClone.offset.set(idx * 0.27, idx * 0.19);
        const mMat = new THREE.MeshBasicMaterial({
          map: texClone,
          transparent: true,
          opacity: cfg.opacity,
          depthWrite: false,
          color: lighting === 'warm' ? 0xf5ecde : 0xeef3f7,
        });
        const mMesh = new THREE.Mesh(new THREE.PlaneGeometry(cfg.size, cfg.size), mMat);
        mMesh.rotation.x = -Math.PI / 2;
        mMesh.position.set(0, cfg.y, 1);
        scene.add(mMesh);
        mistLayers.push({ mesh: mMesh, speedX: cfg.speedX, speedZ: cfg.speedZ, rotSpeed: cfg.rotSpeed });
      });

      // ---------------- Raycasting for Clickable Board & Lamp ----------------
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      const clickables = [boardFace, lampGlobe];
      const domEl = renderer.domElement;

      onPointerMove = (e: PointerEvent) => {
        const rect = domEl.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(clickables, false);
        domEl.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
      };

      let downX = 0;
      let downY = 0;
      onPointerDown = (e: PointerEvent) => {
        downX = e.clientX;
        downY = e.clientY;
      };

      onPointerUp = (e: PointerEvent) => {
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
        const rect = domEl.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(clickables, false);
        if (hits.length > 0) {
          const target = hits[0].object.userData.interactive as string | undefined;
          if (target === 'board') onOpenBoard();
          if (target === 'lamp') onCycleLighting();
        }
      };

      domEl.addEventListener('pointermove', onPointerMove);
      domEl.addEventListener('pointerdown', onPointerDown);
      domEl.addEventListener('pointerup', onPointerUp);

      onResize = () => {
        if (!container || !renderer) return;
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      window.addEventListener('resize', onResize);

      setStatus('ready');

      const animate = () => {
        animationId = requestAnimationFrame(animate);
        controls?.update();
        // Gently drift smokey ground mist layers
        mistLayers.forEach((layer) => {
          const mat = layer.mesh.material as THREE.MeshBasicMaterial;
          if (mat.map) {
            mat.map.offset.x += layer.speedX * 0.016;
            mat.map.offset.y += layer.speedZ * 0.016;
          }
          layer.mesh.rotation.z += layer.rotSpeed;
        });
        renderer?.render(scene, camera);
      };
      animate();
    } catch {
      setStatus('error');
    }

    return () => {
      if (animationId) cancelAnimationFrame(animationId);
      if (onResize) window.removeEventListener('resize', onResize);
      if (renderer?.domElement) {
        if (onPointerMove)
          renderer.domElement.removeEventListener('pointermove', onPointerMove);
        if (onPointerDown)
          renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        if (onPointerUp)
          renderer.domElement.removeEventListener('pointerup', onPointerUp);
      }
      if (controls) controls.dispose();
      if (envRT) envRT.dispose();
      if (pmremGenerator) pmremGenerator.dispose();
      if (renderer) renderer.dispose();
    };
  }, [lighting, version, isApproved, onCycleLighting, onOpenBoard]);

  return (
    <div className="relative w-full h-screen bg-[#0A0A0B] overflow-hidden">
      <div
        ref={containerRef}
        className={`w-full h-screen transition-opacity duration-[1100ms] ease-out ${
          status === 'ready' ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <div
        className={`absolute inset-0 flex flex-col items-center justify-center bg-[#0A0A0B] text-[#F4F4F5] gap-3 z-20 transition-opacity duration-700 ${
          status === 'loading' ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="w-6 h-6 border-2 border-[#4F46E5] border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-mono text-[#A1A1AA]">
          Building sunlit architectural studio…
        </p>
      </div>
      {status === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#121215] text-[#F4F4F5] gap-3 p-6 text-center z-20">
          <p className="text-sm font-medium">3D WebGL preview unavailable in this browser.</p>
          <button
            onClick={onOpenBoard}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-[#4F46E5] text-[#F4F4F5]"
          >
            Open Flat Board View
          </button>
        </div>
      )}
    </div>
  );
}
