import type {
  CameraRigMode,
  EngineId,
  GameDimension,
  GameTemplate,
  LightingPresetId,
  MaterialFinishId,
} from './game';
import { ENGINE_CATALOG } from '../data/catalog';

export type BuilderMode = 'quick' | 'pro';

export interface QuickGameConfig {
  difficulty?: number;
  baseSpeed?: number;
  hazardDensity?: number;
  gravity?: number;
  trackWidth?: number;
  primaryHex?: string;
  secondaryHex?: string;
  accentHex?: string;
  groundHex?: string;
  skyHex?: string;
  fogHex?: string;
  lightingPreset?: string;
  materialPreset?: string;
  cameraPreset?: string;
  artCue?: string;
}

export interface PublicGamerProfile {
  uid: string;
  gamerTag: string;
  displayName: string;
  avatarId: string;
  photoUrl: string;
  bio: string;
  gamesPublished: number;
  totalLikes: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CommunityGame {
  id: string;
  title: string;
  subtitle: string;
  prompt: string;
  mode: BuilderMode;
  engineId: string;
  engineName: string;
  dimension: GameDimension;
  authorUid: string;
  authorTag: string;
  authorAvatar: string;
  coverUrl: string;
  accentHex: string;
  audioMood: string;
  avatarPreset: string;
  modelProvider: string;
  quickConfig: QuickGameConfig;
  proHtmlCode: string;
  likesCount: number;
  playsCount: number;
  isPublic: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface BuiltGameDraft {
  id: string;
  mode: BuilderMode;
  title: string;
  subtitle: string;
  prompt: string;
  engineId: string;
  engineName: string;
  dimension: GameDimension;
  accentHex: string;
  audioMood: string;
  avatarPreset: string;
  modelProvider: string;
  coverUrl: string;
  quickConfig: QuickGameConfig;
  proHtmlCode: string;
}

export interface AvatarOption {
  id: string;
  label: string;
  bg: string;
  accent: string;
  glyph: string;
}

export const GAMER_AVATARS: AvatarOption[] = [
  { id: 'volt-gold', label: 'Volt', bg: '#FACC15', accent: '#14161D', glyph: 'V' },
  { id: 'crimson-gt', label: 'Apex', bg: '#EF4444', accent: '#FFFFFF', glyph: 'A' },
  { id: 'cyber-sky', label: 'Nova', bg: '#38BDF8', accent: '#090B10', glyph: 'N' },
  { id: 'emerald-pulse', label: 'Flux', bg: '#10B981', accent: '#090B10', glyph: 'F' },
  { id: 'violet-drift', label: 'Drift', bg: '#8B5CF6', accent: '#FFFFFF', glyph: 'D' },
  { id: 'solar-amber', label: 'Solar', bg: '#F97316', accent: '#090B10', glyph: 'S' },
  { id: 'rose-blade', label: 'Blade', bg: '#EC4899', accent: '#FFFFFF', glyph: 'B' },
  { id: 'titanium-x', label: 'Titan', bg: '#64748B', accent: '#FFFFFF', glyph: 'T' },
];

export function getAvatarOption(avatarId: string): AvatarOption {
  return GAMER_AVATARS.find((item) => item.id === avatarId) ?? GAMER_AVATARS[0];
}

function computeSeed(text: string): number {
  let acc = 17;
  for (let idx = 0; idx < text.length; idx++) {
    acc = (acc * 31 + text.charCodeAt(idx)) % 98317;
  }
  return Math.abs(acc) + 7;
}

export function communityGameToTemplate(game: CommunityGame | BuiltGameDraft): GameTemplate {
  const meta = ENGINE_CATALOG.find((entry) => entry.id === game.engineId) ?? ENGINE_CATALOG[0];
  const cfg = game.quickConfig ?? {};

  const diffClamped = Math.max(1, Math.min(5, Math.round(cfg.difficulty ?? 3))) as 1 | 2 | 3 | 4 | 5;
  const lightingPreset: LightingPresetId =
    cfg.lightingPreset === 'tungsten-cool' ||
    cfg.lightingPreset === 'solar-forge' ||
    cfg.lightingPreset === 'deep-eclipse'
      ? cfg.lightingPreset
      : 'atelier-warm';

  const materialPreset: MaterialFinishId =
    cfg.materialPreset === 'brushed-titanium' ||
    cfg.materialPreset === 'anodized-gold' ||
    cfg.materialPreset === 'ceramic-gloss' ||
    cfg.materialPreset === 'carbon-grid'
      ? cfg.materialPreset
      : 'obsidian-matte';

  const cameraPreset: CameraRigMode =
    cfg.cameraPreset === 'standard' || cfg.cameraPreset === 'overhead'
      ? cfg.cameraPreset
      : 'dynamic';

  const seed = computeSeed(`${game.id}:${game.title}`);

  return {
    id: game.id,
    index: 900,
    title: game.title,
    subtitle: game.subtitle,
    artCue: cfg.artCue || game.prompt.slice(0, 160),
    dimension: game.dimension,
    engineId: meta.id as EngineId,
    engineName: meta.name,
    difficulty: diffClamped,
    controlProfile: meta.controlProfile,
    controlHint: 'WASD / Arrows to move · Space to trigger · Shift to boost',
    mobileHint: 'Left thumbstick to steer · Right transparent triggers for action',
    primaryActionLabel: 'Action',
    secondaryActionLabel: 'Boost',
    starThresholds: [600, 1600, 3200],
    palette: {
      primary: cfg.primaryHex || game.accentHex || '#FACC15',
      secondary: cfg.secondaryHex || '#38BDF8',
      accent: cfg.accentHex || game.accentHex || '#FACC15',
      ground: cfg.groundHex || '#141822',
      sky: cfg.skyHex || '#090B10',
      fog: cfg.fogHex || '#101622',
    },
    materialPreset,
    lightingPreset,
    cameraPreset,
    params: {
      seed,
      baseSpeed: cfg.baseSpeed ?? 1.15,
      hazardDensity: cfg.hazardDensity ?? 1.1,
      gravity: cfg.gravity ?? 1.0,
      trackWidth: cfg.trackWidth ?? 1.05,
      turnIntensity: 1.0,
      waveCount: 6,
      bonusRate: 1.15,
      variantStyle: seed % 5,
    },
  };
}
