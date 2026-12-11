import * as THREE from 'three';
import type { GamePhase, StudioConfig, UnifiedInputState } from '../../types/game';
import { clamp, createSeededRandom, damp } from '../engineTypes';
import { arcadeAudio } from '../audio';
import { glbVault, type RealCarRig } from './glbVault';
import { createAsphaltTextures } from './shaders';
import type { ThreeGameContext, ThreeShowcaseModule } from './openWorldThree';

interface RivalCar {
  container: THREE.Group;
  rig: RealCarRig | null;
  laneX: number;
  z: number;
  speed: number;
  nearMissed: boolean;
}

interface BoostPad {
  mesh: THREE.Mesh;
  x: number;
  z: number;
}

/**
 * Flagship Real-Supercar Highway Drift & Racing (Three.js WebGL2 PBR + HDR Bloom + Real Ferrari & Rival Supercars).
 */
export class VelocityDriftThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private playerRig: RealCarRig | null = null;
  private playerContainer = new THREE.Group();
  private rivals: RivalCar[] = [];
  private arches: THREE.Group[] = [];
  private boostPads: BoostPad[] = [];
  private roadMap: THREE.CanvasTexture | null = null;
  private roadRoughMap: THREE.CanvasTexture | null = null;
  private rng = createSeededRandom(11);
  private disposed = false;

  private px = 0;
  private vx = 0;
  private speed = 52;
  private nitro = 100;
  private shields = 3;
  private invuln = 0;
  private score = 0;
  private combo = 1;
  private distance = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';
  private halfTrack = 7.2;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldGroup, template, studio } = ctx;
    this.rng = createSeededRandom(template.params.seed);
    this.speedMult = studio.speedScale;
    this.camMode = studio.cameraMode;
    this.halfTrack = clamp(template.params.trackWidth * 0.58, 6.2, 8.8);

    // 1. Glossy Wet-Asphalt Multi-Lane Expressway with scrolling UVs
    const asphalt = createAsphaltTextures(studio.accentHex);
    asphalt.map.repeat.set(1, 22);
    asphalt.roughnessMap.repeat.set(1, 22);
    asphalt.bumpMap.repeat.set(1, 22);
    this.roadMap = asphalt.map;
    this.roadRoughMap = asphalt.roughnessMap;

    const roadGeo = new THREE.PlaneGeometry(this.halfTrack * 2 + 2.4, 240);
    roadGeo.rotateX(-Math.PI / 2);
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphalt.map,
      roughnessMap: asphalt.roughnessMap,
      bumpMap: asphalt.bumpMap,
      bumpScale: 0.06,
      roughness: 0.42,
      metalness: 0.34,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.position.set(0, 0, -85);
    roadMesh.receiveShadow = true;
    worldGroup.add(roadMesh);

    // Flanking architectural canyon embankments + glossy chrome barriers
    const shoulderMat = new THREE.MeshStandardMaterial({
      color: template.palette.ground || '#121824',
      roughness: 0.72,
      metalness: 0.25,
    });
    const railMat = new THREE.MeshPhysicalMaterial({
      color: '#252E3F',
      metalness: 0.88,
      roughness: 0.22,
      clearcoat: 0.7,
    });
    const neonMat = new THREE.MeshStandardMaterial({
      color: studio.accentHex,
      emissive: new THREE.Color(studio.accentHex),
      emissiveIntensity: 1.45,
      roughness: 0.22,
    });

    for (const side of [-1, 1]) {
      const bank = new THREE.Mesh(new THREE.BoxGeometry(36, 1.4, 240), shoulderMat);
      bank.position.set(side * (this.halfTrack + 19.5), -0.45, -85);
      worldGroup.add(bank);

      const barrier = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.95, 240), railMat);
      barrier.position.set(side * (this.halfTrack + 1.35), 0.48, -85);
      worldGroup.add(barrier);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 240), neonMat);
      strip.position.set(side * (this.halfTrack + 1.1), 0.76, -85);
      worldGroup.add(strip);
    }

    // Flanking real-GLB skyline city blocks & architectural street lanterns
    for (const side of [-1, 1]) {
      glbVault
        .spawnNormalizedAsset('virtual-city', 42, {
          position: [side * (this.halfTrack + 22), 0.1, -68],
          rotationY: side > 0 ? -Math.PI / 2 : Math.PI / 2,
        })
        .then(({ root }) => {
          if (!this.disposed) worldGroup.add(root);
        })
        .catch(() => {});

      for (let l = 0; l < 4; l++) {
        glbVault
          .spawnNormalizedAsset('lantern', 4.6, {
            position: [side * (this.halfTrack + 2.4), 0.2, -16 - l * 46],
            rotationY: side > 0 ? -Math.PI / 2 : Math.PI / 2,
          })
          .then(({ root }) => {
            if (!this.disposed) worldGroup.add(root);
          })
          .catch(() => {});
      }
    }

    // 2. Sculpted Glowing Tunnel Light Arches rushing past at 250 km/h
    this.arches = [];
    for (let i = 0; i < 10; i++) {
      const arch = new THREE.Group();
      const span = this.halfTrack * 2 + 3.2;
      const archGeo = new THREE.TorusGeometry(span * 0.5, 0.22, 10, 32, Math.PI);
      const archBody = new THREE.Mesh(archGeo, railMat);
      arch.add(archBody);

      const innerLight = new THREE.Mesh(
        new THREE.TorusGeometry(span * 0.5 - 0.28, 0.08, 8, 32, Math.PI),
        neonMat
      );
      arch.add(innerLight);

      arch.position.set(0, 0, 12 - i * 24);
      worldGroup.add(arch);
      this.arches.push(arch);
    }

    // 3. Glowing Nitro Chevron Boost Pads
    this.boostPads = [];
    const boostMat = new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      emissive: new THREE.Color('#38BDF8'),
      emissiveIntensity: 1.55,
      roughness: 0.22,
    });
    for (let i = 0; i < 5; i++) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 5.2), boostMat);
      const x = (Math.floor(this.rng() * 3) - 1) * (this.halfTrack * 0.55);
      const z = -42 - i * 44;
      pad.position.set(x, 0.04, z);
      worldGroup.add(pad);
      this.boostPads.push({ mesh: pad, x, z });
    }

    // 4. Player Real Ferrari 458 Italia
    worldGroup.add(this.playerContainer);
    const paintHex =
      template.palette.primary && template.palette.primary !== '#1A1F2C'
        ? template.palette.primary
        : studio.accentHex;

    glbVault
      .buildRealSupercarRig({
        modelId: template.params.variantStyle % 3 === 2 ? 'car-concept' : 'ferrari',
        paintHex,
        accentHex: studio.accentHex,
        finishId: studio.finishId,
        scale: 1.0,
      })
      .then((rig) => {
        if (this.disposed) return;
        this.playerRig = rig;
        this.playerContainer.add(rig.root);
      })
      .catch((err) => console.error('Failed to load player Ferrari:', err));

    // 5. Rival Supercars & Service Traffic in distinct high-gloss metallic liveries
    this.rivals = [];
    const rivalColors = ['#E11D48', '#0284C7', '#10B981', '#F59E0B', '#A855F7'];
    const rivalModels: Array<'ferrari' | 'car-concept' | 'toycar' | 'milk-truck'> = [
      'ferrari',
      'car-concept',
      'toycar',
      'milk-truck',
    ];
    const rivalCount = clamp(Math.round(3 + template.params.hazardDensity * 2), 3, 5);
    for (let i = 0; i < rivalCount; i++) {
      const lane = ((i % 3) - 1) * (this.halfTrack * 0.56);
      const z = -55 - i * 38;
      const container = new THREE.Group();
      container.position.set(lane, 0.04, z);
      worldGroup.add(container);

      const rival: RivalCar = {
        container,
        rig: null,
        laneX: lane,
        z,
        speed: 24 + this.rng() * 14,
        nearMissed: false,
      };
      this.rivals.push(rival);

      glbVault
        .buildRealSupercarRig({
          modelId: rivalModels[i % rivalModels.length],
          paintHex: rivalColors[i % rivalColors.length],
          accentHex: rivalColors[i % rivalColors.length],
          finishId: 'ceramic-gloss',
          scale: 0.98,
        })
        .then((rig) => {
          if (this.disposed) return;
          rival.rig = rig;
          container.add(rig.root);
        })
        .catch(() => {});
    }

    this.resetState();
  }

  private resetState(): void {
    this.px = 0;
    this.vx = 0;
    this.speed = 46 * this.ctx.template.params.baseSpeed;
    this.nitro = 100;
    this.shields = 3;
    this.invuln = 0;
    this.score = 0;
    this.combo = 1;
    this.distance = 0;
    this.playerContainer.position.set(0, 0.04, 0);
    this.playerContainer.rotation.set(0, 0, 0);
    this.rivals.forEach((r, i) => {
      r.laneX = ((i % 3) - 1) * (this.halfTrack * 0.56);
      r.z = -58 - i * 38;
      r.nearMissed = false;
      r.container.position.set(r.laneX, 0.04, r.z);
    });
    this.report();
  }

  public startRun(): void {
    this.resetState();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.camMode = config.cameraMode;
    this.playerRig?.applyFinish(config.accentHex, config.finishId);
  }

  private report(): void {
    const kmh = Math.round(this.speed * 5.2);
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: this.shields,
      maxHealth: 3,
      metricLabel: 'Velocity',
      metricValue: `${kmh} km/h`,
      secondaryLabel: 'Nitro',
      secondaryValue: `${Math.round(this.nitro)}%`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    const visualSpeed = phase === 'playing' ? this.speed : 34;

    // Scroll wet asphalt highway & glowing speed arches continuously
    if (this.roadMap && this.roadRoughMap) {
      const uvDelta = (visualSpeed * dt) / 11;
      this.roadMap.offset.y = (this.roadMap.offset.y + uvDelta) % 1;
      this.roadRoughMap.offset.y = this.roadMap.offset.y;
    }

    for (const arch of this.arches) {
      arch.position.z += visualSpeed * dt;
      if (arch.position.z > 20) arch.position.z -= 240;
    }

    if (phase === 'title') {
      const sway = Math.sin(this.elapsed * 0.9) * 2.2;
      this.playerContainer.position.set(sway, 0.04, 0);
      this.playerContainer.rotation.y = -Math.cos(this.elapsed * 0.9) * 0.08;
      this.playerRig?.updateDynamics(dt, 34, -Math.cos(this.elapsed * 0.9) * 0.16, -0.02, Math.cos(this.elapsed * 0.9) * 0.04);
      this.playerRig?.setNitro(0.35, this.elapsed);

      // Dramatic sweeping automotive commercial hero angle
      const camX = sway + Math.sin(this.elapsed * 0.45) * 4.4;
      this.ctx.camera.position.set(camX, 2.35, 7.6);
      this.ctx.camera.lookAt(sway * 0.6, 0.85, -8);
      return;
    }

    if (phase !== 'playing') return;

    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);

    const boostHeld = (input.primaryHeld || input.secondaryHeld) && this.nitro > 4;
    const braking = input.moveY < -0.25 || input.downHeld;
    if (boostHeld) {
      this.nitro = Math.max(0, this.nitro - 34 * dt);
    } else {
      this.nitro = Math.min(100, this.nitro + 12 * dt);
    }

    const baseTarget = (48 + Math.min(26, this.distance * 0.008)) * this.ctx.template.params.baseSpeed * this.speedMult;
    const targetSpeed = braking ? baseTarget * 0.62 : boostHeld ? baseTarget * 1.48 : baseTarget;
    this.speed = damp(this.speed, targetSpeed, boostHeld ? 4.5 : 2.6, dt);

    // Crisp drift lateral physics
    const steer = input.moveX;
    this.vx = damp(this.vx, steer * (17.5 + this.speed * 0.12), 9.5, dt);
    this.px = clamp(this.px + this.vx * dt, -this.halfTrack + 1.15, this.halfTrack - 1.15);

    this.distance += this.speed * dt;
    this.score += this.speed * (boostHeld ? 1.8 : 1.0) * this.combo * 0.25 * dt;

    // Update player Ferrari chassis yaw drift, suspension roll/pitch, steering knuckles & brake lights
    const driftYaw = -this.vx * 0.015;
    this.playerContainer.position.set(this.px, 0.04, 0);
    this.playerContainer.rotation.y = driftYaw;
    const accelPitch = braking ? 0.045 : boostHeld ? -0.042 : -0.012;
    const turnRoll = this.vx * 0.0045;
    this.playerRig?.updateDynamics(dt, this.speed, -steer * 0.36, accelPitch, turnRoll);
    this.playerRig?.setBraking(braking);
    this.playerRig?.setNitro(boostHeld ? 1.0 : 0.22, this.elapsed);

    // Boost pads
    for (const pad of this.boostPads) {
      pad.z += this.speed * dt;
      if (pad.z > 14) {
        pad.z -= 220;
        pad.x = (Math.floor(this.rng() * 3) - 1) * (this.halfTrack * 0.56);
      }
      pad.mesh.position.set(pad.x, 0.04, pad.z);
      if (Math.abs(pad.z) < 2.8 && Math.abs(this.px - pad.x) < 2.2) {
        this.nitro = Math.min(100, this.nitro + 40);
        this.speed += 14;
        this.score += 320 * this.combo;
        this.combo = Math.min(12, this.combo + 1);
        pad.z -= 220;
        arcadeAudio.playCollect(this.combo);
      }
    }

    // Rival supercars + near-miss slipstream bonus + collision
    for (const r of this.rivals) {
      const relSpeed = this.speed - r.speed;
      r.z += relSpeed * dt;
      r.rig?.updateDynamics(dt, r.speed, 0, 0, 0);

      if (r.z > 18) {
        r.z = -155 - this.rng() * 65;
        r.laneX = (Math.floor(this.rng() * 3) - 1) * (this.halfTrack * 0.56);
        r.speed = 22 + this.rng() * 18;
        r.nearMissed = false;
      }
      r.container.position.set(r.laneX, 0.04, r.z);

      const dz = Math.abs(r.z);
      const dx = Math.abs(this.px - r.laneX);

      if (dz < 3.6 && dx < 1.95 && this.invuln <= 0) {
        this.shields -= 1;
        this.combo = 1;
        this.invuln = 1.4;
        this.speed *= 0.65;
        this.ctx.triggerShake(0.65);
        arcadeAudio.playHit();
        if (this.shields <= 0) {
          this.ctx.finishRun('gameover', Math.round(this.score), 'Hull Impact · Race Ended');
          return;
        }
      } else if (!r.nearMissed && r.z > 2.4 && dz < 6.0 && dx < 3.4) {
        r.nearMissed = true;
        this.combo = Math.min(12, this.combo + 1);
        this.score += 250 * this.combo;
        this.nitro = Math.min(100, this.nitro + 14);
        arcadeAudio.playCollect(this.combo);
      }
    }

    // Dynamic chase / hood / overhead camera
    if (this.camMode === 'overhead') {
      this.ctx.camera.position.set(this.px * 0.55, 19, 10);
      this.ctx.camera.lookAt(this.px * 0.55, 0, -16);
    } else if (this.camMode === 'dynamic') {
      this.ctx.camera.position.set(this.px * 0.92, 1.55, 4.6);
      this.ctx.camera.lookAt(this.px * 0.85, 0.9, -22);
    } else {
      const back = boostHeld ? 8.2 : 7.0;
      this.ctx.camera.position.set(
        damp(this.ctx.camera.position.x, this.px * 0.82, 8, dt),
        2.75,
        damp(this.ctx.camera.position.z, back, 6, dt)
      );
      this.ctx.camera.lookAt(this.px * 0.72, 0.95, -18);
    }

    const targetFov = this.ctx.studio.cameraFov + (boostHeld ? 12 : clamp((this.speed - 42) * 0.2, 0, 7));
    this.ctx.camera.fov = damp(this.ctx.camera.fov, targetFov, 7, dt);
    this.ctx.camera.updateProjectionMatrix();

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.playerRig = null;
    this.rivals = [];
  }
}
