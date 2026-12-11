import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { getBundledHdriById } from '../../data/assetLibrary';

export interface PbrMaterialBundle {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

class PbrTextureAndHdriLab {
  private rgbeLoader = new RGBELoader();
  private texLoader = new THREE.TextureLoader();
  private hdriCache = new Map<string, THREE.Texture>();
  private hdriInFlight = new Map<string, Promise<THREE.Texture>>();
  private surfaceCache = new Map<string, PbrMaterialBundle>();

  /**
   * Loads a real photographic .hdr environment map (bundled Poly Haven HDRI or live proxied HDRI)
   * and converts it via PMREMGenerator into a balanced IBL reflection texture.
   */
  public async loadHdriEnvironment(
    renderer: THREE.WebGLRenderer,
    hdriIdOrUrl: string
  ): Promise<THREE.Texture> {
    const url =
      hdriIdOrUrl.startsWith('/') || hdriIdOrUrl.startsWith('http')
        ? hdriIdOrUrl
        : getBundledHdriById(hdriIdOrUrl).url;

    const cached = this.hdriCache.get(url);
    if (cached) return cached;

    const pending = this.hdriInFlight.get(url);
    if (pending) return pending;

    const promise = new Promise<THREE.Texture>((resolve, reject) => {
      this.rgbeLoader.load(
        url,
        (dataTex) => {
          dataTex.mapping = THREE.EquirectangularReflectionMapping;
          const pmrem = new THREE.PMREMGenerator(renderer);
          pmrem.compileEquirectangularShader();
          const envRT = pmrem.fromEquirectangular(dataTex);
          const envTex = envRT.texture;
          dataTex.dispose();
          pmrem.dispose();
          this.hdriCache.set(url, envTex);
          this.hdriInFlight.delete(url);
          resolve(envTex);
        },
        undefined,
        (err) => {
          this.hdriInFlight.delete(url);
          reject(err);
        }
      );
    });

    this.hdriInFlight.set(url, promise);
    return promise;
  }

  /**
   * Loads live photoscanned Poly Haven PBR texture maps (Diffuse + Roughness + Normal)
   * via the server's CORS-safe proxy and applies them cleanly onto a MeshStandardMaterial.
   */
  public async applyLivePolyHavenPbr(
    material: THREE.MeshStandardMaterial,
    polyHavenId: string,
    repeat: [number, number] = [6, 6]
  ): Promise<boolean> {
    try {
      const res = await fetch(`/api/assets/polyhaven/files/${encodeURIComponent(polyHavenId)}`);
      if (!res.ok) return false;
      const data = (await res.json()) as {
        pbr?: { diffuseUrl?: string | null; roughUrl?: string | null; normalUrl?: string | null };
      };
      if (!data.pbr?.diffuseUrl) return false;

      const loadTex = (u: string, isColor: boolean) =>
        new Promise<THREE.Texture>((resolve, reject) => {
          this.texLoader.load(
            u,
            (tex) => {
              tex.wrapS = THREE.RepeatWrapping;
              tex.wrapT = THREE.RepeatWrapping;
              tex.repeat.set(repeat[0], repeat[1]);
              tex.anisotropy = 8;
              if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
              tex.needsUpdate = true;
              resolve(tex);
            },
            undefined,
            reject
          );
        });

      const [diff, rough, norm] = await Promise.all([
        loadTex(data.pbr.diffuseUrl, true),
        data.pbr.roughUrl ? loadTex(data.pbr.roughUrl, false).catch(() => null) : Promise.resolve(null),
        data.pbr.normalUrl ? loadTex(data.pbr.normalUrl, false).catch(() => null) : Promise.resolve(null),
      ]);

      material.map = diff;
      if (rough) material.roughnessMap = rough;
      if (norm) {
        material.normalMap = norm;
        material.normalScale = new THREE.Vector2(0.85, 0.85);
      }
      material.color.set('#FFFFFF');
      material.needsUpdate = true;
      return true;
    } catch {
      return false;
    }
  }

  private configureTex(canvas: HTMLCanvasElement, isColor: boolean, rx: number, ry: number): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = 8;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Generates crisp procedural PBR Albedo + Roughness + Bump maps tailored to every game genre.
   */
  public getSurfaceBundle(
    surfaceId: string,
    accentHex = '#F59E0B',
    repeat: [number, number] = [1, 1]
  ): PbrMaterialBundle {
    const key = `${surfaceId}_${accentHex}_${repeat[0]}x${repeat[1]}`;
    const existing = this.surfaceCache.get(key);
    if (existing) return existing;

    const w = 512;
    const h = 512;
    const cAlb = document.createElement('canvas');
    cAlb.width = w;
    cAlb.height = h;
    const ctx = cAlb.getContext('2d')!;

    const cRgh = document.createElement('canvas');
    cRgh.width = w;
    cRgh.height = h;
    const rCtx = cRgh.getContext('2d')!;

    if (surfaceId === 'maple-court') {
      // Varnished Maple Hardwood Basketball Court with crisp plank seams & painted lines
      ctx.fillStyle = '#9C6B3B';
      ctx.fillRect(0, 0, w, h);
      rCtx.fillStyle = '#6A6A6A';
      rCtx.fillRect(0, 0, w, h);

      const plankH = 16;
      for (let y = 0; y < h; y += plankH) {
        for (let x = 0; x < w; x += 64) {
          const offset = ((y / plankH) % 2) * 32;
          const shade = ((x * 7 + y * 13) % 22) - 11;
          ctx.fillStyle = `rgb(${156 + shade}, ${107 + Math.round(shade * 0.7)}, ${59 + Math.round(shade * 0.45)})`;
          ctx.fillRect(x + offset - 32, y, 63, plankH - 1);
          rCtx.fillStyle = `rgb(${95 + shade}, ${95 + shade}, ${95 + shade})`;
          rCtx.fillRect(x + offset - 32, y, 63, plankH - 1);
        }
      }
      // Court markings: Key paint, free-throw lane, 3-point arc, boundary
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 6;
      ctx.strokeRect(18, 18, w - 36, h - 36);
      ctx.fillStyle = accentHex + '88';
      ctx.fillRect(w * 0.36, 18, w * 0.28, h * 0.34);
      ctx.strokeRect(w * 0.36, 18, w * 0.28, h * 0.34);
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.34 + 18, w * 0.14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w / 2, 54, w * 0.38, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w / 2, h - 18, w * 0.16, Math.PI, Math.PI * 2);
      ctx.stroke();
    } else if (surfaceId === 'stadium-turf') {
      // Mowed Emerald Soccer Stadium Turf Stripes + White Penalty Box
      const stripes = 12;
      const sh = h / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#1C5B31' : '#246B3B';
        ctx.fillRect(0, i * sh, w, sh);
        rCtx.fillStyle = i % 2 === 0 ? '#D4D4D4' : '#E0E0E0';
        rCtx.fillRect(0, i * sh, w, sh);
      }
      for (let i = 0; i < 4500; i++) {
        const gx = Math.random() * w;
        const gy = Math.random() * h;
        ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.09)';
        ctx.fillRect(gx, gy, 2, 3);
      }
      ctx.strokeStyle = 'rgba(248,250,252,0.88)';
      ctx.lineWidth = 5;
      ctx.strokeRect(20, 20, w - 40, h - 40);
      ctx.strokeRect(w * 0.24, 20, w * 0.52, h * 0.28);
      ctx.strokeRect(w * 0.37, 20, w * 0.26, h * 0.11);
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.28 + 20, w * 0.12, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.2, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (surfaceId === 'golf-fairway') {
      const bands = 10;
      const bw = w / bands;
      for (let i = 0; i < bands; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#246336' : '#2E7541';
        ctx.fillRect(i * bw, 0, bw, h);
      }
      rCtx.fillStyle = '#D8D8D8';
      rCtx.fillRect(0, 0, w, h);
      for (let i = 0; i < 6000; i++) {
        ctx.fillStyle = Math.random() > 0.5 ? 'rgba(220,255,200,0.05)' : 'rgba(10,30,15,0.1)';
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    } else if (surfaceId === 'bowling-lane') {
      // Oiled Maple Bowling Alley Boards + Alignment Arrows + Foul Line
      const boards = 39;
      const bw = w / boards;
      for (let i = 0; i < boards; i++) {
        const tone = ((i * 19) % 24) - 12;
        ctx.fillStyle = `rgb(${182 + tone}, ${132 + Math.round(tone * 0.7)}, ${76 + Math.round(tone * 0.45)})`;
        ctx.fillRect(i * bw, 0, bw - 0.6, h);
        rCtx.fillStyle = `rgb(${54 + tone}, ${54 + tone}, ${54 + tone})`;
        rCtx.fillRect(i * bw, 0, bw, h);
      }
      // Foul line
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, h - 42, w, 8);
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, h - 34, w, 4);
      // 7 classic alignment chevrons
      ctx.fillStyle = '#1E293B';
      for (let a = -3; a <= 3; a++) {
        const ax = w / 2 + a * 54;
        const ay = h * 0.58 - Math.abs(a) * 14;
        ctx.beginPath();
        ctx.moveTo(ax, ay - 22);
        ctx.lineTo(ax - 8, ay + 6);
        ctx.lineTo(ax + 8, ay + 6);
        ctx.closePath();
        ctx.fill();
      }
    } else if (surfaceId === 'skate-concrete') {
      ctx.fillStyle = '#505763';
      ctx.fillRect(0, 0, w, h);
      rCtx.fillStyle = '#B8B8B8';
      rCtx.fillRect(0, 0, w, h);
      for (let i = 0; i < 7000; i++) {
        const v = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(15,20,28,0.11)';
        ctx.fillStyle = v;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      ctx.strokeStyle = 'rgba(15, 20, 28, 0.35)';
      ctx.lineWidth = 3;
      for (let i = 0; i <= w; i += 128) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(w, i);
        ctx.stroke();
      }
    } else if (surfaceId === 'mountain-dirt') {
      ctx.fillStyle = '#503B2A';
      ctx.fillRect(0, 0, w, h);
      rCtx.fillStyle = '#E0E0E0';
      rCtx.fillRect(0, 0, w, h);
      // Tire ruts
      ctx.fillStyle = 'rgba(38, 25, 16, 0.45)';
      ctx.fillRect(w * 0.34, 0, w * 0.08, h);
      ctx.fillRect(w * 0.58, 0, w * 0.08, h);
      for (let i = 0; i < 6500; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        const r = 1 + Math.random() * 2.5;
        ctx.fillStyle = Math.random() > 0.7 ? 'rgba(160,140,115,0.22)' : 'rgba(25,18,12,0.24)';
        ctx.fillRect(x, y, r, r);
      }
    } else if (surfaceId === 'octagon-mat') {
      ctx.fillStyle = '#252B37';
      ctx.fillRect(0, 0, w, h);
      rCtx.fillStyle = '#C2C2C2';
      rCtx.fillRect(0, 0, w, h);
      // Subtle canvas weave
      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.lineWidth = 1;
      for (let i = 0; i < w; i += 8) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, h);
        ctx.stroke();
      }
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w * 0.41, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(248,250,252,0.55)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w * 0.19, 0, Math.PI * 2);
      ctx.stroke();
    } else if (surfaceId === 'forge-stone') {
      ctx.fillStyle = '#1E222A';
      ctx.fillRect(0, 0, w, h);
      rCtx.fillStyle = '#B0B0B0';
      rCtx.fillRect(0, 0, w, h);
      const tile = 64;
      for (let y = 0; y < h; y += tile) {
        for (let x = 0; x < w; x += tile) {
          const delta = ((x * 5 + y * 11) % 14) - 7;
          ctx.fillStyle = `rgb(${32 + delta}, ${36 + delta}, ${45 + delta})`;
          ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
        }
      }
      ctx.strokeStyle = accentHex + '55';
      ctx.lineWidth = 2;
      for (let i = 0; i <= w; i += 128) {
        ctx.strokeRect(i + 4, 4, 120, 120);
      }
    } else {
      // cyber-grid default
      ctx.fillStyle = '#111722';
      ctx.fillRect(0, 0, w, h);
      rCtx.fillStyle = '#7C7C7C';
      rCtx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= w; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(w, i);
        ctx.stroke();
      }
      ctx.fillStyle = accentHex + '88';
      for (let y = 0; y < h; y += 128) {
        for (let x = 0; x < w; x += 128) {
          ctx.fillRect(x - 3, y - 3, 6, 6);
        }
      }
    }

    const bundle: PbrMaterialBundle = {
      map: this.configureTex(cAlb, true, repeat[0], repeat[1]),
      roughnessMap: this.configureTex(cRgh, false, repeat[0], repeat[1]),
      bumpMap: this.configureTex(cRgh, false, repeat[0], repeat[1]),
    };
    this.surfaceCache.set(key, bundle);
    return bundle;
  }
}

export const pbrLab = new PbrTextureAndHdriLab();
