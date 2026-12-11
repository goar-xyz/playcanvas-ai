import * as pc from 'playcanvas';
import type { GamePhase, StudioConfig, UnifiedInputState } from '../../types/game';
import { clamp, createSeededRandom, damp, type EngineContext, type PlayableEngineModule } from '../engineTypes';
import { arcadeAudio } from '../audio';
import { playCanvasVault } from '../playcanvasAssetVault';
import { hexToColor } from '../pbrFactory';

/* ============================================================================
 * 1. HTMLZ TACTICAL WAREHOUSE OPS (01_Tactical_FPS_Warehouse)
 *    m4_carbine.glb + tactical_soldier_rig.glb + warehouse_building.glb
 *    + shipping_container.glb + concrete_barrier.glb + burnt_flatbed_truck.glb
 * ==========================================================================*/

interface WarehouseEnemy {
  root: pc.Entity;
  x: number;
  z: number;
  vx: number;
  hp: number;
  maxHp: number;
  fireCd: number;
  alive: boolean;
}

interface WarehouseBolt {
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

export class HtmlzTacticalWarehouseEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private enemies: WarehouseEnemy[] = [];
  private bolts: WarehouseBolt[] = [];
  private weaponRoot: pc.Entity | null = null;
  private fallbackGunParts: pc.Entity[] = [];
  private muzzleFlash: pc.Entity | null = null;
  private muzzleLight: pc.Entity | null = null;
  private coverBoxes: Array<{ x: number; z: number; hw: number; hd: number }> = [];
  private rng = createSeededRandom(101);
  private disposed = false;

  private px = 0;
  private pz = 15;
  private yaw = 0;
  private pitch = 0;
  private hp = 100;
  private ammo = 30;
  private reloadTimer = 0;
  private fireCd = 0;
  private recoil = 0;
  private wave = 1;
  private kills = 0;
  private combo = 1;
  private score = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.rng = createSeededRandom(ctx.template.params.seed);
    this.speedMult = ctx.studio.speedScale;

    // Industrial warehouse concrete tarmac textured with HTMLZ concrete albedo
    const floorMat = ctx.pbr.createGroundMaterial('#3A4352', ctx.studio.accentHex);
    const floor = new pc.Entity('WarehouseConcreteFloor');
    floor.addComponent('render', { type: 'box', material: floorMat, receiveShadows: true });
    floor.setLocalScale(76, 0.4, 76);
    floor.setLocalPosition(0, -0.2, 0);
    ctx.worldRoot.addChild(floor);

    void playCanvasVault
      .loadStandardTexture(ctx.app, '/htmlz-assets/06_Textures_Skyboxes/tactical_fps_concrete.png', true)
      .then((tex) => {
        if (this.disposed) return;
        floorMat.diffuse.set(0.88, 0.9, 0.94);
        floorMat.diffuseMap = tex;
        floorMat.diffuseMapTiling.set(14, 14);
        floorMat.update();
      })
      .catch(() => {});

    // Real HTMLZ warehouse backdrop & perimeter containers/truck
    const staticProps: Array<{ path: string; size: number; pos: [number, number, number]; rotY: number }> = [
      { path: '/htmlz-assets/04_Environments_Buildings/warehouse_building.glb', size: 42, pos: [0, 0, -28], rotY: 0 },
      { path: '/htmlz-assets/04_Environments_Buildings/shipping_container.glb', size: 8.5, pos: [-15, 0, -6], rotY: 0.25 },
      { path: '/htmlz-assets/04_Environments_Buildings/shipping_container.glb', size: 8.5, pos: [15.5, 0, -9], rotY: -0.32 },
      { path: '/htmlz-assets/04_Environments_Buildings/guard_shack.glb', size: 4.8, pos: [-19, 0, 11], rotY: 0.6 },
      { path: '/htmlz-assets/02_Vehicles/burnt_flatbed_truck.glb', size: 7.4, pos: [16, 0, 8], rotY: -0.78 },
      { path: '/htmlz-assets/02_Vehicles/warehouse_forklift.glb', size: 3.4, pos: [-9, 0, -14], rotY: 0.9 },
      { path: '/htmlz-assets/05_Props_Creatures/rusty_barrel.glb', size: 1.35, pos: [-4.5, 0, -3], rotY: 0 },
      { path: '/htmlz-assets/05_Props_Creatures/rusty_barrel.glb', size: 1.35, pos: [5.2, 0, -8], rotY: 1.1 },
    ];
    for (const p of staticProps) {
      playCanvasVault
        .instantiateGlb(ctx.app, p.path, {
          targetSize: p.size,
          position: p.pos,
          rotationY: p.rotY,
          castShadows: true,
          receiveShadows: true,
        })
        .then((res) => {
          if (!this.disposed) ctx.worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    // Tactical cover lanes with real collision + HTMLZ concrete barriers & wooden crates
    this.coverBoxes = [
      { x: -6.5, z: 6.5, hw: 1.8, hd: 0.75 },
      { x: 6.5, z: 6.5, hw: 1.8, hd: 0.75 },
      { x: 0, z: 0.5, hw: 2.1, hd: 0.85 },
      { x: -8.5, z: -7.0, hw: 1.5, hd: 1.5 },
      { x: 8.5, z: -7.0, hw: 1.5, hd: 1.5 },
    ];
    this.coverBoxes.forEach((c, idx) => {
      const propPath =
        idx < 3
          ? '/htmlz-assets/05_Props_Creatures/concrete_barrier.glb'
          : '/htmlz-assets/05_Props_Creatures/wooden_crate.glb';
      playCanvasVault
        .instantiateGlb(ctx.app, propPath, {
          targetSize: idx < 3 ? c.hw * 2.1 : 2.3,
          position: [c.x, 0, c.z],
          castShadows: true,
          receiveShadows: true,
        })
        .then((res) => {
          if (!this.disposed) ctx.worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {
          if (this.disposed) return;
          const b = new pc.Entity('CoverFallback');
          b.addComponent('render', {
            type: 'box',
            material: ctx.pbr.createMaterial({ hex: '#475569', metalness: 0.25, gloss: 0.45 }),
          });
          b.setLocalScale(c.hw * 2, 1.35, c.hd * 2);
          b.setLocalPosition(c.x, 0.675, c.z);
          ctx.worldRoot.addChild(b);
        });
    });

    // First-Person Viewmodel powered by real HTMLZ m4_carbine.glb
    const wRoot = new pc.Entity('HtmlzM4Viewmodel');
    wRoot.setLocalPosition(0.28, -0.24, -0.52);
    ctx.camera.addChild(wRoot);
    this.weaponRoot = wRoot;

    // Lightweight instant fallback gun while M4 Carbine streams
    const fallbackGun = new pc.Entity('M4Fallback');
    fallbackGun.addComponent('render', {
      type: 'box',
      material: ctx.pbr.createMaterial({ hex: '#1E293B', metalness: 0.8, gloss: 0.72 }),
    });
    fallbackGun.setLocalScale(0.08, 0.11, 0.56);
    wRoot.addChild(fallbackGun);
    this.fallbackGunParts = [fallbackGun];

    playCanvasVault
      .instantiateGlb(ctx.app, '/htmlz-assets/03_Weapons/m4_carbine.glb', {
        targetSize: 0.82,
        castShadows: false,
        receiveShadows: false,
        groundAtZero: false,
      })
      .then((res) => {
        if (this.disposed || !this.weaponRoot) {
          res.root.destroy();
          return;
        }
        res.root.setLocalEulerAngles(0, 180, 0);
        res.root.setLocalPosition(0, -0.02, -0.05);
        this.weaponRoot.addChild(res.root);
        for (const p of this.fallbackGunParts) p.enabled = false;
      })
      .catch(() => {});

    const flash = new pc.Entity('MuzzleFlash');
    flash.addComponent('render', {
      type: 'cone',
      material: ctx.pbr.createEmissiveMaterial('#FDE047', 3.5),
    });
    flash.setLocalScale(0.09, 0.24, 0.09);
    flash.setLocalEulerAngles(-90, 0, 0);
    flash.setLocalPosition(0, 0.03, -0.52);
    flash.enabled = false;
    wRoot.addChild(flash);
    this.muzzleFlash = flash;

    const mLight = new pc.Entity('MuzzleLight');
    mLight.addComponent('light', { type: 'point', color: hexToColor('#FDE047'), intensity: 0, range: 14 });
    mLight.setLocalPosition(0, 0.04, -0.52);
    wRoot.addChild(mLight);
    this.muzzleLight = mLight;

    this.spawnWave(1);
    this.report();
  }

  private spawnWave(waveNum: number): void {
    for (const e of this.enemies) e.root.destroy();
    this.enemies = [];

    const count = clamp(4 + waveNum, 5, 10);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 1.5 - Math.PI * 0.75;
      const radius = 14 + (i % 3) * 4.5;
      const ex = clamp(Math.sin(angle) * radius, -17, 17);
      const ez = clamp(-Math.cos(angle) * radius - 3, -20, 4);

      const root = new pc.Entity(`WarehouseTrooper_${waveNum}_${i}`);
      root.setLocalPosition(ex, 0, ez);
      this.ctx.worldRoot.addChild(root);

      const enemy: WarehouseEnemy = {
        root,
        x: ex,
        z: ez,
        vx: (i % 2 === 0 ? 1 : -1) * (2.6 + waveNum * 0.25),
        hp: 3 + Math.floor(waveNum * 0.5),
        maxHp: 3 + Math.floor(waveNum * 0.5),
        fireCd: 1.2 + this.rng() * 1.5,
        alive: true,
      };
      this.enemies.push(enemy);

      const soldierPath =
        i % 3 === 0
          ? '/htmlz-assets/01_Characters/cinder_ops_enemy_character.glb'
          : '/htmlz-assets/01_Characters/tactical_soldier_rig.glb';

      playCanvasVault
        .instantiateGlb(this.ctx.app, soldierPath, {
          targetSize: 2.05,
          autoPlayAnim: true,
          castShadows: true,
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
    const bolt = new pc.Entity('TracerBolt');
    bolt.addComponent('render', {
      type: 'sphere',
      material: this.ctx.pbr.createEmissiveMaterial(fromPlayer ? '#FACC15' : '#FB7185', 3.4),
    });
    bolt.setLocalScale(fromPlayer ? 0.14 : 0.2, fromPlayer ? 0.14 : 0.2, fromPlayer ? 0.42 : 0.34);
    bolt.setLocalPosition(ox, oy, oz);
    this.ctx.worldRoot.addChild(bolt);
    const speed = fromPlayer ? 64 : 21;
    this.bolts.push({
      entity: bolt,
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
    this.pz = 15;
    this.yaw = 0;
    this.pitch = 0;
    this.hp = 100;
    this.ammo = 30;
    this.reloadTimer = 0;
    this.fireCd = 0;
    this.wave = 1;
    this.kills = 0;
    this.combo = 1;
    this.score = 0;
    for (const b of this.bolts) b.entity.destroy();
    this.bolts = [];
    this.spawnWave(1);
    this.report();
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    if (phase !== 'playing') {
      const t = this.elapsed * 0.25;
      this.ctx.camera.setPosition(Math.sin(t) * 18, 5.2, Math.cos(t) * 18 + 2);
      this.ctx.camera.lookAt(0, 1.8, -6);
      if (this.weaponRoot) this.weaponRoot.enabled = false;
      return;
    }

    if (this.weaponRoot) this.weaponRoot.enabled = true;
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.recoil = Math.max(0, this.recoil - dt * 6);
    if (this.muzzleFlash) this.muzzleFlash.enabled = this.recoil > 0.32;
    if (this.muzzleLight?.light) this.muzzleLight.light.intensity = this.recoil > 0.22 ? 4.8 : 0;

    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.ammo = 30;
        arcadeAudio.playCollect();
      }
    }

    this.yaw -= input.aimX * 2.1;
    this.pitch = clamp(this.pitch - input.aimY * 1.4, -0.58, 0.58);

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const moveSpd = 9.8 * this.speedMult;
    const strafe = input.moveX;
    const fwd = input.moveY;
    let nx = clamp(this.px + (cosY * strafe - sinY * fwd) * moveSpd * dt, -19, 19);
    let nz = clamp(this.pz + (-sinY * strafe - cosY * fwd) * moveSpd * dt, -18, 19);

    for (const c of this.coverBoxes) {
      const dx = nx - c.x;
      const dz = nz - c.z;
      const ox = c.hw + 0.65 - Math.abs(dx);
      const oz = c.hd + 0.65 - Math.abs(dz);
      if (ox > 0 && oz > 0) {
        if (ox < oz) nx += dx >= 0 ? ox : -ox;
        else nz += dz >= 0 ? oz : -oz;
      }
    }
    this.px = nx;
    this.pz = nz;

    const bob = (Math.abs(strafe) + Math.abs(fwd) > 0.1 ? Math.sin(this.elapsed * 11) * 0.04 : 0);
    this.ctx.camera.setPosition(this.px, 1.72 + bob, this.pz);
    this.ctx.camera.setEulerAngles((this.pitch * 180) / Math.PI, (this.yaw * 180) / Math.PI, 0);

    if (this.weaponRoot) {
      this.weaponRoot.setLocalPosition(0.28, -0.24 - this.recoil * 0.025 + bob * 0.4, -0.52 + this.recoil * 0.075);
      this.weaponRoot.setLocalEulerAngles(this.recoil * 7.5, 0, 0);
    }

    if (input.secondaryJustPressed && this.ammo < 30 && this.reloadTimer <= 0) {
      this.reloadTimer = 1.0;
    }

    if ((input.primaryHeld || input.primaryJustPressed) && this.fireCd <= 0 && this.reloadTimer <= 0) {
      if (this.ammo > 0) {
        this.ammo -= 1;
        this.fireCd = 0.125;
        this.recoil = 0.65;
        arcadeAudio.playShoot();
        const f = this.ctx.camera.forward;
        this.fireBolt(this.px + f.x * 0.8, 1.66 + f.y * 0.6, this.pz + f.z * 0.8, f.x, f.y, f.z, true);
        if (this.ammo === 0) this.reloadTimer = 1.15;
      }
    }

    // Enemies strafe, look at player, and return fire
    let aliveCount = 0;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      aliveCount++;
      e.x += e.vx * dt;
      if (e.x > 16.5 || e.x < -16.5) e.vx *= -1;
      e.root.setLocalPosition(e.x, 0, e.z);
      const ang = Math.atan2(this.px - e.x, this.pz - e.z);
      e.root.setLocalEulerAngles(0, (ang * 180) / Math.PI, 0);

      e.fireCd -= dt;
      if (e.fireCd <= 0) {
        e.fireCd = clamp(2.1 - this.wave * 0.1, 0.85, 2.2) + this.rng() * 0.8;
        const dx = this.px - e.x;
        const dy = 1.5 - 1.35;
        const dz = this.pz - e.z;
        const len = Math.hypot(dx, dy, dz) || 1;
        this.fireBolt(e.x, 1.35, e.z, dx / len, dy / len, dz / len, false);
      }
    }

    if (aliveCount === 0) {
      this.wave += 1;
      this.score += 500;
      this.hp = Math.min(100, this.hp + 20);
      arcadeAudio.playVictory();
      this.spawnWave(this.wave);
    }

    // Update projectile bolts & hit checks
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
          if (Math.hypot(b.x - e.x, b.z - e.z) < 1.15 && b.y >= 0.1 && b.y <= 2.35) {
            e.hp -= 1;
            remove = true;
            this.ctx.particles.burst(new pc.Vec3(b.x, b.y, b.z), 8, 5);
            if (e.hp <= 0) {
              e.alive = false;
              e.root.destroy();
              this.kills += 1;
              this.combo = Math.min(12, this.combo + 1);
              this.score += 180 * this.combo;
              this.ctx.triggerShake(0.22);
              arcadeAudio.playHit(true);
            } else {
              this.score += 40;
              arcadeAudio.playHit();
            }
            break;
          }
        }
      } else if (!remove && !b.fromPlayer) {
        if (Math.hypot(b.x - this.px, b.z - this.pz) < 0.95) {
          remove = true;
          this.hp = Math.max(0, this.hp - 12);
          this.combo = 1;
          this.ctx.triggerShake(0.32);
          arcadeAudio.playHit();
          if (this.hp <= 0) {
            this.ctx.finishRun('gameover', Math.floor(this.score), `Cleared ${this.kills} Hostiles · Wave ${this.wave}`);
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

  private report(): void {
    this.ctx.reportHud({
      score: Math.floor(this.score),
      combo: this.combo,
      health: this.hp,
      maxHealth: 100,
      metricLabel: this.reloadTimer > 0 ? 'Reloading' : 'M4 Carbine',
      metricValue: this.reloadTimer > 0 ? '...' : `${this.ammo}/30`,
      secondaryLabel: 'Wave',
      secondaryValue: `${this.wave} · ${this.kills} KO`,
      showCrosshair: true,
    });
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
  }

  public dispose(): void {
    this.disposed = true;
    if (this.weaponRoot) {
      this.weaponRoot.destroy();
      this.weaponRoot = null;
    }
    for (const e of this.enemies) e.root.destroy();
    for (const b of this.bolts) b.entity.destroy();
    this.enemies = [];
    this.bolts = [];
  }
}

/* ============================================================================
 * 2. HTMLZ CYBERPUNK NIGHT DRIVE (54_Cyberpunk_Drive)
 *    cyberpunk_drive_vanta_rig.glb + cyberpunk_drive_npc_car.glb
 *    + cyberpunk_drive_billboards.glb + cyberpunk_drive_plane.glb
 * ==========================================================================*/

interface CyberTraffic {
  root: pc.Entity;
  lane: number;
  z: number;
  speed: number;
}

interface CyberBillboard {
  root: pc.Entity;
  x: number;
  z: number;
}

export class HtmlzCyberpunkDriveEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private playerRoot!: pc.Entity;
  private traffic: CyberTraffic[] = [];
  private billboards: CyberBillboard[] = [];
  private laneDashes: pc.Entity[] = [];
  private boostPads: Array<{ entity: pc.Entity; x: number; z: number }> = [];
  private skyPlane: pc.Entity | null = null;
  private rng = createSeededRandom(540);
  private disposed = false;

  private px = 0;
  private vx = 0;
  private speed = 38;
  private boostEnergy = 100;
  private boosting = false;
  private hp = 3;
  private score = 0;
  private combo = 1;
  private distance = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.rng = createSeededRandom(ctx.template.params.seed);
    this.speedMult = ctx.studio.speedScale;

    // 3-lane elevated cyber expressway deck
    const roadMat = ctx.pbr.createGroundMaterial('#181F2E', '#06B6D4');
    const road = new pc.Entity('CyberExpressway');
    road.addComponent('render', { type: 'box', material: roadMat, receiveShadows: true });
    road.setLocalScale(18, 0.5, 280);
    road.setLocalPosition(0, -0.25, -100);
    ctx.worldRoot.addChild(road);

    const railMat = ctx.pbr.createEmissiveMaterial('#06B6D4', 1.8);
    const magentaMat = ctx.pbr.createEmissiveMaterial('#EC4899', 1.9);
    for (const sx of [-9.2, 9.2]) {
      const rail = new pc.Entity('NeonGuardrail');
      rail.addComponent('render', { type: 'box', material: sx < 0 ? railMat : magentaMat });
      rail.setLocalScale(0.35, 0.7, 280);
      rail.setLocalPosition(sx, 0.45, -100);
      ctx.worldRoot.addChild(rail);
    }

    // Scrolling painted lane dashes
    const dashMat = ctx.pbr.createEmissiveMaterial('#FACC15', 1.4);
    for (let i = 0; i < 16; i++) {
      for (const lx of [-3, 3]) {
        const d = new pc.Entity('LaneDash');
        d.addComponent('render', { type: 'box', material: dashMat });
        d.setLocalScale(0.22, 0.04, 4.2);
        d.setLocalPosition(lx, 0.03, 12 - i * 16);
        ctx.worldRoot.addChild(d);
        this.laneDashes.push(d);
      }
    }

    // Glowing turbo boost pads
    const padMat = ctx.pbr.createEmissiveMaterial('#22D3EE', 2.4);
    for (let i = 0; i < 4; i++) {
      const lane = (i % 3) - 1;
      const pad = new pc.Entity(`CyberBoost_${i}`);
      pad.addComponent('render', { type: 'box', material: padMat });
      pad.setLocalScale(3.6, 0.08, 6.2);
      const z = -42 - i * 54;
      pad.setLocalPosition(lane * 5.2, 0.04, z);
      ctx.worldRoot.addChild(pad);
      this.boostPads.push({ entity: pad, x: lane * 5.2, z });
    }

    // Scrolling cyberpunk billboards & towers
    const towerMat = ctx.pbr.createMaterial({ hex: '#1E263D', metalness: 0.7, gloss: 0.65 });
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const bx = side * (16 + (i % 3) * 4);
      const bz = 10 - i * 22;
      const bRoot = new pc.Entity(`CyberTower_${i}`);
      bRoot.setLocalPosition(bx, 0, bz);
      const h = 14 + (i % 4) * 7;
      const col = new pc.Entity('TowerCore');
      col.addComponent('render', { type: 'box', material: towerMat });
      col.setLocalScale(6.5, h, 6.5);
      col.setLocalPosition(0, h * 0.5, 0);
      bRoot.addChild(col);

      const strip = new pc.Entity('TowerNeon');
      strip.addComponent('render', { type: 'box', material: i % 2 === 0 ? railMat : magentaMat });
      strip.setLocalScale(0.4, h * 0.85, 0.4);
      strip.setLocalPosition(-side * 3.35, h * 0.5, 0);
      bRoot.addChild(strip);

      if (i % 3 === 0) {
        playCanvasVault
          .instantiateGlb(ctx.app, '/htmlz-assets/04_Environments_Buildings/cyberpunk_drive_billboards.glb', {
            targetSize: 10,
            position: [0, 8, 0],
            rotationY: side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
          })
          .then((res) => {
            if (!this.disposed) bRoot.addChild(res.root);
            else res.root.destroy();
          })
          .catch(() => {});
      }

      ctx.worldRoot.addChild(bRoot);
      this.billboards.push({ root: bRoot, x: bx, z: bz });
    }

    // Overhead patrolling cyberpunk spinner aircraft
    playCanvasVault
      .instantiateGlb(ctx.app, '/htmlz-assets/02_Vehicles/cyberpunk_drive_plane.glb', {
        targetSize: 6.5,
        position: [0, 14, -45],
      })
      .then((res) => {
        if (!this.disposed) {
          this.skyPlane = res.root;
          ctx.worldRoot.addChild(res.root);
        } else {
          res.root.destroy();
        }
      })
      .catch(() => {});

    // Player hero vehicle: HTMLZ cyberpunk_drive_vanta_rig.glb
    this.playerRoot = new pc.Entity('CyberVantaHero');
    this.playerRoot.setLocalPosition(0, 0.05, 0);
    ctx.worldRoot.addChild(this.playerRoot);

    playCanvasVault
      .instantiateGlb(ctx.app, '/htmlz-assets/02_Vehicles/cyberpunk_drive_vanta_rig.glb', {
        targetSize: 4.9,
        rotationY: Math.PI,
        castShadows: true,
      })
      .then((res) => {
        if (!this.disposed) this.playerRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    // Traffic waves: HTMLZ cyberpunk_drive_npc_car.glb
    for (let i = 0; i < 6; i++) {
      const lane = (i % 3) - 1;
      const z = -55 - i * 36;
      const tRoot = new pc.Entity(`CyberTraffic_${i}`);
      tRoot.setLocalPosition(lane * 5.2, 0.05, z);
      ctx.worldRoot.addChild(tRoot);
      this.traffic.push({ root: tRoot, lane, z, speed: 15 + (i % 3) * 4 });

      playCanvasVault
        .instantiateGlb(ctx.app, '/htmlz-assets/02_Vehicles/cyberpunk_drive_npc_car.glb', {
          targetSize: 4.5,
          castShadows: true,
        })
        .then((res) => {
          if (!this.disposed) tRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    this.report();
  }

  public startRun(): void {
    this.px = 0;
    this.vx = 0;
    this.speed = 40;
    this.boostEnergy = 100;
    this.hp = 3;
    this.score = 0;
    this.combo = 1;
    this.distance = 0;
    this.traffic.forEach((t, i) => {
      t.lane = (i % 3) - 1;
      t.z = -55 - i * 36;
      t.root.setLocalPosition(t.lane * 5.2, 0.05, t.z);
    });
    this.report();
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    if (this.skyPlane) {
      this.skyPlane.setLocalPosition(Math.sin(this.elapsed * 0.7) * 20, 14 + Math.cos(this.elapsed * 1.1) * 2, -48);
      this.skyPlane.setLocalEulerAngles(0, Math.cos(this.elapsed * 0.7) * 25, -Math.sin(this.elapsed * 0.7) * 18);
    }

    if (phase !== 'playing') {
      const t = this.elapsed * 0.38;
      this.ctx.camera.setPosition(Math.sin(t) * 9.5, 3.8, Math.cos(t) * 9.5 + 1.5);
      this.ctx.camera.lookAt(0, 1.1, -2);
      return;
    }

    this.boosting = (input.primaryHeld || input.secondaryHeld) && this.boostEnergy > 6;
    if (this.boosting) {
      this.boostEnergy = Math.max(0, this.boostEnergy - dt * 36);
    } else {
      this.boostEnergy = Math.min(100, this.boostEnergy + dt * 16);
    }

    const targetSpd = (42 + Math.min(34, this.distance * 0.014) + (this.boosting ? 26 : 0)) * this.speedMult;
    this.speed = damp(this.speed, targetSpd, 4.5, dt);

    const steer = input.moveX;
    this.vx = damp(this.vx, steer * 15.5, 9, dt);
    this.px = clamp(this.px + this.vx * dt, -6.8, 6.8);

    this.playerRoot.setLocalPosition(this.px, 0.05, 0);
    this.playerRoot.setLocalEulerAngles(0, -this.vx * 1.15, -this.vx * 0.55);

    this.distance += this.speed * dt;
    this.score += this.speed * dt * (this.boosting ? 3.2 : 1.6) * (1 + this.combo * 0.12);

    // Scroll lane markings & billboards
    for (const d of this.laneDashes) {
      const p = d.getLocalPosition();
      let nz = p.z + this.speed * dt;
      if (nz > 18) nz -= 256;
      d.setLocalPosition(p.x, p.y, nz);
    }
    for (const b of this.billboards) {
      b.z += this.speed * dt;
      if (b.z > 24) b.z -= 264;
      b.root.setLocalPosition(b.x, 0, b.z);
    }
    for (const pad of this.boostPads) {
      pad.z += this.speed * dt;
      if (pad.z > 16) {
        pad.z -= 216;
        pad.x = (Math.floor(this.rng() * 3) - 1) * 5.2;
      }
      pad.entity.setLocalPosition(pad.x, 0.04, pad.z);
      if (Math.abs(pad.z) < 3.4 && Math.abs(this.px - pad.x) < 2.2) {
        this.boostEnergy = Math.min(100, this.boostEnergy + 35);
        this.combo = Math.min(12, this.combo + 1);
        this.score += 220 * this.combo;
        pad.z -= 216;
        arcadeAudio.playBoost();
      }
    }

    // Traffic updates & collision
    for (const t of this.traffic) {
      t.z += (this.speed - t.speed) * dt;
      if (t.z > 18) {
        t.z = -185 - this.rng() * 40;
        t.lane = Math.floor(this.rng() * 3) - 1;
        this.score += 80;
      }
      const tx = t.lane * 5.2;
      t.root.setLocalPosition(tx, 0.05, t.z);

      if (Math.abs(t.z) < 3.1 && Math.abs(this.px - tx) < 2.15) {
        t.z = -195;
        this.hp -= 1;
        this.combo = 1;
        this.ctx.triggerShake(0.45);
        this.ctx.particles.burst(new pc.Vec3(this.px, 1.1, -1.5), 14, 7);
        arcadeAudio.playHit(true);
        if (this.hp <= 0) {
          this.ctx.finishRun('gameover', Math.floor(this.score), `${Math.floor(this.distance)}m Neon Run`);
        }
      }
    }

    const camX = damp(this.ctx.camera.getPosition().x, this.px * 0.72, 6, dt);
    this.ctx.camera.setPosition(camX, 3.6, 8.8 + (this.boosting ? 1.1 : 0));
    this.ctx.camera.lookAt(this.px * 0.8, 1.2, -14);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  private report(): void {
    this.ctx.reportHud({
      score: Math.floor(this.score),
      combo: this.combo,
      health: this.hp,
      maxHealth: 3,
      metricLabel: 'Speed',
      metricValue: `${Math.round(this.speed * 4.4)} km/h`,
      secondaryLabel: 'Nitro',
      secondaryValue: `${Math.round(this.boostEnergy)}%`,
    });
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
  }

  public dispose(): void {
    this.disposed = true;
    this.traffic = [];
    this.billboards = [];
    this.laneDashes = [];
    this.boostPads = [];
  }
}

/* ============================================================================
 * 3. HTMLZ SHINOBI BLADE DUEL (23_Shinobi_Duel)
 *    shinobi_duel_arena.glb + shinobi_duel_shinobi_character.glb
 *    + shinobi_duel_general_character.glb + shinobi_duel_katana.glb
 *    + shinobi_duel_cloud_sea.glb + shinobi_duel_banners.glb
 * ==========================================================================*/

export class HtmlzShinobiDuelEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private playerRoot!: pc.Entity;
  private bladePivot!: pc.Entity;
  private bossRoot!: pc.Entity;
  private telegraphRing!: pc.Entity;
  private disposed = false;

  private px = 0;
  private pz = 5.5;
  private bx = 0;
  private bz = -5.5;
  private playerHp = 100;
  private bossHp = 100;
  private bossMaxHp = 100;
  private round = 1;
  private score = 0;
  private combo = 1;
  private swingTimer = 0;
  private swingCd = 0;
  private parryTimer = 0;
  private dashCd = 0;
  private bossState: 'stalk' | 'windup' | 'strike' | 'stagger' = 'stalk';
  private bossTimer = 1.6;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.speedMult = ctx.studio.speedScale;

    // Ground courtyard fallback beneath HTMLZ Shinobi Arena
    const floor = new pc.Entity('ShinobiFloor');
    floor.addComponent('render', {
      type: 'cylinder',
      material: ctx.pbr.createGroundMaterial('#2F3748', '#F43F5E'),
      receiveShadows: true,
    });
    floor.setLocalScale(30, 0.5, 30);
    floor.setLocalPosition(0, -0.25, 0);
    ctx.worldRoot.addChild(floor);

    // Load HTMLZ Shinobi Duel Environment Pack
    const envAssets: Array<{ path: string; size: number; pos: [number, number, number] }> = [
      { path: '/htmlz-assets/04_Environments_Buildings/shinobi_duel_arena.glb', size: 32, pos: [0, 0.02, 0] },
      { path: '/htmlz-assets/04_Environments_Buildings/shinobi_duel_cloud_sea.glb', size: 110, pos: [0, -6.5, 0] },
      { path: '/htmlz-assets/05_Props_Creatures/shinobi_duel_banners.glb', size: 16, pos: [0, 0, -10] },
    ];
    for (const a of envAssets) {
      playCanvasVault
        .instantiateGlb(ctx.app, a.path, { targetSize: a.size, position: a.pos, castShadows: true, receiveShadows: true })
        .then((res) => {
          if (!this.disposed) ctx.worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    // Player Shinobi + Katana
    this.playerRoot = new pc.Entity('ShinobiHero');
    this.playerRoot.setLocalPosition(0, 0, 5.5);
    ctx.worldRoot.addChild(this.playerRoot);

    this.bladePivot = new pc.Entity('KatanaPivot');
    this.bladePivot.setLocalPosition(0.45, 1.15, -0.2);
    this.playerRoot.addChild(this.bladePivot);

    playCanvasVault
      .instantiateGlb(ctx.app, '/htmlz-assets/01_Characters/shinobi_duel_shinobi_character.glb', {
        targetSize: 2.1,
        autoPlayAnim: true,
      })
      .then((res) => {
        if (!this.disposed) this.playerRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    playCanvasVault
      .instantiateGlb(ctx.app, '/htmlz-assets/03_Weapons/shinobi_duel_katana.glb', {
        targetSize: 1.5,
        groundAtZero: false,
      })
      .then((res) => {
        if (!this.disposed) {
          res.root.setLocalEulerAngles(75, 0, 0);
          this.bladePivot.addChild(res.root);
        } else {
          res.root.destroy();
        }
      })
      .catch(() => {});

    // Rival Warlord Boss: shinobi_duel_general_character.glb
    this.bossRoot = new pc.Entity('GeneralBoss');
    this.bossRoot.setLocalPosition(0, 0, -5.5);
    ctx.worldRoot.addChild(this.bossRoot);

    playCanvasVault
      .instantiateGlb(ctx.app, '/htmlz-assets/01_Characters/shinobi_duel_general_character.glb', {
        targetSize: 2.65,
        autoPlayAnim: true,
      })
      .then((res) => {
        if (!this.disposed) this.bossRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    // Crimson windup telegraph ring around boss
    this.telegraphRing = new pc.Entity('BossTelegraph');
    this.telegraphRing.addComponent('render', {
      type: 'cylinder',
      material: ctx.pbr.createEmissiveMaterial('#FB7185', 2.8),
    });
    this.telegraphRing.setLocalScale(5.2, 0.06, 5.2);
    this.telegraphRing.setLocalPosition(0, 0.08, 0);
    this.telegraphRing.enabled = false;
    this.bossRoot.addChild(this.telegraphRing);

    this.report();
  }

  public startRun(): void {
    this.px = 0;
    this.pz = 6;
    this.bx = 0;
    this.bz = -5;
    this.playerHp = 100;
    this.round = 1;
    this.bossMaxHp = 100;
    this.bossHp = 100;
    this.score = 0;
    this.combo = 1;
    this.bossState = 'stalk';
    this.bossTimer = 1.6;
    this.report();
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    if (phase !== 'playing') {
      const t = this.elapsed * 0.35;
      this.ctx.camera.setPosition(Math.sin(t) * 14, 5.2, Math.cos(t) * 14);
      this.ctx.camera.lookAt(0, 1.4, 0);
      return;
    }

    this.swingCd = Math.max(0, this.swingCd - dt);
    this.swingTimer = Math.max(0, this.swingTimer - dt);
    this.parryTimer = Math.max(0, this.parryTimer - dt);
    this.dashCd = Math.max(0, this.dashCd - dt);

    const moveSpd = 8.4 * this.speedMult;
    this.px += input.moveX * moveSpd * dt;
    this.pz -= input.moveY * moveSpd * dt;
    const distOrigin = Math.hypot(this.px, this.pz);
    if (distOrigin > 11.5) {
      this.px = (this.px / distOrigin) * 11.5;
      this.pz = (this.pz / distOrigin) * 11.5;
    }

    // Dash-Parry stance (Shift / RMB / Secondary)
    if (input.secondaryJustPressed && this.dashCd <= 0) {
      this.parryTimer = 0.42;
      this.dashCd = 0.72;
      this.px = clamp(this.px + input.moveX * 3.0, -11, 11);
      this.pz = clamp(this.pz - input.moveY * 3.0, -11, 11);
      arcadeAudio.playBoost();
    }

    // Katana Slash (Space / LMB / Primary)
    const distBoss = Math.hypot(this.px - this.bx, this.pz - this.bz);
    if ((input.primaryJustPressed || input.primaryBuffer > 0) && this.swingCd <= 0) {
      this.swingCd = 0.34;
      this.swingTimer = 0.24;
      arcadeAudio.playShoot();
      if (distBoss < 4.4) {
        const crit = this.bossState === 'stagger' ? 2.2 : 1.0;
        const dmg = Math.round(14 * crit);
        this.bossHp = Math.max(0, this.bossHp - dmg);
        this.combo = Math.min(15, this.combo + 1);
        this.score += Math.round(140 * crit * (1 + this.combo * 0.1));
        this.ctx.triggerShake(crit > 1 ? 0.34 : 0.15);
        this.ctx.particles.burst(new pc.Vec3(this.bx, 1.4, this.bz), 12, 6);
        arcadeAudio.playHit();

        if (this.bossHp <= 0) {
          this.round += 1;
          this.score += 1000 * this.round;
          this.bossMaxHp = 100 + (this.round - 1) * 35;
          this.bossHp = this.bossMaxHp;
          this.playerHp = Math.min(100, this.playerHp + 35);
          this.bossState = 'stalk';
          this.bossTimer = 1.8;
          arcadeAudio.playVictory();
        }
      }
    }

    // Boss AI state machine (Stalk -> Windup Telegraph -> Strike -> Stagger on Parry)
    this.bossTimer -= dt;
    this.telegraphRing.enabled = this.bossState === 'windup';
    if (this.bossState === 'stalk') {
      const dx = this.px - this.bx;
      const dz = this.pz - this.bz;
      const d = Math.hypot(dx, dz) || 1;
      const spd = (4.2 + this.round * 0.45) * this.speedMult;
      this.bx += (dx / d) * spd * dt;
      this.bz += (dz / d) * spd * dt;
      if (d < 4.2 || this.bossTimer <= 0) {
        this.bossState = 'windup';
        this.bossTimer = Math.max(0.55, 0.95 - this.round * 0.06);
      }
    } else if (this.bossState === 'windup') {
      const pulse = 4.6 + Math.sin(this.elapsed * 22) * 0.6;
      this.telegraphRing.setLocalScale(pulse, 0.07, pulse);
      if (this.bossTimer <= 0) {
        this.bossState = 'strike';
        this.bossTimer = 0.35;
        if (distBoss < 4.7) {
          if (this.parryTimer > 0) {
            this.bossState = 'stagger';
            this.bossTimer = 1.65;
            this.combo += 3;
            this.score += 450;
            this.ctx.triggerShake(0.3);
            this.ctx.particles.burst(new pc.Vec3(this.px, 1.4, this.pz), 16, 7);
            arcadeAudio.playCollect();
          } else {
            this.playerHp = Math.max(0, this.playerHp - 18);
            this.combo = 1;
            this.ctx.triggerShake(0.4);
            arcadeAudio.playHit(true);
            if (this.playerHp <= 0) {
              this.ctx.finishRun('gameover', Math.floor(this.score), `Defeated on Duel Round ${this.round}`);
            }
          }
        }
      }
    } else if (this.bossState === 'strike' || this.bossState === 'stagger') {
      if (this.bossTimer <= 0) {
        this.bossState = 'stalk';
        this.bossTimer = 1.3;
      }
    }

    // Orient combatants toward each other & animate blade
    const pYaw = (Math.atan2(this.bx - this.px, this.bz - this.pz) * 180) / Math.PI;
    const bYaw = (Math.atan2(this.px - this.bx, this.pz - this.bz) * 180) / Math.PI;
    this.playerRoot.setLocalPosition(this.px, 0, this.pz);
    this.playerRoot.setLocalEulerAngles(0, pYaw, 0);
    this.bossRoot.setLocalPosition(this.bx, 0, this.bz);
    this.bossRoot.setLocalEulerAngles(this.bossState === 'stagger' ? -14 : 0, bYaw, 0);

    const slashAngle = this.swingTimer > 0 ? Math.sin((this.swingTimer / 0.24) * Math.PI) * 125 : 0;
    this.bladePivot.setLocalEulerAngles(slashAngle, this.parryTimer > 0 ? -55 : 0, 0);

    // Dynamic duel camera framing both fighters
    const midX = (this.px + this.bx) * 0.5;
    const midZ = (this.pz + this.bz) * 0.5;
    this.ctx.camera.setPosition(damp(this.ctx.camera.getPosition().x, midX + 5.5, 5, dt), 5.6, damp(this.ctx.camera.getPosition().z, midZ + 11.5, 5, dt));
    this.ctx.camera.lookAt(midX, 1.4, midZ);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  private report(): void {
    this.ctx.reportHud({
      score: Math.floor(this.score),
      combo: this.combo,
      health: this.playerHp,
      maxHealth: 100,
      metricLabel: `General R${this.round}`,
      metricValue: `${Math.round((this.bossHp / this.bossMaxHp) * 100)}% HP`,
      secondaryLabel: this.bossState === 'windup' ? 'PARRY NOW!' : this.bossState === 'stagger' ? 'STAGGERED!' : 'Stance',
      secondaryValue: this.parryTimer > 0 ? 'GUARD' : 'READY',
    });
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
  }

  public dispose(): void {
    this.disposed = true;
  }
}

/* ============================================================================
 * 4. HTMLZ SCORCH PODRACER CANYON (50_Scorch_Podracer)
 *    scorch_podracer_twin_turbine.glb + scorch_podracer_canyon_arch.glb
 *    + scorch_podracer_sandstone.png + scorch_podracer_desert_sky.png
 * ==========================================================================*/

interface CanyonGate {
  archRoot: pc.Entity;
  ring: pc.Entity;
  x: number;
  z: number;
  cleared: boolean;
}

export class HtmlzScorchPodracerEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private podRoot!: pc.Entity;
  private gates: CanyonGate[] = [];
  private boulders: Array<{ entity: pc.Entity; x: number; z: number; r: number }> = [];
  private rng = createSeededRandom(501);
  private disposed = false;

  private px = 0;
  private vx = 0;
  private speed = 52;
  private boost = 100;
  private hp = 3;
  private score = 0;
  private combo = 1;
  private distance = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.rng = createSeededRandom(ctx.template.params.seed);
    this.speedMult = ctx.studio.speedScale;

    // Sandstone desert canyon floor with HTMLZ sandstone texture
    const sandMat = ctx.pbr.createGroundMaterial('#B46B3E', '#F97316');
    const canyonFloor = new pc.Entity('SandstoneCanyonFloor');
    canyonFloor.addComponent('render', { type: 'box', material: sandMat, receiveShadows: true });
    canyonFloor.setLocalScale(70, 0.6, 360);
    canyonFloor.setLocalPosition(0, -0.3, -140);
    ctx.worldRoot.addChild(canyonFloor);

    void playCanvasVault
      .loadStandardTexture(ctx.app, '/htmlz-assets/06_Textures_Skyboxes/scorch_podracer_sandstone.png', true)
      .then((tex) => {
        if (this.disposed) return;
        sandMat.diffuse.set(0.95, 0.85, 0.78);
        sandMat.diffuseMap = tex;
        sandMat.diffuseMapTiling.set(10, 32);
        sandMat.update();
      })
      .catch(() => {});

    // Canyon mesa walls flanking the course
    const wallMat = ctx.pbr.createMaterial({ hex: '#8F4926', metalness: 0.08, gloss: 0.25 });
    for (const sx of [-24, 24]) {
      const wall = new pc.Entity('CanyonMesaWall');
      wall.addComponent('render', { type: 'box', material: wallMat });
      wall.setLocalScale(14, 22, 360);
      wall.setLocalPosition(sx, 10, -140);
      ctx.worldRoot.addChild(wall);
    }

    // Player Twin-Turbine Podracer: scorch_podracer_twin_turbine.glb
    this.podRoot = new pc.Entity('ScorchPodracerHero');
    this.podRoot.setLocalPosition(0, 1.15, 0);
    ctx.worldRoot.addChild(this.podRoot);

    playCanvasVault
      .instantiateGlb(ctx.app, '/htmlz-assets/02_Vehicles/scorch_podracer_twin_turbine.glb', {
        targetSize: 5.8,
        rotationY: Math.PI,
        castShadows: true,
      })
      .then((res) => {
        if (!this.disposed) this.podRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    // Canyon arches + glowing speed rings
    const ringMat = ctx.pbr.createEmissiveMaterial('#FACC15', 2.4);
    for (let i = 0; i < 6; i++) {
      const gx = (this.rng() - 0.5) * 20;
      const gz = -52 - i * 48;
      const archRoot = new pc.Entity(`CanyonArch_${i}`);
      archRoot.setLocalPosition(gx, 0, gz);
      ctx.worldRoot.addChild(archRoot);

      playCanvasVault
        .instantiateGlb(ctx.app, '/htmlz-assets/04_Environments_Buildings/scorch_podracer_canyon_arch.glb', {
          targetSize: 18,
        })
        .then((res) => {
          if (!this.disposed) archRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});

      const ring = new pc.Entity('SpeedRing');
      ring.addComponent('render', { type: 'torus', material: ringMat });
      ring.setLocalScale(5.4, 5.4, 5.4);
      ring.setLocalEulerAngles(90, 0, 0);
      ring.setLocalPosition(0, 2.2, 0);
      archRoot.addChild(ring);

      this.gates.push({ archRoot, ring, x: gx, z: gz, cleared: false });
    }

    // Sandstone rock hazards
    const rockMat = ctx.pbr.createMaterial({ hex: '#7C3E22', metalness: 0.1, gloss: 0.2 });
    for (let i = 0; i < 8; i++) {
      const rx = (this.rng() - 0.5) * 24;
      const rz = -75 - i * 34;
      const rock = new pc.Entity(`CanyonRock_${i}`);
      rock.addComponent('render', { type: 'cone', material: rockMat, castShadows: true });
      rock.setLocalScale(3.6, 5.2, 3.6);
      rock.setLocalPosition(rx, 2.4, rz);
      ctx.worldRoot.addChild(rock);
      this.boulders.push({ entity: rock, x: rx, z: rz, r: 2.2 });
    }

    this.report();
  }

  public startRun(): void {
    this.px = 0;
    this.vx = 0;
    this.speed = 52;
    this.boost = 100;
    this.hp = 3;
    this.score = 0;
    this.combo = 1;
    this.distance = 0;
    this.report();
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    if (phase !== 'playing') {
      const t = this.elapsed * 0.4;
      this.ctx.camera.setPosition(Math.sin(t) * 10, 4.2, Math.cos(t) * 10);
      this.ctx.camera.lookAt(0, 1.4, -4);
      return;
    }

    const boosting = (input.primaryHeld || input.secondaryHeld) && this.boost > 5;
    this.boost = boosting ? Math.max(0, this.boost - dt * 32) : Math.min(100, this.boost + dt * 14);

    const targetSpd = (54 + Math.min(40, this.distance * 0.012) + (boosting ? 34 : 0)) * this.speedMult;
    this.speed = damp(this.speed, targetSpd, 4, dt);
    this.vx = damp(this.vx, input.moveX * 22, 8, dt);
    this.px = clamp(this.px + this.vx * dt, -14.5, 14.5);

    const hoverY = 1.1 + Math.sin(this.elapsed * 6.5) * 0.16;
    this.podRoot.setLocalPosition(this.px, hoverY, 0);
    this.podRoot.setLocalEulerAngles(0, -this.vx * 0.95, -this.vx * 1.4);

    this.distance += this.speed * dt;
    this.score += this.speed * dt * (boosting ? 2.8 : 1.5);

    for (const g of this.gates) {
      g.z += this.speed * dt;
      if (!g.cleared && Math.abs(g.z) < 4.5 && Math.abs(this.px - g.x) < 4.5) {
        g.cleared = true;
        this.combo = Math.min(15, this.combo + 1);
        this.boost = Math.min(100, this.boost + 35);
        this.score += 320 * this.combo;
        arcadeAudio.playBoost();
      }
      if (g.z > 20) {
        g.z -= 288;
        g.x = (this.rng() - 0.5) * 20;
        g.cleared = false;
      }
      g.archRoot.setLocalPosition(g.x, 0, g.z);
    }

    for (const r of this.boulders) {
      r.z += this.speed * dt;
      if (r.z > 18) {
        r.z -= 272;
        r.x = (this.rng() - 0.5) * 24;
      }
      r.entity.setLocalPosition(r.x, 2.4, r.z);
      if (Math.abs(r.z) < 2.6 && Math.abs(this.px - r.x) < r.r + 1.2) {
        r.z -= 272;
        this.hp -= 1;
        this.combo = 1;
        this.ctx.triggerShake(0.45);
        arcadeAudio.playHit(true);
        if (this.hp <= 0) {
          this.ctx.finishRun('gameover', Math.floor(this.score), `Podracer Canyon Run · ${Math.floor(this.distance)}m`);
        }
      }
    }

    this.ctx.camera.setPosition(damp(this.ctx.camera.getPosition().x, this.px * 0.78, 6, dt), 4.1, 9.6 + (boosting ? 1.5 : 0));
    this.ctx.camera.lookAt(this.px * 0.85, 1.5, -18);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  private report(): void {
    this.ctx.reportHud({
      score: Math.floor(this.score),
      combo: this.combo,
      health: this.hp,
      maxHealth: 3,
      metricLabel: 'Turbine',
      metricValue: `${Math.round(this.speed * 8.2)} km/h`,
      secondaryLabel: 'Afterburn',
      secondaryValue: `${Math.round(this.boost)}%`,
    });
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
  }

  public dispose(): void {
    this.disposed = true;
    this.gates = [];
    this.boulders = [];
  }
}

/* ============================================================================
 * 5. HTMLZ FJORD SEAPLANE FLIGHT (05_Fjord_Seaplane_Flight)
 *    fjord_flight_seaplane.glb + fjord_flight_nordic_house.glb
 *    + fjord_flight_coastal_church.glb + fjord_flight_ferry.glb
 *    + fjord_flight_wooden_jetty.glb
 * ==========================================================================*/

interface FjordRing {
  entity: pc.Entity;
  x: number;
  y: number;
  z: number;
  collected: boolean;
}

export class HtmlzFjordSeaplaneEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private planeRoot!: pc.Entity;
  private rings: FjordRing[] = [];
  private landmarks: Array<{ root: pc.Entity; x: number; z: number }> = [];
  private rng = createSeededRandom(55);
  private disposed = false;

  private px = 0;
  private py = 9;
  private vx = 0;
  private vy = 0;
  private speed = 34;
  private boost = 100;
  private timeLeft = 65;
  private score = 0;
  private combo = 1;
  private ringsCleared = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.rng = createSeededRandom(ctx.template.params.seed);
    this.speedMult = ctx.studio.speedScale;

    // Deep Nordic reflective fjord water
    const waterMat = ctx.pbr.createMaterial({
      hex: '#164E63',
      metalness: 0.72,
      gloss: 0.92,
      clearcoat: 0.9,
    });
    const water = new pc.Entity('FjordWater');
    water.addComponent('render', { type: 'box', material: waterMat, receiveShadows: true });
    water.setLocalScale(220, 0.5, 420);
    water.setLocalPosition(0, -0.25, -160);
    ctx.worldRoot.addChild(water);

    // Towering fjord cliff banks
    const cliffMat = ctx.pbr.createMaterial({ hex: '#334155', metalness: 0.12, gloss: 0.28 });
    for (const sx of [-42, 42]) {
      const cliff = new pc.Entity('FjordCliff');
      cliff.addComponent('render', { type: 'box', material: cliffMat });
      cliff.setLocalScale(32, 34, 420);
      cliff.setLocalPosition(sx, 14, -160);
      ctx.worldRoot.addChild(cliff);
    }

    // Nordic shoreline village landmarks from 05_Fjord_Seaplane_Flight
    const landmarkModels = [
      '/htmlz-assets/04_Environments_Buildings/fjord_flight_nordic_house.glb',
      '/htmlz-assets/04_Environments_Buildings/fjord_flight_coastal_church.glb',
      '/htmlz-assets/04_Environments_Buildings/fjord_flight_boathouse.glb',
      '/htmlz-assets/02_Vehicles/fjord_flight_ferry.glb',
    ];
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const isFerry = i % 4 === 3;
      const lx = isFerry ? side * 8 : side * 23;
      const lz = -30 - i * 42;
      const lRoot = new pc.Entity(`FjordLandmark_${i}`);
      lRoot.setLocalPosition(lx, 0, lz);
      ctx.worldRoot.addChild(lRoot);
      this.landmarks.push({ root: lRoot, x: lx, z: lz });

      playCanvasVault
        .instantiateGlb(ctx.app, landmarkModels[i % landmarkModels.length], {
          targetSize: isFerry ? 11 : 9,
          rotationY: side < 0 ? Math.PI * 0.4 : -Math.PI * 0.4,
        })
        .then((res) => {
          if (!this.disposed) lRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    // Player Hero Seaplane: fjord_flight_seaplane.glb
    this.planeRoot = new pc.Entity('FjordSeaplaneHero');
    this.planeRoot.setLocalPosition(0, 9, 0);
    ctx.worldRoot.addChild(this.planeRoot);

    playCanvasVault
      .instantiateGlb(ctx.app, '/htmlz-assets/02_Vehicles/fjord_flight_seaplane.glb', {
        targetSize: 6.2,
        rotationY: Math.PI,
        castShadows: true,
      })
      .then((res) => {
        if (!this.disposed) this.planeRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    // Sky slalom rings
    const ringMat = ctx.pbr.createEmissiveMaterial('#38BDF8', 2.4);
    for (let i = 0; i < 8; i++) {
      const rx = (this.rng() - 0.5) * 24;
      const ry = 4.5 + this.rng() * 12;
      const rz = -42 - i * 38;
      const e = new pc.Entity(`FjordRing_${i}`);
      e.addComponent('render', { type: 'torus', material: ringMat });
      e.setLocalScale(5.2, 5.2, 5.2);
      e.setLocalEulerAngles(90, 0, 0);
      e.setLocalPosition(rx, ry, rz);
      ctx.worldRoot.addChild(e);
      this.rings.push({ entity: e, x: rx, y: ry, z: rz, collected: false });
    }

    this.report();
  }

  public startRun(): void {
    this.px = 0;
    this.py = 9;
    this.vx = 0;
    this.vy = 0;
    this.speed = 34;
    this.boost = 100;
    this.timeLeft = 65;
    this.score = 0;
    this.combo = 1;
    this.ringsCleared = 0;
    this.report();
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    if (phase !== 'playing') {
      const t = this.elapsed * 0.35;
      this.ctx.camera.setPosition(Math.sin(t) * 11, 11.5, Math.cos(t) * 11);
      this.ctx.camera.lookAt(0, 9, 0);
      return;
    }

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.ctx.finishRun('victory', Math.floor(this.score), `Cleared ${this.ringsCleared} Fjord Rings!`);
      return;
    }

    const boosting = (input.primaryHeld || input.secondaryHeld) && this.boost > 5;
    this.boost = boosting ? Math.max(0, this.boost - dt * 28) : Math.min(100, this.boost + dt * 16);

    const targetSpd = (34 + (boosting ? 22 : 0)) * this.speedMult;
    this.speed = damp(this.speed, targetSpd, 4, dt);

    this.vx = damp(this.vx, input.moveX * 18, 6, dt);
    this.vy = damp(this.vy, input.moveY * 13, 6, dt);
    this.px = clamp(this.px + this.vx * dt, -20, 20);
    this.py = clamp(this.py + this.vy * dt, 1.4, 21);

    this.planeRoot.setLocalPosition(this.px, this.py, 0);
    this.planeRoot.setLocalEulerAngles(this.vy * 1.4, -this.vx * 0.65, -this.vx * 2.1);

    // Water skim bonus
    if (this.py < 2.6) {
      this.score += dt * 110;
    } else {
      this.score += dt * 35;
    }

    for (const l of this.landmarks) {
      l.z += this.speed * dt;
      if (l.z > 28) l.z -= 336;
      l.root.setLocalPosition(l.x, 0, l.z);
    }

    for (const r of this.rings) {
      r.z += this.speed * dt;
      if (!r.collected && Math.abs(r.z) < 4.0 && Math.hypot(this.px - r.x, this.py - r.y) < 4.5) {
        r.collected = true;
        this.ringsCleared += 1;
        this.combo = Math.min(15, this.combo + 1);
        this.score += 350 * this.combo;
        this.timeLeft = Math.min(75, this.timeLeft + 2.5);
        this.boost = Math.min(100, this.boost + 30);
        this.ctx.particles.burst(new pc.Vec3(r.x, r.y, 0), 12, 6);
        arcadeAudio.playCollect();
      }
      if (r.z > 18) {
        r.z -= 304;
        r.x = (this.rng() - 0.5) * 24;
        r.y = 4.5 + this.rng() * 12;
        r.collected = false;
      }
      r.entity.setLocalPosition(r.x, r.y, r.z);
    }

    this.ctx.camera.setPosition(
      damp(this.ctx.camera.getPosition().x, this.px * 0.78, 5, dt),
      damp(this.ctx.camera.getPosition().y, this.py + 3.2, 5, dt),
      11.5
    );
    this.ctx.camera.lookAt(this.px, this.py, -16);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  private report(): void {
    this.ctx.reportHud({
      score: Math.floor(this.score),
      combo: this.combo,
      health: Math.ceil(this.timeLeft),
      maxHealth: 65,
      metricLabel: 'Airspeed',
      metricValue: `${Math.round(this.speed * 4.5)} kt`,
      secondaryLabel: 'Rings',
      secondaryValue: `${this.ringsCleared} · ${Math.ceil(this.timeLeft)}s`,
    });
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
  }

  public dispose(): void {
    this.disposed = true;
    this.rings = [];
    this.landmarks = [];
  }
}

/* ============================================================================
 * 6. HTMLZ OCEAN DRIVE CRUISE (11_Ocean_Drive)
 *    ocean_drive_convertible.glb + ocean_drive_hotel_coraline.glb
 *    + ocean_drive_hotel_seagrove.glb + ocean_drive_lifeguard_tower.glb
 *    + ocean_drive_coconut_palm.glb + ocean_drive_asphalt_albedo.png
 * ==========================================================================*/

export class HtmlzOceanDriveEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private carRoot!: pc.Entity;
  private checkpoints: Array<{ root: pc.Entity; x: number; z: number }> = [];
  private activeGateIdx = 0;
  private disposed = false;

  private px = 38;
  private py = 0.05;
  private pz = 0;
  private yaw = 0;
  private speed = 0;
  private boost = 100;
  private score = 0;
  private combo = 1;
  private gatesCleared = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.speedMult = ctx.studio.speedScale;

    // Sandy beach & turquoise ocean
    const sandMat = ctx.pbr.createGroundMaterial('#D9B98B', '#FACC15');
    const beach = new pc.Entity('OceanBeachGround');
    beach.addComponent('render', { type: 'box', material: sandMat, receiveShadows: true });
    beach.setLocalScale(180, 0.5, 180);
    beach.setLocalPosition(0, -0.35, 0);
    ctx.worldRoot.addChild(beach);

    void playCanvasVault
      .loadStandardTexture(ctx.app, '/htmlz-assets/06_Textures_Skyboxes/ocean_drive_sand_albedo.png', true)
      .then((tex) => {
        if (this.disposed) return;
        sandMat.diffuse.set(0.96, 0.92, 0.85);
        sandMat.diffuseMap = tex;
        sandMat.diffuseMapTiling.set(16, 16);
        sandMat.update();
      })
      .catch(() => {});

    // Paved Art-Deco coastal ring road
    const roadMat = ctx.pbr.createMaterial({ hex: '#2D3442', metalness: 0.15, gloss: 0.42 });
    const curbMat = ctx.pbr.createEmissiveMaterial('#F472B6', 1.2);
    const radius = 38;
    const segments = 36;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const am = (a0 + a1) * 0.5;
      const segLen = (2 * Math.PI * radius) / segments + 1.0;

      const slab = new pc.Entity(`OceanRoad_${i}`);
      slab.addComponent('render', { type: 'box', material: roadMat, receiveShadows: true });
      slab.setLocalScale(11.5, 0.22, segLen);
      slab.setLocalPosition(Math.cos(am) * radius, -0.02, Math.sin(am) * radius);
      slab.setLocalEulerAngles(0, (-am * 180) / Math.PI, 0);
      ctx.worldRoot.addChild(slab);

      if (i % 3 === 0) {
        const curb = new pc.Entity(`NeonCurb_${i}`);
        curb.addComponent('render', { type: 'box', material: curbMat });
        curb.setLocalScale(0.35, 0.28, segLen * 0.6);
        curb.setLocalPosition(Math.cos(am) * (radius - 6.0), 0.14, Math.sin(am) * (radius - 6.0));
        curb.setLocalEulerAngles(0, (-am * 180) / Math.PI, 0);
        ctx.worldRoot.addChild(curb);
      }
    }

    // Art-Deco hotels, lifeguard towers & coconut palms from 11_Ocean_Drive
    const hotelModels = [
      '/htmlz-assets/04_Environments_Buildings/ocean_drive_hotel_coraline.glb',
      '/htmlz-assets/04_Environments_Buildings/ocean_drive_hotel_seagrove.glb',
      '/htmlz-assets/04_Environments_Buildings/ocean_drive_hotel_bellamar.glb',
    ];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      playCanvasVault
        .instantiateGlb(ctx.app, hotelModels[i % hotelModels.length], {
          targetSize: 18,
          position: [Math.cos(a) * 19, 0, Math.sin(a) * 19],
          rotationY: -a + Math.PI * 0.5,
        })
        .then((res) => {
          if (!this.disposed) ctx.worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.18;
      const isTower = i % 3 === 0;
      playCanvasVault
        .instantiateGlb(
          ctx.app,
          isTower
            ? '/htmlz-assets/04_Environments_Buildings/ocean_drive_lifeguard_tower.glb'
            : '/htmlz-assets/05_Props_Creatures/ocean_drive_coconut_palm.glb',
          {
            targetSize: isTower ? 6.5 : 8.5,
            position: [Math.cos(a) * 51, 0, Math.sin(a) * 51],
            rotationY: -a,
          }
        )
        .then((res) => {
          if (!this.disposed) ctx.worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    // Player Convertible: ocean_drive_convertible.glb
    this.carRoot = new pc.Entity('OceanConvertibleHero');
    this.carRoot.setLocalPosition(38, 0.08, 0);
    ctx.worldRoot.addChild(this.carRoot);

    playCanvasVault
      .instantiateGlb(ctx.app, '/htmlz-assets/02_Vehicles/ocean_drive_convertible.glb', {
        targetSize: 4.9,
        rotationY: Math.PI,
        castShadows: true,
      })
      .then((res) => {
        if (!this.disposed) this.carRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    // Glowing checkpoint beacons around the coastal boulevard
    const gateMat = ctx.pbr.createEmissiveMaterial('#38BDF8', 2.4);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const gx = Math.cos(a) * radius;
      const gz = Math.sin(a) * radius;
      const gRoot = new pc.Entity(`OceanGate_${i}`);
      gRoot.setLocalPosition(gx, 0, gz);
      const pillarL = new pc.Entity('GateL');
      pillarL.addComponent('render', { type: 'cylinder', material: gateMat });
      pillarL.setLocalScale(0.45, 7, 0.45);
      pillarL.setLocalPosition(-4.8, 3.5, 0);
      gRoot.addChild(pillarL);

      const pillarR = new pc.Entity('GateR');
      pillarR.addComponent('render', { type: 'cylinder', material: gateMat });
      pillarR.setLocalScale(0.45, 7, 0.45);
      pillarR.setLocalPosition(4.8, 3.5, 0);
      gRoot.addChild(pillarR);

      gRoot.setLocalEulerAngles(0, (-a * 180) / Math.PI, 0);
      ctx.worldRoot.addChild(gRoot);
      this.checkpoints.push({ root: gRoot, x: gx, z: gz });
    }

    this.activeGateIdx = 1;
    this.syncGates();
    this.report();
  }

  private syncGates(): void {
    this.checkpoints.forEach((g, idx) => {
      g.root.enabled = idx === this.activeGateIdx;
    });
  }

  public startRun(): void {
    this.px = 38;
    this.py = 0.08;
    this.pz = 0;
    this.yaw = Math.PI;
    this.speed = 0;
    this.boost = 100;
    this.score = 0;
    this.combo = 1;
    this.gatesCleared = 0;
    this.activeGateIdx = 1;
    this.syncGates();
    this.report();
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    if (phase !== 'playing') {
      const t = this.elapsed * 0.35;
      this.ctx.camera.setPosition(this.px + Math.sin(t) * 10, 4.2, this.pz + Math.cos(t) * 10);
      this.ctx.camera.lookAt(this.px, 1.2, this.pz);
      return;
    }

    const boosting = (input.primaryHeld || input.secondaryHeld) && this.boost > 5;
    this.boost = boosting ? Math.max(0, this.boost - dt * 26) : Math.min(100, this.boost + dt * 16);

    const accel = input.moveY * (boosting ? 46 : 30) * this.speedMult;
    this.speed = clamp(this.speed + accel * dt, -14, (boosting ? 48 : 34) * this.speedMult);
    if (Math.abs(input.moveY) < 0.05) {
      this.speed = damp(this.speed, 0, 2.2, dt);
    }

    const steerFactor = clamp(Math.abs(this.speed) / 14, 0.25, 1.0) * (this.speed >= -0.1 ? 1 : -1);
    this.yaw -= input.moveX * 2.25 * steerFactor * dt;

    this.px = clamp(this.px - Math.sin(this.yaw) * this.speed * dt, -68, 68);
    this.pz = clamp(this.pz - Math.cos(this.yaw) * this.speed * dt, -68, 68);

    this.carRoot.setLocalPosition(this.px, this.py, this.pz);
    this.carRoot.setLocalEulerAngles(0, (this.yaw * 180) / Math.PI, -input.moveX * 3.5);

    this.score += Math.abs(this.speed) * dt * 0.9;

    const gate = this.checkpoints[this.activeGateIdx];
    if (gate && Math.hypot(this.px - gate.x, this.pz - gate.z) < 6.8) {
      this.gatesCleared += 1;
      this.combo = Math.min(15, this.combo + 1);
      this.score += 400 * this.combo;
      this.boost = Math.min(100, this.boost + 40);
      this.activeGateIdx = (this.activeGateIdx + 1) % this.checkpoints.length;
      this.syncGates();
      this.ctx.particles.burst(new pc.Vec3(this.px, 1.5, this.pz), 14, 7);
      arcadeAudio.playCollect();
    }

    const camBack = 9.5 + (boosting ? 1.4 : 0);
    const desiredCamX = this.px + Math.sin(this.yaw) * camBack;
    const desiredCamZ = this.pz + Math.cos(this.yaw) * camBack;
    this.ctx.camera.setPosition(
      damp(this.ctx.camera.getPosition().x, desiredCamX, 6.5, dt),
      4.1,
      damp(this.ctx.camera.getPosition().z, desiredCamZ, 6.5, dt)
    );
    this.ctx.camera.lookAt(this.px - Math.sin(this.yaw) * 6, 1.3, this.pz - Math.cos(this.yaw) * 6);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  private report(): void {
    this.ctx.reportHud({
      score: Math.floor(this.score),
      combo: this.combo,
      health: 100,
      maxHealth: 100,
      metricLabel: 'Cruise',
      metricValue: `${Math.round(Math.abs(this.speed) * 4.2)} km/h`,
      secondaryLabel: 'Checkpoints',
      secondaryValue: `${this.gatesCleared} · Nitro ${Math.round(this.boost)}%`,
    });
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
  }

  public dispose(): void {
    this.disposed = true;
    this.checkpoints = [];
  }
}
