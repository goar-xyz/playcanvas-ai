import * as THREE from 'three';
import type { GamePhase, StudioConfig, UnifiedInputState } from '../../types/game';
import { clamp, createSeededRandom, damp } from '../engineTypes';
import { arcadeAudio } from '../audio';
import { glbVault } from './glbVault';
import { pbrLab } from './pbrTextureLab';
import type { ThreeGameContext, ThreeShowcaseModule } from './openWorldThree';

/**
 * 1. SKATE PARK 3D — Troweled Concrete PBR Bowl, Steel Coping Ramps, Grind Rails, Boombox & Rigged Xbot Skater.
 */
export class SkateParkThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private disposed = false;
  private mixers: THREE.AnimationMixer[] = [];
  private skaterGroup = new THREE.Group();
  private boardGroup = new THREE.Group();
  private rails: Array<{ x: number; z: number; len: number }> = [];
  private ramps: Array<{ x: number; z: number }> = [];
  private orbs: Array<{ mesh: THREE.Mesh; x: number; y: number; z: number; collected: boolean }> = [];

  private px = 0;
  private py = 0.25;
  private pz = 18;
  private vy = 0;
  private yaw = 0;
  private speed = 12;
  private trickSpin = 0;
  private grounded = true;
  private score = 0;
  private combo = 1;
  private timeLeft = 75;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.mixers = [];
    const { worldGroup, studio } = ctx;

    // Troweled Concrete PBR Skate Plaza
    const concPbr = pbrLab.getSurfaceBundle('skate-concrete', studio.accentHex, [8, 8]);
    const plaza = new THREE.Mesh(
      new THREE.PlaneGeometry(96, 96),
      new THREE.MeshStandardMaterial({
        map: concPbr.map,
        roughnessMap: concPbr.roughnessMap,
        bumpMap: concPbr.bumpMap,
        bumpScale: 0.04,
        roughness: 0.72,
        metalness: 0.08,
      })
    );
    plaza.rotation.x = -Math.PI / 2;
    plaza.receiveShadow = true;
    worldGroup.add(plaza);

    // Quarterpipe Ramps + Steel Coping + Funboxes + Grind Rails
    const rampMat = new THREE.MeshStandardMaterial({ color: '#4B5563', roughness: 0.64, metalness: 0.14 });
    const steelMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.85, roughness: 0.22 });
    const accentMat = new THREE.MeshStandardMaterial({
      color: studio.accentHex,
      emissive: new THREE.Color(studio.accentHex),
      emissiveIntensity: 1.3,
    });

    this.ramps = [
      { x: 0, z: -18 },
      { x: -16, z: 0 },
      { x: 16, z: 0 },
      { x: 0, z: 24 },
    ];
    for (const r of this.ramps) {
      const g = new THREE.Group();
      const wedge = new THREE.Mesh(new THREE.BoxGeometry(9.5, 2.2, 5.4), rampMat);
      wedge.position.y = 0.8;
      wedge.rotation.x = 0.34;
      wedge.castShadow = true;
      wedge.receiveShadow = true;
      const coping = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 9.6, 12), steelMat);
      coping.rotation.z = Math.PI / 2;
      coping.position.set(0, 2.0, -2.5);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.14, 0.2), accentMat);
      stripe.position.set(0, 1.85, -2.35);
      g.add(wedge, coping, stripe);
      g.position.set(r.x, 0, r.z);
      g.lookAt(0, 0, 0);
      worldGroup.add(g);
    }

    this.rails = [
      { x: -7, z: -5, len: 12 },
      { x: 7, z: 5, len: 12 },
      { x: 0, z: 0, len: 10 },
    ];
    for (const rail of this.rails) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, rail.len, 10), steelMat);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(rail.x, 0.95, rail.z);
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.95, 8), steelMat);
      p1.position.set(rail.x, 0.48, rail.z - rail.len * 0.42);
      const p2 = p1.clone();
      p2.position.z = rail.z + rail.len * 0.42;
      worldGroup.add(bar, p1, p2);
    }

    // Collectible Trick Orbs above ramps & rails
    this.orbs = [];
    const orbGeo = new THREE.OctahedronGeometry(0.55, 0);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rad = i % 2 === 0 ? 15 : 8;
      const ox = Math.cos(a) * rad;
      const oz = Math.sin(a) * rad;
      const oy = i % 2 === 0 ? 2.8 : 1.7;
      const mesh = new THREE.Mesh(orbGeo, accentMat);
      mesh.position.set(ox, oy, oz);
      worldGroup.add(mesh);
      this.orbs.push({ mesh, x: ox, y: oy, z: oz, collected: false });
    }

    // Detailed Skateboard Assembly + Rigged Xbot Rider
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.06, 1.35),
      new THREE.MeshPhysicalMaterial({ color: studio.accentHex, roughness: 0.35, clearcoat: 0.7 })
    );
    deck.position.y = 0.16;
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.4 });
    for (const [wx, wz] of [
      [-0.18, -0.45],
      [0.18, -0.45],
      [-0.18, 0.45],
      [0.18, 0.45],
    ]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 10), wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.08, wz);
      this.boardGroup.add(w);
    }
    this.boardGroup.add(deck);
    this.skaterGroup.add(this.boardGroup);
    worldGroup.add(this.skaterGroup);

    glbVault
      .spawnNormalizedAsset('xbot', { targetSize: 1.78, yawOffset: Math.PI / 2 })
      .then((rig) => {
        if (this.disposed) return;
        rig.root.position.y = 0.2;
        if (rig.mixer) this.mixers.push(rig.mixer);
        this.skaterGroup.add(rig.root);
      })
      .catch(() => {});

    // Street Environment GLB Props (PlayCanvas Architectural Concrete Pavilion, Virtual City Skyline, BoomBox, Street Lanterns, Trees)
    const props: Array<{ id: string; pos: [number, number, number]; size: number; rotY?: number }> = [
      { id: 'pc-concrete-pavilion', pos: [0, 0, -34], size: 42 },
      { id: 'virtual-city', pos: [0, -0.5, -62], size: 62 },
      { id: 'pc-house', pos: [34, 0, -14], size: 16, rotY: -1.4 },
      { id: 'pc-tree', pos: [-26, 0, -14], size: 8.5 },
      { id: 'pc-tree', pos: [26, 0, 14], size: 7.5 },
      { id: 'boombox', pos: [-11.5, 0, 12.5], size: 1.9, rotY: 0.8 },
      { id: 'lantern', pos: [-22, 0, -22], size: 4.2 },
      { id: 'lantern', pos: [22, 0, -22], size: 4.2 },
      { id: 'lantern', pos: [-22, 0, 22], size: 4.2 },
      { id: 'lantern', pos: [22, 0, 22], size: 4.2 },
      { id: 'cesium-man', pos: [14, 0, 14], size: 1.8, rotY: -2.2 },
      { id: 'flamingo', pos: [-8, 12, -16], size: 2.0 },
    ];
    for (const p of props) {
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
    this.py = 0.02;
    this.pz = 14;
    this.vy = 0;
    this.yaw = 0;
    this.speed = 11;
    this.trickSpin = 0;
    this.grounded = true;
    this.score = 0;
    this.combo = 1;
    this.timeLeft = 75;
    for (const o of this.orbs) {
      o.collected = false;
      o.mesh.visible = true;
    }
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
      combo: this.combo,
      health: Math.ceil((this.timeLeft / 75) * 5),
      maxHealth: 5,
      metricLabel: 'Time',
      metricValue: `${Math.ceil(this.timeLeft)}s`,
      secondaryLabel: 'Air Combo',
      secondaryValue: `${this.combo}x`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    for (const m of this.mixers) m.update(dt);
    for (const o of this.orbs) {
      o.mesh.rotation.y += dt * 2.1;
    }

    if (phase === 'title') {
      const a = this.elapsed * 0.35;
      this.skaterGroup.position.set(Math.cos(a) * 10, 0.05, Math.sin(a) * 10);
      this.skaterGroup.rotation.y = -a;
      this.ctx.camera.position.set(Math.cos(a + 0.6) * 17, 4.5, Math.sin(a + 0.6) * 17);
      this.ctx.camera.lookAt(this.skaterGroup.position.x, 1.2, this.skaterGroup.position.z);
      return;
    }
    if (phase !== 'playing') return;

    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.ctx.finishRun('victory', Math.round(this.score), `Skate Jam Complete · ${this.combo}x Max Flow`);
      return;
    }

    this.yaw -= input.moveX * 2.4 * dt;
    const targetSpd = input.upHeld || input.moveY > 0.1 ? 20 : input.downHeld ? 6 : 13;
    this.speed = damp(this.speed, targetSpd, 4, dt);
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    this.px = clamp(this.px + fx * this.speed * dt, -34, 34);
    this.pz = clamp(this.pz + fz * this.speed * dt, -34, 34);

    // Ollie / Ramp launch
    let nearRamp = false;
    for (const r of this.ramps) {
      if (Math.hypot(this.px - r.x, this.pz - r.z) < 5.5) nearRamp = true;
    }
    if (this.grounded && (input.primaryJustPressed || (nearRamp && this.speed > 14))) {
      this.vy = nearRamp ? 13.2 : 8.5;
      this.grounded = false;
      this.combo += 1;
      this.score += nearRamp ? 250 : 90;
      arcadeAudio.playJump();
    }
    if (!this.grounded && (input.secondaryHeld || input.primaryHeld)) {
      this.trickSpin += dt * 10.5;
      this.score += 180 * dt;
    }

    this.vy -= 21 * dt;
    this.py += this.vy * dt;
    if (this.py <= 0.02) {
      this.py = 0.02;
      this.vy = 0;
      this.grounded = true;
      this.trickSpin = damp(this.trickSpin, 0, 12, dt);
    }

    // Rail grind detection
    for (const rail of this.rails) {
      if (Math.abs(this.px - rail.x) < 1.1 && Math.abs(this.pz - rail.z) < rail.len * 0.5 && this.py < 1.4 && this.py > 0.35) {
        this.py = 1.02;
        this.vy = Math.max(0, this.vy);
        this.score += 240 * dt;
      }
    }

    // Collect orbs
    for (const o of this.orbs) {
      if (o.collected) continue;
      if (Math.hypot(this.px - o.x, this.py + 0.9 - o.y, this.pz - o.z) < 2.2) {
        o.collected = true;
        o.mesh.visible = false;
        this.score += 350 * this.combo;
        arcadeAudio.playCollect(this.combo);
      }
    }

    this.skaterGroup.position.set(this.px, this.py, this.pz);
    this.skaterGroup.rotation.set(0, this.yaw, 0);
    this.boardGroup.rotation.z = this.trickSpin;

    this.ctx.camera.position.lerp(
      new THREE.Vector3(this.px - fx * 8.2, this.py + 3.6, this.pz - fz * 8.2),
      1 - Math.exp(-7 * dt)
    );
    this.ctx.camera.lookAt(this.px + fx * 5, this.py + 1.3, this.pz + fz * 5);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
  }
}

/**
 * 2. DOWNHILL MTB — Alpine Dirt PBR Trail, Dense Pine Forest, Jumping MTB + Rigged Rider, Horse & Fox Wildlife.
 */
export class BikeDownhillThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private disposed = false;
  private mixers: THREE.AnimationMixer[] = [];
  private bikeGroup = new THREE.Group();
  private wheels: THREE.Object3D[] = [];
  private trailSegments: THREE.Group[] = [];
  private gates: Array<{ mesh: THREE.Mesh; x: number; z: number; passed: boolean }> = [];
  private rng = createSeededRandom(42);

  private px = 0;
  private py = 0.05;
  private vy = 0;
  private speed = 26;
  private dist = 0;
  private score = 0;
  private health = 3;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.mixers = [];
    this.wheels = [];
    this.trailSegments = [];
    this.gates = [];
    const { worldGroup, studio, template } = ctx;
    this.rng = createSeededRandom(template.params.seed);

    const dirtPbr = pbrLab.getSurfaceBundle('mountain-dirt', studio.accentHex, [2, 10]);
    const trailMat = new THREE.MeshStandardMaterial({
      map: dirtPbr.map,
      roughnessMap: dirtPbr.roughnessMap,
      bumpMap: dirtPbr.bumpMap,
      bumpScale: 0.08,
      roughness: 0.9,
    });
    const cliffMat = new THREE.MeshStandardMaterial({ color: '#333C4A', roughness: 0.88 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4A3426', roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#1B4B30', roughness: 0.78 });

    // Scrolling Alpine Trail Segments with Pine Trees & Cliffs
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Group();
      const road = new THREE.Mesh(new THREE.PlaneGeometry(16, 40), trailMat);
      road.rotation.x = -Math.PI / 2;
      road.receiveShadow = true;
      seg.add(road);

      // Mountain banks & evergreen pines
      for (const side of [-1, 1]) {
        const bank = new THREE.Mesh(new THREE.BoxGeometry(14, 5.5, 40), cliffMat);
        bank.position.set(side * 14.5, 2.2, 0);
        bank.rotation.z = side * -0.25;
        seg.add(bank);

        for (let t = 0; t < 5; t++) {
          const tree = new THREE.Group();
          const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.36, 2.4, 7), trunkMat);
          tr.position.y = 1.2;
          const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.9, 4.2, 8), leafMat);
          c1.position.y = 3.8;
          tree.add(tr, c1);
          tree.position.set(side * (9.2 + this.rng() * 6), 0.2, -16 + t * 8);
          seg.add(tree);
        }
      }
      seg.position.z = -i * 40;
      worldGroup.add(seg);
      this.trailSegments.push(seg);
    }

    // Slalom Trail Flags & Rocks
    const gateMat = new THREE.MeshStandardMaterial({
      color: studio.accentHex,
      emissive: new THREE.Color(studio.accentHex),
      emissiveIntensity: 1.4,
    });
    for (let i = 0; i < 10; i++) {
      const gx = (this.rng() - 0.5) * 10;
      const gz = -25 - i * 24;
      const m = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.12, 10, 24, Math.PI), gateMat);
      m.position.set(gx, 0.2, gz);
      worldGroup.add(m);
      this.gates.push({ mesh: m, x: gx, z: gz, passed: false });
    }

    // Detailed Multi-Part Mountain Bike + Rigged Xbot Rider
    const frameMat = new THREE.MeshPhysicalMaterial({ color: studio.accentHex, metalness: 0.72, roughness: 0.24, clearcoat: 0.7 });
    const tireMat = new THREE.MeshStandardMaterial({ color: '#11161F', roughness: 0.72 });
    const fWheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.08, 10, 20), tireMat);
    fWheel.rotation.y = Math.PI / 2;
    fWheel.position.set(0, 0.45, -0.82);
    const rWheel = fWheel.clone();
    rWheel.position.z = 0.82;
    this.wheels.push(fWheel, rWheel);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 1.45), frameMat);
    frame.position.set(0, 0.78, 0);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.88, 8), frameMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 1.15, -0.68);
    this.bikeGroup.add(fWheel, rWheel, frame, bar);
    worldGroup.add(this.bikeGroup);

    glbVault
      .spawnNormalizedAsset('xbot', { targetSize: 1.62, yawOffset: Math.PI })
      .then((rig) => {
        if (this.disposed) return;
        rig.root.position.set(0, 0.48, 0.12);
        rig.root.rotation.x = -0.35;
        if (rig.mixer) this.mixers.push(rig.mixer);
        this.bikeGroup.add(rig.root);
      })
      .catch(() => {});

    // PlayCanvas Alpine Terrain, Cabin, Trees & Wildlife GLBs beside the trail!
    for (const [id, x, y, z, sz] of [
      ['pc-terrain', 0, -6.5, -95, 160],
      ['pc-house', -16, 0.2, -55, 14],
      ['pc-tree', -11.5, 0, -18, 8.5],
      ['pc-tree', 12, 0, -42, 9.2],
      ['pc-tree', -12.5, 0, -76, 8.8],
      ['horse', -9.2, 0.1, -34, 2.5],
      ['fox', 8.5, 0.1, -20, 1.35],
      ['stork', 3.0, 9.5, -28, 2.2],
    ] as const) {
      glbVault
        .spawnNormalizedAsset(id, { targetSize: sz })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.set(x, y, z);
          if (rig.mixer) this.mixers.push(rig.mixer);
          worldGroup.add(rig.root);
        })
        .catch(() => {});
    }

    this.resetRun();
  }

  private resetRun(): void {
    this.px = 0;
    this.py = 0.04;
    this.vy = 0;
    this.speed = 24;
    this.dist = 0;
    this.score = 0;
    this.health = 3;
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
      combo: Math.max(1, Math.floor(this.speed / 12)),
      health: this.health,
      maxHealth: 3,
      metricLabel: 'Speed',
      metricValue: `${Math.round(this.speed * 2.4)} km/h`,
      secondaryLabel: 'Descent',
      secondaryValue: `${Math.round(this.dist)}m`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    for (const m of this.mixers) m.update(dt);

    if (phase === 'title') {
      this.ctx.camera.position.set(Math.sin(this.elapsed * 0.4) * 5, 3.2, 6.2);
      this.ctx.camera.lookAt(0, 1.1, -10);
      return;
    }
    if (phase !== 'playing') return;

    const boost = input.primaryHeld || input.upHeld;
    this.speed = damp(this.speed, boost ? 38 : 26, 3.5, dt);
    this.px = clamp(this.px + input.moveX * 12.5 * dt, -6.5, 6.5);
    this.dist += this.speed * dt;
    this.score += this.speed * 1.4 * dt;

    if (this.py <= 0.05 && (input.secondaryJustPressed || input.primaryJustPressed)) {
      this.vy = 10.5;
      arcadeAudio.playJump();
    }
    this.vy -= 24 * dt;
    this.py = Math.max(0.04, this.py + this.vy * dt);

    for (const w of this.wheels) w.rotation.x -= this.speed * dt * 2.2;
    this.bikeGroup.position.set(this.px, this.py, 0);
    this.bikeGroup.rotation.z = damp(this.bikeGroup.rotation.z, -input.moveX * 0.42, 10, dt);

    for (const seg of this.trailSegments) {
      seg.position.z += this.speed * dt;
      if (seg.position.z > 40) seg.position.z -= 240;
    }

    for (const g of this.gates) {
      g.z += this.speed * dt;
      g.mesh.position.z = g.z;
      if (!g.passed && Math.abs(g.z) < 1.6) {
        g.passed = true;
        if (Math.abs(this.px - g.x) < 2.6) {
          this.score += 350;
          arcadeAudio.playCollect(2);
        }
      }
      if (g.z > 14) {
        g.z -= 240;
        g.x = (this.rng() - 0.5) * 10;
        g.mesh.position.set(g.x, 0.2, g.z);
        g.passed = false;
      }
    }

    if (this.dist >= 1600) {
      this.ctx.finishRun('victory', Math.round(this.score), 'Summit-to-Base Finish');
      return;
    }

    this.ctx.camera.position.lerp(new THREE.Vector3(this.px * 0.7, this.py + 3.1, 6.8), 1 - Math.exp(-8 * dt));
    this.ctx.camera.lookAt(this.px * 0.5, this.py + 1.1, -14);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
  }
}

/**
 * 3. APEX STRIDER — Rooftop Sky Parkour with Rigged Xbot, Virtual City Skyline & Coyote-Time Air Dash.
 */
export class ApexStriderThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private disposed = false;
  private mixers: THREE.AnimationMixer[] = [];
  private runner = new THREE.Group();
  private platforms: Array<{ mesh: THREE.Mesh; x: number; y: number; z: number; w: number; d: number }> = [];
  private shards: Array<{ mesh: THREE.Mesh; x: number; y: number; z: number; taken: boolean }> = [];
  private rng = createSeededRandom(99);

  private px = 0;
  private py = 1.0;
  private pz = 0;
  private vy = 0;
  private speed = 15;
  private grounded = true;
  private canDash = true;
  private score = 0;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.mixers = [];
    this.platforms = [];
    this.shards = [];
    const { worldGroup, studio, template } = ctx;
    this.rng = createSeededRandom(template.params.seed);

    const roofPbr = pbrLab.getSurfaceBundle('skate-concrete', studio.accentHex, [2, 3]);
    const roofMat = new THREE.MeshStandardMaterial({
      map: roofPbr.map,
      roughnessMap: roofPbr.roughnessMap,
      roughness: 0.62,
      metalness: 0.18,
    });
    const shardMat = new THREE.MeshStandardMaterial({
      color: studio.accentHex,
      emissive: new THREE.Color(studio.accentHex),
      emissiveIntensity: 1.5,
    });

    for (let i = 0; i < 14; i++) {
      const w = i === 0 ? 7.5 : 4.2 + this.rng() * 3.2;
      const d = i === 0 ? 18 : 9 + this.rng() * 5;
      const x = i === 0 ? 0 : (this.rng() - 0.5) * 9.5;
      const y = i === 0 ? 0 : (this.rng() - 0.5) * 2.2;
      const z = -i * 17;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 1.4, d), roofMat);
      mesh.position.set(x, y - 0.7, z);
      mesh.receiveShadow = true;
      worldGroup.add(mesh);
      this.platforms.push({ mesh, x, y, z, w, d });

      if (i > 0) {
        const sm = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), shardMat);
        sm.position.set(x, y + 1.4, z);
        worldGroup.add(sm);
        this.shards.push({ mesh: sm, x, y: y + 1.4, z, taken: false });
      }
    }

    worldGroup.add(this.runner);
    glbVault
      .spawnNormalizedAsset('xbot', { targetSize: 1.85, yawOffset: Math.PI, autoPlayClip: 'run' })
      .then((rig) => {
        if (this.disposed) return;
        if (rig.mixer) this.mixers.push(rig.mixer);
        this.runner.add(rig.root);
      })
      .catch(() => {});

    // PlayCanvas Architectural Pavilions, Skyline & Soaring Birds below & around rooftop course
    for (const [id, x, y, z, sz] of [
      ['pc-concrete-pavilion', -26, -6, -45, 36],
      ['pc-vr-gallery', 28, -5, -92, 34],
      ['virtual-city', -36, -18, -80, 62],
      ['virtual-city', 38, -18, -120, 62],
      ['stork', -10, 9, -42, 2.4],
      ['parrot', 10, 8, -75, 1.8],
    ] as const) {
      glbVault
        .spawnNormalizedAsset(id, { targetSize: sz })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.set(x, y, z);
          if (rig.mixer) this.mixers.push(rig.mixer);
          worldGroup.add(rig.root);
        })
        .catch(() => {});
    }

    this.resetRun();
  }

  private resetRun(): void {
    this.px = 0;
    this.py = 0.05;
    this.pz = 0;
    this.vy = 0;
    this.speed = 15;
    this.grounded = true;
    this.canDash = true;
    this.score = 0;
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
      combo: 1,
      health: 3,
      maxHealth: 3,
      metricLabel: 'Distance',
      metricValue: `${Math.round(-this.pz)}m`,
      secondaryLabel: 'Dash',
      secondaryValue: this.canDash ? 'Ready' : 'Recharging',
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    for (const m of this.mixers) m.update(dt);

    if (phase === 'title') {
      this.ctx.camera.position.set(Math.sin(this.elapsed * 0.4) * 6, 4.2, 8);
      this.ctx.camera.lookAt(0, 1.2, -16);
      return;
    }
    if (phase !== 'playing') return;

    this.speed = Math.min(26, this.speed + dt * 0.35);
    this.px += input.moveX * 11 * dt;
    this.pz -= this.speed * dt;
    this.score += this.speed * 1.5 * dt;

    if (input.primaryJustPressed && this.grounded) {
      this.vy = 11.8;
      this.grounded = false;
      arcadeAudio.playJump();
    } else if (input.secondaryJustPressed && !this.grounded && this.canDash) {
      this.vy = Math.max(this.vy, 5.5);
      this.pz -= 4.5;
      this.canDash = false;
      arcadeAudio.playBoost();
    }

    this.vy -= 26 * dt;
    this.py += this.vy * dt;
    this.grounded = false;

    for (const p of this.platforms) {
      if (
        Math.abs(this.px - p.x) <= p.w * 0.55 &&
        Math.abs(this.pz - p.z) <= p.d * 0.55 &&
        this.py <= p.y + 0.35 &&
        this.py >= p.y - 1.2 &&
        this.vy <= 0
      ) {
        this.py = p.y;
        this.vy = 0;
        this.grounded = true;
        this.canDash = true;
      }
      if (p.z > this.pz + 20) {
        p.z -= 14 * 17;
        p.x = (this.rng() - 0.5) * 9.5;
        p.mesh.position.set(p.x, p.y - 0.7, p.z);
      }
    }

    for (const s of this.shards) {
      s.mesh.rotation.y += dt * 2.5;
      if (!s.taken && Math.hypot(this.px - s.x, this.py + 0.9 - s.y, this.pz - s.z) < 2.0) {
        s.taken = true;
        s.mesh.visible = false;
        this.score += 300;
        arcadeAudio.playCollect(2);
      }
      if (s.z > this.pz + 18) {
        s.z -= 13 * 17;
        s.x = (this.rng() - 0.5) * 8;
        s.mesh.position.set(s.x, s.y, s.z);
        s.taken = false;
        s.mesh.visible = true;
      }
    }

    if (this.py < -12) {
      this.ctx.finishRun('gameover', Math.round(this.score), 'Skyline Drop');
      return;
    }

    this.runner.position.set(this.px, this.py, this.pz);
    this.ctx.camera.position.lerp(new THREE.Vector3(this.px * 0.7, this.py + 3.6, this.pz + 8.5), 1 - Math.exp(-8 * dt));
    this.ctx.camera.lookAt(this.px * 0.4, this.py + 1.2, this.pz - 12);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
  }
}

/**
 * 4. THERMALS & WINGS — Sculpted Alpine Valley, Carbon Glider + Soaring GLB Bird Flock & Golden Rings.
 */
export class ThermalsWingsThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private disposed = false;
  private mixers: THREE.AnimationMixer[] = [];
  private glider = new THREE.Group();
  private rings: Array<{ mesh: THREE.Mesh; x: number; y: number; z: number; hit: boolean }> = [];
  private rng = createSeededRandom(55);

  private px = 0;
  private py = 14;
  private pz = 0;
  private roll = 0;
  private pitch = 0;
  private speed = 28;
  private score = 0;
  private ringsCleared = 0;
  private timeLeft = 75;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.mixers = [];
    this.rings = [];
    const { worldGroup, studio } = ctx;

    // Alpine Canyon Valley Floor
    const valleyPbr = pbrLab.getSurfaceBundle('golf-fairway', studio.accentHex, [10, 18]);
    const valley = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 420, 40, 60),
      new THREE.MeshStandardMaterial({
        map: valleyPbr.map,
        roughness: 0.88,
      })
    );
    valley.rotation.x = -Math.PI / 2;
    const pos = valley.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getY(i);
      const canyon = Math.pow(Math.abs(vx) / 36, 1.8) * 18 + Math.sin(vz * 0.04) * 3.5;
      pos.setZ(i, canyon - 6);
    }
    valley.geometry.computeVertexNormals();
    worldGroup.add(valley);

    // Sculpted Carbon Wing Glider
    const wingMat = new THREE.MeshPhysicalMaterial({ color: studio.accentHex, metalness: 0.55, roughness: 0.24, clearcoat: 0.78 });
    const fuse = new THREE.Mesh(new THREE.ConeGeometry(0.32, 3.6, 12), wingMat);
    fuse.rotation.x = -Math.PI / 2;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.08, 1.05), wingMat);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.06, 0.45), wingMat);
    tail.position.set(0, 0.35, 1.5);
    this.glider.add(fuse, wing, tail);
    worldGroup.add(this.glider);

    // Golden Thermal Updraft Rings
    const ringMat = new THREE.MeshStandardMaterial({
      color: studio.accentHex,
      emissive: new THREE.Color(studio.accentHex),
      emissiveIntensity: 1.5,
    });
    for (let i = 0; i < 14; i++) {
      const rx = (this.rng() - 0.5) * 28;
      const ry = 10 + this.rng() * 14;
      const rz = -35 - i * 32;
      const m = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.24, 12, 32), ringMat);
      m.position.set(rx, ry, rz);
      worldGroup.add(m);
      this.rings.push({ mesh: m, x: rx, y: ry, z: rz, hit: false });
    }

    // PlayCanvas Studio Tropical Island Archipelago below flight path!
    for (const [id, x, y, z, sz] of [
      ['pc-tropical-island', 0, -14, -120, 175],
      ['pc-tropical-island', -65, -16, -260, 145],
      ['pc-terrain', 70, -14, -210, 140],
    ] as const) {
      glbVault
        .spawnNormalizedAsset(id, { targetSize: sz, contactShadow: false })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.set(x, y, z);
          worldGroup.add(rig.root);
        })
        .catch(() => {});
    }

    // Animated Soaring Stork, Flamingo, and Parrot Escort Flock!
    for (const [id, x, y, z, sz] of [
      ['stork', -4.5, 1.2, -5.5, 2.2],
      ['flamingo', 4.8, 0.8, -6.2, 1.9],
      ['parrot', 0.2, 2.2, -9.5, 1.4],
    ] as const) {
      glbVault
        .spawnNormalizedAsset(id, { targetSize: sz, contactShadow: false })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.set(x, y, z);
          if (rig.mixer) this.mixers.push(rig.mixer);
          this.glider.add(rig.root);
        })
        .catch(() => {});
    }

    this.resetRun();
  }

  private resetRun(): void {
    this.px = 0;
    this.py = 14;
    this.pz = 0;
    this.roll = 0;
    this.pitch = 0;
    this.speed = 28;
    this.score = 0;
    this.ringsCleared = 0;
    this.timeLeft = 75;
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
      combo: Math.max(1, 1 + this.ringsCleared),
      health: Math.ceil((this.timeLeft / 75) * 5),
      maxHealth: 5,
      metricLabel: 'Altitude',
      metricValue: `${Math.round(this.py * 3)}m`,
      secondaryLabel: 'Rings',
      secondaryValue: String(this.ringsCleared),
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    for (const m of this.mixers) m.update(dt);

    if (phase === 'title') {
      this.glider.position.set(Math.sin(this.elapsed * 0.5) * 4, 15, 0);
      this.glider.rotation.z = -Math.cos(this.elapsed * 0.5) * 0.22;
      this.ctx.camera.position.set(0, 17.5, 10.5);
      this.ctx.camera.lookAt(this.glider.position);
      return;
    }
    if (phase !== 'playing') return;

    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.ctx.finishRun('victory', Math.round(this.score), `Alpine Flight · ${this.ringsCleared} Thermal Rings`);
      return;
    }

    this.roll = damp(this.roll, -input.moveX * 0.65, 6, dt);
    this.pitch = damp(this.pitch, input.moveY * 0.42, 6, dt);
    this.speed = damp(this.speed, input.primaryHeld ? 42 : 28, 3, dt);

    this.px = clamp(this.px + input.moveX * 18 * dt, -26, 26);
    this.py = clamp(this.py + input.moveY * 14 * dt, 4, 30);
    this.score += this.speed * 0.8 * dt;

    this.glider.position.set(this.px, this.py, 0);
    this.glider.rotation.set(this.pitch, 0, this.roll);

    for (const r of this.rings) {
      r.z += this.speed * dt;
      r.mesh.position.z = r.z;
      r.mesh.rotation.z += dt * 0.7;
      if (!r.hit && Math.abs(r.z) < 2.5 && Math.hypot(this.px - r.x, this.py - r.y) < 4.8) {
        r.hit = true;
        this.ringsCleared += 1;
        this.score += 450;
        arcadeAudio.playCollect(this.ringsCleared);
      }
      if (r.z > 14) {
        r.z -= 14 * 32;
        r.x = (this.rng() - 0.5) * 26;
        r.y = 9 + this.rng() * 14;
        r.mesh.position.set(r.x, r.y, r.z);
        r.hit = false;
      }
    }

    this.ctx.camera.position.lerp(new THREE.Vector3(this.px * 0.72, this.py + 2.8, 10.5), 1 - Math.exp(-6 * dt));
    this.ctx.camera.lookAt(this.px * 0.5, this.py, -18);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
  }
}
