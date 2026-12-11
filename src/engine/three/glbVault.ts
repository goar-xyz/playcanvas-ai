import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { MaterialFinishId } from '../../types/game';
import { BUNDLED_GLB_ASSETS, getBundledAssetById } from '../../data/assetLibrary';
import { createContactShadowTexture, createNitroPlumeMaterial } from './shaders';

export type BundledModelId = string;

interface CachedGltfEntry {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

export interface RealCarRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  wheels: THREE.Object3D[];
  frontWheelPivots: THREE.Object3D[];
  paintMaterial: THREE.MeshPhysicalMaterial;
  brakeLightMaterial: THREE.MeshStandardMaterial;
  nitroUniforms: Record<string, THREE.IUniform>;
  nitroGroup: THREE.Group;
  applyFinish: (paintHex: string, finishId: MaterialFinishId) => void;
  setBraking: (braking: boolean) => void;
  setNitro: (level: number, time: number) => void;
  updateDynamics: (
    dt: number,
    speed: number,
    steerAngle: number,
    accelPitch: number,
    turnRoll: number
  ) => void;
}

export interface SpawnedAssetRig {
  root: THREE.Group;
  model: THREE.Object3D;
  animations: THREE.AnimationClip[];
  mixer: THREE.AnimationMixer | null;
  size: THREE.Vector3;
}

const FINISH_PBR: Record<
  MaterialFinishId,
  { metalness: number; roughness: number; clearcoat: number; clearcoatRoughness: number }
> = {
  'obsidian-matte': { metalness: 0.42, roughness: 0.44, clearcoat: 0.22, clearcoatRoughness: 0.36 },
  'brushed-titanium': { metalness: 0.85, roughness: 0.28, clearcoat: 0.55, clearcoatRoughness: 0.16 },
  'anodized-gold': { metalness: 0.88, roughness: 0.22, clearcoat: 0.72, clearcoatRoughness: 0.12 },
  'ceramic-gloss': { metalness: 0.22, roughness: 0.12, clearcoat: 0.92, clearcoatRoughness: 0.06 },
  'carbon-grid': { metalness: 0.62, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.1 },
};

function resolveAssetUrl(idOrUrl: string): string {
  if (idOrUrl.startsWith('/') || idOrUrl.startsWith('http://') || idOrUrl.startsWith('https://')) {
    return idOrUrl;
  }
  const found = getBundledAssetById(idOrUrl);
  if (found) return found.url;
  const fallback = BUNDLED_GLB_ASSETS.find(
    (a) => a.fileName.toLowerCase() === idOrUrl.toLowerCase()
  );
  return fallback ? fallback.url : '/models/ferrari.glb';
}

function calibrateMaterialAntiGlare(mat: THREE.Material): void {
  const std = mat as THREE.MeshStandardMaterial;
  if (typeof std.envMapIntensity === 'number') {
    std.envMapIntensity = Math.min(std.envMapIntensity, 0.78);
  }
  if (typeof std.emissiveIntensity === 'number' && std.emissiveIntensity > 1.8) {
    std.emissiveIntensity = 1.65;
  }
}

class GlbAssetVault {
  private loader: GLTFLoader;
  private draco: DRACOLoader;
  private ktx2: KTX2Loader;
  private ktx2Detected = false;
  private cache = new Map<string, CachedGltfEntry>();
  private inFlight = new Map<string, Promise<CachedGltfEntry>>();
  private sharedShadowTex: THREE.CanvasTexture | null = null;

  constructor() {
    this.draco = new DRACOLoader();
    this.draco.setDecoderPath('/draco/');
    this.ktx2 = new KTX2Loader();
    this.ktx2.setTranscoderPath('/basis/');
    this.loader = new GLTFLoader();
    this.loader.setDRACOLoader(this.draco);
    this.loader.setKTX2Loader(this.ktx2);
  }

  public attachRenderer(renderer: THREE.WebGLRenderer): void {
    if (!this.ktx2Detected) {
      this.ktx2.detectSupport(renderer);
      this.ktx2Detected = true;
    }
  }

  public getShadowTexture(): THREE.CanvasTexture {
    if (!this.sharedShadowTex) {
      this.sharedShadowTex = createContactShadowTexture();
    }
    return this.sharedShadowTex;
  }

  public load(idOrUrl: string): Promise<CachedGltfEntry> {
    const url = resolveAssetUrl(idOrUrl);
    const cached = this.cache.get(url);
    if (cached) return Promise.resolve(cached);

    const pending = this.inFlight.get(url);
    if (pending) return pending;

    const promise = new Promise<CachedGltfEntry>((resolve, reject) => {
      this.loader.load(
        url,
        (gltf: GLTF) => {
          const entry: CachedGltfEntry = {
            scene: gltf.scene,
            animations: gltf.animations || [],
          };
          this.cache.set(url, entry);
          this.inFlight.delete(url);
          resolve(entry);
        },
        undefined,
        (err) => {
          this.inFlight.delete(url);
          reject(err);
        }
      );
    });

    this.inFlight.set(url, promise);
    return promise;
  }

  public async cloneModel(idOrUrl: string): Promise<{
    scene: THREE.Object3D;
    animations: THREE.AnimationClip[];
  }> {
    const entry = await this.load(idOrUrl);
    const cloned = SkeletonUtils.clone(entry.scene);
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => {
            const c = m.clone();
            calibrateMaterialAntiGlare(c);
            return c;
          });
        } else if (mesh.material) {
          const c = mesh.material.clone();
          calibrateMaterialAntiGlare(c);
          mesh.material = c;
        }
      }
    });
    return { scene: cloned, animations: entry.animations };
  }

  /**
   * Loads ANY bundled or live-API GLB/GLTF asset, grounds it cleanly at y=0,
   * normalizes its longest dimension to targetSize (meters), optionally plays
   * its first animation clip, and adds a grounded radial contact shadow.
   */
  public async spawnNormalizedAsset(
    idOrUrl: string,
    sizeOrOpts?:
      | number
      | {
          targetSize?: number;
          yawOffset?: number;
          rotationY?: number;
          position?: [number, number, number];
          tintHex?: string;
          contactShadow?: boolean;
          autoPlayClip?: boolean | string;
        },
    extraOpts?: {
      targetSize?: number;
      yawOffset?: number;
      rotationY?: number;
      position?: [number, number, number];
      tintHex?: string;
      contactShadow?: boolean;
      autoPlayClip?: boolean | string;
    }
  ): Promise<SpawnedAssetRig> {
    const opts =
      typeof sizeOrOpts === 'number'
        ? { ...extraOpts, targetSize: sizeOrOpts }
        : { ...sizeOrOpts, ...extraOpts };

    const meta = getBundledAssetById(idOrUrl);
    const targetSize = opts?.targetSize ?? meta?.targetSize ?? 2.0;
    const { scene: rawModel, animations } = await this.cloneModel(idOrUrl);

    const root = new THREE.Group();
    root.name = `Asset_${idOrUrl}`;

    // Measure bounding box cleanly
    const box = new THREE.Box3().setFromObject(rawModel);
    const rawSize = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(rawSize);
    box.getCenter(center);
    const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
    const scale = targetSize / maxDim;

    rawModel.scale.setScalar(scale);
    rawModel.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

    if (opts?.tintHex) {
      const tint = new THREE.Color(opts.tintHex);
      rawModel.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mat = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
          if (mat && mat.color) {
            mat.color.lerp(tint, 0.28);
          }
        }
      });
    }

    const pivot = new THREE.Group();
    pivot.add(rawModel);
    const yaw = opts?.yawOffset ?? meta?.forwardYawOffset ?? 0;
    if (yaw !== 0) {
      pivot.rotation.y = yaw;
    }
    root.add(pivot);

    if (opts?.position) {
      root.position.set(opts.position[0], opts.position[1], opts.position[2]);
    }
    if (typeof opts?.rotationY === 'number') {
      root.rotation.y = opts.rotationY;
    }

    const finalSize = rawSize.clone().multiplyScalar(scale);

    if (opts?.contactShadow !== false) {
      const shadowW = Math.max(0.8, finalSize.x * 1.15);
      const shadowD = Math.max(0.8, finalSize.z * 1.15);
      const shadowGeo = new THREE.PlaneGeometry(shadowW, shadowD);
      shadowGeo.rotateX(-Math.PI / 2);
      const shadowMat = new THREE.MeshBasicMaterial({
        map: this.getShadowTexture(),
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      });
      const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
      shadowMesh.position.y = 0.02;
      root.add(shadowMesh);
    }

    let mixer: THREE.AnimationMixer | null = null;
    if (animations.length > 0 && opts?.autoPlayClip !== false) {
      mixer = new THREE.AnimationMixer(rawModel);
      let clip = animations[0];
      const clipQuery = opts?.autoPlayClip;
      if (typeof clipQuery === 'string') {
        const q = clipQuery.toLowerCase();
        const match = animations.find((a) => a.name.toLowerCase().includes(q));
        if (match) clip = match;
      }
      if (clip) {
        mixer.clipAction(clip).play();
      }
    }

    return {
      root,
      model: pivot,
      animations,
      mixer,
      size: finalSize,
    };
  }

  /**
   * Builds a live Real Supercar / Vehicle rig (Ferrari 458, Concept Hypercar GT, Touring Roadster, or Utility Truck)
   * with calibrated non-glare automotive MeshPhysicalMaterial clearcoat paint, rotating wheels, steering knuckles,
   * dynamic brake lights, and plasma nitro exhaust.
   */
  public async buildRealSupercarRig(opts: {
    modelId?: string;
    paintHex: string;
    accentHex: string;
    finishId: MaterialFinishId;
    scale?: number;
  }): Promise<RealCarRig> {
    const modelId = opts.modelId ?? 'ferrari';
    const root = new THREE.Group();
    root.name = `RealSupercar_${modelId}`;

    const bodyPivot = new THREE.Group();
    bodyPivot.name = 'SuspensionPivot';
    root.add(bodyPivot);

    const pbr = FINISH_PBR[opts.finishId] ?? FINISH_PBR['ceramic-gloss'];
    const paintMaterial = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(opts.paintHex),
      metalness: Math.max(0.45, pbr.metalness),
      roughness: Math.max(0.14, Math.min(0.28, pbr.roughness)),
      clearcoat: Math.min(0.88, Math.max(0.65, pbr.clearcoat)),
      clearcoatRoughness: Math.max(0.08, pbr.clearcoatRoughness),
      envMapIntensity: 0.78,
    });

    const carbonDetailMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#181D26'),
      metalness: 0.65,
      roughness: 0.36,
      clearcoat: 0.5,
      clearcoatRoughness: 0.18,
      envMapIntensity: 0.65,
    });

    const glassMaterial = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#0E1A2B'),
      metalness: 0.12,
      roughness: 0.08,
      transmission: 0.55,
      transparent: true,
      opacity: 0.84,
      clearcoat: 0.85,
      clearcoatRoughness: 0.06,
      envMapIntensity: 0.82,
    });

    const brakeLightMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FF1E2D'),
      emissive: new THREE.Color('#FF1E2D'),
      emissiveIntensity: 1.35,
      roughness: 0.22,
    });

    const headlightMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FFFBEB'),
      emissive: new THREE.Color('#FFF4CC'),
      emissiveIntensity: 1.95,
      roughness: 0.14,
    });

    const wheels: THREE.Object3D[] = [];
    const frontWheelPivots: THREE.Object3D[] = [];

    const { scene: rawModel } = await this.cloneModel(modelId);

    if (modelId === 'ferrari') {
      const s = opts.scale ?? 1.0;
      rawModel.scale.setScalar(s);

      rawModel.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          const n = mesh.name.toLowerCase();
          const matName = Array.isArray(mesh.material)
            ? mesh.material.map((m) => m.name.toLowerCase()).join(' ')
            : (mesh.material?.name || '').toLowerCase();

          if (n.includes('body') || matName.includes('body') || matName.includes('main')) {
            mesh.material = paintMaterial;
          } else if (n.includes('glass') || matName.includes('glass')) {
            mesh.material = glassMaterial;
          } else if (
            n.includes('brake') ||
            n.includes('tail') ||
            matName.includes('red') ||
            matName.includes('rear_light')
          ) {
            if (!n.includes('caliper')) {
              mesh.material = brakeLightMaterial;
            }
          } else if (
            n.includes('trim') ||
            n.includes('carbon') ||
            matName.includes('carbon') ||
            matName.includes('plastic')
          ) {
            mesh.material = carbonDetailMat;
          }
        }
      });

      const wheelNames = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'];
      for (const wName of wheelNames) {
        const wNode = rawModel.getObjectByName(wName);
        if (wNode) {
          wheels.push(wNode);
          if (wName === 'wheel_fl' || wName === 'wheel_fr') {
            const parent = wNode.parent;
            if (parent) {
              const steerPivot = new THREE.Group();
              steerPivot.name = `${wName}_steer`;
              steerPivot.position.copy(wNode.position);
              wNode.position.set(0, 0, 0);
              parent.add(steerPivot);
              steerPivot.add(wNode);
              frontWheelPivots.push(steerPivot);
            }
          }
        }
      }

      bodyPivot.add(rawModel);

      const hlGeo = new THREE.BoxGeometry(0.32, 0.07, 0.14);
      const hlL = new THREE.Mesh(hlGeo, headlightMat);
      hlL.position.set(-0.68, 0.64, -1.92);
      hlL.rotation.y = 0.25;
      const hlR = new THREE.Mesh(hlGeo, headlightMat);
      hlR.position.set(0.68, 0.64, -1.92);
      hlR.rotation.y = -0.25;
      bodyPivot.add(hlL, hlR);

      const tlGeo = new THREE.TorusGeometry(0.11, 0.032, 10, 20);
      const tlL = new THREE.Mesh(tlGeo, brakeLightMaterial);
      tlL.position.set(-0.68, 0.84, 2.15);
      const tlR = new THREE.Mesh(tlGeo, brakeLightMaterial);
      tlR.position.set(0.68, 0.84, 2.15);
      bodyPivot.add(tlL, tlR);
    } else {
      // Any other vehicle GLB (CarConcept, ToyCar, CesiumMilkTruck, or custom Library vehicle)
      const meta = getBundledAssetById(modelId);
      const box = new THREE.Box3().setFromObject(rawModel);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const maxDim = Math.max(size.x, size.y, size.z, 0.001);
      const targetLen = meta?.targetSize ?? 4.45;
      const normScale = (targetLen / maxDim) * (opts.scale ?? 1.0);
      rawModel.scale.setScalar(normScale);
      rawModel.position.set(-center.x * normScale, -box.min.y * normScale, -center.z * normScale);

      const wrap = new THREE.Group();
      wrap.add(rawModel);
      wrap.rotation.y = meta?.forwardYawOffset ?? 0;

      rawModel.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          const n = mesh.name.toLowerCase();
          if (n.includes('body') || n.includes('car') || n.includes('shell') || n.includes('paint')) {
            mesh.material = paintMaterial;
          }
          if (n.includes('wheel') || n.includes('tire')) {
            wheels.push(mesh);
          }
        }
      });

      bodyPivot.add(wrap);
    }

    const shadowGeo = new THREE.PlaneGeometry(2.85, 5.25);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.getShadowTexture(),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.position.y = 0.025;
    root.add(shadowMesh);

    const { material: nitroMat, uniforms: nitroUniforms } = createNitroPlumeMaterial(opts.accentHex);
    const nitroGroup = new THREE.Group();
    const plumeGeo = new THREE.ConeGeometry(0.14, 1.35, 14, 1, true);
    plumeGeo.rotateX(Math.PI / 2);
    plumeGeo.translate(0, 0, 0.68);
    const leftPlume = new THREE.Mesh(plumeGeo, nitroMat);
    leftPlume.position.set(-0.22, 0.36, 2.24);
    const rightPlume = new THREE.Mesh(plumeGeo, nitroMat);
    rightPlume.position.set(0.22, 0.36, 2.24);
    nitroGroup.add(leftPlume, rightPlume);
    nitroGroup.visible = false;
    bodyPivot.add(nitroGroup);

    const applyFinish = (paintHex: string, finishId: MaterialFinishId) => {
      const f = FINISH_PBR[finishId] ?? FINISH_PBR['ceramic-gloss'];
      paintMaterial.color.set(paintHex);
      paintMaterial.metalness = Math.max(0.45, f.metalness);
      paintMaterial.roughness = Math.max(0.14, Math.min(0.28, f.roughness));
      paintMaterial.clearcoat = Math.min(0.88, Math.max(0.65, f.clearcoat));
      paintMaterial.clearcoatRoughness = Math.max(0.08, f.clearcoatRoughness);
      paintMaterial.needsUpdate = true;
      (nitroUniforms.uColor.value as THREE.Color).set(paintHex);
    };

    const setBraking = (braking: boolean) => {
      brakeLightMaterial.emissiveIntensity = braking ? 3.8 : 1.35;
    };

    const setNitro = (level: number, time: number) => {
      nitroUniforms.uTime.value = time;
      nitroUniforms.uIntensity.value = level;
      nitroGroup.visible = level > 0.04;
      const scaleZ = 0.7 + level * 1.15;
      nitroGroup.scale.set(1, 1, scaleZ);
    };

    const updateDynamics = (
      dt: number,
      speed: number,
      steerAngle: number,
      accelPitch: number,
      turnRoll: number
    ) => {
      const spinDelta = (speed / 0.34) * dt;
      for (const w of wheels) {
        w.rotation.x -= spinDelta;
      }
      for (const pivot of frontWheelPivots) {
        pivot.rotation.y += (steerAngle - pivot.rotation.y) * Math.min(1, dt * 12);
      }
      bodyPivot.rotation.x += (accelPitch - bodyPivot.rotation.x) * Math.min(1, dt * 9);
      bodyPivot.rotation.z += (turnRoll - bodyPivot.rotation.z) * Math.min(1, dt * 8);
    };

    return {
      root,
      bodyPivot,
      wheels,
      frontWheelPivots,
      paintMaterial,
      brakeLightMaterial,
      nitroUniforms,
      nitroGroup,
      applyFinish,
      setBraking,
      setNitro,
      updateDynamics,
    };
  }
}

export const glbVault = new GlbAssetVault();
