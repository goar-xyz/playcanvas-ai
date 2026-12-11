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

interface StackedSlab {
  entity: pc.Entity;
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
}

interface FallingDebris {
  entity: pc.Entity;
  vy: number;
  rx: number;
  rz: number;
  life: number;
}

export class MonolithForgeEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private stack: StackedSlab[] = [];
  private debris: FallingDebris[] = [];
  private activeEntity: pc.Entity | null = null;
  private primaryMat!: pc.StandardMaterial;
  private secondaryMat!: pc.StandardMaterial;
  private accentMat!: pc.StandardMaterial;

  private activeAxis: 'x' | 'z' = 'x';
  private activePos = 0;
  private activeDir = 1;
  private activeW = 4.2;
  private activeD = 4.2;
  private topX = 0;
  private topZ = 0;
  private floorCount = 0;
  private streak = 0;
  private score = 0;
  private focusActive = false;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';
  private disposed = false;

  private readonly slabHeight = 0.65;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldRoot, template, pbr, studio } = ctx;
    this.applyStudio(studio);

    const floorMat = pbr.createMaterial({
      hex: template.palette.ground,
      role: 'ground',
      texture: 'grid',
      tiling: [10, 10],
      metalness: 0.4,
      gloss: 0.65,
    });
    this.primaryMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
    });
    this.secondaryMat = pbr.createMaterial({
      hex: template.palette.secondary,
      role: 'secondary',
      finish: studio.finishId,
    });
    this.accentMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 1.9,
    });

    // Studio plinth base + PlayCanvas VR Gallery monument sanctuary, Nefertiti busts, Stanford Dragon & Glowing Braziers!
    pbr.addPart(worldRoot, 'box', [0, -1.6, 0], [32, 0.5, 32], floorMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [0, -0.7, 0], [5.8, 1.3, 5.8], this.secondaryMat);

    const sanctuaryProps: Array<{ id: string; pos: [number, number, number]; size: number; yaw?: number }> = [
      { id: 'pc-vr-gallery', pos: [0, -1.35, 0], size: 42 },
      { id: 'nefertiti', pos: [-6.8, -1.35, -6.8], size: 2.8, yaw: Math.PI * 0.25 },
      { id: 'pc-stanford-dragon', pos: [6.8, -1.35, -6.8], size: 2.9, yaw: -Math.PI * 0.25 },
      { id: 'pot-of-coals', pos: [-4.4, -1.35, 4.4], size: 1.25 },
      { id: 'pot-of-coals', pos: [4.4, -1.35, 4.4], size: 1.25 },
      { id: 'pot-of-coals', pos: [-4.4, -1.35, -4.4], size: 1.25 },
      { id: 'pot-of-coals', pos: [4.4, -1.35, -4.4], size: 1.25 },
    ];
    for (const sp of sanctuaryProps) {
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

  private clearTower(): void {
    for (const s of this.stack) s.entity.destroy();
    this.stack = [];
    for (const d of this.debris) d.entity.destroy();
    this.debris = [];
    if (this.activeEntity) {
      this.activeEntity.destroy();
      this.activeEntity = null;
    }
  }

  private createSlabEntity(w: number, d: number, index: number, isPerfect = false): pc.Entity {
    const e = new pc.Entity(`Slab_${index}`);
    const mat = isPerfect ? this.accentMat : index % 2 === 0 ? this.primaryMat : this.secondaryMat;
    this.ctx.pbr.addPart(e, 'box', [0, 0, 0], [w, this.slabHeight, d], mat);
    this.ctx.pbr.addPart(
      e,
      'box',
      [0, this.slabHeight * 0.5 + 0.02, 0],
      [w * 0.94, 0.04, d * 0.94],
      this.accentMat,
      undefined,
      false
    );
    this.ctx.worldRoot.addChild(e);
    return e;
  }

  private spawnNextActive(): void {
    this.activeAxis = this.floorCount % 2 === 0 ? 'x' : 'z';
    this.activeDir = this.floorCount % 4 < 2 ? 1 : -1;
    this.activePos = -5.6 * this.activeDir;
    const y = this.floorCount * this.slabHeight + this.slabHeight * 0.5;
    this.activeEntity = this.createSlabEntity(this.activeW, this.activeD, this.floorCount + 1, false);
    const px = this.activeAxis === 'x' ? this.activePos : this.topX;
    const pz = this.activeAxis === 'z' ? this.activePos : this.topZ;
    this.activeEntity.setPosition(px, y, pz);
  }

  private resetState(): void {
    this.clearTower();
    const baseSize = 4.2 * clamp(this.ctx.template.params.trackWidth, 0.82, 1.15);
    this.activeW = baseSize;
    this.activeD = baseSize;
    this.topX = 0;
    this.topZ = 0;
    this.floorCount = 1;
    this.streak = 0;
    this.score = 0;
    this.elapsed = 0;

    // Foundation slab
    const base = this.createSlabEntity(baseSize, baseSize, 0, false);
    base.setPosition(0, this.slabHeight * 0.5, 0);
    this.stack.push({ entity: base, x: 0, y: this.slabHeight * 0.5, z: 0, w: baseSize, d: baseSize });

    this.spawnNextActive();
    this.pushHud();
  }

  public startRun(): void {
    this.resetState();
    arcadeAudio.playStack(true, 1);
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.camMode = config.cameraMode;
  }

  private lockCurrentSlab(): void {
    if (!this.activeEntity) return;
    const y = this.floorCount * this.slabHeight + this.slabHeight * 0.5;
    const prevTopX = this.topX;
    const prevTopZ = this.topZ;
    const isX = this.activeAxis === 'x';
    const delta = isX ? this.activePos - prevTopX : this.activePos - prevTopZ;
    const currentDim = isX ? this.activeW : this.activeD;
    const absDelta = Math.abs(delta);
    const perfectTol = 0.24;

    if (absDelta >= currentDim) {
      // Complete miss -> drop entire active slab & end run
      this.debris.push({
        entity: this.activeEntity,
        vy: -2,
        rx: isX ? 0 : 120,
        rz: isX ? -120 : 0,
        life: 1.6,
      });
      this.activeEntity = null;
      this.ctx.triggerShake(0.6);
      arcadeAudio.playHit(true);
      this.pushHud();
      this.ctx.finishRun('gameover', Math.round(this.score), `Spire Reached Floor ${this.floorCount}`);
      return;
    }

    this.activeEntity.destroy();
    this.activeEntity = null;

    let placedW = this.activeW;
    let placedD = this.activeD;
    let placedX = this.topX;
    let placedZ = this.topZ;
    const isPerfect = absDelta <= perfectTol;

    if (isPerfect) {
      this.streak += 1;
      // Reward 4+ streak by slightly widening the slab
      if (this.streak >= 4) {
        const cap = 4.4;
        if (isX) placedW = Math.min(cap, placedW + 0.18);
        else placedD = Math.min(cap, placedD + 0.18);
      }
      this.score += 180 + this.streak * 45;
      this.ctx.particles.burst(placedX, y + 0.3, placedZ, 16, 8, 0.22);
      arcadeAudio.playStack(true, this.streak);
    } else {
      this.streak = 0;
      const overlap = currentDim - absDelta;
      const cutSize = absDelta;
      const sign = delta > 0 ? 1 : -1;

      if (isX) {
        placedW = overlap;
        placedX = prevTopX + delta * 0.5;
      } else {
        placedD = overlap;
        placedZ = prevTopZ + delta * 0.5;
      }

      // Spawn falling overhang slice
      const cutEntity = this.createSlabEntity(isX ? cutSize : placedW, isX ? placedD : cutSize, this.floorCount, false);
      const cutX = isX ? placedX + sign * (overlap * 0.5 + cutSize * 0.5) : placedX;
      const cutZ = isX ? placedZ : placedZ + sign * (overlap * 0.5 + cutSize * 0.5);
      cutEntity.setPosition(cutX, y, cutZ);
      this.debris.push({
        entity: cutEntity,
        vy: 0.5,
        rx: isX ? 0 : sign * 110,
        rz: isX ? -sign * 110 : 0,
        life: 1.5,
      });

      this.score += 110;
      this.ctx.particles.burst(placedX, y + 0.2, placedZ, 8, 5, 0.18);
      arcadeAudio.playStack(false, 1);
    }

    const locked = this.createSlabEntity(placedW, placedD, this.floorCount, isPerfect);
    locked.setPosition(placedX, y, placedZ);
    this.stack.push({ entity: locked, x: placedX, y, z: placedZ, w: placedW, d: placedD });

    this.topX = placedX;
    this.topZ = placedZ;
    this.activeW = placedW;
    this.activeD = placedD;
    this.floorCount += 1;

    this.spawnNextActive();
    this.pushHud();
  }

  private pushHud(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: Math.max(1, this.streak),
      health: Math.max(1, Math.round((Math.min(this.activeW, this.activeD) / 4.2) * 5)),
      maxHealth: 5,
      metricLabel: 'Floor',
      metricValue: `${this.floorCount}`,
      secondaryLabel: 'Perfect Streak',
      secondaryValue: `${this.streak}x`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    const topY = this.floorCount * this.slabHeight;

    if (phase === 'title') {
      const a = this.elapsed * 0.4;
      this.ctx.camera.setPosition(Math.sin(a) * 11, topY + 6.5, Math.cos(a) * 11);
      this.ctx.camera.lookAt(0, topY + 0.4, 0);
      return;
    }

    if (phase !== 'playing') return;

    // Focus slowdown while holding secondary
    this.focusActive = input.secondaryHeld;
    const sweepSpeed =
      (5.8 + Math.min(6.2, this.floorCount * 0.18)) *
      this.ctx.template.params.baseSpeed *
      this.speedMult *
      (this.focusActive ? 0.65 : 1.0);

    if (this.activeEntity) {
      this.activePos += this.activeDir * sweepSpeed * dt;
      if (this.activePos > 5.8) {
        this.activePos = 5.8;
        this.activeDir = -1;
      } else if (this.activePos < -5.8) {
        this.activePos = -5.8;
        this.activeDir = 1;
      }
      const y = this.floorCount * this.slabHeight + this.slabHeight * 0.5;
      const px = this.activeAxis === 'x' ? this.activePos : this.topX;
      const pz = this.activeAxis === 'z' ? this.activePos : this.topZ;
      this.activeEntity.setPosition(px, y, pz);
    }

    // Lock slab on Primary press OR direct canvas tap
    if (input.primaryJustPressed || input.pointerTap) {
      this.lockCurrentSlab();
    }

    // Animate falling cut debris
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      d.vy -= 22 * dt;
      const p = d.entity.getPosition();
      d.entity.setPosition(p.x, p.y + d.vy * dt, p.z);
      d.entity.rotate(d.rx * dt, 0, d.rz * dt);
      if (d.life <= 0) {
        d.entity.destroy();
        this.debris.splice(i, 1);
      }
    }

    // Isometric rising studio camera
    const camPos = this.ctx.camera.getPosition();
    const orbitAngle = this.camMode === 'dynamic' ? Math.PI * 0.25 + Math.sin(this.elapsed * 0.25) * 0.35 : Math.PI * 0.25;
    const dist = this.camMode === 'overhead' ? 13 : 11.2;
    const targetCamX = Math.sin(orbitAngle) * dist;
    const targetCamZ = Math.cos(orbitAngle) * dist;
    const targetCamY = topY + (this.camMode === 'overhead' ? 11.5 : 6.4);

    this.ctx.camera.setPosition(
      damp(camPos.x, targetCamX, 5, dt),
      damp(camPos.y, targetCamY, 5, dt),
      damp(camPos.z, targetCamZ, 5, dt)
    );
    this.ctx.camera.lookAt(this.topX * 0.5, topY - 0.3, this.topZ * 0.5);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.1) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.clearTower();
  }
}
