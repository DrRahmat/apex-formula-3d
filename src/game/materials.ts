import * as THREE from 'three';
import { TimeOfDay, WeatherMode } from './store';

export interface AsphaltPBR {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface CarbonPBR {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.0): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d')!;
  const img = octx.createImageData(w, h);
  const dst = img.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nz = 1.0;
      const len = Math.sqrt(dx * dx + dy * dy + nz * nz);
      const idx = (y * w + x) * 4;
      dst[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

let cachedAsphalt: AsphaltPBR | null = null;
export function getAsphaltPBR(anisotropy = 4): AsphaltPBR {
  if (cachedAsphalt) return cachedAsphalt;

  const size = 512;
  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const actx = albedo.getContext('2d')!;

  const height = document.createElement('canvas');
  height.width = size;
  height.height = size;
  const hctx = height.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = size;
  rough.height = size;
  const rctx = rough.getContext('2d')!;

  actx.fillStyle = '#242932';
  actx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#d0d0d0';
  rctx.fillRect(0, 0, size, size);

  // Fine mineral aggregate micro-grain
  for (let i = 0; i < 36000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = Math.random() < 0.82 ? 1.5 : 2.4;
    const v = 24 + Math.floor(Math.random() * 46);
    actx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    actx.fillRect(x, y, r, r);

    const hv = 82 + Math.floor(Math.random() * 108);
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.fillRect(x, y, r, r);

    const rv = 165 + Math.floor(Math.random() * 80);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, y, r, r);
  }

  // Subtle longitudinal surface tar seams
  actx.strokeStyle = 'rgba(12,14,18,0.35)';
  actx.lineWidth = 2;
  for (const sx of [172, 340]) {
    actx.beginPath();
    actx.moveTo(sx, 0);
    actx.lineTo(sx, size);
    actx.stroke();
  }

  // Rubberized racing line groove
  const lineGrad = actx.createLinearGradient(0, 0, size, 0);
  lineGrad.addColorStop(0, 'rgba(0,0,0,0)');
  lineGrad.addColorStop(0.22, 'rgba(0,0,0,0.3)');
  lineGrad.addColorStop(0.36, 'rgba(0,0,0,0.36)');
  lineGrad.addColorStop(0.5, 'rgba(0,0,0,0.14)');
  lineGrad.addColorStop(0.64, 'rgba(0,0,0,0.36)');
  lineGrad.addColorStop(0.78, 'rgba(0,0,0,0.3)');
  lineGrad.addColorStop(1, 'rgba(0,0,0,0)');
  actx.fillStyle = lineGrad;
  actx.fillRect(0, 0, size, size);

  const roughGrad = rctx.createLinearGradient(0, 0, size, 0);
  roughGrad.addColorStop(0, 'rgba(0,0,0,0)');
  roughGrad.addColorStop(0.3, 'rgba(65,65,65,0.38)');
  roughGrad.addColorStop(0.7, 'rgba(65,65,65,0.38)');
  roughGrad.addColorStop(1, 'rgba(0,0,0,0)');
  rctx.fillStyle = roughGrad;
  rctx.fillRect(0, 0, size, size);

  // Crisp track boundary white lines
  actx.fillStyle = '#f1f5f9';
  actx.fillRect(14, 0, 11, size);
  actx.fillRect(size - 25, 0, 11, size);

  const normalCanvas = heightToNormalCanvas(height, 2.2);

  const map = new THREE.CanvasTexture(albedo);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(rough);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = anisotropy;

  cachedAsphalt = { map, normalMap, roughnessMap };
  return cachedAsphalt;
}

let cachedCarbon: CarbonPBR | null = null;
export function getCarbonPBR(): CarbonPBR {
  if (cachedCarbon) return cachedCarbon;

  const size = 128;
  const height = document.createElement('canvas');
  height.width = size;
  height.height = size;
  const hctx = height.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = size;
  rough.height = size;
  const rctx = rough.getContext('2d')!;

  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const diag = (x / cell + y / cell) % 2 === 0;
      hctx.fillStyle = diag ? '#b8b8b8' : '#525252';
      hctx.fillRect(x, y, cell, cell);
      hctx.fillStyle = diag ? '#d8d8d8' : '#3a3a3a';
      hctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);

      rctx.fillStyle = diag ? '#4c4c4c' : '#909090';
      rctx.fillRect(x, y, cell, cell);
    }
  }

  const normalMap = new THREE.CanvasTexture(heightToNormalCanvas(height, 1.8));
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(6, 6);

  const roughnessMap = new THREE.CanvasTexture(rough);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(6, 6);

  cachedCarbon = { normalMap, roughnessMap };
  return cachedCarbon;
}

let cachedContactShadow: THREE.CanvasTexture | null = null;
export function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedContactShadow) return cachedContactShadow;
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Main underbody ambient-occlusion shadow
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(0.68, 1.0);
  const g = ctx.createRadialGradient(0, 0, 10, 0, 0, 112);
  g.addColorStop(0, 'rgba(0,0,0,0.88)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.62)');
  g.addColorStop(0.82, 'rgba(0,0,0,0.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 112, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Four tire contact patches
  for (const [tx, ty] of [
    [22, 54],
    [w - 22, 54],
    [20, h - 56],
    [w - 20, h - 56],
  ]) {
    const wg = ctx.createRadialGradient(tx, ty, 2, tx, ty, 20);
    wg.addColorStop(0, 'rgba(0,0,0,0.85)');
    wg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = wg;
    ctx.fillRect(tx - 22, ty - 22, 44, 44);
  }

  const tex = new THREE.CanvasTexture(c);
  cachedContactShadow = tex;
  return tex;
}

let cachedCatchFence: THREE.CanvasTexture | null = null;
export function getCatchFenceTexture(): THREE.CanvasTexture {
  if (cachedCatchFence) return cachedCatchFence;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  // Chain-link diagonal diamond mesh
  ctx.strokeStyle = 'rgba(203,213,225,0.42)';
  ctx.lineWidth = 1.2;
  for (let i = -128; i < 256; i += 12) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + 128, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
  }
  // Horizontal steel arrestor cables
  ctx.fillStyle = 'rgba(148,163,184,0.85)';
  for (const y of [6, 36, 68, 98, 124]) {
    ctx.fillRect(0, y, 128, 2.5);
  }
  // Vertical stanchion post at edge
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 7, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedCatchFence = tex;
  return tex;
}

const brakeBoardCache = new Map<string, THREE.CanvasTexture>();
export function getBrakeBoardTexture(label: string): THREE.CanvasTexture {
  const existing = brakeBoardCache.get(label);
  if (existing) return existing;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 80;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 128, 80);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 120, 72);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 64, 42);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  brakeBoardCache.set(label, tex);
  return tex;
}

let cachedKerbTex: THREE.CanvasTexture | null = null;
export function getKerbTexture(): THREE.CanvasTexture {
  if (cachedKerbTex) return cachedKerbTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#f8fafc';
    ctx.fillRect(0, i * 32, 64, 32);
    // Serrated bevel shadow line
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, i * 32 + 28, 64, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedKerbTex = tex;
  return tex;
}

let cachedSponsorTex: THREE.CanvasTexture | null = null;
export function getSponsorTexture(): THREE.CanvasTexture {
  if (cachedSponsorTex) return cachedSponsorTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  const labels = ['APEX GP', 'PIRELLI-X', 'CARBON', 'CHRONO'];
  const colors = ['#b91c1c', '#0369a1', '#0f172a', '#d97706'];
  const seg = c.width / labels.length;
  labels.forEach((lbl, i) => {
    ctx.fillStyle = colors[i];
    ctx.fillRect(i * seg, 0, seg, c.height);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(i * seg, 0, seg, 10);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, i * seg + seg / 2, c.height / 2 + 2);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedSponsorTex = tex;
  return tex;
}

let cachedGrassTex: THREE.CanvasTexture | null = null;
export function getGrassTexture(): THREE.CanvasTexture {
  if (cachedGrassTex) return cachedGrassTex;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2b6135';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 32) {
    ctx.fillStyle = (y / 32) % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.055)';
    ctx.fillRect(0, y, size, 16);
  }
  for (let i = 0; i < 7500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const g = 70 + Math.floor(Math.random() * 58);
    ctx.fillStyle = `rgb(${Math.floor(g * 0.48)},${g},${Math.floor(g * 0.4)})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(42, 42);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedGrassTex = tex;
  return tex;
}

let cachedGravelTex: THREE.CanvasTexture | null = null;
export function getGravelTexture(): THREE.CanvasTexture {
  if (cachedGravelTex) return cachedGravelTex;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#8b816e';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 8000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = 100 + Math.floor(Math.random() * 72);
    ctx.fillStyle = `rgb(${v},${Math.floor(v * 0.93)},${Math.floor(v * 0.8)})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedGravelTex = tex;
  return tex;
}

let cachedCrowdTex: THREE.CanvasTexture | null = null;
export function getCrowdTexture(): THREE.CanvasTexture {
  if (cachedCrowdTex) return cachedCrowdTex;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 512, 256);
  const palette = ['#ef4444', '#f8fafc', '#facc15', '#3b82f6', '#f97316', '#22c55e', '#cbd5e1', '#ec4899'];
  for (let r = 0; r < 24; r++) {
    ctx.fillStyle = r % 2 === 0 ? '#1f2937' : '#0f172a';
    ctx.fillRect(0, r * 10.6, 512, 10.6);
    for (let c = 0; c < 84; c++) {
      if (Math.random() < 0.88) {
        ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
        ctx.fillRect(c * 6 + 1, r * 10.6 + 2, 4, 6);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedCrowdTex = tex;
  return tex;
}

const envCache = new Map<string, THREE.Texture>();
export function getEnvironmentTexture(
  renderer: THREE.WebGLRenderer,
  timeOfDay: TimeOfDay,
  weather: WeatherMode
): THREE.Texture {
  const key = `${timeOfDay}-${weather}`;
  const existing = envCache.get(key);
  if (existing) return existing;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);

  if (timeOfDay === 'night') {
    grad.addColorStop(0, '#040814');
    grad.addColorStop(0.45, '#111d38');
    grad.addColorStop(0.52, '#334155');
    grad.addColorStop(1, '#090d16');
  } else if (timeOfDay === 'sunset') {
    grad.addColorStop(0, '#1e1b4b');
    grad.addColorStop(0.35, '#9a3412');
    grad.addColorStop(0.5, '#fb923c');
    grad.addColorStop(0.58, '#451a03');
    grad.addColorStop(1, '#1c1917');
  } else if (weather === 'wet') {
    grad.addColorStop(0, '#475569');
    grad.addColorStop(0.48, '#94a3b8');
    grad.addColorStop(0.54, '#334155');
    grad.addColorStop(1, '#1e293b');
  } else {
    grad.addColorStop(0, '#1d4ed8');
    grad.addColorStop(0.42, '#93c5fd');
    grad.addColorStop(0.5, '#f8fafc');
    grad.addColorStop(0.56, '#4d7c0f');
    grad.addColorStop(1, '#1a2e05');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  if (timeOfDay === 'night') {
    for (let x = 32; x < 512; x += 64) {
      const rg = ctx.createRadialGradient(x, 110, 2, x, 110, 18);
      rg.addColorStop(0, 'rgba(254,243,199,1)');
      rg.addColorStop(1, 'rgba(254,243,199,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(x - 20, 90, 40, 40);
    }
  } else {
    const sy = timeOfDay === 'sunset' ? 118 : 64;
    const rg = ctx.createRadialGradient(340, sy, 4, 340, sy, 52);
    rg.addColorStop(0, 'rgba(255,252,235,1)');
    rg.addColorStop(0.4, 'rgba(255,237,190,0.6)');
    rg.addColorStop(1, 'rgba(255,237,190,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(280, sy - 60, 120, 120);
  }

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;

  const rt = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();

  envCache.set(key, rt.texture);
  return rt.texture;
}
