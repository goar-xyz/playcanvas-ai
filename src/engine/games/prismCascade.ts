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

interface PinBumper {
  entity: pc.Entity;
  x: number;
  z: number;
  r: number;
  flash: number;
  points: number;
}

export class PrismCascadeEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private ball!: pc.Entity;
  private leftFlipper!: pc.Entity;
  private rightFlipper!: pc.Entity;
  private bumpers: PinBumper[] = [];
  private rng = createSeededRandom(9);

  private bx = 4.2;
  private bz = 6.5;
  private vx = 0;
  private vz = 0;
  private leftAngle = -26;
  private rightAngle = 26;
  private leftPrev = false;
  private rightPrev = false;
  private ballsLeft = 3;
  private score = 0;
  private combo = 1;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private gravityMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';
  private disposed = false;

  private readonly tableHalfX = 5.4;
  private readonly tableHalfZ = 9.2;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldRoot, template, pbr, studio } = ctx;
    this.rng = createSeededRandom(template.params.seed);
    this.applyStudio(studio);

    const deckMat = pbr.createMaterial({
      hex: template.palette.ground,
      role: 'ground',
      texture: 'grid',
      tiling: [4, 7],
      metalness: 0.45,
      gloss: 0.8,
    });
    const railMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
    });
    const flipperMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 1.9,
    });
    const bumperMat = pbr.createMaterial({
      hex: template.palette.secondary,
      role: 'secondary',
      finish: studio.finishId,
    });
    const ballMat = pbr.createMaterial({
      hex: '#F1F5F9',
      metalness: 0.96,
      gloss: 0.96,
      texture: 'brushed',
    });

    const hx = this.tableHalfX;
    const hz = this.tableHalfZ;

    // Machined pinball playfield deck & rails
    pbr.addPart(worldRoot, 'box', [0, -0.35, 0], [hx * 2 + 1.2, 0.7, hz * 2 + 1.2], deckMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [-hx - 0.35, 0.5, 0], [0.7, 1.0, hz * 2 + 1.4], railMat);
    pbr.addPart(worldRoot, 'box', [hx + 0.35, 0.5, 0], [0.7, 1.0, hz * 2 + 1.4], railMat);
    pbr.addPart(worldRoot, 'box', [0, 0.5, -hz - 0.35], [hx * 2 + 1.4, 1.0, 0.7], railMat);
    // Corner top deflectors
    pbr.addPart(worldRoot, 'box', [-hx + 0.7, 0.45, -hz + 0.7], [2.4, 0.9, 0.4], railMat, [0, 45, 0]);
    pbr.addPart(worldRoot, 'box', [hx - 0.7, 0.45, -hz + 0.7], [2.4, 0.9, 0.4], railMat, [0, -45, 0]);
    // Lower side guide walls toward flippers
    pbr.addPart(worldRoot, 'box', [-3.9, 0.45, 5.2], [3.2, 0.8, 0.42], railMat, [0, -32, 0]);
    pbr.addPart(worldRoot, 'box', [3.9, 0.45, 5.2], [3.2, 0.8, 0.42], railMat, [0, 32, 0]);

    // Kinetic pop-bumpers (5–6 varied by template style)
    const bumperLayout: Array<[number, number, number, number]> =
      template.params.variantStyle % 2 === 0
        ? [
            [0, -5.2, 1.15, 220],
            [-2.6, -2.8, 1.0, 160],
            [2.6, -2.8, 1.0, 160],
            [0, -0.4, 0.95, 180],
            [-2.9, 1.8, 0.82, 140],
            [2.9, 1.8, 0.82, 140],
          ]
        : [
            [-2.2, -5.4, 1.05, 190],
            [2.2, -5.4, 1.05, 190],
            [0, -2.9, 1.25, 250],
            [-3.1, -0.3, 0.95, 150],
            [3.1, -0.3, 0.95, 150],
          ];

    for (let i = 0; i < bumperLayout.length; i++) {
      const [x, z, r, points] = bumperLayout[i];
      const e = new pc.Entity(`PinBumper_${i}`);
      pbr.addPart(e, 'cylinder', [0, 0.45, 0], [r * 2, 0.9, r * 2], bumperMat);
      pbr.addPart(e, 'cylinder', [0, 0.96, 0], [r * 1.45, 0.16, r * 1.45], flipperMat, undefined, false);
      e.setPosition(x, 0, z);
      worldRoot.addChild(e);
      this.bumpers.push({ entity: e, x, z, r, flash: 0, points });
    }

    // Dual Flippers pivoted at (-2.4, 0.4, 6.7) and (2.4, 0.4, 6.7)
    this.leftFlipper = new pc.Entity('LeftFlipper');
    this.leftFlipper.setPosition(-2.45, 0.4, 6.6);
    pbr.addPart(this.leftFlipper, 'box', [1.12, 0, 0], [2.25, 0.56, 0.42], flipperMat);
    worldRoot.addChild(this.leftFlipper);

    this.rightFlipper = new pc.Entity('RightFlipper');
    this.rightFlipper.setPosition(2.45, 0.4, 6.6);
    pbr.addPart(this.rightFlipper, 'box', [-1.12, 0, 0], [2.25, 0.56, 0.42], flipperMat);
    worldRoot.addChild(this.rightFlipper);

    // Chrome steel pinball upgraded live with ShaderBall + PlayCanvas Area-Lights Studio Hall & Draco Stanford Dragon!
    this.ball = new pc.Entity('ChromeBall');
    const fallbackBall = pbr.addPart(this.ball, 'sphere', [0, 0, 0], [0.76, 0.76, 0.76], ballMat);
    worldRoot.addChild(this.ball);

    playCanvasVault
      .instantiateGlb(ctx.app, 'shader-ball', {
        targetSize: 0.78,
        groundAtZero: false,
      })
      .then((res) => {
        if (this.disposed) {
          res.root.destroy();
          return;
        }
        fallbackBall.enabled = false;
        this.ball.addChild(res.root);
      })
      .catch(() => {});

    const studioHallProps: Array<{ id: string; pos: [number, number, number]; size: number; yaw?: number }> = [
      { id: 'pc-area-lights-room', pos: [0, -0.7, 0], size: 42 },
      { id: 'pc-stanford-dragon', pos: [0, 0.35, -hz - 2.1], size: 3.1 },
      { id: 'iridescence-lamp', pos: [-hx - 1.8, 0, -hz + 0.5], size: 2.2 },
      { id: 'iridescence-lamp', pos: [hx + 1.8, 0, -hz + 0.5], size: 2.2 },
    ];
    for (const sp of studioHallProps) {
      playCanvasVault
        .instantiateGlb(ctx.app, sp.id, {
          targetSize: sp.size,
          position: sp.pos,
          rotationY: sp.yaw ?? 0,
        })
        .then((res) => {
          if (!this.disposed) worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    this.resetState();
  }

  private launchBall(): void {
    this.bx = (this.rng() > 0.5 ? 1 : -1) * (1.8 + this.rng() * 1.8);
    this.bz = 4.2;
    this.vx = (this.rng() - 0.5) * 6.5;
    this.vz = -(22 + this.rng() * 4) * this.ctx.template.params.baseSpeed;
    arcadeAudio.playBoost();
  }

  private resetState(): void {
    this.ballsLeft = 3;
    this.score = 0;
    this.combo = 1;
    this.elapsed = 0;
    this.leftAngle = -26;
    this.rightAngle = 26;
    this.launchBall();
    this.pushHud();
  }

  public startRun(): void {
    this.resetState();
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
      health: this.ballsLeft,
      maxHealth: 3,
      metricLabel: 'Balls',
      metricValue: `${this.ballsLeft} / 3`,
      secondaryLabel: 'Multiplier',
      secondaryValue: `${this.combo}x`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = this.elapsed * 0.35;
      this.ctx.camera.setPosition(Math.sin(a) * 14, 15, Math.cos(a) * 14 + 4);
      this.ctx.camera.lookAt(0, 0, 0.5);
      return;
    }

    if (phase !== 'playing') return;

    // Left / Right flipper inputs (supports A/D, Left/Right, and Right/Left transparent action buttons!)
    const leftPressed = input.leftHeld || input.secondaryHeld;
    const rightPressed = input.rightHeld || input.primaryHeld;

    if (leftPressed && !this.leftPrev) arcadeAudio.playFlipper();
    if (rightPressed && !this.rightPrev) arcadeAudio.playFlipper();
    const leftJustSnapped = leftPressed && !this.leftPrev;
    const rightJustSnapped = rightPressed && !this.rightPrev;
    this.leftPrev = leftPressed;
    this.rightPrev = rightPressed;

    this.leftAngle = damp(this.leftAngle, leftPressed ? 30 : -26, 28, dt);
    this.rightAngle = damp(this.rightAngle, rightPressed ? -30 : 26, 28, dt);
    this.leftFlipper.setEulerAngles(0, this.leftAngle, 0);
    this.rightFlipper.setEulerAngles(0, this.rightAngle, 0);

    // Table gravity pulling down +Z
    const grav = 16.5 * this.ctx.template.params.gravity * this.gravityMult * this.speedMult;
    this.vz += grav * dt;

    // Sub-step integration for crisp bumper/flipper collisions
    const steps = 2;
    const sdt = dt / steps;
    const ballR = 0.38;

    for (let s = 0; s < steps; s++) {
      this.bx += this.vx * sdt;
      this.bz += this.vz * sdt;

      // Side & top wall rebounds
      if (this.bx < -this.tableHalfX + ballR) {
        this.bx = -this.tableHalfX + ballR;
        this.vx = Math.abs(this.vx) * 0.82;
      } else if (this.bx > this.tableHalfX - ballR) {
        this.bx = this.tableHalfX - ballR;
        this.vx = -Math.abs(this.vx) * 0.82;
      }
      if (this.bz < -this.tableHalfZ + ballR) {
        this.bz = -this.tableHalfZ + ballR;
        this.vz = Math.abs(this.vz) * 0.84;
      }

      // Lower side funnels guide ball toward flippers
      if (this.bz > 3.6 && this.bz < 6.4) {
        if (this.bx < -2.6 && this.bz > 4.6 + (this.bx + 5.2) * 0.65) {
          this.vx += 18 * sdt;
        } else if (this.bx > 2.6 && this.bz > 4.6 + (5.2 - this.bx) * 0.65) {
          this.vx -= 18 * sdt;
        }
      }

      // Pop-bumper strikes
      for (const b of this.bumpers) {
        const dx = this.bx - b.x;
        const dz = this.bz - b.z;
        const d = Math.hypot(dx, dz);
        const minD = b.r + ballR;
        if (d < minD && d > 0.001) {
          const nx = dx / d;
          const nz = dz / d;
          this.bx = b.x + nx * (minD + 0.04);
          this.bz = b.z + nz * (minD + 0.04);
          const launchSpd = Math.max(15.5, Math.hypot(this.vx, this.vz) * 1.08);
          this.vx = nx * launchSpd;
          this.vz = nz * launchSpd;
          b.flash = 0.16;
          this.combo = Math.min(12, this.combo + 1);
          this.score += b.points * this.combo;
          this.ctx.particles.burst(b.x, 0.9, b.z, 10, 7, 0.2);
          this.ctx.triggerShake(0.18);
          arcadeAudio.playBumper(this.combo);
        }
      }

      // Flipper strike zones
      const hitLeftZone = this.bx >= -2.7 && this.bx <= 0.1 && this.bz >= 5.7 && this.bz <= 7.5;
      if (hitLeftZone && (leftPressed || this.vz > 0)) {
        if (leftJustSnapped || (leftPressed && this.vz > -4)) {
          this.vz = -(20.5 + (this.bx + 2.5) * 2.2) * this.speedMult;
          this.vx += (this.bx + 1.1) * 3.8;
          this.bz = 5.65;
          this.ctx.particles.burst(this.bx, 0.6, this.bz, 8, 6, 0.18);
          arcadeAudio.playBumper(2);
        } else if (this.bz > 6.45 && this.vz > 0) {
          this.bz = 6.45;
          this.vz = -Math.abs(this.vz) * 0.45;
          this.vx += 4.5;
        }
      }

      const hitRightZone = this.bx >= -0.1 && this.bx <= 2.7 && this.bz >= 5.7 && this.bz <= 7.5;
      if (hitRightZone && (rightPressed || this.vz > 0)) {
        if (rightJustSnapped || (rightPressed && this.vz > -4)) {
          this.vz = -(20.5 + (2.5 - this.bx) * 2.2) * this.speedMult;
          this.vx += (this.bx - 1.1) * 3.8;
          this.bz = 5.65;
          this.ctx.particles.burst(this.bx, 0.6, this.bz, 8, 6, 0.18);
          arcadeAudio.playBumper(2);
        } else if (this.bz > 6.45 && this.vz > 0) {
          this.bz = 6.45;
          this.vz = -Math.abs(this.vz) * 0.45;
          this.vx -= 4.5;
        }
      }

      // Cap velocity
      const mag = Math.hypot(this.vx, this.vz);
      if (mag > 32) {
        this.vx = (this.vx / mag) * 32;
        this.vz = (this.vz / mag) * 32;
      }
    }

    // Animate bumper pop scale
    for (const b of this.bumpers) {
      if (b.flash > 0) {
        b.flash = Math.max(0, b.flash - dt);
        const s = 1 + (b.flash / 0.16) * 0.18;
        b.entity.setLocalScale(s, 1, s);
      } else {
        b.entity.setLocalScale(1, 1, 1);
      }
    }

    this.ball.setPosition(this.bx, 0.42, this.bz);

    // Ball drained past bottom
    if (this.bz > this.tableHalfZ + 1.2) {
      this.ballsLeft -= 1;
      this.combo = 1;
      this.ctx.triggerShake(0.45);
      arcadeAudio.playHit(true);
      if (this.ballsLeft <= 0) {
        this.pushHud();
        this.ctx.finishRun('gameover', Math.round(this.score), 'Table Complete');
        return;
      }
      this.launchBall();
    }

    // Camera framing
    const camPos = this.ctx.camera.getPosition();
    const cy = this.camMode === 'overhead' ? 21 : 15.5;
    const cz = this.camMode === 'overhead' ? 2.5 : 13.8;
    this.ctx.camera.setPosition(
      damp(camPos.x, this.bx * 0.15, 5, dt),
      damp(camPos.y, cy, 5, dt),
      damp(camPos.z, cz, 5, dt)
    );
    this.ctx.camera.lookAt(0, 0, 0.6);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.bumpers = [];
  }
}
