import * as THREE from 'three';
import type { GamePhase, GameTemplate, HudSnapshot, StudioConfig, UnifiedInputState } from '../../types/game';
import { clamp, createSeededRandom, damp } from '../engineTypes';
import { arcadeAudio } from '../audio';
import { glbVault, type RealCarRig } from './glbVault';
import { createAsphaltTextures, createGerstnerOcean } from './shaders';

export interface ThreeGameContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  worldGroup: THREE.Group;
  template: GameTemplate;
  studio: StudioConfig;
  isSoftwareGl: boolean;
  triggerShake: (intensity: number) => void;
  reportHud: (partial: Partial<HudSnapshot>) => void;
  finishRun: (outcome: 'gameover' | 'victory', finalScore: number, bannerText?: string) => void;
}

export interface ThreeShowcaseModule {
  mount(ctx: ThreeGameContext): void;
  startRun(): void;
  update(dt: number, input: UnifiedInputState, phase: GamePhase): void;
  applyStudio(config: StudioConfig): void;
  dispose(): void;
}

interface SpeedGate {
  group: THREE.Group;
  ring: THREE.Mesh;
  x: number;
  z: number;
  yaw: number;
  collected: boolean;
}

interface JumpRamp {
  x: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
}

/**
 * Flagship Real-Car Open World Archipelago (Three.js WebGL2 PBR + GLSL Gerstner Ocean + Real Ferrari 458 GLB).
 */
export class OpenWorldThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private carRig: RealCarRig | null = null;
  private carContainer = new THREE.Group();
  private oceanUniforms: Record<string, THREE.IUniform> | null = null;
  private gates: SpeedGate[] = [];
  private ramps: JumpRamp[] = [];
  private beaconRotors: THREE.Object3D[] = [];
  private rng = createSeededRandom(7);
  private disposed = false;

  // Vehicle physics state
  private px = 0;
  private py = 0.05;
  private pz = 42;
  private vy = 0;
  private yaw = 0;
  private speed = 0;
  private steerAngle = 0;
  private nitro = 100;
  private score = 0;
  private gatesCleared = 0;
  private timeLeft = 90;
  private elapsed = 0;
  private hudTimer = 0;
  private speedMult = 1;
  private camMode: StudioConfig['cameraMode'] = 'standard';

  private camPos = new THREE.Vector3(0, 5, 52);
  private camLook = new THREE.Vector3(0, 1.2, 42);
  private headlights: THREE.SpotLight | null = null;

  private terrainHeight(x: number, z: number): number {
    const r = Math.hypot(x, z);
    // Flat smooth coastal boulevard ring around radius 42m
    const ringDist = Math.abs(r - 42);
    const roadFlat = Math.exp(-(ringDist * ringDist) / 95);
    const islandDrop = r > 74 ? -Math.min(5.5, (r - 74) * 0.24) : 0;
    const hills =
      (Math.sin(x * 0.045) * Math.cos(z * 0.045) * 3.8 +
        Math.sin((x + z) * 0.025) * 2.2) *
      (1 - roadFlat) *
      clamp(1 - r / 78, 0, 1);
    const centerPlaza = r < 18 ? (1 - r / 18) * 1.15 : 0;
    return Math.max(-4.5, hills + centerPlaza + islandDrop);
  }

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldGroup, template, studio, isSoftwareGl } = ctx;
    this.rng = createSeededRandom(template.params.seed);
    this.speedMult = studio.speedScale;
    this.camMode = studio.cameraMode;

    // 1. Custom WebGL2 GLSL Gerstner Wave Fresnel Ocean
    const ocean = createGerstnerOcean(
      460,
      isSoftwareGl ? 36 : 96,
      '#041B2D',
      template.palette.secondary || '#0EA5E9',
      '#FFE8C2'
    );
    ocean.mesh.position.y = -1.65;
    worldGroup.add(ocean.mesh);
    this.oceanUniforms = ocean.uniforms;

    // 2. Sculpted Vertex-Colored Archipelago Island Terrain
    const terrainGeo = new THREE.PlaneGeometry(184, 184, isSoftwareGl ? 48 : 88, isSoftwareGl ? 48 : 88);
    terrainGeo.rotateX(-Math.PI / 2);
    const pos = terrainGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cSand = new THREE.Color('#C8B48A');
    const cGrass = new THREE.Color(template.palette.ground || '#1F3A32');
    const cRock = new THREE.Color('#2D3646');
    const tmpCol = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = this.terrainHeight(x, z);
      pos.setY(i, y);

      if (y < 0.05) {
        tmpCol.copy(cSand).lerp(cRock, clamp(-y * 0.35, 0, 0.7));
      } else if (y > 2.3) {
        tmpCol.copy(cGrass).lerp(cRock, clamp((y - 2.3) * 0.35, 0, 0.85));
      } else {
        tmpCol.copy(cGrass);
      }
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.08,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    worldGroup.add(terrainMesh);

    // 3. Glossy Wet-Asphalt Coastal Boulevard Ring (42m radius, 12m wide)
    const asphalt = createAsphaltTextures(studio.accentHex);
    asphalt.map.repeat.set(1, 24);
    asphalt.roughnessMap.repeat.set(1, 24);
    asphalt.bumpMap.repeat.set(1, 24);

    const ringGeo = new THREE.RingGeometry(36.2, 47.8, 96, 1);
    ringGeo.rotateX(-Math.PI / 2);
    // Remap RingGeometry UVs to radial + tangential so dashed highway markings curve seamlessly around the ring!
    const rPos = ringGeo.attributes.position;
    const rUv = ringGeo.attributes.uv;
    for (let i = 0; i < rPos.count; i++) {
      const x = rPos.getX(i);
      const z = rPos.getZ(i);
      const rad = Math.hypot(x, z);
      const ang = Math.atan2(z, x);
      const u = (rad - 36.2) / (47.8 - 36.2);
      const v = (ang / (Math.PI * 2)) * 22;
      rUv.setXY(i, u, v);
    }
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphalt.map,
      roughnessMap: asphalt.roughnessMap,
      bumpMap: asphalt.bumpMap,
      bumpScale: 0.08,
      roughness: 0.52,
      metalness: 0.25,
    });
    const roadMesh = new THREE.Mesh(ringGeo, roadMat);
    roadMesh.position.y = 0.06;
    roadMesh.receiveShadow = true;
    worldGroup.add(roadMesh);

    // Inner cross-island boulevard spur
    const spurGeo = new THREE.PlaneGeometry(10.5, 78);
    spurGeo.rotateX(-Math.PI / 2);
    const spurMesh = new THREE.Mesh(spurGeo, roadMat);
    spurMesh.position.y = 0.055;
    spurMesh.receiveShadow = true;
    worldGroup.add(spurMesh);

    // 4. Architectural Central Obsidian Observatory & Lighthouse Landmark
    const towerMat = new THREE.MeshPhysicalMaterial({
      color: '#19202D',
      metalness: 0.82,
      roughness: 0.24,
      clearcoat: 0.85,
    });
    const accentGlowMat = new THREE.MeshStandardMaterial({
      color: studio.accentHex,
      emissive: new THREE.Color(studio.accentHex),
      emissiveIntensity: 1.55,
      roughness: 0.22,
    });

    const spireGroup = new THREE.Group();
    const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 10.2, 2.2, 32), towerMat);
    basePlinth.position.y = 1.1;
    basePlinth.castShadow = true;
    basePlinth.receiveShadow = true;
    spireGroup.add(basePlinth);

    const spireShaft = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 3.8, 22, 24), towerMat);
    spireShaft.position.y = 12;
    spireShaft.castShadow = true;
    spireGroup.add(spireShaft);

    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.22, 16, 48), accentGlowMat);
    haloRing.position.y = 19.5;
    haloRing.rotation.x = Math.PI / 2.4;
    spireGroup.add(haloRing);
    this.beaconRotors.push(haloRing);

    const haloRing2 = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.16, 16, 48), accentGlowMat);
    haloRing2.position.y = 19.5;
    haloRing2.rotation.y = Math.PI / 3;
    spireGroup.add(haloRing2);
    this.beaconRotors.push(haloRing2);

    worldGroup.add(spireGroup);

    // 5. Sleek Coastal Lamp Arches & Sculpted Pines around the island
    const poleMat = new THREE.MeshStandardMaterial({ color: '#273040', metalness: 0.85, roughness: 0.28 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: '#FFFBEB',
      emissive: new THREE.Color(studio.accentHex),
      emissiveIntensity: 1.45,
    });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rx = Math.cos(a) * 49.5;
      const rz = Math.sin(a) * 49.5;
      const arch = new THREE.Group();
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 6.2, 12), poleMat);
      post.position.y = 3.1;
      arch.add(post);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 3.2, 10), poleMat);
      arm.rotation.z = Math.PI / 2;
      arm.position.set(-1.4, 6.0, 0);
      arch.add(arm);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 12), lampMat);
      bulb.position.set(-2.8, 5.85, 0);
      arch.add(bulb);
      arch.position.set(rx, 0, rz);
      arch.rotation.y = -a;
      worldGroup.add(arch);
    }

    // Botanical sculpted trees outside the coastal boulevard
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4A3426', roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#1E563B', roughness: 0.72 });
    for (let i = 0; i < 28; i++) {
      const a = this.rng() * Math.PI * 2;
      const rad = i % 3 === 0 ? 18 + this.rng() * 14 : 53 + this.rng() * 17;
      const tx = Math.cos(a) * rad;
      const tz = Math.sin(a) * rad;
      const ty = this.terrainHeight(tx, tz);
      if (ty < 0.1 || Math.abs(tx) < 7.5) continue;
      const s = 0.85 + this.rng() * 0.75;
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.36 * s, 2.2 * s, 8), trunkMat);
      trunk.position.y = 1.1 * s;
      tree.add(trunk);
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.7 * s, 2.8 * s, 10), leafMat);
      c1.position.y = 2.9 * s;
      tree.add(c1);
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.25 * s, 2.4 * s, 10), leafMat);
      c2.position.y = 4.4 * s;
      tree.add(c2);
      tree.position.set(tx, ty, tz);
      worldGroup.add(tree);
    }

    // 6. Sculpted Stunt Jump Ramps along the boulevard
    this.ramps = [];
    const rampMat = new THREE.MeshPhysicalMaterial({
      color: '#252E3E',
      metalness: 0.7,
      roughness: 0.3,
      clearcoat: 0.6,
    });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.35;
      const rx = Math.cos(a) * 42;
      const rz = Math.sin(a) * 42;
      const yaw = -a;
      const rampGroup = new THREE.Group();
      const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.35, 9.5), rampMat);
      deck.position.set(0, 0.85, 0);
      deck.rotation.x = 0.19;
      rampGroup.add(deck);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 0.4), accentGlowMat);
      lip.position.set(0, 1.82, -4.5);
      rampGroup.add(lip);
      rampGroup.position.set(rx, 0, rz);
      rampGroup.rotation.y = yaw;
      worldGroup.add(rampGroup);
      this.ramps.push({ x: rx, z: rz, yaw, length: 9.5, width: 5.6 });
    }

    // 7. Glowing Torus Speed Checkpoint Gates
    this.gates = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const gx = Math.cos(a) * 42;
      const gz = Math.sin(a) * 42;
      const gateGroup = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.2, 14, 42, Math.PI), accentGlowMat.clone());
      ring.position.y = 0.2;
      gateGroup.add(ring);
      gateGroup.position.set(gx, 0, gz);
      gateGroup.rotation.y = -a;
      worldGroup.add(gateGroup);
      this.gates.push({ group: gateGroup, ring, x: gx, z: gz, yaw: -a, collected: false });
    }

    // 8. Real Bundled Ferrari 458 Italia (or Concept Supercar on alternate variants)
    worldGroup.add(this.carContainer);
    this.carContainer.position.set(this.px, this.py, this.pz);

    // Subtle headlight cone light mounted on vehicle
    if (!isSoftwareGl) {
      const spot = new THREE.SpotLight('#FFF7E0', 18, 42, Math.PI / 5, 0.55, 1.3);
      spot.position.set(0, 1.0, -1.6);
      spot.target.position.set(0, 0.2, -16);
      this.carContainer.add(spot);
      this.carContainer.add(spot.target);
      this.headlights = spot;
    }

    const variantMod = template.params.variantStyle % 3;
    const chosenCarModel =
      variantMod === 2 ? 'toycar' : variantMod === 1 ? 'car-concept' : 'ferrari';
    const initialPaint =
      template.palette.primary && template.palette.primary !== '#1A1F2C'
        ? template.palette.primary
        : studio.accentHex;

    glbVault
      .buildRealSupercarRig({
        modelId: chosenCarModel,
        paintHex: initialPaint,
        accentHex: studio.accentHex,
        finishId: studio.finishId,
        scale: 1.0,
      })
      .then((rig) => {
        if (this.disposed) return;
        this.carRig = rig;
        this.carContainer.add(rig.root);
      })
      .catch((err) => {
        console.error('Failed to load real car GLB:', err);
      });

    // 9. Rich Coastal Landmarks & Living Wildlife from the 61-GLB Asset Vault
    const coastalAssets: Array<{ id: string; pos: [number, number, number]; size: number; rotY?: number }> = [
      { id: 'littlest-tokyo', pos: [-22, 0.2, -18], size: 22, rotY: 0.55 },
      { id: 'milk-truck', pos: [0, 0.08, -42], size: 5.2, rotY: Math.PI / 2 },
      { id: 'lantern', pos: [34, 0.1, 6], size: 3.6 },
      { id: 'lantern', pos: [-34, 0.1, -6], size: 3.6 },
      { id: 'flamingo', pos: [14, 14, 18], size: 2.1, rotY: -0.7 },
      { id: 'parrot', pos: [-16, 12, 22], size: 1.6, rotY: 1.2 },
      { id: 'tropical-plant', pos: [12, 0.4, 10], size: 2.8 },
    ];
    for (const a of coastalAssets) {
      glbVault
        .spawnNormalizedAsset(a.id, { targetSize: a.size })
        .then((rig) => {
          if (this.disposed) return;
          rig.root.position.set(a.pos[0], a.pos[1], a.pos[2]);
          if (a.rotY) rig.root.rotation.y = a.rotY;
          worldGroup.add(rig.root);
        })
        .catch(() => {});
    }

    this.resetState();
  }

  private resetState(): void {
    this.px = 42;
    this.pz = 0;
    this.py = this.terrainHeight(this.px, this.pz) + 0.05;
    this.vy = 0;
    this.yaw = 0; // Tangent facing -Z around the 42m coastal ring
    this.speed = 0;
    this.steerAngle = 0;
    this.nitro = 100;
    this.score = 0;
    this.gatesCleared = 0;
    this.timeLeft = 90;
    for (const g of this.gates) {
      g.collected = false;
      g.group.visible = true;
    }
    this.carContainer.position.set(this.px, this.py, this.pz);
    this.carContainer.rotation.set(0, this.yaw, 0);
    this.report();
  }

  public startRun(): void {
    this.resetState();
    arcadeAudio.playPlaceTower();
  }

  public applyStudio(config: StudioConfig): void {
    this.speedMult = config.speedScale;
    this.camMode = config.cameraMode;
    this.carRig?.applyFinish(config.accentHex, config.finishId);
  }

  private report(): void {
    const kmh = Math.round(Math.abs(this.speed) * 4.8);
    this.ctx.reportHud({
      score: Math.round(this.score),
      combo: Math.max(1, 1 + Math.floor(this.gatesCleared / 2)),
      health: Math.ceil((this.timeLeft / 90) * 5),
      maxHealth: 5,
      metricLabel: 'Speed',
      metricValue: `${kmh} km/h`,
      secondaryLabel: 'Gates · Nitro',
      secondaryValue: `${this.gatesCleared}/${this.gates.length} · ${Math.round(this.nitro)}%`,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    if (this.oceanUniforms) {
      this.oceanUniforms.uTime.value = this.elapsed;
    }
    for (const r of this.beaconRotors) {
      r.rotation.y += dt * 0.75;
      r.rotation.z += dt * 0.35;
    }

    if (phase === 'title') {
      // Smooth showroom cruise around the coastal highway so the real Ferrari is immediately alive!
      const orbitAngle = this.elapsed * 0.24;
      const carX = Math.cos(orbitAngle) * 42;
      const carZ = Math.sin(orbitAngle) * 42;
      const carYaw = -orbitAngle;
      this.carContainer.position.set(carX, 0.07, carZ);
      this.carContainer.rotation.set(0, carYaw, 0);
      this.carRig?.updateDynamics(dt, 18, 0.08, -0.015, -0.04);
      this.carRig?.setNitro(0.25, this.elapsed);

      // Sweeping low-angle automotive hero camera orbiting around the Ferrari
      const camYaw = carYaw + Math.sin(this.elapsed * 0.35) * 0.52 + 0.38;
      const targetCamX = carX + Math.sin(camYaw) * 8.2;
      const targetCamZ = carZ + Math.cos(camYaw) * 8.2;
      this.ctx.camera.position.set(targetCamX, 2.55, targetCamZ);
      this.ctx.camera.lookAt(carX, 1.05, carZ);
      return;
    }

    if (phase !== 'playing') return;

    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.ctx.finishRun('victory', Math.round(this.score), `Island Cruise · ${this.gatesCleared} Gates`);
      return;
    }

    const boostHeld = (input.primaryHeld || input.secondaryHeld) && this.nitro > 4;
    if (boostHeld) {
      this.nitro = Math.max(0, this.nitro - 32 * dt);
    } else {
      this.nitro = Math.min(100, this.nitro + 14 * dt);
    }

    const throttle = input.moveY > 0.05 ? input.moveY : input.upHeld ? 1 : 0.25;
    const braking = input.moveY < -0.15 || input.downHeld;
    const maxSpeed = (boostHeld ? 62 : 44) * this.ctx.template.params.baseSpeed * this.speedMult;

    let accelPitch = 0;
    if (braking) {
      this.speed = damp(this.speed, -14, 3.8, dt);
      accelPitch = 0.042; // Nose dive under hard braking!
    } else {
      const accelRate = boostHeld ? 3.2 : 1.9;
      this.speed = damp(this.speed, maxSpeed * throttle, accelRate, dt);
      accelPitch = boostHeld ? -0.045 : -0.02 * throttle; // Rear squat under launch!
    }

    // Real automotive speed-sensitive front-wheel steering
    const steerInput = -input.moveX;
    this.steerAngle = damp(this.steerAngle, steerInput * 0.44, 10, dt);
    const turnScale = clamp(Math.abs(this.speed) / 14, 0.25, 1.0);
    const dirSign = this.speed >= -0.5 ? 1 : -1;
    this.yaw += steerInput * 2.15 * turnScale * dirSign * dt;

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    this.px += fwdX * this.speed * dt;
    this.pz += fwdZ * this.speed * dt;

    // Keep car on the archipelago island (soft beach rebound at r=70m)
    const distFromCenter = Math.hypot(this.px, this.pz);
    if (distFromCenter > 68) {
      const pull = 68 / distFromCenter;
      this.px *= pull;
      this.pz *= pull;
      this.speed *= 0.72;
      this.ctx.triggerShake(0.35);
    }

    // Ramp launch detection
    let groundY = this.terrainHeight(this.px, this.pz) + 0.06;
    for (const ramp of this.ramps) {
      const dx = this.px - ramp.x;
      const dz = this.pz - ramp.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 4.5 && this.py < groundY + 1.8 && this.speed > 18) {
        const rampBoost = clamp(1 - dist / 4.5, 0, 1);
        groundY = Math.max(groundY, 0.06 + rampBoost * 1.7);
        if (dist < 1.8 && this.vy < 4) {
          this.vy = 9.5 + this.speed * 0.12;
          this.score += 180;
          arcadeAudio.playJump();
        }
      }
    }

    // Airborne gravity & landing suspension thump
    this.vy -= 22 * dt;
    this.py += this.vy * dt;
    if (this.py <= groundY) {
      if (this.vy < -6) {
        this.ctx.triggerShake(0.28);
      }
      this.py = groundY;
      this.vy = 0;
    }

    // Checkpoint gate scoring
    for (const g of this.gates) {
      if (g.collected) continue;
      if (Math.hypot(this.px - g.x, this.pz - g.z) < 5.6) {
        g.collected = true;
        g.group.visible = false;
        this.gatesCleared += 1;
        this.nitro = Math.min(100, this.nitro + 35);
        this.score += 450 + Math.round(Math.abs(this.speed) * 6);
        arcadeAudio.playCollect(this.gatesCleared);
        if (this.gatesCleared >= this.gates.length) {
          // Respawn fresh loop of gates for endless combo scoring!
          for (const rg of this.gates) {
            rg.collected = false;
            rg.group.visible = true;
          }
          this.timeLeft = Math.min(90, this.timeLeft + 18);
          this.score += 1000;
        }
      }
    }

    this.score += Math.abs(this.speed) * 0.45 * dt;

    // Update car transform, real wheel rotation, steering knuckles, suspension roll/pitch & brake lights
    this.carContainer.position.set(this.px, this.py, this.pz);
    this.carContainer.rotation.set(0, this.yaw, 0);
    const turnRoll = -steerInput * clamp(this.speed / 40, 0, 1) * 0.075;
    this.carRig?.updateDynamics(dt, this.speed, this.steerAngle, accelPitch, turnRoll);
    this.carRig?.setBraking(braking);
    this.carRig?.setNitro(boostHeld ? 0.95 : clamp((this.speed - 28) / 35, 0, 0.3), this.elapsed);

    // Camera rigs: Chase, Dynamic Hood/Cockpit, or Overhead
    const targetPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();
    if (this.camMode === 'overhead') {
      targetPos.set(this.px - fwdX * 12, this.py + 24, this.pz - fwdZ * 12);
      targetLook.set(this.px + fwdX * 8, this.py, this.pz + fwdZ * 8);
    } else if (this.camMode === 'dynamic') {
      // Dramatic low chase bumper / hood cam
      targetPos.set(this.px - fwdX * 5.8, this.py + 1.95, this.pz - fwdZ * 5.8);
      targetLook.set(this.px + fwdX * 14, this.py + 0.95, this.pz + fwdZ * 14);
    } else {
      const distBack = boostHeld ? 8.6 : 7.6;
      targetPos.set(this.px - fwdX * distBack, this.py + 2.95, this.pz - fwdZ * distBack);
      targetLook.set(this.px + fwdX * 10, this.py + 1.1, this.pz + fwdZ * 10);
    }

    this.camPos.lerp(targetPos, 1 - Math.exp(-7.5 * dt));
    this.camLook.lerp(targetLook, 1 - Math.exp(-11 * dt));
    this.ctx.camera.position.copy(this.camPos);
    this.ctx.camera.lookAt(this.camLook);

    // Subtle speed FOV punch when boosting
    const targetFov = this.ctx.studio.cameraFov + (boostHeld ? 10 : clamp(this.speed * 0.1, 0, 5));
    this.ctx.camera.fov = damp(this.ctx.camera.fov, targetFov, 6, dt);
    this.ctx.camera.updateProjectionMatrix();

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.headlights = null;
    this.carRig = null;
  }
}
