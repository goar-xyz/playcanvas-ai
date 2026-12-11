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

interface GrindRail {
  entity: pc.Entity;
  x: number;
  z: number;
  len: number;
  height: number;
}

interface VertRamp {
  entity: pc.Entity;
  x: number;
  z: number;
  w: number;
}

interface TrickRing {
  entity: pc.Entity;
  x: number;
  y: number;
  z: number;
  collected: boolean;
}

export class SkateParkEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private skaterRoot!: pc.Entity;
  private skaterModel: pc.Entity | null = null;
  private boardEntity!: pc.Entity;
  private rails: GrindRail[] = [];
  private ramps: VertRamp[] = [];
  private rings: TrickRing[] = [];
  private rng = createSeededRandom(13);

  private px = 0;
  private py = 0;
  private pz = 0;
  private vy = 0;
  private speed = 17;
  private flipSpin = 0;
  private yawSpin = 0;
  private grinding = false;
  private airTrickCount = 0;
  private lastTrickLabel = 'Carving';
  private score = 0;
  private combo = 1;
  private timeLeft = 60;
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

    const concreteMat = pbr.createMaterial({
      hex: template.palette.ground,
      role: 'ground',
      texture: 'concrete',
      tiling: [8, 30],
      metalness: 0.2,
      gloss: 0.56,
      clearcoat: 0.24,
    });
    const copingMat = pbr.createMaterial({
      hex: '#E2E8F0',
      metalness: 0.94,
      gloss: 0.9,
      clearcoat: 0.85,
      texture: 'brushed',
    });
    const rampMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
      texture: 'concrete',
      tiling: [2, 16],
    });
    const deckMat = pbr.createMaterial({
      hex: template.palette.secondary,
      role: 'secondary',
      finish: studio.finishId,
      clearcoat: 0.92,
      clearcoatGloss: 0.96,
    });
    const accentMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 2.1,
    });

    // Long sculpted weathered concrete skatepark plaza + side quarter-pipe banks with steel coping pipes
    pbr.addPart(worldRoot, 'box', [0, -0.4, -70], [22, 0.8, 220], concreteMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [-10.5, 1.4, -70], [2.6, 3.6, 220], rampMat, [0, 0, -24], false);
    pbr.addPart(worldRoot, 'box', [10.5, 1.4, -70], [2.6, 3.6, 220], rampMat, [0, 0, 24], false);
    pbr.addPart(worldRoot, 'cylinder', [-11.4, 3.15, -70], [0.24, 220, 0.24], copingMat, [90, 0, 0], false);
    pbr.addPart(worldRoot, 'cylinder', [11.4, 3.15, -70], [0.24, 220, 0.24], copingMat, [90, 0, 0], false);

    // Park architectural light pylons & urban plaza planters along the upper promenade
    for (let z = 6; z >= -130; z -= 24) {
      pbr.buildLightPylon(worldRoot, [-13.2, 2.8, z], 6.2, studio.accentHex, 90);
      pbr.buildLightPylon(worldRoot, [13.2, 2.8, z], 6.2, studio.accentHex, -90);
      if (Math.abs(z) % 48 === 6) {
        pbr.buildDetailedTree(worldRoot, [-15.2, 2.6, z - 10], 0.95, '#1F6A44', '#4B3629');
        pbr.buildDetailedTree(worldRoot, [15.2, 2.6, z - 10], 0.95, '#1F6A44', '#4B3629');
      }
    }

    // Brushed-steel grind rails with luminous end caps
    for (let i = 0; i < 8; i++) {
      const len = 10 + this.rng() * 5;
      const x = (this.rng() > 0.5 ? 1 : -1) * (2.4 + this.rng() * 3.8);
      const z = -22 - i * 24;
      const e = new pc.Entity(`Rail_${i}`);
      pbr.addPart(e, 'cylinder', [0, 0.95, 0], [0.18, len, 0.18], copingMat, [90, 0, 0]);
      pbr.addPart(e, 'sphere', [0, 0.95, -len * 0.5], [0.24, 0.24, 0.24], accentMat, undefined, false);
      pbr.addPart(e, 'sphere', [0, 0.95, len * 0.5], [0.24, 0.24, 0.24], accentMat, undefined, false);
      pbr.addPart(e, 'cylinder', [0, 0.45, -len * 0.4], [0.15, 0.95, 0.15], rampMat);
      pbr.addPart(e, 'cylinder', [0, 0.45, len * 0.4], [0.15, 0.95, 0.15], rampMat);
      e.setPosition(x, 0, z);
      worldRoot.addChild(e);
      this.rails.push({ entity: e, x, z, len, height: 1.0 });
    }

    // Launch vert kickers with brushed coping edge
    for (let i = 0; i < 6; i++) {
      const x = (this.rng() * 2 - 1) * 5.2;
      const z = -34 - i * 32;
      const e = new pc.Entity(`Kicker_${i}`);
      pbr.addContactShadow(e, 2.8, 0.03, 0.42);
      pbr.addPart(e, 'box', [0, 0.55, 0], [4.2, 0.3, 5.2], rampMat, [18, 0, 0]);
      pbr.addPart(e, 'box', [0, 1.42, -2.3], [4.2, 0.14, 0.28], accentMat, undefined, false);
      e.setPosition(x, 0, z);
      worldRoot.addChild(e);
      this.ramps.push({ entity: e, x, z, w: 4.2 });
    }

    // Bonus trick orbs above rails & ramps
    for (let i = 0; i < 8; i++) {
      const e = new pc.Entity(`TrickRing_${i}`);
      pbr.addPart(e, 'sphere', [0, 0, 0], [0.95, 0.95, 0.95], accentMat, undefined, false);
      const x = (this.rng() * 2 - 1) * 5.4;
      const y = 2.2 + this.rng() * 2.2;
      const z = -18 - i * 22;
      e.setPosition(x, y, z);
      worldRoot.addChild(e);
      this.rings.push({ entity: e, x, y, z, collected: false });
    }

    // Contoured Kicktail Skateboard Deck + Urethane Torus Wheels + Sculpted Skater
    this.skaterRoot = new pc.Entity('SkaterRoot');
    pbr.addContactShadow(this.skaterRoot, 1.25, 0.03, 0.54);
    this.boardEntity = new pc.Entity('Skateboard');
    const curvedDeck = pbr.createLoftedHull([
      { z: -1.08, rx: 0.14, ry: 0.035, yOff: 0.26 },
      { z: -0.76, rx: 0.34, ry: 0.04, yOff: 0.18 },
      { z: 0.0, rx: 0.36, ry: 0.04, yOff: 0.17 },
      { z: 0.76, rx: 0.34, ry: 0.04, yOff: 0.18 },
      { z: 1.08, rx: 0.14, ry: 0.035, yOff: 0.26 },
    ], 16);
    const fallbackDeck = new pc.Entity('FallbackDeck');
    pbr.addMeshPart(fallbackDeck, curvedDeck, [0, 0, 0], [1, 1, 1], accentMat);
    pbr.buildSmoothWheel(fallbackDeck, [-0.26, 0.085, -0.58], 0.085, 0.06, deckMat, copingMat);
    pbr.buildSmoothWheel(fallbackDeck, [0.26, 0.085, -0.58], 0.085, 0.06, deckMat, copingMat);
    pbr.buildSmoothWheel(fallbackDeck, [-0.26, 0.085, 0.58], 0.085, 0.06, deckMat, copingMat);
    pbr.buildSmoothWheel(fallbackDeck, [0.26, 0.085, 0.58], 0.085, 0.06, deckMat, copingMat);
    this.boardEntity.addChild(fallbackDeck);
    this.skaterRoot.addChild(this.boardEntity);

    playCanvasVault
      .instantiateGlb(ctx.app, '/htmlz-assets/02_Vehicles/skate_park_skateboard.glb', {
        targetSize: 2.15,
        position: [0, 0.02, 0],
        rotationY: 0,
      })
      .then((res) => {
        if (this.disposed) {
          res.root.destroy();
          return;
        }
        fallbackDeck.enabled = false;
        this.boardEntity.addChild(res.root);
      })
      .catch(() => {});

    // Sculpted athletic skater silhouette standing on curved deck (upgraded live with PlayCanvas multi-clip Bitmoji!)
    const fallbackSkater = new pc.Entity('FallbackSkater');
    pbr.addPart(fallbackSkater, 'capsule', [0, 1.18, 0], [0.46, 0.78, 0.34], rampMat);
    pbr.addPart(fallbackSkater, 'sphere', [0, 1.76, 0], [0.38, 0.38, 0.42], deckMat);
    pbr.addPart(fallbackSkater, 'capsule', [0, 0.56, -0.22], [0.18, 0.64, 0.18], deckMat, [14, 0, 0]);
    pbr.addPart(fallbackSkater, 'capsule', [0, 0.56, 0.22], [0.18, 0.64, 0.18], deckMat, [-14, 0, 0]);
    this.skaterRoot.addChild(fallbackSkater);
    worldRoot.addChild(this.skaterRoot);

    playCanvasVault
      .instantiateGlb(ctx.app, 'pc-bitmoji', {
        targetSize: 1.78,
        position: [0, 0.19, 0],
        rotationY: Math.PI,
        autoPlayAnim: 'Run',
      })
      .then((res) => {
        if (this.disposed) {
          res.root.destroy();
          return;
        }
        fallbackSkater.enabled = false;
        this.skaterModel = res.modelEntity;
        this.skaterRoot.addChild(res.root);
      })
      .catch(() => {});

    const plazaProps: Array<{ id: string; pos: [number, number, number]; size: number; yaw?: number }> = [
      { id: 'pc-concrete-pavilion', pos: [0, -0.4, -36], size: 42 },
      { id: '/htmlz-assets/04_Environments_Buildings/skate_park_halfpipe.glb', pos: [-17.5, 2.6, -24], size: 9.5, yaw: Math.PI * 0.5 },
      { id: '/htmlz-assets/04_Environments_Buildings/skate_park_quarterpipe.glb', pos: [17.5, 2.6, -32], size: 7.2, yaw: -Math.PI * 0.5 },
      { id: '/htmlz-assets/05_Props_Creatures/skate_park_bench.glb', pos: [12.6, 2.75, -24], size: 2.8, yaw: -Math.PI * 0.5 },
      { id: 'pc-splat-biker', pos: [-12.5, 2.75, -12], size: 3.2, yaw: Math.PI * 0.4 },
      { id: 'pc-bench', pos: [12.4, 2.75, -14], size: 2.3, yaw: -Math.PI * 0.5 },
      { id: 'boombox', pos: [12.2, 3.32, -13.3], size: 0.75, yaw: -Math.PI * 0.5 },
      { id: 'pc-cat', pos: [-12.2, 2.75, -18], size: 0.9, yaw: Math.PI * 0.35 },
    ];
    for (const pp of plazaProps) {
      playCanvasVault
        .instantiateGlb(ctx.app, pp.id, {
          targetSize: pp.size,
          position: pp.pos,
          rotationY: pp.yaw ?? 0,
          autoPlayAnim: true,
          revealEffect: true,
        })
        .then((res) => {
          if (!this.disposed) worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    this.resetState();
  }

  private resetState(): void {
    this.px = 0;
    this.py = 0;
    this.pz = 0;
    this.vy = 0;
    this.speed = 17.5 * this.ctx.template.params.baseSpeed;
    this.flipSpin = 0;
    this.yawSpin = 0;
    this.grinding = false;
    this.airTrickCount = 0;
    this.lastTrickLabel = 'Carving';
    this.score = 0;
    this.combo = 1;
    this.timeLeft = 60;
    this.elapsed = 0;
    this.skaterRoot.setPosition(0, 0, 0);
    this.pushHud();
  }

  public startRun(): void {
    this.resetState();
    arcadeAudio.playJump();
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
      health: Math.ceil(this.timeLeft / 12),
      maxHealth: 5,
      metricLabel: 'Time',
      metricValue: `${Math.max(0, Math.ceil(this.timeLeft))}s`,
      secondaryLabel: 'Trick',
      secondaryValue: this.lastTrickLabel,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = this.elapsed * 0.45;
      this.ctx.camera.setPosition(Math.sin(a) * 6.8, 3.6, Math.cos(a) * 6.8 + 1.5);
      this.ctx.camera.lookAt(0, 1.1, -2);
      return;
    }

    if (phase !== 'playing') return;

    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.pushHud();
      this.ctx.finishRun('victory', Math.round(this.score), 'Skate Session Complete');
      return;
    }

    const runSpd = (18 + input.moveY * 5.5) * this.ctx.template.params.baseSpeed * this.speedMult;
    this.speed = damp(this.speed, clamp(runSpd, 11, 32), 5, dt);
    this.px = clamp(this.px + input.moveX * 12.5 * this.ctx.template.params.turnIntensity * dt, -7.8, 7.8);

    const onGround = this.py <= 0.02 || this.grinding;

    // Ollie / Kickflip
    if ((input.primaryJustPressed || input.primaryBuffer > 0) && onGround) {
      this.vy = 11.2;
      this.grinding = false;
      this.flipSpin = 360;
      this.airTrickCount = 1;
      this.lastTrickLabel = 'Ollie Kickflip';
      input.primaryBuffer = 0;
      this.skaterModel?.anim?.baseLayer?.transition('Jump', 0.1);
      arcadeAudio.playJump();
    } else if (input.secondaryJustPressed && !onGround) {
      // Mid-air 360 Shuvit / Heelflip bonus!
      this.yawSpin += 360;
      this.flipSpin += 360;
      this.airTrickCount += 1;
      this.score += 240 * this.combo;
      this.combo = Math.min(12, this.combo + 1);
      this.lastTrickLabel = this.airTrickCount >= 2 ? '360 Tre-Flip!' : 'Heelflip';
      this.ctx.particles.burst(this.px, this.py + 0.5, 0, 10, 7, 0.2);
      arcadeAudio.playCollect(this.combo);
    }

    // Gravity
    if (!this.grinding) {
      this.vy -= 26 * this.gravityMult * dt;
      this.py += this.vy * dt;
    }

    if (this.py <= 0) {
      if (this.airTrickCount > 0) {
        this.score += 180 * this.airTrickCount * this.combo;
        this.ctx.particles.burst(this.px, 0.2, 0, 10, 6, 0.18);
        this.airTrickCount = 0;
        this.skaterModel?.anim?.baseLayer?.transition('Run', 0.15);
      }
      this.py = 0;
      this.vy = 0;
    }

    const stepZ = this.speed * dt;
    this.grinding = false;

    // Scroll & interact with Grind Rails
    for (const r of this.rails) {
      r.z += stepZ;
      if (r.z > 16) {
        r.z -= 8 * 24;
        r.x = (this.rng() > 0.5 ? 1 : -1) * (2.2 + this.rng() * 4.2);
      }
      r.entity.setPosition(r.x, 0, r.z);

      if (Math.abs(r.z) < r.len * 0.52 && Math.abs(this.px - r.x) < 1.15 && this.py >= 0.4 && this.py <= 1.65 && this.vy <= 2) {
        this.grinding = true;
        this.py = r.height;
        this.vy = 0;
        this.px = damp(this.px, r.x, 14, dt);
        this.score += 260 * dt * this.combo;
        this.lastTrickLabel = '50-50 Rail Grind';
        if (Math.random() < 0.3) {
          this.ctx.particles.burst(this.px, r.height, 0, 3, 4, 0.14);
        }
      }
    }

    // Scroll & launch off Vert Kickers
    for (const ramp of this.ramps) {
      ramp.z += stepZ;
      if (ramp.z > 14) {
        ramp.z -= 6 * 32;
        ramp.x = (this.rng() * 2 - 1) * 5.4;
      }
      ramp.entity.setPosition(ramp.x, 0, ramp.z);

      if (Math.abs(ramp.z) < 2.2 && Math.abs(this.px - ramp.x) < ramp.w * 0.5 && this.py < 0.8) {
        this.vy = 15.2;
        this.airTrickCount += 1;
        this.combo = Math.min(12, this.combo + 1);
        this.score += 320 * this.combo;
        this.lastTrickLabel = 'Mega-Vert Air!';
        this.ctx.particles.burst(this.px, 0.8, 0, 14, 8, 0.24);
        arcadeAudio.playBoost();
      }
    }

    // Collectible trick orbs
    for (const ring of this.rings) {
      ring.z += stepZ;
      ring.entity.rotate(0, 140 * dt, 0);
      if (ring.z > 12) {
        ring.z -= 8 * 22;
        ring.x = (this.rng() * 2 - 1) * 5.6;
        ring.y = 1.6 + this.rng() * 2.8;
        ring.collected = false;
        ring.entity.enabled = true;
      }
      ring.entity.setPosition(ring.x, ring.y, ring.z);

      if (!ring.collected && Math.abs(ring.z) < 1.8 && Math.hypot(this.px - ring.x, this.py + 0.9 - ring.y) < 1.85) {
        ring.collected = true;
        ring.entity.enabled = false;
        this.combo = Math.min(12, this.combo + 1);
        this.score += 250 * this.combo;
        this.ctx.particles.burst(ring.x, ring.y, 0, 14, 8, 0.22);
        arcadeAudio.playCollect(this.combo);
      }
    }

    // Animate board flip & skater stance
    this.flipSpin = damp(this.flipSpin, 0, 9, dt);
    this.yawSpin = damp(this.yawSpin, 0, 9, dt);
    this.skaterRoot.setPosition(this.px, this.py, 0);
    this.skaterRoot.setEulerAngles(0, this.yawSpin, clamp(-input.moveX * 18, -22, 22));
    this.boardEntity.setLocalEulerAngles(0, this.grinding ? 18 : 0, this.flipSpin);

    // Camera follow
    const camPos = this.ctx.camera.getPosition();
    this.ctx.camera.setPosition(
      damp(camPos.x, this.px * 0.55, 7, dt),
      damp(camPos.y, this.py + (this.camMode === 'overhead' ? 11 : 4.1), 6, dt),
      damp(camPos.z, this.camMode === 'dynamic' ? 6.2 : 7.6, 6, dt)
    );
    this.ctx.camera.lookAt(this.px * 0.45, this.py + 1.2, -14);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.skaterModel = null;
    this.rails = [];
    this.ramps = [];
    this.rings = [];
  }
}
