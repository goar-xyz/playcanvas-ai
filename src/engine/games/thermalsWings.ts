import * as pc from 'playcanvas';
import type { GamePhase, StudioConfig, UnifiedInputState } from '../../types/game';
import {
  clamp,
  createSeededRandom,
  damp,
  type EngineContext,
  type PlayableEngineModule,
} from '../engineTypes';
import { arcadeAudio } from '../audio';
import { playCanvasVault } from '../playcanvasAssetVault';

interface SkyRing {
  entity: pc.Entity;
  x: number;
  y: number;
  z: number;
  passed: boolean;
}

interface CanyonPillar {
  entity: pc.Entity;
  x: number;
  z: number;
  radius: number;
  height: number;
}

export class ThermalsWingsEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private glider!: pc.Entity;
  private rings: SkyRing[] = [];
  private pillars: CanyonPillar[] = [];
  private rng = createSeededRandom(8);

  private px = 0;
  private py = 5.5;
  private speed = 28;
  private altitudeEnergy = 100;
  private score = 0;
  private ringsCleared = 0;
  private combo = 1;
  private shields = 3;
  private invulnTimer = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private gravityMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';
  private disposed = false;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldRoot, template, pbr, studio } = ctx;
    this.rng = createSeededRandom(template.params.seed);
    this.applyStudio(studio);

    const floorMat = pbr.createMaterial({
      hex: template.palette.ground,
      role: 'ground',
      texture: 'grid',
      tiling: [16, 28],
      metalness: 0.35,
      gloss: 0.55,
    });
    const pillarMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
    });
    const ringMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 2.3,
    });

    pbr.addPart(worldRoot, 'box', [0, -1.5, -55], [90, 0.5, 190], floorMat, undefined, false);

    // Composite aerodynamic glider upgraded live with PlayCanvas Jet Fighter + animated bird wingmen & Cave canyon!
    this.glider = pbr.buildSkyGlider(
      template.palette.primary,
      template.palette.secondary,
      studio.accentHex,
      studio.finishId
    );
    worldRoot.addChild(this.glider);

    playCanvasVault
      .instantiateGlb(ctx.app, 'pc-jet-fighter', {
        targetSize: 4.4,
        groundAtZero: false,
        rotationY: Math.PI,
      })
      .then((res) => {
        if (this.disposed) {
          res.root.destroy();
          return;
        }
        for (const ch of [...this.glider.children]) {
          if (ch instanceof pc.Entity) ch.enabled = false;
        }
        this.glider.addChild(res.root);
      })
      .catch(() => {});

    const wingmen: Array<{ id: string; offset: [number, number, number]; size: number }> = [
      { id: 'parrot', offset: [-3.2, 0.4, -1.8], size: 1.35 },
      { id: 'flamingo', offset: [3.2, 0.5, -2.0], size: 1.55 },
      { id: 'stork', offset: [0, 1.35, -3.2], size: 1.6 },
    ];
    for (const wm of wingmen) {
      playCanvasVault
        .instantiateGlb(ctx.app, wm.id, {
          targetSize: wm.size,
          position: wm.offset,
          rotationY: Math.PI,
          autoPlayAnim: true,
        })
        .then((res) => {
          if (!this.disposed) this.glider.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    const canyonFormations: Array<{ id: string; pos: [number, number, number]; size: number }> = [
      { id: 'pc-cave', pos: [-22, -1.4, -48], size: 38 },
      { id: 'pc-dry-sand-terrain', pos: [0, -1.5, -75], size: 88 },
    ];
    for (const cf of canyonFormations) {
      playCanvasVault
        .instantiateGlb(ctx.app, cf.id, {
          targetSize: cf.size,
          position: cf.pos,
        })
        .then((res) => {
          if (!this.disposed) worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    // Build 8 luminous octagonal slalom rings (4 bars each)
    for (let i = 0; i < 8; i++) {
      const e = new pc.Entity(`SkyRing_${i}`);
      const r = 2.6 * clamp(template.params.trackWidth, 0.85, 1.15);
      pbr.addPart(e, 'box', [0, r, 0], [r * 1.9, 0.24, 0.24], ringMat, undefined, false);
      pbr.addPart(e, 'box', [0, -r, 0], [r * 1.9, 0.24, 0.24], ringMat, undefined, false);
      pbr.addPart(e, 'box', [-r, 0, 0], [0.24, r * 1.9, 0.24], ringMat, undefined, false);
      pbr.addPart(e, 'box', [r, 0, 0], [0.24, r * 1.9, 0.24], ringMat, undefined, false);
      const x = (this.rng() * 2 - 1) * 7.5;
      const y = 3.2 + this.rng() * 5.2;
      const z = -26 - i * 22;
      e.setPosition(x, y, z);
      worldRoot.addChild(e);
      this.rings.push({ entity: e, x, y, z, passed: false });
    }

    // Canyon monolith pillars
    const pilCount = Math.round(14 + template.params.hazardDensity * 6);
    for (let i = 0; i < pilCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const h = 8 + this.rng() * 14;
      const rad = 1.6 + this.rng() * 1.4;
      const e = new pc.Entity(`CanyonPillar_${i}`);
      pbr.addPart(e, 'cylinder', [0, h * 0.5 - 1.5, 0], [rad * 2, h, rad * 2], pillarMat);
      const x = side * (6.5 + this.rng() * 11);
      const z = -22 - i * 11;
      e.setPosition(x, 0, z);
      worldRoot.addChild(e);
      this.pillars.push({ entity: e, x, z, radius: rad, height: h - 1.5 });
    }

    this.resetState();
  }

  private resetState(): void {
    this.px = 0;
    this.py = 5.5;
    this.speed = 26 * this.ctx.template.params.baseSpeed;
    this.altitudeEnergy = 100;
    this.score = 0;
    this.ringsCleared = 0;
    this.combo = 1;
    this.shields = 3;
    this.invulnTimer = 0;
    this.elapsed = 0;
    this.glider.setPosition(0, this.py, 0);
    this.glider.setEulerAngles(0, 0, 0);
    this.rings.forEach((r, i) => {
      r.x = (this.rng() * 2 - 1) * 7.2;
      r.y = 3.2 + this.rng() * 4.8;
      r.z = -28 - i * 22;
      r.passed = false;
      r.entity.setPosition(r.x, r.y, r.z);
    });
    this.pushHud();
  }

  public startRun(): void {
    this.resetState();
    arcadeAudio.playBoost();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.gravityMult = config.gravityScale;
    this.camMode = config.cameraMode;
  }

  private pushHud(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: this.shields,
      maxHealth: 3,
      metricLabel: 'Rings',
      metricValue: `${this.ringsCleared}`,
      secondaryLabel: 'Thermal',
      secondaryValue: `${Math.round(this.altitudeEnergy)}%`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = this.elapsed * 0.4;
      this.ctx.camera.setPosition(Math.sin(a) * 8, 7.2, Math.cos(a) * 8 + 2);
      this.ctx.camera.lookAt(0, 5.2, -3);
      this.glider.setPosition(0, 5.4 + Math.sin(this.elapsed * 2) * 0.35, 0);
      this.glider.setEulerAngles(0, 0, Math.sin(this.elapsed * 1.4) * 16);
      return;
    }

    if (phase !== 'playing') return;

    const boosting = input.primaryHeld && this.altitudeEnergy > 6;
    const flaring = input.secondaryHeld;
    if (boosting) {
      this.altitudeEnergy = Math.max(0, this.altitudeEnergy - 30 * dt);
    } else {
      this.altitudeEnergy = Math.min(100, this.altitudeEnergy + 12 * dt);
    }

    const baseSpd = 27 * this.ctx.template.params.baseSpeed * this.speedMult;
    const targetSpd = boosting ? baseSpd * 1.42 : flaring ? baseSpd * 0.68 : baseSpd;
    this.speed = damp(this.speed, targetSpd, 5, dt);

    const bankRate = 13.5 * this.ctx.template.params.turnIntensity;
    this.px = clamp(this.px + input.moveX * bankRate * dt, -11.5, 11.5);
    const gentleSink = -0.65 * this.ctx.template.params.gravity * this.gravityMult;
    const lift = input.moveY * 9.5 + (boosting ? 2.4 : 0) + gentleSink;
    this.py = clamp(this.py + lift * dt, 0.8, 11.2);

    this.glider.setPosition(this.px, this.py, 0);
    this.glider.setEulerAngles(clamp(input.moveY * 22, -25, 25), clamp(-input.moveX * 14, -18, 18), clamp(-input.moveX * 36, -40, 40));

    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      this.glider.enabled = Math.floor(this.invulnTimer * 18) % 2 === 0 || this.invulnTimer <= 0.05;
    } else {
      this.glider.enabled = true;
    }

    const step = this.speed * dt;
    this.score += step * 0.7;

    // Update slalom rings
    const ringRadius = 2.75 * clamp(this.ctx.template.params.trackWidth, 0.85, 1.15);
    for (const r of this.rings) {
      r.z += step;
      r.entity.rotate(0, 0, 28 * dt);
      if (r.z > 10) {
        r.z -= this.rings.length * 22;
        r.x = (this.rng() * 2 - 1) * 7.8;
        r.y = 2.6 + this.rng() * 5.8;
        r.passed = false;
      }
      r.entity.setPosition(r.x, r.y, r.z);

      if (!r.passed && r.z > -1.4 && r.z < 1.4) {
        if (Math.hypot(this.px - r.x, this.py - r.y) < ringRadius) {
          r.passed = true;
          this.ringsCleared += 1;
          this.combo = Math.min(12, this.combo + 1);
          this.altitudeEnergy = Math.min(100, this.altitudeEnergy + 28);
          this.score += 240 * this.combo;
          this.ctx.particles.burst(r.x, r.y, 0, 14, 8, 0.24);
          arcadeAudio.playCollect(this.combo);
        }
      }
    }

    // Update canyon pillars
    for (const p of this.pillars) {
      p.z += step;
      if (p.z > 12) {
        p.z -= this.pillars.length * 11;
        const side = this.rng() > 0.5 ? 1 : -1;
        p.x = side * (4.2 + this.rng() * 11);
      }
      p.entity.setPosition(p.x, 0, p.z);

      if (
        this.invulnTimer <= 0 &&
        Math.abs(p.z) < p.radius + 0.9 &&
        Math.abs(this.px - p.x) < p.radius + 1.4 &&
        this.py < p.height
      ) {
        this.shields -= 1;
        this.combo = 1;
        this.invulnTimer = 1.3;
        this.ctx.triggerShake(0.6);
        this.ctx.triggerHitstop(0.05);
        this.ctx.particles.burst(this.px, this.py, 0, 16, 9, 0.26);
        arcadeAudio.playHit(true);
        if (this.shields <= 0) {
          this.glider.enabled = true;
          this.pushHud();
          this.ctx.finishRun('gameover', Math.round(this.score), 'Wing Impact');
          return;
        }
      }
    }

    // Smooth aerial chase camera
    const camPos = this.ctx.camera.getPosition();
    const cy = this.camMode === 'overhead' ? this.py + 10 : this.py + 2.4;
    const cz = this.camMode === 'dynamic' ? 6.4 : 8.2;
    this.ctx.camera.setPosition(
      damp(camPos.x, this.px * 0.65, 6, dt),
      damp(camPos.y, cy, 6, dt),
      damp(camPos.z, cz, 6, dt)
    );
    this.ctx.camera.lookAt(this.px * 0.5, this.py + 0.3, -24);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.rings = [];
    this.pillars = [];
  }
}
