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

type ShotState = 'ready' | 'charging' | 'airborne';

const SHOOTING_SPOTS: [number, number][] = [
  [-6.8, -1.2],
  [-4.6, 3.6],
  [0, 5.6],
  [4.6, 3.6],
  [6.8, -1.2],
];

export class BasketballCourtEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private ballEntity!: pc.Entity;
  private shooterMarker!: pc.Entity;
  private shooterAvatar: pc.Entity | null = null;
  private shooterModel: pc.Entity | null = null;
  private rimGlow!: pc.Entity;

  private shotState: ShotState = 'ready';
  private spotIndex = 2;
  private px = 0;
  private pz = 5.6;

  private bx = 0;
  private by = 1.5;
  private bz = 5.2;
  private vx = 0;
  private vy = 0;
  private vz = 0;

  private meter = 0.5;
  private meterDir = 1;
  private timeLeft = 60;
  private score = 0;
  private makes = 0;
  private streak = 0;
  private ballScoredThisShot = false;
  private airTime = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';
  private disposed = false;

  private readonly rimX = 0;
  private readonly rimY = 3.65;
  private readonly rimZ = -6.2;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldRoot, template, pbr, studio } = ctx;
    this.applyStudio(studio);

    const floorMat = pbr.createMaterial({
      hex: template.palette.ground,
      role: 'ground',
      texture: 'stripe',
      tiling: [6, 8],
      metalness: 0.14,
      gloss: 0.94,
      clearcoat: 0.96,
      clearcoatGloss: 0.98,
    });
    const keyPaintMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
      clearcoat: 0.85,
    });
    const trussMat = pbr.createMaterial({
      hex: '#1B2230',
      texture: 'brushed',
      metalness: 0.88,
      gloss: 0.78,
    });
    const lineMat = pbr.createMaterial({
      hex: '#F1F5F9',
      emissiveHex: '#CBD5E1',
      emissiveIntensity: 0.4,
      gloss: 0.78,
    });
    const accentMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 2.1,
    });
    const rimMat = pbr.createMaterial({
      hex: '#F97316',
      emissiveHex: '#F97316',
      emissiveIntensity: 1.4,
      metalness: 0.65,
      gloss: 0.88,
      clearcoat: 0.8,
    });
    const glassMat = pbr.createMaterial({
      hex: '#BAE6FD',
      metalness: 0.22,
      gloss: 0.98,
      clearcoat: 1.0,
      opacity: 0.44,
    });

    // Championship clearcoat hardwood half-court deck
    pbr.addPart(worldRoot, 'box', [0, -0.35, 0], [22, 0.7, 20], floorMat);
    // Painted free-throw key & glowing court sidelines
    pbr.addPart(worldRoot, 'box', [0, 0.02, -3.5], [5.4, 0.03, 7.6], keyPaintMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [-9.8, 0.03, 0], [0.14, 0.03, 18.5], lineMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [9.8, 0.03, 0], [0.14, 0.03, 18.5], lineMat, undefined, false);
    // 3-point arc markers at the 5 rack positions
    for (const [sx, sz] of SHOOTING_SPOTS) {
      pbr.addPart(worldRoot, 'cylinder', [sx, 0.03, sz], [1.1, 0.03, 1.1], lineMat, undefined, false);
    }

    // Stanchion, glass backboard, rim & braided net geometry
    pbr.addPart(worldRoot, 'box', [0, 2.3, -8.3], [0.52, 4.6, 0.52], keyPaintMat);
    pbr.addPart(worldRoot, 'box', [0, 4.1, -7.5], [0.42, 0.42, 1.8], keyPaintMat);
    pbr.addPart(worldRoot, 'box', [0, 4.2, -6.72], [2.8, 1.85, 0.1], glassMat, undefined, false);
    // Backboard illuminated perimeter frame & shooter's square
    pbr.addPart(worldRoot, 'box', [0, 5.12, -6.68], [2.88, 0.08, 0.14], accentMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [0, 3.28, -6.68], [2.88, 0.08, 0.14], accentMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [0, 4.05, -6.66], [0.76, 0.58, 0.06], lineMat, undefined, false);

    // Orange hoop ring (4-bar octagon ring) + glowing swish feedback ring
    const rimSize = 0.92;
    pbr.addPart(worldRoot, 'box', [0, this.rimY, this.rimZ - 0.44], [rimSize, 0.08, 0.08], rimMat);
    pbr.addPart(worldRoot, 'box', [0, this.rimY, this.rimZ + 0.44], [rimSize, 0.08, 0.08], rimMat);
    pbr.addPart(worldRoot, 'box', [-0.44, this.rimY, this.rimZ], [0.08, 0.08, rimSize], rimMat);
    pbr.addPart(worldRoot, 'box', [0.44, this.rimY, this.rimZ], [0.08, 0.08, rimSize], rimMat);
    pbr.addPart(worldRoot, 'cone', [0, this.rimY - 0.36, this.rimZ], [0.72, 0.65, 0.72], lineMat, [180, 0, 0], false);
    this.rimGlow = pbr.addPart(worldRoot, 'cylinder', [0, this.rimY, this.rimZ], [1.1, 0.06, 1.1], accentMat, undefined, false);
    this.rimGlow.enabled = false;

    // Multi-tier arena bleachers + LED ribbon board + overhead scoreboard floodlight truss
    for (let t = 0; t < 3; t++) {
      pbr.addPart(worldRoot, 'box', [0, 0.9 + t * 1.4, -10.8 - t * 1.6], [26, 1.3, 1.6], t % 2 === 0 ? trussMat : keyPaintMat, undefined, false);
      pbr.addPart(worldRoot, 'box', [-12.2 - t * 1.5, 0.9 + t * 1.4, -1], [1.5, 1.3, 21], t % 2 === 0 ? trussMat : keyPaintMat, undefined, false);
      pbr.addPart(worldRoot, 'box', [12.2 + t * 1.5, 0.9 + t * 1.4, -1], [1.5, 1.3, 21], t % 2 === 0 ? trussMat : keyPaintMat, undefined, false);
    }
    pbr.addPart(worldRoot, 'box', [0, 4.8, -10.2], [18, 0.24, 0.2], accentMat, undefined, false);
    // Overhead catwalk truss & volumetric arena beams
    pbr.addPart(worldRoot, 'box', [0, 9.6, -2.5], [16, 0.45, 0.55], trussMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [0, 9.3, -2.5], [12, 0.14, 0.25], accentMat, undefined, false);
    pbr.buildVolumetricBeam(worldRoot, [-5.2, 4.8, -2.5], 3.2, 9.6, '#FFF8E1', 0.09);
    pbr.buildVolumetricBeam(worldRoot, [5.2, 4.8, -2.5], 3.2, 9.6, '#FFF8E1', 0.09);
    pbr.buildVolumetricBeam(worldRoot, [0, 4.8, -6.2], 2.6, 9.6, studio.accentHex, 0.08);

    // Active shooter floor halo
    this.shooterMarker = pbr.addPart(worldRoot, 'cylinder', [0, 0.05, 5.6], [1.45, 0.05, 1.45], accentMat, undefined, false);

    // Pebbled leather basketball
    const ballMat = pbr.createMaterial({
      hex: '#EA580C',
      texture: 'terrain',
      tiling: [3, 3],
      emissiveHex: '#9A3412',
      emissiveIntensity: 0.25,
      metalness: 0.1,
      gloss: 0.62,
    });
    const stripeMat = pbr.createMaterial({ hex: '#111827', gloss: 0.4 });
    const ballRoot = new pc.Entity('Basketball');
    pbr.addPart(ballRoot, 'sphere', [0, 0, 0], [0.52, 0.52, 0.52], ballMat);
    pbr.addPart(ballRoot, 'box', [0, 0, 0], [0.54, 0.05, 0.54], stripeMat, undefined, false);
    pbr.addPart(ballRoot, 'box', [0, 0, 0], [0.05, 0.54, 0.54], stripeMat, undefined, false);
    worldRoot.addChild(ballRoot);
    this.ballEntity = ballRoot;

    // Mount PlayCanvas Concrete Pavilion plaza, multi-clip Bitmoji shooter, Michelle dancer & streetball props!
    playCanvasVault
      .instantiateGlb(ctx.app, 'pc-bitmoji', {
        targetSize: 1.9,
        position: [0, 0, 6.25],
        rotationY: Math.PI,
        autoPlayAnim: 'Idle',
      })
      .then((res) => {
        if (this.disposed) {
          res.root.destroy();
          return;
        }
        this.shooterAvatar = res.root;
        this.shooterModel = res.modelEntity;
        worldRoot.addChild(res.root);
        this.shooterAvatar.setPosition(this.px, 0, this.pz + 0.65);
      })
      .catch(() => {});

    const courtProps: Array<{ id: string; pos: [number, number, number]; size: number; yaw?: number }> = [
      { id: 'pc-concrete-pavilion', pos: [0, -0.35, -3.5], size: 38 },
      { id: 'michelle', pos: [-9.2, 0, -4.5], size: 1.85, yaw: Math.PI * 0.45 },
      { id: 'pc-bench', pos: [9.4, 0, -2.5], size: 2.2, yaw: -Math.PI * 0.5 },
      { id: 'boombox', pos: [9.2, 0.58, -1.9], size: 0.75, yaw: -Math.PI * 0.5 },
      { id: 'pro-shoe', pos: [-8.8, 0.02, 2.4], size: 0.65, yaw: 0.5 },
      { id: 'pc-cat', pos: [8.9, 0, 1.4], size: 0.85, yaw: -Math.PI * 0.6 },
    ];
    for (const cp of courtProps) {
      playCanvasVault
        .instantiateGlb(ctx.app, cp.id, {
          targetSize: cp.size,
          position: cp.pos,
          rotationY: cp.yaw ?? 0,
          autoPlayAnim: true,
        })
        .then((res) => {
          if (!this.disposed) worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    this.resetContest();
  }

  private placeAtSpot(idx: number): void {
    this.spotIndex = ((idx % SHOOTING_SPOTS.length) + SHOOTING_SPOTS.length) % SHOOTING_SPOTS.length;
    const [sx, sz] = SHOOTING_SPOTS[this.spotIndex];
    this.px = sx;
    this.pz = sz;
    this.bx = sx;
    this.by = 1.65;
    this.bz = sz;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.shotState = 'ready';
    this.ballScoredThisShot = false;
    this.shooterMarker.setPosition(this.px, 0.05, this.pz);
    this.ballEntity.setPosition(this.bx, this.by, this.bz);
    if (this.shooterAvatar) {
      this.shooterAvatar.setPosition(this.px, 0, this.pz + 0.65);
      const yaw = (Math.atan2(-this.px, -(this.rimZ - this.pz)) * 180) / Math.PI + 180;
      this.shooterAvatar.setEulerAngles(0, yaw, 0);
    }
  }

  private resetContest(): void {
    this.timeLeft = 60;
    this.score = 0;
    this.makes = 0;
    this.streak = 0;
    this.elapsed = 0;
    this.placeAtSpot(2);
    this.pushHud();
  }

  public startRun(): void {
    this.resetContest();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.camMode = config.cameraMode;
  }

  private pushHud(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: Math.max(1, this.streak + 1),
      health: Math.ceil((this.timeLeft / 60) * 5),
      maxHealth: 5,
      metricLabel: 'Clock',
      metricValue: `${Math.max(0, Math.ceil(this.timeLeft))}s · ${this.makes} Makes`,
      secondaryLabel: 'Streak',
      secondaryValue: this.streak >= 3 ? `ON FIRE x${this.streak}` : `${this.streak} in a row`,
      meterValue: this.shotState === 'charging' ? this.meter : undefined,
      meterLabel: this.shotState === 'charging' ? 'Release at Sweet Spot (Center)' : undefined,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = Math.sin(this.elapsed * 0.4) * 5.2;
      this.ctx.camera.setPosition(a, 4.6, 8.8);
      this.ctx.camera.lookAt(0, 3.0, -5.8);
      return;
    }

    if (phase !== 'playing') return;

    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.pushHud();
      this.ctx.finishRun('victory', Math.round(this.score), `${this.makes} Buckets Drained`);
      return;
    }

    if (this.shotState === 'ready') {
      // Shift shooting spot along the 3-point arc
      if (input.leftJustPressed) {
        this.placeAtSpot(this.spotIndex - 1);
        arcadeAudio.playDash();
      } else if (input.rightJustPressed || input.secondaryJustPressed) {
        this.placeAtSpot(this.spotIndex + 1);
        arcadeAudio.playDash();
      } else {
        this.px = clamp(this.px + input.moveX * 4.5 * dt, -7.2, 7.2);
        this.bx = this.px;
        this.shooterMarker.setPosition(this.px, 0.05, this.pz);
        if (this.shooterAvatar) {
          this.shooterAvatar.setPosition(this.px, 0, this.pz + 0.65);
        }
      }

      // Gentle dribble bounce
      const dribble = Math.abs(Math.sin(this.elapsed * 7)) * 0.35;
      this.ballEntity.setPosition(this.bx, 1.45 + dribble, this.bz);

      if (input.primaryJustPressed || input.primaryBuffer > 0) {
        input.primaryBuffer = 0;
        this.shotState = 'charging';
        this.meter = 0.08;
        this.meterDir = 1;
        arcadeAudio.playJump();
      }
    } else if (this.shotState === 'charging') {
      const rate = 1.75 * this.ctx.template.params.baseSpeed * this.speedMult;
      this.meter += this.meterDir * rate * dt;
      if (this.meter >= 1) {
        this.meter = 1;
        this.meterDir = -1;
      } else if (this.meter <= 0.06) {
        this.meter = 0.06;
        this.meterDir = 1;
      }

      if (input.primaryJustPressed || input.primaryBuffer > 0) {
        input.primaryBuffer = 0;
        // Sweet spot is around 0.56 (green center window)
        const error = this.meter - 0.56;
        const flightTime = 1.05;
        const gravity = 15.8;
        const targetX = this.rimX + (Math.abs(error) < 0.1 ? 0 : error * 2.1);
        const targetZ = this.rimZ + error * 3.4;
        this.vx = (targetX - this.bx) / flightTime;
        this.vz = (targetZ - this.bz) / flightTime;
        this.vy = (this.rimY + 0.55 - this.by + 0.5 * gravity * flightTime * flightTime) / flightTime;
        this.airTime = 0;
        this.shotState = 'airborne';
        this.ballScoredThisShot = false;
        this.shooterModel?.anim?.baseLayer?.transition('Jump', 0.12);
        arcadeAudio.playDash();
      }
    } else if (this.shotState === 'airborne') {
      this.airTime += dt;
      const prevY = this.by;
      this.vy -= 15.8 * dt;
      this.bx += this.vx * dt;
      this.by += this.vy * dt;
      this.bz += this.vz * dt;
      this.ballEntity.setPosition(this.bx, this.by, this.bz);
      this.ballEntity.rotate(420 * dt, 0, 0);

      // Backboard rebound
      if (this.bz < -6.48 && Math.abs(this.bx) < 1.5 && this.by > 3.1 && this.by < 5.2 && this.vz < 0) {
        this.bz = -6.46;
        this.vz = Math.abs(this.vz) * 0.45;
        arcadeAudio.playBounce();
      }

      // Check swish through the hoop cylinder
      if (!this.ballScoredThisShot && prevY >= this.rimY && this.by < this.rimY && this.vy < 0) {
        const distRim = Math.hypot(this.bx - this.rimX, this.bz - this.rimZ);
        if (distRim < 0.62) {
          this.ballScoredThisShot = true;
          this.makes += 1;
          this.streak += 1;
          const isSwish = distRim < 0.28;
          const pts = (isSwish ? 350 : 250) + this.streak * 65;
          this.score += pts;
          this.rimGlow.enabled = true;
          this.ctx.particles.burst(this.rimX, this.rimY, this.rimZ, 22, 10, 0.26);
          this.ctx.triggerShake(isSwish ? 0.22 : 0.14);
          arcadeAudio.playCollect(Math.min(6, this.streak));
        } else if (distRim < 0.95) {
          // Rim clank bounce
          this.vy = Math.abs(this.vy) * 0.48;
          this.vx += (this.bx - this.rimX) * 4;
          this.vz += (this.bz - this.rimZ) * 4;
          arcadeAudio.playHit(false);
        }
      }

      if (this.by <= 0.26 || this.airTime > 1.75) {
        if (!this.ballScoredThisShot) {
          this.streak = 0;
        }
        this.rimGlow.enabled = false;
        this.placeAtSpot(this.ballScoredThisShot ? this.spotIndex + 1 : this.spotIndex);
      }
    }

    // Dynamic shooter-to-hoop camera
    const camPos = this.ctx.camera.getPosition();
    const cx = this.px * 0.68;
    const cy = this.camMode === 'overhead' ? 10.5 : 3.4;
    const cz = this.pz + 5.4;
    this.ctx.camera.setPosition(
      damp(camPos.x, cx, 5.5, dt),
      damp(camPos.y, cy, 5.5, dt),
      damp(camPos.z, cz, 5.5, dt)
    );
    this.ctx.camera.lookAt(0, 3.1, this.rimZ);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.05) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.shooterAvatar = null;
    this.shooterModel = null;
  }
}
