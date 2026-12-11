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

interface FpsBot {
  entity: pc.Entity;
  x: number;
  z: number;
  hp: number;
  fireTimer: number;
  strafeSign: number;
  active: boolean;
}

export class FpsArenaEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private weaponRig!: pc.Entity;
  private muzzleFlash!: pc.Entity;
  private bots: FpsBot[] = [];
  private crates: Array<{ x: number; z: number; r: number }> = [];
  private rng = createSeededRandom(12);

  private px = 0;
  private pz = 10;
  private yaw = 0; // radians, 0 faces -Z
  private recoil = 0;
  private muzzleTimer = 0;
  private ammo = 24;
  private readonly maxAmmo = 24;
  private reloadTimer = 0;
  private fireCooldown = 0;
  private hp = 100;
  private wave = 1;
  private kills = 0;
  private score = 0;
  private combo = 1;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private arenaHalf = 18;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    const { worldRoot, camera, template, pbr, studio } = ctx;
    this.rng = createSeededRandom(template.params.seed);
    this.applyStudio(studio);

    const floorMat = pbr.createMaterial({
      hex: template.palette.ground,
      role: 'ground',
      texture: 'concrete',
      tiling: [12, 12],
      metalness: 0.34,
      gloss: 0.64,
      clearcoat: 0.3,
    });
    const wallMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
      texture: 'concrete',
      tiling: [6, 2],
    });
    const crateMat = pbr.createMaterial({
      hex: template.palette.secondary,
      role: 'secondary',
      finish: studio.finishId,
      texture: 'carbon',
      tiling: [2, 2],
    });
    const trussMat = pbr.createMaterial({
      hex: '#1E2534',
      texture: 'brushed',
      metalness: 0.88,
      gloss: 0.78,
    });
    const accentMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 2.4,
    });
    const enemyMat = pbr.createMaterial({
      hex: '#EF4444',
      role: 'hazard',
      emissiveHex: '#EF4444',
      emissiveIntensity: 2.1,
    });
    const gunMat = pbr.createMaterial({
      hex: '#191E28',
      metalness: 0.88,
      gloss: 0.82,
      clearcoat: 0.75,
      texture: 'carbon',
    });

    const h = this.arenaHalf;
    pbr.addPart(worldRoot, 'box', [0, -0.4, 0], [h * 2 + 2, 0.8, h * 2 + 2], floorMat, undefined, false);
    // Tactical arena perimeter walls + buttress ribs
    pbr.addPart(worldRoot, 'box', [0, 3.2, -h], [h * 2 + 1, 6.4, 1], wallMat);
    pbr.addPart(worldRoot, 'box', [0, 3.2, h], [h * 2 + 1, 6.4, 1], wallMat);
    pbr.addPart(worldRoot, 'box', [-h, 3.2, 0], [1, 6.4, h * 2 + 1], wallMat);
    pbr.addPart(worldRoot, 'box', [h, 3.2, 0], [1, 6.4, h * 2 + 1], wallMat);
    // Overhead architectural skylight trusses & volumetric floodlight beams
    for (let z = -12; z <= 12; z += 12) {
      pbr.addPart(worldRoot, 'box', [0, 6.6, z], [h * 2, 0.45, 0.6], trussMat, undefined, false);
      pbr.addPart(worldRoot, 'box', [0, 6.32, z], [14, 0.12, 0.25], accentMat, undefined, false);
      pbr.buildVolumetricBeam(worldRoot, [0, 3.2, z], 3.2, 6.4, studio.accentHex, 0.08);
    }
    // 4 Corner cantilevered arena light pylons
    pbr.buildLightPylon(worldRoot, [-h + 1.5, 0, -h + 1.5], 5.6, studio.accentHex, 45);
    pbr.buildLightPylon(worldRoot, [h - 1.5, 0, -h + 1.5], 5.6, studio.accentHex, -45);
    pbr.buildLightPylon(worldRoot, [-h + 1.5, 0, h - 1.5], 5.6, studio.accentHex, 135);
    pbr.buildLightPylon(worldRoot, [h - 1.5, 0, h - 1.5], 5.6, studio.accentHex, -135);

    // Glowing perimeter horizon light strips
    pbr.addPart(worldRoot, 'box', [0, 3.6, -h + 0.55], [h * 1.9, 0.14, 0.1], accentMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [0, 3.6, h - 0.55], [h * 1.9, 0.14, 0.1], accentMat, undefined, false);

    // Multi-tier tactical cover bunkers with contact shadows
    const coverSpots: Array<[number, number]> = [
      [-6.5, -5.5],
      [6.5, -5.5],
      [-7.5, 4.5],
      [7.5, 4.5],
      [0, -10.5],
      [0, 1.5],
    ];
    for (const [cx, cz] of coverSpots) {
      const bunker = new pc.Entity('CoverBunker');
      pbr.addContactShadow(bunker, 2.3, 0.03, 0.48);
      pbr.addPart(bunker, 'box', [0, 0.35, 0], [3.1, 0.7, 3.1], trussMat);
      pbr.addPart(bunker, 'box', [0, 1.35, 0], [2.65, 1.9, 2.65], crateMat);
      pbr.addPart(bunker, 'box', [0, 2.34, 0], [2.4, 0.08, 2.4], accentMat, undefined, false);
      bunker.setPosition(cx, 0, cz);
      worldRoot.addChild(bunker);
      this.crates.push({ x: cx, z: cz, r: 1.8 });
    }

    // Composite First-Person Viewmodel Pulse Rifle attached directly to camera
    this.weaponRig = new pc.Entity('FpsPulseRifle');
    pbr.addPart(this.weaponRig, 'box', [0, 0, -0.35], [0.13, 0.16, 0.72], gunMat, undefined, false);
    pbr.addPart(this.weaponRig, 'cylinder', [0, 0.04, -0.82], [0.055, 0.42, 0.055], trussMat, [90, 0, 0], false);
    pbr.addPart(this.weaponRig, 'box', [0, 0.11, -0.28], [0.07, 0.05, 0.34], accentMat, undefined, false);
    pbr.addPart(this.weaponRig, 'box', [0, -0.1, -0.15], [0.09, 0.14, 0.12], gunMat, [-18, 0, 0], false);
    this.muzzleFlash = pbr.addPart(this.weaponRig, 'sphere', [0, 0.04, -1.08], [0.22, 0.22, 0.22], accentMat, undefined, false);
    this.muzzleFlash.enabled = false;
    this.weaponRig.setLocalPosition(0.32, -0.26, -0.38);
    camera.addChild(this.weaponRig);

    // Composite Enemy Tactical Bots with grounded contact shadows
    for (let i = 0; i < 8; i++) {
      const bot = new pc.Entity(`FpsBot_${i}`);
      pbr.addContactShadow(bot, 0.95, 0.03, 0.5);
      pbr.addPart(bot, 'box', [0, 1.1, 0], [0.92, 1.15, 0.62], wallMat);
      pbr.addPart(bot, 'box', [0, 1.92, 0], [0.56, 0.46, 0.54], crateMat);
      pbr.addPart(bot, 'box', [0, 1.94, 0.28], [0.46, 0.16, 0.08], enemyMat, undefined, false);
      pbr.addPart(bot, 'box', [-0.24, 0.38, 0], [0.28, 0.76, 0.32], crateMat);
      pbr.addPart(bot, 'box', [0.24, 0.38, 0], [0.28, 0.76, 0.32], crateMat);
      pbr.addPart(bot, 'sphere', [0, 1.25, 0.34], [0.32, 0.32, 0.32], enemyMat, undefined, false);
      bot.enabled = false;
      worldRoot.addChild(bot);
      this.bots.push({
        entity: bot,
        x: 0,
        z: -12,
        hp: 3,
        fireTimer: 1.5,
        strafeSign: i % 2 === 0 ? 1 : -1,
        active: false,
      });
    }

    this.resetState();
  }

  private spawnWave(): void {
    const count = Math.min(this.bots.length, 3 + this.wave);
    for (let i = 0; i < count; i++) {
      const b = this.bots[i];
      const ang = (i / count) * Math.PI * 2 + this.wave * 0.7;
      b.x = clamp(Math.cos(ang) * 13.5, -(this.arenaHalf - 2.5), this.arenaHalf - 2.5);
      b.z = clamp(Math.sin(ang) * 13.5, -(this.arenaHalf - 2.5), this.arenaHalf - 2.5);
      if (Math.hypot(b.x - this.px, b.z - this.pz) < 7) {
        b.x = -b.x;
        b.z = -b.z;
      }
      b.hp = 2 + Math.floor(this.wave * 0.5 * this.ctx.template.params.hazardDensity);
      b.fireTimer = 1.4 + this.rng() * 1.3;
      b.active = true;
      b.entity.setPosition(b.x, 0, b.z);
      b.entity.enabled = true;
    }
  }

  private resetState(): void {
    this.px = 0;
    this.pz = 11;
    this.yaw = 0;
    this.recoil = 0;
    this.muzzleTimer = 0;
    this.ammo = this.maxAmmo;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.hp = 100;
    this.wave = 1;
    this.kills = 0;
    this.score = 0;
    this.combo = 1;
    this.elapsed = 0;
    this.bots.forEach((b) => {
      b.active = false;
      b.entity.enabled = false;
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
  }

  private fireShot(): void {
    if (this.reloadTimer > 0) return;
    if (this.ammo <= 0) {
      this.reloadTimer = 1.1;
      arcadeAudio.playUiClick();
      return;
    }
    this.ammo -= 1;
    this.fireCooldown = 0.16;
    this.recoil = 1.0;
    this.muzzleTimer = 0.05;
    this.muzzleFlash.enabled = true;
    arcadeAudio.playLaser();

    // Hitscan along camera forward ray with generous tactical aim cone for smooth mobile/desktop play
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    let bestBot: FpsBot | null = null;
    let bestDist = 42;

    for (const b of this.bots) {
      if (!b.active) continue;
      const dx = b.x - this.px;
      const dz = b.z - this.pz;
      const along = dx * fx + dz * fz;
      if (along < 0.8 || along > bestDist) continue;
      const perp = Math.abs(dx * -fz + dz * fx);
      const hitWidth = 1.25 + along * 0.04;
      if (perp <= hitWidth) {
        bestDist = along;
        bestBot = b;
      }
    }

    if (bestBot) {
      bestBot.hp -= 1;
      this.ctx.particles.burst(bestBot.x, 1.45, bestBot.z, 9, 7, 0.2);
      if (bestBot.hp <= 0) {
        bestBot.active = false;
        bestBot.entity.enabled = false;
        this.kills += 1;
        this.combo = Math.min(12, this.combo + 1);
        this.score += 220 * this.combo;
        this.ctx.particles.burst(bestBot.x, 1.3, bestBot.z, 20, 10, 0.28);
        this.ctx.triggerShake(0.26);
        this.ctx.triggerHitstop(0.035);
        arcadeAudio.playCollect(this.combo);
      } else {
        arcadeAudio.playHit(false);
      }
    }
  }

  private pushHud(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: Math.ceil(this.hp / 20),
      maxHealth: 5,
      metricLabel: this.reloadTimer > 0 ? 'Reloading' : 'Ammo',
      metricValue: this.reloadTimer > 0 ? '...' : `${this.ammo}/${this.maxAmmo}`,
      secondaryLabel: `Wave ${this.wave}`,
      secondaryValue: `HP ${Math.max(0, Math.round(this.hp))}%`,
      showCrosshair: true,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      this.weaponRig.enabled = false;
      const a = this.elapsed * 0.35;
      this.ctx.camera.setPosition(Math.sin(a) * 14, 6.2, Math.cos(a) * 14);
      this.ctx.camera.lookAt(0, 1.6, 0);
      return;
    }

    this.weaponRig.enabled = true;
    if (phase !== 'playing') return;

    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) this.muzzleFlash.enabled = false;
    }
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.ammo = this.maxAmmo;
        arcadeAudio.playPlaceTower();
      }
    }

    // Manual reload
    if (input.secondaryJustPressed && this.ammo < this.maxAmmo && this.reloadTimer <= 0) {
      this.reloadTimer = 1.05;
      arcadeAudio.playUiClick();
    }

    // Turn & move in true first-person perspective
    const turnSpeed = 2.15 * this.ctx.template.params.turnIntensity;
    this.yaw -= input.moveX * turnSpeed * dt;

    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const moveSpd = 9.2 * this.ctx.template.params.baseSpeed * this.speedMult;
    this.px = clamp(this.px + fx * input.moveY * moveSpd * dt, -(this.arenaHalf - 1.5), this.arenaHalf - 1.5);
    this.pz = clamp(this.pz + fz * input.moveY * moveSpd * dt, -(this.arenaHalf - 1.5), this.arenaHalf - 1.5);

    for (const c of this.crates) {
      const dx = this.px - c.x;
      const dz = this.pz - c.z;
      const d = Math.hypot(dx, dz);
      if (d < c.r + 0.7 && d > 0.001) {
        this.px = c.x + (dx / d) * (c.r + 0.7);
        this.pz = c.z + (dz / d) * (c.r + 0.7);
      }
    }

    // Shoot on hold, Space, or tap
    if ((input.primaryHeld || input.primaryJustPressed || input.pointerTap) && this.fireCooldown <= 0) {
      this.fireShot();
    }

    // First-person camera & viewmodel bob + recoil
    const bob = Math.abs(input.moveY) > 0.1 ? Math.sin(this.elapsed * 11) * 0.055 : Math.sin(this.elapsed * 2) * 0.01;
    this.ctx.camera.setPosition(this.px, 1.72 + bob, this.pz);
    this.ctx.camera.setEulerAngles(this.recoil * 3.2, (this.yaw * 180) / Math.PI, 0);

    this.recoil = damp(this.recoil, 0, 14, dt);
    const reloadDip = this.reloadTimer > 0 ? -0.22 : 0;
    this.weaponRig.setLocalPosition(0.32, -0.26 + bob * 0.5 + reloadDip, -0.38 + this.recoil * 0.11);
    this.weaponRig.setLocalEulerAngles(this.recoil * 9 + (this.reloadTimer > 0 ? -24 : 0), 0, 0);

    // Update enemy bots
    let alive = 0;
    for (const b of this.bots) {
      if (!b.active) continue;
      alive += 1;
      const dx = this.px - b.x;
      const dz = this.pz - b.z;
      const dist = Math.hypot(dx, dz) || 1;
      const nx = dx / dist;
      const nz = dz / dist;

      const botSpd = (3.4 + this.wave * 0.25) * this.ctx.template.params.baseSpeed * this.speedMult;
      const radial = dist > 9 ? 0.8 : dist < 5 ? -0.4 : 0.1;
      b.x = clamp(b.x + (nx * radial - nz * b.strafeSign * 0.6) * botSpd * dt, -(this.arenaHalf - 1.8), this.arenaHalf - 1.8);
      b.z = clamp(b.z + (nz * radial + nx * b.strafeSign * 0.6) * botSpd * dt, -(this.arenaHalf - 1.8), this.arenaHalf - 1.8);

      const faceYaw = (Math.atan2(nx, nz) * 180) / Math.PI;
      b.entity.setPosition(b.x, 0, b.z);
      b.entity.setEulerAngles(0, faceYaw, 0);

      b.fireTimer -= dt;
      if (b.fireTimer <= 0 && dist < 24) {
        b.fireTimer = Math.max(1.0, 2.3 / this.ctx.template.params.hazardDensity);
        this.hp -= 12;
        this.combo = 1;
        this.ctx.triggerShake(0.45);
        arcadeAudio.playHit(true);
        if (this.hp <= 0) {
          this.hp = 0;
          this.pushHud();
          this.ctx.finishRun('gameover', Math.round(this.score), 'Eliminated in Combat');
          return;
        }
      }
    }

    if (alive === 0) {
      this.wave += 1;
      this.hp = Math.min(100, this.hp + 25);
      this.score += 400;
      this.spawnWave();
      arcadeAudio.playVictory();
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    if (this.weaponRig) {
      this.weaponRig.destroy();
    }
    this.bots = [];
    this.crates = [];
  }
}
