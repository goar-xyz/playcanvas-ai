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

interface RivalDrone {
  entity: pc.Entity;
  x: number;
  z: number;
  speed: number;
  laneTarget: number;
  width: number;
  active: boolean;
}

interface TrackItem {
  entity: pc.Entity;
  x: number;
  z: number;
  kind: 'boost' | 'orb';
  collected: boolean;
}

export class VelocityDriftEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private player!: pc.Entity;
  private roadTiles: pc.Entity[] = [];
  private archFrames: pc.Entity[] = [];
  private rivals: RivalDrone[] = [];
  private items: TrackItem[] = [];
  private rng = createSeededRandom(1);

  private playerX = 0;
  private playerVx = 0;
  private speed = 34;
  private boostEnergy = 100;
  private boosting = false;
  private distance = 0;
  private score = 0;
  private combo = 1;
  private shield = 3;
  private invulnTimer = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private halfWidth = 7.5;
  private speedMult = 1;
  private camFovBase = 62;
  private camMode: StudioConfig['cameraMode'] = 'standard';

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    const { worldRoot, template, pbr, studio } = ctx;
    this.rng = createSeededRandom(template.params.seed);
    this.halfWidth = 7.6 * template.params.trackWidth;
    this.applyStudio(studio);

    const trackMat = pbr.createMaterial({
      hex: template.palette.ground,
      role: 'ground',
      metalness: 0.35,
      gloss: 0.75,
      texture: 'track',
      tiling: [1, 4],
      accentForTex: studio.accentHex,
    });
    const pylonMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
    });
    const accentMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 2.1,
    });
    const hazardMat = pbr.createMaterial({
      hex: '#EF4444',
      role: 'hazard',
      emissiveHex: '#EF4444',
      emissiveIntensity: 1.9,
    });
    const rivalHullMat = pbr.createMaterial({
      hex: '#242936',
      role: 'secondary',
      finish: studio.finishId,
    });

    // Endless road deck segments
    const tileLen = 28;
    for (let i = 0; i < 8; i++) {
      const tile = new pc.Entity(`RoadTile_${i}`);
      tile.addComponent('render', {
        type: 'box',
        material: trackMat,
        castShadows: false,
        receiveShadows: true,
      });
      tile.setLocalScale(this.halfWidth * 2, 0.5, tileLen);
      tile.setPosition(0, -0.25, -i * tileLen + 14);
      worldRoot.addChild(tile);
      this.roadTiles.push(tile);
    }

    // Architectural side arches & horizon pylons
    const archSpacing = 22;
    for (let i = 0; i < 9; i++) {
      const arch = new pc.Entity(`Arch_${i}`);
      const span = this.halfWidth + 1.3;
      pbr.addPart(arch, 'box', [-span, 2.8, 0], [0.9, 6.2, 1.1], pylonMat);
      pbr.addPart(arch, 'box', [span, 2.8, 0], [0.9, 6.2, 1.1], pylonMat);
      if (template.params.variantStyle % 2 === 0 || i % 2 === 0) {
        pbr.addPart(arch, 'box', [0, 5.9, 0], [span * 2 + 1.2, 0.5, 0.9], pylonMat);
        pbr.addPart(arch, 'box', [0, 5.58, 0], [span * 1.6, 0.14, 0.2], accentMat, undefined, false);
      } else {
        pbr.addPart(arch, 'box', [-span + 0.5, 4.2, 0], [0.16, 2.6, 0.2], accentMat, undefined, false);
        pbr.addPart(arch, 'box', [span - 0.5, 4.2, 0], [0.16, 2.6, 0.2], accentMat, undefined, false);
      }
      arch.setPosition(0, 0, -i * archSpacing);
      worldRoot.addChild(arch);
      this.archFrames.push(arch);
    }

    // Composite player hover racer
    this.player = pbr.buildHoverRacer(
      template.palette.primary,
      template.palette.secondary,
      studio.accentHex,
      studio.finishId
    );
    worldRoot.addChild(this.player);

    // Rival traffic hover drones
    const rivalCount = Math.round(7 + template.params.hazardDensity * 4);
    for (let i = 0; i < rivalCount; i++) {
      const e = new pc.Entity(`Rival_${i}`);
      pbr.addPart(e, 'box', [0, 0.52, 0], [1.45, 0.58, 2.4], rivalHullMat);
      pbr.addPart(e, 'box', [0, 0.9, 0.15], [0.95, 0.28, 1.15], pylonMat);
      pbr.addPart(e, 'box', [0, 0.52, 1.24], [1.1, 0.18, 0.12], hazardMat, undefined, false);
      pbr.addPart(e, 'box', [-0.78, 0.45, 0], [0.14, 0.16, 1.9], hazardMat, undefined, false);
      pbr.addPart(e, 'box', [0.78, 0.45, 0], [0.14, 0.16, 1.9], hazardMat, undefined, false);
      worldRoot.addChild(e);
      const x = (this.rng() * 2 - 1) * (this.halfWidth - 1.8);
      const z = -34 - i * (22 / template.params.hazardDensity);
      e.setPosition(x, 0, z);
      this.rivals.push({
        entity: e,
        x,
        z,
        speed: 10 + this.rng() * 12,
        laneTarget: x,
        width: 1.5,
        active: true,
      });
    }

    // Boost chevrons & energy orbs
    for (let i = 0; i < 10; i++) {
      const isBoost = i % 3 === 0;
      const e = new pc.Entity(`Item_${i}`);
      if (isBoost) {
        pbr.addPart(e, 'box', [0, 0.08, 0], [2.2, 0.08, 3.6], accentMat, undefined, false);
      } else {
        pbr.addPart(e, 'sphere', [0, 0.85, 0], [0.78, 0.78, 0.78], accentMat, undefined, false);
      }
      const x = (this.rng() * 2 - 1) * (this.halfWidth - 2.0);
      const z = -26 - i * 19;
      e.setPosition(x, 0, z);
      worldRoot.addChild(e);
      this.items.push({ entity: e, x, z, kind: isBoost ? 'boost' : 'orb', collected: false });
    }

    this.resetState();
  }

  private resetState(): void {
    this.playerX = 0;
    this.playerVx = 0;
    this.speed = 32 * this.ctx.template.params.baseSpeed;
    this.boostEnergy = 100;
    this.boosting = false;
    this.distance = 0;
    this.score = 0;
    this.combo = 1;
    this.shield = 3;
    this.invulnTimer = 0;
    this.elapsed = 0;
    this.player.setPosition(0, 0.1, 0);
    this.player.setEulerAngles(0, 0, 0);

    this.rivals.forEach((r, i) => {
      r.x = (this.rng() * 2 - 1) * (this.halfWidth - 1.8);
      r.z = -38 - i * (21 / this.ctx.template.params.hazardDensity);
      r.laneTarget = r.x;
      r.entity.setPosition(r.x, 0, r.z);
    });
    this.items.forEach((it, i) => {
      it.x = (this.rng() * 2 - 1) * (this.halfWidth - 2);
      it.z = -24 - i * 19;
      it.collected = false;
      it.entity.enabled = true;
      it.entity.setPosition(it.x, 0, it.z);
    });

    this.pushHud();
  }

  public startRun(): void {
    this.resetState();
    arcadeAudio.playBoost();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.camFovBase = config.cameraFov;
    this.camMode = config.cameraMode;
  }

  private pushHud(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: this.shield,
      maxHealth: 3,
      metricLabel: 'Speed',
      metricValue: `${Math.round(this.speed * 7.2)} km/h`,
      secondaryLabel: 'Boost',
      secondaryValue: `${Math.round(this.boostEnergy)}%`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const orbitX = Math.sin(this.elapsed * 0.45) * 6.5;
      const orbitZ = Math.cos(this.elapsed * 0.45) * 7.5 + 2.5;
      this.ctx.camera.setPosition(orbitX, 3.8, orbitZ);
      this.ctx.camera.lookAt(0, 0.6, -3);
      this.player.setPosition(0, 0.18 + Math.sin(this.elapsed * 2.5) * 0.08, 0);
      this.player.setEulerAngles(0, Math.sin(this.elapsed * 0.8) * 8, Math.sin(this.elapsed * 1.1) * 5);
      return;
    }

    if (phase !== 'playing') return;

    const baseTarget =
      (34 + Math.min(28, this.distance * 0.012)) *
      this.ctx.template.params.baseSpeed *
      this.speedMult;

    const wantBoost = (input.primaryHeld || input.primaryBuffer > 0) && this.boostEnergy > 8;
    if (wantBoost && !this.boosting) {
      arcadeAudio.playBoost();
    }
    this.boosting = wantBoost;
    if (this.boosting) {
      this.boostEnergy = Math.max(0, this.boostEnergy - 36 * dt);
    } else {
      this.boostEnergy = Math.min(100, this.boostEnergy + 13 * dt);
    }

    const driftBonus = input.secondaryHeld ? 1.38 : 1.0;
    const targetSpeed = this.boosting ? baseTarget * 1.48 : baseTarget;
    this.speed = damp(this.speed, targetSpeed, 5.5, dt);

    const steerForce = 26 * this.ctx.template.params.turnIntensity * driftBonus;
    this.playerVx = damp(this.playerVx, input.moveX * steerForce, input.secondaryHeld ? 6.5 : 10, dt);
    this.playerX = clamp(this.playerX + this.playerVx * dt, -(this.halfWidth - 1.3), this.halfWidth - 1.3);

    const hoverY = 0.14 + Math.sin(this.elapsed * 9) * 0.05;
    this.player.setPosition(this.playerX, hoverY, 0);
    const roll = clamp(-this.playerVx * 1.45, -28, 28);
    const yaw = clamp(-this.playerVx * 0.65, -15, 15);
    this.player.setEulerAngles(this.boosting ? 2.5 : 0, yaw, roll);

    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      this.player.enabled = Math.floor(this.invulnTimer * 18) % 2 === 0 || this.invulnTimer <= 0.05;
    } else {
      this.player.enabled = true;
    }

    const forwardStep = this.speed * dt;
    this.distance += forwardStep;
    this.score += forwardStep * (this.boosting ? 2.2 : 1.1) * (1 + (this.combo - 1) * 0.15);

    // Scroll road tiles
    const tileLen = 28;
    for (const tile of this.roadTiles) {
      const p = tile.getPosition();
      let nz = p.z + forwardStep;
      if (nz > tileLen) nz -= tileLen * this.roadTiles.length;
      tile.setPosition(p.x, p.y, nz);
    }

    // Scroll architectural arches
    const archSpan = 22 * this.archFrames.length;
    for (const arch of this.archFrames) {
      const p = arch.getPosition();
      let nz = p.z + forwardStep;
      if (nz > 16) nz -= archSpan;
      arch.setPosition(0, 0, nz);
    }

    // Update items
    for (const it of this.items) {
      it.z += forwardStep;
      if (it.kind === 'orb') {
        it.entity.rotate(0, 140 * dt, 0);
      }
      if (it.z > 12) {
        it.z -= 190;
        it.x = (this.rng() * 2 - 1) * (this.halfWidth - 2.0);
        it.collected = false;
        it.entity.enabled = true;
      }
      it.entity.setPosition(it.x, 0, it.z);

      if (!it.collected && Math.abs(it.z) < 2.2 && Math.abs(it.x - this.playerX) < 1.8) {
        it.collected = true;
        if (it.kind === 'boost') {
          this.boostEnergy = Math.min(100, this.boostEnergy + 35);
          this.speed += 12;
          this.score += 180 * this.combo;
          this.combo = Math.min(12, this.combo + 1);
          arcadeAudio.playBoost();
        } else {
          it.entity.enabled = false;
          this.score += 140 * this.combo;
          this.combo = Math.min(12, this.combo + 1);
          arcadeAudio.playCollect(this.combo);
        }
        this.ctx.particles.burst(it.x, 0.7, 0, 10, 7, 0.22);
      }
    }

    // Update rival traffic drones
    for (const r of this.rivals) {
      const relSpeed = Math.max(10, this.speed - r.speed);
      r.z += relSpeed * dt;
      // Subtle lane weave on higher difficulty
      if (this.ctx.template.difficulty >= 3 && r.z > -70 && r.z < -20) {
        r.x = damp(r.x, r.laneTarget, 1.2, dt);
      }
      if (r.z > 14) {
        r.z = -145 - this.rng() * 55;
        r.x = (this.rng() * 2 - 1) * (this.halfWidth - 1.8);
        r.laneTarget = clamp(r.x + (this.rng() - 0.5) * 4.5, -(this.halfWidth - 1.8), this.halfWidth - 1.8);
      }
      r.entity.setPosition(r.x, 0, r.z);

      // Near-miss combo bonus
      if (Math.abs(r.z) < 0.8 && Math.abs(r.x - this.playerX) < 2.8 && Math.abs(r.x - this.playerX) >= 1.55) {
        this.score += 40 * dt * 20;
      }

      // Collision check
      if (this.invulnTimer <= 0 && Math.abs(r.z) < 2.15 && Math.abs(r.x - this.playerX) < 1.52) {
        this.shield -= 1;
        this.combo = 1;
        this.invulnTimer = 1.35;
        this.speed *= 0.68;
        r.z = -150;
        this.ctx.particles.burst(this.playerX, 0.6, 0, 18, 10, 0.28);
        this.ctx.triggerShake(0.65);
        this.ctx.triggerHitstop(0.055);
        arcadeAudio.playHit(true);

        if (this.shield <= 0) {
          this.player.enabled = true;
          this.pushHud();
          this.ctx.finishRun('gameover', Math.round(this.score), 'Hull Depleted');
          return;
        }
      }
    }

    // Smooth camera choreography
    const camComp = this.ctx.camera.camera;
    if (camComp) {
      const targetFov = this.camFovBase + (this.boosting ? 11 : 0);
      camComp.fov = damp(camComp.fov, targetFov, 6, dt);
    }
    const camPos = this.ctx.camera.getPosition();
    if (this.camMode === 'overhead') {
      this.ctx.camera.setPosition(
        damp(camPos.x, this.playerX * 0.4, 6, dt),
        damp(camPos.y, 14.5, 6, dt),
        damp(camPos.z, 9.5, 6, dt)
      );
      this.ctx.camera.lookAt(this.playerX * 0.4, 0, -14);
    } else {
      const dynX = this.camMode === 'dynamic' ? this.playerX * 0.72 : this.playerX * 0.45;
      const dynY = this.camMode === 'dynamic' ? 3.2 : 4.2;
      const dynZ = this.camMode === 'dynamic' ? 6.6 : 7.8;
      this.ctx.camera.setPosition(
        damp(camPos.x, dynX, 8, dt),
        damp(camPos.y, dynY, 6, dt),
        damp(camPos.z, dynZ, 6, dt)
      );
      this.ctx.camera.lookAt(this.playerX * 0.5, 0.7, -18);
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    this.roadTiles = [];
    this.archFrames = [];
    this.rivals = [];
    this.items = [];
  }
}
