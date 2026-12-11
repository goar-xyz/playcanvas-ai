import * as pc from 'playcanvas';
import type { GameTemplate, StudioConfig } from '../types/game';
import { createSeededRandom } from './engineTypes';
import { hexToColor, type PbrFactory } from './pbrFactory';

interface AmbientMote {
  entity: pc.Entity;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  speed: number;
  amp: number;
}

/**
 * ShowcaseAtmosphere provides a crisp atmospheric sky fallback (automatically hidden once
 * PlayCanvas's real prefiltered HDR Env-Atlas / Skybox streams in so it never obscures the real sky)
 * plus subtle drifting spatial depth motes.
 */
export class ShowcaseAtmosphere {
  private root: pc.Entity;
  private skyDome: pc.Entity;
  private skyMat: pc.StandardMaterial;
  private moteMat: pc.StandardMaterial;
  private motes: AmbientMote[] = [];
  private elapsed = 0;

  constructor(
    app: pc.AppBase,
    worldRoot: pc.Entity,
    pbr: PbrFactory,
    template: GameTemplate,
    studio: StudioConfig
  ) {
    this.root = new pc.Entity('ShowcaseAtmosphere');
    worldRoot.addChild(this.root);

    // 1. Clean high-contrast atmospheric sky fallback (visible only while HDR Env-Atlas loads)
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 512;
    skyCanvas.height = 256;
    const ctx = skyCanvas.getContext('2d');
    const rand = createSeededRandom(template.params.seed + 777);

    const isNightTheme =
      studio.lightingId === 'deep-eclipse' ||
      template.engineId === 'pulse-corridor' ||
      template.engineId === 'prism-cascade' ||
      template.engineId === 'bowling-alley';

    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      if (isNightTheme) {
        grad.addColorStop(0.0, '#0B1226');
        grad.addColorStop(0.32, '#1A2748');
        grad.addColorStop(0.49, '#2D3C63');
        grad.addColorStop(0.53, studio.accentHex + '55');
        grad.addColorStop(0.65, '#151E33');
        grad.addColorStop(1.0, '#0B101C');
      } else {
        grad.addColorStop(0.0, '#1D4E89');
        grad.addColorStop(0.3, '#4B86C4');
        grad.addColorStop(0.48, '#A9CCE8');
        grad.addColorStop(0.53, '#FDE7C5');
        grad.addColorStop(0.62, '#7EA4C4');
        grad.addColorStop(1.0, '#2A3F59');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 256);

      if (isNightTheme) {
        for (let i = 0; i < 120; i++) {
          const sx = rand() * 512;
          const sy = rand() * 108;
          const r = 0.5 + rand() * 1.0;
          ctx.fillStyle = `rgba(255,255,255,${0.25 + rand() * 0.55})`;
          ctx.beginPath();
          ctx.arc(sx, sy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Warm sun atmospheric scattering glow
      const sunX = 140 + rand() * 220;
      const sunY = isNightTheme ? 86 : 94;
      const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 84);
      halo.addColorStop(0.0, '#FFFDF7');
      halo.addColorStop(0.18, isNightTheme ? studio.accentHex + 'AA' : 'rgba(255, 240, 200, 0.85)');
      halo.addColorStop(0.48, isNightTheme ? studio.accentHex + '33' : 'rgba(255, 224, 168, 0.3)');
      halo.addColorStop(1.0, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 512, 256);
    }

    const skyTex = new pc.Texture(app.graphicsDevice, {
      width: 512,
      height: 256,
      format: pc.PIXELFORMAT_RGBA8,
      mipmaps: false,
      addressU: pc.ADDRESS_REPEAT,
      addressV: pc.ADDRESS_CLAMP_TO_EDGE,
    });
    skyTex.setSource(skyCanvas);
    pbr.registerSceneTexture(skyTex);

    const skyMat = new pc.StandardMaterial();
    skyMat.useLighting = false;
    skyMat.useFog = false;
    skyMat.emissive = new pc.Color(1, 1, 1);
    skyMat.emissiveMap = skyTex;
    skyMat.emissiveIntensity = 1.0;
    skyMat.cull = pc.CULLFACE_FRONT;
    skyMat.depthWrite = false;
    skyMat.update();
    this.skyMat = skyMat;

    const dome = new pc.Entity('AtmosphericSkyDome');
    dome.addComponent('render', {
      type: 'sphere',
      material: skyMat,
      castShadows: false,
      receiveShadows: false,
    });
    dome.setLocalScale(360, 360, 360);
    this.root.addChild(dome);
    this.skyDome = dome;

    // 2. Subtle floating spatial depth motes (lightweight, never clutters foreground)
    const moteMat = new pc.StandardMaterial();
    moteMat.useLighting = false;
    moteMat.emissive = hexToColor(studio.accentHex);
    moteMat.emissiveIntensity = 1.4;
    moteMat.opacity = 0.38;
    moteMat.blendType = pc.BLEND_ADDITIVEALPHA;
    moteMat.depthWrite = false;
    moteMat.update();
    this.moteMat = moteMat;

    const moteCount = 24;
    for (let i = 0; i < moteCount; i++) {
      const m = new pc.Entity(`AtmoMote_${i}`);
      m.addComponent('render', {
        type: 'sphere',
        material: moteMat,
        castShadows: false,
        receiveShadows: false,
      });
      const s = 0.05 + rand() * 0.08;
      m.setLocalScale(s, s, s);
      const bx = (rand() - 0.5) * 48;
      const by = 2.0 + rand() * 14;
      const bz = (rand() - 0.5) * 48;
      m.setPosition(bx, by, bz);
      this.root.addChild(m);
      this.motes.push({
        entity: m,
        baseX: bx,
        baseY: by,
        baseZ: bz,
        phase: rand() * Math.PI * 2,
        speed: 0.4 + rand() * 0.65,
        amp: 0.4 + rand() * 0.9,
      });
    }
  }

  public setSkyDomeVisible(visible: boolean): void {
    this.skyDome.enabled = visible;
  }

  public update(dt: number, cameraPos: pc.Vec3): void {
    this.elapsed += dt;
    if (this.skyDome.enabled) {
      this.skyDome.setPosition(cameraPos.x, cameraPos.y * 0.25, cameraPos.z);
      this.skyDome.rotate(0, 0.25 * dt, 0);
    }

    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      const ox = Math.sin(this.elapsed * m.speed + m.phase) * m.amp;
      const oy = Math.cos(this.elapsed * m.speed * 0.8 + m.phase) * m.amp * 0.6;
      const oz = Math.cos(this.elapsed * m.speed * 0.6 + m.phase) * m.amp;
      m.entity.setPosition(
        cameraPos.x + m.baseX + ox,
        Math.max(1.2, m.baseY + oy),
        cameraPos.z + m.baseZ + oz
      );
    }
  }

  public dispose(): void {
    this.motes = [];
    this.skyMat.destroy();
    this.moteMat.destroy();
  }
}
