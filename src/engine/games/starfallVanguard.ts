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

interface LaserBolt {
  entity: pc.Entity;
  x: number;
  y: number;
  z: number;
  vz: number;
  fromEnemy: boolean;
  active: boolean;
}

interface EnemyShip {
  entity: pc.Entity;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  phaseOffset: number;
  fireCooldown: number;
  isBoss: boolean;
  active: boolean;
}

export class StarfallVanguardEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private ship!: pc.Entity;
  private floorGrid!: pc.Entity;
  private spires: pc.Entity[] = [];
  private bolts: LaserBolt[] = [];
  private enemies: EnemyShip[] = [];
  private rng = createSeededRandom(2);

  private px = 0;
  private py = 2.6;
  private rollTimer = 0;
  private fireTimer = 0;
  private invulnTimer = 0;
  private spawnTimer = 0.6;
  private score = 0;
  private combo = 1;
  private hull = 4;
  private kills = 0;
  private wave = 1;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    const { worldRoot, template, pbr, studio } = ctx;
    this.rng = createSeededRandom(template.params.seed);
    this.applyStudio(studio);

    const floorMat = pbr.createMaterial({
      hex: template.palette.ground,
      role: 'ground',
      texture: 'grid',
      tiling: [14, 24],
      metalness: 0.45,
      gloss: 0.65,
    });
    const spireMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
    });
    const playerBoltMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 2.6,
    });
    const enemyBoltMat = pbr.createMaterial({
      hex: '#EF4444',
      role: 'hazard',
      emissiveHex: '#EF4444',
      emissiveIntensity: 2.5,
    });
    const enemyHullMat = pbr.createMaterial({
      hex: '#2B1E28',
      role: 'secondary',
      finish: studio.finishId,
    });

    this.floorGrid = new pc.Entity('CanyonFloor');
    this.floorGrid.addComponent('render', { type: 'box', material: floorMat, castShadows: false, receiveShadows: true });
    this.floorGrid.setLocalScale(60, 0.4, 150);
    this.floorGrid.setPosition(0, -1.2, -55);
    worldRoot.addChild(this.floorGrid);

    // Canyon monolith spires scrolling along the flanks
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const h = 4 + this.rng() * 11;
      const spire = new pc.Entity(`Spire_${i}`);
      pbr.addPart(spire, 'box', [0, h * 0.5 - 1, 0], [2.4 + this.rng() * 2.2, h, 2.8 + this.rng() * 2.2], spireMat);
      pbr.addPart(spire, 'box', [-side * 1.1, h - 1.5, 0], [0.16, 1.8, 0.3], playerBoltMat, undefined, false);
      spire.setPosition(side * (10.5 + this.rng() * 5), 0, -i * 9);
      worldRoot.addChild(spire);
      this.spires.push(spire);
    }

    // Player composite starfighter
    this.ship = pbr.buildStarFighter(
      template.palette.primary,
      template.palette.secondary,
      studio.accentHex,
      studio.finishId
    );
    worldRoot.addChild(this.ship);

    // Pre-allocated laser bolt pool
    for (let i = 0; i < 36; i++) {
      const fromEnemy = i >= 22;
      const e = new pc.Entity(`Bolt_${i}`);
      e.addComponent('render', {
        type: fromEnemy ? 'sphere' : 'box',
        material: fromEnemy ? enemyBoltMat : playerBoltMat,
        castShadows: false,
      });
      e.setLocalScale(fromEnemy ? 0.5 : 0.16, fromEnemy ? 0.5 : 0.16, fromEnemy ? 0.5 : 2.2);
      e.enabled = false;
      worldRoot.addChild(e);
      this.bolts.push({ entity: e, x: 0, y: 0, z: 0, vz: 0, fromEnemy, active: false });
    }

    // Pre-allocated composite enemy fighters
    for (let i = 0; i < 14; i++) {
      const isBoss = i === 13;
      const e = new pc.Entity(`Enemy_${i}`);
      const s = isBoss ? 2.1 : 1.0;
      pbr.addPart(e, 'box', [0, 0, 0], [1.4 * s, 0.55 * s, 1.5 * s], enemyHullMat);
      pbr.addPart(e, 'box', [-1.05 * s, 0, 0.1], [0.9 * s, 0.16 * s, 1.1 * s], spireMat, [0, 0, 16]);
      pbr.addPart(e, 'box', [1.05 * s, 0, 0.1], [0.9 * s, 0.16 * s, 1.1 * s], spireMat, [0, 0, -16]);
      pbr.addPart(e, 'sphere', [0, 0.05, 0.72 * s], [0.46 * s, 0.46 * s, 0.46 * s], enemyBoltMat, undefined, false);
      e.enabled = false;
      worldRoot.addChild(e);
      this.enemies.push({
        entity: e,
        x: 0,
        y: 3,
        z: -80,
        hp: isBoss ? 12 : 2,
        maxHp: isBoss ? 12 : 2,
        phaseOffset: i * 1.1,
        fireCooldown: 1.5,
        isBoss,
        active: false,
      });
    }

    this.resetState();
  }

  private resetState(): void {
    this.px = 0;
    this.py = 2.6;
    this.rollTimer = 0;
    this.fireTimer = 0;
    this.invulnTimer = 0;
    this.spawnTimer = 0.4;
    this.score = 0;
    this.combo = 1;
    this.hull = 4;
    this.kills = 0;
    this.wave = 1;
    this.elapsed = 0;
    this.ship.setPosition(0, this.py, 0);
    this.ship.setEulerAngles(0, 0, 0);
    this.bolts.forEach((b) => {
      b.active = false;
      b.entity.enabled = false;
    });
    this.enemies.forEach((e) => {
      e.active = false;
      e.entity.enabled = false;
    });
    this.pushHud();
  }

  public startRun(): void {
    this.resetState();
    arcadeAudio.playBoost();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.camMode = config.cameraMode;
  }

  private firePlayerTwinBlaster(): void {
    const offsets = [-1.5, 1.5];
    for (const ox of offsets) {
      const bolt = this.bolts.find((b) => !b.fromEnemy && !b.active);
      if (!bolt) continue;
      bolt.active = true;
      bolt.x = this.px + ox;
      bolt.y = this.py;
      bolt.z = -1.2;
      bolt.vz = -84;
      bolt.entity.setPosition(bolt.x, bolt.y, bolt.z);
      bolt.entity.enabled = true;
    }
    arcadeAudio.playLaser();
  }

  private fireEnemyBolt(ex: number, ey: number, ez: number): void {
    const bolt = this.bolts.find((b) => b.fromEnemy && !b.active);
    if (!bolt) return;
    bolt.active = true;
    bolt.x = ex;
    bolt.y = ey;
    bolt.z = ez + 1.5;
    bolt.vz = 32 * this.ctx.template.params.baseSpeed * this.speedMult;
    bolt.entity.setPosition(bolt.x, bolt.y, bolt.z);
    bolt.entity.enabled = true;
  }

  private spawnEnemy(boss = false): void {
    const slot = this.enemies.find((e) => !e.active && e.isBoss === boss);
    if (!slot) return;
    slot.active = true;
    slot.x = (this.rng() * 2 - 1) * 6.8;
    slot.y = 1.6 + this.rng() * 4.2;
    slot.z = -78;
    slot.maxHp = boss ? 10 + this.wave * 2 : 2 + Math.floor(this.wave / 3);
    slot.hp = slot.maxHp;
    slot.fireCooldown = boss ? 0.9 : 1.1 + this.rng() * 1.2;
    slot.entity.setPosition(slot.x, slot.y, slot.z);
    slot.entity.enabled = true;
  }

  private pushHud(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: this.hull,
      maxHealth: 4,
      metricLabel: 'Wave',
      metricValue: `${this.wave}`,
      secondaryLabel: 'Destroyed',
      secondaryValue: `${this.kills}`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = this.elapsed * 0.5;
      this.ctx.camera.setPosition(Math.sin(a) * 6, 4.2, Math.cos(a) * 6.8 + 1.5);
      this.ctx.camera.lookAt(0, 2.5, -2);
      this.ship.setPosition(0, 2.5 + Math.sin(this.elapsed * 2.2) * 0.2, 0);
      this.ship.setEulerAngles(0, Math.sin(this.elapsed * 0.7) * 10, Math.sin(this.elapsed * 1.4) * 12);
      return;
    }

    if (phase !== 'playing') return;

    const worldSpeed = 38 * this.ctx.template.params.baseSpeed * this.speedMult;

    // Scroll canyon spires
    for (const sp of this.spires) {
      const p = sp.getPosition();
      let nz = p.z + worldSpeed * dt;
      if (nz > 14) nz -= 18 * 9;
      sp.setPosition(p.x, p.y, nz);
    }

    // Player movement & barrel roll
    if ((input.secondaryJustPressed || input.secondaryBuffer > 0) && this.rollTimer <= 0) {
      this.rollTimer = 0.45;
      arcadeAudio.playDash();
    }
    const moveSpeed = (this.rollTimer > 0 ? 18.5 : 13.2) * this.ctx.template.params.turnIntensity;
    this.px = clamp(this.px + input.moveX * moveSpeed * dt, -7.2, 7.2);
    this.py = clamp(this.py + input.moveY * moveSpeed * 0.78 * dt, 1.0, 6.2);

    let rollAngle = clamp(-input.moveX * 32, -34, 34);
    if (this.rollTimer > 0) {
      this.rollTimer = Math.max(0, this.rollTimer - dt);
      rollAngle = (1 - this.rollTimer / 0.45) * 360 * (input.moveX < 0 ? 1 : -1);
    }
    const pitchAngle = clamp(input.moveY * 22, -22, 22);
    this.ship.setPosition(this.px, this.py, 0);
    this.ship.setEulerAngles(pitchAngle, clamp(-input.moveX * 14, -16, 16), rollAngle);

    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      this.ship.enabled = Math.floor(this.invulnTimer * 16) % 2 === 0 || this.invulnTimer <= 0.04;
    } else {
      this.ship.enabled = true;
    }

    // Auto-fire on hold or tap
    this.fireTimer -= dt;
    if ((input.primaryHeld || input.primaryBuffer > 0) && this.fireTimer <= 0) {
      this.fireTimer = 0.145;
      this.firePlayerTwinBlaster();
    }

    // Spawn enemy squadrons
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const rate = Math.max(0.45, 1.35 / this.ctx.template.params.hazardDensity - this.wave * 0.05);
      this.spawnTimer = rate;
      const activeBoss = this.enemies.some((e) => e.isBoss && e.active);
      if (this.kills > 0 && this.kills % 9 === 0 && !activeBoss) {
        this.spawnEnemy(true);
      } else {
        this.spawnEnemy(false);
      }
    }

    // Update enemies
    for (const enemy of this.enemies) {
      if (!enemy.active) continue;
      const zSpeed = enemy.isBoss ? 14 : 21 * this.ctx.template.params.baseSpeed * this.speedMult;
      if (enemy.isBoss && enemy.z > -24) {
        enemy.z = damp(enemy.z, -24, 3, dt);
      } else {
        enemy.z += zSpeed * dt;
      }
      enemy.x = clamp(
        enemy.x + Math.sin(this.elapsed * 2.2 + enemy.phaseOffset) * 4.5 * dt,
        -7.4,
        7.4
      );
      enemy.y = clamp(
        enemy.y + Math.cos(this.elapsed * 1.7 + enemy.phaseOffset) * 1.8 * dt,
        1.2,
        5.8
      );
      enemy.entity.setPosition(enemy.x, enemy.y, enemy.z);
      enemy.entity.setEulerAngles(0, 0, Math.sin(this.elapsed * 2 + enemy.phaseOffset) * 14);

      enemy.fireCooldown -= dt;
      if (enemy.fireCooldown <= 0 && enemy.z < -8 && enemy.z > -58) {
        enemy.fireCooldown = enemy.isBoss ? 0.72 : 1.7 / this.ctx.template.params.hazardDensity;
        this.fireEnemyBolt(enemy.x, enemy.y, enemy.z);
      }

      if (enemy.z > 9) {
        enemy.active = false;
        enemy.entity.enabled = false;
        this.combo = 1;
      }

      // Direct collision with player
      if (
        this.invulnTimer <= 0 &&
        this.rollTimer <= 0 &&
        Math.abs(enemy.z) < 2.2 &&
        Math.hypot(enemy.x - this.px, enemy.y - this.py) < (enemy.isBoss ? 2.8 : 1.8)
      ) {
        this.damagePlayer();
        if (!enemy.isBoss) {
          enemy.active = false;
          enemy.entity.enabled = false;
        }
      }
    }

    // Update bolts & hits
    for (const bolt of this.bolts) {
      if (!bolt.active) continue;
      bolt.z += bolt.vz * dt;
      bolt.entity.setPosition(bolt.x, bolt.y, bolt.z);

      if (bolt.z < -92 || bolt.z > 12) {
        bolt.active = false;
        bolt.entity.enabled = false;
        continue;
      }

      if (!bolt.fromEnemy) {
        for (const enemy of this.enemies) {
          if (!enemy.active) continue;
          const hitRad = enemy.isBoss ? 2.6 : 1.65;
          if (Math.abs(bolt.z - enemy.z) < 2.4 && Math.hypot(bolt.x - enemy.x, bolt.y - enemy.y) < hitRad) {
            bolt.active = false;
            bolt.entity.enabled = false;
            enemy.hp -= 1;
            this.ctx.particles.burst(bolt.x, bolt.y, enemy.z, 6, 6, 0.2);
            if (enemy.hp <= 0) {
              enemy.active = false;
              enemy.entity.enabled = false;
              this.kills += 1;
              this.wave = 1 + Math.floor(this.kills / 8);
              this.combo = Math.min(12, this.combo + 1);
              this.score += (enemy.isBoss ? 650 : 160) * this.combo;
              this.ctx.particles.burst(enemy.x, enemy.y, enemy.z, enemy.isBoss ? 24 : 14, 11, 0.3);
              this.ctx.triggerShake(enemy.isBoss ? 0.55 : 0.25);
              if (enemy.isBoss) this.ctx.triggerHitstop(0.055);
              arcadeAudio.playCollect(this.combo);
            } else {
              arcadeAudio.playHit(false);
            }
            break;
          }
        }
      } else if (
        this.invulnTimer <= 0 &&
        this.rollTimer <= 0 &&
        Math.abs(bolt.z) < 1.7 &&
        Math.hypot(bolt.x - this.px, bolt.y - this.py) < 1.35
      ) {
        bolt.active = false;
        bolt.entity.enabled = false;
        this.damagePlayer();
      }
    }

    this.score += 18 * dt;

    // Camera follow
    const camPos = this.ctx.camera.getPosition();
    const targetY = this.camMode === 'overhead' ? 12.5 : this.py * 0.65 + 2.4;
    const targetZ = this.camMode === 'dynamic' ? 7.8 : 9.4;
    this.ctx.camera.setPosition(
      damp(camPos.x, this.px * 0.52, 7, dt),
      damp(camPos.y, targetY, 6, dt),
      damp(camPos.z, targetZ, 6, dt)
    );
    this.ctx.camera.lookAt(this.px * 0.4, this.py * 0.6, -24);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  private damagePlayer(): void {
    this.hull -= 1;
    this.combo = 1;
    this.invulnTimer = 1.25;
    this.ctx.particles.burst(this.px, this.py, 0, 16, 9, 0.28);
    this.ctx.triggerShake(0.6);
    this.ctx.triggerHitstop(0.05);
    arcadeAudio.playHit(true);
    if (this.hull <= 0) {
      this.ship.enabled = true;
      this.pushHud();
      this.ctx.finishRun('gameover', Math.round(this.score), 'Fighter Down');
    }
  }

  public dispose(): void {
    this.spires = [];
    this.bolts = [];
    this.enemies = [];
  }
}
