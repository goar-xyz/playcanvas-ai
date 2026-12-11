import type {
  ArcadeSaveData,
  CoverQualityMode,
  GameTemplate,
  SavedRemix,
  StudioConfig,
  TouchControlMode,
} from '../types/game';

const STORAGE_KEY = 'playcanvas_atelier_save_v1';

export function getDefaultStudioConfig(template: GameTemplate): StudioConfig {
  return {
    finishId: template.materialPreset,
    lightingId: template.lightingPreset,
    accentHex: template.palette.accent,
    speedScale: 1.0,
    gravityScale: 1.0,
    cameraFov: 60,
    cameraMode: template.cameraPreset,
    exposure: 0.88,
    fogScale: 0.48,
  };
}

export function createInitialSave(): ArcadeSaveData {
  return {
    version: 1,
    progress: {},
    favorites: [
      'open-world--obsidian-coastline',
      'fps-arena--killhouse-alpha-fps',
      'ufc-octagon--vegas-main-event-ufc',
      'interactive-xp--cyber-city-interactive',
      'basketball-court--hardwood-arena-shootout',
      '2d-rally--2d-obsidian-hairpin',
    ],
    recentIds: [],
    remixes: [],
    muted: false,
    touchMode: 'auto',
    touchOpacity: 0.34,
    autoGenerateCovers: true,
    coverQuality: 'fast',
  };
}

export function loadArcadeSave(): ArcadeSaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSave();
    const parsed = JSON.parse(raw) as Partial<ArcadeSaveData>;
    const base = createInitialSave();
    return {
      version: 1,
      progress: parsed.progress ?? base.progress,
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites : base.favorites,
      recentIds: Array.isArray(parsed.recentIds) ? parsed.recentIds : base.recentIds,
      remixes: Array.isArray(parsed.remixes) ? parsed.remixes : base.remixes,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : base.muted,
      touchMode:
        parsed.touchMode === 'auto' ||
        parsed.touchMode === 'always' ||
        parsed.touchMode === 'hidden'
          ? parsed.touchMode
          : base.touchMode,
      touchOpacity:
        typeof parsed.touchOpacity === 'number'
          ? Math.max(0.18, Math.min(0.75, parsed.touchOpacity))
          : base.touchOpacity,
      autoGenerateCovers:
        typeof parsed.autoGenerateCovers === 'boolean'
          ? parsed.autoGenerateCovers
          : base.autoGenerateCovers,
      coverQuality:
        parsed.coverQuality === 'pro' || parsed.coverQuality === 'fast'
          ? parsed.coverQuality
          : base.coverQuality,
    };
  } catch {
    return createInitialSave();
  }
}

export function persistArcadeSave(data: ArcadeSaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota or storage restriction errors cleanly
  }
}

export function computeStars(
  score: number,
  thresholds: [number, number, number]
): 0 | 1 | 2 | 3 {
  if (score >= thresholds[2]) return 3;
  if (score >= thresholds[1]) return 2;
  if (score >= thresholds[0]) return 1;
  return 0;
}

export function recordGameResult(
  save: ArcadeSaveData,
  template: GameTemplate,
  score: number
): { nextSave: ArcadeSaveData; isNewBest: boolean; earnedStars: 0 | 1 | 2 | 3 } {
  const cleanScore = Math.max(0, Math.round(score));
  const earnedStars = computeStars(cleanScore, template.starThresholds);
  const existing = save.progress[template.id];
  const isNewBest = !existing || cleanScore > existing.bestScore;
  const bestScore = Math.max(existing?.bestScore ?? 0, cleanScore);
  const bestStars = Math.max(existing?.stars ?? 0, earnedStars) as 0 | 1 | 2 | 3;

  const recentIds = [
    template.id,
    ...save.recentIds.filter((id) => id !== template.id),
  ].slice(0, 12);

  const nextSave: ArcadeSaveData = {
    ...save,
    progress: {
      ...save.progress,
      [template.id]: {
        bestScore,
        stars: bestStars,
        plays: (existing?.plays ?? 0) + 1,
        lastPlayedAt: Date.now(),
      },
    },
    recentIds,
  };
  persistArcadeSave(nextSave);
  return { nextSave, isNewBest, earnedStars };
}

export function toggleFavoriteTemplate(
  save: ArcadeSaveData,
  templateId: string
): ArcadeSaveData {
  const exists = save.favorites.includes(templateId);
  const favorites = exists
    ? save.favorites.filter((id) => id !== templateId)
    : [templateId, ...save.favorites];
  const nextSave = { ...save, favorites };
  persistArcadeSave(nextSave);
  return nextSave;
}

export function addSavedRemix(
  save: ArcadeSaveData,
  template: GameTemplate,
  name: string,
  config: StudioConfig
): ArcadeSaveData {
  const remix: SavedRemix = {
    id: `remix-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || `${template.title} Custom`,
    templateId: template.id,
    createdAt: Date.now(),
    config: { ...config },
  };
  const nextSave: ArcadeSaveData = {
    ...save,
    remixes: [remix, ...save.remixes].slice(0, 40),
  };
  persistArcadeSave(nextSave);
  return nextSave;
}

export function deleteSavedRemix(
  save: ArcadeSaveData,
  remixId: string
): ArcadeSaveData {
  const nextSave: ArcadeSaveData = {
    ...save,
    remixes: save.remixes.filter((r) => r.id !== remixId),
  };
  persistArcadeSave(nextSave);
  return nextSave;
}

export function updateTouchSettings(
  save: ArcadeSaveData,
  touchMode: TouchControlMode,
  touchOpacity: number
): ArcadeSaveData {
  const nextSave: ArcadeSaveData = {
    ...save,
    touchMode,
    touchOpacity,
  };
  persistArcadeSave(nextSave);
  return nextSave;
}

export function updateMuted(save: ArcadeSaveData, muted: boolean): ArcadeSaveData {
  const nextSave: ArcadeSaveData = { ...save, muted };
  persistArcadeSave(nextSave);
  return nextSave;
}

export function updateCoverSettings(
  save: ArcadeSaveData,
  autoGenerateCovers: boolean,
  coverQuality: CoverQualityMode
): ArcadeSaveData {
  const nextSave: ArcadeSaveData = {
    ...save,
    autoGenerateCovers,
    coverQuality,
  };
  persistArcadeSave(nextSave);
  return nextSave;
}
