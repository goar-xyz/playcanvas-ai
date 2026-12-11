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

interface Pillar {
  x: number;
  z: number;
  r: number;
}

interface TankProjectile {
  entity: pc.Entity;
  x: number;
  z: number;
  vx: number;
  vz: number;
  fromEnemy: boolean;
  bounces: number;
  life: number;
  active: boolean;
}

interface EnemyTank {
  root: pc.Entity;
  turret: pc.Entity;
  x: number;
  z: number;
  hp: number;
  fireTimer: number;
  strafeDir: number;
  active: boolean;
}

export class IronCrucibleEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private playerTank!: { root: pc.Entity; turret: pc.Entity };
  private pillars: Pillar[] = [];
  private shells: TankProjectile[] = [];
  private enemies: EnemyTank[] = [];
  private rng = createSeededRandom(7);

  private px = 0;
  private pz = 6.5;
  private hullYaw = 0;
  private turretYaw = 0;
  private dashTimer = 0;
  private dashCooldown = 0;
  private fireCooldown = 0;
  private invulnTimer = 0;
  private hp = 5;
  private wave = 1;
  private kills = 0;
  private score = 0;
  private combo = 1;
  private elapsed = 0;
  private hudTimer = 0;
  private arenaHalf = 11.5;
  private speedMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    const { worldRoot, template, pbr, studio } = ctx;
    this.rng = createSeededRandom(template.params.seed);
    this.arenaHalf = 11.2 * clamp(template.params.trackWidth, 0.9, 1.1);
    this.applyStudio(studio);

    const floorMat = pbr.createMaterial({
      hex: template.palette.ground,
      role: 'ground',
      texture: 'grid',
      tiling: [8, 8],
      metalness: 0.45,
      gloss: 0.6,
    });
    const wallMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
    });
    const accentMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 2.2,
    });
    const hazardMat = pbr.createMaterial({
      hex: '#EF4444',
      role: 'hazard',
      emissiveHex: '#EF4444',
      emissiveIntensity: 2.2,
    });

    const h = this.arenaHalf;
    pbr.addPart(worldRoot, 'box', [0, -0.4, 0], [h * 2 + 1.5, 0.8, h * 2 + 1.5], floorMat, undefined, false);
    // Perimeter bastion walls
    pbr.addPart(worldRoot, 'box', [0, 0.8, -h], [h * 2 + 1, 1.6, 0.9], wallMat);
    pbr.addPart(worldRoot, 'box', [0, 0.8, h], [h * 2 + 1, 1.6, 0.9], wallMat);
    pbr.addPart(worldRoot, 'box', [-h, 0.8, 0], [0.9, 1.6, h * 2 + 1], wallMat);
    pbr.addPart(worldRoot, 'box', [h, 0.8, 0], [0.9, 1.6, h * 2 + 1], wallMat);

    // Arena cover monoliths
    const coords: Array<[number, number]> =
      template.params.variantStyle % 2 === 0
        ? [
            [-5.2, -4.6],
            [5.2, -4.6],
            [-5.2, 4.6],
            [5.2, 4.6],
          ]
        : [
            [0, -4.5],
            [-5.5, 0],
            [5.5, 0],
            [0, 4.5],
          ];
    for (const [cx, cz] of coords) {
      pbr.addPart(worldRoot, 'box', [cx, 1.0, cz], [2.4, 2.0, 2.4], wallMat);
      pbr.addPart(worldRoot, 'box', [cx, 2.06, cz], [2.0, 0.12, 2.0], accentMat, undefined, false);
      this.pillars.push({ x: cx, z: cz, r: 1.55 });
    }

    // Player articulated tank
    this.playerTank = pbr.buildTankActor(
      template.palette.primary,
      template.palette.secondary,
      studio.accentHex,
      studio.finishId,
      false
    );
    worldRoot.addChild(this.playerTank.root);

    // Enemy tanks pool
    for (let i = 0; i < 8; i++) {
      const built = pbr.buildTankActor('#2D1A1E', '#181C24', '#EF4444', studio.finishId, true);
      built.root.enabled = false;
      worldRoot.addChild(built.root);
      this.enemies.push({
        root: built.root,
        turret: built.turret,
        x: 0,
        z: -8,
        hp: 3,
        fireTimer: 1.6,
        strafeDir: i % 2 === 0 ? 1 : -1,
        active: false,
      });
    }

    // Projectile pool
    for (let i = 0; i < 28; i++) {
      const fromEnemy = i >= 16;
      const e = new pc.Entity(`Shell_${i}`);
      e.addComponent('render', {
        type: 'sphere',
        material: fromEnemy ? hazardMat : accentMat,
        castShadows: false,
      });
      e.setLocalScale(0.45, 0.45, 0.45);
      e.enabled = false;
      worldRoot.addChild(e);
      this.shells.push({
        entity: e,
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        fromEnemy,
        bounces: 1,
        life: 0,
        active: false,
      });
    }

    this.resetState();
  }

  private spawnWave(): void {
    const count = Math.min(this.enemies.length, 2 + this.wave);
    for (let i = 0; i < count; i++) {
      const e = this.enemies[i];
      const ang = (i / count) * Math.PI * 2 + this.wave;
      const dist = this.arenaHalf - 2.6;
      e.x = Math.cos(ang) * dist;
      e.z = Math.sin(ang) * dist;
      if (Math.hypot(e.x - this.px, e.z - this.pz) < 6) {
        e.x = -e.x;
        e.z = -e.z;
      }
      e.hp = 2 + Math.floor(this.wave * 0.6 * this.ctx.template.params.hazardDensity);
      e.fireTimer = 1.0 + this.rng() * 1.1;
      e.active = true;
      e.root.setPosition(e.x, 0, e.z);
      e.root.enabled = true;
    }
  }

  private resetState(): void {
    this.px = 0;
    this.pz = 6.5;
    this.hullYaw = 0;
    this.turretYaw = 0;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.fireCooldown = 0;
    this.invulnTimer = 0;
    this.hp = 5;
    this.wave = 1;
    this.kills = 0;
    this.score = 0;
    this.combo = 1;
    this.elapsed = 0;

    this.playerTank.root.setPosition(this.px, 0, this.pz);
    this.enemies.forEach((e) => {
      e.active = false;
      e.root.enabled = false;
    });
    this.shells.forEach((s) => {
      s.active = false;
      s.entity.enabled = false;
    });

    this.spawnWave();
    this.pushHud();
  }

  public startRun(): void {
    this.resetState();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.camMode = config.cameraMode;
  }

  private fireShell(x: number, z: number, dirX: number, dirZ: number, fromEnemy: boolean): void {
    const slot = this.shells.find((s) => !s.active && s.fromEnemy === fromEnemy);
    if (!slot) return;
    const mag = Math.hypot(dirX, dirZ) || 1;
    const spd = fromEnemy ? 13.5 * this.ctx.template.params.baseSpeed : 24;
    slot.active = true;
    slot.x = x + (dirX / mag) * 1.1;
    slot.z = z + (dirZ / mag) * 1.1;
    slot.vx = (dirX / mag) * spd;
    slot.vz = (dirZ / mag) * spd;
    slot.bounces = fromEnemy ? 0 : 1;
    slot.life = 2.4;
    slot.entity.setPosition(slot.x, 0.78, slot.z);
    slot.entity.enabled = true;
    arcadeAudio.playLaser();
  }

  private pushHud(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: this.hp,
      maxHealth: 5,
      metricLabel: 'Wave',
      metricValue: `${this.wave}`,
      secondaryLabel: 'Destroyed',
      secondaryValue: `${this.kills}`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = this.elapsed * 0.4;
      this.ctx.camera.setPosition(Math.sin(a) * 16, 13, Math.cos(a) * 16);
      this.ctx.camera.lookAt(0, 0.5, 0);
      this.playerTank.turret.setLocalEulerAngles(0, this.elapsed * 35, 0);
      return;
    }

    if (phase !== 'playing') return;

    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.dashTimer > 0) this.dashTimer = Math.max(0, this.dashTimer - dt);
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    // Shock Dash
    if ((input.secondaryJustPressed || input.secondaryBuffer > 0) && this.dashCooldown <= 0) {
      this.dashTimer = 0.22;
      this.dashCooldown = 1.6;
      this.ctx.particles.burst(this.px, 0.5, this.pz, 12, 8, 0.22);
      arcadeAudio.playDash();
    }

    // Drive hull
    const moveSpd = (this.dashTimer > 0 ? 19 : 8.6) * this.ctx.template.params.baseSpeed * this.speedMult;
    const mx = input.moveX;
    const mz = -input.moveY;
    if (Math.hypot(mx, mz) > 0.08) {
      this.px += mx * moveSpd * dt;
      this.pz += mz * moveSpd * dt;
      const targetHullYaw = (Math.atan2(-mx, -mz) * 180) / Math.PI;
      this.hullYaw = targetHullYaw;
    }

    // Constrain to arena + pillars
    const lim = this.arenaHalf - 1.4;
    this.px = clamp(this.px, -lim, lim);
    this.pz = clamp(this.pz, -lim, lim);
    for (const pil of this.pillars) {
      const dx = this.px - pil.x;
      const dz = this.pz - pil.z;
      const d = Math.hypot(dx, dz);
      const minD = pil.r + 0.9;
      if (d < minD && d > 0.001) {
        this.px = pil.x + (dx / d) * minD;
        this.pz = pil.z + (dz / d) * minD;
      }
    }

    // Smart turret auto-lock onto nearest active enemy (seamless on mobile & desktop!)
    let nearest: EnemyTank | null = null;
    let nearestDist = 999;
    for (const e of this.enemies) {
      if (!e.active) continue;
      const d = Math.hypot(e.x - this.px, e.z - this.pz);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = e;
      }
    }
    let aimDirX = 0;
    let aimDirZ = -1;
    if (nearest) {
      aimDirX = nearest.x - this.px;
      aimDirZ = nearest.z - this.pz;
      this.turretYaw = (Math.atan2(-aimDirX, -aimDirZ) * 180) / Math.PI;
    } else if (Math.hypot(mx, mz) > 0.1) {
      aimDirX = mx;
      aimDirZ = mz;
      this.turretYaw = this.hullYaw;
    }

    this.playerTank.root.setPosition(this.px, 0, this.pz);
    this.playerTank.root.setEulerAngles(0, this.hullYaw, 0);
    this.playerTank.turret.setLocalEulerAngles(0, this.turretYaw - this.hullYaw, 0);
    this.playerTank.root.enabled =
      this.invulnTimer <= 0 || Math.floor(this.invulnTimer * 18) % 2 === 0;

    // Fire plasma shells
    if ((input.primaryHeld || input.primaryBuffer > 0 || input.pointerTap) && this.fireCooldown <= 0) {
      this.fireCooldown = 0.24;
      this.fireShell(this.px, this.pz, aimDirX, aimDirZ, false);
    }

    // Enemy tanks AI
    let aliveCount = 0;
    for (const e of this.enemies) {
      if (!e.active) continue;
      aliveCount += 1;
      const dx = this.px - e.x;
      const dz = this.pz - e.z;
      const dist = Math.hypot(dx, dz) || 1;
      const nx = dx / dist;
      const nz = dz / dist;

      // Keep tactical engagement distance & strafe
      const desiredSpd = 3.8 * this.ctx.template.params.baseSpeed * this.speedMult;
      const radial = dist > 7.5 ? 0.85 : dist < 4.5 ? -0.5 : 0.1;
      e.x += (nx * radial - nz * e.strafeDir * 0.65) * desiredSpd * dt;
      e.z += (nz * radial + nx * e.strafeDir * 0.65) * desiredSpd * dt;
      e.x = clamp(e.x, -lim, lim);
      e.z = clamp(e.z, -lim, lim);
      for (const pil of this.pillars) {
        const pdx = e.x - pil.x;
        const pdz = e.z - pil.z;
        const pd = Math.hypot(pdx, pdz);
        if (pd < pil.r + 0.95 && pd > 0.001) {
          e.x = pil.x + (pdx / pd) * (pil.r + 0.95);
          e.z = pil.z + (pdz / pd) * (pil.r + 0.95);
        }
      }

      const yaw = (Math.atan2(-nx, -nz) * 180) / Math.PI;
      e.root.setPosition(e.x, 0, e.z);
      e.root.setEulerAngles(0, yaw, 0);

      e.fireTimer -= dt;
      if (e.fireTimer <= 0) {
        e.fireTimer = Math.max(0.85, 2.1 / this.ctx.template.params.hazardDensity);
        this.fireShell(e.x, e.z, nx, nz, true);
      }
    }

    if (aliveCount === 0) {
      this.wave += 1;
      this.score += 350;
      this.hp = Math.min(5, this.hp + 1);
      this.spawnWave();
      arcadeAudio.playVictory();
    }

    // Update shells & ricochets
    for (const s of this.shells) {
      if (!s.active) continue;
      s.life -= dt;
      s.x += s.vx * dt;
      s.z += s.vz * dt;

      if (Math.abs(s.x) > this.arenaHalf - 0.6) {
        if (s.bounces > 0) {
          s.vx = -s.vx;
          s.bounces -= 1;
        } else {
          s.life = 0;
        }
      }
      if (Math.abs(s.z) > this.arenaHalf - 0.6) {
        if (s.bounces > 0) {
          s.vz = -s.vz;
          s.bounces -= 1;
        } else {
          s.life = 0;
        }
      }

      for (const pil of this.pillars) {
        if (Math.hypot(s.x - pil.x, s.z - pil.z) < pil.r) {
          s.life = 0;
          this.ctx.particles.burst(s.x, 0.8, s.z, 5, 5, 0.16);
          break;
        }
      }

      if (s.life <= 0) {
        s.active = false;
        s.entity.enabled = false;
        continue;
      }

      s.entity.setPosition(s.x, 0.78, s.z);

      if (!s.fromEnemy) {
        for (const e of this.enemies) {
          if (!e.active) continue;
          if (Math.hypot(s.x - e.x, s.z - e.z) < 1.25) {
            s.active = false;
            s.entity.enabled = false;
            e.hp -= 1;
            this.ctx.particles.burst(s.x, 0.8, s.z, 8, 7, 0.2);
            if (e.hp <= 0) {
              e.active = false;
              e.root.enabled = false;
              this.kills += 1;
              this.combo = Math.min(10, this.combo + 1);
              this.score += 200 * this.combo;
              this.ctx.particles.burst(e.x, 0.8, e.z, 18, 10, 0.28);
              this.ctx.triggerShake(0.35);
              this.ctx.triggerHitstop(0.04);
              arcadeAudio.playCollect(this.combo);
            } else {
              arcadeAudio.playHit(false);
            }
            break;
          }
        }
      } else if (this.invulnTimer <= 0 && this.dashTimer <= 0 && Math.hypot(s.x - this.px, s.z - this.pz) < 1.15) {
        s.active = false;
        s.entity.enabled = false;
        this.hp -= 1;
        this.combo = 1;
        this.invulnTimer = 1.05;
        this.ctx.triggerShake(0.55);
        this.ctx.triggerHitstop(0.05);
        this.ctx.particles.burst(this.px, 0.8, this.pz, 14, 9, 0.26);
        arcadeAudio.playHit(true);
        if (this.hp <= 0) {
          this.playerTank.root.enabled = true;
          this.pushHud();
          this.ctx.finishRun('gameover', Math.round(this.score), 'Armor Shattered');
          return;
        }
      }
    }

    // Camera tracking
    const camPos = this.ctx.camera.getPosition();
    const targetY = this.camMode === 'overhead' ? 23 : 16.5;
    const targetZ = this.camMode === 'overhead' ? this.pz * 0.4 + 4 : this.pz * 0.45 + 14;
    this.ctx.camera.setPosition(
      damp(camPos.x, this.px * 0.4, 6, dt),
      damp(camPos.y, targetY, 6, dt),
      damp(camPos.z, targetZ, 6, dt)
    );
    this.ctx.camera.lookAt(this.px * 0.35, 0, this.pz * 0.35);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    this.pillars = [];
    this.shells = [];
    this.enemies = [];
  }
}
