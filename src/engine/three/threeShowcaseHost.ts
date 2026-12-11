import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type {
  EngineId,
  GamePhase,
  GameTemplate,
  HudSnapshot,
  LightingPresetId,
  StudioConfig,
} from '../../types/game';
import { getSceneManifest } from '../../data/sceneManifest';
import { UnifiedInputController } from '../input';
import { createAtmosphericSky } from './shaders';
import { pbrLab } from './pbrTextureLab';
import { glbVault } from './glbVault';
import { OpenWorldThreeModule, type ThreeGameContext, type ThreeShowcaseModule } from './openWorldThree';
import { VelocityDriftThreeModule } from './velocityDriftThree';
import { InteractiveXpThreeModule } from './interactiveXpThree';
import { FpsArenaThreeModule, UfcOctagonThreeModule } from './combatShowcaseThree';
import {
  BasketballCourtThreeModule,
  BowlingAlleyThreeModule,
  GolfTourThreeModule,
  SoccerStadiumThreeModule,
} from './sportsShowcaseThree';
import {
  ApexStriderThreeModule,
  BikeDownhillThreeModule,
  SkateParkThreeModule,
  ThermalsWingsThreeModule,
} from './mobilityShowcaseThree';
import {
  AegisBastionThreeModule,
  IronCrucibleThreeModule,
  KineticLabyrinthThreeModule,
  MonolithForgeThreeModule,
  PrismCascadeThreeModule,
  PulseCorridorThreeModule,
  StarfallVanguardThreeModule,
} from './arcadeShowcaseThree';

import { isPlayCanvasFlagshipEngine } from '../playcanvasHost';

export const THREE_SHOWCASE_ENGINES = new Set<EngineId>([
  'ufc-octagon',
  'bowling-alley',
  'golf-tour',
  'basketball-court',
  'soccer-stadium',
  'skate-park',
  'bike-downhill',
  'apex-strider',
  'thermals-wings',
  'kinetic-labyrinth',
  'pulse-corridor',
  'prism-cascade',
  'monolith-forge',
]);

export function isThreeShowcaseTemplate(template: GameTemplate): boolean {
  if (isPlayCanvasFlagshipEngine(template.engineId)) return false;
  return THREE_SHOWCASE_ENGINES.has(template.engineId);
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(renderer);
  } catch {
    return true;
  }
}

function createThreeModule(engineId: EngineId): ThreeShowcaseModule {
  switch (engineId) {
    case 'open-world':
      return new OpenWorldThreeModule();
    case 'velocity-drift':
      return new VelocityDriftThreeModule();
    case 'interactive-xp':
      return new InteractiveXpThreeModule();
    case 'fps-arena':
      return new FpsArenaThreeModule();
    case 'ufc-octagon':
      return new UfcOctagonThreeModule();
    case 'bowling-alley':
      return new BowlingAlleyThreeModule();
    case 'golf-tour':
      return new GolfTourThreeModule();
    case 'basketball-court':
      return new BasketballCourtThreeModule();
    case 'soccer-stadium':
      return new SoccerStadiumThreeModule();
    case 'skate-park':
      return new SkateParkThreeModule();
    case 'bike-downhill':
      return new BikeDownhillThreeModule();
    case 'apex-strider':
      return new ApexStriderThreeModule();
    case 'thermals-wings':
      return new ThermalsWingsThreeModule();
    case 'starfall-vanguard':
      return new StarfallVanguardThreeModule();
    case 'iron-crucible':
      return new IronCrucibleThreeModule();
    case 'aegis-bastion':
      return new AegisBastionThreeModule();
    case 'kinetic-labyrinth':
      return new KineticLabyrinthThreeModule();
    case 'pulse-corridor':
      return new PulseCorridorThreeModule();
    case 'prism-cascade':
      return new PrismCascadeThreeModule();
    case 'monolith-forge':
      return new MonolithForgeThreeModule();
    default:
      return new OpenWorldThreeModule();
  }
}

// Balanced Cinematic PBR Lighting Presets (eliminates washed-out white glare while preserving rich shadow depth)
const LIGHT_MOODS: Record<
  LightingPresetId,
  { keyHex: string; keyInt: number; fillHex: string; fillInt: number; hemiSky: string; hemiGnd: string; envInt: number }
> = {
  'atelier-warm': {
    keyHex: '#FFE8C2',
    keyInt: 1.42,
    fillHex: '#7CC0F5',
    fillInt: 0.54,
    hemiSky: '#C7D9F2',
    hemiGnd: '#1A2130',
    envInt: 0.54,
  },
  'tungsten-cool': {
    keyHex: '#D8EEFF',
    keyInt: 1.36,
    fillHex: '#38BDF8',
    fillInt: 0.58,
    hemiSky: '#B8DCF7',
    hemiGnd: '#121B2A',
    envInt: 0.52,
  },
  'solar-forge': {
    keyHex: '#FFC98B',
    keyInt: 1.48,
    fillHex: '#F97316',
    fillInt: 0.5,
    hemiSky: '#F2CCA0',
    hemiGnd: '#221514',
    envInt: 0.56,
  },
  'deep-eclipse': {
    keyHex: '#C4D4FF',
    keyInt: 1.24,
    fillHex: '#A855F7',
    fillInt: 0.62,
    hemiSky: '#7C88D6',
    hemiGnd: '#0D0E1E',
    envInt: 0.58,
  },
};

export interface ThreeHostCallbacks {
  onHudUpdate: (snapshot: Partial<HudSnapshot>) => void;
  onRunFinished: (outcome: 'gameover' | 'victory', finalScore: number, bannerText?: string) => void;
  onContextLost: (lost: boolean) => void;
}

/**
 * Unified Three.js WebGL2 Real-Asset PBR + Photographic HDRI + Selective HDR Bloom Host.
 * Powers all 20 3D & Interactive GameWave worlds with zero glare and live Asset Library injection.
 */
export class ThreeShowcaseHost {
  private canvas: HTMLCanvasElement;
  private input: UnifiedInputController;
  private callbacks: ThreeHostCallbacks;

  private renderer: THREE.WebGLRenderer | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private fallbackEnvTex: THREE.Texture | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.15, 420);
  private worldGroup = new THREE.Group();
  private injectedPropsGroup = new THREE.Group();
  private skyMesh: THREE.Mesh | null = null;
  private skyUniforms: Record<string, THREE.IUniform> | null = null;

  private keyLight = new THREE.DirectionalLight('#FFE8C2', 1.42);
  private rimLight = new THREE.DirectionalLight('#F59E0B', 0.54);
  private hemiLight = new THREE.HemisphereLight('#C7D9F2', '#1A2130', 0.42);

  private activeModule: ThreeShowcaseModule | null = null;
  private currentTemplate: GameTemplate | null = null;
  private currentStudio: StudioConfig | null = null;
  private hdriRequestSeq = 0;

  private phase: GamePhase = 'title';
  private active = false;
  private isSoftwareGl = false;
  private shakeIntensity = 0;
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private destroyed = false;
  private resizeObserver: ResizeObserver | null = null;

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost(true);
  };
  private onContextRestored = () => {
    this.callbacks.onContextLost(false);
  };

  constructor(
    canvas: HTMLCanvasElement,
    input: UnifiedInputController,
    callbacks: ThreeHostCallbacks
  ) {
    this.canvas = canvas;
    this.input = input;
    this.callbacks = callbacks;
  }

  public init(): void {
    this.isSoftwareGl = detectSoftwareGl();
    this.canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored);

    const renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !this.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;
    glbVault.attachRenderer(renderer);

    // Instant non-glare fallback IBL before real photographic Poly Haven HDRI finishes loading
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    this.fallbackEnvTex = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.fallbackEnvTex;
    this.scene.environmentIntensity = 0.54;
    roomEnv.dispose();
    pmrem.dispose();

    // Balanced 3-Point Cinema PBR Lighting Rig with Soft Shadows
    this.keyLight.position.set(24, 34, 20);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 130;
    const d = 52;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.025;

    this.rimLight.position.set(-22, 16, -26);
    this.scene.add(this.keyLight, this.rimLight, this.hemiLight, this.worldGroup, this.injectedPropsGroup);

    // High-Threshold Selective HDR UnrealBloom (only true emissives glow — zero whiteout glare!)
    if (!this.isSoftwareGl) {
      const composer = new EffectComposer(renderer);
      const renderPass = new RenderPass(this.scene, this.camera);
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.16,
        0.34,
        0.98
      );
      const outputPass = new OutputPass();
      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(outputPass);
      this.composer = composer;
      this.bloomPass = bloomPass;
    }

    this.syncSize();
    this.resizeObserver = new ResizeObserver(() => this.syncSize());
    if (this.canvas.parentElement) {
      this.resizeObserver.observe(this.canvas.parentElement);
    }

    this.lastTs = performance.now();
    this.scheduleNextFrame();
  }

  public syncSize(): void {
    if (!this.renderer) return;
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    if (w <= 0 || h <= 0) return;

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.bloomPass?.setSize(w, h);
  }

  public setActive(active: boolean): void {
    this.active = active;
    if (active) {
      this.syncSize();
    }
  }

  public setPhase(phase: GamePhase): void {
    const prev = this.phase;
    this.phase = phase;
    if (phase === 'playing' && (prev === 'title' || prev === 'gameover' || prev === 'victory')) {
      this.input.clearAll();
      this.activeModule?.startRun();
    }
  }

  public restartRun(): void {
    this.input.clearAll();
    this.phase = 'playing';
    this.shakeIntensity = 0;
    this.activeModule?.startRun();
  }

  /**
   * Live Asset Library action: swaps the active photographic Poly Haven HDRI IBL map in real time!
   */
  public applyHdriEnvironment(hdriIdOrUrl: string): void {
    if (!this.renderer) return;
    const reqId = ++this.hdriRequestSeq;
    pbrLab
      .loadHdriEnvironment(this.renderer, hdriIdOrUrl)
      .then((envTex) => {
        if (this.destroyed || reqId !== this.hdriRequestSeq) return;
        this.scene.environment = envTex;
      })
      .catch(() => {
        // Keep balanced RoomEnvironment fallback cleanly
      });
  }

  /**
   * Live Asset Library action: drops any bundled 61-GLB or live Poly Haven 3D model into the current world!
   */
  public async injectLibraryProp(assetIdOrUrl: string, targetSize = 3.2): Promise<void> {
    const rig = await glbVault.spawnNormalizedAsset(assetIdOrUrl, { targetSize });
    if (this.destroyed) return;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    forward.y = 0;
    if (forward.lengthSq() < 0.001) forward.set(0, 0, -1);
    forward.normalize();
    const dropPos = this.camera.position.clone().addScaledVector(forward, 9.5);
    rig.root.position.set(dropPos.x, 0.05, dropPos.z);
    this.injectedPropsGroup.add(rig.root);
  }

  /**
   * Live Asset Library action: applies a live photoscanned Poly Haven PBR texture set to ground surfaces!
   */
  public async applyLiveGroundPbr(polyHavenId: string): Promise<boolean> {
    let applied = false;
    const candidates: THREE.MeshStandardMaterial[] = [];
    this.worldGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (mesh.receiveShadow && mesh.material instanceof THREE.MeshStandardMaterial) {
          candidates.push(mesh.material);
        }
      }
    });
    if (candidates.length > 0) {
      applied = await pbrLab.applyLivePolyHavenPbr(candidates[0], polyHavenId, [8, 8]);
    }
    return applied;
  }

  private clearWorld(): void {
    if (this.activeModule) {
      this.activeModule.dispose();
      this.activeModule = null;
    }
    if (this.skyMesh) {
      this.scene.remove(this.skyMesh);
      this.skyMesh.geometry.dispose();
      (this.skyMesh.material as THREE.Material).dispose();
      this.skyMesh = null;
      this.skyUniforms = null;
    }

    this.worldGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (mesh.userData?.proceduralDisposable) {
          mesh.geometry?.dispose();
        }
      }
    });
    while (this.worldGroup.children.length > 0) {
      this.worldGroup.remove(this.worldGroup.children[0]);
    }
    while (this.injectedPropsGroup.children.length > 0) {
      this.injectedPropsGroup.remove(this.injectedPropsGroup.children[0]);
    }
  }

  public loadTemplate(template: GameTemplate, studio: StudioConfig, startImmediately = false): void {
    this.clearWorld();
    this.currentTemplate = template;
    this.currentStudio = { ...studio };
    this.phase = startImmediately ? 'playing' : 'title';
    this.shakeIntensity = 0;

    this.camera.rotation.set(0, 0, 0);
    this.camera.rotation.order = 'XYZ';
    this.camera.fov = studio.cameraFov;
    this.camera.updateProjectionMatrix();

    this.applyAtmosphere(template, studio);

    // Stream the exact photographic Poly Haven HDRI matched to this game's Scene Manifest
    const manifest = getSceneManifest(template.engineId);
    this.applyHdriEnvironment(manifest.hdriId);

    const mod = createThreeModule(template.engineId);
    const ctx: ThreeGameContext = {
      scene: this.scene,
      camera: this.camera,
      worldGroup: this.worldGroup,
      template,
      studio,
      isSoftwareGl: this.isSoftwareGl,
      triggerShake: (amount: number) => {
        this.shakeIntensity = Math.min(1.0, Math.max(this.shakeIntensity, amount));
      },
      reportHud: (partial) => {
        this.callbacks.onHudUpdate({ ...partial, phase: this.phase });
      },
      finishRun: (outcome, finalScore, bannerText) => {
        this.phase = outcome;
        this.callbacks.onRunFinished(outcome, finalScore, bannerText);
      },
    };

    mod.mount(ctx);
    this.activeModule = mod;
    if (startImmediately) {
      mod.startRun();
    }
  }

  public applyStudio(config: StudioConfig): void {
    this.currentStudio = { ...config };
    if (this.currentTemplate) {
      this.applyAtmosphere(this.currentTemplate, config);
    }
    this.activeModule?.applyStudio(config);
  }

  private applyAtmosphere(template: GameTemplate, studio: StudioConfig): void {
    const mood = LIGHT_MOODS[studio.lightingId] ?? LIGHT_MOODS['atelier-warm'];
    this.keyLight.color.set(mood.keyHex);
    this.keyLight.intensity = mood.keyInt;
    this.rimLight.color.set(studio.accentHex || mood.fillHex);
    this.rimLight.intensity = mood.fillInt;
    this.hemiLight.color.set(mood.hemiSky);
    this.hemiLight.groundColor.set(mood.hemiGnd);
    this.hemiLight.intensity = 0.42;
    this.scene.environmentIntensity = mood.envInt;

    if (this.renderer) {
      this.renderer.toneMappingExposure = Math.min(1.08, Math.max(0.62, studio.exposure * 0.96));
    }

    this.scene.fog = new THREE.FogExp2(
      template.palette.fog || '#0A0F1A',
      0.002 + studio.fogScale * 0.0072
    );

    if (this.skyMesh) {
      this.scene.remove(this.skyMesh);
      this.skyMesh.geometry.dispose();
      (this.skyMesh.material as THREE.Material).dispose();
    }
    const sky = createAtmosphericSky(template.palette.sky, studio.accentHex, studio.lightingId);
    this.skyMesh = sky.mesh;
    this.skyUniforms = sky.uniforms;
    this.scene.add(sky.mesh);
  }

  private scheduleNextFrame(): void {
    if (this.destroyed) return;
    if (this.isSoftwareGl) {
      this.rafId = window.setTimeout(() => {
        if (!this.destroyed) {
          this.rafId = requestAnimationFrame(this.loop);
        }
      }, 45) as unknown as number;
    } else {
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  private loop = (ts: number): void => {
    if (this.destroyed) return;
    const rawDt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    const dt = Math.min(Math.max(rawDt, 0.0001), 0.05);

    if (this.active && this.renderer) {
      if (this.phase !== 'paused') {
        this.elapsed += dt;
        if (this.skyUniforms) {
          this.skyUniforms.uTime.value = this.elapsed;
        }
        if (this.skyMesh) {
          this.skyMesh.position.copy(this.camera.position);
        }

        this.activeModule?.update(dt, this.input.state, this.phase);

        if (this.shakeIntensity > 0.005) {
          this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity * 0.4;
          this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.4;
          this.shakeIntensity *= Math.exp(-10 * dt);
        }
      }

      this.input.endFrame(dt);

      if (this.composer && !this.isSoftwareGl) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }

    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.rafId);
    this.resizeObserver?.disconnect();
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.clearWorld();
    this.fallbackEnvTex?.dispose();
    this.composer?.dispose();
    this.renderer?.dispose();
    this.renderer = null;
  }
}
