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

interface SkyPlatform {
  entity: pc.Entity;
  x: number;
  y: number;
  z: number;
  w: number;
  l: number;
  oscAmp: number;
  oscFreq: number;
  baseX: number;
  isSpring: boolean;
}

interface SkyShard {
  entity: pc.Entity;
  x: number;
  y: number;
  z: number;
  collected: boolean;
}

export class ApexStriderEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private runner!: { root: pc.Entity; leftLeg: pc.Entity; rightLeg: pc.Entity };
  private runnerModel: pc.Entity | null = null;
  private platforms: SkyPlatform[] = [];
  private shards: SkyShard[] = [];
  private rng = createSeededRandom(5);

  private px = 0;
  private py = 0.6;
  private pz = 0;
  private vx = 0;
  private vy = 0;
  private forwardSpeed = 14;
  private grounded = true;
  private coyoteTimer = 0;
  private airDashReady = true;
  private dashTimer = 0;
  private score = 0;
  private combo = 1;
  private distance = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private gravityMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';
  private disposed = false;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldRoot, template, pbr, studio } = ctx;
    this.rng = createSeededRandom(template.params.seed);
    this.applyStudio(studio);

    const platMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
    });
    const springMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 2.0,
    });
    const edgeMat = pbr.createMaterial({
      hex: template.palette.secondary,
      role: 'secondary',
      finish: studio.finishId,
    });

    this.runner = pbr.buildStriderRunner(
      template.palette.primary,
      template.palette.secondary,
      studio.accentHex,
      studio.finishId
    );
    worldRoot.addChild(this.runner.root);

    // Upgrade runner live to PlayCanvas multi-clip animated Bitmoji + skyline vistas!
    playCanvasVault
      .instantiateGlb(ctx.app, 'pc-bitmoji', {
        targetSize: 1.85,
        rotationY: Math.PI,
        autoPlayAnim: 'Run',
      })
      .then((res) => {
        if (this.disposed) {
          res.root.destroy();
          return;
        }
        for (const ch of [...this.runner.root.children]) {
          if (ch instanceof pc.Entity && ch.name !== 'ContactShadow') {
            ch.enabled = false;
          }
        }
        this.runnerModel = res.modelEntity;
        this.runner.root.addChild(res.root);
      })
      .catch(() => {});

    const skyVistas: Array<{ id: string; pos: [number, number, number]; size: number; yaw?: number }> = [
      { id: 'littlest-tokyo', pos: [-22, -4.5, -36], size: 24, yaw: 0.45 },
      { id: 'virtual-city', pos: [24, -6.5, -52], size: 32, yaw: -0.4 },
      { id: 'pc-portal', pos: [0, 0.05, -7.5], size: 4.8 },
    ];
    for (const sv of skyVistas) {
      playCanvasVault
        .instantiateGlb(ctx.app, sv.id, {
          targetSize: sv.size,
          position: sv.pos,
          rotationY: sv.yaw ?? 0,
          autoPlayAnim: true,
        })
        .then((res) => {
          if (!this.disposed) worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    // Pre-generate 16 floating architectural platforms
    let cursorZ = 0;
    for (let i = 0; i < 16; i++) {
      const isStart = i === 0;
      const w = isStart ? 6.2 : (3.4 + this.rng() * 2.2) * template.params.trackWidth;
      const l = isStart ? 16 : 6.5 + this.rng() * 4.5;
      const x = isStart ? 0 : (this.rng() * 2 - 1) * 4.2;
      const y = isStart ? 0 : (this.rng() - 0.45) * 1.8;
      const isSpring = !isStart && i % 5 === 0;

      const e = new pc.Entity(`Platform_${i}`);
      pbr.addPart(e, 'box', [0, -0.45, 0], [w, 0.9, l], platMat);
      pbr.addPart(e, 'box', [0, -0.02, 0], [w * 0.96, 0.08, l * 0.96], isSpring ? springMat : edgeMat, undefined, false);
      e.setPosition(x, y, cursorZ);
      worldRoot.addChild(e);

      this.platforms.push({
        entity: e,
        x,
        y,
        z: cursorZ,
        w,
        l,
        oscAmp: !isStart && i % 3 === 0 ? 1.8 * template.params.hazardDensity : 0,
        oscFreq: 1.4 + (i % 3) * 0.35,
        baseX: x,
        isSpring,
      });

      if (!isStart) {
        const sh = new pc.Entity(`Shard_${i}`);
        pbr.addPart(sh, 'box', [0, 0, 0], [0.52, 0.9, 0.52], springMat, [20, 45, 20], false);
        sh.setPosition(x, y + 1.4, cursorZ);
        worldRoot.addChild(sh);
        this.shards.push({ entity: sh, x, y: y + 1.4, z: cursorZ, collected: false });
      }

      cursorZ -= l * 0.5 + 4.8 + this.rng() * 2.8;
    }

    this.resetState();
  }

  private resetState(): void {
    this.px = 0;
    this.py = 0.2;
    this.pz = 0;
    this.vx = 0;
    this.vy = 0;
    this.forwardSpeed = 13.5 * this.ctx.template.params.baseSpeed;
    this.grounded = true;
    this.coyoteTimer = 0.14;
    this.airDashReady = true;
    this.dashTimer = 0;
    this.score = 0;
    this.combo = 1;
    this.distance = 0;
    this.elapsed = 0;

    let cursorZ = 0;
    this.platforms.forEach((p, i) => {
      const isStart = i === 0;
      p.baseX = isStart ? 0 : (this.rng() * 2 - 1) * 4.0;
      p.x = p.baseX;
      p.y = isStart ? 0 : (this.rng() - 0.45) * 1.6;
      p.z = cursorZ;
      p.entity.setPosition(p.x, p.y, p.z);
      cursorZ -= p.l * 0.5 + 5.2 + this.rng() * 2.5;
    });

    this.shards.forEach((sh, i) => {
      const plat = this.platforms[i + 1];
      if (!plat) return;
      sh.x = plat.x;
      sh.y = plat.y + 1.45;
      sh.z = plat.z;
      sh.collected = false;
      sh.entity.enabled = true;
      sh.entity.setPosition(sh.x, sh.y, sh.z);
    });

    this.runner.root.setPosition(0, 0.2, 0);
    this.pushHud();
  }

  public startRun(): void {
    this.resetState();
    arcadeAudio.playJump();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.gravityMult = config.gravityScale;
    this.camMode = config.cameraMode;
  }

  private pushHud(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: this.airDashReady ? 2 : 1,
      maxHealth: 2,
      metricLabel: 'Distance',
      metricValue: `${Math.round(this.distance)}m`,
      secondaryLabel: 'Air Dash',
      secondaryValue: this.airDashReady ? 'Ready' : 'Recharging',
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = this.elapsed * 0.45;
      this.ctx.camera.setPosition(Math.sin(a) * 6.5, 4.2, Math.cos(a) * 6.5 + 2);
      this.ctx.camera.lookAt(0, 1.2, -3);
      this.runner.leftLeg.setLocalEulerAngles(Math.sin(this.elapsed * 5) * 18, 0, 0);
      this.runner.rightLeg.setLocalEulerAngles(-Math.sin(this.elapsed * 5) * 18, 0, 0);
      return;
    }

    if (phase !== 'playing') return;

    const targetSpd =
      (13.8 + Math.min(10, this.distance * 0.014)) *
      this.ctx.template.params.baseSpeed *
      this.speedMult;
    this.forwardSpeed = damp(this.forwardSpeed, this.dashTimer > 0 ? targetSpd * 1.75 : targetSpd, 8, dt);

    // Lateral steering
    this.vx = damp(this.vx, input.moveX * 11.5 * this.ctx.template.params.turnIntensity, 11, dt);
    this.px = clamp(this.px + this.vx * dt, -7.2, 7.2);

    // Air dash
    if ((input.secondaryJustPressed || input.secondaryBuffer > 0) && this.airDashReady) {
      this.airDashReady = false;
      this.dashTimer = 0.24;
      this.vy = Math.max(this.vy, 3.2);
      this.ctx.particles.burst(this.px, this.py + 1.0, 0, 12, 8, 0.22);
      arcadeAudio.playDash();
    }
    if (this.dashTimer > 0) this.dashTimer = Math.max(0, this.dashTimer - dt);

    // Jump with coyote time & input buffer
    if (this.grounded) {
      this.coyoteTimer = 0.13;
      this.airDashReady = true;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if ((input.primaryJustPressed || input.primaryBuffer > 0) && this.coyoteTimer > 0) {
      this.vy = 11.4;
      this.grounded = false;
      this.coyoteTimer = 0;
      input.primaryBuffer = 0;
      this.runnerModel?.anim?.baseLayer?.transition('Jump', 0.1);
      this.ctx.particles.burst(this.px, this.py, 0, 8, 5, 0.18);
      arcadeAudio.playJump();
    }

    // Gravity & vertical step
    if (this.dashTimer <= 0) {
      this.vy -= 28 * this.ctx.template.params.gravity * this.gravityMult * dt;
    }
    const prevY = this.py;
    this.py += this.vy * dt;

    // Scroll platforms toward player
    const stepZ = this.forwardSpeed * dt;
    this.distance += stepZ;
    this.score += stepZ * 1.4;

    let minZ = 0;
    for (const p of this.platforms) {
      if (p.z < minZ) minZ = p.z;
    }

    this.grounded = false;
    for (const p of this.platforms) {
      p.z += stepZ;
      if (p.oscAmp > 0) {
        p.x = p.baseX + Math.sin(this.elapsed * p.oscFreq + p.baseX) * p.oscAmp;
      }
      if (p.z > 14) {
        p.z = minZ - (p.l * 0.5 + 5.2 + this.rng() * 3.0);
        minZ = p.z;
        p.baseX = (this.rng() * 2 - 1) * 4.2;
        p.x = p.baseX;
        p.y = (this.rng() - 0.45) * 1.8;
      }
      p.entity.setPosition(p.x, p.y, p.z);

      // Landing check
      if (
        this.vy <= 0 &&
        Math.abs(this.px - p.x) <= p.w * 0.5 + 0.38 &&
        Math.abs(p.z) <= p.l * 0.5 + 0.45 &&
        prevY >= p.y - 0.4 &&
        this.py <= p.y + 0.12
      ) {
        this.py = p.y;
        if (p.isSpring) {
          this.vy = 15.8;
          this.grounded = false;
          this.airDashReady = true;
          this.score += 120;
          this.ctx.particles.burst(this.px, this.py + 0.2, 0, 14, 8, 0.22);
          arcadeAudio.playBoost();
        } else {
          if (!this.grounded) {
            this.runnerModel?.anim?.baseLayer?.transition('Run', 0.14);
          }
          this.vy = 0;
          this.grounded = true;
        }
      }
    }

    // Update collectible shards
    for (let i = 0; i < this.shards.length; i++) {
      const sh = this.shards[i];
      const plat = this.platforms[i + 1];
      if (!plat) continue;
      sh.z = plat.z;
      sh.x = plat.x;
      sh.y = plat.y + 1.4;
      if (plat.z < -70) {
        sh.collected = false;
        sh.entity.enabled = true;
      }
      sh.entity.setPosition(sh.x, sh.y, sh.z);
      sh.entity.rotate(0, 150 * dt, 0);

      if (!sh.collected && Math.abs(sh.z) < 1.3 && Math.hypot(sh.x - this.px, sh.y - (this.py + 1)) < 1.55) {
        sh.collected = true;
        sh.entity.enabled = false;
        this.score += 180 * this.combo;
        this.combo = Math.min(10, this.combo + 1);
        this.ctx.particles.burst(sh.x, sh.y, 0, 12, 7, 0.22);
        arcadeAudio.playCollect(this.combo);
      }
    }

    // Fall into abyss
    if (this.py < -7.5) {
      this.ctx.triggerShake(0.5);
      arcadeAudio.playHit(true);
      this.pushHud();
      this.ctx.finishRun('gameover', Math.round(this.score), 'Fell Off Skyway');
      return;
    }

    // Animate runner stride
    this.runner.root.setPosition(this.px, this.py, 0);
    this.runner.root.setEulerAngles(this.dashTimer > 0 ? -24 : -8, 0, clamp(-this.vx * 1.8, -22, 22));
    const stride = this.grounded ? Math.sin(this.elapsed * 14) * 38 : 26;
    this.runner.leftLeg.setLocalEulerAngles(stride, 0, 0);
    this.runner.rightLeg.setLocalEulerAngles(-stride, 0, 0);

    // Camera follow
    const camPos = this.ctx.camera.getPosition();
    const cy = this.camMode === 'overhead' ? this.py + 12 : this.py + 4.4;
    const cz = this.camMode === 'dynamic' ? 6.8 : 8.4;
    this.ctx.camera.setPosition(
      damp(camPos.x, this.px * 0.55, 7, dt),
      damp(camPos.y, cy, 6, dt),
      damp(camPos.z, cz, 6, dt)
    );
    this.ctx.camera.lookAt(this.px * 0.45, this.py + 1.1, -12);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.runnerModel = null;
    this.platforms = [];
    this.shards = [];
  }
}
