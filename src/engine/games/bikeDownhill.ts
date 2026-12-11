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

interface TrailGate {
  entity: pc.Entity;
  x: number;
  z: number;
  passed: boolean;
}

interface TrailObstacle {
  entity: pc.Entity;
  x: number;
  z: number;
  isJump: boolean;
}

export class BikeDownhillEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private bikeRoot!: pc.Entity;
  private frontWheel!: pc.Entity;
  private rearWheel!: pc.Entity;
  private gates: TrailGate[] = [];
  private obstacles: TrailObstacle[] = [];
  private trees: pc.Entity[] = [];
  private rng = createSeededRandom(14);

  private px = 0;
  private py = 0;
  private vy = 0;
  private speed = 26;
  private wheeliePitch = 0;
  private stamina = 100;
  private shields = 3;
  private invulnTimer = 0;
  private score = 0;
  private combo = 1;
  private distance = 0;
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

    const dirtMat = pbr.createMaterial({
      hex: template.palette.ground,
      role: 'ground',
      texture: 'track',
      tiling: [1, 10],
      metalness: 0.22,
      gloss: 0.48,
      accentForTex: studio.accentHex,
    });
    const frameMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
      clearcoat: 0.92,
      clearcoatGloss: 0.96,
    });
    const metalMat = pbr.createMaterial({
      hex: '#CBD5E1',
      texture: 'brushed',
      metalness: 0.92,
      gloss: 0.88,
      clearcoat: 0.6,
    });
    const carbonMat = pbr.createMaterial({
      hex: '#1E2430',
      texture: 'carbon',
      metalness: 0.65,
      gloss: 0.78,
      clearcoat: 0.7,
    });
    const accentMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 2.2,
    });
    const rockMat = pbr.createMaterial({
      hex: template.palette.secondary,
      role: 'secondary',
      texture: 'terrain',
      tiling: [4, 24],
      metalness: 0.14,
      gloss: 0.36,
    });
    const headlampMat = pbr.createMaterial({
      hex: '#FFFBEB',
      emissiveHex: '#FFFBEB',
      emissiveIntensity: 2.8,
    });

    // Trail deck + carved dirt berms + normal-mapped alpine canyon flanks
    pbr.addPart(worldRoot, 'box', [0, -0.4, -70], [18, 0.8, 220], dirtMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [-9.4, 0.35, -70], [1.4, 0.7, 220], rockMat, [0, 0, -25], false);
    pbr.addPart(worldRoot, 'box', [9.4, 0.35, -70], [1.4, 0.7, 220], rockMat, [0, 0, 25], false);
    pbr.addPart(worldRoot, 'box', [-18, 3.2, -70], [18, 1.4, 220], rockMat, [0, 0, -26], false);
    pbr.addPart(worldRoot, 'box', [18, 3.2, -70], [18, 1.4, 220], rockMat, [0, 0, 26], false);

    // Multi-tier alpine botanical pines lining the canyon flanks
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const t = pbr.buildDetailedTree(
        worldRoot,
        [side * (10.2 + this.rng() * 5.2), 0.3, -i * 11],
        0.95 + this.rng() * 0.65,
        '#1D5F3D',
        '#4A3426'
      );
      this.trees.push(t);
    }

    // Illuminated slalom checkpoint arches with subtle volumetric light glow
    for (let i = 0; i < 7; i++) {
      const g = new pc.Entity(`BikeGate_${i}`);
      pbr.addPart(g, 'cylinder', [-2.2, 1.7, 0], [0.22, 3.4, 0.22], metalMat);
      pbr.addPart(g, 'cylinder', [2.2, 1.7, 0], [0.22, 3.4, 0.22], metalMat);
      pbr.addPart(g, 'box', [0, 3.3, 0], [4.8, 0.28, 0.24], accentMat, undefined, false);
      pbr.buildVolumetricBeam(g, [0, 1.65, 0], 1.5, 3.3, studio.accentHex, 0.11);
      const x = (this.rng() * 2 - 1) * 4.8;
      const z = -26 - i * 26;
      g.setPosition(x, 0, z);
      worldRoot.addChild(g);
      this.gates.push({ entity: g, x, z, passed: false });
    }

    // Timber jump kickers & faceted canyon boulders
    for (let i = 0; i < 10; i++) {
      const isJump = i % 2 === 0;
      const e = new pc.Entity(`TrailObj_${i}`);
      pbr.addContactShadow(e, isJump ? 2.4 : 1.3, 0.03, 0.45);
      if (isJump) {
        pbr.addPart(e, 'box', [0, 0.45, 0], [3.5, 0.28, 4.5], rockMat, [16, 0, 0]);
        pbr.addPart(e, 'box', [0, 1.14, -1.95], [3.4, 0.14, 0.28], accentMat, undefined, false);
      } else {
        pbr.addPart(e, 'sphere', [0, 0.65, 0], [1.75, 1.35, 1.75], rockMat);
        pbr.addPart(e, 'sphere', [0.55, 0.45, 0.35], [0.95, 0.85, 0.95], rockMat);
      }
      const x = (this.rng() * 2 - 1) * 5.8;
      const z = -18 - i * 19;
      e.setPosition(x, 0, z);
      worldRoot.addChild(e);
      this.obstacles.push({ entity: e, x, z, isJump });
    }

    // High-Clearcoat 3D Mountain / BMX Bike with true Torus Tires, Alloy Rims & Tubular Carbon Frame
    this.bikeRoot = new pc.Entity('BikeRoot');
    pbr.addContactShadow(this.bikeRoot, 1.35, 0.03, 0.52);

    this.frontWheel = pbr.buildSmoothWheel(this.bikeRoot, [0, 0.48, -0.95], 0.48, 0.16, carbonMat, metalMat, accentMat);
    this.rearWheel = pbr.buildSmoothWheel(this.bikeRoot, [0, 0.48, 0.95], 0.48, 0.18, carbonMat, metalMat, accentMat);

    // Tubular diamond carbon frame, suspension forks, handlebars, LED headlamp & contoured aero rider
    pbr.addPart(this.bikeRoot, 'capsule', [0, 0.88, -0.08], [0.11, 1.22, 0.11], frameMat, [78, 0, 0]);
    pbr.addPart(this.bikeRoot, 'capsule', [0, 0.62, 0.42], [0.09, 1.02, 0.09], frameMat, [118, 0, 0]);
    pbr.addPart(this.bikeRoot, 'capsule', [-0.1, 0.86, -0.84], [0.07, 0.92, 0.07], metalMat, [22, 0, 0]);
    pbr.addPart(this.bikeRoot, 'capsule', [0.1, 0.86, -0.84], [0.07, 0.92, 0.07], metalMat, [22, 0, 0]);
    pbr.addPart(this.bikeRoot, 'capsule', [0, 1.38, -0.64], [0.08, 1.18, 0.08], metalMat, [0, 0, 90]);
    pbr.addPart(this.bikeRoot, 'sphere', [0, 1.24, -0.86], [0.18, 0.18, 0.18], headlampMat, undefined, false);
    const fallbackRider = new pc.Entity('FallbackRider');
    pbr.addPart(fallbackRider, 'capsule', [0, 1.56, 0.12], [0.46, 0.78, 0.36], frameMat, [-24, 0, 0]);
    pbr.addPart(fallbackRider, 'sphere', [0, 2.08, -0.08], [0.42, 0.42, 0.48], accentMat);
    this.bikeRoot.addChild(fallbackRider);
    worldRoot.addChild(this.bikeRoot);

    // Mount PlayCanvas Official Lumberjack rider GLB + Canyon Terrain, Pine Trees & Trail Wildlife!
    playCanvasVault
      .instantiateGlb(ctx.app, 'pc-lumberjack', {
        targetSize: 1.62,
        position: [0, 0.62, 0.15],
        rotationY: Math.PI,
        autoPlayAnim: true,
      })
      .then((res) => {
        if (this.disposed) {
          res.root.destroy();
          return;
        }
        fallbackRider.enabled = false;
        this.bikeRoot.addChild(res.root);
      })
      .catch(() => {});

    const trailVistas: Array<{ id: string; pos: [number, number, number]; size: number; yaw?: number }> = [
      { id: 'pc-dry-sand-terrain', pos: [-26, -1.2, -55], size: 58 },
      { id: 'pc-tree', pos: [-12.5, 0.3, -24], size: 8.5 },
      { id: 'pc-tree', pos: [12.8, 0.3, -46], size: 9.2, yaw: 1.4 },
      { id: 'horse', pos: [-11.8, 0.4, -18], size: 2.3, yaw: Math.PI },
      { id: 'fox', pos: [11.2, 0.4, -32], size: 1.35, yaw: Math.PI },
    ];
    for (const tv of trailVistas) {
      playCanvasVault
        .instantiateGlb(ctx.app, tv.id, {
          targetSize: tv.size,
          position: tv.pos,
          rotationY: tv.yaw ?? 0,
          autoPlayAnim: true,
        })
        .then((res) => {
          if (this.disposed) {
            res.root.destroy();
            return;
          }
          worldRoot.addChild(res.root);
          if (tv.id !== 'pc-dry-sand-terrain') {
            this.trees.push(res.root);
          }
        })
        .catch(() => {});
    }

    this.resetState();
  }

  private resetState(): void {
    this.px = 0;
    this.py = 0;
    this.vy = 0;
    this.speed = 25 * this.ctx.template.params.baseSpeed;
    this.wheeliePitch = 0;
    this.stamina = 100;
    this.shields = 3;
    this.invulnTimer = 0;
    this.score = 0;
    this.combo = 1;
    this.distance = 0;
    this.elapsed = 0;
    this.bikeRoot.setPosition(0, 0, 0);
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
      metricLabel: 'Distance',
      metricValue: `${Math.round(this.distance)}m`,
      secondaryLabel: 'Speed',
      secondaryValue: `${Math.round(this.speed * 2.4)} km/h`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = this.elapsed * 0.4;
      this.ctx.camera.setPosition(Math.sin(a) * 6.5, 3.6, Math.cos(a) * 6.5 + 1.5);
      this.ctx.camera.lookAt(0, 1.2, -1);
      return;
    }

    if (phase !== 'playing') return;

    const sprinting = input.secondaryHeld && this.stamina > 6;
    if (sprinting) this.stamina = Math.max(0, this.stamina - 35 * dt);
    else this.stamina = Math.min(100, this.stamina + 18 * dt);

    const targetSpd =
      (26 + Math.min(16, this.distance * 0.015)) *
      this.ctx.template.params.baseSpeed *
      this.speedMult *
      (sprinting ? 1.38 : 1.0);
    this.speed = damp(this.speed, targetSpd, 5, dt);

    this.px = clamp(this.px + input.moveX * 13.5 * this.ctx.template.params.turnIntensity * dt, -7.2, 7.2);

    // Bunny-hop / wheelie jump
    if ((input.primaryJustPressed || input.primaryBuffer > 0) && this.py <= 0.05) {
      this.vy = 11.4;
      this.wheeliePitch = 28;
      input.primaryBuffer = 0;
      arcadeAudio.playJump();
    }

    if (this.py > 0 || this.vy > 0) {
      this.vy -= 26 * this.gravityMult * dt;
      this.py += this.vy * dt;
      if (this.py <= 0) {
        this.py = 0;
        this.vy = 0;
      }
    }

    const wheelieBonus = input.moveY < -0.25 && this.py <= 0.05;
    this.wheeliePitch = damp(this.wheeliePitch, this.py > 0.1 ? clamp(this.vy * 2.2, -16, 26) : wheelieBonus ? 22 : 0, 9, dt);
    if (wheelieBonus) this.score += 120 * dt;

    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      this.bikeRoot.enabled = Math.floor(this.invulnTimer * 18) % 2 === 0 || this.invulnTimer <= 0.04;
    } else {
      this.bikeRoot.enabled = true;
    }

    const stepZ = this.speed * dt;
    this.distance += stepZ;
    this.score += stepZ * 1.15;

    // Spin bike wheels realistically
    this.frontWheel.rotate(-this.speed * 22 * dt, 0, 0);
    this.rearWheel.rotate(-this.speed * 22 * dt, 0, 0);

    this.bikeRoot.setPosition(this.px, this.py, 0);
    this.bikeRoot.setEulerAngles(this.wheeliePitch, clamp(-input.moveX * 12, -16, 16), clamp(-input.moveX * 26, -30, 30));

    // Scroll trees
    for (const t of this.trees) {
      const p = t.getPosition();
      let nz = p.z + stepZ;
      if (nz > 14) nz -= 20 * 10;
      t.setPosition(p.x, p.y, nz);
    }

    // Slalom gates
    for (const g of this.gates) {
      g.z += stepZ;
      if (g.z > 10) {
        g.z -= 7 * 26;
        g.x = (this.rng() * 2 - 1) * 5.0;
        g.passed = false;
      }
      g.entity.setPosition(g.x, 0, g.z);

      if (!g.passed && g.z > -1.0 && g.z < 1.2) {
        g.passed = true;
        if (Math.abs(this.px - g.x) < 2.4) {
          this.combo = Math.min(12, this.combo + 1);
          this.score += 220 * this.combo;
          this.ctx.particles.burst(g.x, 1.4, 0, 12, 7, 0.2);
          arcadeAudio.playCollect(this.combo);
        } else {
          this.combo = 1;
        }
      }
    }

    // Jumps & boulders
    for (const o of this.obstacles) {
      o.z += stepZ;
      if (o.z > 12) {
        o.z -= 10 * 19;
        o.x = (this.rng() * 2 - 1) * 5.8;
      }
      o.entity.setPosition(o.x, 0, o.z);

      if (Math.abs(o.z) < 1.9 && Math.abs(this.px - o.x) < (o.isJump ? 1.85 : 1.35)) {
        if (o.isJump && this.py < 0.7) {
          this.vy = 14.5;
          this.score += 260 * this.combo;
          this.combo = Math.min(12, this.combo + 1);
          this.ctx.particles.burst(this.px, 0.8, 0, 14, 8, 0.22);
          arcadeAudio.playBoost();
        } else if (!o.isJump && this.py < 1.1 && this.invulnTimer <= 0) {
          this.shields -= 1;
          this.combo = 1;
          this.invulnTimer = 1.25;
          this.ctx.triggerShake(0.6);
          this.ctx.triggerHitstop(0.05);
          this.ctx.particles.burst(this.px, 0.8, 0, 18, 9, 0.26);
          arcadeAudio.playHit(true);
          if (this.shields <= 0) {
            this.bikeRoot.enabled = true;
            this.pushHud();
            this.ctx.finishRun('gameover', Math.round(this.score), 'Trail Wipeout');
            return;
          }
        }
      }
    }

    const camPos = this.ctx.camera.getPosition();
    this.ctx.camera.setPosition(
      damp(camPos.x, this.px * 0.52, 7, dt),
      damp(camPos.y, this.py + (this.camMode === 'overhead' ? 12 : 4.2), 6, dt),
      damp(camPos.z, this.camMode === 'dynamic' ? 6.2 : 7.8, 6, dt)
    );
    this.ctx.camera.lookAt(this.px * 0.45, this.py + 1.2, -16);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.gates = [];
    this.obstacles = [];
    this.trees = [];
  }
}
