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

interface HotspotNode {
  entity: pc.Entity;
  pos: pc.Vec3;
  title: string;
  detail: string;
  discovered: boolean;
}

interface KineticPart {
  entity: pc.Entity;
  basePos: pc.Vec3;
  explodeOffset: pc.Vec3;
  spinSpeed: number;
  phaseOffset: number;
}

/**
 * Interactive 3D Experiences Showcase inspired by awesome-playcanvas#interactive-experiences:
 * Supports 8 distinct architectural/engineering interactive dioramas selected by `variantStyle`:
 * 0: Cyber City Island   1: Tactical Gunsmith Exploded Workbench
 * 2: Supercar PBR Showroom   3: Camille World Diorama
 * 4: Solar Orrery Planetarium   5: Hydro Fluid Wave Matrix
 * 6: Metaverse Sculptural Gallery   7: Acoustic Synth Chime Sculpture
 */
export class InteractiveXpEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private stageRoot!: pc.Entity;
  private hotspots: HotspotNode[] = [];
  private kineticParts: KineticPart[] = [];
  private waveColumns: { entity: pc.Entity; x: number; z: number }[] = [];

  private orbitYaw = 0.55;
  private orbitPitch = 0.34;
  private orbitRadius = 13.5;
  private explodedMode = false;
  private explodeFactor = 0;
  private autoRotate = true;

  private discoveredCount = 0;
  private score = 0;
  private activeTip = 'Orbit with Drag/Stick · Tap glowing beacons or Space to inspect & animate';
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private variantStyle = 0;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    const { worldRoot, template, pbr, studio } = ctx;
    this.applyStudio(studio);
    this.variantStyle = Math.abs(Math.floor(template.params.variantStyle)) % 8;

    const stage = new pc.Entity('InteractiveStage');
    worldRoot.addChild(stage);
    this.stageRoot = stage;

    this.hotspots = [];
    this.kineticParts = [];
    this.waveColumns = [];

    // Shared museum-grade sculptural pedestal floating over an animated reflecting water basin
    const floorMat = pbr.createMaterial({
      hex: template.palette.ground,
      role: 'ground',
      texture: 'grid',
      tiling: [6, 6],
      metalness: 0.42,
      gloss: 0.86,
      clearcoat: 0.85,
      clearcoatGloss: 0.94,
    });
    const primaryMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
      clearcoat: 0.95,
      clearcoatGloss: 0.98,
    });
    const secondaryMat = pbr.createMaterial({
      hex: template.palette.secondary,
      role: 'secondary',
      finish: studio.finishId,
      clearcoat: 0.88,
      clearcoatGloss: 0.95,
    });
    const accentMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 2.3,
    });
    const beaconMat = pbr.createMaterial({
      hex: '#38BDF8',
      emissiveHex: '#38BDF8',
      emissiveIntensity: 2.6,
    });

    // Expansive animated reflecting pool surrounding the interactive diorama stage
    pbr.buildWaterPlane(worldRoot, [0, -0.82, 0], 120, 120, '#0C4A6E', [14, 14]);
    pbr.addPart(stage, 'cylinder', [0, -0.45, 0], [16, 0.9, 16], floorMat);
    pbr.addPart(stage, 'cylinder', [0, 0.02, 0], [16.25, 0.07, 16.25], accentMat, undefined, false);
    pbr.addPart(stage, 'cylinder', [0, 0.04, 0], [15.5, 0.06, 15.5], floorMat, undefined, false);
    pbr.addContactShadow(stage, 6.2, 0.08, 0.36);

    // 4 architectural museum gallery spotlight pylons + volumetric showroom cones
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const px = Math.cos(a) * 11.2;
      const pz = Math.sin(a) * 11.2;
      const rotY = (-a * 180) / Math.PI - 90;
      pbr.buildLightPylon(worldRoot, [px, -0.82, pz], 9.2, studio.accentHex, rotY);
    }
    pbr.buildVolumetricBeam(stage, [0, 5.2, 0], 4.8, 10.4, studio.accentHex, 0.08);

    switch (this.variantStyle) {
      case 0:
        this.buildCyberCity(stage, pbr, primaryMat, secondaryMat, accentMat, beaconMat);
        break;
      case 1:
        this.buildGunsmithWorkbench(stage, pbr, primaryMat, secondaryMat, accentMat, beaconMat);
        break;
      case 2:
        this.buildSupercarShowroom(stage, pbr, primaryMat, secondaryMat, accentMat, beaconMat);
        break;
      case 3:
        this.buildDioramaWorld(stage, pbr, primaryMat, secondaryMat, accentMat, beaconMat);
        break;
      case 4:
        this.buildSolarOrrery(stage, pbr, primaryMat, secondaryMat, accentMat, beaconMat);
        break;
      case 5:
        this.buildHydroWaveMatrix(stage, pbr, primaryMat, secondaryMat, accentMat, beaconMat);
        break;
      case 6:
        this.buildMetaverseGallery(stage, pbr, primaryMat, secondaryMat, accentMat, beaconMat);
        break;
      default:
        this.buildAcousticSculpture(stage, pbr, primaryMat, secondaryMat, accentMat, beaconMat);
        break;
    }

    this.resetSession();
  }

  private addKinetic(
    parent: pc.Entity,
    type: 'box' | 'sphere' | 'cylinder' | 'cone',
    pos: [number, number, number],
    scale: [number, number, number],
    mat: pc.StandardMaterial,
    explodeOffset: [number, number, number],
    spinSpeed = 0,
    rot?: [number, number, number]
  ): pc.Entity {
    const e = this.ctx.pbr.addPart(parent, type, pos, scale, mat, rot);
    this.kineticParts.push({
      entity: e,
      basePos: new pc.Vec3(pos[0], pos[1], pos[2]),
      explodeOffset: new pc.Vec3(explodeOffset[0], explodeOffset[1], explodeOffset[2]),
      spinSpeed,
      phaseOffset: this.kineticParts.length * 0.7,
    });
    return e;
  }

  private addHotspot(
    parent: pc.Entity,
    pos: [number, number, number],
    mat: pc.StandardMaterial,
    title: string,
    detail: string
  ): void {
    const e = this.ctx.pbr.addPart(parent, 'sphere', pos, [0.58, 0.58, 0.58], mat, undefined, false);
    this.hotspots.push({
      entity: e,
      pos: new pc.Vec3(pos[0], pos[1], pos[2]),
      title,
      detail,
      discovered: false,
    });
  }

  private buildCyberCity(
    stage: pc.Entity,
    pbr: EngineContext['pbr'],
    primary: pc.StandardMaterial,
    secondary: pc.StandardMaterial,
    accent: pc.StandardMaterial,
    beacon: pc.StandardMaterial
  ): void {
    const rand = createSeededRandom(this.ctx.template.params.seed + 101);
    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * Math.PI * 2;
      const r = 2.6 + (i % 3) * 1.9;
      const h = 1.8 + rand() * 4.4;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      this.addKinetic(
        stage,
        'box',
        [x, h * 0.5, z],
        [1.1 + rand() * 0.6, h, 1.1 + rand() * 0.6],
        i % 2 === 0 ? primary : secondary,
        [x * 0.35, 1.4, z * 0.35]
      );
      pbr.addPart(stage, 'box', [x, h + 0.08, z], [0.8, 0.1, 0.8], accent, undefined, false);
    }
    this.addKinetic(stage, 'cylinder', [0, 3.6, 0], [1.4, 7.2, 1.4], primary, [0, 2.2, 0], 12);
    this.addKinetic(stage, 'sphere', [0, 7.6, 0], [1.2, 1.2, 1.2], accent, [0, 3.6, 0], 24);
    this.addHotspot(stage, [0, 8.6, 0], beacon, 'Central Spire Relay', 'High-altitude holographic telemetry tower.');
    this.addHotspot(stage, [4.6, 3.4, 2.4], beacon, 'Skyway Transit Loop', 'Autonomous mag-lev district interchange.');
    this.addHotspot(stage, [-4.8, 2.8, -2.5], beacon, 'Sub-Grid Power Core', 'Geothermal fusion capacitor bank.');
    this.addHotspot(stage, [2.2, 2.2, -5.2], beacon, 'Harbor Beacon', 'Autonomous drone landing apron.');
  }

  private buildGunsmithWorkbench(
    stage: pc.Entity,
    _pbr: EngineContext['pbr'],
    primary: pc.StandardMaterial,
    secondary: pc.StandardMaterial,
    accent: pc.StandardMaterial,
    beacon: pc.StandardMaterial
  ): void {
    // Precision modular sci-fi rail-carbine suspended on studio bench with full exploded assembly view
    this.addKinetic(stage, 'box', [0, 2.4, 0], [5.4, 0.95, 0.72], primary, [0, 0, 0]);
    this.addKinetic(stage, 'cylinder', [-4.1, 2.52, 0], [0.3, 3.8, 0.3], secondary, [-2.4, 0.3, 0], 0, [0, 0, 90]);
    this.addKinetic(stage, 'box', [-3.6, 2.52, 0], [2.4, 0.46, 0.56], primary, [-1.5, 1.1, 0]);
    this.addKinetic(stage, 'box', [-3.5, 2.52, 0.34], [2.2, 0.1, 0.08], accent, [-1.5, 1.1, 0.9]);
    this.addKinetic(stage, 'box', [0.3, 3.3, 0], [2.1, 0.55, 0.48], secondary, [0, 2.2, 0]);
    this.addKinetic(stage, 'cylinder', [0.3, 3.35, 0], [0.46, 1.6, 0.46], accent, [0, 2.6, 0], 0, [0, 0, 90]);
    this.addKinetic(stage, 'box', [3.6, 2.25, 0], [2.4, 0.72, 0.54], secondary, [2.2, -0.3, 0]);
    this.addKinetic(stage, 'box', [-0.6, 1.35, 0], [0.72, 1.45, 0.44], accent, [-0.5, -1.6, 0], 0, [0, 0, 12]);
    this.addKinetic(stage, 'box', [1.4, 1.45, 0], [0.58, 1.2, 0.44], primary, [0.9, -1.4, 0], 0, [0, 0, -18]);

    this.addHotspot(stage, [-4.8, 3.4, 0], beacon, 'Magnetic Rail Shroud', 'Dual-stage electromagnetic accelerator barrel.');
    this.addHotspot(stage, [0.3, 4.3, 0], beacon, 'Holographic Optic', 'Zero-parallax smart targeting collimator.');
    this.addHotspot(stage, [-0.6, 0.6, 0.8], beacon, 'Capacitor Cell', 'Quick-eject high-density pulse magazine.');
    this.addHotspot(stage, [3.8, 3.1, 0], beacon, 'Recoil Damper Stock', 'Carbon-weave kinetic stabilization frame.');
  }

  private buildSupercarShowroom(
    stage: pc.Entity,
    _pbr: EngineContext['pbr'],
    primary: pc.StandardMaterial,
    secondary: pc.StandardMaterial,
    accent: pc.StandardMaterial,
    beacon: pc.StandardMaterial
  ): void {
    // Low-slung concept hypercar on a rotating PBR turntable
    this.addKinetic(stage, 'box', [0, 1.05, 0], [3.2, 0.72, 7.6], primary, [0, 0.6, 0]);
    this.addKinetic(stage, 'box', [0, 1.68, -0.4], [2.35, 0.78, 3.6], secondary, [0, 2.1, 0]);
    this.addKinetic(stage, 'box', [0, 1.85, 3.45], [3.15, 0.14, 0.62], accent, [0, 1.6, 1.4]);
    this.addKinetic(stage, 'box', [0, 1.08, -3.82], [2.6, 0.14, 0.14], accent, [0, 0.6, -1.2]);
    this.addKinetic(stage, 'box', [0, 1.15, 3.82], [2.8, 0.14, 0.12], accent, [0, 0.6, 1.2]);
    const wheels: [number, number][] = [
      [-1.65, -2.35],
      [1.65, -2.35],
      [-1.65, 2.35],
      [1.65, 2.35],
    ];
    for (const [wx, wz] of wheels) {
      this.addKinetic(
        stage,
        'cylinder',
        [wx, 0.68, wz],
        [1.22, 0.56, 1.22],
        secondary,
        [Math.sign(wx) * 1.6, 0.2, Math.sign(wz) * 0.6],
        0,
        [0, 0, 90]
      );
    }
    this.addHotspot(stage, [0, 2.6, -0.4], beacon, 'Monocoque Canopy', 'Lightweight forged carbon-fiber cockpit tub.');
    this.addHotspot(stage, [0, 2.5, 3.6], beacon, 'Active Aero Wing', 'Hydraulic drag-reduction rear airfoil.');
    this.addHotspot(stage, [0, 1.7, -3.9], beacon, 'Laser Matrix Headlamps', 'Adaptive photonic beam array.');
    this.addHotspot(stage, [-2.2, 1.3, 2.35], beacon, 'Ceramic Brake Assembly', 'Carbon-ceramic rotor with center-lock hub.');
  }

  private buildDioramaWorld(
    stage: pc.Entity,
    _pbr: EngineContext['pbr'],
    primary: pc.StandardMaterial,
    secondary: pc.StandardMaterial,
    accent: pc.StandardMaterial,
    beacon: pc.StandardMaterial
  ): void {
    // Floating miniature terraced adventure island (Camille World inspired)
    this.addKinetic(stage, 'cylinder', [0, 1.0, 0], [8.5, 1.6, 8.5], primary, [0, -0.5, 0]);
    this.addKinetic(stage, 'cylinder', [-1.2, 2.2, -0.8], [4.6, 1.2, 4.6], secondary, [-0.8, 1.0, -0.6]);
    this.addKinetic(stage, 'cone', [-1.2, 4.2, -0.8], [3.2, 3.2, 3.2], primary, [-0.8, 2.4, -0.6]);
    this.addKinetic(stage, 'box', [2.2, 2.4, 1.6], [1.8, 1.5, 1.8], secondary, [1.5, 1.6, 1.2]);
    this.addKinetic(stage, 'cone', [2.2, 3.65, 1.6], [2.4, 1.2, 2.4], accent, [1.5, 2.6, 1.2]);
    this.addKinetic(stage, 'sphere', [0.5, 5.8, -2.5], [1.3, 0.8, 1.3], accent, [0, 1.5, -1.0], 16);
    this.addHotspot(stage, [-1.2, 6.2, -0.8], beacon, 'Summit Lighthouse', 'Ancient beacon guiding skyfarers.');
    this.addHotspot(stage, [2.2, 4.6, 1.6], beacon, 'Artisan Cottage', 'Warm lakeside observatory dwelling.');
    this.addHotspot(stage, [-3.6, 2.5, 2.8], beacon, 'Waterfall Basin', 'Crystal spring feeding the terraced canal.');
    this.addHotspot(stage, [3.4, 2.3, -2.4], beacon, 'Windmill Terrace', 'Kinetic sail turbine powering the island.');
  }

  private buildSolarOrrery(
    stage: pc.Entity,
    _pbr: EngineContext['pbr'],
    primary: pc.StandardMaterial,
    secondary: pc.StandardMaterial,
    accent: pc.StandardMaterial,
    beacon: pc.StandardMaterial
  ): void {
    this.addKinetic(stage, 'sphere', [0, 3.2, 0], [2.3, 2.3, 2.3], accent, [0, 0.8, 0], 18);
    const orbits = [
      { r: 3.4, s: 0.65, speed: 42, mat: secondary, name: 'Inner Forge World', desc: 'Tidally locked silicate planet.' },
      { r: 5.2, s: 0.95, speed: 28, mat: primary, name: 'Oceanic Sanctuary', desc: 'Temperate biosphere with orbital ring.' },
      { r: 7.0, s: 1.25, speed: 18, mat: secondary, name: 'Amber Gas Giant', desc: 'Super-rotating banded atmospheric colossus.' },
      { r: 8.6, s: 0.72, speed: 12, mat: primary, name: 'Cryo Sentinel', desc: 'Outer ice world guarding the heliosphere.' },
    ];
    orbits.forEach((o, idx) => {
      const a = idx * 1.55;
      const px = Math.cos(a) * o.r;
      const pz = Math.sin(a) * o.r;
      this.addKinetic(stage, 'sphere', [px, 3.2, pz], [o.s, o.s, o.s], o.mat, [px * 0.35, 1.2, pz * 0.35], o.speed);
      this.addHotspot(stage, [px, 4.4, pz], beacon, o.name, o.desc);
    });
  }

  private buildHydroWaveMatrix(
    stage: pc.Entity,
    pbr: EngineContext['pbr'],
    primary: pc.StandardMaterial,
    secondary: pc.StandardMaterial,
    accent: pc.StandardMaterial,
    beacon: pc.StandardMaterial
  ): void {
    for (let gx = -3; gx <= 3; gx++) {
      for (let gz = -3; gz <= 3; gz++) {
        const isEdge = Math.abs(gx) === 3 || Math.abs(gz) === 3;
        const mat = (gx + gz) % 3 === 0 ? accent : isEdge ? primary : secondary;
        const col = pbr.addPart(stage, 'box', [gx * 1.45, 1.2, gz * 1.45], [1.1, 2.2, 1.1], mat);
        this.waveColumns.push({ entity: col, x: gx, z: gz });
      }
    }
    this.addHotspot(stage, [0, 4.2, 0], beacon, 'Harmonic Epicenter', 'Primary standing-wave resonance node.');
    this.addHotspot(stage, [4.3, 3.4, 4.3], beacon, 'Phase Emitter A', 'Synchronized sine-wave phase actuator.');
    this.addHotspot(stage, [-4.3, 3.4, -4.3], beacon, 'Phase Emitter B', 'Counter-harmonic interference driver.');
  }

  private buildMetaverseGallery(
    stage: pc.Entity,
    _pbr: EngineContext['pbr'],
    primary: pc.StandardMaterial,
    secondary: pc.StandardMaterial,
    accent: pc.StandardMaterial,
    beacon: pc.StandardMaterial
  ): void {
    const pieces = [
      { pos: [-4.2, 2.1, -3.5] as [number, number, number], title: 'Monolith No. 4', detail: 'Brushed obsidian geometric relief.' },
      { pos: [4.2, 2.1, -3.5] as [number, number, number], title: 'Solar Torus', detail: 'Luminous brass kinetic installation.' },
      { pos: [-4.2, 2.1, 3.5] as [number, number, number], title: 'Prism Helix', detail: 'Refractive crystal architectural study.' },
      { pos: [4.2, 2.1, 3.5] as [number, number, number], title: 'Zero-G Plinth', detail: 'Suspended magnetic levitation sculpture.' },
    ];
    this.addKinetic(stage, 'cylinder', [0, 2.8, 0], [1.8, 5.6, 1.8], accent, [0, 1.8, 0], 22);
    pieces.forEach((p, idx) => {
      this.addKinetic(stage, 'box', [p.pos[0], 0.9, p.pos[2]], [2.1, 1.8, 2.1], primary, [0, -0.3, 0]);
      this.addKinetic(
        stage,
        idx % 2 === 0 ? 'cone' : 'sphere',
        [p.pos[0], 2.7, p.pos[2]],
        [1.4, 1.5, 1.4],
        idx % 2 === 0 ? secondary : accent,
        [0, 1.8, 0],
        35
      );
      this.addHotspot(stage, [p.pos[0], 4.0, p.pos[2]], beacon, p.title, p.detail);
    });
  }

  private buildAcousticSculpture(
    stage: pc.Entity,
    _pbr: EngineContext['pbr'],
    primary: pc.StandardMaterial,
    secondary: pc.StandardMaterial,
    accent: pc.StandardMaterial,
    beacon: pc.StandardMaterial
  ): void {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = 4.6;
      const h = 2.0 + (i % 6) * 0.95;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      this.addKinetic(
        stage,
        'cylinder',
        [x, h * 0.5, z],
        [0.52, h, 0.52],
        i % 3 === 0 ? accent : i % 2 === 0 ? primary : secondary,
        [x * 0.35, 1.2, z * 0.35],
        0
      );
    }
    this.addKinetic(stage, 'sphere', [0, 3.4, 0], [2.0, 2.0, 2.0], accent, [0, 1.5, 0], 30);
    this.addHotspot(stage, [0, 5.1, 0], beacon, 'Resonator Core', 'Harmonic polyphonic bell oscillator.');
    this.addHotspot(stage, [4.6, 4.4, 0], beacon, 'Treble Chime Array', 'High-frequency titanium acoustic rods.');
    this.addHotspot(stage, [-4.6, 4.4, 0], beacon, 'Sub-Bass Columns', 'Low-frequency brass standing-wave tubes.');
  }

  private resetSession(): void {
    this.orbitYaw = 0.55;
    this.orbitPitch = 0.36;
    this.orbitRadius = 14.5;
    this.explodedMode = false;
    this.explodeFactor = 0;
    this.discoveredCount = 0;
    this.score = 0;
    this.elapsed = 0;
    this.activeTip = 'Orbit with Stick/WASD · Tap glowing cyan beacons or press Space to animate';
    for (const h of this.hotspots) {
      h.discovered = false;
      h.entity.setLocalScale(0.58, 0.58, 0.58);
    }
    this.pushHud();
  }

  public startRun(): void {
    this.resetSession();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
  }

  private pushHud(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: Math.max(1, this.discoveredCount),
      health: Math.max(1, this.discoveredCount),
      maxHealth: Math.max(1, this.hotspots.length),
      metricLabel: 'Hotspots',
      metricValue: `${this.discoveredCount}/${this.hotspots.length}`,
      secondaryLabel: 'Mode',
      secondaryValue: this.explodedMode ? 'Exploded / Kinetic' : 'Assembled',
      interactiveTip: this.activeTip,
    });
  }

  private inspectHotspot(h: HotspotNode): void {
    if (!h.discovered) {
      h.discovered = true;
      this.discoveredCount += 1;
      this.score += 350;
      h.entity.setLocalScale(0.32, 0.32, 0.32);
    } else {
      this.score += 40;
    }
    this.activeTip = `${h.title} — ${h.detail}`;
    this.ctx.particles.burst(h.pos.x, h.pos.y, h.pos.z, 18, 8, 0.24);
    arcadeAudio.playCollect(this.discoveredCount);
    this.pushHud();
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      this.orbitYaw += 0.28 * dt;
      const cx = Math.sin(this.orbitYaw) * 15.2;
      const cz = Math.cos(this.orbitYaw) * 15.2;
      this.ctx.camera.setPosition(cx, 6.2, cz);
      this.ctx.camera.lookAt(0, 2.2, 0);
      this.animateDiorama(dt);
      return;
    }

    if (phase !== 'playing') return;

    // Smooth 360 orbit camera via stick or WASD/Arrows
    if (Math.abs(input.moveX) > 0.05 || Math.abs(input.moveY) > 0.05) {
      this.autoRotate = false;
      this.orbitYaw -= input.moveX * 1.9 * dt;
      this.orbitPitch = clamp(this.orbitPitch + input.moveY * 1.2 * dt, 0.12, 1.15);
    } else if (this.autoRotate) {
      this.orbitYaw += 0.22 * this.speedMult * dt;
    }

    // Primary (Space / Action) toggles exploded/kinetic animation & inspects next undiscovered hotspot
    if (input.primaryJustPressed || input.primaryBuffer > 0) {
      input.primaryBuffer = 0;
      this.explodedMode = !this.explodedMode;
      const next = this.hotspots.find((h) => !h.discovered);
      if (next) {
        this.inspectHotspot(next);
      } else {
        this.activeTip = this.explodedMode
          ? 'Exploded Assembly Active — Inspect internal PBR engineering layers'
          : 'Assembled Studio View — Orbit freely or customize lighting in Studio';
        arcadeAudio.playDash();
      }
    }

    // Secondary (Shift / Reset) resets camera & toggles auto-turntable
    if (input.secondaryJustPressed || input.secondaryBuffer > 0) {
      input.secondaryBuffer = 0;
      this.orbitYaw = 0.55;
      this.orbitPitch = 0.36;
      this.autoRotate = !this.autoRotate;
      arcadeAudio.playJump();
    }

    // Pointer tap picks nearest glowing 3D hotspot via camera projection
    if (input.pointerTap && this.ctx.camera.camera) {
      const tap = input.pointerTap;
      const w = this.ctx.app.graphicsDevice.width / (this.ctx.app.graphicsDevice.maxPixelRatio || 1);
      const h = this.ctx.app.graphicsDevice.height / (this.ctx.app.graphicsDevice.maxPixelRatio || 1);
      let best: HotspotNode | null = null;
      let bestDist = 0.18; // normalized screen tolerance
      const projected = new pc.Vec3();
      for (const node of this.hotspots) {
        this.ctx.camera.camera.worldToScreen(node.pos, projected);
        const nx = projected.x / Math.max(1, w);
        const ny = projected.y / Math.max(1, h);
        const d = Math.hypot(nx - tap.x, ny - tap.y);
        if (d < bestDist) {
          bestDist = d;
          best = node;
        }
      }
      if (best) {
        this.inspectHotspot(best);
      }
    }

    this.animateDiorama(dt);

    const cx = Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitRadius;
    const cy = Math.max(1.5, Math.sin(this.orbitPitch) * this.orbitRadius + 1.8);
    const cz = Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitRadius;
    const camPos = this.ctx.camera.getPosition();
    this.ctx.camera.setPosition(
      damp(camPos.x, cx, 7, dt),
      damp(camPos.y, cy, 7, dt),
      damp(camPos.z, cz, 7, dt)
    );
    this.ctx.camera.lookAt(0, 2.2, 0);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.12) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  private animateDiorama(dt: number): void {
    this.explodeFactor = damp(this.explodeFactor, this.explodedMode ? 1 : 0, 5.5, dt);

    for (const part of this.kineticParts) {
      const floatY = this.explodedMode ? Math.sin(this.elapsed * 2.4 + part.phaseOffset) * 0.14 : 0;
      part.entity.setLocalPosition(
        part.basePos.x + part.explodeOffset.x * this.explodeFactor,
        part.basePos.y + part.explodeOffset.y * this.explodeFactor + floatY,
        part.basePos.z + part.explodeOffset.z * this.explodeFactor
      );
      if (part.spinSpeed !== 0) {
        part.entity.rotate(0, part.spinSpeed * this.speedMult * dt, 0);
      }
    }

    if (this.waveColumns.length > 0) {
      const amp = this.explodedMode ? 1.55 : 0.72;
      for (const col of this.waveColumns) {
        const d = Math.hypot(col.x, col.z);
        const h = 1.6 + Math.sin(this.elapsed * 3.1 * this.speedMult - d * 0.9) * amp;
        col.entity.setLocalScale(1.05, Math.max(0.35, h), 1.05);
        col.entity.setLocalPosition(col.x * 1.45, h * 0.5, col.z * 1.45);
      }
    }

    // Pulse undiscovered hotspots
    for (const h of this.hotspots) {
      if (!h.discovered) {
        const s = 0.52 + Math.sin(this.elapsed * 4.5) * 0.12;
        h.entity.setLocalScale(s, s, s);
      }
    }
  }

  public dispose(): void {
    this.hotspots = [];
    this.kineticParts = [];
    this.waveColumns = [];
  }
}
