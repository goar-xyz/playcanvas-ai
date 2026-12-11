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

interface MazeWall {
  x: number;
  z: number;
  hx: number;
  hz: number;
}

interface BumperPillar {
  entity: pc.Entity;
  baseX: number;
  baseZ: number;
  ampX: number;
  ampZ: number;
  freq: number;
  phase: number;
  x: number;
  z: number;
}

interface CoreOrb {
  entity: pc.Entity;
  x: number;
  z: number;
  collected: boolean;
}

export class KineticLabyrinthEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private boardPivot!: pc.Entity;
  private marble!: pc.Entity;
  private walls: MazeWall[] = [];
  private bumpers: BumperPillar[] = [];
  private cores: CoreOrb[] = [];
  private rng = createSeededRandom(3);

  private bx = 0;
  private by = 0.55;
  private bz = 6.5;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private tiltX = 0;
  private tiltZ = 0;
  private score = 0;
  private stage = 1;
  private combo = 1;
  private timeRemaining = 45;
  private elapsed = 0;
  private hudTimer = 0;
  private boardHalf = 8.4;
  private speedMult = 1;
  private gravityMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';
  private disposed = false;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldRoot, template, pbr, studio } = ctx;
    this.rng = createSeededRandom(template.params.seed);
    this.boardHalf = 8.4 * clamp(template.params.trackWidth, 0.85, 1.1);
    this.applyStudio(studio);

    this.boardPivot = new pc.Entity('BoardPivot');
    worldRoot.addChild(this.boardPivot);

    const deckMat = pbr.createMaterial({
      hex: template.palette.ground,
      role: 'ground',
      texture: 'grid',
      tiling: [6, 6],
      metalness: 0.4,
      gloss: 0.72,
    });
    const wallMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
    });
    const rimMat = pbr.createMaterial({
      hex: template.palette.secondary,
      role: 'secondary',
      finish: studio.finishId,
    });
    const accentMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 2.1,
    });
    const bumperMat = pbr.createMaterial({
      hex: '#EF4444',
      role: 'hazard',
      emissiveHex: '#EF4444',
      emissiveIntensity: 1.7,
    });
    const marbleMat = pbr.createMaterial({
      hex: '#E2E8F0',
      metalness: 0.94,
      gloss: 0.94,
      texture: 'brushed',
    });

    // Main architectural deck
    pbr.addPart(this.boardPivot, 'box', [0, -0.35, 0], [this.boardHalf * 2, 0.7, this.boardHalf * 2], deckMat);
    // Machined corner rails (with slight corner openings on higher difficulty)
    const railH = 0.95;
    const h = this.boardHalf;
    pbr.addPart(this.boardPivot, 'box', [0, railH * 0.5, -h], [h * 2 + 0.6, railH, 0.55], rimMat);
    pbr.addPart(this.boardPivot, 'box', [0, railH * 0.5, h], [h * 2 + 0.6, railH, 0.55], rimMat);
    pbr.addPart(this.boardPivot, 'box', [-h, railH * 0.5, 0], [0.55, railH, h * 2 + 0.6], rimMat);
    pbr.addPart(this.boardPivot, 'box', [h, railH * 0.5, 0], [0.55, railH, h * 2 + 0.6], rimMat);

    // Interior labyrinth baffles driven by template variant
    const baffleConfigs: Array<[number, number, number, number]> = [
      [-3.4, -2.5, 2.8, 0.45],
      [3.4, 2.2, 2.8, 0.45],
      [0, 0, 0.5, 3.1],
      [-3.8, 3.6, 0.45, 2.2],
      [3.8, -3.6, 0.45, 2.2],
    ];
    for (let i = 0; i < baffleConfigs.length; i++) {
      const [wx, wz, hx, hz] = baffleConfigs[i];
      const rot = template.params.variantStyle % 2 === 1;
      const fx = rot ? wz : wx;
      const fz = rot ? -wx : wz;
      const fhx = rot ? hz : hx;
      const fhz = rot ? hx : hz;
      pbr.addPart(this.boardPivot, 'box', [fx, 0.5, fz], [fhx * 2, 1.0, fhz * 2], wallMat);
      pbr.addPart(this.boardPivot, 'box', [fx, 1.04, fz], [fhx * 1.9, 0.08, fhz * 1.9], accentMat, undefined, false);
      this.walls.push({ x: fx, z: fz, hx: fhx, hz: fhz });
    }

    // Oscillating hazard bumpers
    const bumperCount = Math.round(3 + template.params.hazardDensity * 2);
    for (let i = 0; i < bumperCount; i++) {
      const angle = (i / bumperCount) * Math.PI * 2;
      const dist = 4.6 + (i % 2) * 1.5;
      const bx = Math.cos(angle) * dist;
      const bz = Math.sin(angle) * dist;
      const b = new pc.Entity(`Bumper_${i}`);
      pbr.addPart(b, 'cylinder', [0, 0.55, 0], [1.1, 1.1, 1.1], bumperMat);
      pbr.addPart(b, 'cylinder', [0, 1.15, 0], [0.72, 0.16, 0.72], wallMat);
      b.setLocalPosition(bx, 0, bz);
      this.boardPivot.addChild(b);
      this.bumpers.push({
        entity: b,
        baseX: bx,
        baseZ: bz,
        ampX: i % 2 === 0 ? 1.8 : 0,
        ampZ: i % 2 === 1 ? 1.8 : 0,
        freq: 1.5 + (i % 3) * 0.45,
        phase: i * 1.3,
        x: bx,
        z: bz,
      });
    }

    // Collectible energy cores
    for (let i = 0; i < 6; i++) {
      const orb = new pc.Entity(`Core_${i}`);
      pbr.addPart(orb, 'sphere', [0, 0.65, 0], [0.76, 0.76, 0.76], accentMat, undefined, false);
      pbr.addPart(orb, 'cylinder', [0, 0.06, 0], [1.1, 0.06, 1.1], accentMat, undefined, false);
      this.boardPivot.addChild(orb);
      this.cores.push({ entity: orb, x: 0, z: 0, collected: false });
    }

    // Weighted alloy marble upgraded live with Khronos ShaderBall + PlayCanvas Chess Board & Lantern gallery!
    this.marble = new pc.Entity('AlloyMarble');
    const fallbackMarble = pbr.addPart(this.marble, 'sphere', [0, 0, 0], [1.05, 1.05, 1.05], marbleMat);
    pbr.addPart(this.marble, 'cylinder', [0, 0, 0], [1.08, 0.12, 1.08], accentMat, undefined, false);
    this.boardPivot.addChild(this.marble);

    playCanvasVault
      .instantiateGlb(ctx.app, 'shader-ball', {
        targetSize: 1.08,
        groundAtZero: false,
      })
      .then((res) => {
        if (this.disposed) {
          res.root.destroy();
          return;
        }
        fallbackMarble.enabled = false;
        this.marble.addChild(res.root);
      })
      .catch(() => {});

    const galleryProps: Array<{ id: string; pos: [number, number, number]; size: number; onBoard?: boolean }> = [
      { id: 'pc-chess-board', pos: [0, -3.2, -13.5], size: 7.5 },
      { id: 'lantern', pos: [-this.boardHalf - 2.2, -1.2, -this.boardHalf - 1.5], size: 2.8 },
      { id: 'lantern', pos: [this.boardHalf + 2.2, -1.2, -this.boardHalf - 1.5], size: 2.8 },
      { id: 'pc-cube', pos: [-this.boardHalf, 0.98, -this.boardHalf], size: 0.72, onBoard: true },
      { id: 'pc-cube', pos: [this.boardHalf, 0.98, -this.boardHalf], size: 0.72, onBoard: true },
    ];
    for (const gp of galleryProps) {
      playCanvasVault
        .instantiateGlb(ctx.app, gp.id, {
          targetSize: gp.size,
          position: gp.pos,
        })
        .then((res) => {
          if (this.disposed) {
            res.root.destroy();
            return;
          }
          (gp.onBoard ? this.boardPivot : worldRoot).addChild(res.root);
        })
        .catch(() => {});
    }

    this.resetState();
  }

  private placeCores(): void {
    const spots: Array<[number, number]> = [
      [-6.2, -6.2],
      [6.2, -6.2],
      [-6.2, 6.2],
      [6.2, 6.2],
      [0, -5.8],
      [0, 5.8],
    ];
    this.cores.forEach((c, i) => {
      const [sx, sz] = spots[i % spots.length];
      c.x = clamp(sx + (this.rng() - 0.5) * 1.6, -(this.boardHalf - 1.3), this.boardHalf - 1.3);
      c.z = clamp(sz + (this.rng() - 0.5) * 1.6, -(this.boardHalf - 1.3), this.boardHalf - 1.3);
      c.collected = false;
      c.entity.enabled = true;
      c.entity.setLocalPosition(c.x, 0, c.z);
    });
  }

  private resetState(): void {
    this.bx = 0;
    this.by = 0.55;
    this.bz = this.boardHalf - 1.8;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.tiltX = 0;
    this.tiltZ = 0;
    this.score = 0;
    this.stage = 1;
    this.combo = 1;
    this.timeRemaining = 45;
    this.elapsed = 0;
    this.boardPivot.setEulerAngles(0, 0, 0);
    this.marble.setLocalPosition(this.bx, this.by, this.bz);
    this.placeCores();
    this.pushHud();
  }

  public startRun(): void {
    this.resetState();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.gravityMult = config.gravityScale;
    this.camMode = config.cameraMode;
  }

  private pushHud(): void {
    const remaining = this.cores.filter((c) => !c.collected).length;
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: Math.ceil(this.timeRemaining),
      maxHealth: 45,
      metricLabel: 'Time',
      metricValue: `${Math.max(0, Math.ceil(this.timeRemaining))}s`,
      secondaryLabel: `Stage ${this.stage}`,
      secondaryValue: `${6 - remaining}/6 Cores`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = this.elapsed * 0.35;
      this.ctx.camera.setPosition(Math.sin(a) * 15, 13, Math.cos(a) * 15);
      this.ctx.camera.lookAt(0, 0, 0);
      this.boardPivot.setEulerAngles(Math.sin(this.elapsed) * 4, 0, Math.cos(this.elapsed * 0.8) * 4);
      return;
    }

    if (phase !== 'playing') return;

    this.timeRemaining -= dt;
    if (this.timeRemaining <= 0) {
      this.timeRemaining = 0;
      this.pushHud();
      this.ctx.finishRun('gameover', Math.round(this.score), 'Time Expired');
      return;
    }

    // Board tilt visual feedback + rolling acceleration
    this.tiltX = damp(this.tiltX, -input.moveY * 9.5, 9, dt);
    this.tiltZ = damp(this.tiltZ, -input.moveX * 9.5, 9, dt);
    this.boardPivot.setEulerAngles(this.tiltX, 0, this.tiltZ);

    const accel = 26 * this.ctx.template.params.baseSpeed * this.speedMult;
    this.vx += input.moveX * accel * dt;
    this.vz -= input.moveY * accel * dt;

    // Precision brake on secondary
    const drag = input.secondaryHeld ? 6.5 : 1.9;
    this.vx *= Math.exp(-drag * dt);
    this.vz *= Math.exp(-drag * dt);

    // Hop action
    if ((input.primaryJustPressed || input.primaryBuffer > 0) && this.by <= 0.62) {
      this.vy = 8.4;
      arcadeAudio.playJump();
    }

    this.vy -= 22 * this.ctx.template.params.gravity * this.gravityMult * dt;
    this.by += this.vy * dt;
    if (this.by < 0.55) {
      this.by = 0.55;
      this.vy = 0;
    }

    this.bx += this.vx * dt;
    this.bz += this.vz * dt;

    // Perimeter bounce
    const limit = this.boardHalf - 0.82;
    if (this.bx < -limit) {
      this.bx = -limit;
      this.vx = Math.abs(this.vx) * 0.6;
    } else if (this.bx > limit) {
      this.bx = limit;
      this.vx = -Math.abs(this.vx) * 0.6;
    }
    if (this.bz < -limit) {
      this.bz = -limit;
      this.vz = Math.abs(this.vz) * 0.6;
    } else if (this.bz > limit) {
      this.bz = limit;
      this.vz = -Math.abs(this.vz) * 0.6;
    }

    // Wall collisions (jumpable if marble hops high!)
    if (this.by < 1.35) {
      const r = 0.54;
      for (const w of this.walls) {
        const cx = clamp(this.bx, w.x - w.hx, w.x + w.hx);
        const cz = clamp(this.bz, w.z - w.hz, w.z + w.hz);
        const dx = this.bx - cx;
        const dz = this.bz - cz;
        const distSq = dx * dx + dz * dz;
        if (distSq < r * r && distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          this.bx = cx + nx * r;
          this.bz = cz + nz * r;
          const dot = this.vx * nx + this.vz * nz;
          if (dot < 0) {
            this.vx -= 1.65 * dot * nx;
            this.vz -= 1.65 * dot * nz;
          }
        }
      }
    }

    // Oscillating bumpers
    for (const b of this.bumpers) {
      b.x = b.baseX + Math.sin(this.elapsed * b.freq + b.phase) * b.ampX;
      b.z = b.baseZ + Math.cos(this.elapsed * b.freq + b.phase) * b.ampZ;
      b.entity.setLocalPosition(b.x, 0, b.z);

      const dx = this.bx - b.x;
      const dz = this.bz - b.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.15 && this.by < 1.35) {
        const nx = dx / (dist || 1);
        const nz = dz / (dist || 1);
        this.bx = b.x + nx * 1.2;
        this.bz = b.z + nz * 1.2;
        this.vx = nx * 14;
        this.vz = nz * 14;
        this.combo = 1;
        this.ctx.triggerShake(0.35);
        this.ctx.particles.burst(this.bx, 0.7, this.bz, 10, 7, 0.2);
        arcadeAudio.playBumper(1);
      }
    }

    // Collect cores
    let remaining = 0;
    for (const c of this.cores) {
      if (c.collected) continue;
      remaining += 1;
      c.entity.rotate(0, 130 * dt, 0);
      if (Math.hypot(this.bx - c.x, this.bz - c.z) < 1.15) {
        c.collected = true;
        c.entity.enabled = false;
        remaining -= 1;
        this.score += 220 * this.combo;
        this.combo = Math.min(10, this.combo + 1);
        this.timeRemaining = Math.min(45, this.timeRemaining + 3.5);
        this.ctx.particles.burst(c.x, 0.7, c.z, 14, 8, 0.24);
        arcadeAudio.playCollect(this.combo);
      }
    }

    if (remaining === 0) {
      this.stage += 1;
      this.score += 500;
      this.timeRemaining = Math.min(45, this.timeRemaining + 12);
      this.placeCores();
      arcadeAudio.playVictory();
    }

    this.marble.setLocalPosition(this.bx, this.by, this.bz);
    this.marble.rotate(this.vz * 65 * dt, 0, -this.vx * 65 * dt);

    // Camera framing
    const camPos = this.ctx.camera.getPosition();
    const targetCamX = this.camMode === 'dynamic' ? this.bx * 0.45 : this.bx * 0.22;
    const targetCamY = this.camMode === 'overhead' ? 19.5 : 14.5;
    const targetCamZ = this.camMode === 'overhead' ? 4.5 : 13.5 + this.bz * 0.25;
    this.ctx.camera.setPosition(
      damp(camPos.x, targetCamX, 6, dt),
      damp(camPos.y, targetCamY, 6, dt),
      damp(camPos.z, targetCamZ, 6, dt)
    );
    this.ctx.camera.lookAt(this.bx * 0.25, 0, this.bz * 0.25);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.walls = [];
    this.bumpers = [];
    this.cores = [];
  }
}
