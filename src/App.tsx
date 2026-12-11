import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  Grid,
  Heart,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Sliders,
  Smartphone,
  Sparkles,
  Star,
  UploadCloud,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GAME_TEMPLATES } from './data/catalog';
import {
  addSavedRemix,
  deleteSavedRemix,
  getDefaultStudioConfig,
  loadArcadeSave,
  recordGameResult,
  toggleFavoriteTemplate,
  updateCoverSettings,
  updateMuted,
  updateTouchSettings,
} from './store/arcadeStore';
import { coverManager, useCoverRegistry } from './store/coverManager';
import { arcadeAudio } from './engine/audio';
import { PlayCanvasHost } from './engine/playcanvasHost';
import { Canvas2DHost } from './engine/canvas2dHost';
import type {
  ArcadeSaveData,
  CoverQualityMode,
  GamePhase,
  GameTemplate,
  HudSnapshot,
  SavedRemix,
  StudioConfig,
  TouchControlMode,
} from './types/game';
import {
  communityGameToTemplate,
  type BuiltGameDraft,
  type CommunityGame,
} from './types/social';
import {
  fetchCommunityGameById,
  recordCommunityPlay,
  saveCloudPlayerScore,
} from './store/socialService';
import { TransparentTouchControls } from './components/TransparentTouchControls';
import { StudioDrawer } from './components/StudioDrawer';
import { CatalogDrawer } from './components/CatalogDrawer';
import { GameWaveHub } from './components/GameWaveHub';
import { GameCreatorSheet } from './components/GameCreatorSheet';
import { GamerTagModal } from './components/GamerTagModal';
import { ProGameSandbox } from './components/ProGameSandbox';
import { AssetLibraryModal } from './components/AssetLibraryModal';
import { useFirebaseSocial } from './components/FirebaseProvider';

function isTouchDeviceDefault(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    window.innerWidth < 900
  );
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  score: 0,
  combo: 1,
  health: 3,
  maxHealth: 3,
  metricLabel: 'Ready',
  metricValue: '0',
};

type ViewMode = 'hub' | 'player';

export default function App() {
  const {
    user,
    profile,
    needsGamerTag,
    likedIds,
    signIn,
    claimTag,
    publishDraft,
    toggleLikeCommunity,
    toggleLikeStudio,
  } = useFirebaseSocial();

  const [saveData, setSaveData] = useState<ArcadeSaveData>(() => {
    const loaded = loadArcadeSave();
    arcadeAudio.setMuted(loaded.muted);
    return loaded;
  });

  // Open directly on the GameWave social feed
  const [viewMode, setViewMode] = useState<ViewMode>('hub');
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [creatorSeedPrompt, setCreatorSeedPrompt] = useState('');
  const [creatorSeedMode, setCreatorSeedMode] = useState<'quick' | 'pro'>('pro');
  const [creatorExistingCode, setCreatorExistingCode] = useState('');
  const [creatorRemixTitle, setCreatorRemixTitle] = useState('');

  // Active game target: either a flagship studio GameTemplate, a published CommunityGame, or an unpublished BuiltGameDraft
  const [activeTemplate, setActiveTemplate] = useState<GameTemplate>(GAME_TEMPLATES[0]);
  const [activeCommunityGame, setActiveCommunityGame] = useState<CommunityGame | null>(null);
  const [activeDraft, setActiveDraft] = useState<BuiltGameDraft | null>(null);
  const [proRunKey, setProRunKey] = useState(1);
  const [fixingProGame, setFixingProGame] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [studioConfig, setStudioConfig] = useState<StudioConfig>(() =>
    getDefaultStudioConfig(GAME_TEMPLATES[0])
  );
  const [phase, setPhase] = useState<GamePhase>('title');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [assetLibraryOpen, setAssetLibraryOpen] = useState(false);
  const [selectedBuilderAssets, setSelectedBuilderAssets] = useState<string[]>([]);
  const [selectedBuilderHdri, setSelectedBuilderHdri] = useState<string>('golden_coast');
  const [contextLost, setContextLost] = useState(false);
  const [engineReady, setEngineReady] = useState(false);
  const [pcSsaoEnabled, setPcSsaoEnabled] = useState(true);
  const [pcHdrBloomEnabled, setPcHdrBloomEnabled] = useState(true);
  const [pcAmmoReady, setPcAmmoReady] = useState(false);
  const [pcActiveScripts, setPcActiveScripts] = useState<string[]>([]);
  const [isCoarseViewport, setIsCoarseViewport] = useState<boolean>(isTouchDeviceDefault);

  const covers = useCoverRegistry();

  const canvas3dRef = useRef<HTMLCanvasElement | null>(null);
  const canvas2dRef = useRef<HTMLCanvasElement | null>(null);
  const host3dRef = useRef<PlayCanvasHost | null>(null);
  const host2dRef = useRef<Canvas2DHost | null>(null);

  const activeTemplateRef = useRef<GameTemplate>(activeTemplate);
  const activeCommunityRef = useRef<CommunityGame | null>(activeCommunityGame);
  const activeDraftRef = useRef<BuiltGameDraft | null>(activeDraft);
  const saveDataRef = useRef<ArcadeSaveData>(saveData);
  const phaseRef = useRef<GamePhase>(phase);
  const viewModeRef = useRef<ViewMode>(viewMode);
  const userRef = useRef(user);

  activeTemplateRef.current = activeTemplate;
  activeCommunityRef.current = activeCommunityGame;
  activeDraftRef.current = activeDraft;
  saveDataRef.current = saveData;
  phaseRef.current = phase;
  viewModeRef.current = viewMode;
  userRef.current = user;

  const isProSandboxActive = useMemo(() => {
    if (activeDraft?.mode === 'pro') return true;
    if (activeCommunityGame?.mode === 'pro') return true;
    return false;
  }, [activeDraft, activeCommunityGame]);

  const activeProHtml = activeDraft?.mode === 'pro'
    ? activeDraft.proHtmlCode
    : activeCommunityGame?.mode === 'pro'
      ? activeCommunityGame.proHtmlCode
      : '';

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 3000);
  }, []);

  const suspendAllEngines = useCallback(() => {
    host3dRef.current?.setSuspended(true);
    host2dRef.current?.setActive(false);
  }, []);

  useEffect(() => {
    const onResize = () => {
      setIsCoarseViewport(isTouchDeviceDefault());
      host2dRef.current?.syncSize();
      host3dRef.current?.syncCanvasSize();
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Initialize persistent PlayCanvas Engine v2 3D Host + Flagship 2D Canvas Host once
  useEffect(() => {
    const canvas3d = canvas3dRef.current;
    const canvas2d = canvas2dRef.current;
    if (!canvas3d || !canvas2d) return;
    let disposed = false;

    const handleRunFinished = (
      outcome: 'gameover' | 'victory',
      finalScore: number,
      bannerText?: string
    ) => {
      const tpl = activeTemplateRef.current;
      const { nextSave, isNewBest, earnedStars } = recordGameResult(
        saveDataRef.current,
        tpl,
        finalScore
      );
      setSaveData(nextSave);
      setPhase(outcome);
      setHud((prev) => ({
        ...prev,
        phase: outcome,
        score: finalScore,
        bannerText: bannerText ?? (outcome === 'victory' ? 'Stage Cleared' : 'Run Complete'),
        isNewBest,
        earnedStars,
      }));
      if (outcome === 'victory') arcadeAudio.playVictory();
      else arcadeAudio.playGameOver();

      const signedUser = userRef.current;
      if (signedUser) {
        const scoreGameId =
          activeCommunityRef.current?.id ?? activeDraftRef.current?.id ?? tpl.id;
        const scoreTitle =
          activeCommunityRef.current?.title ?? activeDraftRef.current?.title ?? tpl.title;
        void saveCloudPlayerScore({
          uid: signedUser.uid,
          gameId: scoreGameId,
          title: scoreTitle,
          score: finalScore,
          stars: earnedStars,
        }).catch(() => {});
      }
    };

    const handleHudUpdate = (partial: Partial<HudSnapshot>) => {
      setHud((prev) => ({ ...prev, ...partial }));
    };

    const host3d = new PlayCanvasHost(canvas3d, {
      onHudUpdate: handleHudUpdate,
      onRunFinished: handleRunFinished,
      onContextLost: (lost) => setContextLost(lost),
    });

    const host2d = new Canvas2DHost(canvas2d, host3d.input, {
      onHudUpdate: handleHudUpdate,
      onRunFinished: handleRunFinished,
    });

    host3dRef.current = host3d;
    host2dRef.current = host2d;
    host2d.startLoop();

    host3d
      .init()
      .then(() => {
        if (disposed) return;
        // Start suspended while user is browsing the GameWave social feed
        host3d.setSuspended(true);
        host2d.setActive(false);
        setPcAmmoReady(host3d.isAmmoPhysicsEnabled());
        setEngineReady(true);
      })
      .catch((err) => {
        console.error('PlayCanvas init failed:', err);
        if (!disposed) setEngineReady(true);
      });

    return () => {
      disposed = true;
      host2d.dispose();
      host3d.dispose();
      host2dRef.current = null;
      host3dRef.current = null;
    };
  }, []);

  const activateNativeTemplate = useCallback((template: GameTemplate, autoPlay: boolean) => {
    const defaultStudio = getDefaultStudioConfig(template);
    setActiveTemplate(template);
    setStudioConfig(defaultStudio);
    setCatalogOpen(false);
    setStudioOpen(false);
    const nextPhase: GamePhase = autoPlay ? 'playing' : 'title';
    setPhase(nextPhase);
    setHud({
      ...INITIAL_HUD,
      phase: nextPhase,
    });

    if (template.dimension === '2D') {
      host3dRef.current?.setSuspended(true);
      host2dRef.current?.setActive(true);
      host2dRef.current?.loadTemplate(template, defaultStudio, autoPlay);
    } else {
      host2dRef.current?.setActive(false);
      host3dRef.current?.setSuspended(false);
      host3dRef.current?.loadTemplate(template, defaultStudio, autoPlay);
    }
  }, []);

  const launchStudioGame = useCallback(
    (template: GameTemplate, autoPlay = false) => {
      setActiveCommunityGame(null);
      setActiveDraft(null);
      setViewMode('player');
      activateNativeTemplate(template, autoPlay);
      arcadeAudio.playUiClick();
    },
    [activateNativeTemplate]
  );

  const launchCommunityGame = useCallback(
    (game: CommunityGame) => {
      setActiveDraft(null);
      setActiveCommunityGame(game);
      setViewMode('player');
      setCatalogOpen(false);
      setStudioOpen(false);
      void recordCommunityPlay(game.id);

      if (game.mode === 'pro') {
        suspendAllEngines();
        setProRunKey((k) => k + 1);
        setPhase('playing');
        setHud({
          ...INITIAL_HUD,
          phase: 'playing',
          metricLabel: 'Pro Custom',
          metricValue: `@${game.authorTag}`,
        });
      } else {
        const adapted = communityGameToTemplate(game);
        activateNativeTemplate(adapted, true);
      }
      arcadeAudio.playUiClick();
    },
    [activateNativeTemplate, suspendAllEngines]
  );

  const launchBuiltDraft = useCallback(
    (draft: BuiltGameDraft) => {
      setCreatorOpen(false);
      setActiveCommunityGame(null);
      setActiveDraft(draft);
      setViewMode('player');
      setCatalogOpen(false);
      setStudioOpen(false);

      if (draft.mode === 'pro') {
        suspendAllEngines();
        setProRunKey((k) => k + 1);
        setPhase('playing');
        setHud({
          ...INITIAL_HUD,
          phase: 'playing',
          metricLabel: 'Pro Build',
          metricValue: draft.modelProvider,
        });
      } else {
        const adapted = communityGameToTemplate(draft);
        activateNativeTemplate(adapted, true);
      }
      showToast(`Built "${draft.title}" with ${draft.modelProvider}`);
    },
    [activateNativeTemplate, suspendAllEngines, showToast]
  );

  const returnToHub = useCallback(() => {
    setStudioOpen(false);
    setCatalogOpen(false);
    suspendAllEngines();
    setPhase('title');
    setViewMode('hub');
    // Clean deep-link query param when returning to feed
    if (window.location.search.includes('game=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    arcadeAudio.playUiClick();
  }, [suspendAllEngines]);

  // Deep-link ?game=<id> loader so shared links open directly into gameplay
  useEffect(() => {
    if (!engineReady) return;
    const params = new URLSearchParams(window.location.search);
    const sharedId = params.get('game');
    if (!sharedId) return;

    const studioMatch = GAME_TEMPLATES.find((t) => t.id === sharedId);
    if (studioMatch) {
      launchStudioGame(studioMatch, false);
      return;
    }

    fetchCommunityGameById(sharedId)
      .then((commGame) => {
        if (commGame) launchCommunityGame(commGame);
      })
      .catch(() => {});
  }, [engineReady, launchStudioGame, launchCommunityGame]);

  const handlePublishDraft = useCallback(async () => {
    if (!activeDraft) return;
    if (!user) {
      await signIn();
      return;
    }
    if (!profile) {
      showToast('Claim your @gamerTag first to publish to the feed.');
      return;
    }
    setPublishing(true);
    try {
      const published = await publishDraft(activeDraft);
      setActiveDraft(null);
      setActiveCommunityGame(published);
      showToast(`Published "${published.title}" to PlayCanvas Explore!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to publish game right now.');
    } finally {
      setPublishing(false);
    }
  }, [activeDraft, user, profile, signIn, publishDraft, showToast]);

  const handleShareLink = useCallback(
    (gameId?: string, title?: string) => {
      const url = new URL(window.location.href);
      if (gameId) url.searchParams.set('game', gameId);
      else url.searchParams.delete('game');
      const link = url.toString();

      if (navigator.clipboard?.writeText) {
        navigator.clipboard
          .writeText(link)
          .then(() => showToast(title ? `Copied play link for "${title}"` : 'Copied PlayCanvas link'))
          .catch(() => showToast('Link ready in address bar'));
      } else {
        showToast('Share link ready');
      }
    },
    [showToast]
  );

  const handleStartGame = useCallback(() => {
    setCatalogOpen(false);
    setStudioOpen(false);
    setPhase('playing');
    if (isProSandboxActive) return;
    const tpl = activeTemplateRef.current;
    if (tpl.dimension === '2D') {
      host2dRef.current?.setPhase('playing');
    } else {
      host3dRef.current?.setPhase('playing');
    }
  }, [isProSandboxActive]);

  const handleRestart = useCallback(() => {
    setStudioOpen(false);
    setPhase('playing');
    if (isProSandboxActive) {
      setProRunKey((k) => k + 1);
      setHud((prev) => ({ ...prev, phase: 'playing', score: 0 }));
      return;
    }
    const tpl = activeTemplateRef.current;
    if (tpl.dimension === '2D') {
      host2dRef.current?.restartRun();
    } else {
      host3dRef.current?.restartRun();
    }
  }, [isProSandboxActive]);

  const handleTogglePause = useCallback(() => {
    if (isProSandboxActive) return;
    setPhase((curr) => {
      const tpl = activeTemplateRef.current;
      const is2d = tpl.dimension === '2D';
      if (curr === 'playing') {
        if (is2d) host2dRef.current?.setPhase('paused');
        else host3dRef.current?.setPhase('paused');
        return 'paused';
      }
      if (curr === 'paused') {
        if (is2d) host2dRef.current?.setPhase('playing');
        else host3dRef.current?.setPhase('playing');
        return 'playing';
      }
      return curr;
    });
  }, [isProSandboxActive]);

  const handleStepTemplate = useCallback(
    (delta: number) => {
      const idx = GAME_TEMPLATES.findIndex((t) => t.id === activeTemplate.id);
      const nextIdx = (idx + delta + GAME_TEMPLATES.length) % GAME_TEMPLATES.length;
      launchStudioGame(GAME_TEMPLATES[nextIdx], phaseRef.current === 'playing');
    },
    [activeTemplate.id, launchStudioGame]
  );

  const handleUpdateStudio = useCallback((next: StudioConfig) => {
    setStudioConfig(next);
    host3dRef.current?.applyStudio(next);
    host2dRef.current?.applyStudio(next);
  }, []);

  const handleResetStudio = useCallback(() => {
    const defaults = getDefaultStudioConfig(activeTemplate);
    setStudioConfig(defaults);
    host3dRef.current?.applyStudio(defaults);
    host2dRef.current?.applyStudio(defaults);
    arcadeAudio.playUiClick();
  }, [activeTemplate]);

  const handleSaveRemix = useCallback(
    (name: string) => {
      setSaveData((prev) => addSavedRemix(prev, activeTemplate, name, studioConfig));
      arcadeAudio.playPlaceTower();
    },
    [activeTemplate, studioConfig]
  );

  const handleApplyRemix = useCallback((remix: SavedRemix) => {
    setStudioConfig(remix.config);
    host3dRef.current?.applyStudio(remix.config);
    host2dRef.current?.applyStudio(remix.config);
    arcadeAudio.playUiClick();
  }, []);

  const handleDeleteRemix = useCallback((remixId: string) => {
    setSaveData((prev) => deleteSavedRemix(prev, remixId));
  }, []);

  const handleToggleFavorite = useCallback((templateId: string) => {
    setSaveData((prev) => toggleFavoriteTemplate(prev, templateId));
    arcadeAudio.playUiClick();
  }, []);

  const handleToggleActiveLike = useCallback(async () => {
    if (activeCommunityGame) {
      await toggleLikeCommunity(activeCommunityGame);
      return;
    }
    handleToggleFavorite(activeTemplate.id);
    if (user) {
      await toggleLikeStudio(activeTemplate.id, activeTemplate.title);
    }
  }, [activeCommunityGame, activeTemplate, user, toggleLikeCommunity, toggleLikeStudio, handleToggleFavorite]);

  const handleToggleMute = useCallback(() => {
    setSaveData((prev) => {
      const nextMuted = !prev.muted;
      arcadeAudio.setMuted(nextMuted);
      return updateMuted(prev, nextMuted);
    });
  }, []);

  const handleUpdateTouch = useCallback((mode: TouchControlMode, opacity: number) => {
    setSaveData((prev) => updateTouchSettings(prev, mode, opacity));
  }, []);

  const handleUpdateCoverSettings = useCallback(
    (autoGenerate: boolean, quality: CoverQualityMode) => {
      setSaveData((prev) => updateCoverSettings(prev, autoGenerate, quality));
    },
    []
  );

  const handleCycleTouchQuick = useCallback(() => {
    setSaveData((prev) => {
      const next: TouchControlMode =
        prev.touchMode === 'auto'
          ? 'always'
          : prev.touchMode === 'always'
            ? 'hidden'
            : 'auto';
      return updateTouchSettings(prev, next, prev.touchOpacity);
    });
    arcadeAudio.playUiClick();
  }, []);

  const handleProScoreUpdate = useCallback((score: number) => {
    setHud((prev) => ({ ...prev, score }));
  }, []);

  const handleProRunFinished = useCallback(
    (outcome: 'gameover' | 'victory', finalScore: number) => {
      const id = activeCommunityRef.current?.id ?? activeDraftRef.current?.id ?? 'pro-game';
      const title = activeCommunityRef.current?.title ?? activeDraftRef.current?.title ?? 'Pro Game';
      const stars = finalScore >= 2000 ? 3 : finalScore >= 800 ? 2 : finalScore >= 200 ? 1 : 0;
      if (userRef.current) {
        void saveCloudPlayerScore({
          uid: userRef.current.uid,
          gameId: id,
          title,
          score: finalScore,
          stars,
        }).catch(() => {});
      }
      if (outcome === 'victory') arcadeAudio.playVictory();
      else arcadeAudio.playGameOver();
    },
    []
  );

  const handleAutoFixProGame = useCallback(
    async (errorMessage: string) => {
      if (!activeProHtml || fixingProGame) return;
      const sourceDraft = activeDraftRef.current;
      const sourceCommunity = activeCommunityRef.current;
      const basePrompt =
        sourceDraft?.prompt ||
        sourceCommunity?.prompt ||
        sourceDraft?.title ||
        sourceCommunity?.title ||
        activeTemplateRef.current.title ||
        'Fix PlayCanvas 3D game';
      setFixingProGame(true);
      try {
        const res = await fetch('/api/ai/build-game', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'pro',
            prompt: basePrompt,
            existingCode: activeProHtml,
            errorContext: errorMessage,
            selectedAssets: selectedBuilderAssets,
            selectedHdri: selectedBuilderHdri,
            audioMood: sourceDraft?.audioMood || sourceCommunity?.audioMood || 'synthwave',
            avatarPreset: sourceDraft?.avatarPreset || sourceCommunity?.avatarPreset || 'ferrari',
          }),
        });
        const data = (await res.json().catch(() => ({}))) as Partial<BuiltGameDraft> & { error?: string };
        if (!res.ok || !data.proHtmlCode) {
          throw new Error(data.error || 'Auto-fix failed. Try Remix to adjust the prompt.');
        }

        const repairedDraft: BuiltGameDraft = {
          id: sourceDraft?.id || `draft-${Date.now().toString(36)}`,
          mode: 'pro',
          title: data.title || sourceDraft?.title || sourceCommunity?.title || 'PlayCanvas 3D Game',
          subtitle: data.subtitle || sourceDraft?.subtitle || sourceCommunity?.subtitle || basePrompt,
          prompt: basePrompt,
          engineId: data.engineId || 'playcanvas-agent',
          engineName: data.engineName || 'PlayCanvas Engine v2.24',
          dimension: data.dimension === '2D' ? '2D' : '3D',
          accentHex: data.accentHex || '#FACC15',
          audioMood: sourceDraft?.audioMood || 'synthwave',
          avatarPreset: sourceDraft?.avatarPreset || 'ferrari',
          modelProvider: data.modelProvider || 'PlayCanvas Agent',
          coverUrl: sourceDraft?.coverUrl || sourceCommunity?.coverUrl || '',
          quickConfig: data.quickConfig || sourceDraft?.quickConfig || {},
          proHtmlCode: data.proHtmlCode,
        };
        setActiveCommunityGame(null);
        setActiveDraft(repairedDraft);
        setProRunKey((k) => k + 1);
        showToast('Repaired PlayCanvas 3D game with llms.txt Agent');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to auto-fix right now.');
      } finally {
        setFixingProGame(false);
      }
    },
    [activeProHtml, fixingProGame, selectedBuilderAssets, selectedBuilderHdri, showToast]
  );

  // Global keyboard shortcuts only when inside the full-screen player
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (viewModeRef.current !== 'player' || creatorOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.code === 'Escape') {
        if (assetLibraryOpen) {
          setAssetLibraryOpen(false);
        } else if (catalogOpen) {
          setCatalogOpen(false);
        } else if (studioOpen) {
          setStudioOpen(false);
        } else if (phaseRef.current === 'playing' || phaseRef.current === 'paused') {
          handleTogglePause();
        }
      } else if (e.code === 'KeyH' && !isProSandboxActive) {
        if (!catalogOpen && !assetLibraryOpen) setStudioOpen((v) => !v);
      } else if (e.code === 'KeyM') {
        handleToggleMute();
      } else if (e.code === 'KeyR' && phaseRef.current !== 'title' && !catalogOpen && !assetLibraryOpen) {
        handleRestart();
      } else if (
        (e.code === 'Enter' || e.code === 'Space') &&
        phaseRef.current === 'title' &&
        !catalogOpen &&
        !studioOpen &&
        !assetLibraryOpen &&
        !isProSandboxActive
      ) {
        e.preventDefault();
        handleStartGame();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    creatorOpen,
    assetLibraryOpen,
    catalogOpen,
    studioOpen,
    isProSandboxActive,
    handleTogglePause,
    handleToggleMute,
    handleRestart,
    handleStartGame,
  ]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (
      viewMode !== 'player' ||
      phase !== 'playing' ||
      catalogOpen ||
      studioOpen ||
      assetLibraryOpen ||
      isProSandboxActive
    ) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    host3dRef.current?.input.triggerPointerTap(nx, ny);
  };

  const showTouchControls = useMemo(() => {
    if (viewMode !== 'player' || isProSandboxActive) return false;
    if (phase !== 'playing' || catalogOpen || studioOpen || assetLibraryOpen) return false;
    if (saveData.touchMode === 'always') return true;
    if (saveData.touchMode === 'hidden') return false;
    return isCoarseViewport;
  }, [
    viewMode,
    isProSandboxActive,
    phase,
    catalogOpen,
    studioOpen,
    assetLibraryOpen,
    saveData.touchMode,
    isCoarseViewport,
  ]);

  const activeGameId = activeCommunityGame?.id ?? activeDraft?.id ?? activeTemplate.id;
  const activeGameTitle = activeCommunityGame?.title ?? activeDraft?.title ?? activeTemplate.title;
  const activeAuthorTag = activeCommunityGame?.authorTag ?? (activeDraft ? profile?.gamerTag || 'you' : 'atelier_studio');
  const currentProgress = saveData.progress[activeTemplate.id];
  const isActiveLiked = likedIds.has(activeGameId) || saveData.favorites.includes(activeGameId);
  const activeCoverUrl = activeCommunityGame?.coverUrl || activeDraft?.coverUrl || covers.urls[activeTemplate.id];

  const is2DActive = viewMode === 'player' && !isProSandboxActive && activeTemplate.dimension === '2D';
  const isPlayCanvasActive = viewMode === 'player' && !isProSandboxActive && !is2DActive;
  const totalCount = GAME_TEMPLATES.length;

  const handleTogglePlayCanvasScript = useCallback(
    (scriptId: string, label: string) => {
      if (!host3dRef.current) return;
      const enabled = host3dRef.current.toggleOfficialScript(scriptId);
      setPcActiveScripts(host3dRef.current.getActiveOfficialScripts());
      showToast(enabled ? `Enabled PlayCanvas ${label}` : `Disabled PlayCanvas ${label}`);
    },
    [showToast]
  );

  const handleToggleSsao = useCallback(
    (enabled: boolean) => {
      host3dRef.current?.setSsaoEnabled(enabled);
      setPcSsaoEnabled(enabled);
      showToast(`PlayCanvas SSAO ${enabled ? 'enabled' : 'disabled'}`);
    },
    [showToast]
  );

  const handleToggleHdrBloom = useCallback(
    (enabled: boolean) => {
      host3dRef.current?.setHdrBloomEnabled(enabled);
      setPcHdrBloomEnabled(enabled);
      showToast(`PlayCanvas ACES2 HDR Bloom ${enabled ? 'enabled' : 'disabled'}`);
    },
    [showToast]
  );

  const handleDropPhysicsProp = useCallback(() => {
    if (!host3dRef.current) return;
    const pool = ['pc-cube', 'shader-ball', 'soccer-ball', 'basketball', 'bowling-ball'];
    const pick = pool[Math.floor(Math.random() * pool.length)];
    void host3dRef.current.spawnPhysicsProp(pick, 1.5);
    showToast('Dropped Ammo.js dynamic rigid-body prop');
  }, [showToast]);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#111318] select-none">
      {/* Persistent PlayCanvas Engine v2 3D & 2D Engines (mounted once, suspended when browsing GameWave Feed) */}
      <div className={`absolute inset-0 ${isPlayCanvasActive ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
        <canvas
          ref={canvas3dRef}
          onPointerDown={handleCanvasPointerDown}
          className="block w-full h-full touch-none"
        />
      </div>

      <div className={`absolute inset-0 ${is2DActive ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
        <canvas
          ref={canvas2dRef}
          onPointerDown={handleCanvasPointerDown}
          className="block w-full h-full touch-none"
        />
      </div>

      {/* Pro Mode Isolated PlayCanvas v2.24.3 Sandbox Frame (sandbox="allow-scripts" only) */}
      {viewMode === 'player' && isProSandboxActive && activeProHtml && (
        <div className="absolute inset-0 z-10">
          <ProGameSandbox
            title={activeGameTitle}
            htmlCode={activeProHtml}
            runKey={proRunKey}
            fixing={fixingProGame}
            onScoreUpdate={handleProScoreUpdate}
            onRunFinished={handleProRunFinished}
            onAutoFix={(errMsg) => void handleAutoFixProGame(errMsg)}
          />
        </div>
      )}

      {/* Primary GameWave Social Discovery Hub */}
      {viewMode === 'hub' && (
        <div className="absolute inset-0 z-20">
          <GameWaveHub
            saveData={saveData}
            onPlayStudioGame={(tpl) => launchStudioGame(tpl, false)}
            onPlayCommunityGame={launchCommunityGame}
            onOpenCreator={() => {
              setCreatorSeedPrompt('');
              setCreatorSeedMode('pro');
              setCreatorExistingCode('');
              setCreatorRemixTitle('');
              setCreatorOpen(true);
            }}
            onOpenAssetLibrary={() => {
              setAssetLibraryOpen(true);
            }}
            onToggleStudioFavorite={handleToggleFavorite}
            onUpdateCoverSettings={handleUpdateCoverSettings}
            onShareLink={handleShareLink}
          />
        </div>
      )}

      {/* Full-Screen Player Chrome & Overlays */}
      {viewMode === 'player' && (
        <>
          {(!engineReady || contextLost) && !isProSandboxActive && (
            <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#090B10] text-white px-6 text-center">
              <div className="font-display text-xl font-semibold tracking-tight">
                {contextLost ? 'WebGL Context Paused' : 'Loading 3D Engine'}
              </div>
              <p className="text-xs text-[#8E98AC] mt-2 max-w-sm">
                {contextLost
                  ? 'Graphics context interrupted. Reloading active studio world.'
                  : 'Preparing real-asset WebGL2 PBR scene.'}
              </p>
            </div>
          )}

          {/* Perimeter Top HUD Bar */}
          <div
            className="fixed inset-x-0 top-0 z-30 pointer-events-none flex items-start justify-between gap-2 px-3 pt-3 sm:px-5 sm:pt-4"
            style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
          >
            {/* Top-Left: Back to GameWave Feed + Active Game Identity */}
            <div className="pointer-events-auto flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={returnToHub}
                aria-label="Back to PlayCanvas feed"
                className="min-h-[44px] px-3 sm:px-3.5 rounded-xl border border-white/12 bg-[#0D1017]/90 hover:bg-[#161B26] text-white flex items-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 text-[#FACC15]" />
                <span>Feed</span>
              </button>

              {(phase !== 'title' || isProSandboxActive) && (
                <div className="hidden md:flex flex-col px-3 py-1.5 rounded-xl border border-white/10 bg-[#0D1017]/84 min-w-0 max-w-[230px]">
                  <div className="font-display text-xs font-semibold text-white truncate">
                    {activeGameTitle}
                  </div>
                  <div className="text-[11px] text-[#8E98AC] truncate">
                    @{activeAuthorTag}
                  </div>
                </div>
              )}
            </div>

            {/* Top-Center: Draft Preview Action Bar OR Live Score Readout */}
            {activeDraft ? (
              <div className="pointer-events-auto flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-[#FACC15]/40 bg-[#0D1017]/92">
                <button
                  type="button"
                  onClick={() => {
                    setCreatorSeedPrompt(activeDraft.mode === 'pro' ? '' : activeDraft.prompt);
                    setCreatorSeedMode(activeDraft.mode);
                    setCreatorExistingCode(activeDraft.mode === 'pro' ? activeDraft.proHtmlCode : '');
                    setCreatorRemixTitle(activeDraft.title);
                    setCreatorOpen(true);
                  }}
                  className="min-h-[36px] px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#FACC15]" />
                  <span>Remix</span>
                </button>
                <button
                  type="button"
                  disabled={publishing}
                  onClick={() => void handlePublishDraft()}
                  className="min-h-[36px] px-3.5 rounded-lg bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] font-display text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {publishing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Publishing</span>
                    </>
                  ) : (
                    <>
                      <UploadCloud className="w-3.5 h-3.5" />
                      <span>{user ? 'Publish' : 'Sign in & Publish'}</span>
                    </>
                  )}
                </button>
              </div>
            ) : phase !== 'title' ? (
              <div className="pointer-events-none flex items-center gap-3 sm:gap-5 px-4 py-2 rounded-xl border border-white/12 bg-[#0D1017]/88">
                <div className="text-center">
                  <div className="text-[10px] text-[#8E98AC]">Score</div>
                  <div className="font-display text-base sm:text-lg font-bold text-white tabular-nums leading-tight">
                    {hud.score.toLocaleString()}
                  </div>
                </div>

                {!isProSandboxActive && (
                  <>
                    <div className="h-6 w-px bg-white/10" aria-hidden="true" />
                    <div className="text-center">
                      <div className="text-[10px] text-[#8E98AC]">{hud.metricLabel}</div>
                      <div className="font-display text-sm sm:text-base font-semibold text-[#FACC15] tabular-nums leading-tight">
                        {hud.metricValue}
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : null}

            {/* Top-Right: Like, Share, Touch, Mute, Studio, Pause */}
            <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
              {!activeDraft && (
                <button
                  type="button"
                  onClick={() => void handleToggleActiveLike()}
                  aria-label={isActiveLiked ? 'Unlike game' : 'Like game'}
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-white/12 bg-[#0D1017]/90 hover:bg-[#161B26] text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Heart
                    className="w-4 h-4"
                    fill={isActiveLiked ? '#FACC15' : 'none'}
                    stroke={isActiveLiked ? '#FACC15' : 'currentColor'}
                  />
                </button>
              )}

              {!activeDraft && (
                <button
                  type="button"
                  onClick={() => handleShareLink(activeGameId, activeGameTitle)}
                  aria-label="Share game link"
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-white/12 bg-[#0D1017]/90 hover:bg-[#161B26] text-[#CBD5E1] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                </button>
              )}

              {!isProSandboxActive && (
                <button
                  type="button"
                  onClick={handleCycleTouchQuick}
                  title={`Transparent Touch Controls: ${saveData.touchMode}`}
                  aria-label={`Touch controls mode ${saveData.touchMode}`}
                  className={`hidden sm:flex min-h-[44px] min-w-[44px] px-2.5 rounded-xl border text-xs font-medium items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    saveData.touchMode === 'always'
                      ? 'border-[#FACC15]/70 bg-[#FACC15]/15 text-[#FACC15]'
                      : 'border-white/12 bg-[#0D1017]/90 text-[#CBD5E1] hover:text-white hover:bg-[#161B26]'
                  }`}
                >
                  <Smartphone className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={saveData.muted ? 'Unmute audio' : 'Mute audio'}
                className="min-h-[44px] min-w-[44px] rounded-xl border border-white/12 bg-[#0D1017]/90 hover:bg-[#161B26] text-[#CBD5E1] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                {saveData.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              {isPlayCanvasActive && (
                <button
                  type="button"
                  onClick={() => {
                    setAssetLibraryOpen(true);
                  }}
                  aria-label="Open PlayCanvas & 3D Asset Vault"
                  className="min-h-[44px] px-3 rounded-xl border border-white/12 bg-[#0D1017]/90 hover:bg-[#161B26] text-[#FACC15] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Box className="w-4 h-4" />
                  <span className="hidden sm:inline">Assets</span>
                </button>
              )}

              {!isProSandboxActive && (
                <button
                  type="button"
                  onClick={() => setStudioOpen((v) => !v)}
                  aria-label="Toggle live Studio Inspector"
                  className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                    studioOpen
                      ? 'border-[#FACC15] bg-[#FACC15] text-[#14161D]'
                      : 'border-white/12 bg-[#0D1017]/90 hover:bg-[#161B26] text-white'
                  }`}
                >
                  <Sliders className="w-4 h-4" />
                  <span className="hidden sm:inline">Studio</span>
                </button>
              )}

              {isProSandboxActive ? (
                <button
                  type="button"
                  onClick={handleRestart}
                  aria-label="Restart Pro game"
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-white/12 bg-[#0D1017]/90 hover:bg-[#161B26] text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              ) : phase === 'playing' || phase === 'paused' ? (
                <button
                  type="button"
                  onClick={handleTogglePause}
                  aria-label={phase === 'paused' ? 'Resume game' : 'Pause game'}
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-white/12 bg-[#0D1017]/90 hover:bg-[#161B26] text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  {phase === 'paused' ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4" />}
                </button>
              ) : null}
            </div>
          </div>

          {/* Centered FPS Crosshair Overlay */}
          {phase === 'playing' && !isProSandboxActive && hud.showCrosshair && !catalogOpen && !studioOpen && (
            <div className="fixed inset-0 z-20 pointer-events-none flex items-center justify-center">
              <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
                <circle cx="20" cy="20" r="11" fill="none" stroke="rgba(250,204,21,0.85)" strokeWidth="1.5" />
                <circle cx="20" cy="20" r="2" fill="#F8FAFC" />
                <path d="M20 4 L20 11 M20 29 L20 36 M4 20 L11 20 M29 20 L36 20" stroke="#F8FAFC" strokeWidth="1.5" />
              </svg>
            </div>
          )}

          {/* Sports Precision Power / Timing Meter Overlay */}
          {phase === 'playing' && !isProSandboxActive && typeof hud.meterValue === 'number' && !catalogOpen && !studioOpen && (
            <div className="fixed bottom-24 sm:bottom-16 left-1/2 -translate-x-1/2 z-20 pointer-events-none w-64 sm:w-80 px-3">
              <div className="rounded-xl border border-white/16 bg-[#0D1017]/90 px-3.5 py-2.5">
                <div className="flex items-center justify-between text-[11px] mb-1.5">
                  <span className="font-display font-semibold text-white">
                    {hud.meterLabel ?? 'Power'}
                  </span>
                  <span className="font-mono-num text-[#FACC15]">
                    {Math.round(hud.meterValue * 100)}%
                  </span>
                </div>
                <div className="relative h-3 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="absolute inset-y-0 bg-emerald-400/35 border-x border-emerald-400/80"
                    style={{ left: '46%', width: '20%' }}
                  />
                  <div
                    className="absolute inset-y-0 left-0 bg-[#FACC15] transition-[width] duration-75"
                    style={{ width: `${Math.round(hud.meterValue * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Interactive Experience Hotspot Tip */}
          {phase === 'playing' && !isProSandboxActive && hud.interactiveTip && !catalogOpen && !studioOpen && (
            <div className="fixed bottom-24 sm:bottom-12 left-1/2 -translate-x-1/2 z-20 pointer-events-none max-w-xl px-4">
              <div className="px-4 py-2 rounded-xl border border-sky-400/35 bg-[#0D1017]/90 text-xs text-sky-100 text-center">
                {hud.interactiveTip}
              </div>
            </div>
          )}

          {/* Title Screen Overlay over Live 3D/2D Stage */}
          {phase === 'title' && !isProSandboxActive && !catalogOpen && (
            <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-5 sm:p-10">
              <div className="mt-14 sm:mt-16 max-w-xl">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#A2ACC0] tabular-nums">
                  <span className="text-[#FACC15] font-semibold">@{activeAuthorTag}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeTemplate.dimension}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeTemplate.engineName}</span>
                  <span aria-hidden="true">·</span>
                  <span>Tier {activeTemplate.difficulty}</span>
                </div>

                <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white mt-1.5 [text-wrap:balance]">
                  {activeGameTitle}
                </h1>
                <p className="text-sm sm:text-base text-[#B6C0D2] mt-2 max-w-md leading-relaxed">
                  {activeCommunityGame?.subtitle || activeDraft?.subtitle || activeTemplate.subtitle}
                </p>
              </div>

              {!studioOpen && (
                <div className="flex items-end justify-between gap-4 pb-2">
                  <div className="pointer-events-auto flex flex-col gap-3.5 max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleStartGame}
                        className="min-h-[48px] px-7 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] font-display text-sm sm:text-base font-bold tracking-wide flex items-center gap-2 transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>
                          {activeTemplate.dimension === 'Interactive' ? 'Enter Experience' : 'Play Now'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setCatalogOpen(true)}
                        className="min-h-[48px] px-5 rounded-xl border border-white/16 bg-[#0D1017]/90 hover:bg-[#171C28] text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Grid className="w-4 h-4 text-[#FACC15]" />
                        <span>{totalCount} Studio</span>
                      </button>

                      {!activeCommunityGame && !activeDraft && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Previous game"
                            onClick={() => handleStepTemplate(-1)}
                            className="min-h-[48px] min-w-[44px] rounded-xl border border-white/14 bg-[#0D1017]/88 hover:bg-[#171C28] text-white flex items-center justify-center cursor-pointer"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label="Next game"
                            onClick={() => handleStepTemplate(1)}
                            className="min-h-[48px] min-w-[44px] rounded-xl border border-white/14 bg-[#0D1017]/88 hover:bg-[#171C28] text-white flex items-center justify-center cursor-pointer"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#9BA5B8]">
                      <span className="text-[#CBD5E1]">
                        {isCoarseViewport ? activeTemplate.mobileHint : activeTemplate.controlHint}
                      </span>
                      {currentProgress && (
                        <span className="tabular-nums text-[#FACC15]">
                          Best {currentProgress.bestScore.toLocaleString()} · {currentProgress.stars}/3 Stars
                        </span>
                      )}
                    </div>
                  </div>

                  {activeCoverUrl && (
                    <div className="hidden lg:block pointer-events-auto w-44 rounded-xl overflow-hidden border border-white/16 bg-[#0D1017] shadow-2xl shrink-0">
                      <img
                        src={activeCoverUrl}
                        alt={`${activeGameTitle} cover`}
                        referrerPolicy="no-referrer"
                        className="w-full aspect-[3/4] object-cover block"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Subtle Desktop Controls Hint */}
          {phase === 'playing' && !isProSandboxActive && !showTouchControls && !studioOpen && !catalogOpen && !hud.interactiveTip && (
            <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none hidden sm:block">
              <div className="px-3.5 py-1.5 rounded-lg bg-[#0D1017]/78 border border-white/[0.08] text-[11px] text-[#9BA5B8] whitespace-nowrap">
                {activeTemplate.controlHint}
              </div>
            </div>
          )}

          {/* Mobile-First Transparent Touch Controls */}
          <TransparentTouchControls
            template={activeTemplate}
            input={host3dRef.current?.input ?? null}
            visible={showTouchControls}
            opacity={saveData.touchOpacity}
          />

          {/* Pause / Game Over / Victory Modal */}
          {(phase === 'paused' || phase === 'gameover' || phase === 'victory') && !isProSandboxActive && !catalogOpen && (
            <div className="fixed inset-0 z-35 flex items-center justify-center p-4 bg-[#090B10]/74">
              <div className="w-full max-w-md rounded-2xl border border-white/14 bg-[#161922] p-6 text-white shadow-2xl">
                <div className="text-xs text-[#8E98AC] tabular-nums">
                  @{activeAuthorTag} · {activeTemplate.dimension} · {activeTemplate.engineName}
                </div>
                <h2 className="font-display text-2xl font-bold mt-1">
                  {phase === 'paused'
                    ? 'Game Paused'
                    : phase === 'victory'
                      ? hud.bannerText ?? 'Stage Cleared'
                      : hud.bannerText ?? 'Run Complete'}
                </h2>
                <p className="text-xs text-[#9BA5B8] mt-1">{activeGameTitle}</p>

                <div className="mt-5 p-4 rounded-xl bg-[#111318] border border-white/[0.08] flex items-center justify-between">
                  <div>
                    <div className="text-[11px] text-[#8E98AC]">
                      {phase === 'paused' ? 'Current Score' : 'Final Score'}
                    </div>
                    <div className="font-display text-3xl font-bold text-white tabular-nums mt-0.5">
                      {hud.score.toLocaleString()}
                    </div>
                    {phase !== 'paused' && hud.isNewBest && (
                      <div className="text-xs text-[#FACC15] font-medium mt-0.5">
                        New Personal Record
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-1.5">
                    <div className="flex items-center gap-1">
                      {[1, 2, 3].map((n) => {
                        const earned =
                          phase === 'paused'
                            ? currentProgress?.stars ?? 0
                            : hud.earnedStars ?? 0;
                        return (
                          <Star
                            key={n}
                            className="w-5 h-5"
                            fill={earned >= n ? '#FACC15' : 'none'}
                            stroke={earned >= n ? '#FACC15' : '#475569'}
                          />
                        );
                      })}
                    </div>
                    <div className="text-[11px] text-[#8E98AC] tabular-nums">
                      Best {(currentProgress?.bestScore ?? hud.score).toLocaleString()}
                    </div>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-2.5">
                  {phase === 'paused' ? (
                    <button
                      type="button"
                      onClick={handleTogglePause}
                      className="col-span-2 min-h-[46px] rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] font-display text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Resume</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRestart}
                      className="col-span-2 min-h-[46px] rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] font-display text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Play Again</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={returnToHub}
                    className="min-h-[44px] rounded-xl border border-white/12 bg-white/[0.05] hover:bg-white/[0.1] text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4 text-[#FACC15]" />
                    <span>Back to Feed</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleShareLink(activeGameId, activeGameTitle)}
                    className="min-h-[44px] rounded-xl border border-white/12 bg-white/[0.05] hover:bg-white/[0.1] text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4 text-[#FACC15]" />
                    <span>Share Game</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Collapsible Live Studio Inspector */}
          {!isProSandboxActive && (
            <StudioDrawer
              open={studioOpen}
              template={activeTemplate}
              config={studioConfig}
              remixes={saveData.remixes}
              touchMode={saveData.touchMode}
              touchOpacity={saveData.touchOpacity}
              coverQuality={saveData.coverQuality}
              isPlayCanvasActive={isPlayCanvasActive}
              ssaoEnabled={pcSsaoEnabled}
              hdrBloomEnabled={pcHdrBloomEnabled}
              ammoReady={pcAmmoReady}
              activeScripts={pcActiveScripts}
              onClose={() => setStudioOpen(false)}
              onChangeConfig={handleUpdateStudio}
              onResetConfig={handleResetStudio}
              onSaveRemix={handleSaveRemix}
              onApplyRemix={handleApplyRemix}
              onDeleteRemix={handleDeleteRemix}
              onChangeTouch={handleUpdateTouch}
              onToggleSsao={handleToggleSsao}
              onToggleHdrBloom={handleToggleHdrBloom}
              onToggleScript={handleTogglePlayCanvasScript}
              onDropPhysicsProp={handleDropPhysicsProp}
            />
          )}

          {/* Unique 26-Title Studio Catalog Browser */}
          <CatalogDrawer
            open={catalogOpen}
            activeTemplateId={activeTemplate.id}
            saveData={saveData}
            onClose={() => setCatalogOpen(false)}
            onSelectTemplate={(tpl, autoPlay) => launchStudioGame(tpl, autoPlay)}
            onToggleFavorite={handleToggleFavorite}
            onUpdateCoverSettings={handleUpdateCoverSettings}
          />
        </>
      )}

      {/* Yellow Quick / Pro PlayCanvas AI Game Creator Sheet */}
      <GameCreatorSheet
        open={creatorOpen}
        initialPrompt={creatorSeedPrompt}
        initialMode={creatorSeedMode}
        existingProCode={creatorExistingCode}
        remixTitle={creatorRemixTitle}
        selectedAssets={selectedBuilderAssets}
        selectedHdri={selectedBuilderHdri}
        onClose={() => setCreatorOpen(false)}
        onOpenAssetLibrary={() => setAssetLibraryOpen(true)}
        onGameBuilt={launchBuiltDraft}
      />

      {/* Interactive PlayCanvas Engine v2 Asset, GSplat, ESM Script & HDRI Vault Modal */}
      <AssetLibraryModal
        open={assetLibraryOpen}
        inLive3DGame={isPlayCanvasActive}
        inPlayCanvasGame={isPlayCanvasActive}
        activePlayCanvasScripts={pcActiveScripts}
        selectedBuilderAssets={selectedBuilderAssets}
        selectedBuilderHdri={selectedBuilderHdri}
        onClose={() => setAssetLibraryOpen(false)}
        onSpawnPropInWorld={async (assetIdOrUrl, label, targetSize) => {
          if (!host3dRef.current) return;
          await host3dRef.current.injectLibraryProp(assetIdOrUrl, targetSize);
          showToast(`Spawned ${label} into PlayCanvas world`);
        }}
        onApplyPlayCanvasEnvInWorld={(atlasIdOrUrl, label) => {
          host3dRef.current?.applyEnvAtlas(atlasIdOrUrl);
          showToast(`Applied PlayCanvas ${label} sky`);
        }}
        onApplyHdriInWorld={(hdriIdOrUrl, label) => {
          if (!host3dRef.current) return;
          void host3dRef.current.applyHdrEnvironment(hdriIdOrUrl);
          showToast(`Prefiltering ${label} HDRI via PlayCanvas EnvLighting`);
        }}
        onApplyPbrInWorld={async (polyHavenId, label) => {
          if (!host3dRef.current) return;
          const ok = await host3dRef.current.applyLiveGroundPbr(polyHavenId);
          showToast(ok ? `Applied live PBR ${label} in PlayCanvas` : `Using studio PBR finish for ${label}`);
        }}
        onApplyDirectTextureInWorld={async (textureUrl, label) => {
          if (!host3dRef.current) return;
          const ok = await host3dRef.current.applyLiveGroundPbr({ diffuseUrl: textureUrl });
          showToast(ok ? `Applied PlayCanvas texture ${label}` : `Unable to apply ${label}`);
        }}
        onApplyHtmlzSkyInWorld={async (skyUrl, label) => {
          if (!host3dRef.current) return;
          const ok = await host3dRef.current.applyHtmlzSkyImage(skyUrl);
          showToast(ok ? `Applied HTMLZ skybox ${label}` : `Unable to apply skybox ${label}`);
        }}
        onTogglePlayCanvasScript={handleTogglePlayCanvasScript}
        onToggleBuilderAsset={(assetId) => {
          setSelectedBuilderAssets((prev) =>
            prev.includes(assetId) ? prev.filter((id) => id !== assetId) : [...prev.slice(-15), assetId]
          );
        }}
        onAttachAssetBatch={(assetIds, packLabel, skyboxUrl) => {
          setSelectedBuilderAssets((prev) => {
            const merged = Array.from(new Set([...prev, ...assetIds]));
            return merged.slice(-16);
          });
          if (skyboxUrl) {
            setSelectedBuilderHdri(skyboxUrl);
          }
          showToast(`Attached ${assetIds.length} assets from ${packLabel}`);
        }}
        onSelectBuilderHdri={(hdriId) => setSelectedBuilderHdri(hdriId)}
        onOpenBuilderWithSelection={() => {
          setAssetLibraryOpen(false);
          setCreatorOpen(true);
        }}
      />

      {/* First-Time Unique @gamerTag Onboarding Modal */}
      <GamerTagModal
        open={needsGamerTag}
        defaultDisplayName={user?.displayName || 'Player'}
        onClaim={async (input) => {
          await claimTag(input);
          showToast(`Welcome @${input.gamerTag}!`);
        }}
      />

      {/* Crisp Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] pointer-events-none px-4">
          <div className="px-4 py-2.5 rounded-xl bg-[#1A1D25] border border-[#FACC15]/40 text-xs font-medium text-white shadow-xl flex items-center gap-2">
            <Check className="w-3.5 h-3.5 text-[#FACC15] shrink-0" />
            <span>{toastMessage}</span>
          </div>
        </div>
      )}
    </div>
  );
}
