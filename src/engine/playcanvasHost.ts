import * as pc from 'playcanvas';
import { BUNDLED_HDRI_ENVIRONMENTS, PBR_SURFACE_LIBRARY } from '../data/assetLibrary';
import type {
  EngineId,
  GamePhase,
  GameTemplate,
  HudSnapshot,
  LightingPresetId,
  StudioConfig,
} from '../types/game';
import type { EngineContext, PlayableEngineModule } from './engineTypes';
import { PbrFactory, ParticlePool, hexToColor } from './pbrFactory';
import { ShowcaseAtmosphere } from './showcaseAtmosphere';
import { AtelierBloomPostEffect } from './playcanvasBloom';
import { UnifiedInputController } from './input';
import { KineticLabyrinthEngine } from './games/kineticLabyrinth';
import { ApexStriderEngine } from './games/apexStrider';
import { PulseCorridorEngine } from './games/pulseCorridor';
import { ThermalsWingsEngine } from './games/thermalsWings';
import { PrismCascadeEngine } from './games/prismCascade';
import { MonolithForgeEngine } from './games/monolithForge';
import { SkateParkEngine } from './games/skatePark';
import { BikeDownhillEngine } from './games/bikeDownhill';
import { UfcOctagonEngine } from './games/ufcOctagon';
import { BowlingAlleyEngine } from './games/bowlingAlley';
import { GolfTourEngine } from './games/golfTour';
import { BasketballCourtEngine } from './games/basketballCourt';
import { SoccerStadiumEngine } from './games/soccerStadium';
import { playCanvasVault } from './playcanvasAssetVault';
import {
  AutoExposureEffectScript,
  DynamicSkyEffectScript,
  Grid,
  LensFlareEffectScript,
  PLAYCANVAS_OFFICIAL_ESM_SCRIPTS,
  ProceduralSky,
  ShadowCatcher,
  SmaaEffectScript,
} from './playcanvasScriptsRegistry';
import {
  PlayCanvasAceDogfightEngine,
  PlayCanvasCastleSiegeEngine,
  PlayCanvasFpsCompoundEngine,
  PlayCanvasHyperDriftEngine,
  PlayCanvasIslandSupercarEngine,
  PlayCanvasLabCrucibleEngine,
  PlayCanvasShowroomConcoursEngine,
} from './games/playcanvasFlagshipGames';
import {
  HtmlzCyberpunkDriveEngine,
  HtmlzFjordSeaplaneEngine,
  HtmlzOceanDriveEngine,
  HtmlzScorchPodracerEngine,
  HtmlzShinobiDuelEngine,
  HtmlzTacticalWarehouseEngine,
} from './games/htmlzFeaturedWorlds';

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

function createEngineInstance(engineId: EngineId): PlayableEngineModule {
  switch (engineId) {
    case 'velocity-drift':
      return new PlayCanvasHyperDriftEngine();
    case 'starfall-vanguard':
      return new PlayCanvasAceDogfightEngine();
    case 'kinetic-labyrinth':
      return new KineticLabyrinthEngine();
    case 'aegis-bastion':
      return new PlayCanvasCastleSiegeEngine();
    case 'apex-strider':
      return new ApexStriderEngine();
    case 'pulse-corridor':
      return new PulseCorridorEngine();
    case 'iron-crucible':
      return new PlayCanvasLabCrucibleEngine();
    case 'thermals-wings':
      return new ThermalsWingsEngine();
    case 'prism-cascade':
      return new PrismCascadeEngine();
    case 'monolith-forge':
      return new MonolithForgeEngine();
    case 'open-world':
      return new PlayCanvasIslandSupercarEngine();
    case 'fps-arena':
      return new PlayCanvasFpsCompoundEngine();
    case 'skate-park':
      return new SkateParkEngine();
    case 'bike-downhill':
      return new BikeDownhillEngine();
    case 'ufc-octagon':
      return new UfcOctagonEngine();
    case 'bowling-alley':
      return new BowlingAlleyEngine();
    case 'golf-tour':
      return new GolfTourEngine();
    case 'basketball-court':
      return new BasketballCourtEngine();
    case 'soccer-stadium':
      return new SoccerStadiumEngine();
    case 'interactive-xp':
      return new PlayCanvasShowroomConcoursEngine();
    case 'htmlz-tactical-warehouse':
      return new HtmlzTacticalWarehouseEngine();
    case 'htmlz-cyberpunk-drive':
      return new HtmlzCyberpunkDriveEngine();
    case 'htmlz-shinobi-duel':
      return new HtmlzShinobiDuelEngine();
    case 'htmlz-scorch-podracer':
      return new HtmlzScorchPodracerEngine();
    case 'htmlz-fjord-seaplane':
      return new HtmlzFjordSeaplaneEngine();
    case 'htmlz-ocean-drive':
      return new HtmlzOceanDriveEngine();
    default:
      return new PlayCanvasHyperDriftEngine();
  }
}

const NATIVE_2D_ENGINES = new Set<EngineId>([
  '2d-rally',
  '2d-breaker',
  '2d-fighter',
  '2d-hockey',
  '2d-dungeon',
  '2d-cascade',
]);

export function isPlayCanvasFlagshipEngine(engineId: EngineId): boolean {
  return !NATIVE_2D_ENGINES.has(engineId);
}

function getDefaultPlayCanvasEnvId(engineId: EngineId): string {
  switch (engineId) {
    case 'fps-arena':
    case 'htmlz-tactical-warehouse':
    case 'iron-crucible':
    case 'ufc-octagon':
    case 'basketball-court':
      return 'pc-studio';
    case 'starfall-vanguard':
    case 'aegis-bastion':
    case 'thermals-wings':
    case 'bike-downhill':
    case 'monolith-forge':
    case 'htmlz-fjord-seaplane':
    case 'htmlz-scorch-podracer':
      return 'pc-table-mountain';
    case 'open-world':
    case 'golf-tour':
    case 'soccer-stadium':
    case 'skate-park':
    case 'htmlz-ocean-drive':
    case 'htmlz-shinobi-duel':
      return 'pc-morning';
    case 'velocity-drift':
    case 'apex-strider':
      return 'pc-helipad';
    case 'interactive-xp':
      return 'pc-car-showroom';
    case 'pulse-corridor':
    case 'prism-cascade':
    case 'bowling-alley':
    case 'htmlz-cyberpunk-drive':
      return 'pc-area-lights';
    case 'kinetic-labyrinth':
      return 'pc-product-studio';
    default:
      return 'pc-helipad';
  }
}

interface LightingRigSpec {
  keyColor: string;
  keyIntensity: number;
  fillColor: string;
  fillIntensity: number;
  rimColor: string;
  rimIntensity: number;
  ambientHex: string;
}

const LIGHTING_PRESETS: Record<LightingPresetId, LightingRigSpec> = {
  'atelier-warm': {
    keyColor: '#FFF3DC',
    keyIntensity: 2.25,
    fillColor: '#8EC5FF',
    fillIntensity: 0.72,
    rimColor: '#FBBF24',
    rimIntensity: 0.92,
    ambientHex: '#42526E',
  },
  'tungsten-cool': {
    keyColor: '#EEF6FF',
    keyIntensity: 2.15,
    fillColor: '#6EA8E5',
    fillIntensity: 0.78,
    rimColor: '#38BDF8',
    rimIntensity: 0.95,
    ambientHex: '#3A4F6E',
  },
  'solar-forge': {
    keyColor: '#FFE0B2',
    keyIntensity: 2.38,
    fillColor: '#9C7A8C',
    fillIntensity: 0.65,
    rimColor: '#FB923C',
    rimIntensity: 1.02,
    ambientHex: '#4E3A36',
  },
  'deep-eclipse': {
    keyColor: '#DCE6FF',
    keyIntensity: 1.85,
    fillColor: '#6D63C9',
    fillIntensity: 0.62,
    rimColor: '#C084FC',
    rimIntensity: 1.05,
    ambientHex: '#2C2A4F',
  },
};

export interface HostCallbacks {
  onHudUpdate: (snapshot: Partial<HudSnapshot>) => void;
  onRunFinished: (outcome: 'gameover' | 'victory', finalScore: number, bannerText?: string) => void;
  onContextLost: (lost: boolean) => void;
}

export class PlayCanvasHost {
  public readonly input = new UnifiedInputController();

  private canvas: HTMLCanvasElement;
  private callbacks: HostCallbacks;
  private app: pc.AppBase | null = null;
  private cameraFrame: pc.CameraFrame | null = null;
  private pbr: PbrFactory | null = null;
  private envAtlas: pc.Texture | null = null;
  private cameraEntity: pc.Entity | null = null;
  private keyLight: pc.Entity | null = null;
  private fillLight: pc.Entity | null = null;
  private rimLight: pc.Entity | null = null;
  private bounceLight: pc.Entity | null = null;
  private heroPointLight: pc.Entity | null = null;
  private worldRoot: pc.Entity | null = null;
  private scriptHostEntity: pc.Entity | null = null;
  private activeOfficialScripts = new Set<string>();
  private activeEngine: PlayableEngineModule | null = null;
  private atmosphere: ShowcaseAtmosphere | null = null;
  private particles: ParticlePool | null = null;
  private currentTemplate: GameTemplate | null = null;
  private currentStudio: StudioConfig | null = null;
  private activeEnvAtlasId: string | null = null;

  private ammoEnabled = false;
  private ssaoEnabled = true;
  private hdrBloomEnabled = true;
  private phase: GamePhase = 'title';
  private suspended = false;
  private isSoftwareGl = false;
  private shakeIntensity = 0;
  private hitstopTimer = 0;
  private destroyed = false;
  private resizeObserver: ResizeObserver | null = null;

  private onCanvasContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextLost(true);
  };

  private onCanvasContextRestored = (): void => {
    this.callbacks.onContextLost(false);
  };

  constructor(canvas: HTMLCanvasElement, callbacks: HostCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
  }

  public async init(): Promise<void> {
    this.isSoftwareGl = detectSoftwareGl();
    this.canvas.addEventListener('webglcontextlost', this.onCanvasContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.onCanvasContextRestored);

    // Pre-initialize Draco, Basis, and Ammo.js WASM 3D Physics before AppBase boots
    playCanvasVault.ensureDracoConfigured();
    const [device, ammoOk] = await Promise.all([
      pc.createGraphicsDevice(this.canvas, {
        deviceTypes: [pc.DEVICETYPE_WEBGL2],
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      }),
      playCanvasVault.ensureAmmoPhysicsLoaded(),
    ]);

    if (this.destroyed) {
      device.destroy();
      return;
    }

    this.ammoEnabled = ammoOk;
    device.maxPixelRatio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);

    // Complete PlayCanvas Engine v2.24.3 Subsystem & ResourceHandler Suite
    const options = new pc.AppOptions();
    options.graphicsDevice = device;
    options.lightmapper = pc.Lightmapper;
    options.batchManager = pc.BatchManager;
    options.xr = pc.XrManager;
    options.soundManager = new pc.SoundManager();
    options.keyboard = new pc.Keyboard(window);
    options.mouse = new pc.Mouse(this.canvas);
    options.touch = new pc.TouchDevice(this.canvas);
    options.gamepads = new pc.GamePads();
    options.elementInput = new pc.ElementInput(this.canvas);

    options.componentSystems = [
      pc.RenderComponentSystem,
      pc.CameraComponentSystem,
      pc.LightComponentSystem,
      pc.AnimComponentSystem,
      pc.ScriptComponentSystem,
      pc.GSplatComponentSystem,
      pc.ParticleSystemComponentSystem,
      pc.SoundComponentSystem,
      pc.AudioListenerComponentSystem,
      pc.ScreenComponentSystem,
      pc.ElementComponentSystem,
      pc.LayoutGroupComponentSystem,
      pc.LayoutChildComponentSystem,
      pc.ButtonComponentSystem,
      pc.ScrollViewComponentSystem,
      pc.ScrollbarComponentSystem,
      pc.SpriteComponentSystem,
      pc.ZoneComponentSystem,
      ...(ammoOk
        ? [pc.RigidBodyComponentSystem, pc.CollisionComponentSystem, pc.JointComponentSystem]
        : []),
    ];

    options.resourceHandlers = [
      pc.RenderHandler,
      pc.AnimationHandler,
      pc.AnimClipHandler,
      pc.AnimStateGraphHandler,
      pc.ModelHandler,
      pc.MaterialHandler,
      pc.TextureHandler,
      pc.TextHandler,
      pc.JsonHandler,
      pc.AudioHandler,
      pc.ScriptHandler,
      pc.SceneHandler,
      pc.CubemapHandler,
      pc.HtmlHandler,
      pc.CssHandler,
      pc.ShaderHandler,
      pc.HierarchyHandler,
      pc.FolderHandler,
      pc.FontHandler,
      pc.BinaryHandler,
      pc.TextureAtlasHandler,
      pc.SpriteHandler,
      pc.TemplateHandler,
      pc.ContainerHandler,
      pc.GSplatHandler,
    ];

    const app = new pc.AppBase(this.canvas);
    app.init(options);
    app.setCanvasFillMode(pc.FILLMODE_NONE);
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    this.app = app;

    if (ammoOk && app.systems.rigidbody) {
      app.systems.rigidbody.gravity.set(0, -9.81, 0);
    }

    // Procedural Studio IBL fallback while real PlayCanvas Env-Atlas streams in
    this.pbr = new PbrFactory(device);
    this.envAtlas = this.pbr.generateStudioEnvAtlas();
    app.scene.envAtlas = this.envAtlas;
    app.scene.skyboxIntensity = 0.54;
    app.scene.exposure = 0.88;

    // Camera Entity with Spatial AudioListener + PlayCanvas Engine v2 CameraFrame HDR Pipeline
    const cam = new pc.Entity('AtelierCamera');
    cam.addComponent('camera', {
      clearColor: hexToColor('#090B10'),
      fov: 60,
      nearClip: 0.25,
      farClip: 480,
      toneMapping: this.isSoftwareGl ? pc.TONEMAP_ACES : pc.TONEMAP_LINEAR,
    });
    cam.addComponent('audiolistener');
    cam.addComponent('script');
    cam.setPosition(0, 6, 12);
    cam.lookAt(0, 0, 0);
    app.root.addChild(cam);
    this.cameraEntity = cam;

    if (!this.isSoftwareGl && cam.camera) {
      try {
        const frame = new pc.CameraFrame(app, cam.camera);
        frame.rendering.toneMapping = pc.TONEMAP_ACES2;
        frame.rendering.sharpness = 0.2;
        frame.rendering.samples = 2;

        // Balanced cinematic HDR Bloom (subtle highlight halo without glare)
        frame.bloom.intensity = 0.022;
        frame.bloom.blurLevel = 12;
        frame.bloom.threshold = 0.88;

        // PlayCanvas Engine v2 Screen-Space Ambient Occlusion (SSAO)
        frame.ssao.type = pc.SSAOTYPE_LIGHTING;
        frame.ssao.intensity = 0.38;
        frame.ssao.radius = 24;
        frame.ssao.samples = 12;
        frame.ssao.power = 5;
        frame.ssao.blurEnabled = true;

        // Subtle cinematic vignette & color grading
        frame.vignette.intensity = 0.2;
        frame.vignette.inner = 0.65;
        frame.vignette.outer = 1.28;
        frame.grading.contrast = 1.03;
        frame.grading.saturation = 1.04;

        frame.update();
        this.cameraFrame = frame;
      } catch {
        // Fallback if hardware float render target isn't supported
        cam.camera.toneMapping = pc.TONEMAP_ACES;
        if (cam.camera.postEffects) {
          cam.camera.postEffects.addEffect(new AtelierBloomPostEffect(device));
        }
      }
    }

    // Persistent host entity for live-toggled Official PlayCanvas ESM World Scripts (Grid, DynamicSky, ShadowCatcher)
    const scriptHost = new pc.Entity('PlayCanvasOfficialScriptsHost');
    scriptHost.addComponent('script');
    app.root.addChild(scriptHost);
    this.scriptHostEntity = scriptHost;

    // 4-Point Cinema Lighting Rig + Dynamic Hero Point Light
    const key = new pc.Entity('KeyLight');
    key.addComponent('light', {
      type: 'directional',
      color: hexToColor('#FFE8C2'),
      intensity: 1.55,
      castShadows: !this.isSoftwareGl,
      shadowDistance: 72,
      shadowResolution: 2048,
      shadowBias: 0.18,
      normalOffsetBias: 0.035,
      shadowType: pc.SHADOW_PCF5_32F,
    });
    key.setEulerAngles(48, 32, 0);
    app.root.addChild(key);
    this.keyLight = key;

    const fill = new pc.Entity('FillLight');
    fill.addComponent('light', {
      type: 'directional',
      color: hexToColor('#6EA8E5'),
      intensity: 0.68,
      castShadows: false,
    });
    fill.setEulerAngles(28, -135, 0);
    app.root.addChild(fill);
    this.fillLight = fill;

    const rim = new pc.Entity('RimLight');
    rim.addComponent('light', {
      type: 'directional',
      color: hexToColor('#F59E0B'),
      intensity: 1.05,
      castShadows: false,
    });
    rim.setEulerAngles(-24, 175, 0);
    app.root.addChild(rim);
    this.rimLight = rim;

    const bounce = new pc.Entity('GroundBounceLight');
    bounce.addComponent('light', {
      type: 'directional',
      color: hexToColor('#2B3952'),
      intensity: 0.34,
      castShadows: false,
    });
    bounce.setEulerAngles(-75, 45, 0);
    app.root.addChild(bounce);
    this.bounceLight = bounce;

    const heroPt = new pc.Entity('HeroAccentLight');
    heroPt.addComponent('light', {
      type: 'point',
      color: hexToColor('#F59E0B'),
      intensity: 1.35,
      range: 26,
      castShadows: false,
    });
    heroPt.setPosition(0, 5, 4);
    app.root.addChild(heroPt);
    this.heroPointLight = heroPt;

    this.input.attach();
    this.input.attachCanvas(this.canvas);
    this.syncCanvasSize();

    this.resizeObserver = new ResizeObserver(() => {
      this.syncCanvasSize();
    });
    if (this.canvas.parentElement) {
      this.resizeObserver.observe(this.canvas.parentElement);
    }

    app.on('update', (rawDt: number) => {
      this.tick(rawDt);
    });
    app.start();
  }

  public syncCanvasSize(): void {
    if (!this.app) return;
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    if (w > 0 && h > 0) {
      this.app.resizeCanvas(w, h);
    }
  }

  public loadTemplate(template: GameTemplate, studio: StudioConfig, startImmediately = false): void {
    if (!this.app || !this.pbr || !this.cameraEntity) return;

    // Tear down prior engine, atmosphere & world entities while keeping WebGL device alive
    if (this.activeEngine) {
      this.activeEngine.dispose();
      this.activeEngine = null;
    }
    if (this.atmosphere) {
      this.atmosphere.dispose();
      this.atmosphere = null;
    }
    if (this.worldRoot) {
      this.worldRoot.destroy();
      this.worldRoot = null;
    }
    this.pbr.clearSceneResources();
    this.particles = null;
    this.shakeIntensity = 0;
    this.hitstopTimer = 0;

    this.currentTemplate = template;
    this.currentStudio = { ...studio };
    this.phase = startImmediately ? 'playing' : 'title';

    const root = new pc.Entity(`World_${template.id}`);
    this.app.root.addChild(root);
    this.worldRoot = root;

    // Attach an invisible Ammo.js static floor collider at y=0 so dropped rigid-body props collide and bounce naturally
    if (this.ammoEnabled && this.app.systems.rigidbody && this.app.systems.collision) {
      const staticFloor = new pc.Entity('AmmoStaticWorldFloor');
      staticFloor.setPosition(0, -0.5, 0);
      staticFloor.addComponent('collision', {
        type: 'box',
        halfExtents: new pc.Vec3(220, 0.5, 220),
      });
      staticFloor.addComponent('rigidbody', {
        type: pc.BODYTYPE_STATIC,
        friction: 0.78,
        restitution: 0.34,
      });
      root.addChild(staticFloor);
    }

    this.applySceneAtmosphere(template, studio);

    // Mount 360° procedural SkyDome, horizon vistas & drifting volumetric motes
    this.atmosphere = new ShowcaseAtmosphere(this.app, root, this.pbr, template, studio);

    this.particles = new ParticlePool(root, this.pbr, studio.accentHex, 56);
    const engine = createEngineInstance(template.engineId);

    const ctx: EngineContext = {
      app: this.app,
      worldRoot: root,
      camera: this.cameraEntity,
      template,
      studio,
      pbr: this.pbr,
      particles: this.particles,
      isSoftwareGl: this.isSoftwareGl,
      triggerShake: (amount: number) => {
        this.shakeIntensity = Math.min(1.2, Math.max(this.shakeIntensity, amount));
      },
      triggerHitstop: (seconds: number) => {
        this.hitstopTimer = Math.max(this.hitstopTimer, seconds);
      },
      reportHud: (partial) => {
        this.callbacks.onHudUpdate({ ...partial, phase: this.phase });
      },
      finishRun: (outcome, finalScore, bannerText) => {
        this.phase = outcome;
        this.callbacks.onRunFinished(outcome, finalScore, bannerText);
      },
    };

    engine.mount(ctx);
    this.activeEngine = engine;
    if (startImmediately) {
      engine.startRun();
    }

    // Enable Pointer Lock for FPS worlds when playing
    this.input.setPointerLockMode(
      startImmediately &&
        (template.engineId === 'fps-arena' || template.engineId === 'htmlz-tactical-warehouse')
    );

    // Stream official PlayCanvas prefiltered PBR Env-Atlas & real 360° skybox for this world
    this.activeEnvAtlasId = null;
    this.applyEnvAtlas(getDefaultPlayCanvasEnvId(template.engineId));
  }

  /**
   * Live Asset Library action: applies any official PlayCanvas prefiltered PBR Env-Atlas
   * AND reveals PlayCanvas's native 360° HDR Skybox (hiding the procedural fallback dome).
   */
  public applyEnvAtlas(atlasIdOrUrl: string): void {
    if (!this.app) return;
    playCanvasVault
      .loadEnvAtlas(this.app, atlasIdOrUrl)
      .then(({ texture, meta }) => {
        if (this.destroyed || !this.app) return;
        this.activeEnvAtlasId = atlasIdOrUrl;
        this.app.scene.envAtlas = texture;
        this.app.scene.skybox = null;
        this.app.scene.sky.type = pc.SKYTYPE_INFINITE;
        this.app.scene.skyboxMip = 0;
        this.app.scene.skyboxIntensity = Math.max(1.05, (meta?.skyboxIntensity ?? 0.9) * 1.45);
        this.app.scene.exposure = Math.max(1.18, (meta?.exposure ?? 1.0) * 1.24);
        this.atmosphere?.setSkyDomeVisible(false);
      })
      .catch(() => {
        // Keep balanced procedural sky dome fallback
      });
  }

  /**
   * Live Asset Library action: loads any .hdr RGBE environment (bundled, Poly Haven, or PlayCanvas Repo)
   * and generates a GPU prefiltered PBR Env-Atlas + Skybox Cubemap via `pc.EnvLighting`!
   */
  public async applyHdrEnvironment(hdrIdOrUrl: string): Promise<void> {
    if (!this.app) return;
    const bundled = BUNDLED_HDRI_ENVIRONMENTS.find((h) => h.id === hdrIdOrUrl);
    const url = bundled ? bundled.url : hdrIdOrUrl;
    try {
      const { envAtlas, skybox } = await playCanvasVault.loadHdrAsEnvAtlas(this.app, url);
      if (this.destroyed || !this.app) return;
      this.activeEnvAtlasId = hdrIdOrUrl;
      this.app.scene.envAtlas = envAtlas;
      this.app.scene.skybox = skybox;
      this.app.scene.sky.type = pc.SKYTYPE_INFINITE;
      this.app.scene.skyboxMip = 0;
      this.app.scene.skyboxIntensity = Math.max(1.0, (bundled?.envIntensity ?? 0.85) * 1.35);
      this.app.scene.exposure = Math.max(1.15, (bundled?.exposure ?? 1.0) * 1.22);
      this.atmosphere?.setSkyDomeVisible(false);
    } catch {
      // Fallback to nearest PlayCanvas env-atlas if remote .hdr fails
    }
  }

  /**
   * Live Asset Library action: wraps any HTMLZ PNG skybox texture onto a 360° sky dome in the active world.
   */
  public async applyHtmlzSkyImage(imageUrl: string): Promise<boolean> {
    if (!this.app || !this.worldRoot) return false;
    const dome = await playCanvasVault.applySkyImageToWorld(this.app, this.worldRoot, imageUrl);
    if (dome && !this.destroyed) {
      this.atmosphere?.setSkyDomeVisible(false);
    }
    return Boolean(dome);
  }

  /**
   * Live Asset Library action: applies live Poly Haven or PlayCanvas Repo PBR maps onto active PlayCanvas world surfaces.
   */
  public async applyLiveGroundPbr(
    pbrIdOrMaps:
      | string
      | { diffuseUrl?: string | null; normalUrl?: string | null; roughUrl?: string | null }
  ): Promise<boolean> {
    if (!this.app || !this.worldRoot) return false;

    if (typeof pbrIdOrMaps !== 'string') {
      return playCanvasVault.applyLivePbrToWorld(this.app, this.worldRoot, pbrIdOrMaps);
    }

    const bundledSpec = PBR_SURFACE_LIBRARY.find((s) => s.id === pbrIdOrMaps);
    const polyHavenId = bundledSpec ? bundledSpec.polyHavenId : pbrIdOrMaps;

    try {
      const resp = await fetch(`/api/assets/polyhaven/files/${encodeURIComponent(polyHavenId)}`);
      if (!resp.ok) return false;
      const data = (await resp.json()) as {
        pbr?: {
          diffuseUrl?: string | null;
          normalUrl?: string | null;
          roughUrl?: string | null;
        };
      };

      return await playCanvasVault.applyLivePbrToWorld(this.app, this.worldRoot, {
        diffuseUrl: data.pbr?.diffuseUrl ?? null,
        normalUrl: data.pbr?.normalUrl ?? null,
        roughUrl: data.pbr?.roughUrl ?? null,
      });
    } catch {
      return false;
    }
  }

  /**
   * Instantiates any GLB or 3D Gaussian Splat (.ply/.sog) directly into the running PlayCanvas world!
   */
  public async injectLibraryProp(assetIdOrUrl: string, targetSize = 3.6): Promise<void> {
    if (!this.app || !this.worldRoot || !this.cameraEntity) return;
    const camPos = this.cameraEntity.getPosition();
    const fwd = this.cameraEntity.forward;
    const fx = fwd.x;
    const fz = fwd.z;
    const len = Math.hypot(fx, fz) || 1;
    const dropX = camPos.x + (fx / len) * 9.5;
    const dropZ = camPos.z + (fz / len) * 9.5;

    const spawned = await playCanvasVault.instantiateGlb(this.app, assetIdOrUrl, {
      targetSize,
      position: [dropX, 0.05, dropZ],
      autoPlayAnim: true,
      revealEffect: true,
      tintHex: this.currentStudio?.accentHex,
    });
    if (this.destroyed || !this.worldRoot) {
      spawned.root.destroy();
      return;
    }
    this.worldRoot.addChild(spawned.root);
  }

  /**
   * Drops a real Ammo.js WASM dynamic 3D RigidBody prop from mid-air in front of the camera!
   */
  public async spawnPhysicsProp(assetIdOrUrl = 'pc-cube', targetSize = 1.55): Promise<void> {
    if (!this.app || !this.worldRoot || !this.cameraEntity) return;
    const camPos = this.cameraEntity.getPosition();
    const fwd = this.cameraEntity.forward;
    const len = Math.hypot(fwd.x, fwd.z) || 1;
    const dropX = camPos.x + (fwd.x / len) * 7.5 + (Math.random() - 0.5) * 1.6;
    const dropZ = camPos.z + (fwd.z / len) * 7.5 + (Math.random() - 0.5) * 1.6;
    const dropY = Math.max(5.8, camPos.y + 2.4);

    const spawned = await playCanvasVault.instantiateGlb(this.app, assetIdOrUrl, {
      targetSize,
      position: [dropX, dropY, dropZ],
      dynamicPhysicsMass: 3.5,
      autoPlayAnim: false,
    });
    if (this.destroyed || !this.worldRoot) {
      spawned.root.destroy();
      return;
    }
    this.worldRoot.addChild(spawned.root);
    if (spawned.root.rigidbody) {
      spawned.root.rigidbody.teleport(
        new pc.Vec3(dropX, dropY, dropZ),
        new pc.Vec3(Math.random() * 45, Math.random() * 90, Math.random() * 35)
      );
      spawned.root.rigidbody.applyTorqueImpulse(
        (Math.random() - 0.5) * 4,
        (Math.random() - 0.5) * 4,
        (Math.random() - 0.5) * 4
      );
    }
  }

  /**
   * Toggles official PlayCanvas Engine v2 ESM scripts (`playcanvas/scripts/esm/*`) live in the running 3D world!
   */
  public toggleOfficialScript(scriptId: string): boolean {
    if (!this.app || !this.cameraEntity || !this.scriptHostEntity) return false;
    const entry = PLAYCANVAS_OFFICIAL_ESM_SCRIPTS.find((s) => s.id === scriptId);
    if (!entry) return false;

    const isCameraEffect =
      entry.scriptClass === AutoExposureEffectScript ||
      entry.scriptClass === SmaaEffectScript ||
      entry.scriptClass === LensFlareEffectScript ||
      entry.scriptClass === DynamicSkyEffectScript;

    const target = isCameraEffect ? this.cameraEntity : this.scriptHostEntity;
    if (!target.script) {
      target.addComponent('script');
    }

    const scriptName = entry.scriptClass.scriptName || entry.scriptClass.name;
    if (this.activeOfficialScripts.has(scriptId)) {
      target.script?.destroy(scriptName);
      target.script?.destroy(entry.scriptClass as unknown as string);
      this.activeOfficialScripts.delete(scriptId);
      return false;
    }

    try {
      const instance = target.script?.create(entry.scriptClass);
      if (entry.scriptClass === Grid && target === this.scriptHostEntity) {
        this.scriptHostEntity.setLocalScale(180, 1, 180);
        this.scriptHostEntity.setLocalPosition(0, 0.03, 0);
      } else if (entry.scriptClass === ShadowCatcher && instance) {
        const sc = instance as ShadowCatcher;
        sc.scale = new pc.Vec3(45, 1, 45);
        sc.intensity = 0.55;
      } else if (entry.scriptClass === ProceduralSky) {
        // ProceduralSky updates scene skybox dynamically
      }
      this.activeOfficialScripts.add(scriptId);
      return true;
    } catch {
      return false;
    }
  }

  public getActiveOfficialScripts(): string[] {
    return Array.from(this.activeOfficialScripts);
  }

  public isAmmoPhysicsEnabled(): boolean {
    return this.ammoEnabled;
  }

  public setSsaoEnabled(enabled: boolean): void {
    this.ssaoEnabled = enabled;
    if (this.cameraFrame) {
      this.cameraFrame.ssao.type = enabled ? pc.SSAOTYPE_LIGHTING : pc.SSAOTYPE_NONE;
      this.cameraFrame.update();
    }
  }

  public isSsaoEnabled(): boolean {
    return this.ssaoEnabled;
  }

  public setHdrBloomEnabled(enabled: boolean): void {
    this.hdrBloomEnabled = enabled;
    if (this.cameraFrame) {
      this.cameraFrame.bloom.intensity = enabled ? 0.022 : 0;
      this.cameraFrame.update();
    }
  }

  public isHdrBloomEnabled(): boolean {
    return this.hdrBloomEnabled;
  }

  public setPhase(phase: GamePhase): void {
    const prev = this.phase;
    this.phase = phase;
    const enableLock =
      phase === 'playing' &&
      (this.currentTemplate?.engineId === 'fps-arena' ||
        this.currentTemplate?.engineId === 'htmlz-tactical-warehouse');
    this.input.setPointerLockMode(enableLock);
    if (phase === 'playing' && (prev === 'title' || prev === 'gameover' || prev === 'victory')) {
      this.input.clearAll();
      this.activeEngine?.startRun();
    }
  }

  public setSuspended(suspended: boolean): void {
    this.suspended = suspended;
    if (this.app) {
      this.app.autoRender = !suspended;
    }
  }

  public restartRun(): void {
    this.input.clearAll();
    this.phase = 'playing';
    this.shakeIntensity = 0;
    this.hitstopTimer = 0;
    this.activeEngine?.startRun();
  }

  public applyStudio(config: StudioConfig): void {
    this.currentStudio = { ...config };
    if (this.currentTemplate) {
      this.applySceneAtmosphere(this.currentTemplate, config);
    }
    this.pbr?.updateTrackedStudio(config.finishId, config.accentHex);
    this.activeEngine?.applyStudio(config);
  }

  private applySceneAtmosphere(template: GameTemplate, studio: StudioConfig): void {
    if (!this.app || !this.cameraEntity) return;
    const rig = LIGHTING_PRESETS[studio.lightingId];

    if (this.keyLight?.light) {
      this.keyLight.light.color = hexToColor(rig.keyColor);
      this.keyLight.light.intensity = rig.keyIntensity;
    }
    if (this.fillLight?.light) {
      this.fillLight.light.color = hexToColor(rig.fillColor);
      this.fillLight.light.intensity = rig.fillIntensity;
    }
    if (this.rimLight?.light) {
      this.rimLight.light.color = hexToColor(studio.accentHex || rig.rimColor);
      this.rimLight.light.intensity = rig.rimIntensity;
    }
    if (this.bounceLight?.light) {
      this.bounceLight.light.color = hexToColor(template.palette.ground);
      this.bounceLight.light.intensity = 0.14;
    }
    if (this.heroPointLight?.light) {
      this.heroPointLight.light.color = hexToColor(studio.accentHex || rig.rimColor);
      this.heroPointLight.light.intensity = 0.42;
    }

    // Refresh HDR studio IBL EnvAtlas only when no real PlayCanvas Env-Atlas is active
    if (this.pbr && !this.activeEnvAtlasId) {
      const nextAtlas = this.pbr.generateStudioEnvAtlas(
        template.palette.sky,
        studio.accentHex,
        studio.lightingId
      );
      this.app.scene.envAtlas = nextAtlas;
      this.envAtlas?.destroy();
      this.envAtlas = nextAtlas;
      this.app.scene.skyboxIntensity = 0.95;
    }

    this.app.scene.ambientLight = hexToColor(rig.ambientHex);
    this.app.scene.exposure = Math.max(1.12, Math.min(1.45, studio.exposure * 1.18));

    // Subtle horizon-matched atmospheric haze (never murky black fog)
    const isDarkWorld =
      studio.lightingId === 'deep-eclipse' ||
      template.engineId === 'pulse-corridor' ||
      template.engineId === 'prism-cascade' ||
      template.engineId === 'bowling-alley';
    this.app.scene.fog.type = pc.FOG_EXP2;
    this.app.scene.fog.color.copy(hexToColor(isDarkWorld ? '#141D30' : '#96B5D4'));
    this.app.scene.fog.density = 0.0007 + studio.fogScale * 0.0018;

    if (this.cameraEntity.camera) {
      this.cameraEntity.camera.clearColor = hexToColor(isDarkWorld ? '#101829' : '#6B9FD4');
      this.cameraEntity.camera.fov = studio.cameraFov;
    }
  }

  private tick(rawDt: number): void {
    if (this.suspended) return;
    const dt = Math.min(Math.max(rawDt, 0.0001), 0.05);

    if (this.phase === 'paused') {
      this.input.endFrame(dt);
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.input.endFrame(dt);
      return;
    }

    if (this.activeEngine) {
      this.activeEngine.update(dt, this.input.state, this.phase);
    }

    // Update animated water normals, SkyDome parallax, ambient motes, and dynamic local accent light
    this.pbr?.updateAnimatedSurfaces(dt);
    if (this.cameraEntity) {
      const camPos = this.cameraEntity.getPosition();
      this.atmosphere?.update(dt, camPos);
      if (this.heroPointLight) {
        const fwd = this.cameraEntity.forward;
        this.heroPointLight.setPosition(
          camPos.x + fwd.x * 8,
          Math.max(2.5, camPos.y + 1.5),
          camPos.z + fwd.z * 8
        );
      }
    }

    if (this.particles && this.phase === 'playing') {
      this.particles.update(dt);
    }

    // Apply decaying camera micro-shake
    if (this.shakeIntensity > 0.005 && this.cameraEntity) {
      const p = this.cameraEntity.getPosition();
      const ox = (Math.random() - 0.5) * this.shakeIntensity * 0.65;
      const oy = (Math.random() - 0.5) * this.shakeIntensity * 0.65;
      this.cameraEntity.setPosition(p.x + ox, p.y + oy, p.z);
      this.shakeIntensity *= Math.exp(-10 * dt);
    }

    this.input.endFrame(dt);
  }

  public dispose(): void {
    this.destroyed = true;
    this.input.detach();
    this.resizeObserver?.disconnect();
    this.canvas.removeEventListener('webglcontextlost', this.onCanvasContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onCanvasContextRestored);

    if (this.activeEngine) {
      this.activeEngine.dispose();
      this.activeEngine = null;
    }
    if (this.atmosphere) {
      this.atmosphere.dispose();
      this.atmosphere = null;
    }
    this.cameraFrame?.destroy();
    this.cameraFrame = null;
    this.pbr?.disposeAll();
    this.envAtlas?.destroy();
    this.app?.destroy();
    this.app = null;
  }
}
