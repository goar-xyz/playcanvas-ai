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

interface FighterRig {
  root: pc.Entity;
  fallbackBody: pc.Entity;
  leftArm: pc.Entity;
  rightArm: pc.Entity;
  rightLeg: pc.Entity;
  telegraphRing: pc.Entity;
}

export class UfcOctagonEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private player!: FighterRig;
  private opponent!: FighterRig;

  private px = -2.6;
  private pz = 0;
  private ex = 2.6;
  private ez = 0;
  private playerHp = 100;
  private enemyHp = 100;
  private stamina = 100;
  private playerAttackTimer = 0;
  private playerAttackKind: 'jab' | 'kick' = 'jab';
  private enemyWindup = 0;
  private enemyCooldown = 1.1;
  private enemyStun = 0;
  private round = 1;
  private knockouts = 0;
  private score = 0;
  private combo = 1;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';
  private disposed = false;

  private readonly cageRadius = 7.2;

  private buildFighter(
    pbr: EngineContext['pbr'],
    shortsHex: string,
    gloveHex: string,
    finish: StudioConfig['finishId']
  ): FighterRig {
    const root = new pc.Entity('Fighter');
    const fallbackBody = new pc.Entity('FallbackFighter');
    root.addChild(fallbackBody);
    pbr.addContactShadow(root, 0.92, 0.05, 0.52);
    const skinMat = pbr.createMaterial({ hex: '#8F6A56', metalness: 0.1, gloss: 0.48, clearcoat: 0.22 });
    const shortsMat = pbr.createMaterial({ hex: shortsHex, finish, texture: 'carbon' });
    const gloveMat = pbr.createMaterial({
      hex: gloveHex,
      emissiveHex: gloveHex,
      emissiveIntensity: 1.1,
      metalness: 0.25,
      gloss: 0.82,
      clearcoat: 0.85,
    });

    pbr.addPart(fallbackBody, 'box', [0, 1.38, 0], [0.68, 0.78, 0.42], skinMat);
    pbr.addPart(fallbackBody, 'box', [0, 0.92, 0], [0.66, 0.34, 0.44], shortsMat);
    pbr.addPart(fallbackBody, 'sphere', [0, 1.98, 0], [0.42, 0.44, 0.42], skinMat);
    pbr.addPart(fallbackBody, 'box', [-0.2, 0.42, 0], [0.22, 0.76, 0.24], skinMat);

    const rightLeg = new pc.Entity('RightLeg');
    rightLeg.setLocalPosition(0.2, 0.8, 0);
    pbr.addPart(rightLeg, 'box', [0, -0.38, 0], [0.22, 0.76, 0.24], skinMat);
    fallbackBody.addChild(rightLeg);

    const leftArm = new pc.Entity('LeftArm');
    leftArm.setLocalPosition(-0.46, 1.56, 0);
    pbr.addPart(leftArm, 'box', [0, -0.22, -0.22], [0.18, 0.18, 0.56], skinMat);
    pbr.addPart(leftArm, 'sphere', [0, -0.22, -0.54], [0.28, 0.28, 0.32], gloveMat);
    fallbackBody.addChild(leftArm);

    const rightArm = new pc.Entity('RightArm');
    rightArm.setLocalPosition(0.46, 1.56, 0);
    pbr.addPart(rightArm, 'box', [0, -0.22, -0.22], [0.18, 0.18, 0.56], skinMat);
    pbr.addPart(rightArm, 'sphere', [0, -0.22, -0.54], [0.28, 0.28, 0.32], gloveMat);
    fallbackBody.addChild(rightArm);

    const telegraphRing = pbr.addPart(
      root,
      'cylinder',
      [0, 0.06, 0],
      [1.8, 0.05, 1.8],
      gloveMat,
      undefined,
      false
    );
    telegraphRing.enabled = false;

    return { root, fallbackBody, leftArm, rightArm, rightLeg, telegraphRing };
  }

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldRoot, template, pbr, studio } = ctx;
    this.applyStudio(studio);

    const matFloor = pbr.createMaterial({
      hex: '#1C222D',
      role: 'ground',
      texture: 'grid',
      tiling: [4, 4],
      metalness: 0.2,
      gloss: 0.48,
      clearcoat: 0.28,
    });
    const arenaFloorMat = pbr.createMaterial({
      hex: '#0D1119',
      texture: 'concrete',
      tiling: [10, 10],
      metalness: 0.28,
      gloss: 0.55,
    });
    const postMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
    });
    const fenceMat = pbr.createMaterial({
      hex: '#475569',
      texture: 'hex',
      tiling: [6, 2],
      metalness: 0.85,
      gloss: 0.65,
      opacity: 0.55,
    });
    const trussMat = pbr.createMaterial({
      hex: '#1E2534',
      texture: 'brushed',
      metalness: 0.9,
      gloss: 0.8,
    });
    const accentMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 2.1,
    });
    const spotLampMat = pbr.createMaterial({
      hex: '#FFFBEB',
      emissiveHex: '#FFFBEB',
      emissiveIntensity: 2.8,
    });

    // Arena floor & tiered championship stadium stands surrounding the Octagon
    pbr.addPart(worldRoot, 'box', [0, -1.15, 0], [54, 0.5, 54], arenaFloorMat, undefined, false);
    for (let tier = 0; tier < 3; tier++) {
      const r = 14.5 + tier * 3.8;
      const y = 0.2 + tier * 1.9;
      for (let s = 0; s < 12; s++) {
        const ang = (s / 12) * Math.PI * 2;
        const sx = Math.cos(ang) * r;
        const sz = Math.sin(ang) * r;
        const ry = (-ang * 180) / Math.PI;
        pbr.addPart(worldRoot, 'box', [sx, y, sz], [2.6, 1.5, r * 0.52], tier % 2 === 0 ? trussMat : postMat, [0, ry, 0], false);
      }
    }

    // Raised 8-sided Octagon mat & glowing center championship emblem
    pbr.addPart(worldRoot, 'cylinder', [0, -0.45, 0], [this.cageRadius * 2.18, 0.9, this.cageRadius * 2.18], matFloor);
    pbr.addPart(worldRoot, 'cylinder', [0, 0.02, 0], [5.4, 0.04, 5.4], accentMat, undefined, false);
    pbr.addPart(worldRoot, 'cylinder', [0, 0.04, 0], [4.8, 0.04, 4.8], matFloor, undefined, false);

    // Overhead championship lighting truss + 4 angled volumetric spotlight cones shining onto the mat
    pbr.addPart(worldRoot, 'cylinder', [0, 8.6, 0], [10.5, 0.35, 10.5], trussMat, undefined, false);
    pbr.addPart(worldRoot, 'cylinder', [0, 8.38, 0], [10.8, 0.14, 10.8], accentMat, undefined, false);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const lx = Math.cos(a) * 4.4;
      const lz = Math.sin(a) * 4.4;
      pbr.addPart(worldRoot, 'box', [lx, 8.2, lz], [1.4, 0.28, 0.75], spotLampMat, [0, (-a * 180) / Math.PI, 0], false);
      pbr.buildVolumetricBeam(worldRoot, [lx * 0.55, 4.1, lz * 0.55], 3.1, 8.4, '#FFF8E1', 0.09);
    }

    // 8 corner posts & translucent hex-mesh cage walls
    const sides = 8;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const na = ((i + 1) / sides) * Math.PI * 2;
      const x1 = Math.cos(a) * (this.cageRadius + 0.5);
      const z1 = Math.sin(a) * (this.cageRadius + 0.5);
      const x2 = Math.cos(na) * (this.cageRadius + 0.5);
      const z2 = Math.sin(na) * (this.cageRadius + 0.5);
      pbr.addPart(worldRoot, 'cylinder', [x1, 1.35, z1], [0.42, 2.7, 0.42], i % 2 === 0 ? accentMat : postMat);

      const mx = (x1 + x2) * 0.5;
      const mz = (z1 + z2) * 0.5;
      const segLen = Math.hypot(x2 - x1, z2 - z1);
      const rotY = (Math.atan2(x2 - x1, z2 - z1) * 180) / Math.PI;
      pbr.addPart(worldRoot, 'box', [mx, 2.45, mz], [0.16, 0.18, segLen], postMat, [0, rotY, 0]);
      pbr.addPart(worldRoot, 'box', [mx, 1.25, mz], [0.06, 2.2, segLen], fenceMat, [0, rotY, 0], false);
    }

    this.player = this.buildFighter(pbr, '#1E293B', studio.accentHex, studio.finishId);
    this.opponent = this.buildFighter(pbr, '#3F1D26', '#EF4444', studio.finishId);
    worldRoot.addChild(this.player.root);
    worldRoot.addChild(this.opponent.root);

    // Mount PlayCanvas Official XR Gallery architectural arena dome + rigged GLB fighters & cornermen!
    playCanvasVault
      .instantiateGlb(ctx.app, 'pc-xr-gallery', { targetSize: 52, position: [0, -1.15, 0] })
      .then((res) => {
        if (!this.disposed) worldRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    playCanvasVault
      .instantiateGlb(ctx.app, 'robot', {
        targetSize: 2.05,
        rotationY: Math.PI,
        autoPlayAnim: 'Punch',
      })
      .then((res) => {
        if (this.disposed) {
          res.root.destroy();
          return;
        }
        this.player.fallbackBody.enabled = false;
        this.player.root.addChild(res.root);
      })
      .catch(() => {});

    playCanvasVault
      .instantiateGlb(ctx.app, 'xbot', {
        targetSize: 2.05,
        rotationY: Math.PI,
        tintHex: '#EF4444',
        autoPlayAnim: true,
      })
      .then((res) => {
        if (this.disposed) {
          res.root.destroy();
          return;
        }
        this.opponent.fallbackBody.enabled = false;
        this.opponent.root.addChild(res.root);
      })
      .catch(() => {});

    const ringsideProps: Array<{ id: string; pos: [number, number, number]; size: number; yaw: number }> = [
      { id: 'rigged-figure', pos: [-9.2, -0.9, 0], size: 1.9, yaw: Math.PI * 0.5 },
      { id: 'rigged-simple', pos: [9.2, -0.9, 0], size: 1.9, yaw: -Math.PI * 0.5 },
      { id: 'brainstem', pos: [0, -0.9, -9.4], size: 1.95, yaw: 0 },
      { id: 'sheen-chair', pos: [-8.6, -0.9, 2.2], size: 1.2, yaw: Math.PI * 0.5 },
      { id: 'sheen-chair', pos: [8.6, -0.9, -2.2], size: 1.2, yaw: -Math.PI * 0.5 },
      { id: 'water-bottle', pos: [-8.3, -0.9, 1.4], size: 0.45, yaw: 0 },
      { id: 'barn-lamp', pos: [0, 7.6, 0], size: 1.6, yaw: 0 },
    ];
    for (const p of ringsideProps) {
      playCanvasVault
        .instantiateGlb(ctx.app, p.id, {
          targetSize: p.size,
          position: p.pos,
          rotationY: p.yaw,
          autoPlayAnim: true,
        })
        .then((res) => {
          if (!this.disposed) worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    this.resetState();
  }

  private resetRound(fullReset: boolean): void {
    this.px = -2.8;
    this.pz = 0;
    this.ex = 2.8;
    this.ez = 0;
    this.playerHp = 100;
    this.enemyHp = 100 + (this.round - 1) * 20;
    this.stamina = 100;
    this.playerAttackTimer = 0;
    this.enemyWindup = 0;
    this.enemyCooldown = 1.0;
    this.enemyStun = 0;
    if (fullReset) {
      this.round = 1;
      this.knockouts = 0;
      this.score = 0;
      this.combo = 1;
    }
    this.opponent.telegraphRing.enabled = false;
    this.pushHud();
  }

  private resetState(): void {
    this.elapsed = 0;
    this.resetRound(true);
  }

  public startRun(): void {
    this.resetState();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.camMode = config.cameraMode;
  }

  private pushHud(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: Math.ceil(this.playerHp / 20),
      maxHealth: 5,
      metricLabel: `Bout ${this.round}`,
      metricValue: `FOE ${Math.max(0, Math.round(this.enemyHp))}%`,
      secondaryLabel: 'You',
      secondaryValue: `HP ${Math.max(0, Math.round(this.playerHp))}% · KOs ${this.knockouts}`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = this.elapsed * 0.4;
      this.ctx.camera.setPosition(Math.sin(a) * 10.5, 5.2, Math.cos(a) * 10.5);
      this.ctx.camera.lookAt(0, 1.3, 0);
      this.player.root.setPosition(-2.2, 0, 0);
      this.player.root.setEulerAngles(0, -90, 0);
      this.opponent.root.setPosition(2.2, 0, 0);
      this.opponent.root.setEulerAngles(0, 90, 0);
      return;
    }

    if (phase !== 'playing') return;

    this.stamina = Math.min(100, this.stamina + 26 * dt);
    if (this.playerAttackTimer > 0) this.playerAttackTimer = Math.max(0, this.playerAttackTimer - dt);
    if (this.enemyStun > 0) this.enemyStun = Math.max(0, this.enemyStun - dt);

    // Player footwork inside octagon
    const moveSpd = 6.2 * this.ctx.template.params.baseSpeed * this.speedMult;
    this.px += input.moveX * moveSpd * dt;
    this.pz -= input.moveY * moveSpd * dt;
    const pDist = Math.hypot(this.px, this.pz);
    if (pDist > this.cageRadius - 1.1) {
      this.px = (this.px / pDist) * (this.cageRadius - 1.1);
      this.pz = (this.pz / pDist) * (this.cageRadius - 1.1);
    }

    const dist = Math.hypot(this.ex - this.px, this.ez - this.pz) || 0.01;
    const nx = (this.ex - this.px) / dist;
    const nz = (this.ez - this.pz) / dist;

    // Player strikes: Primary = Jab/Cross, Secondary = Heavy Roundhouse Kick
    if ((input.primaryJustPressed || input.primaryBuffer > 0) && this.playerAttackTimer <= 0 && this.stamina >= 12) {
      this.playerAttackTimer = 0.26;
      this.playerAttackKind = 'jab';
      this.stamina -= 12;
      input.primaryBuffer = 0;
      if (dist < 2.65) {
        const dmg = this.enemyWindup > 0 ? 22 : 14; // Counter-hit bonus!
        this.enemyHp -= dmg;
        this.enemyStun = 0.25;
        this.enemyWindup = 0;
        this.opponent.telegraphRing.enabled = false;
        this.ex += nx * 0.65;
        this.ez += nz * 0.65;
        this.combo = Math.min(12, this.combo + 1);
        this.score += dmg * 12 * this.combo;
        this.ctx.particles.burst(this.ex, 1.5, this.ez, 10, 7, 0.2);
        this.ctx.triggerShake(0.24);
        arcadeAudio.playHit(false);
      } else {
        arcadeAudio.playDash();
      }
    } else if ((input.secondaryJustPressed || input.secondaryBuffer > 0) && this.playerAttackTimer <= 0 && this.stamina >= 24) {
      this.playerAttackTimer = 0.42;
      this.playerAttackKind = 'kick';
      this.stamina -= 24;
      input.secondaryBuffer = 0;
      if (dist < 3.15) {
        const dmg = 26;
        this.enemyHp -= dmg;
        this.enemyStun = 0.45;
        this.enemyWindup = 0;
        this.opponent.telegraphRing.enabled = false;
        this.ex += nx * 1.4;
        this.ez += nz * 1.4;
        this.combo = Math.min(12, this.combo + 1);
        this.score += 360 * this.combo;
        this.ctx.particles.burst(this.ex, 1.6, this.ez, 18, 10, 0.26);
        this.ctx.triggerShake(0.48);
        this.ctx.triggerHitstop(0.055);
        arcadeAudio.playHit(true);
      } else {
        arcadeAudio.playDash();
      }
    }

    // Check KO!
    if (this.enemyHp <= 0) {
      this.knockouts += 1;
      this.round += 1;
      this.score += 750;
      this.ctx.particles.burst(this.ex, 1.5, this.ez, 28, 12, 0.32);
      this.ctx.triggerShake(0.65);
      arcadeAudio.playVictory();
      this.resetRound(false);
      return;
    }

    // Opponent AI with clear red telegraph windup
    if (this.enemyStun <= 0) {
      if (this.enemyWindup > 0) {
        this.enemyWindup -= dt;
        this.opponent.telegraphRing.enabled = true;
        if (this.enemyWindup <= 0) {
          this.opponent.telegraphRing.enabled = false;
          this.enemyCooldown = Math.max(0.75, 1.5 / this.ctx.template.params.hazardDensity);
          if (dist < 2.75) {
            // Backing away halves damage (guard)
            const guarding = input.moveX * nx + -input.moveY * nz < -0.25;
            const dmg = guarding ? 6 : 18;
            this.playerHp -= dmg;
            if (!guarding) this.combo = 1;
            this.px -= nx * (guarding ? 0.4 : 1.0);
            this.pz -= nz * (guarding ? 0.4 : 1.0);
            this.ctx.triggerShake(guarding ? 0.18 : 0.5);
            this.ctx.particles.burst(this.px, 1.5, this.pz, 12, 8, 0.22);
            arcadeAudio.playHit(!guarding);
            if (this.playerHp <= 0) {
              this.playerHp = 0;
              this.pushHud();
              this.ctx.finishRun('gameover', Math.round(this.score), 'Knocked Out in Octagon');
              return;
            }
          }
        }
      } else {
        const aiSpd = (3.4 + this.round * 0.28) * this.ctx.template.params.baseSpeed * this.speedMult;
        if (dist > 2.25) {
          this.ex -= nx * aiSpd * dt;
          this.ez -= nz * aiSpd * dt;
        } else {
          this.ex += -nz * 2.2 * Math.sin(this.elapsed * 2) * dt;
          this.ez += nx * 2.2 * Math.sin(this.elapsed * 2) * dt;
        }
        this.enemyCooldown -= dt;
        if (dist < 2.7 && this.enemyCooldown <= 0) {
          this.enemyWindup = Math.max(0.32, 0.52 / this.ctx.template.params.hazardDensity);
        }
      }
    }

    // Constrain enemy inside octagon
    const eDist = Math.hypot(this.ex, this.ez);
    if (eDist > this.cageRadius - 1.1) {
      this.ex = (this.ex / eDist) * (this.cageRadius - 1.1);
      this.ez = (this.ez / eDist) * (this.cageRadius - 1.1);
    }

    // Prevent fighter overlap
    const sep = Math.hypot(this.ex - this.px, this.ez - this.pz);
    if (sep < 1.3 && sep > 0.001) {
      const push = (1.3 - sep) * 0.5;
      const sx = (this.ex - this.px) / sep;
      const sz = (this.ez - this.pz) / sep;
      this.px -= sx * push;
      this.pz -= sz * push;
      this.ex += sx * push;
      this.ez += sz * push;
    }

    // Pose & animate fighters facing each other
    const pYaw = (Math.atan2(-(this.ex - this.px), -(this.ez - this.pz)) * 180) / Math.PI;
    const eYaw = (Math.atan2(-(this.px - this.ex), -(this.pz - this.ez)) * 180) / Math.PI;
    const bob = Math.abs(Math.sin(this.elapsed * 6)) * 0.06;

    this.player.root.setPosition(this.px, bob, this.pz);
    this.player.root.setEulerAngles(0, pYaw, 0);
    const punchExt = this.playerAttackTimer > 0 && this.playerAttackKind === 'jab' ? -0.62 : 0;
    const kickExt = this.playerAttackTimer > 0 && this.playerAttackKind === 'kick' ? 78 : 0;
    this.player.rightArm.setLocalPosition(0.46, 1.56, punchExt);
    this.player.rightLeg.setLocalEulerAngles(kickExt, 0, 0);

    this.opponent.root.setPosition(this.ex, bob, this.ez);
    this.opponent.root.setEulerAngles(0, eYaw, this.enemyStun > 0 ? -14 : 0);
    this.opponent.leftArm.setLocalPosition(-0.46, 1.56, this.enemyWindup > 0 ? 0.25 : 0);

    // Broadcast-style octagon camera framing both fighters
    const midX = (this.px + this.ex) * 0.5;
    const midZ = (this.pz + this.ez) * 0.5;
    const camPos = this.ctx.camera.getPosition();
    const cy = this.camMode === 'overhead' ? 12.5 : 4.8;
    const cz = this.camMode === 'dynamic' ? midZ + 7.4 : midZ + 9.4;
    this.ctx.camera.setPosition(
      damp(camPos.x, midX, 6, dt),
      damp(camPos.y, cy, 6, dt),
      damp(camPos.z, cz, 6, dt)
    );
    this.ctx.camera.lookAt(midX, 1.3, midZ);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    this.disposed = true;
  }
}
