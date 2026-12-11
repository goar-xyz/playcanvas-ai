import * as pc from 'playcanvas';
import type { GamePhase, StudioConfig, UnifiedInputState } from '../../types/game';
import {
  createSeededRandom,
  damp,
  type EngineContext,
  type PlayableEngineModule,
} from '../engineTypes';
import { arcadeAudio } from '../audio';

type TurretKind = 'rail' | 'cryo' | 'mortar' | 'prism';
const TURRET_ORDER: TurretKind[] = ['rail', 'cryo', 'mortar', 'prism'];

interface TurretSlot {
  x: number;
  z: number;
  padEntity: pc.Entity;
  turretRoot: pc.Entity | null;
  turretHead: pc.Entity | null;
  kind: TurretKind | null;
  level: number;
  cooldown: number;
}

interface CreeperUnit {
  entity: pc.Entity;
  pathIndex: number;
  progress: number;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  speed: number;
  slowTimer: number;
  active: boolean;
}

interface ShotBeam {
  entity: pc.Entity;
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  life: number;
}

export class AegisBastionEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private slots: TurretSlot[] = [];
  private creepers: CreeperUnit[] = [];
  private shots: ShotBeam[] = [];
  private waypoints: Array<[number, number]> = [];
  private coreEntity!: pc.Entity;
  private rng = createSeededRandom(4);

  private selectedKindIdx = 0;
  private credits = 160;
  private baseHp = 10;
  private wave = 1;
  private score = 0;
  private combo = 1;
  private spawnTimer = 0.8;
  private waveRemaining = 8;
  private empCooldown = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    const { worldRoot, template, pbr, studio } = ctx;
    this.rng = createSeededRandom(template.params.seed);
    this.applyStudio(studio);

    // Build path layout based on variant style
    const flip = template.params.variantStyle % 2 === 1 ? -1 : 1;
    this.waypoints = [
      [-9.5 * flip, -7.5],
      [6.2 * flip, -7.5],
      [6.2 * flip, -1.5],
      [-6.2 * flip, -1.5],
      [-6.2 * flip, 4.5],
      [7.5 * flip, 4.5],
    ];

    const floorMat = pbr.createMaterial({
      hex: template.palette.ground,
      role: 'ground',
      texture: 'hex',
      tiling: [7, 7],
      metalness: 0.45,
      gloss: 0.6,
    });
    const pathMat = pbr.createMaterial({
      hex: template.palette.secondary,
      role: 'secondary',
      finish: studio.finishId,
    });
    const padMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 1.4,
    });
    const enemyMat = pbr.createMaterial({
      hex: '#EF4444',
      role: 'hazard',
      emissiveHex: '#EF4444',
      emissiveIntensity: 1.6,
    });
    const darkMat = pbr.createMaterial({
      hex: '#1C222D',
      metalness: 0.65,
      gloss: 0.55,
    });

    // Base isometric tactical floor
    pbr.addPart(worldRoot, 'box', [0, -0.4, -1], [24, 0.8, 19], floorMat, undefined, false);

    // Draw raised road segments between waypoints
    for (let i = 0; i < this.waypoints.length - 1; i++) {
      const [x1, z1] = this.waypoints[i];
      const [x2, z2] = this.waypoints[i + 1];
      const cx = (x1 + x2) * 0.5;
      const cz = (z1 + z2) * 0.5;
      const len = Math.hypot(x2 - x1, z2 - z1) + 1.6;
      const isHoriz = Math.abs(x2 - x1) > Math.abs(z2 - z1);
      pbr.addPart(
        worldRoot,
        'box',
        [cx, 0.04, cz],
        [isHoriz ? len : 1.8, 0.14, isHoriz ? 1.8 : len],
        pathMat
      );
    }

    // Core Monolith at final waypoint
    const [gx, gz] = this.waypoints[this.waypoints.length - 1];
    this.coreEntity = new pc.Entity('NexusCore');
    pbr.addPart(this.coreEntity, 'cylinder', [0, 0.7, 0], [2.1, 1.4, 2.1], darkMat);
    pbr.addPart(this.coreEntity, 'sphere', [0, 2.0, 0], [1.25, 1.25, 1.25], padMat, undefined, false);
    this.coreEntity.setPosition(gx, 0, gz);
    worldRoot.addChild(this.coreEntity);

    // 7 interactive Hex Turret Pads strategically placed beside chokepoints
    const padCoords: Array<[number, number]> = [
      [-4.2 * flip, -4.5],
      [1.8 * flip, -4.5],
      [2.6 * flip, 1.5],
      [-2.6 * flip, 1.5],
      [-8.5 * flip, 1.5],
      [0, 7.2],
      [8.8 * flip, -4.5],
    ];

    for (let i = 0; i < padCoords.length; i++) {
      const [px, pz] = padCoords[i];
      const pad = new pc.Entity(`TurretPad_${i}`);
      pbr.addPart(pad, 'cylinder', [0, 0.14, 0], [1.9, 0.28, 1.9], darkMat);
      pbr.addPart(pad, 'cylinder', [0, 0.3, 0], [1.4, 0.06, 1.4], padMat, undefined, false);
      pad.setPosition(px, 0, pz);
      worldRoot.addChild(pad);
      this.slots.push({
        x: px,
        z: pz,
        padEntity: pad,
        turretRoot: null,
        turretHead: null,
        kind: null,
        level: 0,
        cooldown: 0,
      });
    }

    // Pre-allocated enemy walkers
    for (let i = 0; i < 18; i++) {
      const e = new pc.Entity(`Creeper_${i}`);
      pbr.addPart(e, 'box', [0, 0.55, 0], [1.0, 0.65, 1.15], darkMat);
      pbr.addPart(e, 'sphere', [0, 1.0, 0], [0.58, 0.58, 0.58], enemyMat, undefined, false);
      e.enabled = false;
      worldRoot.addChild(e);
      this.creepers.push({
        entity: e,
        pathIndex: 0,
        progress: 0,
        x: 0,
        z: 0,
        hp: 4,
        maxHp: 4,
        speed: 3.2,
        slowTimer: 0,
        active: false,
      });
    }

    // Projectile beams
    for (let i = 0; i < 16; i++) {
      const e = new pc.Entity(`Shot_${i}`);
      e.addComponent('render', { type: 'sphere', material: padMat, castShadows: false });
      e.setLocalScale(0.32, 0.32, 0.32);
      e.enabled = false;
      worldRoot.addChild(e);
      this.shots.push({ entity: e, x: 0, y: 1.2, z: 0, tx: 0, tz: 0, life: 0 });
    }

    this.resetState();
  }

  private resetState(): void {
    this.credits = 180;
    this.baseHp = 10;
    this.wave = 1;
    this.score = 0;
    this.combo = 1;
    this.spawnTimer = 0.7;
    this.waveRemaining = 8;
    this.empCooldown = 0;
    this.selectedKindIdx = 0;
    this.elapsed = 0;

    for (const s of this.slots) {
      if (s.turretRoot) {
        s.turretRoot.destroy();
        s.turretRoot = null;
        s.turretHead = null;
      }
      s.kind = null;
      s.level = 0;
      s.cooldown = 0;
    }

    // Pre-deploy one starter Railgun turret so players immediately see action
    this.buildOnSlot(this.slots[0], 'rail', true);

    this.creepers.forEach((c) => {
      c.active = false;
      c.entity.enabled = false;
    });
    this.shots.forEach((sh) => {
      sh.life = 0;
      sh.entity.enabled = false;
    });
    this.pushHud();
  }

  private buildOnSlot(slot: TurretSlot, kind: TurretKind, free = false): void {
    const cost = slot.kind ? 55 : 60;
    if (!free && this.credits < cost) return;
    if (!free) this.credits -= cost;

    if (slot.turretRoot) {
      slot.turretRoot.destroy();
    }
    const { root, head } = this.ctx.pbr.buildDefenseTurret(kind, this.ctx.studio.finishId);
    root.setPosition(slot.x, 0.25, slot.z);
    const scale = 1 + slot.level * 0.12;
    root.setLocalScale(scale, scale, scale);
    this.ctx.worldRoot.addChild(root);

    slot.turretRoot = root;
    slot.turretHead = head;
    slot.kind = kind;
    slot.level = Math.min(3, slot.level + 1);
    this.ctx.particles.burst(slot.x, 1.1, slot.z, 10, 6, 0.22);
    arcadeAudio.playPlaceTower();
  }

  public startRun(): void {
    this.resetState();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.camMode = config.cameraMode;
  }

  private handleTap(nx: number, ny: number): void {
    const camComp = this.ctx.camera.camera;
    if (!camComp) return;
    const canvas = this.ctx.app.graphicsDevice.canvas;
    const sx = nx * canvas.clientWidth;
    const sy = ny * canvas.clientHeight;
    const start = camComp.screenToWorld(sx, sy, camComp.nearClip);
    const end = camComp.screenToWorld(sx, sy, 60);
    const dy = end.y - start.y;
    if (Math.abs(dy) < 0.001) return;
    const t = -start.y / dy;
    const wx = start.x + (end.x - start.x) * t;
    const wz = start.z + (end.z - start.z) * t;

    let bestSlot: TurretSlot | null = null;
    let bestDist = 3.2;
    for (const s of this.slots) {
      const d = Math.hypot(s.x - wx, s.z - wz);
      if (d < bestDist) {
        bestDist = d;
        bestSlot = s;
      }
    }
    if (bestSlot) {
      const nextKind = bestSlot.kind ?? TURRET_ORDER[this.selectedKindIdx];
      this.buildOnSlot(bestSlot, nextKind, false);
      this.selectedKindIdx = (this.selectedKindIdx + 1) % TURRET_ORDER.length;
    }
  }

  private triggerEmpPulse(): void {
    if (this.empCooldown > 0) return;
    this.empCooldown = 6.5;
    let hits = 0;
    for (const c of this.creepers) {
      if (!c.active) continue;
      c.hp -= 3;
      c.slowTimer = 2.6;
      hits += 1;
      this.ctx.particles.burst(c.x, 0.9, c.z, 8, 7, 0.22);
      if (c.hp <= 0) {
        this.killCreeper(c);
      }
    }
    if (hits > 0) {
      this.ctx.triggerShake(0.35);
    }
    arcadeAudio.playBoost();
  }

  private killCreeper(c: CreeperUnit): void {
    c.active = false;
    c.entity.enabled = false;
    this.credits += 22;
    this.score += 125 * this.combo;
    this.combo = Math.min(10, this.combo + 1);
    this.ctx.particles.burst(c.x, 0.8, c.z, 12, 8, 0.24);
    arcadeAudio.playCollect(this.combo);
  }

  private pushHud(): void {
    const nextKind = TURRET_ORDER[this.selectedKindIdx].toUpperCase();
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: this.baseHp,
      maxHealth: 10,
      metricLabel: `Wave ${this.wave}`,
      metricValue: `${this.credits} CR`,
      secondaryLabel: 'Next Build',
      secondaryValue: this.empCooldown > 0 ? `${nextKind} · EMP ${Math.ceil(this.empCooldown)}s` : `${nextKind} · EMP Ready`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    this.coreEntity.rotate(0, 40 * dt, 0);

    if (phase === 'title') {
      const a = this.elapsed * 0.3;
      this.ctx.camera.setPosition(Math.sin(a) * 18, 15, Math.cos(a) * 18);
      this.ctx.camera.lookAt(0, 0.5, -1);
      return;
    }

    if (phase !== 'playing') return;

    if (this.empCooldown > 0) this.empCooldown = Math.max(0, this.empCooldown - dt);

    // Tap to build/upgrade turret on hex pad
    if (input.pointerTap) {
      this.handleTap(input.pointerTap.x, input.pointerTap.y);
    }

    // Secondary cycles turret blueprint or auto-builds on next affordable empty pad
    if (input.secondaryJustPressed) {
      const emptySlot = this.slots.find((s) => !s.kind);
      if (emptySlot && this.credits >= 60) {
        this.buildOnSlot(emptySlot, TURRET_ORDER[this.selectedKindIdx], false);
      }
      this.selectedKindIdx = (this.selectedKindIdx + 1) % TURRET_ORDER.length;
    }

    // Primary triggers EMP Overdrive Pulse
    if (input.primaryJustPressed || input.primaryBuffer > 0) {
      this.triggerEmpPulse();
    }

    // Spawn wave creepers
    this.spawnTimer -= dt;
    if (this.waveRemaining > 0 && this.spawnTimer <= 0) {
      const slot = this.creepers.find((c) => !c.active);
      if (slot) {
        slot.active = true;
        slot.pathIndex = 0;
        slot.progress = 0;
        slot.x = this.waypoints[0][0];
        slot.z = this.waypoints[0][1];
        slot.maxHp = 3 + Math.floor(this.wave * 1.45 * this.ctx.template.params.hazardDensity);
        slot.hp = slot.maxHp;
        slot.speed = (2.8 + this.wave * 0.22) * this.ctx.template.params.baseSpeed * this.speedMult;
        slot.slowTimer = 0;
        slot.entity.setPosition(slot.x, 0, slot.z);
        slot.entity.enabled = true;
        this.waveRemaining -= 1;
        this.spawnTimer = Math.max(0.45, 1.15 - this.wave * 0.05);
      }
    }

    // Advance wave when clear
    const activeCount = this.creepers.filter((c) => c.active).length;
    if (this.waveRemaining === 0 && activeCount === 0) {
      this.wave += 1;
      this.credits += 75;
      this.score += 350;
      if (this.wave > this.ctx.template.params.waveCount) {
        this.pushHud();
        this.ctx.finishRun('victory', Math.round(this.score + this.baseHp * 120), 'Fortress Secured');
        return;
      }
      this.waveRemaining = 7 + this.wave * 2;
      arcadeAudio.playVictory();
    }

    // Move creepers along path
    for (const c of this.creepers) {
      if (!c.active) continue;
      if (c.slowTimer > 0) c.slowTimer = Math.max(0, c.slowTimer - dt);
      const spd = c.slowTimer > 0 ? c.speed * 0.48 : c.speed;

      const [x1, z1] = this.waypoints[c.pathIndex];
      const [x2, z2] = this.waypoints[c.pathIndex + 1];
      const segLen = Math.hypot(x2 - x1, z2 - z1) || 1;
      c.progress += (spd * dt) / segLen;
      if (c.progress >= 1) {
        c.progress = 0;
        c.pathIndex += 1;
        if (c.pathIndex >= this.waypoints.length - 1) {
          c.active = false;
          c.entity.enabled = false;
          this.baseHp -= 1;
          this.combo = 1;
          this.ctx.triggerShake(0.5);
          arcadeAudio.playHit(true);
          if (this.baseHp <= 0) {
            this.pushHud();
            this.ctx.finishRun('gameover', Math.round(this.score), 'Core Breached');
            return;
          }
          continue;
        }
      }
      const [ax, az] = this.waypoints[c.pathIndex];
      const [bx, bz] = this.waypoints[c.pathIndex + 1];
      c.x = ax + (bx - ax) * c.progress;
      c.z = az + (bz - az) * c.progress;
      c.entity.setPosition(c.x, 0, c.z);
    }

    // Turrets target & fire
    for (const slot of this.slots) {
      if (!slot.kind || !slot.turretHead) continue;
      slot.cooldown = Math.max(0, slot.cooldown - dt);
      const range = slot.kind === 'rail' ? 8.2 : slot.kind === 'mortar' ? 7.6 : 6.6;
      let target: CreeperUnit | null = null;
      let bestProgress = -1;
      for (const c of this.creepers) {
        if (!c.active) continue;
        if (Math.hypot(c.x - slot.x, c.z - slot.z) <= range) {
          const scorePos = c.pathIndex + c.progress;
          if (scorePos > bestProgress) {
            bestProgress = scorePos;
            target = c;
          }
        }
      }

      if (target) {
        const ang = (Math.atan2(slot.x - target.x, slot.z - target.z) * 180) / Math.PI;
        slot.turretHead.setLocalEulerAngles(0, ang, 0);
        if (slot.cooldown <= 0) {
          slot.cooldown = slot.kind === 'mortar' ? 1.05 : slot.kind === 'rail' ? 0.58 : 0.46;
          const dmg = (slot.kind === 'mortar' ? 3.2 : slot.kind === 'prism' ? 2.4 : 1.7) * (1 + (slot.level - 1) * 0.45);
          target.hp -= dmg;
          if (slot.kind === 'cryo') target.slowTimer = 2.0;
          if (slot.kind === 'mortar') {
            for (const other of this.creepers) {
              if (other.active && other !== target && Math.hypot(other.x - target.x, other.z - target.z) < 2.6) {
                other.hp -= dmg * 0.55;
                if (other.hp <= 0) this.killCreeper(other);
              }
            }
          }

          // Spawn visible tracer
          const shot = this.shots.find((sh) => sh.life <= 0);
          if (shot) {
            shot.x = slot.x;
            shot.y = 1.25;
            shot.z = slot.z;
            shot.tx = target.x;
            shot.tz = target.z;
            shot.life = 0.14;
            shot.entity.enabled = true;
          }

          if (target.hp <= 0) {
            this.killCreeper(target);
          } else {
            arcadeAudio.playLaser();
          }
        }
      }
    }

    // Animate shot tracers
    for (const sh of this.shots) {
      if (sh.life <= 0) continue;
      sh.life -= dt;
      const t = 1 - Math.max(0, sh.life) / 0.14;
      sh.entity.setPosition(
        sh.x + (sh.tx - sh.x) * t,
        1.25 * (1 - t * 0.4),
        sh.z + (sh.tz - sh.z) * t
      );
      if (sh.life <= 0) sh.entity.enabled = false;
    }

    // Camera rig
    const camPos = this.ctx.camera.getPosition();
    const targetY = this.camMode === 'overhead' ? 22 : 16.5;
    const targetZ = this.camMode === 'overhead' ? 4.5 : 15.5;
    this.ctx.camera.setPosition(
      damp(camPos.x, input.moveX * 3.5, 5, dt),
      damp(camPos.y, targetY, 5, dt),
      damp(camPos.z, targetZ, 5, dt)
    );
    this.ctx.camera.lookAt(0, 0, -1);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    this.slots = [];
    this.creepers = [];
    this.shots = [];
  }
}
