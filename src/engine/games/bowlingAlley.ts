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

interface BowlingPin {
  entity: pc.Entity;
  x: number;
  z: number;
  vx: number;
  vz: number;
  rotX: number;
  rotZ: number;
  fallen: boolean;
  counted: boolean;
}

type LanePhase = 'aim' | 'power' | 'rolling' | 'settling';

export class BowlingAlleyEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private ballEntity!: pc.Entity;
  private aimArrow!: pc.Entity;
  private pins: BowlingPin[] = [];

  private lanePhase: LanePhase = 'aim';
  private aimX = 0;
  private hookBias = 0;
  private meter = 0.5;
  private meterDir = 1;

  private ballX = 0;
  private ballZ = 10.5;
  private ballVx = 0;
  private ballVz = 0;
  private ballSpin = 0;
  private ballRollAngle = 0;
  private settleTimer = 0;

  private frame = 1;
  private rollInFrame = 1;
  private firstRollPins = 0;
  private score = 0;
  private streak = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';
  private disposed = false;

  private readonly pinZBase = -11.5;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldRoot, template, pbr, studio } = ctx;
    this.applyStudio(studio);

    const woodMat = pbr.createMaterial({
      hex: template.palette.ground,
      role: 'ground',
      texture: 'stripe',
      tiling: [2, 14],
      metalness: 0.16,
      gloss: 0.94,
      clearcoat: 0.98,
      clearcoatGloss: 0.99,
    });
    const gutterMat = pbr.createMaterial({
      hex: '#0E121A',
      texture: 'carbon',
      metalness: 0.78,
      gloss: 0.68,
    });
    const railMat = pbr.createMaterial({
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

    // Main mirror-clearcoat maple lane deck
    pbr.addPart(worldRoot, 'box', [0, -0.25, -1], [3.6, 0.5, 29], woodMat);
    // Gutters, bumpers & adjacent lounge deck
    pbr.addPart(worldRoot, 'box', [-2.2, -0.34, -1], [0.85, 0.36, 29], gutterMat);
    pbr.addPart(worldRoot, 'box', [2.2, -0.34, -1], [0.85, 0.36, 29], gutterMat);
    pbr.addPart(worldRoot, 'box', [-2.8, 0.18, -1], [0.35, 0.65, 29], railMat);
    pbr.addPart(worldRoot, 'box', [2.8, 0.18, -1], [0.35, 0.65, 29], railMat);
    // Sleek glowing ball return hood on the left approach
    pbr.addPart(worldRoot, 'box', [-3.1, 0.52, 9.2], [0.75, 0.75, 2.2], gutterMat);
    pbr.addPart(worldRoot, 'box', [-3.1, 0.92, 9.2], [0.68, 0.08, 1.9], accentMat, undefined, false);
    // Glowing lane guide strips & foul line
    pbr.addPart(worldRoot, 'box', [-1.82, 0.03, -1], [0.06, 0.04, 28.5], accentMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [1.82, 0.03, -1], [0.06, 0.04, 28.5], accentMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [0, 0.03, 7.6], [3.6, 0.03, 0.16], accentMat, undefined, false);

    // Pin deck arch hood, overhead scoring bridge & volumetric pin-deck spotlight
    pbr.addPart(worldRoot, 'box', [0, 1.55, -14.8], [5.8, 3.2, 1.2], gutterMat);
    pbr.addPart(worldRoot, 'box', [0, 3.1, -13.9], [5.9, 0.38, 1.6], railMat);
    pbr.addPart(worldRoot, 'box', [0, 2.95, -13.05], [4.6, 0.14, 0.18], accentMat, undefined, false);
    pbr.buildVolumetricBeam(worldRoot, [0, 1.85, this.pinZBase - 0.8], 2.2, 3.8, '#FFF8E1', 0.14);

    // Side architectural pylons + overhead illuminated arcade ceiling ribs
    for (let z = 6; z >= -10; z -= 5.2) {
      pbr.addPart(worldRoot, 'box', [-3.4, 1.8, z], [0.32, 3.6, 0.32], railMat);
      pbr.addPart(worldRoot, 'box', [3.4, 1.8, z], [0.32, 3.6, 0.32], railMat);
      pbr.addPart(worldRoot, 'box', [0, 3.55, z], [7.1, 0.24, 0.32], railMat, undefined, false);
      pbr.addPart(worldRoot, 'box', [0, 3.4, z], [4.2, 0.08, 0.16], accentMat, undefined, false);
      pbr.addPart(worldRoot, 'box', [-3.22, 2.3, z], [0.1, 0.9, 0.16], accentMat, undefined, false);
      pbr.addPart(worldRoot, 'box', [3.22, 2.3, z], [0.1, 0.9, 0.16], accentMat, undefined, false);
    }

    // Aim indicator chevrons on lane
    const aimRoot = new pc.Entity('AimArrow');
    pbr.addPart(aimRoot, 'box', [0, 0.05, 0], [0.1, 0.04, 3.4], accentMat, undefined, false);
    pbr.addPart(aimRoot, 'cone', [0, 0.07, -1.9], [0.36, 0.55, 0.36], accentMat, [-90, 0, 0], false);
    worldRoot.addChild(aimRoot);
    this.aimArrow = aimRoot;

    // Multi-part mirror-clearcoat bowling ball
    const ballMat = pbr.createMaterial({
      hex: template.palette.secondary,
      role: 'secondary',
      finish: studio.finishId,
      metalness: 0.48,
      gloss: 0.98,
      clearcoat: 1.0,
      clearcoatGloss: 1.0,
    });
    const ballRoot = new pc.Entity('BowlingBall');
    pbr.addPart(ballRoot, 'sphere', [0, 0, 0], [0.68, 0.68, 0.68], ballMat);
    pbr.addPart(ballRoot, 'box', [0, 0, 0], [0.71, 0.08, 0.71], accentMat, [0, 0, 0], false);
    worldRoot.addChild(ballRoot);
    this.ballEntity = ballRoot;

    // Build 10-pin triangle formation with clearcoat lacquer & contact shadows
    const pinWhiteMat = pbr.createMaterial({
      hex: '#F8FAFC',
      metalness: 0.12,
      gloss: 0.94,
      clearcoat: 0.92,
      clearcoatGloss: 0.96,
    });
    const pinCollarMat = pbr.createMaterial({
      hex: '#EF4444',
      emissiveHex: '#EF4444',
      emissiveIntensity: 0.75,
      gloss: 0.85,
    });

    this.pins = [];
    const curvedPinMesh = pbr.buildCurvedBowlingPinMesh();
    const collarRingMesh = pbr.createTorus(0.072, 0.016, 10, 18);
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col <= row; col++) {
        const px = (col - row * 0.5) * 0.68;
        const pz = this.pinZBase - row * 0.62;
        const pinEnt = new pc.Entity(`Pin_${row}_${col}`);
        pbr.addContactShadow(pinEnt, 0.28, 0.025, 0.42);
        pbr.addMeshPart(pinEnt, curvedPinMesh, [0, 0, 0], [1.05, 1.05, 1.05], pinWhiteMat);
        pbr.addMeshPart(pinEnt, collarRingMesh, [0, 0.62, 0], [1.05, 1.05, 1.05], pinCollarMat);
        worldRoot.addChild(pinEnt);
        this.pins.push({
          entity: pinEnt,
          x: px,
          z: pz,
          vx: 0,
          vz: 0,
          rotX: 0,
          rotZ: 0,
          fallen: false,
          counted: false,
        });
      }
    }

    // Mount PlayCanvas Luxury Apartment VIP Lounge, ShaderBall bowling core, Bitmoji spectator & Ammo.js props!
    playCanvasVault
      .instantiateGlb(ctx.app, 'shader-ball', {
        targetSize: 0.72,
        groundAtZero: false,
      })
      .then((res) => {
        if (!this.disposed) this.ballEntity.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    const loungeProps: Array<{
      id: string;
      pos: [number, number, number];
      size: number;
      yaw?: number;
      anim?: string | boolean;
      mass?: number;
    }> = [
      { id: 'pc-apartment', pos: [0, -0.45, 22.5], size: 22, yaw: Math.PI },
      { id: 'velvet-sofa', pos: [-5.6, 0, 11.2], size: 2.6, yaw: Math.PI * 0.45 },
      { id: 'coffeemat', pos: [5.4, 0.9, 10.6], size: 0.95, yaw: -Math.PI * 0.5 },
      { id: 'refrigerator', pos: [6.4, 0, 12.4], size: 2.1, yaw: -Math.PI * 0.5 },
      { id: 'pc-stained-glass-lamp', pos: [-5.2, 0.9, 9.2], size: 1.05 },
      { id: 'iridescence-lamp', pos: [5.2, 0, 8.8], size: 1.75 },
      { id: 'tropical-plant', pos: [-4.6, 0, 4.5], size: 1.95 },
      { id: 'flower', pos: [4.6, 0, 4.5], size: 1.1 },
      { id: 'pc-bitmoji', pos: [-4.2, 0, 10.6], size: 1.85, yaw: Math.PI * 0.3, anim: 'Win' },
      { id: 'pc-cube', pos: [4.6, 1.8, 7.2], size: 0.85, mass: 2.0 },
    ];
    for (const lp of loungeProps) {
      playCanvasVault
        .instantiateGlb(ctx.app, lp.id, {
          targetSize: lp.size,
          position: lp.pos,
          rotationY: lp.yaw ?? 0,
          autoPlayAnim: lp.anim ?? true,
          dynamicPhysicsMass: lp.mass,
        })
        .then((res) => {
          if (!this.disposed) worldRoot.addChild(res.root);
          else res.root.destroy();
        })
        .catch(() => {});
    }

    this.resetGame();
  }

  private rackPins(resetAll: boolean): void {
    let idx = 0;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col <= row; col++) {
        const pin = this.pins[idx++];
        if (!pin) continue;
        if (resetAll) {
          pin.x = (col - row * 0.5) * 0.68;
          pin.z = this.pinZBase - row * 0.62;
          pin.vx = 0;
          pin.vz = 0;
          pin.rotX = 0;
          pin.rotZ = 0;
          pin.fallen = false;
          pin.counted = false;
          pin.entity.enabled = true;
          pin.entity.setPosition(pin.x, 0, pin.z);
          pin.entity.setEulerAngles(0, 0, 0);
        } else if (pin.fallen) {
          pin.entity.enabled = false;
        }
      }
    }
  }

  private resetBallForAim(): void {
    this.lanePhase = 'aim';
    this.ballX = this.aimX;
    this.ballZ = 10.2;
    this.ballVx = 0;
    this.ballVz = 0;
    this.ballSpin = 0;
    this.meter = 0.5;
    this.meterDir = 1;
    this.aimArrow.enabled = true;
    this.ballEntity.setPosition(this.ballX, 0.34, this.ballZ);
  }

  private resetGame(): void {
    this.frame = 1;
    this.rollInFrame = 1;
    this.firstRollPins = 0;
    this.score = 0;
    this.streak = 0;
    this.aimX = 0;
    this.hookBias = 0;
    this.elapsed = 0;
    this.rackPins(true);
    this.resetBallForAim();
    this.pushHud();
  }

  public startRun(): void {
    this.resetGame();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.camMode = config.cameraMode;
  }

  private pushHud(): void {
    const standing = this.pins.filter((p) => !p.fallen).length;
    const hookLabel =
      Math.abs(this.hookBias) < 0.15
        ? 'Straight'
        : this.hookBias > 0
          ? `Hook R`
          : `Hook L`;

    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: Math.max(1, this.streak + 1),
      health: Math.max(1, 11 - this.frame),
      maxHealth: 10,
      metricLabel: `Frame ${Math.min(10, this.frame)}/10`,
      metricValue: `Roll ${this.rollInFrame} · ${standing} Pins`,
      secondaryLabel: 'Spin',
      secondaryValue: hookLabel,
      meterValue: this.lanePhase === 'power' ? this.meter : undefined,
      meterLabel:
        this.lanePhase === 'power'
          ? 'Release Power'
          : this.lanePhase === 'aim'
            ? 'Aim & Bowl'
            : undefined,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = Math.sin(this.elapsed * 0.4) * 2.4;
      this.ctx.camera.setPosition(a, 4.0, 15.2);
      this.ctx.camera.lookAt(0, 0.4, -7.5);
      return;
    }

    if (phase !== 'playing') return;

    if (this.lanePhase === 'aim') {
      this.aimX = clamp(this.aimX + input.moveX * 3.1 * dt, -1.45, 1.45);
      this.hookBias = clamp(this.hookBias + input.moveY * 1.8 * dt, -1.2, 1.2);
      if (input.secondaryJustPressed) {
        this.hookBias = this.hookBias >= 0.7 ? -0.9 : this.hookBias <= -0.7 ? 0 : 0.9;
        arcadeAudio.playDash();
      }
      this.ballX = this.aimX;
      this.ballEntity.setPosition(this.ballX, 0.34, this.ballZ);
      this.aimArrow.setPosition(this.ballX, 0.04, 6.2);
      this.aimArrow.setEulerAngles(0, -this.hookBias * 14, 0);

      if (input.primaryJustPressed || input.primaryBuffer > 0) {
        input.primaryBuffer = 0;
        this.lanePhase = 'power';
        this.meter = 0.2;
        this.meterDir = 1;
        arcadeAudio.playJump();
      }
    } else if (this.lanePhase === 'power') {
      const swingRate = 1.65 * this.ctx.template.params.baseSpeed * this.speedMult;
      this.meter += this.meterDir * swingRate * dt;
      if (this.meter >= 1) {
        this.meter = 1;
        this.meterDir = -1;
      } else if (this.meter <= 0.08) {
        this.meter = 0.08;
        this.meterDir = 1;
      }

      if (input.primaryJustPressed || input.primaryBuffer > 0) {
        input.primaryBuffer = 0;
        this.lanePhase = 'rolling';
        this.aimArrow.enabled = false;
        const speed = (13.5 + this.meter * 11.5) * this.speedMult;
        this.ballVz = -speed;
        this.ballVx = -this.hookBias * 1.45;
        this.ballSpin = this.hookBias * 4.4;
        arcadeAudio.playDash();
      }
    } else if (this.lanePhase === 'rolling' || this.lanePhase === 'settling') {
      // Ball travel with realistic oil-pattern hook curve
      if (this.ballZ > -14.8) {
        if (this.ballZ < 1.5 && Math.abs(this.ballX) < 1.75) {
          this.ballVx += this.ballSpin * dt;
        }
        this.ballX += this.ballVx * dt;
        this.ballZ += this.ballVz * dt;
        // Gutter containment
        if (Math.abs(this.ballX) > 1.72) {
          this.ballX = Math.sign(this.ballX) * 2.15;
          this.ballVx = 0;
          this.ballSpin = 0;
        }
        this.ballRollAngle -= this.ballVz * 140 * dt;
        this.ballEntity.setPosition(this.ballX, 0.34, this.ballZ);
        this.ballEntity.setEulerAngles(this.ballRollAngle, 0, -this.ballVx * 6);
      }

      // Ball-to-pin collisions
      for (const pin of this.pins) {
        if (!pin.entity.enabled) continue;
        const dx = pin.x - this.ballX;
        const dz = pin.z - this.ballZ;
        const d = Math.hypot(dx, dz);
        if (d < 0.62 && d > 0.001) {
          const nx = dx / d;
          const nz = dz / d;
          const impact = Math.max(8, Math.abs(this.ballVz) * 0.72);
          pin.vx += nx * impact + this.ballVx * 0.45;
          pin.vz += nz * impact - 3.5;
          if (!pin.fallen) {
            pin.fallen = true;
            this.ctx.particles.burst(pin.x, 0.45, pin.z, 6, 6, 0.16);
            this.ctx.triggerShake(0.24);
            arcadeAudio.playHit(false);
          }
          this.ballVx *= 0.88;
        }
      }

      // Pin-to-pin domino chain reactions
      for (let i = 0; i < this.pins.length; i++) {
        const a = this.pins[i];
        if (!a.entity.enabled) continue;
        if (a.fallen || Math.hypot(a.vx, a.vz) > 0.4) {
          a.x += a.vx * dt;
          a.z += a.vz * dt;
          a.vx *= Math.exp(-2.4 * dt);
          a.vz *= Math.exp(-2.4 * dt);
          a.rotX = clamp(a.rotX + a.vz * 34 * dt, -92, 92);
          a.rotZ = clamp(a.rotZ - a.vx * 34 * dt, -92, 92);
          a.entity.setPosition(clamp(a.x, -2.5, 2.5), a.fallen ? 0.14 : 0, clamp(a.z, -14.4, -7.5));
          a.entity.setEulerAngles(a.rotX, 0, a.rotZ);

          for (let j = 0; j < this.pins.length; j++) {
            if (i === j) continue;
            const b = this.pins[j];
            if (!b.entity.enabled) continue;
            const dx = b.x - a.x;
            const dz = b.z - a.z;
            const d = Math.hypot(dx, dz);
            if (d < 0.46 && d > 0.001 && Math.hypot(a.vx, a.vz) > 1.4) {
              const nx = dx / d;
              const nz = dz / d;
              b.vx += nx * Math.hypot(a.vx, a.vz) * 0.85;
              b.vz += nz * Math.hypot(a.vx, a.vz) * 0.85;
              if (!b.fallen) {
                b.fallen = true;
                arcadeAudio.playHit(false);
              }
            }
          }
        }
      }

      if (this.lanePhase === 'rolling' && this.ballZ <= -13.6) {
        this.lanePhase = 'settling';
        this.settleTimer = 1.05;
      } else if (this.lanePhase === 'settling') {
        this.settleTimer -= dt;
        if (this.settleTimer <= 0) {
          this.scoreRoll();
        }
      }
    }

    // Smooth camera tracking the ball down the lane
    const camPos = this.ctx.camera.getPosition();
    const targetZ =
      this.lanePhase === 'aim' || this.lanePhase === 'power'
        ? 15.2
        : clamp(this.ballZ + 6.8, -3.5, 15.2);
    const targetY = this.camMode === 'overhead' ? 10.5 : this.lanePhase === 'rolling' ? 3.2 : 3.9;
    this.ctx.camera.setPosition(
      damp(camPos.x, this.ballX * 0.35, 6, dt),
      damp(camPos.y, targetY, 6, dt),
      damp(camPos.z, targetZ, 5, dt)
    );
    this.ctx.camera.lookAt(0, 0.4, -11.5);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.05) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  private scoreRoll(): void {
    let newlyFallen = 0;
    for (const pin of this.pins) {
      if (pin.fallen && !pin.counted) {
        pin.counted = true;
        newlyFallen += 1;
      }
    }

    const totalFallen = this.pins.filter((p) => p.fallen).length;
    if (this.rollInFrame === 1 && totalFallen === 10) {
      // STRIKE!
      this.streak += 1;
      this.score += 300 + this.streak * 120;
      this.ctx.particles.burst(0, 1.2, this.pinZBase, 26, 12, 0.3);
      arcadeAudio.playVictory();
      this.advanceFrame();
    } else if (this.rollInFrame === 1) {
      this.firstRollPins = newlyFallen;
      this.score += newlyFallen * 25;
      this.rollInFrame = 2;
      this.rackPins(false);
      this.resetBallForAim();
    } else {
      if (totalFallen === 10) {
        // SPARE!
        this.streak += 1;
        this.score += 220 + this.streak * 60;
        this.ctx.particles.burst(0, 1.0, this.pinZBase, 18, 9, 0.24);
        arcadeAudio.playCollect(3);
      } else {
        this.streak = 0;
        this.score += newlyFallen * 20;
      }
      this.advanceFrame();
    }
    this.pushHud();
  }

  private advanceFrame(): void {
    this.frame += 1;
    this.rollInFrame = 1;
    this.firstRollPins = 0;
    if (this.frame > 10) {
      this.ctx.finishRun('victory', Math.round(this.score), `10-Frame Series Complete`);
      return;
    }
    this.rackPins(true);
    this.resetBallForAim();
  }

  public dispose(): void {
    this.disposed = true;
    this.pins = [];
  }
}
