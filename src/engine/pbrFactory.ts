import * as pc from 'playcanvas';
import type { LightingPresetId, MaterialFinishId } from '../types/game';
import {
  createLatheMesh,
  createLoftedHullMesh,
  createTorusMesh,
  type LoftSection,
} from './curvedMeshBuilder';

export function hexToColor(hex: string, target?: pc.Color): pc.Color {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = parseInt(full, 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  if (target) {
    target.set(r, g, b, 1);
    return target;
  }
  return new pc.Color(r, g, b, 1);
}

export interface FinishSpec {
  metalness: number;
  gloss: number;
  clearcoat: number;
  clearcoatGloss: number;
  tintMix: number;
  tintHex: string;
  textureType: 'none' | 'grid' | 'brushed' | 'carbon';
}

export const MATERIAL_FINISH_SPECS: Record<MaterialFinishId, FinishSpec> = {
  'obsidian-matte': {
    metalness: 0.42,
    gloss: 0.52,
    clearcoat: 0.28,
    clearcoatGloss: 0.78,
    tintMix: 0.12,
    tintHex: '#151922',
    textureType: 'grid',
  },
  'brushed-titanium': {
    metalness: 0.92,
    gloss: 0.78,
    clearcoat: 0.45,
    clearcoatGloss: 0.88,
    tintMix: 0.25,
    tintHex: '#7A8699',
    textureType: 'brushed',
  },
  'anodized-gold': {
    metalness: 0.94,
    gloss: 0.82,
    clearcoat: 0.65,
    clearcoatGloss: 0.92,
    tintMix: 0.35,
    tintHex: '#C6923A',
    textureType: 'brushed',
  },
  'ceramic-gloss': {
    metalness: 0.16,
    gloss: 0.94,
    clearcoat: 0.95,
    clearcoatGloss: 0.98,
    tintMix: 0.22,
    tintHex: '#DCE5F0',
    textureType: 'none',
  },
  'carbon-grid': {
    metalness: 0.62,
    gloss: 0.72,
    clearcoat: 0.72,
    clearcoatGloss: 0.9,
    tintMix: 0.18,
    tintHex: '#1D222B',
    textureType: 'carbon',
  },
};

export type ProceduralTextureKind =
  | 'grid'
  | 'track'
  | 'brushed'
  | 'carbon'
  | 'hex'
  | 'stripe'
  | 'terrain'
  | 'concrete'
  | 'water';

interface TexturePair {
  albedo: pc.Texture;
  normal: pc.Texture;
}

export interface TrackedMaterialEntry {
  material: pc.StandardMaterial;
  role: 'primary' | 'secondary' | 'accent' | 'ground' | 'hazard' | 'glass';
  baseHex: string;
}

// Fast deterministic 2D hash noise for rich organic procedural textures
function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2d(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix, iy);
  const b = hash2d(ix + 1, iy);
  const c = hash2d(ix, iy + 1);
  const d = hash2d(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2d(x: number, y: number, octaves = 3): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * valueNoise2d(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return v;
}

export class PbrFactory {
  private device: pc.GraphicsDevice;
  private texturePairs = new Map<string, TexturePair>();
  private standaloneTextures: pc.Texture[] = [];
  private contactShadowTex: pc.Texture | null = null;
  private tracked: TrackedMaterialEntry[] = [];
  private createdMaterials: pc.StandardMaterial[] = [];
  private createdMeshes: pc.Mesh[] = [];
  private animatedWaterMats: pc.StandardMaterial[] = [];

  constructor(device: pc.GraphicsDevice) {
    this.device = device;
  }

  /**
   * High-dynamic-range 512x256 procedural studio & sky reflection IBL atlas.
   * Gives metallic, clearcoat, ceramic, water, and glass materials realistic multi-angle specular depth.
   */
  public generateStudioEnvAtlas(
    skyHex = '#0D1322',
    accentHex = '#F59E0B',
    lightingId: LightingPresetId = 'atelier-warm'
  ): pc.Texture {
    const w = 512;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      const topTone =
        lightingId === 'solar-forge'
          ? '#2D1D24'
          : lightingId === 'tungsten-cool'
            ? '#13263E'
            : lightingId === 'deep-eclipse'
              ? '#101028'
              : '#1C2942';
      const horizonTone =
        lightingId === 'solar-forge'
          ? '#663B2C'
          : lightingId === 'tungsten-cool'
            ? '#2B5B84'
            : lightingId === 'deep-eclipse'
              ? '#2B234A'
              : '#3A4660';

      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0.0, topTone);
      grad.addColorStop(0.42, skyHex);
      grad.addColorStop(0.5, horizonTone);
      grad.addColorStop(0.56, '#141925');
      grad.addColorStop(1.0, '#090C12');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Radiant warm key softbox / sun halo
      const keyGrad = ctx.createRadialGradient(w * 0.28, h * 0.26, 6, w * 0.28, h * 0.26, 95);
      keyGrad.addColorStop(0, '#FFF8E8');
      keyGrad.addColorStop(0.28, 'rgba(255, 224, 168, 0.85)');
      keyGrad.addColorStop(0.65, 'rgba(245, 168, 70, 0.35)');
      keyGrad.addColorStop(1, 'rgba(245, 168, 70, 0)');
      ctx.fillStyle = keyGrad;
      ctx.fillRect(0, 0, w, h);

      // Cool cyan fill reflection strip
      const coolGrad = ctx.createRadialGradient(w * 0.76, h * 0.34, 8, w * 0.76, h * 0.34, 110);
      coolGrad.addColorStop(0, '#E0F7FF');
      coolGrad.addColorStop(0.35, 'rgba(56, 189, 248, 0.62)');
      coolGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = coolGrad;
      ctx.fillRect(0, 0, w, h);

      // Overhead architectural softbox bar (creates sleek automotive/product specular streaks)
      ctx.fillStyle = 'rgba(255, 250, 240, 0.42)';
      ctx.fillRect(w * 0.15, h * 0.12, w * 0.32, 10);
      ctx.fillStyle = 'rgba(186, 230, 253, 0.35)';
      ctx.fillRect(w * 0.56, h * 0.16, w * 0.28, 8);

      // Accent horizon rim ribbon
      const rimGrad = ctx.createLinearGradient(0, h * 0.48, 0, h * 0.54);
      rimGrad.addColorStop(0, 'rgba(255,255,255,0)');
      rimGrad.addColorStop(0.5, accentHex + '88');
      rimGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = rimGrad;
      ctx.fillRect(0, h * 0.48, w, h * 0.06);
    }

    const sourceTex = new pc.Texture(this.device, {
      width: w,
      height: h,
      format: pc.PIXELFORMAT_RGBA8,
      mipmaps: false,
      projection: pc.TEXTUREPROJECTION_EQUIRECT,
      addressU: pc.ADDRESS_REPEAT,
      addressV: pc.ADDRESS_CLAMP_TO_EDGE,
    });
    sourceTex.setSource(canvas);
    const atlas = pc.EnvLighting.generateAtlas(sourceTex);
    sourceTex.destroy();
    return atlas;
  }

  /**
   * Derives a crisp tangent-space Normal Map texture from a grayscale height canvas using Sobel gradients.
   */
  private createNormalTextureFromCanvas(heightCanvas: HTMLCanvasElement, strength = 2.4): pc.Texture {
    const size = heightCanvas.width;
    const hCtx = heightCanvas.getContext('2d');
    const outCanvas = document.createElement('canvas');
    outCanvas.width = size;
    outCanvas.height = size;
    const outCtx = outCanvas.getContext('2d');

    if (hCtx && outCtx) {
      const src = hCtx.getImageData(0, 0, size, size).data;
      const dstImg = outCtx.createImageData(size, size);
      const dst = dstImg.data;

      const sample = (x: number, y: number): number => {
        const wx = ((x % size) + size) % size;
        const wy = ((y % size) + size) % size;
        const idx = (wy * size + wx) * 4;
        return (src[idx] * 0.299 + src[idx + 1] * 0.587 + src[idx + 2] * 0.114) / 255;
      };

      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const tl = sample(x - 1, y - 1);
          const t = sample(x, y - 1);
          const tr = sample(x + 1, y - 1);
          const l = sample(x - 1, y);
          const r = sample(x + 1, y);
          const bl = sample(x - 1, y + 1);
          const b = sample(x, y + 1);
          const br = sample(x + 1, y + 1);

          const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
          const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
          const dz = 1.0;
          const invLen = 1 / Math.hypot(dx, dy, dz);

          const idx = (y * size + x) * 4;
          dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
          dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
          dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
          dst[idx + 3] = 255;
        }
      }
      outCtx.putImageData(dstImg, 0, 0);
    }

    const normalTex = new pc.Texture(this.device, {
      width: size,
      height: size,
      format: pc.PIXELFORMAT_RGBA8,
      mipmaps: true,
      anisotropy: 8,
      addressU: pc.ADDRESS_REPEAT,
      addressV: pc.ADDRESS_REPEAT,
    });
    normalTex.setSource(outCanvas);
    return normalTex;
  }

  public getProceduralTexturePair(
    kind: ProceduralTextureKind,
    accentHex = '#F59E0B'
  ): TexturePair {
    const key = `${kind}:${accentHex}`;
    const cached = this.texturePairs.get(key);
    if (cached) return cached;

    const size = 256;
    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = size;
    albedoCanvas.height = size;
    const ctx = albedoCanvas.getContext('2d');

    const heightCanvas = document.createElement('canvas');
    heightCanvas.width = size;
    heightCanvas.height = size;
    const hCtx = heightCanvas.getContext('2d');

    let normalStrength = 2.0;

    if (ctx && hCtx) {
      if (kind === 'grid') {
        normalStrength = 2.6;
        ctx.fillStyle = '#C4CDD9';
        ctx.fillRect(0, 0, size, size);
        hCtx.fillStyle = '#D8D8D8';
        hCtx.fillRect(0, 0, size, size);

        // Micro surface speckle
        for (let y = 0; y < size; y += 4) {
          for (let x = 0; x < size; x += 4) {
            const n = Math.floor((hash2d(x, y) - 0.5) * 16);
            ctx.fillStyle = n > 0 ? `rgba(255,255,255,${n * 0.008})` : `rgba(0,0,0,${-n * 0.008})`;
            ctx.fillRect(x, y, 4, 4);
          }
        }
        // Recessed architectural panel seams
        ctx.strokeStyle = 'rgba(18, 24, 34, 0.52)';
        ctx.lineWidth = 4;
        hCtx.strokeStyle = '#383838';
        hCtx.lineWidth = 5;
        for (let i = 0; i <= size; i += 64) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i, size);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, i);
          ctx.lineTo(size, i);
          ctx.stroke();

          hCtx.beginPath();
          hCtx.moveTo(i, 0);
          hCtx.lineTo(i, size);
          hCtx.stroke();
          hCtx.beginPath();
          hCtx.moveTo(0, i);
          hCtx.lineTo(size, i);
          hCtx.stroke();
        }
        // Fine chamfer highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 1;
        for (let i = 3; i < size; i += 64) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i, size);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, i);
          ctx.lineTo(size, i);
          ctx.stroke();
        }
      } else if (kind === 'track') {
        normalStrength = 2.1;
        ctx.fillStyle = '#9EA7B5';
        ctx.fillRect(0, 0, size, size);
        hCtx.fillStyle = '#808080';
        hCtx.fillRect(0, 0, size, size);
        // Asphalt aggregate pebble micro-relief
        for (let y = 0; y < size; y += 3) {
          for (let x = 0; x < size; x += 3) {
            const v = Math.floor(hash2d(x * 1.3, y * 1.3) * 255);
            ctx.fillStyle = v > 128 ? 'rgba(255,255,255,0.09)' : 'rgba(10,14,22,0.14)';
            ctx.fillRect(x, y, 3, 3);
            hCtx.fillStyle = `rgb(${v},${v},${v})`;
            hCtx.fillRect(x, y, 3, 3);
          }
        }
        // Subtle polished dark tire racing grooves
        ctx.fillStyle = 'rgba(15, 20, 30, 0.2)';
        ctx.fillRect(size * 0.24, 0, 26, size);
        ctx.fillRect(size * 0.66, 0, 26, size);
        // Illuminated edge rails
        ctx.fillStyle = accentHex;
        ctx.fillRect(8, 0, 10, size);
        ctx.fillRect(size - 18, 0, 10, size);
        // Center dashed meridian
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        for (let y = 14; y < size; y += 64) {
          ctx.fillRect(size / 2 - 3, y, 6, 32);
        }
      } else if (kind === 'brushed') {
        normalStrength = 1.6;
        ctx.fillStyle = '#D5DCE6';
        ctx.fillRect(0, 0, size, size);
        hCtx.fillStyle = '#808080';
        hCtx.fillRect(0, 0, size, size);
        for (let y = 0; y < size; y += 2) {
          const n = hash2d(13, y);
          const v = Math.round(100 + n * 110);
          ctx.fillStyle = n > 0.5 ? `rgba(255,255,255,${(n - 0.5) * 0.24})` : `rgba(0,0,0,${(0.5 - n) * 0.22})`;
          ctx.fillRect(0, y, size, 2);
          hCtx.fillStyle = `rgb(${v},${v},${v})`;
          hCtx.fillRect(0, y, size, 2);
        }
      } else if (kind === 'carbon') {
        normalStrength = 3.2;
        const step = 12;
        for (let y = 0; y < size; y += step) {
          for (let x = 0; x < size; x += step) {
            const alt = ((Math.floor(x / step) + Math.floor(y / step)) % 2) === 0;
            const g = ctx.createLinearGradient(x, y, x + step, y + step);
            if (alt) {
              g.addColorStop(0, '#4E5766');
              g.addColorStop(0.5, '#9BA6B8');
              g.addColorStop(1, '#3D4552');
            } else {
              g.addColorStop(0, '#9DA8BA');
              g.addColorStop(0.5, '#555F70');
              g.addColorStop(1, '#AEB8C8');
            }
            ctx.fillStyle = g;
            ctx.fillRect(x, y, step, step);

            hCtx.fillStyle = alt ? '#D2D2D2' : '#4C4C4C';
            hCtx.fillRect(x + 1, y + 1, step - 2, step - 2);
          }
        }
      } else if (kind === 'hex') {
        normalStrength = 2.8;
        ctx.fillStyle = '#BAC4D4';
        ctx.fillRect(0, 0, size, size);
        hCtx.fillStyle = '#DCDCDC';
        hCtx.fillRect(0, 0, size, size);
        ctx.strokeStyle = 'rgba(20, 28, 40, 0.48)';
        ctx.lineWidth = 2.5;
        hCtx.strokeStyle = '#303030';
        hCtx.lineWidth = 3.5;
        const r = 24;
        const hexH = r * Math.sqrt(3);
        for (let row = -1; row < size / hexH + 2; row++) {
          for (let col = -1; col < size / (r * 1.5) + 2; col++) {
            const cx = col * r * 1.5;
            const cy = row * hexH + (col % 2 === 0 ? 0 : hexH / 2);
            ctx.beginPath();
            hCtx.beginPath();
            for (let i = 0; i < 6; i++) {
              const a = (Math.PI / 3) * i;
              const px = cx + r * Math.cos(a);
              const py = cy + r * Math.sin(a);
              if (i === 0) {
                ctx.moveTo(px, py);
                hCtx.moveTo(px, py);
              } else {
                ctx.lineTo(px, py);
                hCtx.lineTo(px, py);
              }
            }
            ctx.closePath();
            ctx.stroke();
            hCtx.closePath();
            hCtx.stroke();
          }
        }
      } else if (kind === 'stripe') {
        normalStrength = 1.9;
        ctx.fillStyle = '#CBD3DF';
        ctx.fillRect(0, 0, size, size);
        hCtx.fillStyle = '#C4C4C4';
        hCtx.fillRect(0, 0, size, size);
        const bandW = 32;
        for (let x = 0; x < size; x += bandW) {
          const isEven = (x / bandW) % 2 === 0;
          ctx.fillStyle = isEven ? 'rgba(255,255,255,0.16)' : 'rgba(15,20,28,0.14)';
          ctx.fillRect(x, 0, bandW, size);
          // Fine wood/turf longitudinal grain
          for (let g = 0; g < bandW; g += 4) {
            const n = hash2d(x + g, 7);
            ctx.fillStyle = n > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
            ctx.fillRect(x + g, 0, 2, size);
          }
          // Plank seam groove in normal map
          hCtx.fillStyle = '#505050';
          hCtx.fillRect(x, 0, 2, size);
        }
      } else if (kind === 'terrain' || kind === 'concrete') {
        normalStrength = kind === 'terrain' ? 3.2 : 2.3;
        const imgA = ctx.createImageData(size, size);
        const imgH = hCtx.createImageData(size, size);
        const freq = kind === 'terrain' ? 6 : 10;
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const n = fbm2d((x / size) * freq, (y / size) * freq, 4);
            const fine = hash2d(x, y) * 0.14;
            const val = Math.max(0, Math.min(1, n * 0.86 + fine));
            const c = Math.round(155 + val * 85);
            const h = Math.round(val * 255);
            const idx = (y * size + x) * 4;
            imgA.data[idx] = c;
            imgA.data[idx + 1] = c;
            imgA.data[idx + 2] = c;
            imgA.data[idx + 3] = 255;
            imgH.data[idx] = h;
            imgH.data[idx + 1] = h;
            imgH.data[idx + 2] = h;
            imgH.data[idx + 3] = 255;
          }
        }
        ctx.putImageData(imgA, 0, 0);
        hCtx.putImageData(imgH, 0, 0);
        if (kind === 'concrete') {
          ctx.strokeStyle = 'rgba(18, 22, 30, 0.38)';
          ctx.lineWidth = 3;
          hCtx.strokeStyle = '#383838';
          hCtx.lineWidth = 4;
          ctx.strokeRect(1, 1, size - 2, size - 2);
          hCtx.strokeRect(1, 1, size - 2, size - 2);
          ctx.beginPath();
          ctx.moveTo(0, size / 2);
          ctx.lineTo(size, size / 2);
          ctx.stroke();
          hCtx.beginPath();
          hCtx.moveTo(0, size / 2);
          hCtx.lineTo(size, size / 2);
          hCtx.stroke();
        }
      } else if (kind === 'water') {
        normalStrength = 3.5;
        const imgA = ctx.createImageData(size, size);
        const imgH = hCtx.createImageData(size, size);
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const u = (x / size) * Math.PI * 2;
            const v = (y / size) * Math.PI * 2;
            const wave =
              Math.sin(u * 3 + Math.cos(v * 2)) * 0.35 +
              Math.cos(v * 4 - Math.sin(u * 3)) * 0.35 +
              Math.sin((u + v) * 5) * 0.2;
            const norm = wave * 0.5 + 0.5;
            const caustic = Math.pow(Math.max(0, norm), 3.0);
            const idx = (y * size + x) * 4;
            imgA.data[idx] = Math.min(255, Math.round(135 + caustic * 115));
            imgA.data[idx + 1] = Math.min(255, Math.round(185 + caustic * 70));
            imgA.data[idx + 2] = Math.min(255, Math.round(220 + caustic * 35));
            imgA.data[idx + 3] = 255;
            const hVal = Math.round(norm * 255);
            imgH.data[idx] = hVal;
            imgH.data[idx + 1] = hVal;
            imgH.data[idx + 2] = hVal;
            imgH.data[idx + 3] = 255;
          }
        }
        ctx.putImageData(imgA, 0, 0);
        hCtx.putImageData(imgH, 0, 0);
      }
    }

    const albedo = new pc.Texture(this.device, {
      width: size,
      height: size,
      format: pc.PIXELFORMAT_RGBA8,
      mipmaps: true,
      anisotropy: 8,
      addressU: pc.ADDRESS_REPEAT,
      addressV: pc.ADDRESS_REPEAT,
    });
    albedo.setSource(albedoCanvas);

    const normal = this.createNormalTextureFromCanvas(heightCanvas, normalStrength);
    const pair: TexturePair = { albedo, normal };
    this.texturePairs.set(key, pair);
    return pair;
  }

  public getProceduralTexture(kind: ProceduralTextureKind, accentHex = '#F59E0B'): pc.Texture {
    return this.getProceduralTexturePair(kind, accentHex).albedo;
  }

  public createGroundMaterial(hex: string, accentHex = '#F59E0B'): pc.StandardMaterial {
    return this.createMaterial({
      hex,
      role: 'ground',
      metalness: 0.14,
      gloss: 0.42,
      texture: 'concrete',
      tiling: [12, 12],
      accentForTex: accentHex,
    });
  }

  public createWaterMaterial(hex: string, accentHex = '#38BDF8'): pc.StandardMaterial {
    return this.createMaterial({
      hex,
      role: 'glass',
      metalness: 0.25,
      gloss: 0.9,
      clearcoat: 0.85,
      texture: 'water',
      tiling: [18, 18],
      accentForTex: accentHex,
    });
  }

  public createEmissiveMaterial(hex: string, intensity = 1.6): pc.StandardMaterial {
    return this.createMaterial({
      hex,
      role: 'accent',
      metalness: 0.2,
      gloss: 0.72,
      emissiveHex: hex,
      emissiveIntensity: intensity,
    });
  }

  public createMaterial(opts: {
    hex: string;
    role?: TrackedMaterialEntry['role'];
    finish?: MaterialFinishId;
    metalness?: number;
    gloss?: number;
    clearcoat?: number;
    clearcoatGloss?: number;
    bumpiness?: number;
    emissiveHex?: string;
    emissiveIntensity?: number;
    texture?: ProceduralTextureKind;
    tiling?: [number, number];
    opacity?: number;
    accentForTex?: string;
    useVertexColor?: boolean;
  }): pc.StandardMaterial {
    const mat = new pc.StandardMaterial();
    mat.useMetalness = true;

    const spec = opts.finish ? MATERIAL_FINISH_SPECS[opts.finish] : null;
    const baseColor = hexToColor(opts.hex);
    if (spec && (opts.role === 'primary' || opts.role === 'secondary')) {
      const tint = hexToColor(spec.tintHex);
      baseColor.lerp(baseColor, tint, spec.tintMix);
    }

    mat.diffuse = baseColor;
    mat.metalness = opts.metalness ?? spec?.metalness ?? 0.45;
    mat.gloss = opts.gloss ?? spec?.gloss ?? 0.65;

    // Showcase-grade Clearcoat lacquer sheen on high-gloss, ceramic, metallic & automotive surfaces
    const cc = opts.clearcoat ?? spec?.clearcoat ?? (mat.gloss >= 0.78 ? 0.55 : 0.0);
    if (cc > 0.01) {
      mat.clearCoat = cc;
      mat.clearCoatGloss = opts.clearcoatGloss ?? spec?.clearcoatGloss ?? 0.88;
    }

    if (opts.useVertexColor) {
      mat.diffuseVertexColor = true;
    }

    if (opts.emissiveHex) {
      mat.emissive = hexToColor(opts.emissiveHex);
      mat.emissiveIntensity = opts.emissiveIntensity ?? 1.5;
    }

    const texKind =
      opts.texture ??
      (spec && spec.textureType !== 'none' && opts.role === 'primary'
        ? spec.textureType
        : undefined);

    if (texKind) {
      const pair = this.getProceduralTexturePair(texKind, opts.accentForTex ?? opts.hex);
      mat.diffuseMap = pair.albedo;
      mat.normalMap = pair.normal;
      mat.bumpiness = opts.bumpiness ?? (texKind === 'water' ? 0.85 : texKind === 'terrain' ? 0.75 : 0.52);
      if (opts.tiling) {
        mat.diffuseMapTiling.set(opts.tiling[0], opts.tiling[1]);
        mat.normalMapTiling.set(opts.tiling[0], opts.tiling[1]);
      }
    }

    if (typeof opts.opacity === 'number' && opts.opacity < 1) {
      mat.opacity = opts.opacity;
      mat.blendType = pc.BLEND_NORMAL;
      mat.depthWrite = false;
    }

    mat.update();
    this.createdMaterials.push(mat);
    if (opts.role) {
      this.tracked.push({
        material: mat,
        role: opts.role,
        baseHex: opts.hex,
      });
    }
    return mat;
  }

  public updateTrackedStudio(finishId: MaterialFinishId, accentHex: string): void {
    const spec = MATERIAL_FINISH_SPECS[finishId];
    const tint = hexToColor(spec.tintHex);
    const accentColor = hexToColor(accentHex);

    for (const entry of this.tracked) {
      const mat = entry.material;
      if (entry.role === 'primary' || entry.role === 'secondary') {
        const base = hexToColor(entry.baseHex);
        base.lerp(base, tint, spec.tintMix);
        mat.diffuse.copy(base);
        mat.metalness = spec.metalness;
        mat.gloss = spec.gloss;
        mat.clearCoat = spec.clearcoat;
        mat.clearCoatGloss = spec.clearcoatGloss;
        if (entry.role === 'primary') {
          if (spec.textureType === 'none') {
            mat.diffuseMap = null;
            mat.normalMap = null;
          } else {
            const pair = this.getProceduralTexturePair(spec.textureType, accentHex);
            mat.diffuseMap = pair.albedo;
            mat.normalMap = pair.normal;
            mat.bumpiness = 0.55;
          }
        }
        mat.update();
      } else if (entry.role === 'accent') {
        mat.diffuse.copy(accentColor);
        mat.emissive.copy(accentColor);
        mat.update();
      }
    }
  }

  /**
   * Animates any shimmering water planes registered in the current scene.
   */
  public updateAnimatedSurfaces(dt: number): void {
    for (const mat of this.animatedWaterMats) {
      mat.normalMapOffset.x = (mat.normalMapOffset.x + dt * 0.045) % 1;
      mat.normalMapOffset.y = (mat.normalMapOffset.y + dt * 0.032) % 1;
      mat.diffuseMapOffset.x = (mat.diffuseMapOffset.x + dt * 0.022) % 1;
      mat.update();
    }
  }

  public addPart(
    parent: pc.Entity,
    type: 'box' | 'sphere' | 'cylinder' | 'cone' | 'capsule' | 'plane',
    pos: [number, number, number],
    scale: [number, number, number],
    material: pc.StandardMaterial,
    rot?: [number, number, number],
    castShadows = true
  ): pc.Entity {
    const e = new pc.Entity();
    e.addComponent('render', {
      type,
      material,
      castShadows,
      receiveShadows: true,
    });
    e.setLocalPosition(pos[0], pos[1], pos[2]);
    e.setLocalScale(scale[0], scale[1], scale[2]);
    if (rot) e.setLocalEulerAngles(rot[0], rot[1], rot[2]);
    parent.addChild(e);
    return e;
  }

  public addMeshPart(
    parent: pc.Entity,
    mesh: pc.Mesh,
    pos: [number, number, number],
    scale: [number, number, number],
    material: pc.StandardMaterial,
    rot?: [number, number, number],
    castShadows = true
  ): pc.Entity {
    const e = new pc.Entity();
    const mi = new pc.MeshInstance(mesh, material);
    e.addComponent('render', {
      meshInstances: [mi],
      castShadows,
      receiveShadows: true,
    });
    e.setLocalPosition(pos[0], pos[1], pos[2]);
    e.setLocalScale(scale[0], scale[1], scale[2]);
    if (rot) e.setLocalEulerAngles(rot[0], rot[1], rot[2]);
    parent.addChild(e);
    return e;
  }

  public createLathe(profile: Array<[number, number]>, segments = 24): pc.Mesh {
    const mesh = createLatheMesh(this.device, profile, segments);
    this.createdMeshes.push(mesh);
    return mesh;
  }

  public createLoftedHull(sections: LoftSection[], radialSegments = 20): pc.Mesh {
    const mesh = createLoftedHullMesh(this.device, sections, radialSegments);
    this.createdMeshes.push(mesh);
    return mesh;
  }

  public createTorus(
    majorRadius: number,
    minorRadius: number,
    radialSegs = 14,
    tubularSegs = 28
  ): pc.Mesh {
    const mesh = createTorusMesh(this.device, majorRadius, minorRadius, radialSegs, tubularSegs);
    this.createdMeshes.push(mesh);
    return mesh;
  }

  public buildSmoothWheel(
    parent: pc.Entity,
    pos: [number, number, number],
    radius: number,
    tireThickness: number,
    tireMat: pc.StandardMaterial,
    rimMat: pc.StandardMaterial,
    caliperMat?: pc.StandardMaterial
  ): pc.Entity {
    const wheel = new pc.Entity('SmoothWheel');
    wheel.setLocalPosition(pos[0], pos[1], pos[2]);
    const tireMesh = this.createTorus(radius - tireThickness * 0.5, tireThickness * 0.65, 14, 26);
    const rimMesh = this.createTorus(radius * 0.62, tireThickness * 0.25, 10, 20);
    // Torus lies in XZ plane; rotate 90° around Z so wheel rolls along Z axis (axle along X)
    this.addMeshPart(wheel, tireMesh, [0, 0, 0], [1, 1, 1], tireMat, [0, 0, 90]);
    this.addMeshPart(wheel, rimMesh, [0, 0, 0], [1, 1, 1], rimMat, [0, 0, 90]);
    this.addPart(wheel, 'cylinder', [0, 0, 0], [radius * 0.42, tireThickness * 0.9, radius * 0.42], rimMat, [0, 0, 90]);
    if (caliperMat) {
      this.addPart(wheel, 'box', [0, 0.04, -radius * 0.32], [tireThickness * 0.45, radius * 0.34, radius * 0.26], caliperMat, undefined, false);
    }
    parent.addChild(wheel);
    return wheel;
  }

  public buildCurvedBowlingPinMesh(): pc.Mesh {
    return this.createLathe(
      [
        [0.001, 0.0],
        [0.095, 0.0],
        [0.145, 0.14],
        [0.165, 0.28],
        [0.135, 0.42],
        [0.072, 0.56],
        [0.068, 0.64],
        [0.105, 0.74],
        [0.092, 0.84],
        [0.045, 0.9],
        [0.001, 0.92],
      ],
      22
    );
  }

  /**
   * Builds a true sculpted smooth-shaded PlayCanvas procedural terrain mesh with vertex colors & normal map.
   */
  public buildSculptedTerrain(
    parent: pc.Entity,
    opts: {
      width: number;
      depth: number;
      segsX: number;
      segsZ: number;
      heightFn: (x: number, z: number) => number;
      colorFn: (x: number, y: number, z: number) => [number, number, number];
      tiling?: [number, number];
      gloss?: number;
    }
  ): pc.Entity {
    const { width, depth, segsX, segsZ, heightFn, colorFn } = opts;
    const vertsPerRow = segsX + 1;
    const vertsPerCol = segsZ + 1;
    const positions: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    for (let iz = 0; iz < vertsPerCol; iz++) {
      const vz = iz / segsZ;
      const z = (vz - 0.5) * depth;
      for (let ix = 0; ix < vertsPerRow; ix++) {
        const vx = ix / segsX;
        const x = (vx - 0.5) * width;
        const y = heightFn(x, z);
        positions.push(x, y, z);
        uvs.push(vx, vz);
        const [r, g, b] = colorFn(x, y, z);
        colors.push(r, g, b, 1);
      }
    }

    for (let iz = 0; iz < segsZ; iz++) {
      for (let ix = 0; ix < segsX; ix++) {
        const a = iz * vertsPerRow + ix;
        const b = a + 1;
        const c = a + vertsPerRow;
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    const normals = pc.calculateNormals(positions, indices);
    const mesh = new pc.Mesh(this.device);
    mesh.setPositions(positions);
    mesh.setNormals(normals);
    mesh.setUvs(0, uvs);
    mesh.setColors(colors);
    mesh.setIndices(indices);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    this.createdMeshes.push(mesh);

    const mat = this.createMaterial({
      hex: '#FFFFFF',
      texture: 'terrain',
      tiling: opts.tiling ?? [16, 16],
      metalness: 0.12,
      gloss: opts.gloss ?? 0.44,
      bumpiness: 0.65,
      useVertexColor: true,
    });

    const entity = new pc.Entity('SculptedTerrain');
    const mi = new pc.MeshInstance(mesh, mat);
    entity.addComponent('render', {
      meshInstances: [mi],
      castShadows: false,
      receiveShadows: true,
    });
    parent.addChild(entity);
    return entity;
  }

  /**
   * Creates an animated high-clearcoat normal-mapped glistening water plane.
   */
  public buildWaterPlane(
    parent: pc.Entity,
    pos: [number, number, number],
    width: number,
    depth: number,
    tintHex = '#0EA5E9',
    tiling: [number, number] = [8, 8]
  ): pc.Entity {
    const mat = this.createMaterial({
      hex: tintHex,
      texture: 'water',
      tiling,
      metalness: 0.35,
      gloss: 0.96,
      clearcoat: 1.0,
      clearcoatGloss: 0.98,
      bumpiness: 0.9,
      opacity: 0.84,
      emissiveHex: tintHex,
      emissiveIntensity: 0.18,
    });
    this.animatedWaterMats.push(mat);
    return this.addPart(parent, 'plane', pos, [width, 1, depth], mat, undefined, false);
  }

  /**
   * Creates a soft radial contact shadow disc that grounds heroes, vehicles, trees, and structures.
   */
  public addContactShadow(parent: pc.Entity, radius: number, yOffset = 0.025, opacity = 0.5): pc.Entity {
    if (!this.contactShadowTex) {
      const size = 128;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
        g.addColorStop(0, 'rgba(0,0,0,0.88)');
        g.addColorStop(0.55, 'rgba(0,0,0,0.42)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
      }
      const tex = new pc.Texture(this.device, {
        width: size,
        height: size,
        format: pc.PIXELFORMAT_RGBA8,
        mipmaps: false,
      });
      tex.setSource(canvas);
      this.contactShadowTex = tex;
    }

    const mat = new pc.StandardMaterial();
    mat.useLighting = false;
    mat.diffuse = new pc.Color(0, 0, 0);
    mat.opacityMap = this.contactShadowTex;
    mat.opacityMapChannel = 'a';
    mat.opacity = opacity;
    mat.blendType = pc.BLEND_NORMAL;
    mat.depthWrite = false;
    mat.update();
    this.createdMaterials.push(mat);

    return this.addPart(parent, 'plane', [0, yOffset, 0], [radius * 2, 1, radius * 2], mat, undefined, false);
  }

  /**
   * Builds a multi-tier botanical evergreen/canopy tree with flared trunk & contact shadow.
   */
  public buildDetailedTree(
    parent: pc.Entity,
    pos: [number, number, number],
    scale = 1,
    foliageHex = '#1F5E3B',
    trunkHex = '#4E3829'
  ): pc.Entity {
    const root = new pc.Entity('DetailedTree');
    const trunkMat = this.createMaterial({
      hex: trunkHex,
      texture: 'terrain',
      tiling: [2, 3],
      metalness: 0.05,
      gloss: 0.25,
    });
    const darkFoliage = this.createMaterial({
      hex: foliageHex,
      texture: 'terrain',
      tiling: [3, 3],
      metalness: 0.06,
      gloss: 0.36,
    });
    const lightFoliage = this.createMaterial({
      hex: foliageHex,
      emissiveHex: foliageHex,
      emissiveIntensity: 0.14,
      metalness: 0.08,
      gloss: 0.44,
    });

    this.addContactShadow(root, 2.2 * scale, 0.03, 0.42);
    this.addPart(root, 'cylinder', [0, 0.9 * scale, 0], [0.46 * scale, 1.8 * scale, 0.46 * scale], trunkMat);
    this.addPart(root, 'cone', [0, 2.3 * scale, 0], [2.7 * scale, 2.4 * scale, 2.7 * scale], darkFoliage, [0, 12, 0]);
    this.addPart(root, 'cone', [0, 3.6 * scale, 0], [2.1 * scale, 2.2 * scale, 2.1 * scale], lightFoliage, [0, 48, 0]);
    this.addPart(root, 'cone', [0, 4.7 * scale, 0], [1.35 * scale, 1.8 * scale, 1.35 * scale], lightFoliage, [0, 82, 0]);

    root.setPosition(pos[0], pos[1], pos[2]);
    parent.addChild(root);
    return root;
  }

  /**
   * Builds a sleek glowing architectural light pylon with volumetric spotlight cone.
   */
  public buildLightPylon(
    parent: pc.Entity,
    pos: [number, number, number],
    height: number,
    accentHex: string,
    rotY = 0
  ): pc.Entity {
    const root = new pc.Entity('LightPylon');
    const poleMat = this.createMaterial({
      hex: '#222836',
      texture: 'brushed',
      metalness: 0.88,
      gloss: 0.78,
    });
    const lampMat = this.createMaterial({
      hex: accentHex,
      role: 'accent',
      emissiveHex: accentHex,
      emissiveIntensity: 2.6,
    });
    const beamMat = this.createMaterial({
      hex: accentHex,
      emissiveHex: accentHex,
      emissiveIntensity: 1.2,
      opacity: 0.12,
    });
    beamMat.blendType = pc.BLEND_ADDITIVEALPHA;
    beamMat.update();

    this.addPart(root, 'cylinder', [0, height * 0.5, 0], [0.22, height, 0.22], poleMat);
    this.addPart(root, 'box', [0, height, 0.65], [0.35, 0.14, 1.5], poleMat);
    this.addPart(root, 'box', [0, height - 0.08, 1.15], [0.42, 0.08, 0.65], lampMat, undefined, false);
    this.addPart(root, 'cone', [0, height * 0.48, 1.15], [2.6, height * 0.96, 2.6], beamMat, undefined, false);

    root.setPosition(pos[0], pos[1], pos[2]);
    root.setEulerAngles(0, rotY, 0);
    parent.addChild(root);
    return root;
  }

  /**
   * Creates an additive translucent volumetric shaft (beacons, stadium floods, showroom cones).
   */
  public buildVolumetricBeam(
    parent: pc.Entity,
    pos: [number, number, number],
    radius: number,
    height: number,
    colorHex: string,
    opacity = 0.16
  ): pc.Entity {
    const mat = this.createMaterial({
      hex: colorHex,
      emissiveHex: colorHex,
      emissiveIntensity: 1.6,
      opacity,
    });
    mat.blendType = pc.BLEND_ADDITIVEALPHA;
    mat.update();
    return this.addPart(parent, 'cone', pos, [radius * 2, height, radius * 2], mat, undefined, false);
  }

  public buildHoverRacer(
    primaryHex: string,
    secondaryHex: string,
    accentHex: string,
    finish: MaterialFinishId
  ): pc.Entity {
    const root = new pc.Entity('HoverRacer');
    const hullMat = this.createMaterial({
      hex: primaryHex,
      role: 'primary',
      finish,
      metalness: 0.72,
      gloss: 0.92,
      clearcoat: 1.0,
      clearcoatGloss: 0.98,
    });
    const trimMat = this.createMaterial({
      hex: secondaryHex,
      role: 'secondary',
      finish,
      texture: 'carbon',
      metalness: 0.78,
      gloss: 0.84,
    });
    const glassMat = this.createMaterial({
      hex: '#0D1522',
      role: 'glass',
      metalness: 0.28,
      gloss: 0.98,
      clearcoat: 1.0,
      clearcoatGloss: 1.0,
      emissiveHex: '#1E3A5F',
      emissiveIntensity: 0.42,
    });
    const glowMat = this.createMaterial({
      hex: accentHex,
      role: 'accent',
      emissiveHex: accentHex,
      emissiveIntensity: 2.8,
      metalness: 0.2,
      gloss: 0.92,
    });
    const tireMat = this.createMaterial({ hex: '#14171F', metalness: 0.18, gloss: 0.35 });
    const rimMat = this.createMaterial({ hex: '#D8E2F0', metalness: 0.95, gloss: 0.92, clearcoat: 0.8 });
    const caliperMat = this.createMaterial({ hex: '#EF4444', emissiveHex: '#EF4444', emissiveIntensity: 0.7 });

    this.addContactShadow(root, 1.95, 0.03, 0.58);

    // Smooth sculpted aerodynamic supercar body loft (zero blocky boxes!)
    const bodyMesh = this.createLoftedHull([
      { z: -2.05, rx: 0.04, ry: 0.04, yOff: 0.24, flatBottom: 1 },
      { z: -1.78, rx: 0.72, ry: 0.22, yOff: 0.32, flatBottom: 1 },
      { z: -1.15, rx: 0.92, ry: 0.34, yOff: 0.40, flatBottom: 1 },
      { z: -0.35, rx: 0.88, ry: 0.42, yOff: 0.44, flatBottom: 1 },
      { z: 0.55, rx: 0.96, ry: 0.46, yOff: 0.46, flatBottom: 1 },
      { z: 1.48, rx: 0.92, ry: 0.38, yOff: 0.44, flatBottom: 1 },
      { z: 1.92, rx: 0.72, ry: 0.26, yOff: 0.38, flatBottom: 1 },
      { z: 2.02, rx: 0.04, ry: 0.04, yOff: 0.34, flatBottom: 1 },
    ], 24);
    this.addMeshPart(root, bodyMesh, [0, 0, 0], [1, 1, 1], hullMat);

    // Sculpted teardrop panoramic glass cockpit canopy
    const canopyMesh = this.createLoftedHull([
      { z: -0.88, rx: 0.03, ry: 0.02, yOff: 0.62, flatBottom: 1 },
      { z: -0.52, rx: 0.56, ry: 0.28, yOff: 0.68, flatBottom: 1 },
      { z: 0.05, rx: 0.62, ry: 0.34, yOff: 0.74, flatBottom: 1 },
      { z: 0.82, rx: 0.50, ry: 0.22, yOff: 0.68, flatBottom: 1 },
      { z: 1.32, rx: 0.04, ry: 0.02, yOff: 0.60, flatBottom: 1 },
    ], 18);
    this.addMeshPart(root, canopyMesh, [0, 0, 0], [1, 1, 1], glassMat);

    // 4 real curved torus tires with brushed alloy rims & red brake calipers
    this.buildSmoothWheel(root, [-0.88, 0.33, -1.16], 0.33, 0.22, tireMat, rimMat, caliperMat);
    this.buildSmoothWheel(root, [0.88, 0.33, -1.16], 0.33, 0.22, tireMat, rimMat, caliperMat);
    this.buildSmoothWheel(root, [-0.92, 0.36, 1.12], 0.36, 0.26, tireMat, rimMat, caliperMat);
    this.buildSmoothWheel(root, [0.92, 0.36, 1.12], 0.36, 0.26, tireMat, rimMat, caliperMat);

    // Curved rear aero wing + glowing taillight blade + twin exhaust rings
    const wingMesh = this.createLoftedHull([
      { z: 1.48, rx: 0.96, ry: 0.04, yOff: 0.92, flatBottom: 0.5 },
      { z: 1.72, rx: 0.98, ry: 0.055, yOff: 0.96, flatBottom: 0.5 },
      { z: 1.92, rx: 0.94, ry: 0.03, yOff: 0.93, flatBottom: 0.5 },
    ], 14);
    this.addMeshPart(root, wingMesh, [0, 0, 0], [1, 1, 1], trimMat);
    this.addPart(root, 'capsule', [-0.48, 0.72, 1.66], [0.06, 0.42, 0.14], trimMat, [14, 0, 0]);
    this.addPart(root, 'capsule', [0.48, 0.72, 1.66], [0.06, 0.42, 0.14], trimMat, [14, 0, 0]);

    const nozzleMesh = this.createTorus(0.14, 0.045, 10, 18);
    this.addMeshPart(root, nozzleMesh, [-0.32, 0.36, 1.96], [1, 1, 1], glowMat, [90, 0, 0], false);
    this.addMeshPart(root, nozzleMesh, [0.32, 0.36, 1.96], [1, 1, 1], glowMat, [90, 0, 0], false);

    return root;
  }

  public buildStarFighter(
    primaryHex: string,
    secondaryHex: string,
    accentHex: string,
    finish: MaterialFinishId
  ): pc.Entity {
    const root = new pc.Entity('StarFighter');
    const hullMat = this.createMaterial({
      hex: primaryHex,
      role: 'primary',
      finish,
      clearcoat: 0.92,
      clearcoatGloss: 0.95,
    });
    const wingMat = this.createMaterial({
      hex: secondaryHex,
      role: 'secondary',
      finish,
      texture: 'carbon',
    });
    const glassMat = this.createMaterial({
      hex: '#0F1B2E',
      role: 'glass',
      metalness: 0.25,
      gloss: 0.98,
      clearcoat: 1.0,
    });
    const glowMat = this.createMaterial({
      hex: accentHex,
      role: 'accent',
      emissiveHex: accentHex,
      emissiveIntensity: 2.8,
    });

    // Smooth lofted needle-nose aerospace fuselage
    const fuselage = this.createLoftedHull([
      { z: -2.2, rx: 0.02, ry: 0.02, yOff: 0.34 },
      { z: -1.45, rx: 0.32, ry: 0.18, yOff: 0.35, flatBottom: 0.6 },
      { z: -0.45, rx: 0.48, ry: 0.28, yOff: 0.38, flatBottom: 0.7 },
      { z: 0.55, rx: 0.52, ry: 0.26, yOff: 0.36, flatBottom: 0.7 },
      { z: 1.32, rx: 0.34, ry: 0.22, yOff: 0.35 },
      { z: 1.4, rx: 0.04, ry: 0.04, yOff: 0.35 },
    ], 22);
    this.addMeshPart(root, fuselage, [0, 0, 0], [1, 1, 1], hullMat);

    // Bubble glass jet canopy
    const canopy = this.createLoftedHull([
      { z: -0.95, rx: 0.02, ry: 0.02, yOff: 0.52 },
      { z: -0.35, rx: 0.28, ry: 0.22, yOff: 0.56, flatBottom: 1 },
      { z: 0.38, rx: 0.22, ry: 0.15, yOff: 0.54, flatBottom: 1 },
      { z: 0.72, rx: 0.02, ry: 0.02, yOff: 0.50 },
    ], 16);
    this.addMeshPart(root, canopy, [0, 0, 0], [1, 1, 1], glassMat);

    // Tapered airfoil swept wings
    const wingMesh = this.createLoftedHull([
      { z: -0.42, rx: 0.42, ry: 0.06, yOff: 0.34 },
      { z: 0.18, rx: 1.95, ry: 0.065, yOff: 0.32 },
      { z: 0.85, rx: 1.65, ry: 0.045, yOff: 0.30 },
      { z: 1.05, rx: 0.48, ry: 0.03, yOff: 0.30 },
    ], 14);
    this.addMeshPart(root, wingMesh, [0, 0, 0], [1, 1, 1], wingMat);

    // Twin laser pods + afterburner ring
    this.addPart(root, 'capsule', [-1.82, 0.32, -0.02], [0.14, 1.15, 0.14], wingMat, [90, 0, 0]);
    this.addPart(root, 'capsule', [1.82, 0.32, -0.02], [0.14, 1.15, 0.14], wingMat, [90, 0, 0]);
    this.addPart(root, 'sphere', [-1.82, 0.32, -0.62], [0.18, 0.18, 0.18], glowMat, undefined, false);
    this.addPart(root, 'sphere', [1.82, 0.32, -0.62], [0.18, 0.18, 0.18], glowMat, undefined, false);

    const thruster = this.createTorus(0.24, 0.07, 12, 22);
    this.addMeshPart(root, thruster, [0, 0.35, 1.32], [1, 1, 1], glowMat, [90, 0, 0], false);

    return root;
  }

  public buildTankActor(
    primaryHex: string,
    secondaryHex: string,
    accentHex: string,
    finish: MaterialFinishId,
    isEnemy = false
  ): { root: pc.Entity; turret: pc.Entity } {
    const root = new pc.Entity(isEnemy ? 'EnemyTank' : 'PlayerTank');
    const hullMat = this.createMaterial({
      hex: isEnemy ? '#2D1A1E' : primaryHex,
      role: isEnemy ? 'hazard' : 'primary',
      finish,
      clearcoat: 0.65,
    });
    const treadMat = this.createMaterial({
      hex: '#161A22',
      role: isEnemy ? undefined : 'secondary',
      texture: 'carbon',
      metalness: 0.65,
      gloss: 0.45,
    });
    const glowMat = this.createMaterial({
      hex: isEnemy ? '#EF4444' : accentHex,
      role: isEnemy ? 'hazard' : 'accent',
      emissiveHex: isEnemy ? '#EF4444' : accentHex,
      emissiveIntensity: 2.5,
    });

    this.addContactShadow(root, 1.42, 0.025, 0.54);

    // Sloped stealth-armor lofted hull instead of flat cube
    const hullMesh = this.createLoftedHull([
      { z: -1.05, rx: 0.48, ry: 0.12, yOff: 0.32, flatBottom: 1 },
      { z: -0.62, rx: 0.72, ry: 0.28, yOff: 0.40, flatBottom: 1 },
      { z: 0.58, rx: 0.74, ry: 0.30, yOff: 0.42, flatBottom: 1 },
      { z: 1.02, rx: 0.54, ry: 0.18, yOff: 0.38, flatBottom: 1 },
    ], 16);
    this.addMeshPart(root, hullMesh, [0, 0, 0], [1, 1, 1], hullMat);

    // Sculpted armored side tracks with road-wheel rollers
    this.addPart(root, 'capsule', [-0.76, 0.26, 0], [0.34, 1.78, 0.4], treadMat, [90, 0, 0]);
    this.addPart(root, 'capsule', [0.76, 0.26, 0], [0.34, 1.78, 0.4], treadMat, [90, 0, 0]);

    const turret = new pc.Entity('Turret');
    turret.setLocalPosition(0, 0.68, 0);
    root.addChild(turret);

    // Lathe-turned rounded composite turret cupola + rifled barrel
    const domeMesh = this.createLathe([
      [0.01, 0.0],
      [0.54, 0.02],
      [0.52, 0.22],
      [0.36, 0.36],
      [0.01, 0.38],
    ], 18);
    this.addMeshPart(turret, domeMesh, [0, -0.05, 0], [1.0, 1.0, 1.18], hullMat);
    this.addPart(turret, 'cylinder', [0, 0.14, -0.88], [0.16, 1.25, 0.16], treadMat, [90, 0, 0]);
    const muzzleRing = this.createTorus(0.11, 0.035, 10, 18);
    this.addMeshPart(turret, muzzleRing, [0, 0.14, -1.48], [1, 1, 1], glowMat, [90, 0, 0], false);

    return { root, turret };
  }

  public buildSkyGlider(
    primaryHex: string,
    secondaryHex: string,
    accentHex: string,
    finish: MaterialFinishId
  ): pc.Entity {
    const root = new pc.Entity('SkyGlider');
    const bodyMat = this.createMaterial({
      hex: primaryHex,
      role: 'primary',
      finish,
      clearcoat: 0.95,
      clearcoatGloss: 0.98,
    });
    const wingMat = this.createMaterial({
      hex: secondaryHex,
      role: 'secondary',
      finish,
      gloss: 0.9,
      clearcoat: 0.85,
    });
    const glowMat = this.createMaterial({
      hex: accentHex,
      role: 'accent',
      emissiveHex: accentHex,
      emissiveIntensity: 2.4,
    });

    // Smooth teardrop composite glider pod
    const pod = this.createLoftedHull([
      { z: -1.35, rx: 0.02, ry: 0.02, yOff: 0.25 },
      { z: -0.65, rx: 0.26, ry: 0.22, yOff: 0.28 },
      { z: 0.15, rx: 0.24, ry: 0.20, yOff: 0.27 },
      { z: 1.45, rx: 0.06, ry: 0.06, yOff: 0.32 },
    ], 18);
    this.addMeshPart(root, pod, [0, 0, 0], [1, 1, 1], bodyMat);

    // Swept high-aspect airfoil sailplane wings
    const wing = this.createLoftedHull([
      { z: -0.25, rx: 0.35, ry: 0.04, yOff: 0.32 },
      { z: 0.08, rx: 2.75, ry: 0.055, yOff: 0.36 },
      { z: 0.38, rx: 2.55, ry: 0.035, yOff: 0.36 },
      { z: 0.55, rx: 0.35, ry: 0.025, yOff: 0.32 },
    ], 14);
    this.addMeshPart(root, wing, [0, 0, 0], [1, 1, 1], wingMat);

    this.addPart(root, 'capsule', [-2.68, 0.5, 0.24], [0.08, 0.42, 0.24], glowMat, [0, 0, 18], false);
    this.addPart(root, 'capsule', [2.68, 0.5, 0.24], [0.08, 0.42, 0.24], glowMat, [0, 0, -18], false);
    this.addPart(root, 'capsule', [-0.36, 0.52, 1.25], [0.06, 0.72, 0.22], wingMat, [0, 0, 56]);
    this.addPart(root, 'capsule', [0.36, 0.52, 1.25], [0.06, 0.72, 0.22], wingMat, [0, 0, -56]);

    return root;
  }

  public buildStriderRunner(
    primaryHex: string,
    secondaryHex: string,
    accentHex: string,
    finish: MaterialFinishId
  ): { root: pc.Entity; leftLeg: pc.Entity; rightLeg: pc.Entity } {
    const root = new pc.Entity('StriderRunner');
    const armorMat = this.createMaterial({
      hex: primaryHex,
      role: 'primary',
      finish,
      clearcoat: 0.85,
    });
    const jointMat = this.createMaterial({
      hex: secondaryHex,
      role: 'secondary',
      finish,
      texture: 'carbon',
    });
    const visorMat = this.createMaterial({
      hex: accentHex,
      role: 'accent',
      emissiveHex: accentHex,
      emissiveIntensity: 2.6,
    });

    this.addContactShadow(root, 0.75, 0.02, 0.48);

    // Sculpted athletic lathe torso & aerodynamic helmet (zero blocky cubes)
    const torso = this.createLathe([
      [0.01, 0.66],
      [0.24, 0.70],
      [0.28, 0.96],
      [0.36, 1.26],
      [0.24, 1.38],
      [0.01, 1.40],
    ], 18);
    this.addMeshPart(root, torso, [0, 0, 0], [1.0, 1.0, 0.72], armorMat);
    this.addPart(root, 'sphere', [0, 1.62, -0.02], [0.38, 0.4, 0.42], armorMat);
    const visorRing = this.createTorus(0.18, 0.045, 8, 18);
    this.addMeshPart(root, visorRing, [0, 1.63, -0.07], [1, 0.65, 1], visorMat, undefined, false);
    this.addPart(root, 'capsule', [-0.42, 1.08, 0], [0.16, 0.56, 0.16], jointMat, [0, 0, 10]);
    this.addPart(root, 'capsule', [0.42, 1.08, 0], [0.16, 0.56, 0.16], jointMat, [0, 0, -10]);
    this.addPart(root, 'capsule', [0, 1.06, 0.24], [0.28, 0.44, 0.18], jointMat);

    const leftLeg = new pc.Entity('LeftLeg');
    leftLeg.setLocalPosition(-0.18, 0.66, 0);
    root.addChild(leftLeg);
    this.addPart(leftLeg, 'capsule', [0, -0.32, 0], [0.19, 0.68, 0.2], jointMat);

    const rightLeg = new pc.Entity('RightLeg');
    rightLeg.setLocalPosition(0.18, 0.66, 0);
    root.addChild(rightLeg);
    this.addPart(rightLeg, 'capsule', [0, -0.32, 0], [0.19, 0.68, 0.2], jointMat);

    return { root, leftLeg, rightLeg };
  }

  public buildDefenseTurret(
    kind: 'rail' | 'cryo' | 'mortar' | 'prism',
    finish: MaterialFinishId
  ): { root: pc.Entity; head: pc.Entity } {
    const colorMap = {
      rail: '#F59E0B',
      cryo: '#38BDF8',
      mortar: '#FB923C',
      prism: '#C084FC',
    };
    const accent = colorMap[kind];
    const root = new pc.Entity(`Turret_${kind}`);
    const baseMat = this.createMaterial({
      hex: '#1E2430',
      role: 'secondary',
      finish,
      texture: 'carbon',
      clearcoat: 0.7,
    });
    const accentMat = this.createMaterial({
      hex: accent,
      emissiveHex: accent,
      emissiveIntensity: 2.4,
      metalness: 0.45,
      gloss: 0.9,
    });

    this.addContactShadow(root, 0.98, 0.02, 0.45);
    // Smooth lathe-turned stepped pedestal base
    const baseMesh = this.createLathe([
      [0.01, 0.0],
      [0.68, 0.02],
      [0.62, 0.22],
      [0.48, 0.44],
      [0.01, 0.46],
    ], 20);
    this.addMeshPart(root, baseMesh, [0, 0, 0], [1, 1, 1], baseMat);
    const baseRing = this.createTorus(0.52, 0.055, 10, 22);
    this.addMeshPart(root, baseRing, [0, 0.44, 0], [1, 1, 1], accentMat, undefined, false);

    const head = new pc.Entity('TurretHead');
    head.setLocalPosition(0, 0.72, 0);
    root.addChild(head);

    if (kind === 'rail') {
      this.addPart(head, 'sphere', [0, 0.08, 0], [0.66, 0.44, 0.78], baseMat);
      this.addPart(head, 'cylinder', [-0.14, 0.12, -0.78], [0.1, 1.24, 0.1], accentMat, [90, 0, 0]);
      this.addPart(head, 'cylinder', [0.14, 0.12, -0.78], [0.1, 1.24, 0.1], accentMat, [90, 0, 0]);
    } else if (kind === 'cryo') {
      this.addPart(head, 'sphere', [0, 0.12, 0], [0.66, 0.66, 0.66], baseMat);
      this.addPart(head, 'cone', [0, 0.12, -0.62], [0.46, 0.72, 0.46], accentMat, [-90, 0, 0]);
    } else if (kind === 'mortar') {
      this.addPart(head, 'sphere', [0, 0.08, 0], [0.76, 0.48, 0.76], baseMat);
      this.addPart(head, 'cylinder', [0, 0.42, -0.24], [0.36, 0.96, 0.36], accentMat, [35, 0, 0]);
    } else {
      this.addPart(head, 'sphere', [0, 0.1, 0], [0.54, 0.54, 0.54], baseMat);
      this.addPart(head, 'cone', [0, 0.62, 0], [0.55, 0.85, 0.55], accentMat);
    }

    return { root, head };
  }

  public clearSceneResources(): void {
    for (const mat of this.createdMaterials) {
      mat.destroy();
    }
    for (const mesh of this.createdMeshes) {
      mesh.destroy();
    }
    for (const tex of this.standaloneTextures) {
      tex.destroy();
    }
    this.createdMaterials = [];
    this.createdMeshes = [];
    this.standaloneTextures = [];
    this.tracked = [];
    this.animatedWaterMats = [];
  }

  public registerSceneTexture(tex: pc.Texture): void {
    this.standaloneTextures.push(tex);
  }

  public disposeAll(): void {
    this.clearSceneResources();
    for (const pair of this.texturePairs.values()) {
      pair.albedo.destroy();
      pair.normal.destroy();
    }
    this.texturePairs.clear();
    if (this.contactShadowTex) {
      this.contactShadowTex.destroy();
      this.contactShadowTex = null;
    }
  }
}

interface PooledParticle {
  entity: pc.Entity;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseScale: number;
}

export class ParticlePool {
  private pool: PooledParticle[] = [];
  private material: pc.StandardMaterial;
  private cursor = 0;

  constructor(worldRoot: pc.Entity, pbr: PbrFactory, accentHex: string, count = 56) {
    this.material = pbr.createMaterial({
      hex: accentHex,
      role: 'accent',
      emissiveHex: accentHex,
      emissiveIntensity: 2.8,
      metalness: 0.2,
      gloss: 0.92,
    });

    for (let i = 0; i < count; i++) {
      const entity = new pc.Entity(`Particle_${i}`);
      entity.addComponent('render', {
        type: i % 2 === 0 ? 'box' : 'sphere',
        material: this.material,
        castShadows: false,
        receiveShadows: false,
      });
      entity.enabled = false;
      worldRoot.addChild(entity);
      this.pool.push({
        entity,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.4,
        baseScale: 0.2,
      });
    }
  }

  public burst(
    xOrPos: number | pc.Vec3,
    yOrAmount = 10,
    zOrSpeed = 7,
    amountOrScale = 10,
    speed = 7,
    scale = 0.24
  ): void {
    let x: number;
    let y: number;
    let z: number;
    let amount: number;
    let spd: number;
    let scl: number;

    if (typeof xOrPos === 'number') {
      x = xOrPos;
      y = yOrAmount;
      z = zOrSpeed;
      amount = amountOrScale;
      spd = speed;
      scl = scale;
    } else {
      x = xOrPos.x;
      y = xOrPos.y;
      z = xOrPos.z;
      amount = yOrAmount;
      spd = zOrSpeed;
      scl = typeof amountOrScale === 'number' && amountOrScale < 2 ? amountOrScale : 0.24;
    }

    for (let i = 0; i < amount; i++) {
      const p = this.pool[this.cursor];
      this.cursor = (this.cursor + 1) % this.pool.length;
      const theta = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.15) * Math.PI * 0.7;
      const mag = spd * (0.45 + Math.random() * 0.8);
      p.vx = Math.cos(theta) * Math.cos(elev) * mag;
      p.vy = Math.abs(Math.sin(elev) * mag) + 1.8;
      p.vz = Math.sin(theta) * Math.cos(elev) * mag;
      p.maxLife = 0.3 + Math.random() * 0.36;
      p.life = p.maxLife;
      p.baseScale = scl * (0.7 + Math.random() * 0.6);
      p.entity.setPosition(x, y, z);
      p.entity.setLocalScale(p.baseScale, p.baseScale, p.baseScale);
      p.entity.enabled = true;
    }
  }

  public update(dt: number): void {
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.entity.enabled = false;
        continue;
      }
      p.vy -= 14 * dt;
      const pos = p.entity.getPosition();
      p.entity.setPosition(pos.x + p.vx * dt, pos.y + p.vy * dt, pos.z + p.vz * dt);
      p.entity.rotate(260 * dt, 320 * dt, 180 * dt);
      const t = p.life / p.maxLife;
      const s = p.baseScale * t;
      p.entity.setLocalScale(s, s, s);
    }
  }
}
