import * as THREE from 'three';
import type { GamePhase, StudioConfig, UnifiedInputState } from '../../types/game';
import { clamp, createSeededRandom, damp } from '../engineTypes';
import { arcadeAudio } from '../audio';
import { glbVault } from './glbVault';
import { createStudioFloorTexture } from './shaders';
import type { ThreeGameContext, ThreeShowcaseModule } from './openWorldThree';

/* ============================================================================
 * 1. FPS TACTICAL ARENA (THREE.JS + REAL RIGGED SOLDIER.GLB SKELETAL BOTS)
 * ==========================================================================*/

interface SoldierBot {
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  x: number;
  z: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  fireCooldown: number;
  hitFlash: number;
  alive: boolean;
}

interface EnergyBolt {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  fromPlayer: boolean;
}

export class FpsArenaThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private bots: SoldierBot[] = [];
  private bolts: EnergyBolt[] = [];
  private rifleGroup = new THREE.Group();
  private muzzleLight: THREE.PointLight | null = null;
  private muzzleFlash: THREE.Mesh | null = null;
  private rng = createSeededRandom(31);
  private disposed = false;

  private px = 0;
  private pz = 14;
  private yaw = 0;
  private pitch = 0;
  private hp = 100;
  private ammo = 30;
  private reloadTimer = 0;
  private fireCooldown = 0;
  private recoilKick = 0;
  private wave = 1;
  private kills = 0;
  private score = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldGroup, studio, camera } = ctx;
    this.rng = createSeededRandom(ctx.template.params.seed);
    this.speedMult = studio.speedScale;

    // 1. Obsidian Tactical Compound Floor & Cover Architecture
    const floorTex = createStudioFloorTexture(studio.accentHex);
    floorTex.repeat.set(12, 12);
    const floorMat = new THREE.MeshPhysicalMaterial({
      map: floorTex,
      color: '#1A2230',
      metalness: 0.45,
      roughness: 0.36,
      clearcoat: 0.4,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(54, 54), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    worldGroup.add(floor);

    const wallMat = new THREE.MeshPhysicalMaterial({
      color: '#1E2738',
      metalness: 0.72,
      roughness: 0.28,
      clearcoat: 0.55,
    });
    const trimGlowMat = new THREE.MeshStandardMaterial({
      color: studio.accentHex,
      emissive: new THREE.Color(studio.accentHex),
      emissiveIntensity: 1.35,
      roughness: 0.25,
    });

    // Perimeter bunker walls
    const wallSpecs: [number, number, number, number, number, number][] = [
      [0, 3, -26, 54, 6, 1.5],
      [0, 3, 26, 54, 6, 1.5],
      [-26, 3, 0, 1.5, 6, 54],
      [26, 3, 0, 1.5, 6, 54],
    ];
    for (const [x, y, z, w, h, d] of wallSpecs) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      m.position.set(x, y, z);
      m.receiveShadow = true;
      worldGroup.add(m);
    }

    // Tactical cover monoliths with calibrated trim & real GLB bunker props
    const covers: [number, number, number, number][] = [
      [-9, -6, 4.2, 2.2],
      [9, -6, 4.2, 2.2],
      [0, -13, 6.0, 2.0],
      [-11, 6, 3.6, 2.8],
      [11, 6, 3.6, 2.8],
    ];
    for (const [cx, cz, cw, cd] of covers) {
      const block = new THREE.Mesh(new THREE.BoxGeometry(cw, 2.4, cd), wallMat);
      block.position.set(cx, 1.2, cz);
      block.castShadow = true;
      block.receiveShadow = true;
      worldGroup.add(block);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.08, 0.1, cd + 0.08), trimGlowMat);
      trim.position.set(cx, 2.38, cz);
      worldGroup.add(trim);
    }

    // Real GLB industrial bunker lamps and supply truck centerpiece at far compound
    const lampSpots: [number, number, number][] = [
      [-14, 5.2, -14],
      [14, 5.2, -14],
      [-14, 5.2, 10],
      [14, 5.2, 10],
    ];
    for (const [lx, ly, lz] of lampSpots) {
      glbVault
        .spawnNormalizedAsset('barn-lamp', 1.4, { position: [lx, ly, lz] })
        .then(({ root }) => {
          if (!this.disposed) worldGroup.add(root);
        })
        .catch(() => {});
    }
    glbVault
      .spawnNormalizedAsset('milk-truck', 5.2, { position: [-18, 0, -18], rotationY: 0.7 })
      .then(({ root }) => {
        if (!this.disposed) worldGroup.add(root);
      })
      .catch(() => {});
    glbVault
      .spawnNormalizedAsset('helmet', 1.1, { position: [0, 2.42, -13] })
      .then(({ root }) => {
        if (!this.disposed) worldGroup.add(root);
      })
      .catch(() => {});

    // 2. Sculpted Metallic First-Person Tactical Carbine attached to Camera
    const gunMat = new THREE.MeshPhysicalMaterial({
      color: '#191F2C',
      metalness: 0.9,
      roughness: 0.22,
      clearcoat: 0.85,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.62), gunMat);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.42, 12), gunMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, -0.45);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.34), trimGlowMat);
    rail.position.set(0, 0.085, -0.05);
    this.rifleGroup.add(body, barrel, rail);

    const flashMat = new THREE.MeshBasicMaterial({
      color: '#FDE68A',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
    });
    this.muzzleFlash = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), flashMat);
    this.muzzleFlash.position.set(0, 0.03, -0.68);
    this.rifleGroup.add(this.muzzleFlash);

    this.muzzleLight = new THREE.PointLight(studio.accentHex, 0, 14);
    this.muzzleLight.position.set(0, 0.08, -0.75);
    this.rifleGroup.add(this.muzzleLight);

    this.rifleGroup.position.set(0.28, -0.24, -0.48);
    camera.add(this.rifleGroup);
    if (!ctx.scene.children.includes(camera)) {
      ctx.scene.add(camera);
    }

    this.spawnWave(1);
    this.report();
  }

  private spawnWave(waveNum: number): void {
    // Clear previous bots
    for (const b of this.bots) {
      b.mixer?.stopAllAction();
      this.ctx.worldGroup.remove(b.root);
    }
    this.bots = [];
    const count = clamp(3 + waveNum, 4, 7);

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 1.4 - Math.PI * 0.7;
      const rad = 14 + (i % 2) * 5;
      const bx = Math.sin(ang) * rad;
      const bz = -Math.cos(ang) * rad - 2;
      const root = new THREE.Group();
      root.position.set(bx, 0, bz);
      this.ctx.worldGroup.add(root);

      const bot: SoldierBot = {
        root,
        mixer: null,
        x: bx,
        z: bz,
        vx: (i % 2 === 0 ? 1 : -1) * 2.8,
        vz: 0,
        hp: 3 + Math.floor(waveNum * 0.5),
        maxHp: 3 + Math.floor(waveNum * 0.5),
        fireCooldown: 1.4 + this.rng() * 1.6,
        hitFlash: 0,
        alive: true,
      };
      this.bots.push(bot);

      const botModelId = i % 3 === 0 ? 'soldier' : i % 3 === 1 ? 'xbot' : 'brainstem';
      glbVault
        .spawnNormalizedAsset(botModelId, 2.15)
        .then(({ root: modelRoot, mixer, animations }) => {
          if (this.disposed || !bot.alive) return;
          root.add(modelRoot);
          if (mixer && animations.length > 0) {
            const runClip =
              animations.find((a) => /run|walk/i.test(a.name)) ?? animations[0];
            mixer.stopAllAction();
            mixer.clipAction(runClip).play();
            bot.mixer = mixer;
          }
        })
        .catch(() => {});
    }
  }

  public startRun(): void {
    this.px = 0;
    this.pz = 14;
    this.yaw = 0;
    this.pitch = 0;
    this.hp = 100;
    this.ammo = 30;
    this.reloadTimer = 0;
    this.wave = 1;
    this.kills = 0;
    this.score = 0;
    this.spawnWave(1);
    arcadeAudio.playPlaceTower();
    this.report();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
  }

  private fireBolt(origin: THREE.Vector3, dir: THREE.Vector3, fromPlayer: boolean): void {
    const color = fromPlayer ? this.ctx.studio.accentHex : '#F43F5E';
    const mat = new THREE.MeshBasicMaterial({ color });
    const geo = new THREE.SphereGeometry(fromPlayer ? 0.12 : 0.18, 8, 8);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    this.ctx.worldGroup.add(mesh);
    this.bolts.push({
      mesh,
      pos: origin.clone(),
      vel: dir.clone().multiplyScalar(fromPlayer ? 78 : 26),
      life: 1.4,
      fromPlayer,
    });
  }

  private report(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: Math.max(1, this.wave),
      health: Math.ceil((this.hp / 100) * 5),
      maxHealth: 5,
      metricLabel: `Wave ${this.wave}`,
      metricValue: `${this.kills} KO`,
      secondaryLabel: 'Ammo',
      secondaryValue: this.reloadTimer > 0 ? 'Reloading' : `${this.ammo}/30`,
      showCrosshair: true,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    for (const b of this.bots) {
      b.mixer?.update(dt);
    }

    if (phase === 'title') {
      this.rifleGroup.visible = false;
      const a = this.elapsed * 0.28;
      this.ctx.camera.position.set(Math.sin(a) * 19, 6.2, Math.cos(a) * 19);
      this.ctx.camera.lookAt(0, 1.4, -4);
      return;
    }

    this.rifleGroup.visible = true;
    if (phase !== 'playing') return;

    // Player movement + yaw aiming
    this.yaw -= input.aimX * 2.2 * dt;
    if (Math.abs(input.aimX) < 0.02) {
      this.yaw -= input.moveX * 0.65 * dt;
    }
    this.pitch = clamp(this.pitch - input.aimY * 1.4 * dt, -0.35, 0.35);

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    const moveSpeed = 10.5 * this.speedMult;
    this.px = clamp(this.px + (fwdX * input.moveY + rightX * input.moveX) * moveSpeed * dt, -22, 22);
    this.pz = clamp(this.pz + (fwdZ * input.moveY + rightZ * input.moveX) * moveSpeed * dt, -22, 22);

    this.ctx.camera.position.set(this.px, 1.72, this.pz);
    this.ctx.camera.rotation.order = 'YXZ';
    this.ctx.camera.rotation.y = this.yaw;
    this.ctx.camera.rotation.x = this.pitch;

    // Reloading & Firing
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) this.ammo = 30;
    }
    if (input.secondaryJustPressed && this.ammo < 30 && this.reloadTimer <= 0) {
      this.reloadTimer = 1.05;
    }

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if ((input.primaryHeld || input.pointerTap) && this.fireCooldown <= 0 && this.reloadTimer <= 0) {
      this.fireCooldown = 0.14;
      this.ammo -= 1;
      if (this.ammo <= 0) this.reloadTimer = 1.1;
      this.recoilKick = 0.085;
      if (this.muzzleLight) this.muzzleLight.intensity = 10;
      if (this.muzzleFlash) (this.muzzleFlash.material as THREE.MeshBasicMaterial).opacity = 0.92;

      const aimDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.ctx.camera.quaternion).normalize();
      const origin = this.ctx.camera.position.clone().addScaledVector(aimDir, 1.1);
      origin.y -= 0.12;
      this.fireBolt(origin, aimDir, true);
      arcadeAudio.playShoot();
    }

    // Decay rifle recoil & muzzle flash
    this.recoilKick = damp(this.recoilKick, 0, 16, dt);
    const bob = Math.sin(this.elapsed * 8) * Math.hypot(input.moveX, input.moveY) * 0.014;
    this.rifleGroup.position.set(0.28, -0.24 + bob, -0.48 + this.recoilKick);
    if (this.muzzleLight) this.muzzleLight.intensity = damp(this.muzzleLight.intensity, 0, 26, dt);
    if (this.muzzleFlash) {
      const m = this.muzzleFlash.material as THREE.MeshBasicMaterial;
      m.opacity = damp(m.opacity, 0, 28, dt);
    }

    // Update Soldier Bots
    let aliveCount = 0;
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      aliveCount += 1;

      const dx = this.px - bot.x;
      const dz = this.pz - bot.z;
      const dist = Math.max(0.1, Math.hypot(dx, dz));
      bot.root.rotation.y = Math.atan2(-dx, -dz);

      // Strafe and advance tactically toward player
      const chase = dist > 9 ? 2.4 : -1.2;
      bot.x = clamp(bot.x + ((dx / dist) * chase + bot.vx) * dt, -22, 22);
      bot.z = clamp(bot.z + ((dz / dist) * chase + bot.vz) * dt, -22, 22);
      if (Math.abs(bot.x) > 20) bot.vx *= -1;
      bot.root.position.set(bot.x, 0, bot.z);

      bot.fireCooldown -= dt;
      if (bot.fireCooldown <= 0 && dist < 34) {
        bot.fireCooldown = clamp(2.1 - this.wave * 0.12, 0.85, 2.2) + this.rng() * 0.7;
        const origin = new THREE.Vector3(bot.x, 1.45, bot.z);
        const dir = new THREE.Vector3(dx, 0.1, dz).normalize();
        this.fireBolt(origin, dir, false);
      }
    }

    if (aliveCount === 0) {
      this.wave += 1;
      this.score += 600;
      this.hp = Math.min(100, this.hp + 25);
      this.spawnWave(this.wave);
      arcadeAudio.playVictory();
    }

    // Update Bolts & Hit Detection
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const bolt = this.bolts[i];
      bolt.life -= dt;
      bolt.pos.addScaledVector(bolt.vel, dt);
      bolt.mesh.position.copy(bolt.pos);

      let remove = bolt.life <= 0;
      if (!remove && bolt.fromPlayer) {
        for (const bot of this.bots) {
          if (!bot.alive) continue;
          const distXZ = Math.hypot(bolt.pos.x - bot.x, bolt.pos.z - bot.z);
          if (distXZ < 1.05 && bolt.pos.y > 0.1 && bolt.pos.y < 2.35) {
            bot.hp -= 1;
            this.score += 80;
            remove = true;
            if (bot.hp <= 0) {
              bot.alive = false;
              bot.root.visible = false;
              this.kills += 1;
              this.score += 300;
              arcadeAudio.playCollect(this.kills);
            } else {
              arcadeAudio.playHit();
            }
            break;
          }
        }
      } else if (!remove && !bolt.fromPlayer) {
        const dPlayer = Math.hypot(bolt.pos.x - this.px, bolt.pos.z - this.pz);
        if (dPlayer < 0.95) {
          this.hp -= 12;
          this.ctx.triggerShake(0.45);
          arcadeAudio.playHit();
          remove = true;
          if (this.hp <= 0) {
            this.ctx.finishRun('gameover', Math.round(this.score), `Wave ${this.wave} · ${this.kills} Eliminations`);
            return;
          }
        }
      }

      if (remove) {
        this.ctx.worldGroup.remove(bolt.mesh);
        this.bolts.splice(i, 1);
      }
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.ctx.camera.remove(this.rifleGroup);
    for (const b of this.bots) {
      b.mixer?.stopAllAction();
    }
    this.bots = [];
    this.bolts = [];
  }
}

/* ============================================================================
 * 2. UFC CHAMPIONSHIP OCTAGON (THREE.JS + TWO RIGGED ROBOTEXPRESSIVE FIGHTERS)
 * ==========================================================================*/

interface RiggedFighter {
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  clips: Record<string, THREE.AnimationAction>;
  currentAnim: string;
  x: number;
  z: number;
  hp: number;
  stamina: number;
  attackTimer: number;
  blocking: boolean;
}

export class UfcOctagonThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private player!: RiggedFighter;
  private opponent!: RiggedFighter;
  private rng = createSeededRandom(55);
  private disposed = false;

  private score = 0;
  private combo = 1;
  private round = 1;
  private timeLeft = 90;
  private aiCooldown = 1.0;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;

  private playAnim(fighter: RiggedFighter, name: string, once = false): void {
    const action = fighter.clips[name] ?? fighter.clips['Idle'];
    if (!action) return;
    if (fighter.currentAnim === name && !once) return;
    const prev = fighter.clips[fighter.currentAnim];
    prev?.fadeOut(0.15);
    action.reset();
    if (once) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = false;
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity);
    }
    action.fadeIn(0.15).play();
    fighter.currentAnim = name;
  }

  private buildFighter(
    x: number,
    z: number,
    tintHex: string,
    facingYaw: number
  ): RiggedFighter {
    const root = new THREE.Group();
    root.position.set(x, 0.35, z);
    root.rotation.y = facingYaw;
    this.ctx.worldGroup.add(root);

    const fighter: RiggedFighter = {
      root,
      mixer: null,
      clips: {},
      currentAnim: 'Idle',
      x,
      z,
      hp: 100,
      stamina: 100,
      attackTimer: 0,
      blocking: false,
    };

    glbVault
      .cloneModel('robot')
      .then(({ scene, animations }) => {
        if (this.disposed) return;
        scene.scale.setScalar(0.62);
        const accentColor = new THREE.Color(tintHex);
        scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            if (/main|chest|head|arm|shoulder/i.test(mesh.name)) {
              mesh.material = new THREE.MeshPhysicalMaterial({
                color: accentColor,
                metalness: 0.72,
                roughness: 0.24,
                clearcoat: 0.9,
              });
            }
          }
        });
        root.add(scene);

        if (animations.length > 0) {
          const mixer = new THREE.AnimationMixer(scene);
          fighter.mixer = mixer;
          for (const clip of animations) {
            fighter.clips[clip.name] = mixer.clipAction(clip);
          }
          this.playAnim(fighter, 'Idle');
        }
      })
      .catch(() => {});

    return fighter;
  }

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldGroup, studio } = ctx;
    this.rng = createSeededRandom(ctx.template.params.seed);
    this.speedMult = studio.speedScale;

    // 1. Octagon Cage Canvas Deck, Steel Corner Posts & Overhead Broadcast Flood Rig
    const deckMat = new THREE.MeshPhysicalMaterial({
      color: '#1A202D',
      roughness: 0.55,
      metalness: 0.22,
      clearcoat: 0.3,
    });
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 8.2, 0.7, 8), deckMat);
    deck.receiveShadow = true;
    worldGroup.add(deck);

    const accentMat = new THREE.MeshStandardMaterial({
      color: studio.accentHex,
      emissive: new THREE.Color(studio.accentHex),
      emissiveIntensity: 1.35,
      roughness: 0.24,
    });
    const ringLogo = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.08, 12, 48), accentMat);
    ringLogo.rotation.x = Math.PI / 2;
    ringLogo.position.y = 0.36;
    worldGroup.add(ringLogo);

    const steelMat = new THREE.MeshPhysicalMaterial({
      color: '#CBD5E1',
      metalness: 0.85,
      roughness: 0.24,
    });
    const fenceMat = new THREE.MeshStandardMaterial({
      color: '#64748B',
      transparent: true,
      opacity: 0.22,
      wireframe: true,
    });

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(a) * 7.2;
      const pz = Math.sin(a) * 7.2;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 2.5, 12), steelMat);
      post.position.set(px, 1.55, pz);
      worldGroup.add(post);

      const nextA = ((i + 1) / 8) * Math.PI * 2 + Math.PI / 8;
      const nx = Math.cos(nextA) * 7.2;
      const nz = Math.sin(nextA) * 7.2;
      const mx = (px + nx) * 0.5;
      const mz = (pz + nz) * 0.5;
      const segLen = Math.hypot(nx - px, nz - pz);
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(segLen, 2.0, 10, 5), fenceMat);
      panel.position.set(mx, 1.4, mz);
      panel.lookAt(0, 1.4, 0);
      worldGroup.add(panel);
    }

    // Overhead Arena Lighting Truss + Real GLB Barn Lamps & Ringside Hydration/Coach Props
    const truss = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.16, 10, 8), steelMat);
    truss.rotation.x = Math.PI / 2;
    truss.position.y = 6.8;
    worldGroup.add(truss);

    for (let l = 0; l < 4; l++) {
      const a = (l / 4) * Math.PI * 2 + Math.PI / 4;
      glbVault
        .spawnNormalizedAsset('barn-lamp', 1.25, {
          position: [Math.cos(a) * 5.8, 5.9, Math.sin(a) * 5.8],
        })
        .then(({ root }) => {
          if (!this.disposed) worldGroup.add(root);
        })
        .catch(() => {});
    }
    for (const side of [-1, 1]) {
      glbVault
        .spawnNormalizedAsset('water-bottle', 0.45, {
          position: [side * 5.8, 0.36, 1.2],
        })
        .then(({ root }) => {
          if (!this.disposed) worldGroup.add(root);
        })
        .catch(() => {});
      glbVault
        .spawnNormalizedAsset('sheen-chair', 1.05, {
          position: [side * 8.4, 0, 0],
          rotationY: side > 0 ? -Math.PI / 2 : Math.PI / 2,
        })
        .then(({ root }) => {
          if (!this.disposed) worldGroup.add(root);
        })
        .catch(() => {});
      glbVault
        .spawnNormalizedAsset(side < 0 ? 'rigged-figure' : 'rigged-simple', 1.85, {
          position: [side * 8.6, 0, -2.4],
          rotationY: side > 0 ? -Math.PI / 2 : Math.PI / 2,
        })
        .then(({ root }) => {
          if (!this.disposed) worldGroup.add(root);
        })
        .catch(() => {});
    }
    glbVault
      .spawnNormalizedAsset('kira', 1.85, { position: [0, 0, -9.2], rotationY: 0 })
      .then(({ root }) => {
        if (!this.disposed) worldGroup.add(root);
      })
      .catch(() => {});
    glbVault
      .spawnNormalizedAsset('royal-chair', 1.35, { position: [2.4, 0, -9.4] })
      .then(({ root }) => {
        if (!this.disposed) worldGroup.add(root);
      })
      .catch(() => {});
    glbVault
      .spawnNormalizedAsset('punctual-lamp', 1.65, { position: [-2.4, 0, -9.4] })
      .then(({ root }) => {
        if (!this.disposed) worldGroup.add(root);
      })
      .catch(() => {});

    // 2. Two Real Rigged Skeletal Fighters
    this.player = this.buildFighter(-2.4, 0, studio.accentHex, Math.PI / 2);
    this.opponent = this.buildFighter(2.4, 0, '#E11D48', -Math.PI / 2);
    this.report();
  }

  public startRun(): void {
    this.player.x = -2.4;
    this.player.z = 0;
    this.player.hp = 100;
    this.player.stamina = 100;
    this.opponent.x = 2.4;
    this.opponent.z = 0;
    this.opponent.hp = 100;
    this.score = 0;
    this.combo = 1;
    this.round = 1;
    this.timeLeft = 90;
    this.playAnim(this.player, 'Idle');
    this.playAnim(this.opponent, 'Idle');
    arcadeAudio.playPlaceTower();
    this.report();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
  }

  private report(): void {
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: Math.ceil((this.player.hp / 100) * 5),
      maxHealth: 5,
      metricLabel: `Round ${this.round}`,
      metricValue: `Rival ${Math.max(0, Math.round(this.opponent.hp))}%`,
      secondaryLabel: 'Stamina',
      secondaryValue: `${Math.round(this.player.stamina)}%`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    this.player.mixer?.update(dt);
    this.opponent.mixer?.update(dt);

    if (phase === 'title') {
      const a = this.elapsed * 0.35;
      this.ctx.camera.position.set(Math.sin(a) * 11.5, 4.2, Math.cos(a) * 11.5);
      this.ctx.camera.lookAt(0, 1.8, 0);
      return;
    }

    if (phase !== 'playing') return;

    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      const won = this.player.hp >= this.opponent.hp;
      this.ctx.finishRun(won ? 'victory' : 'gameover', Math.round(this.score), won ? 'Decision Victory' : 'Time Expired');
      return;
    }

    // Player fighter locomotion & skeletal combat
    this.player.stamina = Math.min(100, this.player.stamina + 18 * dt);
    this.player.blocking = input.secondaryHeld;
    this.player.attackTimer = Math.max(0, this.player.attackTimer - dt);

    const moveSpeed = (this.player.blocking ? 2.6 : 5.4) * this.speedMult;
    this.player.x += input.moveX * moveSpeed * dt;
    this.player.z -= input.moveY * moveSpeed * dt;
    const pDist = Math.hypot(this.player.x, this.player.z);
    if (pDist > 5.8) {
      this.player.x = (this.player.x / pDist) * 5.8;
      this.player.z = (this.player.z / pDist) * 5.8;
    }

    const dx = this.opponent.x - this.player.x;
    const dz = this.opponent.z - this.player.z;
    const dist = Math.max(0.1, Math.hypot(dx, dz));
    this.player.root.rotation.y = Math.atan2(dx, dz);
    this.opponent.root.rotation.y = Math.atan2(-dx, -dz);

    if (input.primaryJustPressed && this.player.attackTimer <= 0 && this.player.stamina >= 14) {
      this.player.attackTimer = 0.42;
      this.player.stamina -= 14;
      this.playAnim(this.player, 'Punch', true);
      arcadeAudio.playShoot();

      if (dist < 3.1) {
        const dmg = 14 + Math.min(10, this.combo * 2);
        this.opponent.hp -= dmg;
        this.combo = Math.min(10, this.combo + 1);
        this.score += 180 * this.combo;
        this.ctx.triggerShake(0.32);
        arcadeAudio.playCollect(this.combo);
        // Knockback rival slightly
        this.opponent.x += (dx / dist) * 0.55;
        this.opponent.z += (dz / dist) * 0.55;

        if (this.opponent.hp <= 0) {
          this.playAnim(this.opponent, 'Death', true);
          this.playAnim(this.player, 'Wave', true);
          this.score += 1200;
          this.ctx.finishRun('victory', Math.round(this.score), `Round ${this.round} Knockout!`);
          return;
        }
      }
    } else if (this.player.attackTimer <= 0) {
      const moving = Math.hypot(input.moveX, input.moveY) > 0.15;
      this.playAnim(this.player, moving ? 'Running' : 'Idle');
    }

    // Rival Fighter AI
    this.opponent.attackTimer = Math.max(0, this.opponent.attackTimer - dt);
    this.aiCooldown -= dt;
    if (dist > 2.4) {
      this.opponent.x -= (dx / dist) * 3.6 * dt;
      this.opponent.z -= (dz / dist) * 3.6 * dt;
      if (this.opponent.attackTimer <= 0) this.playAnim(this.opponent, 'Running');
    } else if (this.aiCooldown <= 0) {
      this.aiCooldown = 1.05 + this.rng() * 0.75;
      this.opponent.attackTimer = 0.48;
      this.playAnim(this.opponent, 'Punch', true);
      if (dist < 2.95) {
        const dmg = this.player.blocking ? 4 : 13;
        this.player.hp -= dmg;
        if (!this.player.blocking) this.combo = 1;
        this.ctx.triggerShake(this.player.blocking ? 0.14 : 0.4);
        arcadeAudio.playHit();
        if (this.player.hp <= 0) {
          this.playAnim(this.player, 'Death', true);
          this.ctx.finishRun('gameover', Math.round(this.score), 'Knocked Out in Octagon');
          return;
        }
      }
    } else if (this.opponent.attackTimer <= 0) {
      this.playAnim(this.opponent, 'Idle');
    }

    this.player.root.position.set(this.player.x, 0.35, this.player.z);
    this.opponent.root.position.set(this.opponent.x, 0.35, this.opponent.z);

    // Dynamic ringside broadcast camera framing both fighters
    const midX = (this.player.x + this.opponent.x) * 0.5;
    const midZ = (this.player.z + this.opponent.z) * 0.5;
    const targetCam = new THREE.Vector3(midX, 3.9, midZ + 9.4);
    this.ctx.camera.position.lerp(targetCam, 1 - Math.exp(-5.5 * dt));
    this.ctx.camera.lookAt(midX, 1.85, midZ);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.player?.mixer?.stopAllAction();
    this.opponent?.mixer?.stopAllAction();
  }
}
