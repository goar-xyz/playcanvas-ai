import * as pc from 'playcanvas';
import type { GamePhase, StudioConfig, UnifiedInputState } from '../../types/game';
import {
  clamp,
  damp,
  type EngineContext,
  type PlayableEngineModule,
} from '../engineTypes';
import { arcadeAudio } from '../audio';
import { playCanvasVault } from '../playcanvasAssetVault';

type KickState = 'aim' | 'power' | 'flight' | 'result';

export class SoccerStadiumEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private ballEntity!: pc.Entity;
  private reticleEntity!: pc.Entity;
  private keeperEntity!: pc.Entity;
  private topCornerTargets: pc.Entity[] = [];

  private kickState: KickState = 'aim';
  private targetX = 0;
  private targetY = 1.6;
  private curveSpin = 0;
  private meter = 0.5;
  private meterDir = 1;

  private bx = 0;
  private by = 0.3;
  private bz = 10.5;
  private vx = 0;
  private vy = 0;
  private vz = 0;

  private keeperX = 0;
  private keeperTargetX = 0;
  private keeperTilt = 0;
  private resultTimer = 0;

  private kicksTaken = 0;
  private goals = 0;
  private streak = 0;
  private score = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';
  private disposed = false;

  private readonly goalZ = -10.5;
  private readonly goalHalfW = 4.2;
  private readonly goalH = 3.1;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldRoot, template, pbr, studio } = ctx;
    this.applyStudio(studio);

    const pitchMat = pbr.createMaterial({
      hex: template.palette.ground,
      role: 'ground',
      texture: 'stripe',
      tiling: [4, 10],
      metalness: 0.08,
      gloss: 0.45,
    });
    const lineMat = pbr.createMaterial({
      hex: '#F8FAFC',
      emissiveHex: '#CBD5E1',
      emissiveIntensity: 0.35,
    });
    const postMat = pbr.createMaterial({
      hex: '#F1F5F9',
      metalness: 0.72,
      gloss: 0.88,
    });
    const netMat = pbr.createMaterial({
      hex: '#94A3B8',
      metalness: 0.25,
      gloss: 0.4,
      opacity: 0.32,
    });
    const stadiumMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
    });
    const accentMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 2.0,
    });

    // Stadium pitch & penalty box lines
    pbr.addPart(worldRoot, 'box', [0, -0.4, 0], [34, 0.8, 34], pitchMat);
    pbr.addPart(worldRoot, 'box', [0, 0.02, -10.5], [24, 0.03, 0.18], lineMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [0, 0.02, 2.0], [16, 0.03, 0.16], lineMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [-8, 0.02, -4.2], [0.16, 0.03, 12.6], lineMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [8, 0.02, -4.2], [0.16, 0.03, 12.6], lineMat, undefined, false);
    pbr.addPart(worldRoot, 'cylinder', [0, 0.03, 10.5], [0.46, 0.03, 0.46], lineMat, undefined, false);

    // Goal frame & net canopy
    pbr.addPart(worldRoot, 'cylinder', [-this.goalHalfW, this.goalH * 0.5, this.goalZ], [0.22, this.goalH, 0.22], postMat);
    pbr.addPart(worldRoot, 'cylinder', [this.goalHalfW, this.goalH * 0.5, this.goalZ], [0.22, this.goalH, 0.22], postMat);
    pbr.addPart(worldRoot, 'box', [0, this.goalH, this.goalZ], [this.goalHalfW * 2 + 0.22, 0.22, 0.22], postMat);
    pbr.addPart(worldRoot, 'box', [0, this.goalH * 0.5, this.goalZ - 2.3], [this.goalHalfW * 2, this.goalH, 0.1], netMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [0, this.goalH, this.goalZ - 1.15], [this.goalHalfW * 2, 0.1, 2.3], netMat, undefined, false);

    // Top-corner bonus target rings
    this.topCornerTargets = [
      pbr.addPart(worldRoot, 'sphere', [-3.15, 2.35, this.goalZ - 0.1], [0.85, 0.85, 0.22], accentMat, undefined, false),
      pbr.addPart(worldRoot, 'sphere', [3.15, 2.35, this.goalZ - 0.1], [0.85, 0.85, 0.22], accentMat, undefined, false),
    ];

    // Multi-tier championship stadium stands, LED perimeter ad boards & 4 towering floodlight masts with volumetric shafts
    const tierMat = pbr.createMaterial({
      hex: '#19202E',
      texture: 'concrete',
      tiling: [6, 2],
      metalness: 0.25,
      gloss: 0.48,
    });
    const floodMat = pbr.createMaterial({
      hex: '#FFFBEB',
      emissiveHex: '#FFFBEB',
      emissiveIntensity: 3.0,
    });
    for (let t = 0; t < 3; t++) {
      pbr.addPart(worldRoot, 'box', [0, 1.2 + t * 1.8, -16.4 - t * 2.0], [38, 1.7, 2.0], t % 2 === 0 ? tierMat : stadiumMat, undefined, false);
      pbr.addPart(worldRoot, 'box', [-18.5 - t * 1.9, 1.2 + t * 1.8, -1], [2.0, 1.7, 34], t % 2 === 0 ? tierMat : stadiumMat, undefined, false);
      pbr.addPart(worldRoot, 'box', [18.5 + t * 1.9, 1.2 + t * 1.8, -1], [2.0, 1.7, 34], t % 2 === 0 ? tierMat : stadiumMat, undefined, false);
    }
    // Glowing perimeter LED pitchside ribbon
    pbr.addPart(worldRoot, 'box', [0, 0.55, -14.8], [32, 0.85, 0.28], accentMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [0, 6.2, -16.2], [34, 0.28, 0.25], accentMat, undefined, false);

    // 4 Corner Stadium Floodlight Masts with additive volumetric shafts illuminating the penalty box
    const mastCoords: Array<[number, number, number]> = [
      [-15.5, -15.5, 22],
      [15.5, -15.5, -22],
      [-16.5, 13.5, 22],
      [16.5, 13.5, -22],
    ];
    for (const [mx, mz, tiltZ] of mastCoords) {
      pbr.addPart(worldRoot, 'cylinder', [mx, 7.5, mz], [0.55, 15, 0.55], stadiumMat, undefined, false);
      pbr.addPart(worldRoot, 'box', [mx, 14.6, mz], [3.2, 1.4, 0.6], floodMat, [22, 0, tiltZ], false);
      const beam = pbr.buildVolumetricBeam(worldRoot, [mx * 0.62, 6.8, mz * 0.62], 4.5, 15.5, '#FFF8E1', 0.08);
      beam.setLocalEulerAngles(mz < 0 ? 18 : -18, 0, mx < 0 ? -18 : 18);
    }

    // Diving Goalkeeper composite rig + grounded contact shadow (upgraded live with rigged CesiumMan GLB!)
    const keeper = new pc.Entity('Goalkeeper');
    const keeperFallback = new pc.Entity('KeeperFallback');
    keeper.addChild(keeperFallback);
    pbr.addContactShadow(keeper, 0.95, 0.03, 0.5);
    const jerseyMat = pbr.createMaterial({
      hex: '#EF4444',
      emissiveHex: '#991B1B',
      emissiveIntensity: 0.35,
      gloss: 0.65,
    });
    const gloveMat = pbr.createMaterial({ hex: '#FACC15', emissiveHex: '#FACC15', emissiveIntensity: 0.7 });
    pbr.addPart(keeperFallback, 'box', [0, 1.25, 0], [0.78, 0.92, 0.42], jerseyMat);
    pbr.addPart(keeperFallback, 'sphere', [0, 1.92, 0], [0.42, 0.42, 0.42], postMat);
    pbr.addPart(keeperFallback, 'box', [-0.72, 1.38, 0], [0.68, 0.22, 0.22], jerseyMat);
    pbr.addPart(keeperFallback, 'box', [0.72, 1.38, 0], [0.68, 0.22, 0.22], jerseyMat);
    pbr.addPart(keeperFallback, 'sphere', [-1.08, 1.38, 0], [0.28, 0.28, 0.28], gloveMat);
    pbr.addPart(keeperFallback, 'sphere', [1.08, 1.38, 0], [0.28, 0.28, 0.28], gloveMat);
    pbr.addPart(keeperFallback, 'box', [-0.22, 0.42, 0], [0.24, 0.84, 0.24], stadiumMat);
    pbr.addPart(keeperFallback, 'box', [0.22, 0.42, 0], [0.24, 0.84, 0.24], stadiumMat);
    keeper.setPosition(0, 0, this.goalZ + 0.65);
    worldRoot.addChild(keeper);
    this.keeperEntity = keeper;

    playCanvasVault
      .instantiateGlb(ctx.app, 'cesium-man', {
        targetSize: 2.05,
        autoPlayAnim: true,
      })
      .then((res) => {
        if (this.disposed) {
          res.root.destroy();
          return;
        }
        keeperFallback.enabled = false;
        keeper.addChild(res.root);
      })
      .catch(() => {});

    const stadiumProps: Array<{ id: string; pos: [number, number, number]; size: number; yaw?: number }> = [
      { id: 'soldier', pos: [-9.8, 0, 4.5], size: 1.95, yaw: Math.PI * 0.4 },
      { id: 'pc-bench', pos: [-11.5, 0, 3.0], size: 2.4, yaw: Math.PI * 0.5 },
      { id: 'pc-statue', pos: [11.8, 0, -12.5], size: 4.2, yaw: -Math.PI * 0.25 },
      { id: 'fox', pos: [9.6, 0, 5.2], size: 1.35, yaw: -Math.PI * 0.5 },
      { id: 'water-bottle', pos: [-11.1, 0.6, 2.5], size: 0.45 },
    ];
    for (const sp of stadiumProps) {
      playCanvasVault
        .instantiateGlb(ctx.app, sp.id, {
          targetSize: sp.size,
          position: sp.pos,
          rotationY: sp.yaw ?? 0,
          autoPlayAnim: true,
        })
        .then((res) => {
          if (!this.disposed) worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    // Goal aim reticle
    this.reticleEntity = pbr.addPart(
      worldRoot,
      'sphere',
      [0, 1.6, this.goalZ + 0.2],
      [0.62, 0.62, 0.16],
      accentMat,
      undefined,
      false
    );

    // High-clearcoat match soccer ball
    const ballMat = pbr.createMaterial({ hex: '#FFFFFF', metalness: 0.1, gloss: 0.92, clearcoat: 0.95 });
    const patchMat = pbr.createMaterial({ hex: '#0F172A', gloss: 0.72 });
    const ball = new pc.Entity('SoccerBall');
    pbr.addPart(ball, 'sphere', [0, 0, 0], [0.58, 0.58, 0.58], ballMat);
    pbr.addPart(ball, 'box', [0, 0, 0], [0.6, 0.16, 0.16], patchMat, [45, 45, 0], false);
    pbr.addPart(ball, 'box', [0, 0, 0], [0.16, 0.6, 0.16], patchMat, [45, -45, 0], false);
    worldRoot.addChild(ball);
    this.ballEntity = ball;

    this.resetShootout();
  }

  private resetBall(): void {
    this.kickState = 'aim';
    this.bx = 0;
    this.by = 0.3;
    this.bz = 10.5;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.keeperX = 0;
    this.keeperTargetX = 0;
    this.keeperTilt = 0;
    this.keeperEntity.setPosition(0, 0, this.goalZ + 0.65);
    this.keeperEntity.setEulerAngles(0, 0, 0);
    this.ballEntity.setPosition(this.bx, this.by, this.bz);
    this.reticleEntity.enabled = true;
  }

  private resetShootout(): void {
    this.kicksTaken = 0;
    this.goals = 0;
    this.streak = 0;
    this.score = 0;
    this.targetX = 0;
    this.targetY = 1.6;
    this.curveSpin = 0;
    this.elapsed = 0;
    this.resetBall();
    this.pushHud();
  }

  public startRun(): void {
    this.resetShootout();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.camMode = config.cameraMode;
  }

  private pushHud(): void {
    const curveLabel =
      Math.abs(this.curveSpin) < 0.2 ? 'Straight' : this.curveSpin > 0 ? 'Curve R' : 'Curve L';
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: Math.max(1, this.streak + 1),
      health: Math.max(1, 8 - this.kicksTaken),
      maxHealth: 8,
      metricLabel: `Kick ${Math.min(8, this.kicksTaken + 1)}/8`,
      metricValue: `${this.goals} Goals`,
      secondaryLabel: 'Bend',
      secondaryValue: curveLabel,
      meterValue: this.kickState === 'power' ? this.meter : undefined,
      meterLabel: this.kickState === 'power' ? 'Strike Power (Green = Optimal)' : undefined,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = Math.sin(this.elapsed * 0.38) * 6.5;
      this.ctx.camera.setPosition(a, 4.4, 16.2);
      this.ctx.camera.lookAt(0, 1.4, this.goalZ);
      return;
    }

    if (phase !== 'playing') return;

    // Pulse top corner targets
    const s = 0.8 + Math.sin(this.elapsed * 5) * 0.1;
    for (const t of this.topCornerTargets) {
      t.setLocalScale(s, s, 0.2);
    }

    if (this.kickState === 'aim') {
      this.targetX = clamp(this.targetX + input.moveX * 6.2 * dt, -3.9, 3.9);
      this.targetY = clamp(this.targetY + input.moveY * 3.8 * dt, 0.45, 2.95);
      if (input.secondaryJustPressed || input.secondaryBuffer > 0) {
        input.secondaryBuffer = 0;
        this.curveSpin = this.curveSpin > 0.5 ? -1.4 : this.curveSpin < -0.5 ? 0 : 1.4;
        arcadeAudio.playDash();
      }
      this.reticleEntity.setPosition(this.targetX, this.targetY, this.goalZ + 0.2);
      // Keeper paces across goal line
      this.keeperX = Math.sin(this.elapsed * 2.1 * this.ctx.template.params.hazardDensity) * 1.9;
      this.keeperEntity.setPosition(this.keeperX, 0, this.goalZ + 0.65);

      if (input.primaryJustPressed || input.primaryBuffer > 0) {
        input.primaryBuffer = 0;
        this.kickState = 'power';
        this.meter = 0.15;
        this.meterDir = 1;
        arcadeAudio.playJump();
      }
    } else if (this.kickState === 'power') {
      this.meter += this.meterDir * 1.85 * this.speedMult * dt;
      if (this.meter >= 1) {
        this.meter = 1;
        this.meterDir = -1;
      } else if (this.meter <= 0.1) {
        this.meter = 0.1;
        this.meterDir = 1;
      }

      if (input.primaryJustPressed || input.primaryBuffer > 0) {
        input.primaryBuffer = 0;
        this.kickState = 'flight';
        this.reticleEntity.enabled = false;
        this.kicksTaken += 1;

        const flightT = 0.72 + (1 - this.meter) * 0.32;
        const g = 11.2;
        const overKick = this.meter > 0.86 ? (this.meter - 0.86) * 5.8 : 0;
        this.vx = (this.targetX - this.bx) / flightT - this.curveSpin * 2.2;
        this.vz = (this.goalZ - this.bz) / flightT;
        this.vy = (this.targetY + overKick - this.by + 0.5 * g * flightT * flightT) / flightT;

        // Keeper guesses dive direction (reactive but beatable via top corners & bend)
        const guessAccurate = Math.random() < 0.45 * this.ctx.template.params.hazardDensity;
        this.keeperTargetX = guessAccurate
          ? clamp(this.targetX * 0.88, -3.4, 3.4)
          : clamp(-this.targetX * 0.65, -3.2, 3.2);
        arcadeAudio.playHit(false);
      }
    } else if (this.kickState === 'flight') {
      this.vx += this.curveSpin * 6.2 * dt;
      this.vy -= 11.2 * dt;
      this.bx += this.vx * dt;
      this.by = Math.max(0.3, this.by + this.vy * dt);
      this.bz += this.vz * dt;
      this.ballEntity.setPosition(this.bx, this.by, this.bz);
      this.ballEntity.rotate(540 * dt, this.curveSpin * 220 * dt, 0);

      // Goalkeeper dive
      this.keeperX = damp(this.keeperX, this.keeperTargetX, 5.5, dt);
      this.keeperTilt = damp(this.keeperTilt, (this.keeperTargetX - this.keeperX) * -32, 8, dt);
      this.keeperEntity.setPosition(this.keeperX, Math.abs(this.keeperTilt) * 0.008, this.goalZ + 0.65);
      this.keeperEntity.setEulerAngles(0, 0, clamp(this.keeperTilt, -68, 68));

      // Check keeper save
      if (this.bz <= this.goalZ + 1.1 && this.bz >= this.goalZ + 0.2) {
        if (Math.abs(this.bx - this.keeperX) < 1.25 && this.by < 2.25) {
          // Saved!
          this.vz = Math.abs(this.vz) * 0.45;
          this.vx += (this.bx - this.keeperX) * 5;
          this.streak = 0;
          this.kickState = 'result';
          this.resultTimer = 0.95;
          this.ctx.particles.burst(this.bx, this.by, this.bz, 14, 8, 0.22);
          this.ctx.triggerShake(0.35);
          arcadeAudio.playHit(true);
          return;
        }
      }

      // Check goal plane
      if (this.bz <= this.goalZ) {
        const insideW = Math.abs(this.bx) < this.goalHalfW - 0.22;
        const insideH = this.by < this.goalH - 0.15;
        if (insideW && insideH) {
          this.goals += 1;
          this.streak += 1;
          const topCorner = Math.abs(this.bx) > 2.3 && this.by > 1.8;
          const pts = (topCorner ? 650 : 380) + this.streak * 95;
          this.score += pts;
          this.ctx.particles.burst(this.bx, this.by, this.goalZ, 26, 12, 0.28);
          this.ctx.triggerShake(topCorner ? 0.35 : 0.2);
          arcadeAudio.playVictory();
        } else {
          this.streak = 0;
          arcadeAudio.playBounce();
        }
        this.kickState = 'result';
        this.resultTimer = 1.0;
      }
    } else if (this.kickState === 'result') {
      this.resultTimer -= dt;
      if (this.resultTimer <= 0) {
        if (this.kicksTaken >= 8) {
          this.ctx.finishRun('victory', Math.round(this.score), `${this.goals}/8 Penalties Scored`);
          return;
        }
        this.resetBall();
      }
    }

    // Dynamic behind-ball broadcast camera
    const camPos = this.ctx.camera.getPosition();
    const cz = this.kickState === 'flight' ? damp(camPos.z, 10.5, 2.5, dt) : damp(camPos.z, 16.5, 6, dt);
    const cy = this.camMode === 'overhead' ? 11.5 : 3.3;
    this.ctx.camera.setPosition(damp(camPos.x, this.bx * 0.45, 5, dt), damp(camPos.y, cy, 5, dt), cz);
    this.ctx.camera.lookAt(this.bx * 0.4, 1.5, this.goalZ);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.05) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.topCornerTargets = [];
  }
}
