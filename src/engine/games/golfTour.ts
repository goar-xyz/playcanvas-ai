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

type GolfState = 'aim' | 'swing' | 'flight' | 'next-hole';

interface ClubSpec {
  name: string;
  power: number;
  loft: number;
}

const CLUBS: ClubSpec[] = [
  { name: 'Driver', power: 26, loft: 0.42 },
  { name: '7-Iron', power: 19, loft: 0.65 },
  { name: 'Wedge', power: 13.5, loft: 0.85 },
  { name: 'Putter', power: 9.5, loft: 0.04 },
];

export class GolfTourEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private ballEntity!: pc.Entity;
  private ballShadow!: pc.Entity;
  private aimLine!: pc.Entity;
  private flagGroup!: pc.Entity;
  private greenDisc!: pc.Entity;
  private cupEntity!: pc.Entity;

  private golfState: GolfState = 'aim';
  private bx = 0;
  private by = 0.14;
  private bz = 24;
  private vx = 0;
  private vy = 0;
  private vz = 0;

  private holeX = 0;
  private holeZ = -24;
  private aimYaw = 0;
  private clubIdx = 0;
  private windX = 0;
  private meter = 0.5;
  private meterDir = 1;
  private nextHoleTimer = 0;

  private holeNumber = 1;
  private strokesOnHole = 0;
  private totalStrokes = 0;
  private score = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';
  private disposed = false;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldRoot, template, pbr, studio } = ctx;
    this.applyStudio(studio);

    const fairwayMat = pbr.createMaterial({
      hex: template.palette.ground,
      texture: 'stripe',
      tiling: [4, 16],
      metalness: 0.08,
      gloss: 0.52,
    });
    const greenMat = pbr.createMaterial({
      hex: '#22C55E',
      texture: 'terrain',
      tiling: [4, 4],
      metalness: 0.06,
      gloss: 0.66,
    });
    const bunkerMat = pbr.createMaterial({
      hex: '#DEC393',
      texture: 'terrain',
      tiling: [3, 3],
      metalness: 0.04,
      gloss: 0.25,
    });
    const stoneMat = pbr.createMaterial({
      hex: '#64748B',
      texture: 'concrete',
      metalness: 0.18,
      gloss: 0.42,
    });
    const accentMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 1.9,
    });

    // Sculpted rolling golf course terrain with flat central fairway, pine hills, and carved water-hazard lake
    pbr.buildSculptedTerrain(worldRoot, {
      width: 110,
      depth: 120,
      segsX: 52,
      segsZ: 56,
      tiling: [16, 18],
      gloss: 0.36,
      heightFn: (x, z) => {
        const pondDist = Math.hypot((x - 16.5) * 0.85, (z + 4) * 0.55);
        if (pondDist < 9.5) {
          return -Math.cos((pondDist / 9.5) * Math.PI * 0.5) * 1.9;
        }
        const edge = Math.max(0, Math.abs(x) - 11.5);
        const backEdge = Math.max(0, Math.abs(z) - 32);
        const hills =
          (Math.sin(x * 0.14) * Math.cos(z * 0.12) + 1.1) *
          (edge * 0.22 + backEdge * 0.25);
        return Math.min(8.5, hills);
      },
      colorFn: (x, y) => {
        if (y < -0.15) return [0.58, 0.54, 0.42]; // pond bank
        if (Math.abs(x) < 10.5) return [0.14, 0.42, 0.22];
        if (y > 2.2) return [0.11, 0.29, 0.17];
        return [0.12, 0.34, 0.19];
      },
    });

    // Shimmering animated water hazard lake flanking the right fairway
    pbr.buildWaterPlane(worldRoot, [16.5, -0.22, -4], 24, 34, '#0284C7', [6, 8]);

    // Mowed striped championship fairway + tee box markers
    pbr.addPart(worldRoot, 'box', [0, 0.03, 0], [16.5, 0.06, 58], fairwayMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [-3.4, 0.22, 23], [0.45, 0.35, 0.45], stoneMat);
    pbr.addPart(worldRoot, 'box', [3.4, 0.22, 23], [0.45, 0.35, 0.45], stoneMat);
    pbr.addPart(worldRoot, 'sphere', [-3.4, 0.44, 23], [0.24, 0.24, 0.24], accentMat, undefined, false);
    pbr.addPart(worldRoot, 'sphere', [3.4, 0.44, 23], [0.24, 0.24, 0.24], accentMat, undefined, false);

    // Sculpted sand bunkers flanking the green
    pbr.addPart(worldRoot, 'cylinder', [-7.2, 0.05, -18], [5.4, 0.08, 4.0], bunkerMat, undefined, false);
    pbr.addPart(worldRoot, 'cylinder', [7.8, 0.05, -22], [5.0, 0.08, 4.2], bunkerMat, undefined, false);

    // Multi-tier botanical pine groves lining the sculpted hills
    const rand = createSeededRandom(template.params.seed + 91);
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tx = side * (13.5 + rand() * 14);
      const tz = -34 + rand() * 64;
      if (Math.hypot((tx - 16.5) * 0.85, (tz + 4) * 0.55) < 11.5) continue;
      pbr.buildDetailedTree(worldRoot, [tx, 0.35, tz], 0.9 + rand() * 0.75, '#1B5E3A', '#4B3629');
    }

    // Elevated putting green & hole cup (repositioned per hole)
    this.greenDisc = pbr.addPart(worldRoot, 'cylinder', [0, 0.07, -24], [11.8, 0.1, 11.8], greenMat, undefined, false);
    const cupMat = pbr.createMaterial({ hex: '#090B10', metalness: 0.5, gloss: 0.4 });
    this.cupEntity = pbr.addPart(worldRoot, 'cylinder', [0, 0.13, -24], [0.68, 0.04, 0.68], cupMat, undefined, false);

    const flagGroup = new pc.Entity('FlagGroup');
    const poleMat = pbr.createMaterial({ hex: '#E2E8F0', metalness: 0.9, gloss: 0.88, clearcoat: 0.8 });
    pbr.addPart(flagGroup, 'cylinder', [0, 1.85, 0], [0.07, 3.7, 0.07], poleMat);
    pbr.addPart(flagGroup, 'box', [0.58, 3.3, 0], [1.15, 0.62, 0.06], accentMat, undefined, false);
    pbr.buildVolumetricBeam(flagGroup, [0, 2.5, 0], 0.55, 5.0, studio.accentHex, 0.1);
    worldRoot.addChild(flagGroup);
    this.flagGroup = flagGroup;

    // Aim trajectory beam
    const aimRoot = new pc.Entity('AimLine');
    pbr.addPart(aimRoot, 'box', [0, 0.16, -2.8], [0.1, 0.04, 5.4], accentMat, undefined, false);
    pbr.addPart(aimRoot, 'cone', [0, 0.18, -5.6], [0.35, 0.55, 0.35], accentMat, [-90, 0, 0], false);
    worldRoot.addChild(aimRoot);
    this.aimLine = aimRoot;

    // Dimpled high-clearcoat tournament golf ball + ground contact shadow
    const ballMat = pbr.createMaterial({
      hex: '#FFFFFF',
      emissiveHex: '#FFFFFF',
      emissiveIntensity: 0.25,
      metalness: 0.12,
      gloss: 0.96,
      clearcoat: 1.0,
      clearcoatGloss: 1.0,
    });
    this.ballEntity = pbr.addPart(worldRoot, 'sphere', [0, 0.18, 24], [0.36, 0.36, 0.36], ballMat);
    const shadowHolder = new pc.Entity('GolfBallShadow');
    pbr.addContactShadow(shadowHolder, 0.42, 0.09, 0.52);
    worldRoot.addChild(shadowHolder);
    this.ballShadow = shadowHolder;

    // Mount PlayCanvas Clubhouse, Pines, Wooden Bench, Lantern, Watch Trophy & Lakeside Wildlife GLBs!
    const courseProps: Array<{ id: string; pos: [number, number, number]; size: number; yaw?: number }> = [
      { id: 'pc-house', pos: [-16.5, 0.3, 27.5], size: 11.5, yaw: Math.PI * 0.25 },
      { id: 'pc-bench', pos: [-6.4, 0.05, 24.2], size: 2.2, yaw: Math.PI * 0.45 },
      { id: 'lantern', pos: [-7.8, 0.05, 22.8], size: 2.4 },
      { id: 'watch', pos: [6.5, 0.55, 23.2], size: 1.15, yaw: -Math.PI * 0.3 },
      { id: 'pc-tree', pos: [-14.2, 0.3, 6.0], size: 8.2 },
      { id: 'pc-tree', pos: [-15.8, 0.4, -14.0], size: 9.0, yaw: 1.2 },
      { id: 'pc-tree', pos: [14.5, 0.3, -24.5], size: 8.6, yaw: 2.1 },
      { id: 'flamingo', pos: [12.4, -0.05, -2.5], size: 1.65, yaw: -Math.PI * 0.5 },
      { id: 'stork', pos: [18.5, 3.8, -6.5], size: 1.9, yaw: -Math.PI * 0.7 },
      { id: 'duck', pos: [15.6, -0.2, -4.4], size: 0.85, yaw: -Math.PI * 0.4 },
    ];
    for (const cp of courseProps) {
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

    this.resetTour();
  }

  private setupHole(holeNum: number): void {
    const rand = createSeededRandom(this.ctx.template.params.seed + holeNum * 53);
    this.holeX = (rand() - 0.5) * 10;
    this.holeZ = -18 - rand() * 10;
    this.bx = (rand() - 0.5) * 5;
    this.by = 0.18;
    this.bz = 21 + rand() * 4;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.strokesOnHole = 0;
    this.windX = (rand() - 0.5) * 4.2 * this.ctx.template.params.hazardDensity;
    this.aimYaw = Math.atan2(this.holeX - this.bx, -(this.holeZ - this.bz));
    this.clubIdx = 0;
    this.golfState = 'aim';

    this.greenDisc.setPosition(this.holeX, 0.06, this.holeZ);
    this.cupEntity.setPosition(this.holeX, 0.12, this.holeZ);
    this.flagGroup.setPosition(this.holeX, 0.12, this.holeZ);
    this.ballEntity.setPosition(this.bx, this.by, this.bz);
    this.ballShadow.setPosition(this.bx, 0, this.bz);
    this.aimLine.enabled = true;
    this.pushHud();
  }

  private resetTour(): void {
    this.holeNumber = 1;
    this.totalStrokes = 0;
    this.score = 0;
    this.elapsed = 0;
    this.setupHole(1);
  }

  public startRun(): void {
    this.resetTour();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.camMode = config.cameraMode;
  }

  private pushHud(): void {
    const dist = Math.hypot(this.holeX - this.bx, this.holeZ - this.bz);
    const club = CLUBS[this.clubIdx];
    const windStr =
      Math.abs(this.windX) < 0.3
        ? 'Calm'
        : `${this.windX > 0 ? '→' : '←'} ${Math.abs(this.windX).toFixed(1)}m/s`;
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: Math.max(1, 5 - this.strokesOnHole),
      health: Math.max(1, 6 - this.holeNumber),
      maxHealth: 5,
      metricLabel: `Hole ${this.holeNumber}/5 · Par 3`,
      metricValue: `${Math.round(dist * 3.2)} yds · Stroke ${this.strokesOnHole}`,
      secondaryLabel: club.name,
      secondaryValue: `Wind ${windStr}`,
      meterValue: this.golfState === 'swing' ? this.meter : undefined,
      meterLabel:
        this.golfState === 'swing'
          ? `${club.name} Power`
          : this.golfState === 'aim'
            ? `Aim · ${club.name}`
            : undefined,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = this.elapsed * 0.32;
      this.ctx.camera.setPosition(Math.sin(a) * 18, 9.5, Math.cos(a) * 18);
      this.ctx.camera.lookAt(0, 0.5, -10);
      return;
    }

    if (phase !== 'playing') return;

    if (this.golfState === 'aim') {
      this.aimYaw += input.moveX * 1.35 * dt;
      if (input.secondaryJustPressed || input.secondaryBuffer > 0) {
        input.secondaryBuffer = 0;
        this.clubIdx = (this.clubIdx + 1) % CLUBS.length;
        arcadeAudio.playDash();
      }
      this.aimLine.enabled = true;
      this.aimLine.setPosition(this.bx, 0.14, this.bz);
      this.aimLine.setEulerAngles(0, -(this.aimYaw * 180) / Math.PI, 0);

      if (input.primaryJustPressed || input.primaryBuffer > 0) {
        input.primaryBuffer = 0;
        this.golfState = 'swing';
        this.meter = 0.15;
        this.meterDir = 1;
        arcadeAudio.playJump();
      }
    } else if (this.golfState === 'swing') {
      this.meter += this.meterDir * 1.45 * this.speedMult * dt;
      if (this.meter >= 1) {
        this.meter = 1;
        this.meterDir = -1;
      } else if (this.meter <= 0.1) {
        this.meter = 0.1;
        this.meterDir = 1;
      }

      if (input.primaryJustPressed || input.primaryBuffer > 0) {
        input.primaryBuffer = 0;
        const club = CLUBS[this.clubIdx];
        const power = club.power * (0.28 + this.meter * 0.85);
        this.vx = Math.sin(this.aimYaw) * power;
        this.vz = -Math.cos(this.aimYaw) * power;
        this.vy = power * club.loft;
        this.strokesOnHole += 1;
        this.totalStrokes += 1;
        this.golfState = 'flight';
        this.aimLine.enabled = false;
        this.ctx.particles.burst(this.bx, 0.3, this.bz, 10, 6, 0.16);
        arcadeAudio.playHit(false);
      }
    } else if (this.golfState === 'flight') {
      const airborne = this.by > 0.22 || this.vy > 0.1;
      if (airborne) {
        this.vx += this.windX * 0.35 * dt;
        this.vy -= 18.5 * this.ctx.template.params.gravity * dt;
      }

      this.bx += this.vx * dt;
      this.by += this.vy * dt;
      this.bz += this.vz * dt;

      if (this.by <= 0.18) {
        this.by = 0.18;
        if (Math.abs(this.vy) > 1.8) {
          this.vy = -this.vy * 0.42;
          this.vx *= 0.78;
          this.vz *= 0.78;
          arcadeAudio.playBounce();
        } else {
          this.vy = 0;
          // Rolling friction on green vs rough
          const distGreen = Math.hypot(this.bx - this.holeX, this.bz - this.holeZ);
          const drag = distGreen < 6.5 ? 1.8 : 3.2;
          this.vx *= Math.exp(-drag * dt);
          this.vz *= Math.exp(-drag * dt);
        }
      }

      this.bx = clamp(this.bx, -25, 25);
      this.bz = clamp(this.bz, -34, 34);
      this.ballEntity.setPosition(this.bx, this.by, this.bz);
      this.ballShadow.setPosition(this.bx, 0, this.bz);
      const shadowScale = clamp(1.15 - this.by * 0.06, 0.45, 1.15);
      this.ballShadow.setLocalScale(shadowScale, 1, shadowScale);

      // Check hole cup capture!
      const distCup = Math.hypot(this.bx - this.holeX, this.bz - this.holeZ);
      const horizSpeed = Math.hypot(this.vx, this.vz);
      if (distCup < 0.72 && this.by < 0.45 && horizSpeed < 10.5) {
        const holePoints = Math.max(250, 1200 - (this.strokesOnHole - 1) * 260);
        this.score += holePoints;
        this.bx = this.holeX;
        this.bz = this.holeZ;
        this.by = 0.1;
        this.ballEntity.setPosition(this.bx, this.by, this.bz);
        this.ctx.particles.burst(this.holeX, 0.7, this.holeZ, 26, 11, 0.28);
        arcadeAudio.playVictory();
        this.golfState = 'next-hole';
        this.nextHoleTimer = 1.1;
      } else if (!airborne && horizSpeed < 0.35) {
        this.vx = 0;
        this.vz = 0;
        this.golfState = 'aim';
        // Auto-select appropriate club based on remaining distance
        this.aimYaw = Math.atan2(this.holeX - this.bx, -(this.holeZ - this.bz));
        if (distCup < 7) this.clubIdx = 3;
        else if (distCup < 16) this.clubIdx = 2;
        else if (distCup < 28) this.clubIdx = 1;
        else this.clubIdx = 0;
        if (this.strokesOnHole >= 7) {
          this.golfState = 'next-hole';
          this.nextHoleTimer = 0.9;
        }
      }
    } else if (this.golfState === 'next-hole') {
      this.nextHoleTimer -= dt;
      if (this.nextHoleTimer <= 0) {
        this.holeNumber += 1;
        if (this.holeNumber > 5) {
          this.ctx.finishRun(
            'victory',
            Math.round(this.score),
            `5-Hole Round Complete (${this.totalStrokes} Strokes)`
          );
          return;
        }
        this.setupHole(this.holeNumber);
      }
    }

    // Dynamic behind-ball golf broadcast camera
    const camPos = this.ctx.camera.getPosition();
    const backX = this.bx - Math.sin(this.aimYaw) * 7.8;
    const backZ = this.bz + Math.cos(this.aimYaw) * 7.8;
    const targetY = this.camMode === 'overhead' ? 14 : 4.2 + this.by * 0.45;
    this.ctx.camera.setPosition(
      damp(camPos.x, backX, 5.5, dt),
      damp(camPos.y, targetY, 5.5, dt),
      damp(camPos.z, backZ, 5.5, dt)
    );
    this.ctx.camera.lookAt(
      (this.bx + this.holeX) * 0.5,
      this.by + 0.5,
      (this.bz + this.holeZ) * 0.5
    );

    this.hudTimer += dt;
    if (this.hudTimer >= 0.05) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    this.disposed = true;
  }
}
