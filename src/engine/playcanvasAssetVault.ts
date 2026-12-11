import * as pc from 'playcanvas';
import {
  getBundledAssetById,
  getPlayCanvasEnvAtlasById,
  type PlayCanvasEnvAtlasEntry,
} from '../data/assetLibrary';
import { attachGSplatRadialReveal } from './playcanvasScriptsRegistry';

export interface SpawnedPlayCanvasGlb {
  root: pc.Entity;
  modelEntity: pc.Entity;
  size: pc.Vec3;
  hasAnimations: boolean;
  isGSplat?: boolean;
}

function isGSplatUrlOrId(idOrUrl: string): boolean {
  const meta = getBundledAssetById(idOrUrl);
  if (meta?.assetFormat === 'gsplat') return true;
  const clean = idOrUrl.split('?')[0].toLowerCase();
  if (clean.endsWith('.ply') || clean.endsWith('.sog')) return true;
  if (idOrUrl.includes('.ply') || idOrUrl.includes('.sog')) return true;
  return false;
}

function resolveAssetUrl(idOrUrl: string): string {
  if (
    idOrUrl.startsWith('/') ||
    idOrUrl.startsWith('http://') ||
    idOrUrl.startsWith('https://') ||
    idOrUrl.startsWith('blob:')
  ) {
    return idOrUrl;
  }
  const bundled = getBundledAssetById(idOrUrl);
  if (bundled) return bundled.url;
  return `/models/${idOrUrl}`;
}

/**
 * Calibrates PlayCanvas StandardMaterial instances on loaded GLBs so reflections
 * remain crisp and cinematic without blown-out white glare.
 */
function calibratePlayCanvasMaterials(entity: pc.Entity, tintHex?: string): void {
  const renders = entity.findComponents('render') as pc.RenderComponent[];
  const tintColor = tintHex ? new pc.Color().fromString(tintHex) : null;

  for (const render of renders) {
    render.castShadows = true;
    render.receiveShadows = true;
    for (const mi of render.meshInstances) {
      const mat = mi.material;
      if (mat instanceof pc.StandardMaterial) {
        if (mat.emissiveIntensity > 1.8) {
          mat.emissiveIntensity = 1.65;
        }
        // Only apply subtle tint to untextured materials when explicitly requested
        if (tintColor && mat.diffuse && !mat.diffuseMap) {
          mat.diffuse.lerp(mat.diffuse, tintColor, 0.18);
        }
        mat.update();
      }
    }
  }
}

function computeEntityAabb(entity: pc.Entity): pc.BoundingBox {
  const box = new pc.BoundingBox();
  const renders = entity.findComponents('render') as pc.RenderComponent[];
  let initialized = false;

  for (const render of renders) {
    for (const mi of render.meshInstances) {
      if (!initialized) {
        box.copy(mi.aabb);
        initialized = true;
      } else {
        box.add(mi.aabb);
      }
    }
  }

  if (!initialized) {
    box.center.set(0, 0.5, 0);
    box.halfExtents.set(0.5, 0.5, 0.5);
  }
  return box;
}

/**
 * Native PlayCanvas Engine v2 Complete Asset, GSplat, HDR EnvLighting, PBR Map & Ammo.js WASM Vault.
 */
class PlayCanvasAssetVault {
  private containerPromises = new Map<string, Promise<pc.Asset>>();
  private gsplatPromises = new Map<string, Promise<pc.Asset>>();
  private envAtlasPromises = new Map<string, Promise<pc.Texture>>();
  private hdrAtlasPromises = new Map<string, Promise<{ envAtlas: pc.Texture; skybox: pc.Texture }>>();
  private texturePromises = new Map<string, Promise<pc.Texture>>();
  private wasmConfigured = false;
  private ammoReadyPromise: Promise<boolean> | null = null;
  private ammoReady = false;

  public ensureDracoConfigured(): void {
    if (this.wasmConfigured) return;
    this.wasmConfigured = true;
    try {
      pc.WasmModule.setConfig('DracoDecoderModule', {
        glueUrl: '/draco/draco_wasm_wrapper.js',
        wasmUrl: '/draco/draco_decoder.wasm',
        fallbackUrl: '/draco/draco_decoder.js',
      });
      pc.dracoInitialize({
        jsUrl: '/draco/draco_wasm_wrapper.js',
        wasmUrl: '/draco/draco_decoder.wasm',
        numWorkers: 2,
        lazyInit: true,
      });
      pc.basisInitialize({
        glueUrl: '/basis/basis_transcoder.js',
        wasmUrl: '/basis/basis_transcoder.wasm',
        fallbackUrl: '/basis/basis_transcoder.js',
        lazyInit: true,
      });
      pc.WasmModule.setConfig('Ammo', {
        glueUrl: '/ammo/ammo.wasm.js',
        wasmUrl: '/ammo/ammo.wasm.wasm',
        fallbackUrl: '/ammo/ammo.js',
      });
    } catch {
      // Uncompressed assets still load natively
    }
  }

  /**
   * Loads official PlayCanvas Ammo.js WASM 3D physics before creating AppBase so
   * RigidBodyComponentSystem & CollisionComponentSystem run real 3D rigid-body dynamics.
   */
  public ensureAmmoPhysicsLoaded(): Promise<boolean> {
    this.ensureDracoConfigured();
    if (this.ammoReady) return Promise.resolve(true);
    if (this.ammoReadyPromise) return this.ammoReadyPromise;

    this.ammoReadyPromise = new Promise<boolean>((resolve) => {
      const timeout = window.setTimeout(() => resolve(false), 6000);
      try {
        pc.WasmModule.getInstance('Ammo', () => {
          window.clearTimeout(timeout);
          this.ammoReady = true;
          resolve(true);
        });
      } catch {
        window.clearTimeout(timeout);
        resolve(false);
      }
    });
    return this.ammoReadyPromise;
  }

  public isAmmoPhysicsReady(): boolean {
    return this.ammoReady;
  }

  public loadContainer(app: pc.AppBase, idOrUrl: string): Promise<pc.Asset> {
    this.ensureDracoConfigured();
    const url = resolveAssetUrl(idOrUrl);
    const existing = this.containerPromises.get(url);
    if (existing) return existing;

    const promise = new Promise<pc.Asset>((resolve, reject) => {
      const cleanPath = url.split('?')[0];
      let fileName = cleanPath.split('/').pop() || 'asset.glb';
      if (!/\.(glb|gltf)$/i.test(fileName)) {
        fileName = url.includes('kind=model') && url.includes('source=pmndrs') ? `${fileName}.gltf` : `${fileName}.glb`;
      }
      const asset = new pc.Asset(fileName, 'container', { url, filename: fileName });
      asset.once('load', () => resolve(asset));
      asset.once('error', (err: string) => {
        this.containerPromises.delete(url);
        reject(new Error(err || `Failed to load PlayCanvas GLB: ${url}`));
      });
      app.assets.add(asset);
      app.assets.load(asset);
    });

    this.containerPromises.set(url, promise);
    return promise;
  }

  /**
   * Loads a native PlayCanvas Engine v2 3D Gaussian Splat (.ply / .compressed.ply / .sog).
   */
  public loadGSplat(app: pc.AppBase, idOrUrl: string): Promise<pc.Asset> {
    this.ensureDracoConfigured();
    const url = resolveAssetUrl(idOrUrl);
    const existing = this.gsplatPromises.get(url);
    if (existing) return existing;

    const promise = new Promise<pc.Asset>((resolve, reject) => {
      const queryMatch = url.match(/path=([^&]+)/);
      const hintPath = queryMatch ? decodeURIComponent(queryMatch[1]) : url.split('?')[0];
      let fileName = hintPath.split('/').pop() || 'splat.compressed.ply';
      if (!/\.(ply|sog)$/i.test(fileName)) {
        fileName = `${fileName}.ply`;
      }
      const asset = new pc.Asset(fileName, 'gsplat', { url, filename: fileName });
      asset.once('load', () => resolve(asset));
      asset.once('error', (err: string) => {
        this.gsplatPromises.delete(url);
        reject(new Error(err || `Failed to load PlayCanvas GSplat: ${url}`));
      });
      app.assets.add(asset);
      app.assets.load(asset);
    });

    this.gsplatPromises.set(url, promise);
    return promise;
  }

  /**
   * Instantiates a PlayCanvas 3D Gaussian Splatting entity with normalized bounds & optional radial wave reveal.
   */
  public async instantiateGSplat(
    app: pc.AppBase,
    idOrUrl: string,
    opts?: {
      targetSize?: number;
      position?: [number, number, number];
      rotationY?: number;
      revealEffect?: boolean;
      accentHex?: string;
    }
  ): Promise<SpawnedPlayCanvasGlb> {
    const meta = getBundledAssetById(idOrUrl);
    const asset = await this.loadGSplat(app, idOrUrl);
    const res = asset.resource as pc.GSplatResourceBase & { aabb?: pc.BoundingBox; _aabb?: pc.BoundingBox };
    const aabb = res.aabb ?? res._aabb;

    const splatEntity = new pc.Entity(`GSplatModel_${meta?.id || 'splat'}`);
    splatEntity.addComponent('gsplat', {
      asset,
      castShadows: true,
    });

    // COLMAP / PlayCanvas PLY Gaussian Splats use Y-down camera coordinates -> upright with X=180
    splatEntity.setLocalEulerAngles(180, 90, 0);

    const rawW = aabb ? aabb.halfExtents.x * 2 : 3.2;
    const rawH = aabb ? aabb.halfExtents.y * 2 : 3.2;
    const rawD = aabb ? aabb.halfExtents.z * 2 : 3.2;
    const maxDim = Math.max(rawW, rawH, rawD, 0.25);
    const targetSize = opts?.targetSize ?? meta?.targetSize ?? 2.8;
    const scale = Math.min(2.5, Math.max(0.15, targetSize / maxDim));
    splatEntity.setLocalScale(scale, scale, scale);
    splatEntity.setLocalPosition(0, targetSize * 0.36, 0);

    if (opts?.revealEffect) {
      attachGSplatRadialReveal(splatEntity, opts.accentHex || '#FACC15');
    }

    const root = new pc.Entity(`PCGSplat_${meta?.id || 'custom'}`);
    root.addChild(splatEntity);
    if (opts?.rotationY) {
      root.setLocalEulerAngles(0, (opts.rotationY * 180) / Math.PI, 0);
    }
    if (opts?.position) {
      root.setLocalPosition(opts.position[0], opts.position[1], opts.position[2]);
    }

    return {
      root,
      modelEntity: splatEntity,
      size: new pc.Vec3(rawW * scale, rawH * scale, rawD * scale),
      hasAnimations: false,
      isGSplat: true,
    };
  }

  /**
   * Loads an external PlayCanvas animation GLB (e.g. bitmoji-run.glb) and assigns its AnimTrack to an entity.
   */
  public async assignExternalAnimGlb(
    app: pc.AppBase,
    modelEntity: pc.Entity,
    stateName: string,
    animGlbUrl: string,
    playImmediately = false,
    speed = 1.0,
    loop = true
  ): Promise<boolean> {
    try {
      const animAsset = await this.loadContainer(app, animGlbUrl);
      const res = animAsset.resource as pc.ContainerResource;
      const track = res.animations?.[0]?.resource as pc.AnimTrack | undefined;
      if (!track) return false;
      if (!modelEntity.anim) {
        modelEntity.addComponent('anim', { activate: true, speed });
      }
      modelEntity.anim?.assignAnimation(stateName, track, undefined, speed, loop);
      if (playImmediately && modelEntity.anim?.baseLayer) {
        modelEntity.anim.baseLayer.transition(stateName, 0.15);
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Instantiates ANY PlayCanvas asset — automatically routing 3D Gaussian Splats (.ply/.sog)
   * or GLB/GLTF 3D Containers (with optional multi-clip external animations & Ammo.js rigidbodies).
   */
  public async instantiateGlb(
    app: pc.AppBase,
    idOrUrl: string,
    opts?: {
      targetSize?: number;
      position?: [number, number, number];
      rotationY?: number;
      tintHex?: string;
      castShadows?: boolean;
      receiveShadows?: boolean;
      autoPlayAnim?: boolean | string;
      groundAtZero?: boolean;
      centerXZ?: boolean;
      dynamicPhysicsMass?: number;
      staticCollider?: boolean;
      revealEffect?: boolean;
    }
  ): Promise<SpawnedPlayCanvasGlb> {
    if (isGSplatUrlOrId(idOrUrl)) {
      return this.instantiateGSplat(app, idOrUrl, {
        targetSize: opts?.targetSize,
        position: opts?.position,
        rotationY: opts?.rotationY,
        revealEffect: opts?.revealEffect,
        accentHex: opts?.tintHex,
      });
    }

    const meta = getBundledAssetById(idOrUrl);
    const asset = await this.loadContainer(app, idOrUrl);
    const resource = asset.resource as pc.ContainerResource;

    const modelEntity = resource.instantiateRenderEntity({
      castShadows: opts?.castShadows ?? true,
      receiveShadows: opts?.receiveShadows ?? true,
    });

    const root = new pc.Entity(`PCAsset_${meta?.id || 'custom'}`);
    root.addChild(modelEntity);

    // Compute accurate world bounding box on temporary attachment
    app.root.addChild(root);
    modelEntity.getWorldTransform();
    const aabb = computeEntityAabb(modelEntity);
    app.root.removeChild(root);

    const rawW = aabb.halfExtents.x * 2;
    const rawH = aabb.halfExtents.y * 2;
    const rawD = aabb.halfExtents.z * 2;
    const maxDim = Math.max(rawW, rawH, rawD, 0.001);
    const targetSize = opts?.targetSize ?? meta?.targetSize ?? 3.0;
    const scale = targetSize / maxDim;

    modelEntity.setLocalScale(scale, scale, scale);

    const cx = opts?.centerXZ === false ? 0 : -aabb.center.x * scale;
    const cz = opts?.centerXZ === false ? 0 : -aabb.center.z * scale;
    const minY = aabb.center.y - aabb.halfExtents.y;
    const cy = opts?.groundAtZero === false ? -aabb.center.y * scale : -minY * scale;
    modelEntity.setLocalPosition(cx, cy, cz);

    const yawDeg =
      ((opts?.rotationY ?? 0) + (meta?.forwardYawOffset ?? 0)) * (180 / Math.PI);
    if (Math.abs(yawDeg) > 0.01) {
      root.setLocalEulerAngles(0, yawDeg, 0);
    }

    if (opts?.position) {
      root.setLocalPosition(opts.position[0], opts.position[1], opts.position[2]);
    }

    calibratePlayCanvasMaterials(modelEntity, opts?.tintHex);

    let hasAnimations = false;
    const anims = resource.animations || [];
    if (anims.length > 0 && opts?.autoPlayAnim !== false) {
      hasAnimations = true;
      try {
        modelEntity.addComponent('anim', { activate: true, speed: 1.0 });
        const animComp = modelEntity.anim;
        let chosen = anims[0];
        if (typeof opts?.autoPlayAnim === 'string') {
          const q = opts.autoPlayAnim.toLowerCase();
          const found = anims.find((a) => a.name.toLowerCase().includes(q));
          if (found) chosen = found;
        }
        const firstTrack = chosen?.resource as pc.AnimTrack | undefined;
        if (animComp && firstTrack) {
          animComp.assignAnimation('Default', firstTrack, undefined, 1.0, true);
        }
      } catch {
        // Non-skeletal or static container
      }
    } else if (meta?.animUrls && opts?.autoPlayAnim !== false) {
      // Load external PlayCanvas multi-clip animation GLBs (e.g., Bitmoji Idle/Run/Jump/Win)
      hasAnimations = true;
      const entries = Object.entries(meta.animUrls);
      const preferred =
        typeof opts?.autoPlayAnim === 'string'
          ? entries.find(([k]) => k.toLowerCase().includes((opts.autoPlayAnim as string).toLowerCase()))?.[0]
          : entries[0]?.[0];
      for (const [clipName, clipUrl] of entries) {
        void this.assignExternalAnimGlb(app, modelEntity, clipName, clipUrl, clipName === preferred);
      }
    }

    const finalSize = new pc.Vec3(
      Math.max(0.3, rawW * scale),
      Math.max(0.3, rawH * scale),
      Math.max(0.3, rawD * scale)
    );

    // Optional Ammo.js 3D RigidBody & Box Collision attachment
    if (this.ammoReady && app.systems.rigidbody && app.systems.collision) {
      if (typeof opts?.dynamicPhysicsMass === 'number' && opts.dynamicPhysicsMass > 0) {
        this.attachDynamicBoxPhysics(root, finalSize, opts.dynamicPhysicsMass);
      } else if (opts?.staticCollider) {
        this.attachStaticBoxPhysics(root, finalSize);
      }
    }

    return {
      root,
      modelEntity,
      size: finalSize,
      hasAnimations,
    };
  }

  public attachDynamicBoxPhysics(entity: pc.Entity, size: pc.Vec3, mass = 2.5): void {
    if (!this.ammoReady) return;
    try {
      if (!entity.collision) {
        entity.addComponent('collision', {
          type: 'box',
          halfExtents: new pc.Vec3(size.x * 0.45, size.y * 0.48, size.z * 0.45),
        });
      }
      if (!entity.rigidbody) {
        entity.addComponent('rigidbody', {
          type: pc.BODYTYPE_DYNAMIC,
          mass,
          friction: 0.65,
          restitution: 0.32,
          linearDamping: 0.08,
          angularDamping: 0.14,
        });
      }
    } catch {
      // Safe fallback if entity already destroyed
    }
  }

  public attachStaticBoxPhysics(entity: pc.Entity, size: pc.Vec3): void {
    if (!this.ammoReady) return;
    try {
      if (!entity.collision) {
        entity.addComponent('collision', {
          type: 'box',
          halfExtents: new pc.Vec3(size.x * 0.5, size.y * 0.5, size.z * 0.5),
        });
      }
      if (!entity.rigidbody) {
        entity.addComponent('rigidbody', {
          type: pc.BODYTYPE_STATIC,
          friction: 0.75,
          restitution: 0.25,
        });
      }
    } catch {
      // Safe fallback
    }
  }

  /**
   * Loads an official PlayCanvas prefiltered PBR Env-Atlas PNG natively into PlayCanvas Engine v2.
   */
  public loadEnvAtlas(
    app: pc.AppBase,
    idOrUrl: string
  ): Promise<{ texture: pc.Texture; meta?: PlayCanvasEnvAtlasEntry }> {
    const isUrl = idOrUrl.startsWith('/') || idOrUrl.startsWith('http');
    const meta = isUrl ? undefined : getPlayCanvasEnvAtlasById(idOrUrl);
    const url = meta ? meta.url : idOrUrl;

    const existing = this.envAtlasPromises.get(url);
    if (existing) {
      return existing.then((texture) => ({ texture, meta }));
    }

    const promise = new Promise<pc.Texture>((resolve, reject) => {
      const asset = new pc.Asset(
        `EnvAtlas_${meta?.id || url}`,
        'texture',
        { url, filename: 'env-atlas.png' },
        {
          type: pc.TEXTURETYPE_RGBP,
          mipmaps: false,
          minFilter: pc.FILTER_LINEAR,
          magFilter: pc.FILTER_LINEAR,
          addressU: pc.ADDRESS_CLAMP_TO_EDGE,
          addressV: pc.ADDRESS_CLAMP_TO_EDGE,
        }
      );
      asset.once('load', () => {
        const tex = asset.resource as pc.Texture;
        tex.type = pc.TEXTURETYPE_RGBP;
        tex.mipmaps = false;
        resolve(tex);
      });
      asset.once('error', (err: string) => {
        this.envAtlasPromises.delete(url);
        reject(new Error(err || `Failed to load PlayCanvas env-atlas: ${url}`));
      });
      app.assets.add(asset);
      app.assets.load(asset);
    });

    this.envAtlasPromises.set(url, promise);
    return promise.then((texture) => ({ texture, meta }));
  }

  /**
   * Loads ANY real equirectangular .hdr RGBE file (bundled HDRIs, Poly Haven, or PlayCanvas Repo HDRIs)
   * and generates a GPU prefiltered PlayCanvas PBR Env-Atlas + Skybox Cubemap via `pc.EnvLighting`!
   */
  public loadHdrAsEnvAtlas(
    app: pc.AppBase,
    hdrUrl: string
  ): Promise<{ envAtlas: pc.Texture; skybox: pc.Texture }> {
    const existing = this.hdrAtlasPromises.get(hdrUrl);
    if (existing) return existing;

    const promise = new Promise<{ envAtlas: pc.Texture; skybox: pc.Texture }>((resolve, reject) => {
      const asset = new pc.Asset(
        `HDR_${hdrUrl.slice(-36)}`,
        'texture',
        { url: hdrUrl, filename: 'environment.hdr' },
        { mipmaps: false }
      );
      asset.once('load', () => {
        try {
          const source = asset.resource as pc.Texture;
          const skybox = pc.EnvLighting.generateSkyboxCubemap(source);
          const lightingSource = pc.EnvLighting.generateLightingSource(source);
          const envAtlas = pc.EnvLighting.generateAtlas(lightingSource);
          lightingSource.destroy();
          resolve({ envAtlas, skybox });
        } catch (e) {
          this.hdrAtlasPromises.delete(hdrUrl);
          reject(e instanceof Error ? e : new Error('Failed to generate PlayCanvas HDR EnvAtlas'));
        }
      });
      asset.once('error', (err: string) => {
        this.hdrAtlasPromises.delete(hdrUrl);
        reject(new Error(err || `Failed to load HDR environment: ${hdrUrl}`));
      });
      app.assets.add(asset);
      app.assets.load(asset);
    });

    this.hdrAtlasPromises.set(hdrUrl, promise);
    return promise;
  }

  public loadStandardTexture(app: pc.AppBase, url: string, srgb = true): Promise<pc.Texture> {
    const key = `${url}|${srgb}`;
    const existing = this.texturePromises.get(key);
    if (existing) return existing;

    const promise = new Promise<pc.Texture>((resolve, reject) => {
      const extMatch = url.match(/\.(png|jpg|jpeg|webp)/i);
      const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
      const asset = new pc.Asset(
        `Tex_${url.slice(-32)}`,
        'texture',
        { url, filename: `pbr.${ext}` },
        { srgb }
      );
      asset.once('load', () => {
        const tex = asset.resource as pc.Texture;
        tex.addressU = pc.ADDRESS_REPEAT;
        tex.addressV = pc.ADDRESS_REPEAT;
        tex.anisotropy = 4;
        resolve(tex);
      });
      asset.once('error', (err: string) => {
        this.texturePromises.delete(key);
        reject(new Error(err || `Failed to load texture: ${url}`));
      });
      app.assets.add(asset);
      app.assets.load(asset);
    });

    this.texturePromises.set(key, promise);
    return promise;
  }

  /**
   * Streams live Poly Haven or PlayCanvas Repo PBR texture maps directly onto active PlayCanvas ground/world surfaces.
   */
  public async applyLivePbrToWorld(
    app: pc.AppBase,
    worldRoot: pc.Entity,
    maps: { diffuseUrl?: string | null; normalUrl?: string | null; roughUrl?: string | null }
  ): Promise<boolean> {
    const [diffRes, normRes, roughRes] = await Promise.allSettled([
      maps.diffuseUrl ? this.loadStandardTexture(app, maps.diffuseUrl, true) : Promise.reject(),
      maps.normalUrl ? this.loadStandardTexture(app, maps.normalUrl, false) : Promise.reject(),
      maps.roughUrl ? this.loadStandardTexture(app, maps.roughUrl, false) : Promise.reject(),
    ]);

    const diffTex = diffRes.status === 'fulfilled' ? diffRes.value : null;
    const normTex = normRes.status === 'fulfilled' ? normRes.value : null;
    const roughTex = roughRes.status === 'fulfilled' ? roughRes.value : null;
    if (!diffTex && !normTex && !roughTex) return false;

    let applied = 0;
    const renders = worldRoot.findComponents('render') as pc.RenderComponent[];
    for (const r of renders) {
      const eName = (r.entity?.name || '').toLowerCase();
      const isGroundLike =
        /floor|ground|deck|lane|court|pitch|fairway|road|tarmac|asphalt|concrete|plaza|stage|arena|table/.test(
          eName
        );
      if (!isGroundLike && renders.length > 4) continue;

      for (const mi of r.meshInstances) {
        const mat = mi.material;
        if (mat instanceof pc.StandardMaterial) {
          if (diffTex) {
            mat.diffuse.set(1, 1, 1);
            mat.diffuseMap = diffTex;
            mat.diffuseMapTiling.set(6, 6);
          }
          if (normTex) {
            mat.normalMap = normTex;
            mat.normalMapTiling.set(6, 6);
            mat.bumpiness = 0.85;
          }
          if (roughTex) {
            mat.glossMap = roughTex;
            mat.glossMapChannel = 'r';
            mat.glossMapTiling.set(6, 6);
            mat.glossInvert = true;
            mat.gloss = 0.88;
          }
          mat.update();
          applied += 1;
        }
      }
    }

    // Fallback: apply to largest horizontal mesh if no named ground entity matched
    if (applied === 0 && renders.length > 0) {
      const firstMat = renders[0].meshInstances[0]?.material;
      if (firstMat instanceof pc.StandardMaterial && diffTex) {
        firstMat.diffuse.set(1, 1, 1);
        firstMat.diffuseMap = diffTex;
        if (normTex) firstMat.normalMap = normTex;
        firstMat.update();
        applied = 1;
      }
    }

    return applied > 0;
  }

  /**
   * Applies an HTMLZ 06_Textures_Skyboxes PNG image as a crisp unlit 360° sky dome inside the active world.
   */
  public async applySkyImageToWorld(
    app: pc.AppBase,
    worldRoot: pc.Entity,
    imageUrl: string
  ): Promise<pc.Entity | null> {
    try {
      const tex = await this.loadStandardTexture(app, imageUrl, true);
      tex.addressU = pc.ADDRESS_CLAMP_TO_EDGE;
      tex.addressV = pc.ADDRESS_CLAMP_TO_EDGE;
      const existing = worldRoot.findByName('HtmlzCustomSkyDome');
      if (existing) existing.destroy();

      const dome = new pc.Entity('HtmlzCustomSkyDome');
      dome.addComponent('render', { type: 'sphere', castShadows: false, receiveShadows: false });
      dome.setLocalScale(-340, 340, 340);
      const mat = new pc.StandardMaterial();
      mat.diffuse.set(0, 0, 0);
      mat.emissive.set(1, 1, 1);
      mat.emissiveMap = tex;
      mat.emissiveIntensity = 1.05;
      mat.useLighting = false;
      mat.useFog = false;
      mat.cull = pc.CULLFACE_NONE;
      mat.depthWrite = false;
      mat.update();
      if (dome.render) {
        for (const mi of dome.render.meshInstances) {
          mi.material = mat;
        }
      }
      worldRoot.addChild(dome);
      return dome;
    } catch {
      return null;
    }
  }

  public clearCache(): void {
    this.containerPromises.clear();
    this.gsplatPromises.clear();
    this.envAtlasPromises.clear();
    this.hdrAtlasPromises.clear();
    this.texturePromises.clear();
  }
}

export const playCanvasVault = new PlayCanvasAssetVault();
