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

interface WorldBeacon {
  entity: pc.Entity;
  beam: pc.Entity;
  x: number;
  z: number;
  discovered: boolean;
  name: string;
}

interface WorldRamp {
  x: number;
  z: number;
  radius: number;
}

interface WorldObstacle {
  x: number;
  z: number;
  r: number;
}

export class OpenWorldEngine implements PlayableEngineModule {
  private ctx!: EngineContext;
  private rover!: pc.Entity;
  private beacons: WorldBeacon[] = [];
  private ramps: WorldRamp[] = [];
  private obstacles: WorldObstacle[] = [];
  private rng = createSeededRandom(11);

  private px = 0;
  private py = 0.2;
  private pz = 0;
  private vy = 0;
  private heading = 0; // radians, 0 = -Z
  private speed = 0;
  private boost = 100;
  private score = 0;
  private discoveredCount = 0;
  private combo = 1;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private gravityMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';

  private readonly worldLimit = 84;

  public mount(ctx: EngineContext): void {
    this.ctx = ctx;
    const { worldRoot, template, pbr, studio } = ctx;
    this.rng = createSeededRandom(template.params.seed);
    this.applyStudio(studio);

    const roadMat = pbr.createMaterial({
      hex: '#161A22',
      texture: 'track',
      tiling: [1, 18],
      metalness: 0.35,
      gloss: 0.76,
      clearcoat: 0.4,
      accentForTex: studio.accentHex,
    });
    const structMat = pbr.createMaterial({
      hex: template.palette.primary,
      role: 'primary',
      finish: studio.finishId,
      texture: 'concrete',
      tiling: [2, 5],
    });
    const trimMat = pbr.createMaterial({
      hex: template.palette.secondary,
      role: 'secondary',
      finish: studio.finishId,
      texture: 'carbon',
      tiling: [2, 2],
    });
    const glassMat = pbr.createMaterial({
      hex: '#0E1C2E',
      role: 'glass',
      metalness: 0.35,
      gloss: 0.98,
      clearcoat: 1.0,
      clearcoatGloss: 0.98,
      emissiveHex: '#1D4ED8',
      emissiveIntensity: 0.35,
    });
    const accentMat = pbr.createMaterial({
      hex: studio.accentHex,
      role: 'accent',
      emissiveHex: studio.accentHex,
      emissiveIntensity: 2.3,
    });

    // Sculpted open-world heightmap terrain: flat central highway basin, sunken coastal lagoon, and dramatic outer alpine ridges
    const gCol = template.palette.ground;
    const baseHexNum = parseInt(gCol.replace('#', '').padEnd(6, '0'), 16);
    const br = ((baseHexNum >> 16) & 255) / 255;
    const bg = ((baseHexNum >> 8) & 255) / 255;
    const bb = (baseHexNum & 255) / 255;

    pbr.buildSculptedTerrain(worldRoot, {
      width: 260,
      depth: 260,
      segsX: 64,
      segsZ: 64,
      tiling: [24, 24],
      gloss: 0.42,
      heightFn: (x, z) => {
        const dist = Math.hypot(x, z);
        // Carve sunken scenic lagoon in the far NE pocket outside driving roads
        const lagoonD = Math.hypot(x - 56, z + 52);
        const lagoonDip = lagoonD < 26 ? -Math.cos((lagoonD / 26) * (Math.PI * 0.5)) * 2.6 : 0;
        // Keep central driving valley smooth and flat for crisp vehicle handling
        if (dist < 76) return Math.min(0, lagoonDip);
        const t = Math.min(1, (dist - 76) / 48);
        const ridge =
          (Math.sin(x * 0.065) * Math.cos(z * 0.055) +
            Math.sin((x + z) * 0.035) * 0.65 +
            1.25) *
          11.5 *
          t *
          t;
        return ridge + lagoonDip;
      },
      colorFn: (_x, y) => {
        if (y < -0.25) return [0.16, 0.24, 0.28]; // wet shoreline sand
        if (y > 9.5) return [0.58, 0.63, 0.72]; // high mountain stone
        if (y > 3.2) return [br * 0.78 + 0.08, bg * 0.85 + 0.06, bb * 0.82 + 0.08];
        return [br, bg, bb];
      },
    });

    // Animated glistening coastal lagoon water surface
    pbr.buildWaterPlane(worldRoot, [56, -0.32, -52], 62, 62, '#0EA5E9', [8, 8]);

    // Cross-island scenic highways with elevated curbs
    pbr.addPart(worldRoot, 'box', [0, 0.04, 0], [10.8, 0.08, 168], roadMat, undefined, false);
    pbr.addPart(worldRoot, 'box', [0, 0.05, 0], [168, 0.08, 10.8], roadMat, [0, 90, 0], false);

    // Cantilevered highway light pylons with volumetric glow cones
    for (let d = -60; d <= 60; d += 24) {
      if (Math.abs(d) < 10) continue;
      pbr.buildLightPylon(worldRoot, [-6.8, 0, d], 6.4, studio.accentHex, 90);
      pbr.buildLightPylon(worldRoot, [6.8, 0, d], 6.4, studio.accentHex, -90);
      pbr.buildLightPylon(worldRoot, [d, 0, -6.8], 6.4, studio.accentHex, 0);
      pbr.buildLightPylon(worldRoot, [d, 0, 6.8], 6.4, studio.accentHex, 180);
    }

    // Multi-tier architectural glass-and-titanium skyscrapers & landmarks
    const landmarkCount = 24;
    for (let i = 0; i < landmarkCount; i++) {
      const ang = (i / landmarkCount) * Math.PI * 2;
      const dist = 24 + this.rng() * 44;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      if (Math.abs(x) < 10 || Math.abs(z) < 10) continue;
      if (Math.hypot(x - 56, z + 52) < 28) continue;

      const h = 6 + this.rng() * 17;
      const w = 3.4 + this.rng() * 4.8;
      const e = new pc.Entity(`Landmark_${i}`);
      pbr.addContactShadow(e, w * 0.92, 0.03, 0.45);
      // Lower podium
      pbr.addPart(e, 'box', [0, h * 0.25, 0], [w * 1.12, h * 0.5, w * 1.12], trimMat);
      // Main tower shaft with glass facade bands
      pbr.addPart(e, 'box', [0, h * 0.62, 0], [w * 0.88, h * 0.76, w * 0.88], i % 2 === 0 ? structMat : glassMat);
      pbr.addPart(e, 'box', [0, h * 0.62, 0], [w * 0.92, h * 0.22, w * 0.92], glassMat, undefined, false);
      // Luminous architectural crown & antenna spire
      pbr.addPart(e, 'box', [0, h + 0.14, 0], [w * 0.78, 0.24, w * 0.78], accentMat, undefined, false);
      pbr.addPart(e, 'cylinder', [0, h + 1.6, 0], [0.14, 3.0, 0.14], trimMat, undefined, false);
      e.setPosition(x, 0, z);
      worldRoot.addChild(e);
      this.obstacles.push({ x, z, r: w * 0.6 });
    }

    // Botanical evergreen groves framing the valleys & shoreline
    for (let i = 0; i < 18; i++) {
      const a = this.rng() * Math.PI * 2;
      const d = 18 + this.rng() * 54;
      const tx = Math.cos(a) * d;
      const tz = Math.sin(a) * d;
      if (Math.abs(tx) < 10 || Math.abs(tz) < 10) continue;
      if (Math.hypot(tx - 56, tz + 52) < 24) continue;
      pbr.buildDetailedTree(worldRoot, [tx, 0, tz], 0.95 + this.rng() * 0.65, '#1F6A44', '#4B3629');
    }

    // Launch jump mega-ramps scattered along roads & valleys
    const rampCoords: Array<[number, number, number]> = [
      [0, -24, 0],
      [0, 26, 180],
      [-28, 0, 90],
      [30, 0, -90],
      [24, -26, 45],
      [-26, 24, -135],
    ];
    for (let i = 0; i < rampCoords.length; i++) {
      const [rx, rz, ryaw] = rampCoords[i];
      const ramp = new pc.Entity(`Ramp_${i}`);
      pbr.addContactShadow(ramp, 4.2, 0.03, 0.42);
      pbr.addPart(ramp, 'box', [0, 0.55, 0], [5.8, 0.32, 7.2], trimMat, [14, 0, 0]);
      pbr.addPart(ramp, 'box', [0, 1.38, -3.2], [5.4, 0.14, 0.45], accentMat, undefined, false);
      ramp.setPosition(rx, 0, rz);
      ramp.setEulerAngles(0, ryaw, 0);
      worldRoot.addChild(ramp);
      this.ramps.push({ x: rx, z: rz, radius: 4.2 });
    }

    // Glowing Open-World Discovery Beacons with translucent volumetric sky shafts
    const names = [
      'North Citadel',
      'Solar Arch',
      'Harbor Spire',
      'Canyon Relay',
      'Summit Vista',
      'West Foundry',
      'East Plaza',
      'Obsidian Gate',
    ];
    for (let i = 0; i < names.length; i++) {
      const a = (i / names.length) * Math.PI * 2 + 0.35;
      const dist = 28 + (i % 3) * 18;
      const bx = Math.cos(a) * dist;
      const bz = Math.sin(a) * dist;
      const b = new pc.Entity(`Beacon_${i}`);
      pbr.addPart(b, 'cylinder', [0, 0.16, 0], [4.8, 0.32, 4.8], trimMat, undefined, false);
      pbr.addPart(b, 'cylinder', [0, 0.36, 0], [3.4, 0.12, 3.4], accentMat, undefined, false);
      const beam = new pc.Entity('BeaconBeam');
      pbr.addPart(beam, 'cylinder', [0, 14, 0], [0.55, 28, 0.55], accentMat, undefined, false);
      pbr.buildVolumetricBeam(beam, [0, 12, 0], 2.2, 24, studio.accentHex, 0.18);
      b.addChild(beam);
      b.setPosition(bx, 0, bz);
      worldRoot.addChild(b);
      this.beacons.push({ entity: b, beam, x: bx, z: bz, discovered: false, name: names[i] });
    }

    // Composite Open-World Cruiser/Rover
    this.rover = pbr.buildHoverRacer(
      template.palette.primary,
      template.palette.secondary,
      studio.accentHex,
      studio.finishId
    );
    worldRoot.addChild(this.rover);

    this.resetState();
  }

  private resetState(): void {
    this.px = 0;
    this.py = 0.2;
    this.pz = 12;
    this.vy = 0;
    this.heading = 0;
    this.speed = 0;
    this.boost = 100;
    this.score = 0;
    this.discoveredCount = 0;
    this.combo = 1;
    this.elapsed = 0;
    this.beacons.forEach((b) => {
      b.discovered = false;
      b.beam.enabled = true;
    });
    this.rover.setPosition(this.px, this.py, this.pz);
    this.rover.setEulerAngles(0, 0, 0);
    this.pushHud();
  }

  public startRun(): void {
    this.resetState();
    arcadeAudio.playBoost();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.gravityMult = config.gravityScale;
    this.camMode = config.cameraMode;
  }

  private nearestBeaconDist(): number {
    let best = 999;
    for (const b of this.beacons) {
      if (b.discovered) continue;
      const d = Math.hypot(b.x - this.px, b.z - this.pz);
      if (d < best) best = d;
    }
    return best === 999 ? 0 : Math.round(best);
  }

  private pushHud(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: this.discoveredCount,
      maxHealth: this.beacons.length,
      metricLabel: 'Beacons',
      metricValue: `${this.discoveredCount}/${this.beacons.length}`,
      secondaryLabel: 'Nearest',
      secondaryValue: `${this.nearestBeaconDist()}m · ${Math.round(Math.abs(this.speed) * 4.5)} km/h`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;

    if (phase === 'title') {
      const a = this.elapsed * 0.35;
      this.ctx.camera.setPosition(Math.sin(a) * 10, 4.8, 12 + Math.cos(a) * 10);
      this.ctx.camera.lookAt(0, 0.8, 12);
      return;
    }

    if (phase !== 'playing') return;

    const boosting = input.primaryHeld && this.boost > 5;
    if (boosting) {
      this.boost = Math.max(0, this.boost - 32 * dt);
    } else {
      this.boost = Math.min(100, this.boost + 16 * dt);
    }

    const drifting = input.secondaryHeld;
    const throttle = Math.abs(input.moveY) > 0.05 ? input.moveY : boosting ? 1 : 0;
    const maxSpd = (boosting ? 38 : 26) * this.ctx.template.params.baseSpeed * this.speedMult;

    if (throttle > 0.05) {
      this.speed = damp(this.speed, maxSpd * throttle, 3.8, dt);
    } else if (throttle < -0.05) {
      this.speed = damp(this.speed, -14 * Math.abs(throttle), 5.0, dt);
    } else {
      this.speed = damp(this.speed, 0, drifting ? 4.5 : 2.2, dt);
    }

    const turnRate = (drifting ? 3.1 : 2.25) * this.ctx.template.params.turnIntensity;
    if (Math.abs(this.speed) > 0.5 || Math.abs(input.moveX) > 0.1) {
      const dirSign = this.speed >= -0.2 ? 1 : -1;
      this.heading -= input.moveX * turnRate * dirSign * dt;
    }

    const fx = -Math.sin(this.heading);
    const fz = -Math.cos(this.heading);
    this.px = clamp(this.px + fx * this.speed * dt, -this.worldLimit, this.worldLimit);
    this.pz = clamp(this.pz + fz * this.speed * dt, -this.worldLimit, this.worldLimit);

    // Ramp air launches
    for (const r of this.ramps) {
      if (this.py < 0.6 && Math.hypot(this.px - r.x, this.pz - r.z) < r.radius && Math.abs(this.speed) > 14) {
        this.vy = 12.5;
        this.score += 220;
        this.ctx.particles.burst(this.px, 0.5, this.pz, 14, 8, 0.24);
        arcadeAudio.playJump();
      }
    }

    // Vertical physics
    if (this.py > 0.2 || this.vy > 0) {
      this.vy -= 26 * this.gravityMult * dt;
      this.py += this.vy * dt;
      if (this.py <= 0.2) {
        this.py = 0.2;
        if (this.vy < -6) {
          this.ctx.triggerShake(0.25);
          this.ctx.particles.burst(this.px, 0.3, this.pz, 10, 6, 0.2);
        }
        this.vy = 0;
      }
    }

    // Obstacle pushback
    for (const o of this.obstacles) {
      const dx = this.px - o.x;
      const dz = this.pz - o.z;
      const d = Math.hypot(dx, dz);
      const minD = o.r + 1.25;
      if (d < minD && d > 0.001) {
        this.px = o.x + (dx / d) * minD;
        this.pz = o.z + (dz / d) * minD;
        this.speed *= 0.4;
        this.ctx.triggerShake(0.22);
      }
    }

    // Discover Beacons
    for (const b of this.beacons) {
      if (b.discovered) continue;
      b.beam.rotate(0, 75 * dt, 0);
      if (Math.hypot(this.px - b.x, this.pz - b.z) < 4.5) {
        b.discovered = true;
        b.beam.enabled = false;
        this.discoveredCount += 1;
        this.combo = Math.min(10, this.combo + 1);
        this.score += 450 * this.combo;
        this.boost = 100;
        this.ctx.particles.burst(b.x, 1.5, b.z, 22, 11, 0.3);
        arcadeAudio.playCollect(this.combo);

        if (this.discoveredCount >= this.beacons.length) {
          // Reset beacons for endless free-roam or trigger victory!
          this.pushHud();
          this.ctx.finishRun('victory', Math.round(this.score + 800), 'All Open-World Beacons Discovered');
          return;
        }
      }
    }

    this.score += Math.abs(this.speed) * 0.4 * dt;

    const yawDeg = (this.heading * 180) / Math.PI;
    const rollDeg = clamp(-input.moveX * (drifting ? 14 : 7), -16, 16);
    const pitchDeg = clamp(this.vy * 2.1, -18, 24);
    this.rover.setPosition(this.px, this.py, this.pz);
    this.rover.setEulerAngles(pitchDeg, yawDeg, rollDeg);

    // Open-world chase camera
    const camPos = this.ctx.camera.getPosition();
    const followDist = this.camMode === 'dynamic' ? 7.6 : 9.6;
    const followH = this.camMode === 'overhead' ? 18 : 4.6;
    const targetCamX = this.px - fx * followDist;
    const targetCamZ = this.pz - fz * followDist;
    this.ctx.camera.setPosition(
      damp(camPos.x, targetCamX, 6.5, dt),
      damp(camPos.y, this.py + followH, 6.5, dt),
      damp(camPos.z, targetCamZ, 6.5, dt)
    );
    this.ctx.camera.lookAt(this.px + fx * 10, this.py + 1.0, this.pz + fz * 10);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  public dispose(): void {
    this.beacons = [];
    this.ramps = [];
    this.obstacles = [];
  }
}
