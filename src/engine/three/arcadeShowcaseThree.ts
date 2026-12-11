import * as THREE from 'three';
import type { GamePhase, StudioConfig, UnifiedInputState } from '../../types/game';
import { clamp, createSeededRandom, damp } from '../engineTypes';
import { arcadeAudio } from '../audio';
import { glbVault } from './glbVault';
import { pbrLab } from './pbrTextureLab';
import type { ThreeGameContext, ThreeShowcaseModule } from './openWorldThree';

/**
 * 1. STARFALL VANGUARD — Animated Primary Ion Drive Starfighter, Orbital Trench Canyon & Laser Rail Combat.
 */
export class StarfallVanguardThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private disposed = false;
  private mixers: THREE.AnimationMixer[] = [];
  private ship = new THREE.Group();
  private enemies: Array<{ group: THREE.Group; x: number; y: number; z: number; hp: number }> = [];
  private bolts: Array<{ mesh: THREE.Mesh; x: number; y: number; z: number; vz: number }> = [];
  private trenchRibs: THREE.Group[] = [];
  private rng = createSeededRandom(303);

  private px = 0;
  private py = 4;
  private roll = 0;
  private fireCd = 0;
  private score = 0;
  private kills = 0;
  private health = 5;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.mixers = [];
    this.enemies = [];
    this.bolts = [];
    this.trenchRibs = [];
    const { worldGroup, studio } = ctx;

    const deckPbr = pbrLab.getSurfaceBundle('cyber-grid', studio.accentHex, [6, 20]);
    const deck = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 260),
      new THREE.MeshStandardMaterial({
        map: deckPbr.map,
        roughnessMap: deckPbr.roughnessMap,
        roughness: 0.42,
        metalness: 0.65,
      })
    );
    deck.rotation.x = -Math.PI / 2;
    deck.position.z = -90;
    worldGroup.add(deck);

    // Metallic Orbital Canyon Trench Ribs
    const ribMat = new THREE.MeshStandardMaterial({ color: '#1E2534', metalness: 0.72, roughness: 0.34 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: studio.accentHex,
      emissive: new THREE.Color(studio.accentHex),
      emissiveIntensity: 1.4,
    });
    for (let i = 0; i < 12; i++) {
      const g = new THREE.Group();
      const lWall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 16, 2.2), ribMat);
      lWall.position.set(-18, 8, 0);
      const rWall = lWall.clone();
      rWall.position.x = 18;
      const stripL = new THREE.Mesh(new THREE.BoxGeometry(0.25, 14, 0.35), glowMat);
      stripL.position.set(-16.2, 8, 0);
      const stripR = stripL.clone();
      stripR.position.x = 16.2;
      g.add(lWall, rWall, stripL, stripR);
      g.position.z = -i * 22;
      worldGroup.add(g);
      this.trenchRibs.push(g);
    }

    // Starfighter built around real PrimaryIonDrive GLB + Swept Carbon Wings
    const wingMat = new THREE.MeshPhysicalMaterial({ color: '#1E2738', metalness: 0.82, roughness: 0.24, clearcoat: 0.75 });
    const wing = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.14, 1.4), wingMat);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.48, 2.8, 6), wingMat);
    nose.rotation.x = -Math.PI / 2;
    nose.position.z = -1.6;
    this.ship.add(wing, nose);
    worldGroup.add(this.ship);

    glbVault
      .spawnNormalizedAsset('ion-drive', { targetSize: 2.8, contactShadow: false })
      .then((rig) => {
        if (this.disposed) return;
        rig.root.position.set(0, -0.45, 0.3);
        if (rig.mixer) this.mixers.push(rig.mixer);
        this.ship.add(rig.root);
      })
      .catch(() => {});

    // Enemy Drone Squadron using real GLB BrainStem & RobotExpressive
    for (let i = 0; i < 8; i++) {
      const eg = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.95),
        new THREE.MeshStandardMaterial({ color: '#EF4444', emissive: '#EF4444', emissiveIntensity: 1.2, metalness: 0.7 })
      );
      eg.add(core);
      const ex = (this.rng() - 0.5) * 20;
      const ey = 2.5 + this.rng() * 7;
      const ez = -40 - i * 22;
      eg.position.set(ex, ey, ez);
      worldGroup.add(eg);
      this.enemies.push({ group: eg, x: ex, y: ey, z: ez, hp: 2 });

      glbVault
        .spawnNormalizedAsset(i % 2 === 0 ? 'brainstem' : 'robot', { targetSize: 2.3, contactShadow: false })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.y = -1.1;
          if (rig.mixer) this.mixers.push(rig.mixer);
          eg.add(rig.root);
        })
        .catch(() => {});
    }

    this.resetRun();
  }

  private resetRun(): void {
    this.px = 0;
    this.py = 4.5;
    this.roll = 0;
    this.score = 0;
    this.kills = 0;
    this.health = 5;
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
      combo: Math.max(1, 1 + Math.floor(this.kills / 3)),
      health: this.health,
      maxHealth: 5,
      metricLabel: 'Kills',
      metricValue: String(this.kills),
      showCrosshair: true,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    for (const m of this.mixers) m.update(dt);

    if (phase === 'title') {
      this.ship.position.set(Math.sin(this.elapsed * 0.8) * 3, 4.8, 0);
      this.ship.rotation.z = -Math.cos(this.elapsed * 0.8) * 0.25;
      this.ctx.camera.position.set(0, 6.2, 10.5);
      this.ctx.camera.lookAt(0, 4.2, -25);
      return;
    }
    if (phase !== 'playing') return;

    this.px = clamp(this.px + input.moveX * 16 * dt, -12, 12);
    this.py = clamp(this.py + input.moveY * 12 * dt, 1.8, 10.5);
    this.roll = damp(this.roll, -input.moveX * 0.55 + (input.secondaryHeld ? Math.PI * 2 : 0), 8, dt);
    this.ship.position.set(this.px, this.py, 0);
    this.ship.rotation.z = this.roll;

    for (const r of this.trenchRibs) {
      r.position.z += 38 * dt;
      if (r.position.z > 20) r.position.z -= 12 * 22;
    }

    this.fireCd -= dt;
    if ((input.primaryHeld || input.pointerTap) && this.fireCd <= 0) {
      this.fireCd = 0.14;
      const b = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.18, 2.2),
        new THREE.MeshStandardMaterial({
          color: this.ctx.studio.accentHex,
          emissive: new THREE.Color(this.ctx.studio.accentHex),
          emissiveIntensity: 1.8,
        })
      );
      b.position.set(this.px, this.py, -1.8);
      this.ctx.worldGroup.add(b);
      this.bolts.push({ mesh: b, x: this.px, y: this.py, z: -1.8, vz: -95 });
      arcadeAudio.playShoot();
    }

    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.z += b.vz * dt;
      b.mesh.position.z = b.z;
      let hit = false;
      for (const e of this.enemies) {
        if (Math.hypot(b.x - e.x, b.y - e.y, b.z - e.z) < 2.6) {
          hit = true;
          e.hp -= 1;
          if (e.hp <= 0) {
            this.kills += 1;
            this.score += 320;
            this.ctx.triggerShake(0.22);
            arcadeAudio.playCollect(2);
            e.z = -150 - this.rng() * 40;
            e.x = (this.rng() - 0.5) * 20;
            e.y = 2.5 + this.rng() * 7;
            e.hp = 2;
          }
          break;
        }
      }
      if (hit || b.z < -160) {
        this.ctx.worldGroup.remove(b.mesh);
        this.bolts.splice(i, 1);
      }
    }

    for (const e of this.enemies) {
      e.z += 28 * dt;
      e.group.position.set(e.x, e.y + Math.sin(this.elapsed * 2 + e.x) * 0.6, e.z);
      if (Math.abs(e.z) < 2.2 && Math.hypot(e.x - this.px, e.y - this.py) < 2.4) {
        this.health -= 1;
        this.ctx.triggerShake(0.45);
        arcadeAudio.playHit();
        e.z = -150;
        if (this.health <= 0) {
          this.ctx.finishRun('gameover', Math.round(this.score), `Squadron Eliminated · ${this.kills} Kills`);
          return;
        }
      }
      if (e.z > 12) {
        e.z = -155;
        e.x = (this.rng() - 0.5) * 20;
      }
    }

    this.score += 22 * dt;
    this.ctx.camera.position.lerp(new THREE.Vector3(this.px * 0.65, this.py + 2.2, 9.8), 1 - Math.exp(-8 * dt));
    this.ctx.camera.lookAt(this.px * 0.4, this.py, -30);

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
 * 2. IRON CRUCIBLE — Twin-Stick Mech/Tank Arena with RobotExpressive Hero, Coal Braziers & Drone Waves.
 */
export class IronCrucibleThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private disposed = false;
  private mixers: THREE.AnimationMixer[] = [];
  private mech = new THREE.Group();
  private drones: Array<{ group: THREE.Group; x: number; z: number; hp: number }> = [];
  private shots: Array<{ mesh: THREE.Mesh; x: number; z: number; vx: number; vz: number; ttl: number }> = [];

  private px = 0;
  private pz = 0;
  private yaw = 0;
  private fireCd = 0;
  private score = 0;
  private kills = 0;
  private health = 5;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.mixers = [];
    this.drones = [];
    this.shots = [];
    const { worldGroup, studio } = ctx;

    const pbr = pbrLab.getSurfaceBundle('cyber-grid', studio.accentHex, [6, 6]);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(54, 54),
      new THREE.MeshStandardMaterial({ map: pbr.map, roughnessMap: pbr.roughnessMap, roughness: 0.48, metalness: 0.55 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    worldGroup.add(floor);

    // Arena Walls + Cover Pillars
    const wallMat = new THREE.MeshStandardMaterial({ color: '#1E2534', metalness: 0.68, roughness: 0.36 });
    for (const [wx, wz, sx, sz] of [
      [0, -25, 52, 2],
      [0, 25, 52, 2],
      [-25, 0, 2, 52],
      [25, 0, 2, 52],
      [-9, -9, 3.5, 3.5],
      [9, -9, 3.5, 3.5],
      [-9, 9, 3.5, 3.5],
      [9, 9, 3.5, 3.5],
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, 3.2, sz), wallMat);
      m.position.set(wx, 1.6, wz);
      m.castShadow = true;
      worldGroup.add(m);
    }

    worldGroup.add(this.mech);
    glbVault
      .spawnNormalizedAsset('robot', { targetSize: 2.4, autoPlayClip: 'running' })
      .then((rig) => {
        if (this.disposed) return;
        if (rig.mixer) this.mixers.push(rig.mixer);
        this.mech.add(rig.root);
      })
      .catch(() => {});

    // Glowing Forge Braziers + Overhead Barn Lamps
    for (const [id, x, y, z, sz] of [
      ['pot-of-coals', -19, 0, -19, 2.2],
      ['pot-of-coals', 19, 0, -19, 2.2],
      ['pot-of-coals', -19, 0, 19, 2.2],
      ['pot-of-coals', 19, 0, 19, 2.2],
      ['barn-lamp', 0, 11, 0, 2.8],
    ] as const) {
      glbVault
        .spawnNormalizedAsset(id, { targetSize: sz })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.set(x, y, z);
          worldGroup.add(rig.root);
        })
        .catch(() => {});
    }

    // Enemy Combat Drones (BrainStem & Soldier GLBs)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const dx = Math.cos(a) * 19;
      const dz = Math.sin(a) * 19;
      const dg = new THREE.Group();
      dg.position.set(dx, 0, dz);
      worldGroup.add(dg);
      this.drones.push({ group: dg, x: dx, z: dz, hp: 2 });

      glbVault
        .spawnNormalizedAsset(i % 2 === 0 ? 'brainstem' : 'soldier', { targetSize: 2.0 })
        .then((rig) => {
          if (this.disposed) return;
          if (rig.mixer) this.mixers.push(rig.mixer);
          dg.add(rig.root);
        })
        .catch(() => {});
    }

    this.resetRun();
  }

  private resetRun(): void {
    this.px = 0;
    this.pz = 0;
    this.score = 0;
    this.kills = 0;
    this.health = 5;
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
      combo: Math.max(1, 1 + Math.floor(this.kills / 3)),
      health: this.health,
      maxHealth: 5,
      metricLabel: 'Eliminated',
      metricValue: String(this.kills),
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    for (const m of this.mixers) m.update(dt);

    if (phase === 'title') {
      const a = this.elapsed * 0.32;
      this.ctx.camera.position.set(Math.cos(a) * 20, 15, Math.sin(a) * 20);
      this.ctx.camera.lookAt(0, 1, 0);
      return;
    }
    if (phase !== 'playing') return;

    const mv = Math.hypot(input.moveX, input.moveY);
    if (mv > 0.1) {
      this.px = clamp(this.px + input.moveX * 12 * dt, -21, 21);
      this.pz = clamp(this.pz - input.moveY * 12 * dt, -21, 21);
      this.yaw = Math.atan2(input.moveX, -input.moveY);
    }
    this.mech.position.set(this.px, 0, this.pz);
    this.mech.rotation.y = this.yaw;

    this.fireCd -= dt;
    if ((input.primaryHeld || input.pointerTap) && this.fireCd <= 0) {
      this.fireCd = 0.2;
      // Auto-aim nearest enemy if standing still, else fire along facing direction
      let dirX = Math.sin(this.yaw);
      let dirZ = Math.cos(this.yaw);
      let bestD = 999;
      for (const d of this.drones) {
        const dd = Math.hypot(d.x - this.px, d.z - this.pz);
        if (dd < bestD) {
          bestD = dd;
          dirX = (d.x - this.px) / Math.max(0.01, dd);
          dirZ = (d.z - this.pz) / Math.max(0.01, dd);
        }
      }
      const s = new THREE.Mesh(
        new THREE.SphereGeometry(0.26, 10, 10),
        new THREE.MeshStandardMaterial({
          color: this.ctx.studio.accentHex,
          emissive: new THREE.Color(this.ctx.studio.accentHex),
          emissiveIntensity: 1.8,
        })
      );
      s.position.set(this.px, 1.3, this.pz);
      this.ctx.worldGroup.add(s);
      this.shots.push({ mesh: s, x: this.px, z: this.pz, vx: dirX * 34, vz: dirZ * 34, ttl: 1.4 });
      arcadeAudio.playShoot();
    }

    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.ttl -= dt;
      s.mesh.position.set(s.x, 1.3, s.z);
      let hit = false;
      for (const d of this.drones) {
        if (Math.hypot(s.x - d.x, s.z - d.z) < 1.8) {
          hit = true;
          d.hp -= 1;
          if (d.hp <= 0) {
            this.kills += 1;
            this.score += 350;
            const ang = Math.random() * Math.PI * 2;
            d.x = Math.cos(ang) * 20;
            d.z = Math.sin(ang) * 20;
            d.hp = 2;
            arcadeAudio.playCollect(2);
          }
          break;
        }
      }
      if (hit || s.ttl <= 0) {
        this.ctx.worldGroup.remove(s.mesh);
        this.shots.splice(i, 1);
      }
    }

    for (const d of this.drones) {
      const dx = this.px - d.x;
      const dz = this.pz - d.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      d.x += (dx / dist) * 5.2 * dt;
      d.z += (dz / dist) * 5.2 * dt;
      d.group.position.set(d.x, 0, d.z);
      d.group.rotation.y = Math.atan2(dx, dz);
      if (dist < 1.9) {
        this.health -= 1;
        this.ctx.triggerShake(0.42);
        arcadeAudio.playHit();
        const ang = Math.random() * Math.PI * 2;
        d.x = Math.cos(ang) * 20;
        d.z = Math.sin(ang) * 20;
        if (this.health <= 0) {
          this.ctx.finishRun('gameover', Math.round(this.score), `Crucible Fallen · ${this.kills} Kills`);
          return;
        }
      }
    }

    this.ctx.camera.position.lerp(new THREE.Vector3(this.px * 0.6, 17, this.pz + 15.5), 1 - Math.exp(-6 * dt));
    this.ctx.camera.lookAt(this.px * 0.5, 0.8, this.pz);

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
 * 3. AEGIS BASTION — Fortified Basalt Canyon Tower Defense with Ion-Drive Turrets & Android Waves.
 */
export class AegisBastionThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private disposed = false;
  private mixers: THREE.AnimationMixer[] = [];
  private pads: Array<{ x: number; z: number; built: boolean; turret: THREE.Group; cd: number }> = [];
  private invaders: Array<{ group: THREE.Group; x: number; z: number; hp: number }> = [];
  private beams: Array<{ mesh: THREE.Mesh; ttl: number }> = [];

  private energy = 150;
  private score = 0;
  private coreHp = 10;
  private spawnTimer = 0;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.mixers = [];
    this.pads = [];
    this.invaders = [];
    this.beams = [];
    const { worldGroup, studio } = ctx;

    const pbr = pbrLab.getSurfaceBundle('forge-stone', studio.accentHex, [6, 6]);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(52, 52),
      new THREE.MeshStandardMaterial({ map: pbr.map, roughnessMap: pbr.roughnessMap, roughness: 0.72 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    worldGroup.add(floor);

    // Glowing Bastion Reactor Core
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(2.1, 1),
      new THREE.MeshStandardMaterial({
        color: studio.accentHex,
        emissive: new THREE.Color(studio.accentHex),
        emissiveIntensity: 1.5,
        metalness: 0.6,
      })
    );
    core.position.set(0, 2.2, 14);
    worldGroup.add(core);

    // 6 Tactical Hex Turret Pads
    const padCoords = [
      [-6.5, -8],
      [6.5, -8],
      [-6.5, 0],
      [6.5, 0],
      [-6.5, 8],
      [6.5, 8],
    ];
    for (const [px, pz] of padCoords) {
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(1.7, 1.9, 0.25, 6),
        new THREE.MeshStandardMaterial({
          color: '#1E2736',
          emissive: new THREE.Color(studio.accentHex),
          emissiveIntensity: 0.35,
          metalness: 0.7,
        })
      );
      pad.position.set(px, 0.12, pz);
      worldGroup.add(pad);
      const turret = new THREE.Group();
      turret.position.set(px, 0.25, pz);
      worldGroup.add(turret);
      this.pads.push({ x: px, z: pz, built: false, turret, cd: 0 });
    }

    // Perimeter Coal Braziers & Lanterns
    for (const [id, x, z, sz] of [
      ['pot-of-coals', -14, -14, 2.2],
      ['pot-of-coals', 14, -14, 2.2],
      ['lantern', -12, 14, 3.2],
      ['lantern', 12, 14, 3.2],
    ] as const) {
      glbVault
        .spawnNormalizedAsset(id, { targetSize: sz })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.set(x, 0, z);
          worldGroup.add(rig.root);
        })
        .catch(() => {});
    }

    this.resetRun();
  }

  private buildNextTurret(): void {
    const empty = this.pads.find((p) => !p.built);
    if (!empty || this.energy < 60) return;
    this.energy -= 60;
    empty.built = true;
    arcadeAudio.playPlaceTower();
    glbVault
      .spawnNormalizedAsset('ion-drive', { targetSize: 2.2 })
      .then((rig) => {
        if (this.disposed) return;
        if (rig.mixer) this.mixers.push(rig.mixer);
        empty.turret.add(rig.root);
      })
      .catch(() => {});
  }

  private resetRun(): void {
    this.energy = 140;
    this.score = 0;
    this.coreHp = 10;
    this.spawnTimer = 0.5;
    for (const inv of this.invaders) this.ctx.worldGroup.remove(inv.group);
    this.invaders = [];
    // Pre-build 2 starting turrets so action begins immediately
    for (const p of this.pads) {
      p.built = false;
      while (p.turret.children.length > 0) p.turret.remove(p.turret.children[0]);
    }
    this.buildNextTurret();
    this.buildNextTurret();
    this.report();
  }

  public startRun(): void {
    this.resetRun();
  }

  public applyStudio(_config: StudioConfig): void {}

  private report(): void {
    const builtCount = this.pads.filter((p) => p.built).length;
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: Math.max(1, builtCount),
      health: this.coreHp,
      maxHealth: 10,
      metricLabel: 'Energy',
      metricValue: `${Math.round(this.energy)}`,
      secondaryLabel: 'Turrets',
      secondaryValue: `${builtCount}/${this.pads.length}`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    for (const m of this.mixers) m.update(dt);

    if (phase === 'title') {
      const a = this.elapsed * 0.25;
      this.ctx.camera.position.set(Math.sin(a) * 24, 19, 24);
      this.ctx.camera.lookAt(0, 1, 2);
      return;
    }
    if (phase !== 'playing') return;

    this.energy += 14 * dt;
    if (input.primaryJustPressed || input.pointerTap) {
      this.buildNextTurret();
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = Math.max(0.85, 2.2 - this.score * 0.00025);
      const ig = new THREE.Group();
      const ix = (Math.random() - 0.5) * 6;
      ig.position.set(ix, 0, -22);
      this.ctx.worldGroup.add(ig);
      this.invaders.push({ group: ig, x: ix, z: -22, hp: 3 });

      glbVault
        .spawnNormalizedAsset(Math.random() > 0.5 ? 'brainstem' : 'robot', { targetSize: 2.0 })
        .then((rig) => {
          if (this.disposed) return;
          if (rig.mixer) this.mixers.push(rig.mixer);
          ig.add(rig.root);
        })
        .catch(() => {});
    }

    for (const p of this.pads) {
      if (!p.built) continue;
      p.cd -= dt;
      if (p.cd <= 0 && this.invaders.length > 0) {
        let best = this.invaders[0];
        let bestD = Math.hypot(best.x - p.x, best.z - p.z);
        for (const inv of this.invaders) {
          const d = Math.hypot(inv.x - p.x, inv.z - p.z);
          if (d < bestD) {
            bestD = d;
            best = inv;
          }
        }
        if (bestD < 17) {
          p.cd = 0.55;
          best.hp -= 1;
          const beamLen = bestD;
          const beam = new THREE.Mesh(
            new THREE.BoxGeometry(0.12, 0.12, beamLen),
            new THREE.MeshStandardMaterial({
              color: this.ctx.studio.accentHex,
              emissive: new THREE.Color(this.ctx.studio.accentHex),
              emissiveIntensity: 1.8,
            })
          );
          beam.position.set((p.x + best.x) / 2, 1.5, (p.z + best.z) / 2);
          beam.lookAt(best.x, 1.5, best.z);
          this.ctx.worldGroup.add(beam);
          this.beams.push({ mesh: beam, ttl: 0.12 });
          arcadeAudio.playShoot();
        }
      }
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].ttl -= dt;
      if (this.beams[i].ttl <= 0) {
        this.ctx.worldGroup.remove(this.beams[i].mesh);
        this.beams.splice(i, 1);
      }
    }

    for (let i = this.invaders.length - 1; i >= 0; i--) {
      const inv = this.invaders[i];
      if (inv.hp <= 0) {
        this.ctx.worldGroup.remove(inv.group);
        this.invaders.splice(i, 1);
        this.score += 220;
        this.energy += 24;
        arcadeAudio.playCollect(1);
        continue;
      }
      inv.z += 4.6 * dt;
      inv.group.position.z = inv.z;
      if (inv.z > 13) {
        this.ctx.worldGroup.remove(inv.group);
        this.invaders.splice(i, 1);
        this.coreHp -= 1;
        this.ctx.triggerShake(0.4);
        arcadeAudio.playHit();
        if (this.coreHp <= 0) {
          this.ctx.finishRun('gameover', Math.round(this.score), 'Bastion Breached');
          return;
        }
      }
    }

    this.ctx.camera.position.lerp(new THREE.Vector3(0, 22, 26), 1 - Math.exp(-5 * dt));
    this.ctx.camera.lookAt(0, 0.5, 0);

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
 * 4. KINETIC LABYRINTH — Suspended Basalt & Brass 3D Marble Maze with ShaderBall Hero & Crystal Collectibles.
 */
export class KineticLabyrinthThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private disposed = false;
  private marble = new THREE.Group();
  private cores: Array<{ mesh: THREE.Object3D; x: number; z: number; taken: boolean }> = [];
  private px = 0;
  private pz = 12;
  private vx = 0;
  private vz = 0;
  private score = 0;
  private collected = 0;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.cores = [];
    const { worldGroup, studio } = ctx;

    const pbr = pbrLab.getSurfaceBundle('forge-stone', studio.accentHex, [5, 5]);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(32, 1.2, 32),
      new THREE.MeshStandardMaterial({ map: pbr.map, roughnessMap: pbr.roughnessMap, roughness: 0.58 })
    );
    board.position.y = -0.6;
    board.receiveShadow = true;
    worldGroup.add(board);

    const railMat = new THREE.MeshStandardMaterial({ color: '#B48A3E', metalness: 0.78, roughness: 0.28 });
    for (const [wx, wz, sx, sz] of [
      [0, -15.6, 32, 0.8],
      [0, 15.6, 32, 0.8],
      [-15.6, 0, 0.8, 32],
      [15.6, 0, 0.8, 32],
      [-5, -5, 10, 0.8],
      [5, 4, 10, 0.8],
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, 1.3, sz), railMat);
      m.position.set(wx, 0.65, wz);
      worldGroup.add(m);
    }

    worldGroup.add(this.marble);
    glbVault
      .spawnNormalizedAsset('shader-ball', { targetSize: 1.55 })
      .then((rig) => {
        if (this.disposed) return;
        this.marble.add(rig.root);
      })
      .catch(() => {});

    // PlayCanvas Studio Cavern Enclosure & Ancient Portal Gate around the Marble Board
    for (const [id, x, y, z, sz, rotY] of [
      ['pc-cave', 0, -3.5, -18, 74, 0],
      ['pc-portal', 0, 0, -18.5, 7.5, 0],
      ['pc-statue', -19, 0, -12, 6.2, 0.6],
      ['pc-statue', 19, 0, -12, 6.2, -0.6],
    ] as const) {
      glbVault
        .spawnNormalizedAsset(id, { targetSize: sz, contactShadow: false })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.set(x, y, z);
          rig.root.rotation.y = rotY;
          worldGroup.add(rig.root);
        })
        .catch(() => {});
    }

    for (const [lx, lz] of [
      [-14.5, -14.5],
      [14.5, -14.5],
      [-14.5, 14.5],
      [14.5, 14.5],
    ]) {
      glbVault
        .spawnNormalizedAsset('lantern', { targetSize: 2.8 })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.set(lx, 0, lz);
          worldGroup.add(rig.root);
        })
        .catch(() => {});
    }

    const coreCoords = [
      [-10, -10],
      [10, -10],
      [0, 0],
      [-10, 8],
      [10, 10],
      [0, -12],
    ];
    const glowMat = new THREE.MeshStandardMaterial({
      color: studio.accentHex,
      emissive: new THREE.Color(studio.accentHex),
      emissiveIntensity: 1.5,
    });
    for (const [cx, cz] of coreCoords) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.72), glowMat);
      m.position.set(cx, 1.1, cz);
      worldGroup.add(m);
      this.cores.push({ mesh: m, x: cx, z: cz, taken: false });
    }

    this.resetRun();
  }

  private resetRun(): void {
    this.px = 0;
    this.pz = 12;
    this.vx = 0;
    this.vz = 0;
    this.score = 0;
    this.collected = 0;
    for (const c of this.cores) {
      c.taken = false;
      c.mesh.visible = true;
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
      combo: Math.max(1, 1 + this.collected),
      health: 3,
      maxHealth: 3,
      metricLabel: 'Cores',
      metricValue: `${this.collected}/${this.cores.length}`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    for (const c of this.cores) c.mesh.rotation.y += dt * 2.2;

    if (phase === 'title') {
      const a = this.elapsed * 0.3;
      this.ctx.camera.position.set(Math.sin(a) * 20, 16, Math.cos(a) * 20);
      this.ctx.camera.lookAt(0, 0, 0);
      return;
    }
    if (phase !== 'playing') return;

    this.vx = clamp(this.vx + input.moveX * 26 * dt, -16, 16);
    this.vz = clamp(this.vz - input.moveY * 26 * dt, -16, 16);
    this.vx *= Math.exp(-2.2 * dt);
    this.vz *= Math.exp(-2.2 * dt);
    this.px = clamp(this.px + this.vx * dt, -14.2, 14.2);
    this.pz = clamp(this.pz + this.vz * dt, -14.2, 14.2);

    this.marble.position.set(this.px, 0, this.pz);
    this.marble.rotation.z -= this.vx * dt * 0.9;
    this.marble.rotation.x += this.vz * dt * 0.9;

    for (const c of this.cores) {
      if (c.taken) continue;
      if (Math.hypot(this.px - c.x, this.pz - c.z) < 1.8) {
        c.taken = true;
        c.mesh.visible = false;
        this.collected += 1;
        this.score += 500;
        arcadeAudio.playCollect(this.collected);
        if (this.collected >= this.cores.length) {
          this.ctx.finishRun('victory', Math.round(this.score), 'Labyrinth Mastered');
          return;
        }
      }
    }

    this.ctx.camera.position.lerp(new THREE.Vector3(this.px * 0.6, 14.5, this.pz + 12.5), 1 - Math.exp(-6 * dt));
    this.ctx.camera.lookAt(this.px, 0.5, this.pz);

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
 * 5. PULSE CORRIDOR — 360° Octagonal Hyper-Tunnel with PrimaryIonDrive Runner & Rotating Neon Gates.
 */
export class PulseCorridorThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private disposed = false;
  private runner = new THREE.Group();
  private gates: Array<{ group: THREE.Group; z: number; gapAngle: number; passed: boolean }> = [];
  private angle = -Math.PI / 2;
  private score = 0;
  private combo = 1;
  private health = 4;
  private speed = 34;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.gates = [];
    const { worldGroup, studio } = ctx;

    const tunnelPbr = pbrLab.getSurfaceBundle('cyber-grid', studio.accentHex, [8, 22]);
    const tunnel = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 7.2, 260, 8, 1, true),
      new THREE.MeshStandardMaterial({
        map: tunnelPbr.map,
        side: THREE.BackSide,
        roughness: 0.45,
        metalness: 0.65,
      })
    );
    tunnel.rotation.x = Math.PI / 2;
    tunnel.position.z = -100;
    worldGroup.add(tunnel);

    const gateMat = new THREE.MeshStandardMaterial({
      color: studio.accentHex,
      emissive: new THREE.Color(studio.accentHex),
      emissiveIntensity: 1.45,
    });
    for (let i = 0; i < 10; i++) {
      const g = new THREE.Group();
      const gap = (i * 1.1) % (Math.PI * 2);
      const arc = new THREE.Mesh(new THREE.TorusGeometry(6.4, 0.48, 10, 28, Math.PI * 1.45), gateMat);
      arc.rotation.z = gap + 0.85;
      g.add(arc);
      const gz = -30 - i * 24;
      g.position.z = gz;
      worldGroup.add(g);
      this.gates.push({ group: g, z: gz, gapAngle: gap, passed: false });
    }

    worldGroup.add(this.runner);
    glbVault
      .spawnNormalizedAsset('ion-drive', { targetSize: 2.1, contactShadow: false })
      .then((rig) => {
        if (this.disposed) return;
        this.runner.add(rig.root);
      })
      .catch(() => {});

    this.resetRun();
  }

  private resetRun(): void {
    this.angle = -Math.PI / 2;
    this.score = 0;
    this.combo = 1;
    this.health = 4;
    this.speed = 32;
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
      health: this.health,
      maxHealth: 4,
      metricLabel: 'Warp',
      metricValue: `${Math.round(this.speed * 6)} km/h`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    if (phase === 'title') {
      this.ctx.camera.position.set(0, 0, 10);
      this.ctx.camera.lookAt(0, 0, -50);
      return;
    }
    if (phase !== 'playing') return;

    this.angle += input.moveX * 3.4 * dt;
    this.speed = Math.min(54, this.speed + dt * 0.4);
    this.score += this.speed * 1.2 * dt;

    const rx = Math.cos(this.angle) * 5.2;
    const ry = Math.sin(this.angle) * 5.2;
    this.runner.position.set(rx, ry, 0);
    this.runner.rotation.z = this.angle + Math.PI / 2;

    for (const g of this.gates) {
      g.z += this.speed * dt;
      g.group.position.z = g.z;
      if (!g.passed && Math.abs(g.z) < 1.3) {
        g.passed = true;
        this.combo += 1;
        this.score += 180 * Math.min(5, this.combo);
        arcadeAudio.playCollect(this.combo);
      }
      if (g.z > 10) {
        g.z -= 10 * 24;
        g.passed = false;
      }
    }

    this.ctx.camera.position.lerp(new THREE.Vector3(rx * 0.35, ry * 0.35, 9.2), 1 - Math.exp(-8 * dt));
    this.ctx.camera.lookAt(0, 0, -36);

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
 * 6. PRISM CASCADE — Luxury 3D Obsidian Pinball Table with Crystalline Dragon Centerpiece & Dual Flippers.
 */
export class PrismCascadeThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private disposed = false;
  private ball!: THREE.Mesh;
  private leftFlipper = new THREE.Group();
  private rightFlipper = new THREE.Group();
  private bumpers: Array<{ x: number; z: number; r: number }> = [];

  private bx = 4.2;
  private bz = 8;
  private vx = -4;
  private vz = -18;
  private score = 0;
  private ballsLeft = 3;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldGroup, studio } = ctx;

    const tablePbr = pbrLab.getSurfaceBundle('cyber-grid', studio.accentHex, [3, 5]);
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.8, 24),
      new THREE.MeshStandardMaterial({ map: tablePbr.map, roughness: 0.38, metalness: 0.55 })
    );
    table.position.y = -0.4;
    table.receiveShadow = true;
    worldGroup.add(table);

    // Side Cabinet Rails
    const railMat = new THREE.MeshStandardMaterial({ color: '#1F2937', metalness: 0.8, roughness: 0.25 });
    for (const [rx, rz, sx, sz] of [
      [-6.8, 0, 0.6, 24],
      [6.8, 0, 0.6, 24],
      [0, -11.8, 14, 0.6],
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, 1.4, sz), railMat);
      m.position.set(rx, 0.7, rz);
      worldGroup.add(m);
    }

    // Glowing Prism Bumpers
    this.bumpers = [
      { x: -3.2, z: -5.5, r: 1.15 },
      { x: 3.2, z: -5.5, r: 1.15 },
      { x: 0, z: -1.5, r: 1.35 },
    ];
    const bumpMat = new THREE.MeshStandardMaterial({
      color: studio.accentHex,
      emissive: new THREE.Color(studio.accentHex),
      emissiveIntensity: 1.45,
      metalness: 0.6,
    });
    for (const b of this.bumpers) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(b.r, b.r * 1.08, 0.9, 18), bumpMat);
      m.position.set(b.x, 0.45, b.z);
      worldGroup.add(m);
    }

    // Dual Machined Flippers
    const flipMat = new THREE.MeshPhysicalMaterial({ color: '#FACC15', metalness: 0.78, roughness: 0.2, clearcoat: 0.7 });
    const lBar = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.6, 0.55), flipMat);
    lBar.position.x = 1.9;
    this.leftFlipper.add(lBar);
    this.leftFlipper.position.set(-4.6, 0.35, 8.8);

    const rBar = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.6, 0.55), flipMat);
    rBar.position.x = -1.9;
    this.rightFlipper.add(rBar);
    this.rightFlipper.position.set(4.6, 0.35, 8.8);
    worldGroup.add(this.leftFlipper, this.rightFlipper);

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 20, 20),
      new THREE.MeshPhysicalMaterial({ color: '#E2E8F0', metalness: 0.92, roughness: 0.12, envMapIntensity: 0.8 })
    );
    worldGroup.add(this.ball);

    // PlayCanvas VR Gallery Hall, Luxury Chess Lounge & Crystalline Dragon Centerpiece!
    for (const [id, x, y, z, sz] of [
      ['pc-vr-gallery', 0, -3.2, -4, 48],
      ['pc-chess-board', -12.5, -0.4, 2, 4.4],
      ['dragon', 0, 0.2, -9.2, 4.5],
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

    for (const lx of [-8.2, 8.2]) {
      glbVault
        .spawnNormalizedAsset('iridescence-lamp', { targetSize: 2.2 })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.set(lx, 0, -6);
          worldGroup.add(rig.root);
        })
        .catch(() => {});
    }

    this.resetBall();
  }

  private resetBall(): void {
    this.bx = 4.2;
    this.bz = 6.5;
    this.vx = -4.5 + (Math.random() - 0.5) * 3;
    this.vz = -18.5;
    this.report();
  }

  public startRun(): void {
    this.score = 0;
    this.ballsLeft = 3;
    this.resetBall();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(_config: StudioConfig): void {}

  private report(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: 1,
      health: this.ballsLeft,
      maxHealth: 3,
      metricLabel: 'Balls',
      metricValue: String(this.ballsLeft),
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    this.ctx.camera.position.set(0, 18.5, 16.5);
    this.ctx.camera.lookAt(0, 0, -1.5);

    if (phase !== 'playing') return;

    const lActive = input.leftHeld || input.primaryHeld;
    const rActive = input.rightHeld || input.secondaryHeld;
    this.leftFlipper.rotation.y = damp(this.leftFlipper.rotation.y, lActive ? 0.55 : -0.35, 22, dt);
    this.rightFlipper.rotation.y = damp(this.rightFlipper.rotation.y, rActive ? -0.55 : 0.35, 22, dt);

    // Table gravity downslope (+Z)
    this.vz += 15.5 * dt;
    this.bx += this.vx * dt;
    this.bz += this.vz * dt;

    if (this.bx < -6.0) {
      this.bx = -6.0;
      this.vx = Math.abs(this.vx) * 0.88;
    }
    if (this.bx > 6.0) {
      this.bx = 6.0;
      this.vx = -Math.abs(this.vx) * 0.88;
    }
    if (this.bz < -11.0) {
      this.bz = -11.0;
      this.vz = Math.abs(this.vz) * 0.88;
    }

    for (const b of this.bumpers) {
      const dx = this.bx - b.x;
      const dz = this.bz - b.z;
      const d = Math.hypot(dx, dz);
      if (d < b.r + 0.45) {
        const nx = dx / Math.max(0.01, d);
        const nz = dz / Math.max(0.01, d);
        this.vx = nx * 16;
        this.vz = nz * 16;
        this.score += 250;
        this.ctx.triggerShake(0.2);
        arcadeAudio.playCollect(2);
      }
    }

    // Flipper strike zone
    if (this.bz > 7.4 && this.bz < 9.8) {
      if (this.bx < 0 && this.bx > -5.2 && lActive && this.vz > 0) {
        this.vz = -21;
        this.vx += 4.5;
        this.score += 100;
        arcadeAudio.playJump();
      } else if (this.bx >= 0 && this.bx < 5.2 && rActive && this.vz > 0) {
        this.vz = -21;
        this.vx -= 4.5;
        this.score += 100;
        arcadeAudio.playJump();
      }
    }

    if (this.bz > 12.2) {
      this.ballsLeft -= 1;
      arcadeAudio.playHit();
      if (this.ballsLeft <= 0) {
        this.ctx.finishRun('gameover', Math.round(this.score), 'Pinball Table Clear');
        return;
      }
      this.resetBall();
    }

    this.ball.position.set(this.bx, 0.42, this.bz);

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
 * 7. MONOLITH FORGE — Golden-Hour Architectural Stacker flanked by Crystal Dragon, Nefertiti & Coal Braziers.
 */
export class MonolithForgeThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private disposed = false;
  private slabs: THREE.Mesh[] = [];
  private activeSlab: THREE.Mesh | null = null;
  private slabW = 6.0;
  private slabD = 6.0;
  private lastX = 0;
  private lastZ = 0;
  private level = 0;
  private slideAxis: 'x' | 'z' = 'x';
  private slidePos = 0;
  private slideDir = 1;
  private score = 0;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    this.slabs = [];
    const { worldGroup, studio } = ctx;

    const pbr = pbrLab.getSurfaceBundle('forge-stone', studio.accentHex, [5, 5]);
    const courtyard = new THREE.Mesh(
      new THREE.PlaneGeometry(64, 64),
      new THREE.MeshStandardMaterial({ map: pbr.map, roughnessMap: pbr.roughnessMap, roughness: 0.72 })
    );
    courtyard.rotation.x = -Math.PI / 2;
    courtyard.receiveShadow = true;
    worldGroup.add(courtyard);

    // PlayCanvas Studio Architecture + Temple Forge GLB Landmarks (Pavilion, Portal, Statue, Dragon, Nefertiti, Coal Braziers)
    for (const [id, x, z, sz, rotY] of [
      ['pc-concrete-pavilion', 0, -26, 46, 0],
      ['pc-portal', 0, -16, 9.5, 0],
      ['pc-statue', -16, -2, 6.2, 0.8],
      ['pc-statue', 16, -2, 6.2, -0.8],
      ['dragon', -12, -10, 5.2, 0.6],
      ['nefertiti', 12, -10, 4.4, -0.6],
      ['pot-of-coals', -9, 9, 2.2, 0],
      ['pot-of-coals', 9, 9, 2.2, 0],
      ['lantern', -14, 0, 3.8, 0],
      ['lantern', 14, 0, 3.8, 0],
    ] as const) {
      glbVault
        .spawnNormalizedAsset(id, { targetSize: sz })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.set(x, 0, z);
          rig.root.rotation.y = rotY;
          worldGroup.add(rig.root);
        })
        .catch(() => {});
    }

    this.resetRun();
  }

  private spawnNextSlab(): void {
    this.slideAxis = this.level % 2 === 0 ? 'x' : 'z';
    this.slidePos = -8.5;
    this.slideDir = 1;
    const isGold = this.level % 3 === 0;
    const mat = new THREE.MeshPhysicalMaterial({
      color: isGold ? this.ctx.studio.accentHex : '#1E2533',
      metalness: isGold ? 0.82 : 0.45,
      roughness: isGold ? 0.24 : 0.38,
      clearcoat: 0.6,
      envMapIntensity: 0.72,
    });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(this.slabW, 0.9, this.slabD), mat);
    slab.position.set(
      this.slideAxis === 'x' ? this.slidePos : this.lastX,
      0.45 + this.level * 0.9,
      this.slideAxis === 'z' ? this.slidePos : this.lastZ
    );
    slab.castShadow = true;
    slab.receiveShadow = true;
    this.ctx.worldGroup.add(slab);
    this.activeSlab = slab;
  }

  private resetRun(): void {
    for (const s of this.slabs) this.ctx.worldGroup.remove(s);
    if (this.activeSlab) this.ctx.worldGroup.remove(this.activeSlab);
    this.slabs = [];
    this.slabW = 6.0;
    this.slabD = 6.0;
    this.lastX = 0;
    this.lastZ = 0;
    this.level = 1;
    this.score = 0;

    // Foundation Plinth
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(6.0, 0.9, 6.0),
      new THREE.MeshStandardMaterial({ color: '#1A202D', metalness: 0.5, roughness: 0.4 })
    );
    base.position.set(0, 0.45, 0);
    this.ctx.worldGroup.add(base);
    this.slabs.push(base);

    this.spawnNextSlab();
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
      combo: Math.max(1, this.level),
      health: 3,
      maxHealth: 3,
      metricLabel: 'Floors',
      metricValue: String(this.level),
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    const camY = 9 + this.level * 0.9;
    if (phase === 'title') {
      const a = this.elapsed * 0.35;
      this.ctx.camera.position.set(Math.sin(a) * 16, camY, Math.cos(a) * 16);
      this.ctx.camera.lookAt(0, this.level * 0.9, 0);
      return;
    }
    if (phase !== 'playing' || !this.activeSlab) return;

    const spd = Math.min(18, 8.5 + this.level * 0.45);
    this.slidePos += this.slideDir * spd * dt;
    if (this.slidePos > 8.5) this.slideDir = -1;
    if (this.slidePos < -8.5) this.slideDir = 1;

    if (this.slideAxis === 'x') this.activeSlab.position.x = this.slidePos;
    else this.activeSlab.position.z = this.slidePos;

    if (input.primaryJustPressed || input.pointerTap) {
      const delta = this.slideAxis === 'x' ? this.slidePos - this.lastX : this.slidePos - this.lastZ;
      const limit = this.slideAxis === 'x' ? this.slabW : this.slabD;
      const overlap = limit - Math.abs(delta);
      if (overlap <= 0.35) {
        arcadeAudio.playHit();
        this.ctx.finishRun('gameover', Math.round(this.score), `Monolith Height · ${this.level} Floors`);
        return;
      }
      if (Math.abs(delta) < 0.35) {
        // Perfect lock bonus!
        if (this.slideAxis === 'x') this.activeSlab.position.x = this.lastX;
        else this.activeSlab.position.z = this.lastZ;
        this.score += 400;
        arcadeAudio.playCollect(3);
      } else {
        if (this.slideAxis === 'x') {
          this.slabW = overlap;
          this.lastX = this.lastX + delta / 2;
          this.activeSlab.scale.x = overlap / limit;
          this.activeSlab.position.x = this.lastX;
        } else {
          this.slabD = overlap;
          this.lastZ = this.lastZ + delta / 2;
          this.activeSlab.scale.z = overlap / limit;
          this.activeSlab.position.z = this.lastZ;
        }
        this.score += 180;
        arcadeAudio.playPlaceTower();
      }
      this.slabs.push(this.activeSlab);
      this.level += 1;
      this.spawnNextSlab();
    }

    this.ctx.camera.position.lerp(new THREE.Vector3(14, camY, 14), 1 - Math.exp(-5 * dt));
    this.ctx.camera.lookAt(0, this.level * 0.9, 0);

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
