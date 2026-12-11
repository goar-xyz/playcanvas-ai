import * as pc from 'playcanvas';
import type { GamePhase, StudioConfig, UnifiedInputState } from '../../types/game';
import {
  createSeededRandom,
  damp,
  type EngineContext,
  type PlayableEngineModule,
} from '../engineTypes';
import { arcadeAudio } from '../audio';
import { playCanvasVault } from '../playcanvasAssetVault';

interface TunnelGate {
  entity: pc.Entity;
  z: number;
  blockedSectors: number[]; // subset of 0..7
  passed: boolean;
  ringParts: pc.Entity[];
}

export class PulseCorridorEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private tunnelPivot!: pc.Entity;
  private craft!: pc.Entity;
  private rings: pc.Entity[] = [];
  private gates: TunnelGate[] = [];
  private rng = createSeededRandom(6);

  private tunnelAngle = 0; // degrees
  private targetAngle = 0;
  private phaseTimer = 0;
  private phaseCooldown = 0;
  private beatTimer = 0;
  private beatStep = 0;
  private score = 0;
  private combo = 1;
  private shields = 3;
  private invulnTimer = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';
  private disposed = false;

  private readonly radius = 4.6;
  private readonly sectors = 8;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldRoot, template, pbr, studio } = ctx;
    this.rng = createSeededRandom(template.params.seed);
    this.applyStudio(studio);

    this.tunnelPivot = new pc.Entity('TunnelPivot');
    worldRoot.addChild(this.tunnelPivot);

    const wallMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
    });
    const ribMat = pbr.createMaterial({
      hex: template.palette.secondary,
      role: 'secondary',
      finish: studio.finishId,
    });
    const accentMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 2.2,
    });
    const hazardMat = pbr.createMaterial({
      hex: '#EF4444',
      role: 'hazard',
      emissiveHex: '#EF4444',
      emissiveIntensity: 2.0,
    });

    // Build octagonal tunnel rings scrolling along -Z
    for (let r = 0; r < 10; r++) {
      const ring = new pc.Entity(`TunnelRing_${r}`);
      for (let s = 0; s < this.sectors; s++) {
        const a = (s / this.sectors) * Math.PI * 2;
        const px = Math.sin(a) * this.radius;
        const py = -Math.cos(a) * this.radius;
        const deg = (s / this.sectors) * 360;
        pbr.addPart(
          ring,
          'box',
          [px, py, 0],
          [3.65, 0.25, 11.5],
          s % 2 === 0 ? wallMat : ribMat,
          [0, 0, deg],
          false
        );
        if (r % 2 === 0) {
          pbr.addPart(
            ring,
            'box',
            [Math.sin(a) * (this.radius - 0.16), -Math.cos(a) * (this.radius - 0.16), 0],
            [0.14, 0.14, 11.4],
            accentMat,
            [0, 0, deg],
            false
          );
        }
      }
      ring.setLocalPosition(0, 0, -r * 12);
      this.tunnelPivot.addChild(ring);
      this.rings.push(ring);
    }

    // Build 9 barrier gates with sector gaps
    for (let g = 0; g < 9; g++) {
      const gateEntity = new pc.Entity(`Gate_${g}`);
      const parts: pc.Entity[] = [];
      for (let s = 0; s < this.sectors; s++) {
        const a = (s / this.sectors) * Math.PI * 2;
        const deg = (s / this.sectors) * 360;
        const bar = pbr.addPart(
          gateEntity,
          'box',
          [Math.sin(a) * (this.radius - 0.85), -Math.cos(a) * (this.radius - 0.85), 0],
          [3.1, 1.35, 0.75],
          hazardMat,
          [0, 0, deg],
          false
        );
        parts.push(bar);
      }
      gateEntity.setLocalPosition(0, 0, -28 - g * 16);
      this.tunnelPivot.addChild(gateEntity);
      const gate: TunnelGate = {
        entity: gateEntity,
        z: -28 - g * 16,
        blockedSectors: [],
        passed: false,
        ringParts: parts,
      };
      this.configureGatePattern(gate, g);
      this.gates.push(gate);
    }

    // Player pulse glider anchored at bottom of conduit — upgraded live with Primary Ion Drive + Helmet + 3D Gaussian Splat Guitar!
    this.craft = pbr.buildHoverRacer(
      template.palette.primary,
      template.palette.secondary,
      studio.accentHex,
      studio.finishId
    );
    this.craft.setLocalScale(0.75, 0.75, 0.75);
    this.craft.setPosition(0, -(this.radius - 0.72), 0);
    worldRoot.addChild(this.craft);

    playCanvasVault
      .instantiateGlb(ctx.app, 'ion-drive', {
        targetSize: 2.5,
        groundAtZero: false,
        rotationY: Math.PI * 0.5,
        autoPlayAnim: true,
      })
      .then((res) => {
        if (this.disposed) {
          res.root.destroy();
          return;
        }
        for (const ch of [...this.craft.children]) {
          if (ch instanceof pc.Entity) ch.enabled = false;
        }
        this.craft.addChild(res.root);
      })
      .catch(() => {});

    playCanvasVault
      .instantiateGlb(ctx.app, 'helmet', {
        targetSize: 0.78,
        position: [0, 0.48, -0.15],
        rotationY: Math.PI,
      })
      .then((res) => {
        if (!this.disposed) this.craft.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    playCanvasVault
      .instantiateGlb(ctx.app, 'pc-splat-guitar', {
        targetSize: 3.4,
        position: [0, 0.4, -38],
        revealEffect: true,
        tintHex: studio.accentHex,
      })
      .then((res) => {
        if (!this.disposed) worldRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    playCanvasVault
      .instantiateGlb(ctx.app, 'pc-portal', {
        targetSize: 8.8,
        position: [0, -4.4, -18],
      })
      .then((res) => {
        if (!this.disposed) worldRoot.addChild(res.root);
        else res.root.destroy();
      })
      .catch(() => {});

    this.resetState();
  }

  private configureGatePattern(gate: TunnelGate, index: number): void {
    const blocked: number[] = [];
    const openCount = Math.max(2, 5 - Math.floor(this.ctx.template.params.hazardDensity * 1.6));
    const startGap = Math.floor(this.rng() * this.sectors);
    const openSet = new Set<number>();
    for (let k = 0; k < openCount; k++) {
      openSet.add((startGap + k) % this.sectors);
    }
    if (index % 3 === 0) {
      openSet.add((startGap + 4) % this.sectors);
    }
    for (let s = 0; s < this.sectors; s++) {
      const isBlocked = !openSet.has(s);
      gate.ringParts[s].enabled = isBlocked;
      if (isBlocked) blocked.push(s);
    }
    gate.blockedSectors = blocked;
    gate.passed = false;
  }

  private resetState(): void {
    this.tunnelAngle = 0;
    this.targetAngle = 0;
    this.phaseTimer = 0;
    this.phaseCooldown = 0;
    this.beatTimer = 0;
    this.beatStep = 0;
    this.score = 0;
    this.combo = 1;
    this.shields = 3;
    this.invulnTimer = 0;
    this.elapsed = 0;
    this.tunnelPivot.setLocalEulerAngles(0, 0, 0);
    this.gates.forEach((g, i) => {
      g.z = -30 - i * 16;
      g.entity.setLocalPosition(0, 0, g.z);
      this.configureGatePattern(g, i);
    });
    this.pushHud();
  }

  public startRun(): void {
    this.resetState();
    arcadeAudio.playBoost();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.camMode = config.cameraMode;
  }

  private pushHud(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: this.shields,
      maxHealth: 3,
      metricLabel: 'Tempo',
      metricValue: `${Math.round(115 * this.ctx.template.params.baseSpeed * this.speedMult)} BPM`,
      secondaryLabel: 'Phase',
      secondaryValue: this.phaseCooldown <= 0 ? 'Ready' : `${this.phaseCooldown.toFixed(1)}s`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      this.tunnelPivot.setLocalEulerAngles(0, 0, this.elapsed * 18);
      this.ctx.camera.setPosition(0, -1.2, 6.8);
      this.ctx.camera.lookAt(0, -1.6, -24);
      return;
    }

    if (phase !== 'playing') return;

    // Rhythm synth pulse
    const beatInterval = 60 / (115 * this.ctx.template.params.baseSpeed * this.speedMult);
    this.beatTimer += dt;
    if (this.beatTimer >= beatInterval) {
      this.beatTimer -= beatInterval;
      this.beatStep += 1;
      arcadeAudio.playBeat(this.beatStep);
    }

    // Rotate conduit continuously or flip 180 deg on secondary
    if (input.secondaryJustPressed) {
      this.targetAngle += 180;
      arcadeAudio.playDash();
    }
    this.targetAngle -= input.moveX * 215 * this.ctx.template.params.turnIntensity * dt;
    this.tunnelAngle = damp(this.tunnelAngle, this.targetAngle, 14, dt);
    this.tunnelPivot.setLocalEulerAngles(0, 0, this.tunnelAngle);

    // Phase boost invulnerability
    if (this.phaseCooldown > 0) this.phaseCooldown = Math.max(0, this.phaseCooldown - dt);
    if ((input.primaryJustPressed || input.primaryBuffer > 0) && this.phaseCooldown <= 0) {
      this.phaseTimer = 0.48;
      this.phaseCooldown = 2.4;
      this.ctx.particles.burst(0, -(this.radius - 0.8), 0, 12, 7, 0.2);
      arcadeAudio.playBoost();
    }
    if (this.phaseTimer > 0) this.phaseTimer = Math.max(0, this.phaseTimer - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    const pulseScale = 1 + Math.max(0, 1 - this.beatTimer / beatInterval) * 0.08;
    this.craft.setLocalScale(0.75 * pulseScale, 0.75 * pulseScale, 0.75 * pulseScale);
    this.craft.setLocalEulerAngles(0, 0, -input.moveX * 18);
    this.craft.enabled =
      this.phaseTimer > 0
        ? Math.floor(this.elapsed * 28) % 2 === 0
        : this.invulnTimer <= 0 || Math.floor(this.invulnTimer * 18) % 2 === 0;

    const speed =
      (28 + Math.min(20, this.elapsed * 0.35)) *
      this.ctx.template.params.baseSpeed *
      this.speedMult *
      (this.phaseTimer > 0 ? 1.4 : 1.0);

    // Scroll tunnel rings
    for (const r of this.rings) {
      const p = r.getLocalPosition();
      let nz = p.z + speed * dt;
      if (nz > 12) nz -= this.rings.length * 12;
      r.setLocalPosition(0, 0, nz);
    }

    // Determine which sector (0..7) is currently at bottom (where player sits)
    const normAngle = (((-this.tunnelAngle % 360) + 360) % 360);
    const activeSector = Math.round(normAngle / 45) % this.sectors;

    // Scroll & test barrier gates
    for (let i = 0; i < this.gates.length; i++) {
      const g = this.gates[i];
      g.z += speed * dt;
      if (g.z > 9) {
        g.z -= this.gates.length * 16;
        this.configureGatePattern(g, i + this.beatStep);
      }
      g.entity.setLocalPosition(0, 0, g.z);

      if (!g.passed && g.z > -0.7 && g.z < 1.1) {
        g.passed = true;
        const hitBlocked = g.blockedSectors.includes(activeSector);
        if (hitBlocked && this.phaseTimer <= 0 && this.invulnTimer <= 0) {
          this.shields -= 1;
          this.combo = 1;
          this.invulnTimer = 1.1;
          this.ctx.triggerShake(0.65);
          this.ctx.triggerHitstop(0.055);
          this.ctx.particles.burst(0, -(this.radius - 0.8), 0, 18, 9, 0.26);
          arcadeAudio.playHit(true);
          if (this.shields <= 0) {
            this.craft.enabled = true;
            this.pushHud();
            this.ctx.finishRun('gameover', Math.round(this.score), 'Conduit Impact');
            return;
          }
        } else {
          this.combo = Math.min(15, this.combo + 1);
          this.score += 135 * this.combo;
          this.ctx.particles.burst(0, -(this.radius - 0.8), -0.5, 8, 5, 0.18);
          arcadeAudio.playCollect(this.combo);
        }
      }
    }

    this.score += speed * 0.45 * dt;

    // Camera rig inside tunnel
    const cy = this.camMode === 'overhead' ? 0.6 : -1.4;
    const cz = this.camMode === 'dynamic' ? 5.6 : 6.9;
    this.ctx.camera.setPosition(0, cy, cz);
    this.ctx.camera.lookAt(0, -1.7, -26);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.rings = [];
    this.gates = [];
  }
}
