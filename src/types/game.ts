export type GameDimension = '3D' | '2D' | 'Interactive';

export type EngineId =
  // Original 10 PlayCanvas 3D Engines
  | 'velocity-drift'
  | 'starfall-vanguard'
  | 'kinetic-labyrinth'
  | 'aegis-bastion'
  | 'apex-strider'
  | 'pulse-corridor'
  | 'iron-crucible'
  | 'thermals-wings'
  | 'prism-cascade'
  | 'monolith-forge'
  // Featured HTMLZ 3D Asset Library PlayCanvas Worlds
  | 'htmlz-tactical-warehouse'
  | 'htmlz-cyberpunk-drive'
  | 'htmlz-shinobi-duel'
  | 'htmlz-scorch-podracer'
  | 'htmlz-fjord-seaplane'
  | 'htmlz-ocean-drive'
  // New 10 Flagship PlayCanvas 3D Sports, Open World, FPS & Interactive Experiences
  | 'open-world'
  | 'fps-arena'
  | 'skate-park'
  | 'bike-downhill'
  | 'ufc-octagon'
  | 'bowling-alley'
  | 'golf-tour'
  | 'basketball-court'
  | 'soccer-stadium'
  | 'interactive-xp'
  // New 6 Flagship 2D Canvas Engines
  | '2d-rally'
  | '2d-breaker'
  | '2d-fighter'
  | '2d-hockey'
  | '2d-dungeon'
  | '2d-cascade';

export type ControlProfile =
  | 'steer-boost'
  | 'dual-action'
  | 'tilt-precision'
  | 'tap-tactical'
  | 'platform-dash'
  | 'lane-reflex'
  | 'twin-stick'
  | 'flight-pitch'
  | 'flipper-dual'
  | 'one-tap-timing'
  | 'fps-shooter'
  | 'combat-mma'
  | 'sports-meter'
  | 'interactive-orbit';

export type MaterialFinishId =
  | 'obsidian-matte'
  | 'brushed-titanium'
  | 'anodized-gold'
  | 'ceramic-gloss'
  | 'carbon-grid';

export type LightingPresetId =
  | 'atelier-warm'
  | 'tungsten-cool'
  | 'solar-forge'
  | 'deep-eclipse';

export type CameraRigMode = 'standard' | 'dynamic' | 'overhead';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover' | 'victory';

export interface TemplatePalette {
  primary: string;
  secondary: string;
  accent: string;
  ground: string;
  sky: string;
  fog: string;
}

export interface EngineParams {
  seed: number;
  baseSpeed: number;
  hazardDensity: number;
  gravity: number;
  trackWidth: number;
  turnIntensity: number;
  waveCount: number;
  bonusRate: number;
  variantStyle: number;
}

export interface GameTemplate {
  id: string;
  index: number;
  title: string;
  subtitle: string;
  artCue: string;
  dimension: GameDimension;
  engineId: EngineId;
  engineName: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  controlProfile: ControlProfile;
  controlHint: string;
  mobileHint: string;
  primaryActionLabel: string;
  secondaryActionLabel: string;
  starThresholds: [number, number, number];
  palette: TemplatePalette;
  materialPreset: MaterialFinishId;
  lightingPreset: LightingPresetId;
  cameraPreset: CameraRigMode;
  params: EngineParams;
}

export interface EngineMeta {
  id: EngineId;
  name: string;
  shortName: string;
  dimension: GameDimension;
  tagline: string;
  mechanicsSummary: string;
  accentHex: string;
  controlProfile: ControlProfile;
}

export interface StudioConfig {
  finishId: MaterialFinishId;
  lightingId: LightingPresetId;
  accentHex: string;
  speedScale: number;
  gravityScale: number;
  cameraFov: number;
  cameraMode: CameraRigMode;
  exposure: number;
  fogScale: number;
}

export interface SavedRemix {
  id: string;
  name: string;
  templateId: string;
  createdAt: number;
  config: StudioConfig;
}

export interface TemplateProgress {
  bestScore: number;
  stars: 0 | 1 | 2 | 3;
  plays: number;
  lastPlayedAt: number;
}

export type TouchControlMode = 'auto' | 'always' | 'hidden';
export type CoverQualityMode = 'fast' | 'pro';

export interface ArcadeSaveData {
  version: number;
  progress: Record<string, TemplateProgress>;
  favorites: string[];
  recentIds: string[];
  remixes: SavedRemix[];
  muted: boolean;
  touchMode: TouchControlMode;
  touchOpacity: number;
  autoGenerateCovers: boolean;
  coverQuality: CoverQualityMode;
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  combo: number;
  health: number;
  maxHealth: number;
  metricLabel: string;
  metricValue: string;
  secondaryLabel?: string;
  secondaryValue?: string;
  bannerText?: string;
  isNewBest?: boolean;
  earnedStars?: 0 | 1 | 2 | 3;
  // Optional reticle/meter overlay hints for FPS, Golf, Bowling, Basketball, Soccer, Interactive XP
  showCrosshair?: boolean;
  meterValue?: number; // 0..1 power/timing bar
  meterLabel?: string;
  interactiveTip?: string;
}

export interface UnifiedInputState {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  primaryHeld: boolean;
  secondaryHeld: boolean;
  leftHeld: boolean;
  rightHeld: boolean;
  upHeld: boolean;
  downHeld: boolean;
  primaryJustPressed: boolean;
  secondaryJustPressed: boolean;
  leftJustPressed: boolean;
  rightJustPressed: boolean;
  upJustPressed: boolean;
  downJustPressed: boolean;
  primaryBuffer: number;
  secondaryBuffer: number;
  pointerTap: { x: number; y: number } | null;
}
