import * as THREE from 'three';
import type { GamePhase, StudioConfig, UnifiedInputState } from '../../types/game';
import { clamp, damp } from '../engineTypes';
import { arcadeAudio } from '../audio';
import { glbVault } from './glbVault';
import { pbrLab } from './pbrTextureLab';
import type { ThreeGameContext, ThreeShowcaseModule } from './openWorldThree';

function buildStadiumStands(
  worldGroup: THREE.Group,
  radiusX: number,
  radiusZ: number,
  accentHex: string
): void {
  const standMat = new THREE.MeshStandardMaterial({
    color: '#1A202C',
    roughness: 0.72,
    metalness: 0.25,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 1.25,
    roughness: 0.3,
  });
  const crowdMat = new THREE.MeshStandardMaterial({
    color: '#2B3548',
    roughness: 0.85,
  });

  const sides = [
    { x: 0, z: -radiusZ, rotY: 0, len: radiusX * 2.1 },
    { x: -radiusX, z: 0, rotY: Math.PI / 2, len: radiusZ * 1.9 },
    { x: radiusX, z: 0, rotY: -Math.PI / 2, len: radiusZ * 1.9 },
  ];

  for (const s of sides) {
    const g = new THREE.Group();
    for (let tier = 0; tier < 4; tier++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(s.len, 1.35, 2.4), standMat);
      step.position.set(0, 0.7 + tier * 1.35, -tier * 2.1);
      step.receiveShadow = true;
      g.add(step);

      // Stylized crowd silhouette row
      const crowd = new THREE.Mesh(new THREE.BoxGeometry(s.len * 0.94, 0.65, 0.7), crowdMat);
      crowd.position.set(0, 1.65 + tier * 1.35, -tier * 2.1 - 0.35);
      g.add(crowd);
    }
    const led = new THREE.Mesh(new THREE.BoxGeometry(s.len, 0.28, 0.25), trimMat);
    led.position.set(0, 0.95, 1.25);
    g.add(led);
    g.position.set(s.x, 0, s.z);
    g.rotation.y = s.rotY;
    worldGroup.add(g);
  }

  // 4 Floodlight Pylons
  const poleMat = new THREE.MeshStandardMaterial({ color: '#273142', metalness: 0.8, roughness: 0.32 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: '#FFFBEB',
    emissive: new THREE.Color('#FFF5D6'),
    emissiveIntensity: 1.65,
  });
  const corners = [
    [-radiusX + 2, -radiusZ + 2],
    [radiusX - 2, -radiusZ + 2],
    [-radiusX + 2, radiusZ - 2],
    [radiusX - 2, radiusZ - 2],
  ];
  for (const [cx, cz] of corners) {
    const pylon = new THREE.Group();
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 16, 10), poleMat);
    mast.position.y = 8;
    pylon.add(mast);
    const bank = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.4, 0.5), poleMat);
    bank.position.set(0, 16, 0);
    bank.lookAt(-cx, 2, -cz);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.05), lampMat);
    face.position.set(0, 0, 0.27);
    bank.add(face);
    pylon.add(bank);
    pylon.position.set(cx, 0, cz);
    worldGroup.add(pylon);
  }
}

function buildSculptedPin(): THREE.Group {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshPhysicalMaterial({
    color: '#F4F5F7',
    roughness: 0.22,
    metalness: 0.05,
    clearcoat: 0.65,
    envMapIntensity: 0.65,
  });
  const redMat = new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.35 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.34, 14), whiteMat);
  base.position.y = 0.17;
  base.castShadow = true;
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), whiteMat);
  belly.position.y = 0.32;
  belly.scale.set(1, 1.25, 1);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.095, 0.24, 12), whiteMat);
  neck.position.y = 0.52;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.066, 0.045, 12), redMat);
  band.position.y = 0.54;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), whiteMat);
  head.position.y = 0.68;
  g.add(base, belly, neck, band, head);
  return g;
}

/**
 * 1. PRO BOWLING 3D — Oiled Maple PBR Lanes, Lounge GLB Props, Gleaming Alloy Ball & Pin Physics.
 */
export class BowlingAlleyThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private disposed = false;
  private mixers: THREE.AnimationMixer[] = [];
  private ballGroup = new THREE.Group();
  private pins: Array<{
    group: THREE.Group;
    x: number;
    z: number;
    vx: number;
    vz: number;
    rotX: number;
    rotZ: number;
    fallen: boolean;
  }> = [];
  private aimArrow!: THREE.Mesh;

  private ballX = 0;
  private ballZ = 10.5;
  private ballVx = 0;
  private ballVz = 0;
  private ballSpin = 0;
  private state: 'aim' | 'rolling' | 'settle' = 'aim';
  private powerPhase = 0;
  private settleTimer = 0;
  private frame = 1;
  private maxFrames = 8;
  private score = 0;
  private strikes = 0;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.mixers = [];
    const { worldGroup, studio } = ctx;

    // Hall floor + oiled maple bowling lane PBR surface
    const floorMat = new THREE.MeshStandardMaterial({ color: '#141923', roughness: 0.72, metalness: 0.15 });
    const hallFloor = new THREE.Mesh(new THREE.PlaneGeometry(52, 56), floorMat);
    hallFloor.rotation.x = -Math.PI / 2;
    hallFloor.position.y = -0.04;
    hallFloor.receiveShadow = true;
    worldGroup.add(hallFloor);

    const lanePbr = pbrLab.getSurfaceBundle('bowling-lane', studio.accentHex, [1, 2]);
    const laneMat = new THREE.MeshStandardMaterial({
      map: lanePbr.map,
      roughnessMap: lanePbr.roughnessMap,
      bumpMap: lanePbr.bumpMap,
      bumpScale: 0.02,
      roughness: 0.28,
      metalness: 0.08,
    });

    // Main center lane + 2 neighboring atmospheric lanes
    for (const lx of [-5.2, 0, 5.2]) {
      const lane = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.16, 26), laneMat);
      lane.position.set(lx, 0, -0.5);
      lane.receiveShadow = true;
      worldGroup.add(lane);

      // Gutters
      const gutterMat = new THREE.MeshStandardMaterial({ color: '#1B2230', roughness: 0.45, metalness: 0.45 });
      const gL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 26), gutterMat);
      gL.position.set(lx - 1.82, -0.02, -0.5);
      const gR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 26), gutterMat);
      gR.position.set(lx + 1.82, -0.02, -0.5);
      worldGroup.add(gL, gR);

      // Emissive lane trim strips
      const trimMat = new THREE.MeshStandardMaterial({
        color: studio.accentHex,
        emissive: new THREE.Color(studio.accentHex),
        emissiveIntensity: 1.35,
      });
      const tL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 25), trimMat);
      tL.position.set(lx - 2.08, 0.08, -0.5);
      const tR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 25), trimMat);
      tR.position.set(lx + 2.08, 0.08, -0.5);
      worldGroup.add(tL, tR);
    }

    // Pinsetter Mask & Overhead Score Monitor Bar
    const hoodMat = new THREE.MeshStandardMaterial({ color: '#1A202D', metalness: 0.65, roughness: 0.3 });
    const hood = new THREE.Mesh(new THREE.BoxGeometry(16, 3.2, 2.2), hoodMat);
    hood.position.set(0, 2.8, -13.6);
    worldGroup.add(hood);
    const neonBar = new THREE.Mesh(
      new THREE.BoxGeometry(15.2, 0.18, 0.15),
      new THREE.MeshStandardMaterial({
        color: studio.accentHex,
        emissive: new THREE.Color(studio.accentHex),
        emissiveIntensity: 1.7,
      })
    );
    neonBar.position.set(0, 1.45, -12.45);
    worldGroup.add(neonBar);

    // Aim indicator chevron on lane
    this.aimArrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.85, 4),
      new THREE.MeshStandardMaterial({
        color: studio.accentHex,
        emissive: new THREE.Color(studio.accentHex),
        emissiveIntensity: 1.4,
      })
    );
    this.aimArrow.rotation.x = -Math.PI / 2;
    this.aimArrow.position.set(0, 0.22, 8.6);
    worldGroup.add(this.aimArrow);

    // Ball + GLB ShaderBall hero core
    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 24, 24),
      new THREE.MeshPhysicalMaterial({
        color: studio.accentHex,
        metalness: 0.72,
        roughness: 0.16,
        clearcoat: 0.9,
        envMapIntensity: 0.78,
      })
    );
    ballMesh.castShadow = true;
    this.ballGroup.add(ballMesh);
    worldGroup.add(this.ballGroup);

    // Load Real GLB Props into Bowling Alley Concourse & Lounge!
    const propsToLoad: Array<{ id: string; pos: [number, number, number]; size: number; rotY?: number }> = [
      { id: 'velvet-sofa', pos: [-7.2, 0, 13.5], size: 2.8, rotY: Math.PI / 3 },
      { id: 'velvet-sofa', pos: [7.2, 0, 13.5], size: 2.8, rotY: -Math.PI / 3 },
      { id: 'coffeemat', pos: [-9.2, 0, 6.5], size: 1.8, rotY: Math.PI / 2 },
      { id: 'refrigerator', pos: [9.4, 0, 5.5], size: 2.4, rotY: -Math.PI / 2 },
      { id: 'barn-lamp', pos: [0, 5.2, 2.0], size: 1.8 },
      { id: 'iridescence-lamp', pos: [-5.2, 4.8, -4.0], size: 1.6 },
      { id: 'iridescence-lamp', pos: [5.2, 4.8, -4.0], size: 1.6 },
      { id: 'xbot', pos: [-6.6, 0, 9.2], size: 1.85, rotY: 0.45 },
      { id: 'rigged-figure', pos: [6.6, 0, 9.2], size: 1.85, rotY: -0.45 },
      { id: 'royal-chair', pos: [-8.4, 0, 10.6], size: 1.4, rotY: Math.PI / 2 },
      { id: 'candle-holder', pos: [8.4, 0.85, 10.6], size: 0.65 },
      { id: 'punctual-lamp', pos: [8.6, 0, 11.4], size: 1.75 },
      { id: 'tropical-plant', pos: [-9.0, 0, -2.0], size: 2.2 },
      { id: 'tropical-plant', pos: [9.0, 0, -2.0], size: 2.2 },
    ];
    for (const p of propsToLoad) {
      glbVault
        .spawnNormalizedAsset(p.id, { targetSize: p.size })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.set(p.pos[0], p.pos[1], p.pos[2]);
          if (p.rotY) rig.root.rotation.y = p.rotY;
          if (rig.mixer) this.mixers.push(rig.mixer);
          worldGroup.add(rig.root);
        })
        .catch(() => {});
    }

    this.spawnPins();
    this.resetRun();
  }

  private spawnPins(): void {
    for (const p of this.pins) {
      this.ctx.worldGroup.remove(p.group);
    }
    this.pins = [];
    const rows = [
      [0],
      [-0.36, 0.36],
      [-0.72, 0, 0.72],
      [-1.08, -0.36, 0.36, 1.08],
    ];
    rows.forEach((row, rIdx) => {
      for (const px of row) {
        const g = buildSculptedPin();
        const pz = -9.4 - rIdx * 0.62;
        g.position.set(px, 0.08, pz);
        this.ctx.worldGroup.add(g);
        this.pins.push({ group: g, x: px, z: pz, vx: 0, vz: 0, rotX: 0, rotZ: 0, fallen: false });
      }
    });
  }

  private resetBall(): void {
    this.ballX = 0;
    this.ballZ = 10.5;
    this.ballVx = 0;
    this.ballVz = 0;
    this.ballSpin = 0;
    this.state = 'aim';
    this.ballGroup.position.set(this.ballX, 0.4, this.ballZ);
    this.aimArrow.visible = true;
  }

  private resetRun(): void {
    this.frame = 1;
    this.score = 0;
    this.strikes = 0;
    this.spawnPins();
    this.resetBall();
    this.report();
  }

  public startRun(): void {
    this.resetRun();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(_config: StudioConfig): void {}

  private report(): void {
    const meter = 0.5 + 0.5 * Math.sin(this.powerPhase);
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: Math.max(1, 1 + this.strikes),
      health: this.maxFrames - this.frame + 1,
      maxHealth: this.maxFrames,
      metricLabel: 'Frame',
      metricValue: `${this.frame}/${this.maxFrames}`,
      secondaryLabel: 'Strikes',
      secondaryValue: String(this.strikes),
      meterValue: this.state === 'aim' ? meter : undefined,
      meterLabel: 'Release Power',
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    for (const m of this.mixers) m.update(dt);

    if (phase === 'title') {
      const a = Math.sin(this.elapsed * 0.45) * 0.45;
      this.ctx.camera.position.set(Math.sin(a) * 6.5, 3.2, 14.2);
      this.ctx.camera.lookAt(0, 0.6, -4);
      return;
    }
    if (phase !== 'playing') return;

    if (this.state === 'aim') {
      this.powerPhase += dt * 3.1;
      this.ballX = clamp(this.ballX + input.moveX * 3.4 * dt, -1.28, 1.28);
      this.ballGroup.position.set(this.ballX, 0.4, this.ballZ);
      this.aimArrow.position.set(this.ballX, 0.24, this.ballZ - 2.1);

      if (input.primaryJustPressed || input.pointerTap) {
        const power = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(this.powerPhase));
        this.ballVz = -(18 + power * 14);
        this.ballVx = input.moveX * 1.6;
        this.ballSpin = -input.moveX * 1.4;
        this.state = 'rolling';
        this.aimArrow.visible = false;
        arcadeAudio.playJump();
      }
      this.ctx.camera.position.lerp(new THREE.Vector3(this.ballX * 0.6, 2.7, 15.2), 1 - Math.exp(-7 * dt));
      this.ctx.camera.lookAt(this.ballX * 0.4, 0.5, -5);
    } else if (this.state === 'rolling') {
      this.ballVx += this.ballSpin * dt * 0.7;
      this.ballX = clamp(this.ballX + this.ballVx * dt, -1.85, 1.85);
      this.ballZ += this.ballVz * dt;
      this.ballGroup.position.set(this.ballX, 0.4, this.ballZ);
      this.ballGroup.rotation.x += this.ballVz * dt * 2.2;

      // Pin collisions + chain knockdowns
      for (const p of this.pins) {
        if (p.fallen) continue;
        const d = Math.hypot(this.ballX - p.x, this.ballZ - p.z);
        if (d < 0.62) {
          p.fallen = true;
          p.vx = (p.x - this.ballX) * 14 + (Math.random() - 0.5) * 4;
          p.vz = this.ballVz * 0.65 - 4;
          this.score += 120;
          this.ctx.triggerShake(0.24);
          arcadeAudio.playCollect(2);
        }
      }
      // Pin-to-pin scatter
      for (const a of this.pins) {
        if (!a.fallen) continue;
        a.x += a.vx * dt;
        a.z += a.vz * dt;
        a.vx *= Math.exp(-2.8 * dt);
        a.vz *= Math.exp(-2.8 * dt);
        a.rotX = damp(a.rotX, Math.PI / 2, 7, dt);
        a.rotZ += a.vx * dt * 0.8;
        a.group.position.set(a.x, 0.14, a.z);
        a.group.rotation.set(a.rotX, 0, a.rotZ);
        for (const b of this.pins) {
          if (b.fallen) continue;
          if (Math.hypot(a.x - b.x, a.z - b.z) < 0.52) {
            b.fallen = true;
            b.vx = a.vx * 0.75 + (b.x - a.x) * 8;
            b.vz = a.vz * 0.75 - 3;
            this.score += 120;
          }
        }
      }

      this.ctx.camera.position.lerp(
        new THREE.Vector3(this.ballX * 0.5, 2.35, clamp(this.ballZ + 6.5, -2, 15)),
        1 - Math.exp(-6 * dt)
      );
      this.ctx.camera.lookAt(0, 0.45, -10);

      if (this.ballZ < -12.6) {
        this.state = 'settle';
        this.settleTimer = 1.1;
      }
    } else {
      this.settleTimer -= dt;
      if (this.settleTimer <= 0) {
        const knocked = this.pins.filter((p) => p.fallen).length;
        if (knocked === this.pins.length) {
          this.strikes += 1;
          this.score += 500;
          arcadeAudio.playVictory();
        }
        if (this.frame >= this.maxFrames) {
          this.ctx.finishRun('victory', Math.round(this.score), `Pro Series · ${this.strikes} Strikes`);
          return;
        }
        this.frame += 1;
        this.spawnPins();
        this.resetBall();
      }
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.06) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
  }
}

/**
 * 2. CHAMPIONSHIP GOLF TOUR — Striped PBR Fairway, Pond + Duck GLB, Fox & Stork Wildlife, Flagstick Green.
 */
export class GolfTourThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private disposed = false;
  private mixers: THREE.AnimationMixer[] = [];
  private ball!: THREE.Mesh;
  private aimLine!: THREE.Mesh;

  private bx = 0;
  private by = 0.14;
  private bz = 24;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private holeX = 0;
  private holeZ = -22;
  private aimYaw = 0;
  private powerPhase = 0;
  private state: 'aim' | 'flight' = 'aim';
  private strokes = 0;
  private hole = 1;
  private maxHoles = 5;
  private score = 0;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.mixers = [];
    const { worldGroup, studio } = ctx;

    // Striped Golf Fairway PBR
    const fairwayPbr = pbrLab.getSurfaceBundle('golf-fairway', studio.accentHex, [4, 10]);
    const fairwayMat = new THREE.MeshStandardMaterial({
      map: fairwayPbr.map,
      roughnessMap: fairwayPbr.roughnessMap,
      roughness: 0.85,
      metalness: 0.02,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), fairwayMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    worldGroup.add(ground);

    // Putting green + cup + flagstick
    const green = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 7.6, 0.08, 36),
      new THREE.MeshStandardMaterial({ color: '#1F7A3E', roughness: 0.72 })
    );
    green.position.set(0, 0.04, -22);
    green.receiveShadow = true;
    worldGroup.add(green);

    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 0.12, 18),
      new THREE.MeshBasicMaterial({ color: '#07090D' })
    );
    cup.position.set(0, 0.06, -22);
    worldGroup.add(cup);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 4.4, 8),
      new THREE.MeshStandardMaterial({ color: '#F8FAFC', metalness: 0.6, roughness: 0.25 })
    );
    pole.position.set(0, 2.2, -22);
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.9),
      new THREE.MeshStandardMaterial({ color: studio.accentHex, side: THREE.DoubleSide })
    );
    flag.position.set(0.75, 4.0, -22);
    worldGroup.add(pole, flag);

    // Sand Bunkers + Shimmering Water Pond
    const sandMat = new THREE.MeshStandardMaterial({ color: '#CBB88D', roughness: 0.94 });
    for (const [sx, sz, rad] of [
      [-9.5, -16, 4.2],
      [10.2, -19, 3.8],
      [-7.8, 4, 3.6],
    ] as const) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.1, 0.06, 20), sandMat);
      b.position.set(sx, 0.03, sz);
      worldGroup.add(b);
    }

    const pond = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 8.5, 0.05, 28),
      new THREE.MeshPhysicalMaterial({
        color: '#0C4A6E',
        roughness: 0.14,
        metalness: 0.25,
        clearcoat: 0.85,
        envMapIntensity: 0.7,
      })
    );
    pond.position.set(14.5, 0.03, 0);
    worldGroup.add(pond);

    // PlayCanvas Studio Clubhouse, Rolling Terrain Backdrop & Scenic Trees
    for (const [id, x, y, z, sz, rotY] of [
      ['pc-house', -22, 0, -28, 16, 0.6],
      ['pc-terrain', 0, -4.5, -62, 130, 0],
      ['pc-tree', -18, 0, -12, 8.2, 0.2],
      ['pc-tree', 20, 0, -18, 9.0, 1.4],
      ['pc-tree', -19, 0, 8, 7.6, 2.1],
      ['pc-tree', 22, 0, 12, 8.6, 0.9],
    ] as const) {
      glbVault
        .spawnNormalizedAsset(id, { targetSize: sz })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.set(x, y, z);
          rig.root.rotation.y = rotY;
          worldGroup.add(rig.root);
        })
        .catch(() => {});
    }

    // Sculpted Evergreen Trees lining the fairway
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4A3426', roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#1B4D33', roughness: 0.78 });
    for (let i = 0; i < 36; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tx = side * (16 + (i % 5) * 3.8);
      const tz = -34 + i * 2.1;
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 2.4, 8), trunkMat);
      trunk.position.y = 1.2;
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(2.0, 3.8, 10), leafMat);
      c1.position.y = 3.6;
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.4, 3.0, 10), leafMat);
      c2.position.y = 5.4;
      tree.add(trunk, c1, c2);
      tree.position.set(tx, 0, tz);
      worldGroup.add(tree);
    }

    // Golf Ball + Aim Ribbon
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 18, 18),
      new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.32, metalness: 0.05 })
    );
    this.ball.castShadow = true;
    worldGroup.add(this.ball);

    this.aimLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.04, 4.6),
      new THREE.MeshStandardMaterial({
        color: studio.accentHex,
        emissive: new THREE.Color(studio.accentHex),
        emissiveIntensity: 1.4,
      })
    );
    worldGroup.add(this.aimLine);

    // Load Real GLB Wildlife & Clubhouse Assets!
    const assets: Array<{ id: string; pos: [number, number, number]; size: number; rotY?: number }> = [
      { id: 'xbot', pos: [-2.2, 0, 24.5], size: 1.85, rotY: Math.PI / 2 },
      { id: 'duck', pos: [13.5, 0.08, -1.2], size: 1.1, rotY: -0.6 },
      { id: 'fox', pos: [-14.2, 0, -6.5], size: 1.4, rotY: 1.1 },
      { id: 'stork', pos: [5, 11.5, -14], size: 2.2, rotY: -0.8 },
      { id: 'lantern', pos: [-6.5, 0, 26], size: 2.8 },
      { id: 'lantern', pos: [6.5, 0, 26], size: 2.8 },
      { id: 'sheen-chair', pos: [-9.5, 0, 27], size: 1.5, rotY: 0.5 },
      { id: 'flower', pos: [-7.5, 0, -21], size: 0.9 },
      { id: 'flower', pos: [7.5, 0, -21], size: 0.9 },
    ];
    for (const a of assets) {
      glbVault
        .spawnNormalizedAsset(a.id, { targetSize: a.size })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.set(a.pos[0], a.pos[1], a.pos[2]);
          if (a.rotY) rig.root.rotation.y = a.rotY;
          if (rig.mixer) this.mixers.push(rig.mixer);
          worldGroup.add(rig.root);
        })
        .catch(() => {});
    }

    this.resetHole(true);
  }

  private resetHole(fullReset: boolean): void {
    if (fullReset) {
      this.hole = 1;
      this.score = 0;
    }
    this.bx = (this.hole % 2 === 0 ? -1 : 1) * (this.hole - 1) * 1.4;
    this.by = 0.22;
    this.bz = 22 - (this.hole % 2) * 3;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.strokes = 0;
    this.aimYaw = Math.atan2(this.holeX - this.bx, this.holeZ - this.bz);
    this.state = 'aim';
    this.ball.position.set(this.bx, this.by, this.bz);
    this.aimLine.visible = true;
    this.report();
  }

  public startRun(): void {
    this.resetHole(true);
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(_config: StudioConfig): void {}

  private report(): void {
    const dist = Math.round(Math.hypot(this.bx - this.holeX, this.bz - this.holeZ));
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: Math.max(1, 4 - this.strokes),
      health: this.maxHoles - this.hole + 1,
      maxHealth: this.maxHoles,
      metricLabel: 'Pin Dist',
      metricValue: `${dist}m`,
      secondaryLabel: 'Hole · Strokes',
      secondaryValue: `${this.hole}/${this.maxHoles} · ${this.strokes}`,
      meterValue: this.state === 'aim' ? 0.5 + 0.5 * Math.sin(this.powerPhase) : undefined,
      meterLabel: 'Swing Power',
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    for (const m of this.mixers) m.update(dt);

    if (phase === 'title') {
      const a = this.elapsed * 0.25;
      this.ctx.camera.position.set(Math.sin(a) * 18, 9.5, 22);
      this.ctx.camera.lookAt(0, 1, -10);
      return;
    }
    if (phase !== 'playing') return;

    if (this.state === 'aim') {
      this.powerPhase += dt * 2.8;
      this.aimYaw -= input.moveX * 1.35 * dt;
      const dx = Math.sin(this.aimYaw);
      const dz = Math.cos(this.aimYaw);
      this.aimLine.position.set(this.bx + dx * 2.6, 0.16, this.bz + dz * 2.6);
      this.aimLine.rotation.y = this.aimYaw;

      if (input.primaryJustPressed || input.pointerTap) {
        const power = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.powerPhase));
        const speed = 12 + power * 24;
        this.vx = dx * speed;
        this.vz = dz * speed;
        this.vy = 6 + power * 11;
        this.strokes += 1;
        this.state = 'flight';
        this.aimLine.visible = false;
        arcadeAudio.playJump();
      }
      this.ctx.camera.position.lerp(
        new THREE.Vector3(this.bx - dx * 8.5, 4.8, this.bz - dz * 8.5),
        1 - Math.exp(-6 * dt)
      );
      this.ctx.camera.lookAt(this.bx + dx * 12, 1.0, this.bz + dz * 12);
    } else {
      this.vy -= 19 * dt;
      this.bx += this.vx * dt;
      this.by += this.vy * dt;
      this.bz += this.vz * dt;
      if (this.by <= 0.22) {
        this.by = 0.22;
        if (Math.abs(this.vy) > 1.8) {
          this.vy = -this.vy * 0.44;
          this.vx *= 0.82;
          this.vz *= 0.82;
        } else {
          this.vy = 0;
          this.vx *= Math.exp(-2.8 * dt);
          this.vz *= Math.exp(-2.8 * dt);
        }
      }
      this.ball.position.set(this.bx, this.by, this.bz);

      const distToCup = Math.hypot(this.bx - this.holeX, this.bz - this.holeZ);
      const planarSpeed = Math.hypot(this.vx, this.vz);
      if (distToCup < 1.25 && this.by < 0.7 && planarSpeed < 10) {
        const bonus = Math.max(250, 1200 - this.strokes * 220);
        this.score += bonus;
        arcadeAudio.playCollect(3);
        if (this.hole >= this.maxHoles) {
          this.ctx.finishRun('victory', Math.round(this.score), `Tour Champion · ${this.maxHoles} Holes`);
          return;
        }
        this.hole += 1;
        this.resetHole(false);
        return;
      }

      if (this.by <= 0.23 && planarSpeed < 0.45) {
        this.vx = 0;
        this.vz = 0;
        this.state = 'aim';
        this.aimYaw = Math.atan2(this.holeX - this.bx, this.holeZ - this.bz);
        this.aimLine.visible = true;
      }

      this.ctx.camera.position.lerp(
        new THREE.Vector3(this.bx, Math.max(4.5, this.by + 5.5), this.bz + 11.5),
        1 - Math.exp(-5 * dt)
      );
      this.ctx.camera.lookAt(this.bx, this.by, this.bz - 4);
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.06) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
  }
}

/**
 * 3. STREET & ARENA BASKETBALL — Varnished Maple PBR Court, Glass Backboard, Rigged Xbot Shooter & Stadium.
 */
export class BasketballCourtThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private disposed = false;
  private mixers: THREE.AnimationMixer[] = [];
  private ball!: THREE.Mesh;
  private shooterGroup = new THREE.Group();

  private px = 0;
  private pz = 9.5;
  private bx = 0;
  private by = 1.6;
  private bz = 9.5;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private hoopZ = -10.2;
  private hoopY = 4.2;
  private powerPhase = 0;
  private state: 'ready' | 'air' = 'ready';
  private score = 0;
  private streak = 0;
  private timeLeft = 60;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.mixers = [];
    const { worldGroup, studio } = ctx;

    // Varnished Maple Hardwood PBR Court
    const courtPbr = pbrLab.getSurfaceBundle('maple-court', studio.accentHex, [1, 1]);
    const court = new THREE.Mesh(
      new THREE.BoxGeometry(24, 0.24, 28),
      new THREE.MeshStandardMaterial({
        map: courtPbr.map,
        roughnessMap: courtPbr.roughnessMap,
        bumpMap: courtPbr.bumpMap,
        bumpScale: 0.02,
        roughness: 0.36,
        metalness: 0.06,
      })
    );
    court.position.y = -0.12;
    court.receiveShadow = true;
    worldGroup.add(court);

    // Full Arena Grandstands & Floodlights
    buildStadiumStands(worldGroup, 16, 18, studio.accentHex);

    // Basketball Stanchion + Glass Backboard + Orange Rim + Net
    const stanchion = new THREE.Group();
    const metalMat = new THREE.MeshStandardMaterial({ color: '#1F2937', metalness: 0.78, roughness: 0.28 });
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, 5.2, 0.55), metalMat);
    post.position.set(0, 2.6, -12.1);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 2.2), metalMat);
    arm.position.set(0, 4.9, -11.2);
    const board = new THREE.Mesh(
      new THREE.MeshPhysicalMaterial ? new THREE.BoxGeometry(2.6, 1.7, 0.08) : new THREE.BoxGeometry(2.6, 1.7, 0.08),
      new THREE.MeshPhysicalMaterial({
        color: '#E2E8F0',
        roughness: 0.08,
        transmission: 0.6,
        transparent: true,
        opacity: 0.78,
        envMapIntensity: 0.65,
      })
    );
    board.position.set(0, 4.9, -10.85);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.52, 0.055, 12, 24),
      new THREE.MeshStandardMaterial({ color: '#EA580C', metalness: 0.65, roughness: 0.28 })
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, this.hoopY, this.hoopZ);
    const net = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.32, 0.85, 12, 1, true),
      new THREE.MeshStandardMaterial({ color: '#F8FAFC', wireframe: true })
    );
    net.position.set(0, this.hoopY - 0.44, this.hoopZ);
    stanchion.add(post, arm, board, rim, net);
    worldGroup.add(stanchion);

    // Basketball
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 20, 20),
      new THREE.MeshStandardMaterial({ color: '#D95B16', roughness: 0.58, metalness: 0.05 })
    );
    this.ball.castShadow = true;
    worldGroup.add(this.ball);
    worldGroup.add(this.shooterGroup);

    // Rigged Xbot Shooter + Sideline GLB Assets
    glbVault
      .spawnNormalizedAsset('xbot', { targetSize: 1.95, yawOffset: Math.PI })
      .then((rig) => {
        if (this.disposed) return;
        if (rig.mixer) this.mixers.push(rig.mixer);
        this.shooterGroup.add(rig.root);
      })
      .catch(() => {});

    const courtProps: Array<{ id: string; pos: [number, number, number]; size: number; rotY?: number }> = [
      { id: 'boombox', pos: [-9.8, 0, -6.5], size: 1.6, rotY: 0.6 },
      { id: 'water-bottle', pos: [10.4, 0, 2.0], size: 0.85 },
      { id: 'pro-shoe', pos: [10.2, 0, -4.5], size: 1.0, rotY: -0.7 },
      { id: 'michelle', pos: [-10.5, 0, 3.5], size: 1.85, rotY: Math.PI / 2 },
      { id: 'cesium-man', pos: [10.8, 0, -1.5], size: 1.85, rotY: -Math.PI / 2 },
    ];
    for (const p of courtProps) {
      glbVault
        .spawnNormalizedAsset(p.id, { targetSize: p.size })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.set(p.pos[0], p.pos[1], p.pos[2]);
          if (p.rotY) rig.root.rotation.y = p.rotY;
          if (rig.mixer) this.mixers.push(rig.mixer);
          worldGroup.add(rig.root);
        })
        .catch(() => {});
    }

    this.resetRun();
  }

  private resetRun(): void {
    this.px = 0;
    this.pz = 6.5;
    this.score = 0;
    this.streak = 0;
    this.timeLeft = 60;
    this.state = 'ready';
    this.shooterGroup.position.set(this.px, 0, this.pz + 1.0);
    this.report();
  }

  public startRun(): void {
    this.resetRun();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(_config: StudioConfig): void {}

  private report(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: Math.max(1, 1 + this.streak),
      health: Math.ceil((this.timeLeft / 60) * 5),
      maxHealth: 5,
      metricLabel: 'Time',
      metricValue: `${Math.ceil(this.timeLeft)}s`,
      secondaryLabel: 'Streak',
      secondaryValue: `${this.streak}x`,
      meterValue: this.state === 'ready' ? 0.5 + 0.5 * Math.sin(this.powerPhase) : undefined,
      meterLabel: 'Shot Release',
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    for (const m of this.mixers) m.update(dt);

    if (phase === 'title') {
      const a = Math.sin(this.elapsed * 0.4) * 0.6;
      this.ctx.camera.position.set(Math.sin(a) * 12, 4.6, 11.5);
      this.ctx.camera.lookAt(0, 3.2, -9.5);
      return;
    }
    if (phase !== 'playing') return;

    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.ctx.finishRun('victory', Math.round(this.score), `Buzzer Beater · ${this.streak} Best Streak`);
      return;
    }

    if (this.state === 'ready') {
      this.powerPhase += dt * 3.4;
      this.px = clamp(this.px + input.moveX * 7.5 * dt, -7.8, 7.8);
      this.pz = clamp(this.pz - input.moveY * 5.2 * dt, 0.5, 10.5);
      this.shooterGroup.position.set(this.px, 0, this.pz + 1.0);
      this.bx = this.px;
      this.by = 1.85;
      this.bz = this.pz;
      this.ball.position.set(this.bx, this.by, this.bz);

      if (input.primaryJustPressed || input.pointerTap) {
        const meter = 0.5 + 0.5 * Math.sin(this.powerPhase);
        const accuracy = 1 - Math.abs(meter - 0.56) * 2.2;
        const flightTime = 1.05;
        const missJitter = accuracy > 0.6 ? 0 : (0.6 - accuracy) * (meter > 0.56 ? 1.8 : -1.8);
        this.vx = (0 - this.bx + missJitter * 0.35) / flightTime;
        this.vz = (this.hoopZ - this.bz + missJitter) / flightTime;
        this.vy = (this.hoopY - this.by + 0.5 * 16.5 * flightTime * flightTime) / flightTime;
        this.state = 'air';
        arcadeAudio.playJump();
      }
    } else {
      this.vy -= 16.5 * dt;
      this.bx += this.vx * dt;
      this.by += this.vy * dt;
      this.bz += this.vz * dt;
      this.ball.position.set(this.bx, this.by, this.bz);
      this.ball.rotation.x -= dt * 8;

      if (
        this.vy < 0 &&
        Math.abs(this.by - this.hoopY) < 0.65 &&
        Math.hypot(this.bx, this.bz - this.hoopZ) < 0.85
      ) {
        this.streak += 1;
        const pts = (this.pz > 6.8 ? 300 : 200) * Math.min(4, 1 + Math.floor(this.streak / 2));
        this.score += pts;
        this.ctx.triggerShake(0.22);
        arcadeAudio.playCollect(this.streak);
        this.state = 'ready';
      } else if (this.by <= 0.32 || this.bz < -13) {
        this.streak = 0;
        this.state = 'ready';
      }
    }

    this.ctx.camera.position.lerp(
      new THREE.Vector3(this.px * 0.72, 4.3, this.pz + 6.8),
      1 - Math.exp(-7 * dt)
    );
    this.ctx.camera.lookAt(0, 3.6, this.hoopZ);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.06) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
  }
}

/**
 * 4. SOCCER STADIUM — Mowed Emerald Turf PBR, Full Grandstands, Diving GLB Goalkeeper & Penalty Shot Physics.
 */
export class SoccerStadiumThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private disposed = false;
  private mixers: THREE.AnimationMixer[] = [];
  private ball!: THREE.Mesh;
  private keeperGroup = new THREE.Group();
  private targetRing!: THREE.Mesh;

  private aimX = 0;
  private aimY = 1.6;
  private keeperX = 0;
  private keeperTargetX = 0;
  private bx = 0;
  private by = 0.28;
  private bz = 8.5;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private powerPhase = 0;
  private state: 'aim' | 'shot' | 'reset' = 'aim';
  private resetTimer = 0;
  private kicks = 0;
  private maxKicks = 8;
  private goals = 0;
  private score = 0;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.mixers = [];
    const { worldGroup, studio } = ctx;

    // Mowed Striped Stadium Turf PBR
    const turfPbr = pbrLab.getSurfaceBundle('stadium-turf', studio.accentHex, [1, 1]);
    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(54, 48),
      new THREE.MeshStandardMaterial({
        map: turfPbr.map,
        roughnessMap: turfPbr.roughnessMap,
        roughness: 0.86,
        metalness: 0.02,
      })
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.receiveShadow = true;
    worldGroup.add(pitch);

    buildStadiumStands(worldGroup, 24, 20, studio.accentHex);

    // Championship Goal Frame + Net
    const postMat = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.25, metalness: 0.35 });
    const goalZ = -10.5;
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 3.4, 12), postMat);
    postL.position.set(-4.2, 1.7, goalZ);
    const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 3.4, 12), postMat);
    postR.position.set(4.2, 1.7, goalZ);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 8.6, 12), postMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 3.4, goalZ);
    const netMat = new THREE.MeshStandardMaterial({ color: '#E2E8F0', wireframe: true, transparent: true, opacity: 0.62 });
    const backNet = new THREE.Mesh(new THREE.BoxGeometry(8.4, 3.4, 2.2), netMat);
    backNet.position.set(0, 1.7, goalZ - 1.1);
    worldGroup.add(postL, postR, bar, backNet);

    // Target aim reticle inside goal
    this.targetRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.58, 0.06, 10, 24),
      new THREE.MeshStandardMaterial({
        color: studio.accentHex,
        emissive: new THREE.Color(studio.accentHex),
        emissiveIntensity: 1.5,
      })
    );
    this.targetRing.position.set(0, 1.6, goalZ + 0.1);
    worldGroup.add(this.targetRing);

    // Soccer Ball
    this.ball = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.28, 2),
      new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.38, metalness: 0.08 })
    );
    this.ball.castShadow = true;
    worldGroup.add(this.ball);

    // Goalkeeper GLB + Sideline Props
    this.keeperGroup.position.set(0, 0, goalZ + 0.65);
    worldGroup.add(this.keeperGroup);
    glbVault
      .spawnNormalizedAsset('xbot', { targetSize: 2.05 })
      .then((rig) => {
        if (this.disposed) return;
        if (rig.mixer) this.mixers.push(rig.mixer);
        this.keeperGroup.add(rig.root);
      })
      .catch(() => {});

    for (const [id, x, z, sz] of [
      ['water-bottle', -7.2, -10.0, 0.85],
      ['pro-shoe', 7.5, -9.8, 0.95],
      ['watch', 0, -14.5, 2.2],
      ['soldier', -12.5, -5.0, 1.85],
      ['cesium-man', 12.5, -5.0, 1.85],
    ] as const) {
      glbVault
        .spawnNormalizedAsset(id, { targetSize: sz })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.set(x, 0, z);
          if (rig.mixer) this.mixers.push(rig.mixer);
          worldGroup.add(rig.root);
        })
        .catch(() => {});
    }

    this.resetRun();
  }

  private resetBall(): void {
    this.bx = 0;
    this.by = 0.28;
    this.bz = 8.5;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.state = 'aim';
    this.keeperGroup.rotation.z = 0;
    this.ball.position.set(this.bx, this.by, this.bz);
    this.targetRing.visible = true;
  }

  private resetRun(): void {
    this.kicks = 0;
    this.goals = 0;
    this.score = 0;
    this.resetBall();
    this.report();
  }

  public startRun(): void {
    this.resetRun();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(_config: StudioConfig): void {}

  private report(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: Math.max(1, 1 + this.goals),
      health: this.maxKicks - this.kicks,
      maxHealth: this.maxKicks,
      metricLabel: 'Goals',
      metricValue: `${this.goals}/${this.maxKicks}`,
      secondaryLabel: 'Kicks Left',
      secondaryValue: String(Math.max(0, this.maxKicks - this.kicks)),
      meterValue: this.state === 'aim' ? 0.5 + 0.5 * Math.sin(this.powerPhase) : undefined,
      meterLabel: 'Strike Power',
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    for (const m of this.mixers) m.update(dt);

    if (phase === 'title') {
      const a = Math.sin(this.elapsed * 0.35) * 0.5;
      this.ctx.camera.position.set(Math.sin(a) * 11, 3.8, 14.5);
      this.ctx.camera.lookAt(0, 1.5, -10);
      return;
    }
    if (phase !== 'playing') return;

    if (this.state === 'aim') {
      this.powerPhase += dt * 3.5;
      this.aimX = clamp(this.aimX + input.moveX * 6.5 * dt, -3.7, 3.7);
      this.aimY = clamp(this.aimY + input.moveY * 3.5 * dt, 0.5, 3.0);
      this.targetRing.position.set(this.aimX, this.aimY, -10.35);

      this.keeperX = Math.sin(this.elapsed * 2.2) * 2.2;
      this.keeperGroup.position.x = this.keeperX;

      if (input.primaryJustPressed || input.pointerTap) {
        const power = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(this.powerPhase));
        const flightTime = 0.82 - power * 0.22;
        this.vx = (this.aimX - this.bx) / flightTime;
        this.vz = (-10.5 - this.bz) / flightTime;
        this.vy = (this.aimY - this.by + 0.5 * 9.8 * flightTime * flightTime) / flightTime;
        this.keeperTargetX = clamp(this.aimX * (0.45 + Math.random() * 0.55) + (Math.random() - 0.5) * 2.8, -3.5, 3.5);
        this.state = 'shot';
        this.kicks += 1;
        this.targetRing.visible = false;
        arcadeAudio.playJump();
      }
    } else if (this.state === 'shot') {
      this.vy -= 9.8 * dt;
      this.bx += this.vx * dt;
      this.by = Math.max(0.28, this.by + this.vy * dt);
      this.bz += this.vz * dt;
      this.ball.position.set(this.bx, this.by, this.bz);
      this.ball.rotation.x -= dt * 14;

      this.keeperX = damp(this.keeperX, this.keeperTargetX, 7.5, dt);
      this.keeperGroup.position.x = this.keeperX;
      this.keeperGroup.rotation.z = clamp(-(this.keeperTargetX - this.keeperX) * 0.35, -0.75, 0.75);

      if (this.bz <= -10.1) {
        const saved = Math.abs(this.bx - this.keeperX) < 1.15 && this.by < 2.25;
        const onTarget = Math.abs(this.bx) < 4.05 && this.by < 3.3;
        if (onTarget && !saved) {
          this.goals += 1;
          const topBins = Math.abs(this.bx) > 2.4 && this.by > 1.8 ? 250 : 0;
          this.score += 500 + topBins;
          this.ctx.triggerShake(0.32);
          arcadeAudio.playCollect(3);
        } else {
          arcadeAudio.playHit();
        }
        this.state = 'reset';
        this.resetTimer = 0.85;
      }
    } else {
      this.resetTimer -= dt;
      if (this.resetTimer <= 0) {
        if (this.kicks >= this.maxKicks) {
          this.ctx.finishRun('victory', Math.round(this.score), `Shootout Complete · ${this.goals}/${this.maxKicks} Goals`);
          return;
        }
        this.resetBall();
      }
    }

    this.ctx.camera.position.lerp(new THREE.Vector3(this.bx * 0.35, 3.1, 14.5), 1 - Math.exp(-6 * dt));
    this.ctx.camera.lookAt(0, 1.5, -10.5);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.06) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
  }
}
