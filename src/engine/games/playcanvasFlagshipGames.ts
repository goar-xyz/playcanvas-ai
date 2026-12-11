import * as pc from 'playcanvas';
import type { GamePhase, StudioConfig, UnifiedInputState } from '../../types/game';
import { clamp, createSeededRandom, damp, type EngineContext, type PlayableEngineModule } from '../engineTypes';
import { arcadeAudio } from '../audio';
import { playCanvasVault } from '../playcanvasAssetVault';
import { hexToColor } from '../pbrFactory';

/* ============================================================================
 * 1. PLAYCANVAS TACTICAL COMPOUND FPS (fps-map.glb + Soldier + Xbot + Drone)
 * ==========================================================================*/

interface FpsEnemy {
  root: pc.Entity;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  flying: boolean;
  fireCd: number;
  alive: boolean;
}

interface FpsBolt {
  entity: pc.Entity;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  fromPlayer: boolean;
}

export class PlayCanvasFpsCompoundEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private enemies: FpsEnemy[] = [];
  private bolts: FpsBolt[] = [];
  private weaponRoot: pc.Entity | null = null;
  private muzzleLight: pc.Entity | null = null;
  private rng = createSeededRandom(31);
  private disposed = false;

  private px = 0;
  private pz = 14;
  private yaw = 0;
  private pitch = 0;
  private hp = 100;
  private ammo = 30;
  private reloadTimer = 0;
  private fireCd = 0;
  private dashCd = 0;
  private recoil = 0;
  private wave = 1;
  private kills = 0;
  private combo = 1;
  private score = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;

  private coverBoxes: Array<{ x: number; z: number; hw: number; hd: number }> = [];
  private muzzleFlash: pc.Entity | null = null;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.rng = createSeededRandom(ctx.template.params.seed);
    this.speedMult = ctx.studio.speedScale;

    // Clean tactical courtyard floor aligned flush beneath PlayCanvas FPS compound
    const floor = new pc.Entity('CompoundFloor');
    floor.addComponent('render', {
      type: 'box',
      material: ctx.pbr.createGroundMaterial('#283244', ctx.studio.accentHex),
    });
    floor.setLocalScale(68, 0.4, 68);
    floor.setLocalPosition(0, -0.22, 0);
    ctx.worldRoot.addChild(floor);

    // Load REAL PlayCanvas multi-level FPS architectural compound GLB
    playCanvasVault
      .instantiateGlb(ctx.app, 'pc-fps-map', {
        targetSize: 54,
        position: [0, 0.01, -4],
        castShadows: true,
        receiveShadows: true,
      })
      .then((res) => {
        if (this.disposed) {
          res.root.destroy();
          return;
        }
        ctx.worldRoot.addChild(res.root);
      })
      .catch(() => {});

    // Tactical waist-high cover barricades with real collision for player & enemies
    this.coverBoxes = [
      { x: -6.5, z: 5.5, hw: 1.9, hd: 0.7 },
      { x: 6.5, z: 5.5, hw: 1.9, hd: 0.7 },
      { x: 0, z: -2.5, hw: 2.2, hd: 0.9 },
      { x: -10.5, z: -7.5, hw: 1.4, hd: 1.8 },
      { x: 10.5, z: -7.5, hw: 1.4, hd: 1.8 },
    ];
    const coverMat = ctx.pbr.createMaterial({
      hex: '#334155',
      metalness: 0.45,
      gloss: 0.52,
    });
    const trimMat = ctx.pbr.createEmissiveMaterial(ctx.studio.accentHex, 1.4);
    for (const c of this.coverBoxes) {
      const b = new pc.Entity('TacticalCover');
      b.addComponent('render', { type: 'box', material: coverMat, castShadows: true, receiveShadows: true });
      b.setLocalScale(c.hw * 2, 1.35, c.hd * 2);
      b.setLocalPosition(c.x, 0.675, c.z);
      ctx.worldRoot.addChild(b);

      const strip = new pc.Entity('CoverTrim');
      strip.addComponent('render', { type: 'box', material: trimMat });
      strip.setLocalScale(c.hw * 1.92, 0.08, c.hd * 2.04);
      strip.setLocalPosition(c.x, 1.32, c.z);
      ctx.worldRoot.addChild(strip);
    }

    // Tactical Supply Truck + HTMLZ Shipping Containers & Concrete Barriers on flanks
    const flankProps: Array<{ id: string; pos: [number, number, number]; size: number; yaw?: number }> = [
      { id: 'milk-truck', pos: [-16, 0, -12], size: 5.5, yaw: 0.65 },
      { id: '/htmlz-assets/04_Environments_Buildings/shipping_container.glb', pos: [16.5, 0, -10.5], size: 6.4, yaw: -0.45 },
      { id: '/htmlz-assets/04_Environments_Buildings/shipping_container.glb', pos: [-17.5, 0, 5.5], size: 6.0, yaw: 1.1 },
      { id: '/htmlz-assets/05_Props_Creatures/concrete_barrier.glb', pos: [0, 0, 6.2], size: 3.1, yaw: 0 },
      { id: '/htmlz-assets/05_Props_Creatures/wooden_crate.glb', pos: [11.5, 0, 4.5], size: 1.7, yaw: 0.35 },
    ];
    for (const prop of flankProps) {
      playCanvasVault
        .instantiateGlb(ctx.app, prop.id, {
          targetSize: prop.size,
          position: prop.pos,
          rotationY: prop.yaw ?? 0,
        })
        .then((res) => {
          if (!this.disposed) ctx.worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    // Multi-part sculpted First-Person Tactical Carbine attached to camera
    const gunMat = ctx.pbr.createMaterial({
      hex: '#222B3B',
      metalness: 0.85,
      gloss: 0.78,
      clearcoat: 0.65,
    });
    const accentMetal = ctx.pbr.createMaterial({
      hex: '#475569',
      metalness: 0.9,
      gloss: 0.84,
    });
    const opticMat = ctx.pbr.createEmissiveMaterial(ctx.studio.accentHex, 2.2);
    const flashMat = ctx.pbr.createEmissiveMaterial('#FDE047', 3.4);

    const wRoot = new pc.Entity('TacticalCarbine');
    const receiver = new pc.Entity('Receiver');
    receiver.addComponent('render', { type: 'box', material: gunMat });
    receiver.setLocalScale(0.095, 0.125, 0.56);
    wRoot.addChild(receiver);

    const shroud = new pc.Entity('Handguard');
    shroud.addComponent('render', { type: 'box', material: accentMetal });
    shroud.setLocalScale(0.075, 0.085, 0.34);
    shroud.setLocalPosition(0, 0.015, -0.36);
    wRoot.addChild(shroud);

    const barrel = new pc.Entity('Barrel');
    barrel.addComponent('render', { type: 'cylinder', material: gunMat });
    barrel.setLocalScale(0.036, 0.36, 0.036);
    barrel.setLocalEulerAngles(90, 0, 0);
    barrel.setLocalPosition(0, 0.025, -0.62);
    wRoot.addChild(barrel);

    const mag = new pc.Entity('Magazine');
    mag.addComponent('render', { type: 'box', material: gunMat });
    mag.setLocalScale(0.055, 0.17, 0.09);
    mag.setLocalEulerAngles(14, 0, 0);
    mag.setLocalPosition(0, -0.12, -0.1);
    wRoot.addChild(mag);

    // Holographic sight housing + glowing dot
    const holoFrame = new pc.Entity('HoloFrame');
    holoFrame.addComponent('render', { type: 'box', material: accentMetal });
    holoFrame.setLocalScale(0.068, 0.055, 0.09);
    holoFrame.setLocalPosition(0, 0.09, -0.05);
    wRoot.addChild(holoFrame);

    const rail = new pc.Entity('OpticRail');
    rail.addComponent('render', { type: 'box', material: opticMat });
    rail.setLocalScale(0.02, 0.018, 0.32);
    rail.setLocalPosition(0, 0.072, -0.22);
    wRoot.addChild(rail);

    const flash = new pc.Entity('MuzzleFlash');
    flash.addComponent('render', { type: 'cone', material: flashMat });
    flash.setLocalScale(0.09, 0.24, 0.09);
    flash.setLocalEulerAngles(-90, 0, 0);
    flash.setLocalPosition(0, 0.025, -0.86);
    flash.enabled = false;
    wRoot.addChild(flash);
    this.muzzleFlash = flash;

    const mLight = new pc.Entity('MuzzleLight');
    mLight.addComponent('light', {
      type: 'point',
      color: hexToColor('#FDE047'),
      intensity: 0,
      range: 14,
    });
    mLight.setLocalPosition(0, 0.04, -0.84);
    wRoot.addChild(mLight);
    this.muzzleLight = mLight;

    wRoot.setLocalPosition(0.26, -0.22, -0.5);
    ctx.camera.addChild(wRoot);
    this.weaponRoot = wRoot;

    // Upgrade first-person viewmodel with authentic HTMLZ M4 Carbine GLB
    playCanvasVault
      .instantiateGlb(ctx.app, '/htmlz-assets/03_Weapons/m4_carbine.glb', {
        targetSize: 0.88,
        position: [0.02, -0.05, -0.18],
        rotationY: Math.PI,
        castShadows: false,
      })
      .then((res) => {
        if (this.disposed || !this.weaponRoot) {
          res.root.destroy();
          return;
        }
        receiver.enabled = false;
        shroud.enabled = false;
        barrel.enabled = false;
        mag.enabled = false;
        holoFrame.enabled = false;
        rail.enabled = false;
        this.weaponRoot.addChild(res.root);
      })
      .catch(() => {});

    this.spawnWave(1);
    this.report();
  }

  private spawnWave(waveNum: number): void {
    for (const e of this.enemies) {
      e.root.destroy();
    }
    this.enemies = [];

    const count = clamp(4 + waveNum, 5, 10);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 1.6 - Math.PI * 0.8;
      const radius = 14 + (i % 3) * 4.5;
      const ex = Math.sin(angle) * radius;
      const ez = -Math.cos(angle) * radius - 2;
      const flying = i % 3 === 2;
      const ey = flying ? 2.6 + (i % 2) * 0.8 : 0;

      const root = new pc.Entity(`Enemy_${waveNum}_${i}`);
      root.setLocalPosition(ex, ey, ez);
      this.ctx.worldRoot.addChild(root);

      const enemy: FpsEnemy = {
        root,
        x: ex,
        y: ey,
        z: ez,
        vx: (i % 2 === 0 ? 1 : -1) * (flying ? 4.2 : 2.8),
        vz: 0,
        hp: flying ? 2 + Math.floor(waveNum * 0.4) : 3 + Math.floor(waveNum * 0.6),
        maxHp: flying ? 2 + Math.floor(waveNum * 0.4) : 3 + Math.floor(waveNum * 0.6),
        flying,
        fireCd: 1.1 + this.rng() * 1.4,
        alive: true,
      };
      this.enemies.push(enemy);

      const modelId = flying
        ? 'pc-drone'
        : i % 3 === 0
          ? '/htmlz-assets/01_Characters/tactical_soldier_rig.glb'
          : i % 2 === 0
            ? 'soldier'
            : 'xbot';
      playCanvasVault
        .instantiateGlb(this.ctx.app, modelId, {
          targetSize: flying ? 1.85 : 2.15,
          autoPlayAnim: true,
        })
        .then((res) => {
          if (this.disposed || !enemy.alive) {
            res.root.destroy();
            return;
          }
          root.addChild(res.root);
        })
        .catch(() => {});
    }
  }

  private fireBolt(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    fromPlayer: boolean
  ): void {
    const entity = new pc.Entity(fromPlayer ? 'PlayerBolt' : 'EnemyBolt');
    entity.addComponent('render', {
      type: 'sphere',
      material: this.ctx.pbr.createEmissiveMaterial(
        fromPlayer ? this.ctx.studio.accentHex : '#FB7185',
        2.2
      ),
    });
    const s = fromPlayer ? 0.16 : 0.24;
    entity.setLocalScale(s, s, s * 2.2);
    entity.setLocalPosition(ox, oy, oz);
    this.ctx.worldRoot.addChild(entity);

    const speed = fromPlayer ? 84 : 28;
    this.bolts.push({
      entity,
      x: ox,
      y: oy,
      z: oz,
      vx: dx * speed,
      vy: dy * speed,
      vz: dz * speed,
      life: 1.5,
      fromPlayer,
    });
  }

  public startRun(): void {
    this.px = 0;
    this.pz = 14;
    this.yaw = 0;
    this.pitch = 0;
    this.hp = 100;
    this.ammo = 30;
    this.reloadTimer = 0;
    this.dashCd = 0;
    this.wave = 1;
    this.kills = 0;
    this.combo = 1;
    this.score = 0;
    for (const b of this.bolts) b.entity.destroy();
    this.bolts = [];
    this.spawnWave(1);
    arcadeAudio.playPlaceTower();
    this.report();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
  }

  private report(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: Math.ceil((this.hp / 100) * 5),
      maxHealth: 5,
      metricLabel: `Wave ${this.wave}`,
      metricValue: `${this.kills} KO`,
      secondaryLabel: 'Ammo',
      secondaryValue: this.reloadTimer > 0 ? 'Reloading' : `${this.ammo}/30`,
      showCrosshair: true,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      if (this.weaponRoot) this.weaponRoot.enabled = false;
      const a = this.elapsed * 0.25;
      this.ctx.camera.setPosition(Math.sin(a) * 18, 6.5, Math.cos(a) * 18);
      this.ctx.camera.lookAt(0, 2.0, -2);
      return;
    }

    if (this.weaponRoot) this.weaponRoot.enabled = true;
    if (phase !== 'playing') return;

    // Responsive mouse-look (Pointer Lock or hover/drag) + WASD strafing + tactical dash
    this.yaw -= input.aimX * 48;
    this.pitch = clamp(this.pitch - input.aimY * 34, -38, 38);

    const yawRad = (this.yaw * Math.PI) / 180;
    const fwdX = -Math.sin(yawRad);
    const fwdZ = -Math.cos(yawRad);
    const rightX = Math.cos(yawRad);
    const rightZ = -Math.sin(yawRad);

    this.dashCd = Math.max(0, this.dashCd - dt);
    let speed = 11.8 * this.speedMult;
    if (input.secondaryJustPressed && this.dashCd <= 0) {
      this.dashCd = 1.4;
      speed = 38;
      if (this.ammo < 30 && this.reloadTimer <= 0) this.reloadTimer = 0.75;
      arcadeAudio.playJump();
    }

    let nextPx = clamp(this.px + (fwdX * input.moveY + rightX * input.moveX) * speed * dt, -22, 22);
    let nextPz = clamp(this.pz + (fwdZ * input.moveY + rightZ * input.moveX) * speed * dt, -22, 22);
    // Resolve collision against tactical cover barricades
    for (const c of this.coverBoxes) {
      const padX = c.hw + 0.65;
      const padZ = c.hd + 0.65;
      if (Math.abs(nextPx - c.x) < padX && Math.abs(nextPz - c.z) < padZ) {
        const penX = padX - Math.abs(nextPx - c.x);
        const penZ = padZ - Math.abs(nextPz - c.z);
        if (penX < penZ) {
          nextPx = c.x + Math.sign(nextPx - c.x || 1) * padX;
        } else {
          nextPz = c.z + Math.sign(nextPz - c.z || 1) * padZ;
        }
      }
    }
    this.px = nextPx;
    this.pz = nextPz;

    this.ctx.camera.setPosition(this.px, 1.75, this.pz);
    this.ctx.camera.setEulerAngles(this.pitch, this.yaw, 0);

    // Weapon firing & reload
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) this.ammo = 30;
    }
    this.fireCd = Math.max(0, this.fireCd - dt);
    if ((input.primaryHeld || input.pointerTap) && this.fireCd <= 0 && this.reloadTimer <= 0) {
      this.fireCd = 0.11;
      this.ammo -= 1;
      if (this.ammo <= 0) this.reloadTimer = 0.95;
      this.recoil = 0.11;
      if (this.muzzleLight?.light) this.muzzleLight.light.intensity = 6.5;
      if (this.muzzleFlash) {
        this.muzzleFlash.enabled = true;
        this.muzzleFlash.setLocalEulerAngles(-90, 0, Math.random() * 360);
      }

      const fwd = this.ctx.camera.forward;
      this.fireBolt(
        this.px + fwd.x * 1.05,
        1.68 + fwd.y * 1.05,
        this.pz + fwd.z * 1.05,
        fwd.x,
        fwd.y,
        fwd.z,
        true
      );
      arcadeAudio.playShoot();
    } else if (this.fireCd < 0.06 && this.muzzleFlash) {
      this.muzzleFlash.enabled = false;
    }

    this.recoil = damp(this.recoil, 0, 18, dt);
    const bob = Math.sin(this.elapsed * 9) * Math.hypot(input.moveX, input.moveY) * 0.014;
    const reloadDip = this.reloadTimer > 0 ? -0.14 : 0;
    this.weaponRoot?.setLocalPosition(0.26, -0.22 + bob + reloadDip, -0.5 + this.recoil);
    this.weaponRoot?.setLocalEulerAngles(this.recoil * 48, 0, 0);
    if (this.muzzleLight?.light) {
      this.muzzleLight.light.intensity = damp(this.muzzleLight.light.intensity, 0, 28, dt);
    }

    // Update patrolling rigged Soldiers, Xbots & hovering Drones
    let aliveCount = 0;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      aliveCount += 1;

      const dx = this.px - e.x;
      const dz = this.pz - e.z;
      const dist = Math.max(0.1, Math.hypot(dx, dz));
      e.root.setLocalEulerAngles(0, (Math.atan2(dx, dz) * 180) / Math.PI, 0);

      const desiredDist = e.flying ? 11 : 8;
      const chase = dist > desiredDist ? 2.8 : -1.4;
      e.x = clamp(e.x + ((dx / dist) * chase + e.vx) * dt, -20, 20);
      e.z = clamp(e.z + ((dz / dist) * chase + e.vz) * dt, -20, 20);
      if (Math.abs(e.x) > 19) e.vx *= -1;
      const yPos = e.flying ? e.y + Math.sin(this.elapsed * 3.6 + e.x) * 0.45 : 0;
      e.root.setLocalPosition(e.x, yPos, e.z);

      e.fireCd -= dt;
      if (e.fireCd <= 0 && dist < 34) {
        e.fireCd = clamp(2.0 - this.wave * 0.1, 0.75, 2.0) + this.rng() * 0.6;
        const dy = 1.55 - (yPos + 1.1);
        const len = Math.hypot(dx, dy, dz) || 1;
        this.fireBolt(e.x, yPos + 1.1, e.z, dx / len, dy / len, dz / len, false);
      }
    }

    if (aliveCount === 0) {
      this.wave += 1;
      this.score += 750;
      this.hp = Math.min(100, this.hp + 30);
      this.spawnWave(this.wave);
      arcadeAudio.playVictory();
    }

    // Update bolts & hit detection
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.entity.setLocalPosition(b.x, b.y, b.z);

      let remove = b.life <= 0;
      if (!remove && b.fromPlayer) {
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const distXZ = Math.hypot(b.x - e.x, b.z - e.z);
          const hitMinY = e.flying ? e.y - 0.9 : 0;
          const hitMaxY = e.flying ? e.y + 1.3 : 2.5;
          if (distXZ < 1.25 && b.y >= hitMinY && b.y <= hitMaxY) {
            const isCrit = b.y > (e.flying ? e.y + 0.3 : 1.65);
            e.hp -= isCrit ? 2 : 1;
            this.score += isCrit ? 140 : 80;
            this.ctx.particles.burst(new pc.Vec3(b.x, b.y, b.z), 8, 6);
            remove = true;
            if (e.hp <= 0) {
              e.alive = false;
              e.root.enabled = false;
              this.kills += 1;
              this.combo = Math.min(12, this.combo + 1);
              this.score += 320 * this.combo;
              this.ctx.triggerHitstop(0.025);
              this.ctx.particles.burst(new pc.Vec3(e.x, e.y + 1.2, e.z), 16, 10);
              arcadeAudio.playCollect(this.combo);
            } else {
              arcadeAudio.playHit();
            }
            break;
          }
        }
      } else if (!remove && !b.fromPlayer) {
        if (Math.hypot(b.x - this.px, b.z - this.pz) < 1.05) {
          this.hp -= 10;
          this.combo = 1;
          this.ctx.triggerShake(0.45);
          arcadeAudio.playHit();
          remove = true;
          if (this.hp <= 0) {
            this.ctx.finishRun('gameover', Math.round(this.score), `Wave ${this.wave} · ${this.kills} Eliminations`);
            return;
          }
        }
      }

      if (remove) {
        b.entity.destroy();
        this.bolts.splice(i, 1);
      }
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.weaponRoot?.destroy();
    this.weaponRoot = null;
    for (const e of this.enemies) e.root.destroy();
    for (const b of this.bolts) b.entity.destroy();
    this.enemies = [];
    this.bolts = [];
  }
}

/* ============================================================================
 * 2. PLAYCANVAS ACE JET DOGFIGHT (jet-fighter + tropical-island + stealth-frigate)
 * ==========================================================================*/

interface BanditCraft {
  root: pc.Entity;
  x: number;
  y: number;
  z: number;
  speed: number;
  hp: number;
  isBoss: boolean;
  phase: number;
}

interface AirProjectile {
  entity: pc.Entity;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  homing: boolean;
  life: number;
}

export class PlayCanvasAceDogfightEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private jetRoot = new pc.Entity('PlayerJet');
  private bandits: BanditCraft[] = [];
  private projectiles: AirProjectile[] = [];
  private rng = createSeededRandom(44);
  private disposed = false;

  private px = 0;
  private py = 12;
  private roll = 0;
  private pitch = 0;
  private health = 5;
  private missiles = 4;
  private missileRegen = 0;
  private fireCd = 0;
  private score = 0;
  private combo = 1;
  private kills = 0;
  private wave = 1;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.rng = createSeededRandom(ctx.template.params.seed);
    this.speedMult = ctx.studio.speedScale;

    // Vast glistening ocean plane below tropical archipelago
    const ocean = new pc.Entity('OceanPlane');
    ocean.addComponent('render', {
      type: 'plane',
      material: ctx.pbr.createWaterMaterial('#0A3654', ctx.studio.accentHex),
    });
    ocean.setLocalScale(420, 1, 420);
    ocean.setLocalPosition(0, -1, -80);
    ctx.worldRoot.addChild(ocean);

    // Load PlayCanvas's REAL 6MB Tropical Island archipelago underneath the aerial combat zone!
    playCanvasVault
      .instantiateGlb(ctx.app, 'pc-tropical-island', {
        targetSize: 135,
        position: [0, -1.5, -75],
      })
      .then((res) => {
        if (!this.disposed) ctx.worldRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    // Player Real PlayCanvas Supersonic Jet Fighter (or Experimental Starfighter variant)
    ctx.worldRoot.addChild(this.jetRoot);
    const playerModel = ctx.template.params.variantStyle % 2 === 0 ? 'pc-jet-fighter' : 'pc-experimental-fighter';
    playCanvasVault
      .instantiateGlb(ctx.app, playerModel, {
        targetSize: 5.8,
        rotationY: Math.PI,
        groundAtZero: false,
      })
      .then((res) => {
        if (!this.disposed) this.jetRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    // Twin afterburner plasma cones
    const flameMat = ctx.pbr.createEmissiveMaterial(ctx.studio.accentHex, 2.4);
    for (const sx of [-0.55, 0.55]) {
      const cone = new pc.Entity('Afterburner');
      cone.addComponent('render', { type: 'cone', material: flameMat });
      cone.setLocalScale(0.32, 1.35, 0.32);
      cone.setLocalEulerAngles(90, 0, 0);
      cone.setLocalPosition(sx, 0, 2.7);
      this.jetRoot.addChild(cone);
    }

    this.spawnWave(1);
    this.report();
  }

  private spawnWave(waveNum: number): void {
    for (const b of this.bandits) b.root.destroy();
    this.bandits = [];

    const count = 6 + waveNum;
    for (let i = 0; i < count; i++) {
      const isBoss = i === 0;
      const root = new pc.Entity(`Bandit_${waveNum}_${i}`);
      const bx = isBoss ? 0 : (this.rng() - 0.5) * 32;
      const by = isBoss ? 14 : 7 + this.rng() * 11;
      const bz = isBoss ? -82 : -55 - i * 18;
      root.setLocalPosition(bx, by, bz);
      this.ctx.worldRoot.addChild(root);

      const bandit: BanditCraft = {
        root,
        x: bx,
        y: by,
        z: bz,
        speed: isBoss ? 12 : 24 + this.rng() * 14,
        hp: isBoss ? 14 + waveNum * 4 : 2 + Math.floor(waveNum * 0.4),
        isBoss,
        phase: this.rng() * Math.PI * 2,
      };
      this.bandits.push(bandit);

      const modelId = isBoss ? 'pc-stealth-frigate' : i % 2 === 0 ? 'pc-experimental-fighter' : 'pc-drone';
      playCanvasVault
        .instantiateGlb(this.ctx.app, modelId, {
          targetSize: isBoss ? 18 : 4.2,
          groundAtZero: false,
        })
        .then((res) => {
          if (!this.disposed) root.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }
  }

  private spawnShot(homing: boolean): void {
    const offsets = homing ? [0] : [-1.25, 1.25];
    for (const ox of offsets) {
      const e = new pc.Entity(homing ? 'HomingMissile' : 'CannonBolt');
      e.addComponent('render', {
        type: 'capsule',
        material: this.ctx.pbr.createEmissiveMaterial(
          homing ? '#FACC15' : this.ctx.studio.accentHex,
          2.5
        ),
      });
      e.setLocalScale(homing ? 0.34 : 0.16, homing ? 1.5 : 1.1, homing ? 0.34 : 0.16);
      e.setLocalEulerAngles(90, 0, 0);
      e.setLocalPosition(this.px + ox, this.py - 0.2, -2.5);
      this.ctx.worldRoot.addChild(e);

      this.projectiles.push({
        entity: e,
        x: this.px + ox,
        y: this.py - 0.2,
        z: -2.5,
        vx: 0,
        vy: 0,
        vz: homing ? -92 : -125,
        homing,
        life: 1.8,
      });
    }
  }

  public startRun(): void {
    this.px = 0;
    this.py = 12;
    this.roll = 0;
    this.pitch = 0;
    this.health = 5;
    this.missiles = 4;
    this.score = 0;
    this.combo = 1;
    this.kills = 0;
    this.wave = 1;
    for (const p of this.projectiles) p.entity.destroy();
    this.projectiles = [];
    this.spawnWave(1);
    arcadeAudio.playPlaceTower();
    this.report();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
  }

  private report(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: this.health,
      maxHealth: 5,
      metricLabel: `Squadron ${this.wave}`,
      metricValue: `${this.kills} Down`,
      secondaryLabel: 'Missiles',
      secondaryValue: `${this.missiles}/4`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = this.elapsed * 0.32;
      this.jetRoot.setLocalPosition(Math.sin(a * 2) * 3, 12 + Math.cos(a * 2) * 1.2, 0);
      this.jetRoot.setLocalEulerAngles(0, 0, -Math.cos(a * 2) * 22);
      this.ctx.camera.setPosition(Math.sin(a) * 14, 15.5, 11 + Math.cos(a) * 5);
      this.ctx.camera.lookAt(0, 12, -8);
      return;
    }

    if (phase !== 'playing') return;

    this.px = clamp(this.px + input.moveX * 24 * this.speedMult * dt, -18, 18);
    this.py = clamp(this.py + input.moveY * 16 * this.speedMult * dt, 4.5, 21);
    this.roll = damp(this.roll, -input.moveX * 42, 8, dt);
    this.pitch = damp(this.pitch, input.moveY * 22, 8, dt);

    this.jetRoot.setLocalPosition(this.px, this.py, 0);
    this.jetRoot.setLocalEulerAngles(this.pitch, 0, this.roll);

    // Follow camera with slight lag & dramatic banking
    const curCam = this.ctx.camera.getPosition();
    this.ctx.camera.setPosition(
      damp(curCam.x, this.px * 0.65, 6, dt),
      damp(curCam.y, this.py + 3.8, 6, dt),
      12.5
    );
    this.ctx.camera.lookAt(this.px * 0.85, this.py + 0.5, -26);

    // Auto-regen homing missiles
    this.missileRegen += dt;
    if (this.missileRegen >= 2.8 && this.missiles < 4) {
      this.missileRegen = 0;
      this.missiles += 1;
    }

    this.fireCd = Math.max(0, this.fireCd - dt);
    if ((input.primaryHeld || input.pointerTap) && this.fireCd <= 0) {
      this.fireCd = 0.13;
      this.spawnShot(false);
      arcadeAudio.playShoot();
    }
    if (input.secondaryJustPressed && this.missiles > 0) {
      this.missiles -= 1;
      this.spawnShot(true);
      arcadeAudio.playPlaceTower();
    }

    // Update projectiles with homing lock-on guidance
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.homing && this.bandits.length > 0) {
        let nearest = this.bandits[0];
        let bestD = Infinity;
        for (const b of this.bandits) {
          const d = Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z);
          if (d < bestD) {
            bestD = d;
            nearest = b;
          }
        }
        const dx = nearest.x - p.x;
        const dy = nearest.y - p.y;
        const dz = nearest.z - p.z;
        const len = Math.hypot(dx, dy, dz) || 1;
        p.vx = damp(p.vx, (dx / len) * 95, 7, dt);
        p.vy = damp(p.vy, (dy / len) * 95, 7, dt);
        p.vz = damp(p.vz, (dz / len) * 95, 7, dt);
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.entity.setLocalPosition(p.x, p.y, p.z);

      let hit = p.life <= 0 || p.z < -150;
      if (!hit) {
        for (let bi = this.bandits.length - 1; bi >= 0; bi--) {
          const b = this.bandits[bi];
          const hitRad = b.isBoss ? 7.5 : 3.1;
          if (Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z) < hitRad) {
            b.hp -= p.homing ? 4 : 1;
            this.ctx.particles.burst(new pc.Vec3(p.x, p.y, p.z), p.homing ? 18 : 7, 10);
            hit = true;
            if (b.hp <= 0) {
              b.root.destroy();
              this.bandits.splice(bi, 1);
              this.kills += 1;
              this.combo = Math.min(12, this.combo + 1);
              this.score += (b.isBoss ? 1500 : 280) * this.combo;
              this.ctx.triggerShake(b.isBoss ? 0.6 : 0.25);
              this.ctx.particles.burst(new pc.Vec3(b.x, b.y, b.z), b.isBoss ? 28 : 14, 15);
              arcadeAudio.playCollect(this.combo);
            } else {
              arcadeAudio.playHit();
            }
            break;
          }
        }
      }

      if (hit) {
        p.entity.destroy();
        this.projectiles.splice(i, 1);
      }
    }

    // Update enemy squadrons + Stealth Frigate Boss
    for (const b of this.bandits) {
      if (b.isBoss) {
        b.x = Math.sin(this.elapsed * 0.55) * 14;
        b.y = 13 + Math.cos(this.elapsed * 0.8) * 2.5;
        b.z = damp(b.z, -58, 1.5, dt);
        b.root.setLocalPosition(b.x, b.y, b.z);
        b.root.setLocalEulerAngles(0, Math.sin(this.elapsed * 0.55) * 24, 0);
      } else {
        b.z += b.speed * this.speedMult * dt;
        b.x += Math.sin(this.elapsed * 2.4 + b.phase) * 7.5 * dt;
        b.root.setLocalPosition(b.x, b.y, b.z);
        b.root.setLocalEulerAngles(0, 0, Math.cos(this.elapsed * 2.4 + b.phase) * 28);

        if (Math.abs(b.z) < 2.5 && Math.hypot(b.x - this.px, b.y - this.py) < 2.8) {
          this.health -= 1;
          this.combo = 1;
          this.ctx.triggerShake(0.5);
          arcadeAudio.playHit();
          b.z = -115;
          if (this.health <= 0) {
            this.ctx.finishRun('gameover', Math.round(this.score), `Wave ${this.wave} · ${this.kills} Bandits Down`);
            return;
          }
        }
        if (b.z > 14) {
          b.z = -115 - this.rng() * 35;
          b.x = (this.rng() - 0.5) * 30;
          b.y = 6 + this.rng() * 12;
        }
      }
    }

    if (this.bandits.length === 0) {
      this.wave += 1;
      this.score += 1000;
      this.health = Math.min(5, this.health + 1);
      this.spawnWave(this.wave);
      arcadeAudio.playVictory();
    }

    this.score += dt * 32 * this.combo;
    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const b of this.bandits) b.root.destroy();
    for (const p of this.projectiles) p.entity.destroy();
    this.bandits = [];
    this.projectiles = [];
  }
}

/* ============================================================================
 * 3. PLAYCANVAS ISLAND SUPERCAR SANDBOX (tropical-island + Ferrari + Portals)
 * ==========================================================================*/

interface SpeedGate {
  root: pc.Entity;
  x: number;
  z: number;
  collected: boolean;
}

export class PlayCanvasIslandSupercarEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private carRoot = new pc.Entity('IslandSupercar');
  private carBody = new pc.Entity('CarBodyPivot');
  private gates: SpeedGate[] = [];
  private rivals: Array<{ root: pc.Entity; angle: number; radius: number; speed: number }> = [];
  private disposed = false;

  private px = 0;
  private pz = 42;
  private heading = 0;
  private speed = 0;
  private driftAngle = 0;
  private nitro = 100;
  private score = 0;
  private combo = 1;
  private gatesCleared = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;

  private py = 0.06;
  private vy = 0;
  private ramps: Array<{ x: number; z: number; yaw: number }> = [];
  private boostPads: Array<{ x: number; z: number }> = [];
  private nextGateIdx = 0;
  private gatePointer: pc.Entity | null = null;
  private exhaustFlames: pc.Entity[] = [];

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.speedMult = ctx.studio.speedScale;

    // Vibrant turquoise tropical bay ocean
    const ocean = new pc.Entity('BayOcean');
    ocean.addComponent('render', {
      type: 'plane',
      material: ctx.pbr.createWaterMaterial('#0E6BA8', '#38BDF8'),
    });
    ocean.setLocalScale(460, 1, 460);
    ocean.setLocalPosition(0, -0.45, 0);
    ctx.worldRoot.addChild(ocean);

    // Sculpted Coastal Grand Prix Ring Road (clean asphalt track elevated above shoreline, never clipping island)
    const roadMat = ctx.pbr.createMaterial({
      hex: '#222938',
      metalness: 0.18,
      gloss: 0.44,
    });
    const curbRed = ctx.pbr.createMaterial({ hex: '#DC2626', metalness: 0.15, gloss: 0.4 });
    const curbWhite = ctx.pbr.createMaterial({ hex: '#F8FAFC', metalness: 0.15, gloss: 0.4 });
    const stripeMat = ctx.pbr.createEmissiveMaterial('#FACC15', 1.3);

    const segs = 40;
    const roadRadius = 42;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const sx = Math.cos(a) * roadRadius;
      const sz = Math.sin(a) * roadRadius;
      const deg = (-a * 180) / Math.PI;

      const slab = new pc.Entity(`RoadSlab_${i}`);
      slab.addComponent('render', { type: 'box', material: roadMat, receiveShadows: true, castShadows: false });
      slab.setLocalScale(11.5, 0.32, 7.3);
      slab.setLocalPosition(sx, -0.1, sz);
      slab.setLocalEulerAngles(0, deg, 0);
      ctx.worldRoot.addChild(slab);

      // Painted apex curbs along outer & inner edges
      const cMat = i % 2 === 0 ? curbRed : curbWhite;
      for (const edge of [-5.8, 5.8]) {
        const curb = new pc.Entity('ApexCurb');
        curb.addComponent('render', { type: 'box', material: cMat });
        curb.setLocalScale(0.75, 0.42, 7.2);
        curb.setLocalPosition(
          Math.cos(a) * (roadRadius + edge),
          -0.02,
          Math.sin(a) * (roadRadius + edge)
        );
        curb.setLocalEulerAngles(0, deg, 0);
        ctx.worldRoot.addChild(curb);
      }

      if (i % 2 === 0) {
        const dash = new pc.Entity('LaneDash');
        dash.addComponent('render', { type: 'box', material: stripeMat });
        dash.setLocalScale(0.28, 0.04, 3.2);
        dash.setLocalPosition(sx, 0.08, sz);
        dash.setLocalEulerAngles(0, deg, 0);
        ctx.worldRoot.addChild(dash);
      }
    }

    // 2 Sculpted Launch Mega-Ramps & 4 Glowing Turbo Boost Pads on the coastal circuit
    this.ramps = [
      { x: 42, z: 0, yaw: 0 },
      { x: -42, z: 0, yaw: Math.PI },
    ];
    const rampMat = ctx.pbr.createMaterial({ hex: '#334155', metalness: 0.55, gloss: 0.65 });
    const rampGlow = ctx.pbr.createEmissiveMaterial(ctx.studio.accentHex, 2.2);
    for (const r of this.ramps) {
      const ramp = new pc.Entity('MegaRamp');
      ramp.addComponent('render', { type: 'box', material: rampMat });
      ramp.setLocalScale(5.4, 0.45, 7.8);
      ramp.setLocalPosition(r.x, 0.68, r.z);
      ramp.setLocalEulerAngles(14, (r.yaw * 180) / Math.PI, 0);
      ctx.worldRoot.addChild(ramp);

      const lip = new pc.Entity('RampGlow');
      lip.addComponent('render', { type: 'box', material: rampGlow });
      lip.setLocalScale(5.5, 0.14, 0.45);
      lip.setLocalPosition(r.x, 1.48, r.z + (r.yaw === 0 ? -3.6 : 3.6));
      ctx.worldRoot.addChild(lip);
    }

    this.boostPads = [
      { x: 0, z: -42 },
      { x: 0, z: 42 },
      { x: 30, z: -30 },
      { x: -30, z: 30 },
    ];
    const padMat = ctx.pbr.createEmissiveMaterial('#38BDF8', 2.4);
    for (const bp of this.boostPads) {
      const pad = new pc.Entity('TurboPad');
      pad.addComponent('render', { type: 'box', material: padMat });
      pad.setLocalScale(4.6, 0.08, 4.6);
      pad.setLocalPosition(bp.x, 0.09, bp.z);
      ctx.worldRoot.addChild(pad);
    }

    // Real PlayCanvas Tropical Island centerpiece & Concrete Pavilion safely inside the inner circuit ring
    playCanvasVault
      .instantiateGlb(ctx.app, 'pc-tropical-island', {
        targetSize: 58,
        position: [0, -0.35, 0],
      })
      .then((res) => {
        if (!this.disposed) ctx.worldRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    playCanvasVault
      .instantiateGlb(ctx.app, 'pc-concrete-pavilion', {
        targetSize: 18,
        position: [0, 0.25, 0],
      })
      .then((res) => {
        if (!this.disposed) ctx.worldRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    // Clean coastal villas framing the outer bay overlook
    const villaSpots: [number, number, number][] = [
      [58, -0.2, -32],
      [-58, -0.2, -32],
      [58, -0.2, 32],
      [-58, -0.2, 32],
    ];
    for (const [vx, vy, vz] of villaSpots) {
      playCanvasVault
        .instantiateGlb(ctx.app, 'pc-house', {
          targetSize: 11,
          position: [vx, vy, vz],
          rotationY: Math.atan2(-vx, -vz),
        })
        .then((res) => {
          if (!this.disposed) ctx.worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    // 10 PlayCanvas Portal Speed Checkpoints arranged around the coastal circuit
    this.gates = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const gx = Math.cos(a) * roadRadius;
      const gz = Math.sin(a) * roadRadius;
      const root = new pc.Entity(`SpeedGate_${i}`);
      root.setLocalPosition(gx, 0.08, gz);
      root.setLocalEulerAngles(0, (-a * 180) / Math.PI, 0);
      ctx.worldRoot.addChild(root);

      const beacon = new pc.Entity('GateBeacon');
      beacon.addComponent('render', {
        type: 'torus',
        material: ctx.pbr.createEmissiveMaterial(ctx.studio.accentHex, 2.1),
      });
      beacon.setLocalScale(4.8, 4.8, 4.8);
      beacon.setLocalPosition(0, 2.5, 0);
      beacon.setLocalEulerAngles(90, 0, 0);
      root.addChild(beacon);

      playCanvasVault
        .instantiateGlb(ctx.app, 'pc-portal', { targetSize: 6.4 })
        .then((res) => {
          if (!this.disposed) root.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});

      this.gates.push({ root, x: gx, z: gz, collected: false });
    }

    // Floating directional beacon above next active Speed Gate
    const ptr = new pc.Entity('NextGatePointer');
    ptr.addComponent('render', {
      type: 'cone',
      material: ctx.pbr.createEmissiveMaterial('#FACC15', 2.6),
    });
    ptr.setLocalScale(1.6, 2.6, 1.6);
    ptr.setLocalEulerAngles(180, 0, 0);
    ctx.worldRoot.addChild(ptr);
    this.gatePointer = ptr;

    // Player Supercar (authentic glossy Ferrari 458 or Concept Hypercar — NO muddy dark tint!)
    this.carRoot.addChild(this.carBody);
    ctx.worldRoot.addChild(this.carRoot);
    const carModel = ctx.template.params.variantStyle % 2 === 0 ? 'ferrari' : 'car-concept';
    playCanvasVault
      .instantiateGlb(ctx.app, carModel, {
        targetSize: 4.8,
      })
      .then((res) => {
        if (!this.disposed) this.carBody.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    // Twin animated Nitro Exhaust Flames
    this.exhaustFlames = [];
    const flameMat = ctx.pbr.createEmissiveMaterial('#38BDF8', 3.2);
    for (const sx of [-0.55, 0.55]) {
      const f = new pc.Entity('NitroExhaust');
      f.addComponent('render', { type: 'cone', material: flameMat });
      f.setLocalScale(0.22, 1.25, 0.22);
      f.setLocalEulerAngles(90, 0, 0);
      f.setLocalPosition(sx, 0.42, 2.55);
      f.enabled = false;
      this.carBody.addChild(f);
      this.exhaustFlames.push(f);
    }

    // 3 Rival AI Supercars cruising the coastal ring
    this.rivals = [];
    const rivalIds = ['car-concept', 'toycar', 'ferrari'];
    for (let i = 0; i < 3; i++) {
      const rRoot = new pc.Entity(`RivalCar_${i}`);
      ctx.worldRoot.addChild(rRoot);
      const r = { root: rRoot, angle: i * 2.1, radius: 39 + i * 2.6, speed: 0.45 + i * 0.08 };
      this.rivals.push(r);
      playCanvasVault
        .instantiateGlb(ctx.app, rivalIds[i], { targetSize: 4.5 })
        .then((res) => {
          if (!this.disposed) rRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    this.resetCar();
  }

  private resetCar(): void {
    this.px = 0;
    this.pz = 42;
    this.heading = Math.PI / 2;
    this.speed = 0;
    this.driftAngle = 0;
    this.nitro = 100;
    this.score = 0;
    this.combo = 1;
    this.gatesCleared = 0;
    for (const g of this.gates) g.collected = false;
    this.carRoot.setLocalPosition(this.px, 0.05, this.pz);
    this.report();
  }

  public startRun(): void {
    this.resetCar();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
  }

  private report(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: 3,
      maxHealth: 3,
      metricLabel: 'Speed',
      metricValue: `${Math.round(Math.abs(this.speed) * 4.8)} km/h`,
      secondaryLabel: 'Nitro',
      secondaryValue: `${Math.round(this.nitro)}% · ${this.gatesCleared} Gates`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    // Rival traffic smoothly orbits coastal ring
    for (const r of this.rivals) {
      r.angle += r.speed * dt;
      const rx = Math.cos(r.angle) * r.radius;
      const rz = Math.sin(r.angle) * r.radius;
      r.root.setLocalPosition(rx, 0.05, rz);
      r.root.setLocalEulerAngles(0, ((-r.angle + Math.PI) * 180) / Math.PI, 0);
    }

    if (phase === 'title') {
      const a = this.elapsed * 0.35;
      this.ctx.camera.setPosition(this.px + Math.sin(a) * 10, 4.2, this.pz + Math.cos(a) * 10);
      this.ctx.camera.lookAt(this.px, 1.0, this.pz);
      return;
    }

    if (phase !== 'playing') return;

    const boosting = (input.secondaryHeld || input.primaryHeld) && this.nitro > 4;
    const throttle = input.moveY !== 0 ? input.moveY : boosting ? 1 : 0;
    const maxSpeed = (boosting ? 68 : 48) * this.speedMult;

    if (boosting) {
      this.nitro = Math.max(0, this.nitro - 24 * dt);
      this.ctx.particles.burst(new pc.Vec3(this.px, this.py + 0.4, this.pz), 1, 4);
    } else {
      this.nitro = Math.min(100, this.nitro + 13 * dt);
    }
    for (const f of this.exhaustFlames) {
      f.enabled = boosting;
      if (boosting) {
        const flicker = 0.85 + Math.random() * 0.55;
        f.setLocalScale(0.22, 1.3 * flicker, 0.22);
      }
    }

    this.speed = damp(this.speed, throttle * maxSpeed, throttle !== 0 ? 3.2 : 1.9, dt);

    const steerFactor = clamp(Math.abs(this.speed) / 14, 0.28, 1.0);
    this.heading -= input.moveX * 2.35 * steerFactor * dt * (this.speed >= -1 ? 1 : -1);

    // Slip-angle drift feel & drift combo charging
    const targetDrift = Math.abs(this.speed) > 16 ? input.moveX * 22 : 0;
    this.driftAngle = damp(this.driftAngle, targetDrift, 6.5, dt);
    if (Math.abs(this.driftAngle) > 8 && Math.abs(this.speed) > 18 && this.py <= 0.15) {
      this.score += Math.abs(this.driftAngle) * dt * 7 * this.combo;
      this.nitro = Math.min(100, this.nitro + 16 * dt);
    }

    this.px += -Math.sin(this.heading) * this.speed * dt;
    this.pz += -Math.cos(this.heading) * this.speed * dt;

    // Mega-Ramp jump launches + real 3D gravity arc
    for (const r of this.ramps) {
      if (Math.hypot(this.px - r.x, this.pz - r.z) < 4.5 && this.py <= 0.15 && Math.abs(this.speed) > 20) {
        this.vy = clamp(Math.abs(this.speed) * 0.26, 9, 15.5);
        this.score += 350 * this.combo;
        this.nitro = Math.min(100, this.nitro + 25);
        arcadeAudio.playJump();
      }
    }
    // Turbo boost pads on circuit
    for (const bp of this.boostPads) {
      if (Math.hypot(this.px - bp.x, this.pz - bp.z) < 3.8 && this.py <= 0.3) {
        this.speed = Math.max(this.speed, 64 * this.speedMult);
        this.nitro = Math.min(100, this.nitro + 22);
      }
    }

    if (this.py > 0.08 || this.vy > 0) {
      this.vy -= 26 * dt;
      this.py += this.vy * dt;
      this.score += dt * 120 * this.combo;
      if (this.py <= 0.08) {
        this.py = 0.08;
        this.vy = 0;
        this.ctx.triggerShake(0.22);
        this.ctx.particles.burst(new pc.Vec3(this.px, 0.2, this.pz), 12, 8);
      }
    }

    // Keep car smoothly within coastal circuit & shoreline
    const radial = Math.hypot(this.px, this.pz);
    if (radial > 52) {
      this.px = (this.px / radial) * 52;
      this.pz = (this.pz / radial) * 52;
      this.speed *= 0.8;
    } else if (radial < 31) {
      this.px = (this.px / radial) * 31;
      this.pz = (this.pz / radial) * 31;
      this.speed *= 0.85;
    }

    const pitchJump = this.py > 0.2 ? clamp(this.vy * 1.4, -18, 22) : 0;
    this.carRoot.setLocalPosition(this.px, this.py, this.pz);
    this.carRoot.setLocalEulerAngles(pitchJump, (this.heading * 180) / Math.PI, 0);
    this.carBody.setLocalEulerAngles(0, -this.driftAngle, -this.driftAngle * 0.22);

    // Check glowing speed gates & update floating Next Gate beacon
    let firstUncollected = -1;
    for (let i = 0; i < this.gates.length; i++) {
      const g = this.gates[i];
      if (!g.collected && firstUncollected === -1) firstUncollected = i;
      if (Math.hypot(this.px - g.x, this.pz - g.z) < 5.8) {
        if (!g.collected) {
          g.collected = true;
          this.gatesCleared += 1;
          this.combo = Math.min(12, this.combo + 1);
          this.score += 450 * this.combo;
          this.nitro = Math.min(100, this.nitro + 35);
          this.ctx.particles.burst(new pc.Vec3(g.x, 2.0, g.z), 16, 12);
          arcadeAudio.playCollect(this.combo);
          if (this.gates.every((x) => x.collected)) {
            for (const x of this.gates) x.collected = false;
            this.score += 1500;
            arcadeAudio.playVictory();
          }
        }
      }
    }
    this.nextGateIdx = firstUncollected >= 0 ? firstUncollected : 0;
    const nextG = this.gates[this.nextGateIdx];
    if (this.gatePointer && nextG) {
      this.gatePointer.setLocalPosition(nextG.x, 7.6 + Math.sin(this.elapsed * 5) * 0.7, nextG.z);
      this.gatePointer.setLocalEulerAngles(180, this.elapsed * 120, 0);
    }

    // Dynamic chase camera with speed FOV punch & jump elevation
    const camDist = boosting ? 10.8 : 9.4;
    const targetCamX = this.px + Math.sin(this.heading) * camDist;
    const targetCamZ = this.pz + Math.cos(this.heading) * camDist;
    const cur = this.ctx.camera.getPosition();
    this.ctx.camera.setPosition(
      damp(cur.x, targetCamX, 8, dt),
      damp(cur.y, 3.6 + this.py * 0.65, 8, dt),
      damp(cur.z, targetCamZ, 8, dt)
    );
    this.ctx.camera.lookAt(
      this.px - Math.sin(this.heading) * 6,
      1.15 + this.py * 0.4,
      this.pz - Math.cos(this.heading) * 6
    );
    if (this.ctx.camera.camera) {
      this.ctx.camera.camera.fov = damp(this.ctx.camera.camera.fov, boosting ? 74 : 62, 5, dt);
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.gates = [];
    this.rivals = [];
  }
}

/* ============================================================================
 * 4. PLAYCANVAS HYPER DRIFT HIGHWAY (Ferrari + VirtualCity + Portal Arches)
 * ==========================================================================*/

interface HighwayTraffic {
  root: pc.Entity;
  x: number;
  z: number;
  speed: number;
  nearMissed: boolean;
}

export class PlayCanvasHyperDriftEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private carRoot = new pc.Entity('HyperPlayerCar');
  private traffic: HighwayTraffic[] = [];
  private portals: pc.Entity[] = [];
  private rng = createSeededRandom(11);
  private disposed = false;

  private px = 0;
  private vx = 0;
  private speed = 50;
  private nitro = 100;
  private shields = 3;
  private invuln = 0;
  private score = 0;
  private combo = 1;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private halfTrack = 7.4;

  private laneDashes: pc.Entity[] = [];
  private boostChevrons: Array<{ entity: pc.Entity; x: number; z: number }> = [];
  private skylineTowers: pc.Entity[] = [];

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.rng = createSeededRandom(ctx.template.params.seed);
    this.speedMult = ctx.studio.speedScale;

    // Glossy 3-lane expressway deck + illuminated side guardrails
    const road = new pc.Entity('HighwayAsphalt');
    road.addComponent('render', {
      type: 'box',
      material: ctx.pbr.createGroundMaterial('#202736', ctx.studio.accentHex),
    });
    road.setLocalScale(this.halfTrack * 2 + 2.8, 0.3, 280);
    road.setLocalPosition(0, -0.15, -105);
    ctx.worldRoot.addChild(road);

    const railMat = ctx.pbr.createEmissiveMaterial(ctx.studio.accentHex, 1.9);
    const dashMat = ctx.pbr.createEmissiveMaterial('#E2E8F0', 1.3);
    const towerMat = ctx.pbr.createMaterial({ hex: '#1E293B', metalness: 0.6, gloss: 0.72 });
    const winMat = ctx.pbr.createEmissiveMaterial('#38BDF8', 1.6);

    for (const side of [-1, 1]) {
      const strip = new pc.Entity('NeonRail');
      strip.addComponent('render', { type: 'box', material: railMat });
      strip.setLocalScale(0.22, 0.28, 280);
      strip.setLocalPosition(side * (this.halfTrack + 1.25), 0.55, -105);
      ctx.worldRoot.addChild(strip);
    }

    // Continuously scrolling highway lane dashes
    this.laneDashes = [];
    for (let i = 0; i < 16; i++) {
      for (const lx of [-this.halfTrack * 0.28, this.halfTrack * 0.28]) {
        const d = new pc.Entity('LaneDash');
        d.addComponent('render', { type: 'box', material: dashMat });
        d.setLocalScale(0.22, 0.04, 4.6);
        d.setLocalPosition(lx, 0.03, 14 - i * 16);
        ctx.worldRoot.addChild(d);
        this.laneDashes.push(d);
      }
    }

    // Scrolling glowing Boost Chevrons on the highway lanes
    this.boostChevrons = [];
    const boostMat = ctx.pbr.createEmissiveMaterial('#38BDF8', 2.6);
    for (let i = 0; i < 3; i++) {
      const bx = ((i % 3) - 1) * (this.halfTrack * 0.56);
      const bz = -42 - i * 68;
      const b = new pc.Entity(`BoostPad_${i}`);
      b.addComponent('render', { type: 'box', material: boostMat });
      b.setLocalScale(3.1, 0.06, 5.2);
      b.setLocalPosition(bx, 0.04, bz);
      ctx.worldRoot.addChild(b);
      this.boostChevrons.push({ entity: b, x: bx, z: bz });
    }

    // Infinite scrolling illuminated skyline skyscrapers flanking both sides
    this.skylineTowers = [];
    for (let i = 0; i < 12; i++) {
      for (const side of [-1, 1]) {
        const h = 14 + (i % 4) * 9;
        const w = 7 + (i % 3) * 3;
        const t = new pc.Entity(`SkyTower_${i}_${side}`);
        t.addComponent('render', { type: 'box', material: towerMat });
        t.setLocalScale(w, h, w);
        t.setLocalPosition(side * (this.halfTrack + 11 + (i % 2) * 5), h * 0.5 - 2, 10 - i * 22);
        ctx.worldRoot.addChild(t);

        const crown = new pc.Entity('TowerTrim');
        crown.addComponent('render', { type: 'box', material: i % 2 === 0 ? railMat : winMat });
        crown.setLocalScale(1.02, 0.06, 1.02);
        crown.setLocalPosition(0, 0.44, 0);
        t.addChild(crown);
        this.skylineTowers.push(t);
      }
    }

    // Rushing PlayCanvas Portal Highway Gantries
    this.portals = [];
    for (let i = 0; i < 6; i++) {
      const arch = new pc.Entity(`HighwayArch_${i}`);
      arch.setLocalPosition(0, 0, -10 - i * 36);
      ctx.worldRoot.addChild(arch);
      this.portals.push(arch);
      playCanvasVault
        .instantiateGlb(ctx.app, 'pc-portal', { targetSize: 16.5 })
        .then((res) => {
          if (!this.disposed) arch.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    // Player Supercar (authentic glossy Ferrari 458 / Concept Hypercar — un-tinted!)
    ctx.worldRoot.addChild(this.carRoot);
    const heroId = ctx.template.params.variantStyle % 3 === 1 ? 'car-concept' : 'ferrari';
    playCanvasVault
      .instantiateGlb(ctx.app, heroId, {
        targetSize: 4.7,
      })
      .then((res) => {
        if (!this.disposed) this.carRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    // Rival traffic vehicles
    this.traffic = [];
    const models = ['car-concept', 'toycar', 'ferrari', 'milk-truck'];
    for (let i = 0; i < 5; i++) {
      const tRoot = new pc.Entity(`Traffic_${i}`);
      const lane = ((i % 3) - 1) * (this.halfTrack * 0.56);
      const tz = -52 - i * 36;
      tRoot.setLocalPosition(lane, 0.05, tz);
      ctx.worldRoot.addChild(tRoot);
      const t: HighwayTraffic = {
        root: tRoot,
        x: lane,
        z: tz,
        speed: 22 + this.rng() * 12,
        nearMissed: false,
      };
      this.traffic.push(t);
      playCanvasVault
        .instantiateGlb(ctx.app, models[i % models.length], { targetSize: 4.5 })
        .then((res) => {
          if (!this.disposed) tRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    this.resetRun();
  }

  private resetRun(): void {
    this.px = 0;
    this.vx = 0;
    this.speed = 48 * this.ctx.template.params.baseSpeed;
    this.nitro = 100;
    this.shields = 3;
    this.invuln = 0;
    this.score = 0;
    this.combo = 1;
    this.carRoot.setLocalPosition(0, 0.05, 0);
    this.traffic.forEach((t, i) => {
      t.x = ((i % 3) - 1) * (this.halfTrack * 0.56);
      t.z = -56 - i * 36;
      t.nearMissed = false;
      t.root.setLocalPosition(t.x, 0.05, t.z);
    });
    this.report();
  }

  public startRun(): void {
    this.resetRun();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
  }

  private report(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: this.shields,
      maxHealth: 3,
      metricLabel: 'Velocity',
      metricValue: `${Math.round(this.speed * 5.2)} km/h`,
      secondaryLabel: 'Nitro',
      secondaryValue: `${Math.round(this.nitro)}%`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = this.elapsed * 0.38;
      this.ctx.camera.setPosition(Math.sin(a) * 9.5, 3.6, Math.cos(a) * 9.5);
      this.ctx.camera.lookAt(0, 1.0, 0);
      return;
    }

    if (phase !== 'playing') return;

    const boosting = (input.primaryHeld || input.secondaryHeld) && this.nitro > 3;
    const targetSpeed = (boosting ? 72 : 52 + input.moveY * 12) * this.speedMult;
    this.speed = damp(this.speed, targetSpeed, 3.2, dt);

    if (boosting) {
      this.nitro = Math.max(0, this.nitro - 28 * dt);
      this.ctx.particles.burst(new pc.Vec3(this.px, 0.45, 2.2), 1, 5);
    } else {
      this.nitro = Math.min(100, this.nitro + 10 * dt);
    }

    this.vx = damp(this.vx, input.moveX * 19 * this.speedMult, 9, dt);
    this.px = clamp(this.px + this.vx * dt, -this.halfTrack + 1.4, this.halfTrack - 1.4);
    this.carRoot.setLocalPosition(this.px, 0.05, 0);
    this.carRoot.setLocalEulerAngles(0, -this.vx * 0.95, -this.vx * 0.35);

    this.invuln = Math.max(0, this.invuln - dt);

    // Scroll highway portal arches, lane dashes, skyline towers & boost pads for real 300 km/h speed sensation
    for (const arch of this.portals) {
      const p = arch.getLocalPosition();
      let nz = p.z + this.speed * dt;
      if (nz > 18) nz -= 6 * 36;
      arch.setLocalPosition(0, 0, nz);
    }
    for (const d of this.laneDashes) {
      const p = d.getLocalPosition();
      let nz = p.z + this.speed * dt;
      if (nz > 18) nz -= 16 * 16;
      d.setLocalPosition(p.x, p.y, nz);
    }
    for (const t of this.skylineTowers) {
      const p = t.getLocalPosition();
      let nz = p.z + this.speed * 0.85 * dt;
      if (nz > 24) nz -= 12 * 22;
      t.setLocalPosition(p.x, p.y, nz);
    }
    for (const bp of this.boostChevrons) {
      bp.z += this.speed * dt;
      if (Math.abs(bp.z) < 3.4 && Math.abs(this.px - bp.x) < 2.2) {
        this.nitro = Math.min(100, this.nitro + 30);
        this.speed = Math.min(82 * this.speedMult, this.speed + 16);
        this.combo = Math.min(12, this.combo + 1);
        this.score += 300 * this.combo;
        arcadeAudio.playCollect(this.combo);
        bp.z -= 210;
        bp.x = (Math.floor(this.rng() * 3) - 1) * (this.halfTrack * 0.56);
      } else if (bp.z > 18) {
        bp.z -= 210;
        bp.x = (Math.floor(this.rng() * 3) - 1) * (this.halfTrack * 0.56);
      }
      bp.entity.setLocalPosition(bp.x, 0.04, bp.z);
    }

    // Update highway traffic + Near-Miss Slipstream Combos
    for (const t of this.traffic) {
      t.z += (this.speed - t.speed) * dt;
      t.root.setLocalPosition(t.x, 0.05, t.z);

      const dx = Math.abs(this.px - t.x);
      const dz = Math.abs(t.z);

      if (dz < 3.6 && dx < 1.95 && this.invuln <= 0) {
        this.shields -= 1;
        this.invuln = 1.4;
        this.combo = 1;
        this.speed *= 0.55;
        this.ctx.triggerShake(0.6);
        this.ctx.particles.burst(new pc.Vec3(this.px, 0.9, -1), 18, 12);
        arcadeAudio.playHit();
        t.z = -180;
        if (this.shields <= 0) {
          this.ctx.finishRun('gameover', Math.round(this.score), 'Hypercar Wrecked');
          return;
        }
      } else if (!t.nearMissed && t.z > 1.8 && dx < 3.6) {
        t.nearMissed = true;
        this.combo = Math.min(12, this.combo + 1);
        this.score += 240 * this.combo;
        this.nitro = Math.min(100, this.nitro + 18);
        arcadeAudio.playCollect(this.combo);
      }

      if (t.z > 20) {
        t.z = -175 - this.rng() * 40;
        t.x = (Math.floor(this.rng() * 3) - 1) * (this.halfTrack * 0.56);
        t.nearMissed = false;
      }
    }

    this.score += this.speed * dt * 1.15 * this.combo;

    const cur = this.ctx.camera.getPosition();
    this.ctx.camera.setPosition(damp(cur.x, this.px * 0.65, 8, dt), 3.3, 8.6);
    this.ctx.camera.lookAt(this.px * 0.85, 1.0, -24);
    if (this.ctx.camera.camera) {
      this.ctx.camera.camera.fov = damp(this.ctx.camera.camera.fov, boosting ? 74 : 60, 5, dt);
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.traffic = [];
    this.portals = [];
  }
}

/* ============================================================================
 * 5. PLAYCANVAS LAB CRUCIBLE (laboratory.glb + curiosity-rover + portal + drone)
 * ==========================================================================*/

interface CrucibleFoe {
  root: pc.Entity;
  x: number;
  z: number;
  hp: number;
  speed: number;
}

export class PlayCanvasLabCrucibleEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private heroRoot = new pc.Entity('CrucibleRover');
  private foes: CrucibleFoe[] = [];
  private shots: Array<{ entity: pc.Entity; x: number; z: number; vx: number; vz: number; life: number }> = [];
  private rng = createSeededRandom(77);
  private disposed = false;

  private px = 0;
  private pz = 0;
  private aimAngle = 0;
  private hp = 5;
  private empCd = 0;
  private fireCd = 0;
  private score = 0;
  private kills = 0;
  private wave = 1;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.rng = createSeededRandom(ctx.template.params.seed);
    this.speedMult = ctx.studio.speedScale;

    // Open-top orbital robotics combat arena (clean overhead camera sightlines — zero ceiling clipping!)
    const floor = new pc.Entity('LabDeck');
    floor.addComponent('render', {
      type: 'box',
      material: ctx.pbr.createGroundMaterial('#253042', ctx.studio.accentHex),
    });
    floor.setLocalScale(44, 0.4, 44);
    floor.setLocalPosition(0, -0.2, 0);
    ctx.worldRoot.addChild(floor);

    // Illuminated perimeter arena walls so player & foes stay cleanly framed
    const wallMat = ctx.pbr.createMaterial({ hex: '#1E293B', metalness: 0.72, gloss: 0.68 });
    const railMat = ctx.pbr.createEmissiveMaterial(ctx.studio.accentHex, 1.8);
    const sides: Array<[number, number, number, number]> = [
      [0, -19.5, 40, 1.2],
      [0, 19.5, 40, 1.2],
      [-19.5, 0, 1.2, 40],
      [19.5, 0, 1.2, 40],
    ];
    for (const [wx, wz, sw, sd] of sides) {
      const w = new pc.Entity('ArenaWall');
      w.addComponent('render', { type: 'box', material: wallMat });
      w.setLocalScale(sw, 1.8, sd);
      w.setLocalPosition(wx, 0.9, wz);
      ctx.worldRoot.addChild(w);
      const top = new pc.Entity('WallRail');
      top.addComponent('render', { type: 'box', material: railMat });
      top.setLocalScale(sw, 0.14, sd);
      top.setLocalPosition(wx, 1.86, wz);
      ctx.worldRoot.addChild(top);
    }

    // 4 Dimensional Portal Spawners at arena corners
    const corners: [number, number][] = [
      [-15.5, -15.5],
      [15.5, -15.5],
      [-15.5, 15.5],
      [15.5, 15.5],
    ];
    for (const [cx, cz] of corners) {
      playCanvasVault
        .instantiateGlb(ctx.app, 'pc-portal', {
          targetSize: 5.2,
          position: [cx, 0, cz],
          rotationY: Math.atan2(-cx, -cz),
        })
        .then((res) => {
          if (!this.disposed) ctx.worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    // Industrial PlayCanvas Robot Arms & Jet Turbofan generators framing the perimeter
    const labRigs: Array<{ id: string; size: number; pos: [number, number, number]; rotY?: number; anim?: boolean }> = [
      { id: 'pc-robot-arm', size: 4.8, pos: [-21.5, 0, -10], rotY: 0.85, anim: true },
      { id: 'pc-robot-arm', size: 4.8, pos: [21.5, 0, 10], rotY: -2.2, anim: true },
      { id: 'pc-turbofan', size: 4.6, pos: [21.5, 0.5, -10], rotY: -0.75 },
      { id: 'pc-turbofan', size: 4.6, pos: [-21.5, 0.5, 10], rotY: 2.35 },
    ];
    for (const rig of labRigs) {
      playCanvasVault
        .instantiateGlb(ctx.app, rig.id, {
          targetSize: rig.size,
          position: rig.pos,
          rotationY: rig.rotY ?? 0,
          autoPlayAnim: rig.anim ?? false,
        })
        .then((res) => {
          if (!this.disposed) ctx.worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    // Player Armed Mars Curiosity Rover / Cyber Mech
    ctx.worldRoot.addChild(this.heroRoot);
    const heroId = ctx.template.params.variantStyle % 2 === 0 ? 'pc-curiosity-rover' : 'robot';
    playCanvasVault
      .instantiateGlb(ctx.app, heroId, { targetSize: 3.4, autoPlayAnim: true })
      .then((res) => {
        if (!this.disposed) this.heroRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    this.spawnWave(1);
    this.report();
  }

  private spawnWave(waveNum: number): void {
    for (const f of this.foes) f.root.destroy();
    this.foes = [];

    const count = clamp(5 + waveNum * 2, 6, 14);
    const models = ['pc-drone', 'pc-knight', 'soldier'];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const fx = Math.cos(a) * 16;
      const fz = Math.sin(a) * 16;
      const root = new pc.Entity(`LabFoe_${waveNum}_${i}`);
      root.setLocalPosition(fx, 0, fz);
      this.ctx.worldRoot.addChild(root);

      this.foes.push({
        root,
        x: fx,
        z: fz,
        hp: 2 + Math.floor(waveNum * 0.5),
        speed: 3.8 + this.rng() * 1.8,
      });

      playCanvasVault
        .instantiateGlb(this.ctx.app, models[i % models.length], {
          targetSize: 2.2,
          autoPlayAnim: true,
        })
        .then((res) => {
          if (!this.disposed) root.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }
  }

  public startRun(): void {
    this.px = 0;
    this.pz = 0;
    this.hp = 5;
    this.empCd = 0;
    this.score = 0;
    this.kills = 0;
    this.wave = 1;
    for (const s of this.shots) s.entity.destroy();
    this.shots = [];
    this.spawnWave(1);
    arcadeAudio.playPlaceTower();
    this.report();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
  }

  private report(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.wave,
      health: this.hp,
      maxHealth: 5,
      metricLabel: `Sector ${this.wave}`,
      metricValue: `${this.kills} Scrap`,
      secondaryLabel: 'EMP Blast',
      secondaryValue: this.empCd <= 0 ? 'READY' : `${this.empCd.toFixed(1)}s`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = this.elapsed * 0.3;
      this.ctx.camera.setPosition(Math.sin(a) * 17, 11.5, Math.cos(a) * 17);
      this.ctx.camera.lookAt(0, 1.5, 0);
      return;
    }

    if (phase !== 'playing') return;

    this.px = clamp(this.px + input.moveX * 12 * this.speedMult * dt, -17, 17);
    this.pz = clamp(this.pz - input.moveY * 12 * this.speedMult * dt, -17, 17);
    if (Math.hypot(input.moveX, input.moveY) > 0.15) {
      this.aimAngle = Math.atan2(input.moveX, -input.moveY);
    }

    // Auto-lead nearest foe if aiming neutrally
    if (this.foes.length > 0 && (input.primaryHeld || input.pointerTap)) {
      let nearest = this.foes[0];
      let best = Infinity;
      for (const f of this.foes) {
        const d = Math.hypot(f.x - this.px, f.z - this.pz);
        if (d < best) {
          best = d;
          nearest = f;
        }
      }
      this.aimAngle = Math.atan2(nearest.x - this.px, nearest.z - this.pz);
    }

    this.heroRoot.setLocalPosition(this.px, 0.05, this.pz);
    this.heroRoot.setLocalEulerAngles(0, (this.aimAngle * 180) / Math.PI, 0);

    // Primary dual plasma fire
    this.fireCd = Math.max(0, this.fireCd - dt);
    if ((input.primaryHeld || input.pointerTap) && this.fireCd <= 0) {
      this.fireCd = 0.16;
      const e = new pc.Entity('RoverPlasma');
      e.addComponent('render', {
        type: 'sphere',
        material: this.ctx.pbr.createEmissiveMaterial(this.ctx.studio.accentHex, 2.2),
      });
      e.setLocalScale(0.35, 0.35, 0.35);
      e.setLocalPosition(this.px, 1.4, this.pz);
      this.ctx.worldRoot.addChild(e);
      this.shots.push({
        entity: e,
        x: this.px,
        z: this.pz,
        vx: Math.sin(this.aimAngle) * 44,
        vz: Math.cos(this.aimAngle) * 44,
        life: 1.1,
      });
      arcadeAudio.playShoot();
    }

    // Secondary EMP Shockwave Blast
    this.empCd = Math.max(0, this.empCd - dt);
    if (input.secondaryJustPressed && this.empCd <= 0) {
      this.empCd = 4.5;
      this.ctx.triggerShake(0.5);
      this.ctx.particles.burst(new pc.Vec3(this.px, 1.2, this.pz), 26, 16);
      arcadeAudio.playPlaceTower();
      for (let i = this.foes.length - 1; i >= 0; i--) {
        const f = this.foes[i];
        const dx = f.x - this.px;
        const dz = f.z - this.pz;
        const d = Math.hypot(dx, dz) || 1;
        if (d < 10.5) {
          f.hp -= 2;
          f.x = clamp(f.x + (dx / d) * 5, -18, 18);
          f.z = clamp(f.z + (dz / d) * 5, -18, 18);
          if (f.hp <= 0) {
            f.root.destroy();
            this.foes.splice(i, 1);
            this.kills += 1;
            this.score += 240;
          }
        }
      }
    }

    // Update shots
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.life -= dt;
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.entity.setLocalPosition(s.x, 1.4, s.z);
      let rem = s.life <= 0;
      if (!rem) {
        for (let fi = this.foes.length - 1; fi >= 0; fi--) {
          const f = this.foes[fi];
          if (Math.hypot(s.x - f.x, s.z - f.z) < 1.65) {
            f.hp -= 1;
            this.ctx.particles.burst(new pc.Vec3(s.x, 1.2, s.z), 7, 7);
            rem = true;
            if (f.hp <= 0) {
              f.root.destroy();
              this.foes.splice(fi, 1);
              this.kills += 1;
              this.score += 220 * this.wave;
              arcadeAudio.playCollect(this.wave);
            } else {
              arcadeAudio.playHit();
            }
            break;
          }
        }
      }
      if (rem) {
        s.entity.destroy();
        this.shots.splice(i, 1);
      }
    }

    // Update foes chasing rover
    for (const f of this.foes) {
      const dx = this.px - f.x;
      const dz = this.pz - f.z;
      const d = Math.hypot(dx, dz) || 1;
      f.x += (dx / d) * f.speed * dt;
      f.z += (dz / d) * f.speed * dt;
      f.root.setLocalPosition(f.x, 0.05, f.z);
      f.root.setLocalEulerAngles(0, (Math.atan2(dx, dz) * 180) / Math.PI, 0);

      if (d < 1.85) {
        this.hp -= 1;
        this.ctx.triggerShake(0.48);
        arcadeAudio.playHit();
        f.x = -f.x * 0.9;
        f.z = -f.z * 0.9;
        if (this.hp <= 0) {
          this.ctx.finishRun('gameover', Math.round(this.score), `Sector ${this.wave} · ${this.kills} Hostiles`);
          return;
        }
      }
    }

    if (this.foes.length === 0) {
      this.wave += 1;
      this.score += 800;
      this.hp = Math.min(5, this.hp + 1);
      this.spawnWave(this.wave);
      arcadeAudio.playVictory();
    }

    const cur = this.ctx.camera.getPosition();
    this.ctx.camera.setPosition(damp(cur.x, this.px * 0.65, 5, dt), 15.5, damp(cur.z, this.pz + 15.5, 5, dt));
    this.ctx.camera.lookAt(this.px * 0.75, 1.0, this.pz);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const f of this.foes) f.root.destroy();
    for (const s of this.shots) s.entity.destroy();
    this.foes = [];
    this.shots = [];
  }
}

/* ============================================================================
 * 6. PLAYCANVAS CASTLE SIEGE (terrain + catapult + knight + house + dragon)
 * ==========================================================================*/

interface SiegeRaider {
  root: pc.Entity;
  x: number;
  z: number;
  hp: number;
  speed: number;
  isBoss: boolean;
}

interface SiegeBoulder {
  entity: pc.Entity;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

export class PlayCanvasCastleSiegeEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private reticle = new pc.Entity('ArtilleryReticle');
  private raiders: SiegeRaider[] = [];
  private boulders: SiegeBoulder[] = [];
  private turrets: Array<{ x: number; z: number; cd: number }> = [];
  private rng = createSeededRandom(91);
  private disposed = false;

  private aimX = 0;
  private aimZ = -8;
  private keepHp = 5;
  private fireCd = 0;
  private gold = 120;
  private score = 0;
  private wave = 1;
  private defeated = 0;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.rng = createSeededRandom(ctx.template.params.seed);

    const ground = new pc.Entity('SiegeGround');
    ground.addComponent('render', {
      type: 'box',
      material: ctx.pbr.createGroundMaterial('#2F5238', '#D97706'),
    });
    ground.setLocalScale(96, 0.4, 96);
    ground.setLocalPosition(0, -0.22, -8);
    ctx.worldRoot.addChild(ground);

    // Stone cobblestone approach road leading straight to the fortress gates
    const road = new pc.Entity('CitadelRoad');
    road.addComponent('render', {
      type: 'box',
      material: ctx.pbr.createMaterial({ hex: '#475569', metalness: 0.12, gloss: 0.35 }),
    });
    road.setLocalScale(9.5, 0.08, 42);
    road.setLocalPosition(0, 0.02, -8);
    ctx.worldRoot.addChild(road);

    // Scenic PlayCanvas Highland Terrain peaks framing the valley background (never burying knights)
    playCanvasVault
      .instantiateGlb(ctx.app, 'pc-terrain', { targetSize: 115, position: [0, -1.2, -62] })
      .then((res) => {
        if (!this.disposed) ctx.worldRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    playCanvasVault
      .instantiateGlb(ctx.app, 'pc-house', { targetSize: 11.5, position: [0, 0, 14] })
      .then((res) => {
        if (!this.disposed) ctx.worldRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    playCanvasVault
      .instantiateGlb(ctx.app, 'pc-catapult', {
        targetSize: 5.5,
        position: [-4.5, 0, 9.5],
        rotationY: Math.PI,
      })
      .then((res) => {
        if (!this.disposed) ctx.worldRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    playCanvasVault
      .instantiateGlb(ctx.app, 'pc-statue', { targetSize: 4.5, position: [5.5, 0, 10] })
      .then((res) => {
        if (!this.disposed) ctx.worldRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    // Glowing siege target reticle
    this.reticle.addComponent('render', {
      type: 'torus',
      material: ctx.pbr.createEmissiveMaterial(ctx.studio.accentHex, 2.0),
    });
    this.reticle.setLocalScale(2.8, 2.8, 2.8);
    this.reticle.setLocalPosition(0, 0.25, -8);
    ctx.worldRoot.addChild(this.reticle);

    this.spawnWave(1);
    this.report();
  }

  private spawnWave(waveNum: number): void {
    for (const r of this.raiders) r.root.destroy();
    this.raiders = [];

    const count = 5 + waveNum * 2;
    for (let i = 0; i < count; i++) {
      const isBoss = i === 0 && waveNum >= 2;
      const rx = (this.rng() - 0.5) * 24;
      const rz = -26 - i * 4.5;
      const root = new pc.Entity(`Raider_${waveNum}_${i}`);
      root.setLocalPosition(rx, isBoss ? 2.2 : 0, rz);
      this.ctx.worldRoot.addChild(root);

      this.raiders.push({
        root,
        x: rx,
        z: rz,
        hp: isBoss ? 8 + waveNum * 2 : 2 + Math.floor(waveNum * 0.4),
        speed: isBoss ? 2.8 : 3.4 + this.rng() * 1.4,
        isBoss,
      });

      playCanvasVault
        .instantiateGlb(this.ctx.app, isBoss ? 'dragon' : 'pc-knight', {
          targetSize: isBoss ? 5.5 : 2.5,
          autoPlayAnim: true,
        })
        .then((res) => {
          if (!this.disposed) root.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }
  }

  private launchBoulder(tx: number, tz: number): void {
    const sx = -4.5;
    const sy = 2.6;
    const sz = 9.5;
    const flightTime = 0.68;
    const g = 28;
    const vx = (tx - sx) / flightTime;
    const vz = (tz - sz) / flightTime;
    const vy = (0.3 - sy + 0.5 * g * flightTime * flightTime) / flightTime;

    const e = new pc.Entity('SiegeBoulder');
    e.addComponent('render', {
      type: 'sphere',
      material: this.ctx.pbr.createEmissiveMaterial('#F97316', 2.2),
    });
    e.setLocalScale(0.95, 0.95, 0.95);
    e.setLocalPosition(sx, sy, sz);
    this.ctx.worldRoot.addChild(e);

    this.boulders.push({ entity: e, x: sx, y: sy, z: sz, vx, vy, vz });
    arcadeAudio.playShoot();
  }

  public startRun(): void {
    this.aimX = 0;
    this.aimZ = -8;
    this.keepHp = 5;
    this.gold = 120;
    this.score = 0;
    this.wave = 1;
    this.defeated = 0;
    this.turrets = [];
    for (const b of this.boulders) b.entity.destroy();
    this.boulders = [];
    this.spawnWave(1);
    arcadeAudio.playPlaceTower();
    this.report();
  }

  public applyStudio(_config: StudioConfig): void {}

  private report(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.wave,
      health: this.keepHp,
      maxHealth: 5,
      metricLabel: `Siege ${this.wave}`,
      metricValue: `${this.defeated} Halted`,
      secondaryLabel: 'Gold',
      secondaryValue: `${this.gold}g · ${this.turrets.length} Towers`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = this.elapsed * 0.25;
      this.ctx.camera.setPosition(Math.sin(a) * 24, 15, 16 + Math.cos(a) * 10);
      this.ctx.camera.lookAt(0, 1.5, -4);
      return;
    }

    if (phase !== 'playing') return;

    this.aimX = clamp(this.aimX + input.moveX * 20 * dt, -18, 18);
    this.aimZ = clamp(this.aimZ - input.moveY * 20 * dt, -26, 6);
    this.reticle.setLocalPosition(this.aimX, 0.25, this.aimZ);
    this.reticle.setLocalEulerAngles(0, this.elapsed * 90, 0);

    this.fireCd = Math.max(0, this.fireCd - dt);
    if ((input.primaryHeld || input.pointerTap) && this.fireCd <= 0) {
      this.fireCd = 0.45;
      this.launchBoulder(this.aimX, this.aimZ);
    }

    // Secondary deploys a flanking autonomous Catapult Turret for 80 gold
    if (input.secondaryJustPressed && this.gold >= 80 && this.turrets.length < 4) {
      this.gold -= 80;
      const tx = this.aimX;
      const tz = clamp(this.aimZ, -4, 8);
      this.turrets.push({ x: tx, z: tz, cd: 0.4 });
      playCanvasVault
        .instantiateGlb(this.ctx.app, 'pc-catapult', {
          targetSize: 3.6,
          position: [tx, 0, tz],
          rotationY: Math.PI,
        })
        .then((res) => {
          if (!this.disposed) this.ctx.worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
      arcadeAudio.playPlaceTower();
    }

    // Deployed turrets auto-fire at closest raider
    for (const t of this.turrets) {
      t.cd -= dt;
      if (t.cd <= 0 && this.raiders.length > 0) {
        t.cd = 1.6;
        const target = this.raiders[0];
        this.launchBoulder(target.x, target.z);
      }
    }

    // Update parabolic boulders & splash explosions
    for (let i = this.boulders.length - 1; i >= 0; i--) {
      const b = this.boulders[i];
      b.vy -= 28 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.entity.setLocalPosition(b.x, b.y, b.z);

      if (b.y <= 0.35) {
        this.ctx.particles.burst(new pc.Vec3(b.x, 0.6, b.z), 16, 12);
        this.ctx.triggerShake(0.24);
        for (let ri = this.raiders.length - 1; ri >= 0; ri--) {
          const r = this.raiders[ri];
          if (Math.hypot(r.x - b.x, r.z - b.z) < 4.8) {
            r.hp -= 2;
            if (r.hp <= 0) {
              r.root.destroy();
              this.raiders.splice(ri, 1);
              this.defeated += 1;
              this.gold += r.isBoss ? 80 : 25;
              this.score += (r.isBoss ? 900 : 220) * this.wave;
              arcadeAudio.playCollect(this.wave);
            }
          }
        }
        b.entity.destroy();
        this.boulders.splice(i, 1);
      }
    }

    // Advance marching knights & boss dragons toward Keep
    for (let i = this.raiders.length - 1; i >= 0; i--) {
      const r = this.raiders[i];
      const dx = 0 - r.x;
      const dz = 11 - r.z;
      const d = Math.hypot(dx, dz) || 1;
      r.x += (dx / d) * r.speed * dt;
      r.z += (dz / d) * r.speed * dt;
      r.root.setLocalPosition(r.x, r.isBoss ? 2.4 + Math.sin(this.elapsed * 3) * 0.5 : 0.05, r.z);

      if (r.z > 9.5) {
        r.root.destroy();
        this.raiders.splice(i, 1);
        this.keepHp -= 1;
        this.ctx.triggerShake(0.5);
        arcadeAudio.playHit();
        if (this.keepHp <= 0) {
          this.ctx.finishRun('gameover', Math.round(this.score), `Keep Fallen · Wave ${this.wave}`);
          return;
        }
      }
    }

    if (this.raiders.length === 0) {
      this.wave += 1;
      this.score += 900;
      this.gold += 60;
      this.spawnWave(this.wave);
      arcadeAudio.playVictory();
    }

    this.ctx.camera.setPosition(this.aimX * 0.3, 18, 22);
    this.ctx.camera.lookAt(this.aimX * 0.4, 1.0, -5);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const r of this.raiders) r.root.destroy();
    for (const b of this.boulders) b.entity.destroy();
    this.raiders = [];
    this.boulders = [];
  }
}

/* ============================================================================
 * 7. PLAYCANVAS CONCOURS SHOWROOM (car-showroom.glb + 8 Live Switchable Heroes)
 * ==========================================================================*/

const CONCOURS_HEROES: Array<{ id: string; name: string; size: number; note: string }> = [
  { id: 'ferrari', name: 'Ferrari 458 Italia', size: 4.9, note: 'Clearcoat Automotive PBR · PlayCanvas Showroom IBL' },
  { id: 'pc-jet-fighter', name: 'PlayCanvas Jet Fighter', size: 6.0, note: 'Official PlayCanvas Studio Aircraft · Swept Wings' },
  { id: 'pc-turbofan', name: 'Cutaway Jet Turbofan', size: 4.4, note: 'PlayCanvas Mechanical Cutaway Propulsion Engine' },
  { id: 'pc-robot-arm', name: 'Articulated Industrial Arm', size: 4.1, note: 'PlayCanvas 6-Axis Factory Robotics Showcase' },
  { id: 'pc-splat-biker', name: '3D Gaussian Splat Biker', size: 3.4, note: 'Real PlayCanvas 3D Gaussian Splatting (.compressed.ply) + Radial Wave Shader' },
  { id: 'pc-splat-guitar', name: '3D Gaussian Splat Guitar', size: 2.9, note: 'Photorealistic 3D Gaussian Splatting Capture · Live SH Harmonics' },
  { id: 'pc-bitmoji', name: 'PlayCanvas Animated Avatar', size: 2.7, note: 'Multi-Clip PlayCanvas AnimStateGraph Character (Idle / Run / Flip / Dance)' },
  { id: 'pc-stanford-dragon', name: 'Draco Stanford Dragon', size: 3.5, note: 'Draco WASM Compressed High-Poly PlayCanvas Studio Sculpture' },
  { id: 'pc-vr-controller', name: 'PlayCanvas WebXR Controller', size: 2.2, note: 'Official PlayCanvas 6DoF WebXR Motion Controller Model' },
  { id: 'pc-curiosity-rover', name: 'Mars Curiosity Rover', size: 4.0, note: 'Official PlayCanvas NASA Rover · Six-Wheel Bogie' },
  { id: 'pc-knight', name: 'PlayCanvas Armored Knight', size: 3.1, note: 'Full Plate PBR Armor · PlayCanvas Official Model' },
  { id: 'pc-stealth-frigate', name: 'Stealth Capital Frigate', size: 6.4, note: 'Faceted PlayCanvas Warship · Metallic Specular' },
  { id: 'pc-experimental-fighter', name: 'Experimental Starfighter', size: 6.0, note: 'Forward-Swept PlayCanvas Aerospace Prototype' },
  { id: 'car-concept', name: 'Concept Hypercar GT', size: 4.9, note: 'Khronos Multi-Layer Paint Hypercar Concept' },
  { id: 'dragon', name: 'Crystal Attenuation Dragon', size: 3.8, note: 'Volumetric Glass Sculpture · Press Primary to Swap' },
  { id: 'lee-perry-smith', name: 'Photogrammetry Bust Study', size: 2.9, note: 'High-Resolution Subsurface Portrait Scan' },
];

export class PlayCanvasShowroomConcoursEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private turntable = new pc.Entity('ConcoursTurntable');
  private activeHero: pc.Entity | null = null;
  private heroIdx = 0;
  private orbitTheta = 0.6;
  private orbitPhi = 0.28;
  private orbitDist = 8.4;
  private spinSpeed = 18;
  private score = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private disposed = false;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.heroIdx = ctx.template.params.variantStyle % CONCOURS_HEROES.length;

    // Load PlayCanvas's REAL Architectural Automotive Showroom GLB!
    const roomId = ctx.template.params.variantStyle % 3 === 2 ? 'pc-vr-gallery' : 'pc-car-showroom';
    playCanvasVault
      .instantiateGlb(ctx.app, roomId, { targetSize: 32, position: [0, -0.05, 0] })
      .then((res) => {
        if (!this.disposed) ctx.worldRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    // Curated Perimeter Material & Sculpture Gallery Plinths
    const galleryExhibits: Array<{ id: string; size: number }> = [
      { id: 'carbon-fibre', size: 1.45 },
      { id: 'clearcoat-paint', size: 1.45 },
      { id: 'sunglasses', size: 1.35 },
      { id: 'corset', size: 1.55 },
      { id: 'abalone', size: 1.4 },
      { id: 'iridescent-dish', size: 1.4 },
      { id: 'iridescent-dish-alt', size: 1.4 },
      { id: 'iridescence-suzanne', size: 1.45 },
      { id: 'ao-sculpture', size: 1.65 },
      { id: 'royal-chair', size: 1.85 },
      { id: 'punctual-lamp', size: 1.8 },
      { id: 'candle-holder', size: 1.35 },
      { id: 'pc-stained-glass-lamp', size: 1.65 },
      { id: 'pc-cube', size: 1.25 },
    ];
    const pedMat = ctx.pbr.createMaterial({
      hex: '#19202D',
      metalness: 0.6,
      gloss: 0.72,
    });
    galleryExhibits.forEach((ex, i) => {
      const a = (i / galleryExhibits.length) * Math.PI * 2;
      const gx = Math.cos(a) * 11.2;
      const gz = Math.sin(a) * 11.2;

      const ped = new pc.Entity(`GalleryPedestal_${ex.id}`);
      ped.addComponent('render', { type: 'cylinder', material: pedMat });
      ped.setLocalScale(1.6, 0.9, 1.6);
      ped.setLocalPosition(gx, 0.45, gz);
      ctx.worldRoot.addChild(ped);

      playCanvasVault
        .instantiateGlb(ctx.app, ex.id, {
          targetSize: ex.size,
          position: [gx, 0.92, gz],
          rotationY: Math.atan2(-gx, -gz),
        })
        .then((res) => {
          if (!this.disposed) ctx.worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    });

    // Illuminated obsidian turntable plinth
    const plinth = new pc.Entity('Plinth');
    plinth.addComponent('render', {
      type: 'cylinder',
      material: ctx.pbr.createMaterial({
        hex: '#141923',
        metalness: 0.72,
        gloss: 0.76,
        clearcoat: 0.8,
      }),
    });
    plinth.setLocalScale(7.6, 0.24, 7.6);
    plinth.setLocalPosition(0, 0.12, 0);
    this.turntable.addChild(plinth);

    const ring = new pc.Entity('PlinthAccent');
    ring.addComponent('render', {
      type: 'torus',
      material: ctx.pbr.createEmissiveMaterial(ctx.studio.accentHex, 1.4),
    });
    ring.setLocalScale(7.8, 7.8, 7.8);
    ring.setLocalPosition(0, 0.24, 0);
    this.turntable.addChild(ring);

    ctx.worldRoot.addChild(this.turntable);
    this.loadHero(this.heroIdx);
  }

  private loadHero(idx: number): void {
    if (this.activeHero) {
      this.activeHero.destroy();
      this.activeHero = null;
    }
    const spec = CONCOURS_HEROES[idx % CONCOURS_HEROES.length];
    playCanvasVault
      .instantiateGlb(this.ctx.app, spec.id, {
        targetSize: spec.size,
        position: [0, 0.25, 0],
        autoPlayAnim: 'Win',
        revealEffect: true,
      })
      .then((res) => {
        if (this.disposed) {
          res.root.destroy();
          return;
        }
        this.activeHero = res.root;
        this.turntable.addChild(res.root);
      })
      .catch(() => {});
    this.report();
  }

  public startRun(): void {
    this.score = 0;
    arcadeAudio.playPlaceTower();
    this.report();
  }

  public applyStudio(_config: StudioConfig): void {}

  private report(): void {
    const spec = CONCOURS_HEROES[this.heroIdx];
    this.ctx.reportHud({
      score: this.score,
      combo: this.heroIdx + 1,
      health: this.heroIdx + 1,
      maxHealth: CONCOURS_HEROES.length,
      metricLabel: 'Exhibit',
      metricValue: `${this.heroIdx + 1}/${CONCOURS_HEROES.length}`,
      secondaryLabel: 'Model',
      secondaryValue: spec.name,
      interactiveTip: `${spec.name} — ${spec.note} · Drag to orbit · Press Space / Click to cycle models`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    this.turntable.rotateLocal(0, this.spinSpeed * dt, 0);

    if (phase === 'title') {
      this.orbitTheta += dt * 0.3;
    } else if (phase === 'playing') {
      this.orbitTheta -= (input.moveX * 1.9 + input.aimX * 1.2) * dt;
      this.orbitPhi = clamp(this.orbitPhi + (input.moveY * 1.1 + input.aimY * 0.8) * dt, 0.12, 1.05);
      if (input.primaryJustPressed || input.pointerTap) {
        this.heroIdx = (this.heroIdx + 1) % CONCOURS_HEROES.length;
        this.score += 200;
        arcadeAudio.playCollect(this.heroIdx + 1);
        this.loadHero(this.heroIdx);
      }
      this.spinSpeed = input.secondaryHeld ? 62 : 18;
    }

    const cx = Math.sin(this.orbitTheta) * this.orbitDist * Math.cos(this.orbitPhi);
    const cy = 1.6 + Math.sin(this.orbitPhi) * this.orbitDist;
    const cz = Math.cos(this.orbitTheta) * this.orbitDist * Math.cos(this.orbitPhi);
    this.ctx.camera.setPosition(cx, cy, cz);
    this.ctx.camera.lookAt(0, 1.4, 0);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.2) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.activeHero?.destroy();
    this.activeHero = null;
  }
}
