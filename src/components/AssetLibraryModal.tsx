import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pc from 'playcanvas';
import {
  Box,
  Check,
  Code2,
  Cpu,
  Globe,
  Layers,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import {
  BUNDLED_GLB_ASSETS,
  BUNDLED_HDRI_ENVIRONMENTS,
  PBR_SURFACE_LIBRARY,
  PLAYCANVAS_ENV_ATLASES,
  type AssetCategory,
  type BundledAssetEntry,
  type BundledHdriEntry,
  type PbrSurfaceSpec,
} from '../data/assetLibrary';
import { playCanvasVault } from '../engine/playcanvasAssetVault';
import { hexToColor } from '../engine/pbrFactory';
import { PLAYCANVAS_OFFICIAL_ESM_SCRIPTS } from '../engine/playcanvasScriptsRegistry';
import { HtmlzAssetBrowser } from './HtmlzAssetBrowser';

type LibraryTab = 'htmlz' | 'vault' | 'pc-repo' | 'open3d' | 'polyhaven-models' | 'pbr' | 'hdris';
type PlayCanvasRepoFilter = 'all' | 'model' | 'gsplat' | 'skies' | 'texture' | 'script';

interface Open3DCatalogItem {
  id: string;
  name: string;
  source: string;
  thumbnail: string;
  modelUrl: string;
}

interface PlayCanvasRepoItem {
  id: string;
  name: string;
  path: string;
  kind: 'model' | 'gsplat' | 'hdri' | 'env-atlas' | 'texture' | 'lut' | 'audio' | 'script';
  size: number;
  fileUrl: string;
}

interface PolyHavenCatalogItem {
  id: string;
  name: string;
  type: string;
  categories: string[];
  tags: string[];
  downloadCount: number;
  thumbnail: string;
}

interface PolyHavenFilesResult {
  id: string;
  hdrUrl: string | null;
  gltfUrl: string | null;
  pbr?: {
    diffuseUrl: string | null;
    roughUrl: string | null;
    normalUrl: string | null;
  };
}

export interface AssetLibraryModalProps {
  open: boolean;
  /** True when opened during an active 3D gameplay session (PlayCanvas Engine v2) */
  inLive3DGame: boolean;
  inPlayCanvasGame?: boolean;
  activePlayCanvasScripts?: string[];
  selectedBuilderAssets: string[];
  selectedBuilderHdri: string;
  onClose: () => void;
  onSpawnPropInWorld?: (assetIdOrUrl: string, label: string, targetSize?: number) => Promise<void>;
  onApplyHdriInWorld?: (hdriIdOrUrl: string, label: string) => void;
  onApplyPlayCanvasEnvInWorld?: (atlasIdOrUrl: string, label: string) => void;
  onApplyPbrInWorld?: (polyHavenId: string, label: string) => Promise<void>;
  onApplyDirectTextureInWorld?: (textureUrl: string, label: string) => Promise<void>;
  onApplyHtmlzSkyInWorld?: (skyUrl: string, label: string) => Promise<void>;
  onTogglePlayCanvasScript?: (scriptId: string, label: string) => void;
  onToggleBuilderAsset: (assetId: string) => void;
  onAttachAssetBatch?: (assetIds: string[], packLabel: string, skyboxUrl?: string | null) => void;
  onSelectBuilderHdri: (hdriId: string) => void;
  onOpenBuilderWithSelection: () => void;
}

const VAULT_CATEGORIES: Array<{ id: 'all' | AssetCategory; label: string }> = [
  { id: 'all', label: `All (${BUNDLED_GLB_ASSETS.length})` },
  { id: 'splats', label: '3D Splats' },
  { id: 'architecture', label: 'Worlds' },
  { id: 'vehicles', label: 'Vehicles' },
  { id: 'characters', label: 'Characters' },
  { id: 'scifi', label: 'Sci-Fi' },
  { id: 'wildlife', label: 'Wildlife' },
  { id: 'sports', label: 'Sports' },
  { id: 'lighting', label: 'Lighting' },
  { id: 'props', label: 'Props' },
];

function formatByteSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Native PlayCanvas Engine v2 360° Turntable Inspector supporting GLB, Draco GLB, Multi-Clip Anim, AND 3D Gaussian Splats (.ply/.sog).
 */
const LiveAssetTurntable: React.FC<{ assetIdOrUrl: string | null; label: string }> = ({
  assetIdOrUrl,
  label,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const appRef = useRef<pc.AppBase | null>(null);
  const pivotRef = useRef<pc.Entity | null>(null);
  const [engineBooted, setEngineBooted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  // Boot a dedicated lightweight PlayCanvas Engine v2 turntable viewport once while modal is open
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let disposed = false;
    let ro: ResizeObserver | null = null;

    playCanvasVault.ensureDracoConfigured();

    pc.createGraphicsDevice(canvas, {
      deviceTypes: [pc.DEVICETYPE_WEBGL2],
      antialias: true,
      alpha: true,
      powerPreference: 'default',
    })
      .then((device) => {
        if (disposed) {
          device.destroy();
          return;
        }
        device.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);

        const options = new pc.AppOptions();
        options.graphicsDevice = device;
        options.componentSystems = [
          pc.RenderComponentSystem,
          pc.CameraComponentSystem,
          pc.LightComponentSystem,
          pc.AnimComponentSystem,
          pc.GSplatComponentSystem,
          pc.ScriptComponentSystem,
        ];
        options.resourceHandlers = [
          pc.RenderHandler,
          pc.AnimationHandler,
          pc.AnimClipHandler,
          pc.AnimStateGraphHandler,
          pc.ModelHandler,
          pc.MaterialHandler,
          pc.TextureHandler,
          pc.BinaryHandler,
          pc.JsonHandler,
          pc.ContainerHandler,
          pc.GSplatHandler,
        ];

        const app = new pc.AppBase(canvas);
        app.init(options);
        app.setCanvasFillMode(pc.FILLMODE_NONE);
        app.setCanvasResolution(pc.RESOLUTION_AUTO);
        app.scene.exposure = 0.92;
        app.scene.skyboxIntensity = 0.65;
        app.scene.ambientLight = hexToColor('#1E2636');

        const cam = new pc.Entity('TurntableCamera');
        cam.addComponent('camera', {
          clearColor: new pc.Color(0.07, 0.085, 0.12, 1),
          fov: 42,
          nearClip: 0.1,
          farClip: 80,
          toneMapping: pc.TONEMAP_ACES2,
        });
        cam.setPosition(0, 1.55, 3.65);
        cam.lookAt(0, 0.92, 0);
        app.root.addChild(cam);

        const key = new pc.Entity('TurntableKey');
        key.addComponent('light', {
          type: 'directional',
          color: hexToColor('#FFF2DA'),
          intensity: 1.25,
          castShadows: false,
        });
        key.setEulerAngles(46, 36, 0);
        app.root.addChild(key);

        const rim = new pc.Entity('TurntableRim');
        rim.addComponent('light', {
          type: 'directional',
          color: hexToColor('#7DD3FC'),
          intensity: 0.62,
          castShadows: false,
        });
        rim.setEulerAngles(-24, -145, 0);
        app.root.addChild(rim);

        // Dark studio pedestal disc
        const plinth = new pc.Entity('TurntablePlinth');
        plinth.addComponent('render', { type: 'cylinder' });
        plinth.setLocalScale(2.9, 0.08, 2.9);
        plinth.setPosition(0, -0.04, 0);
        const plinthMat = new pc.StandardMaterial();
        plinthMat.diffuse = hexToColor('#181D28');
        plinthMat.metalness = 0.42;
        plinthMat.gloss = 0.56;
        plinthMat.useMetalness = true;
        plinthMat.update();
        if (plinth.render) {
          for (const mi of plinth.render.meshInstances) {
            mi.material = plinthMat;
          }
        }
        app.root.addChild(plinth);

        const pivot = new pc.Entity('TurntablePivot');
        app.root.addChild(pivot);

        playCanvasVault
          .loadEnvAtlas(app, 'pc-product-studio')
          .then(({ texture }) => {
            if (!disposed && appRef.current) {
              app.scene.envAtlas = texture;
            }
          })
          .catch(() => {});

        const syncSize = () => {
          const parent = canvas.parentElement;
          const w = parent ? parent.clientWidth : 320;
          const h = parent ? parent.clientHeight : 210;
          if (w > 0 && h > 0) {
            app.resizeCanvas(w, h);
          }
        };
        syncSize();
        ro = new ResizeObserver(syncSize);
        if (canvas.parentElement) ro.observe(canvas.parentElement);

        app.on('update', (dt: number) => {
          pivot.rotate(0, dt * 34, 0);
        });

        app.start();
        appRef.current = app;
        pivotRef.current = pivot;
        setEngineBooted(true);
      })
      .catch(() => {
        if (!disposed) setFailed(true);
      });

    return () => {
      disposed = true;
      ro?.disconnect();
      setEngineBooted(false);
      pivotRef.current = null;
      if (appRef.current) {
        appRef.current.destroy();
        appRef.current = null;
      }
    };
  }, []);

  // Swap active GLB / Draco / 3D Gaussian Splat inside the running PlayCanvas turntable
  useEffect(() => {
    const app = appRef.current;
    const pivot = pivotRef.current;
    if (!engineBooted || !app || !pivot || !assetIdOrUrl) return;

    let cancelled = false;
    while (pivot.children.length > 0) {
      pivot.children[0].destroy();
    }

    setLoading(true);
    setFailed(false);

    playCanvasVault
      .instantiateGlb(app, assetIdOrUrl, {
        targetSize: 2.05,
        autoPlayAnim: true,
        revealEffect: true,
      })
      .then((spawned) => {
        if (cancelled || !pivotRef.current) {
          spawned.root.destroy();
          return;
        }
        pivot.setEulerAngles(0, 0, 0);
        pivot.addChild(spawned.root);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setLoading(false);
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [engineBooted, assetIdOrUrl]);

  return (
    <div className="relative w-full h-48 sm:h-56 rounded-2xl overflow-hidden bg-gradient-to-b from-[#1A202D] to-[#0E1118] border border-white/[0.08]">
      <canvas ref={canvasRef} className="w-full h-full block" />
      <div className="pointer-events-none absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] text-[#B6C0D2]">
        <span className="font-display font-semibold text-white truncate">{label}</span>
        <span className="text-[#FACC15] shrink-0">PlayCanvas v2 · 360° Preview</span>
      </div>
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0E1118]/65">
          <Loader2 className="w-5 h-5 text-[#FACC15] animate-spin" />
        </div>
      )}
      {failed && (
        <div className="absolute inset-0 flex items-center justify-center text-xs text-[#9AA4B8] px-4 text-center">
          Preview unavailable offline — asset can still be spawned or attached.
        </div>
      )}
    </div>
  );
};

export const AssetLibraryModal: React.FC<AssetLibraryModalProps> = ({
  open,
  inLive3DGame,
  inPlayCanvasGame,
  activePlayCanvasScripts = [],
  selectedBuilderAssets,
  selectedBuilderHdri,
  onClose,
  onSpawnPropInWorld,
  onApplyHdriInWorld,
  onApplyPlayCanvasEnvInWorld,
  onApplyPbrInWorld,
  onApplyDirectTextureInWorld,
  onApplyHtmlzSkyInWorld,
  onTogglePlayCanvasScript,
  onToggleBuilderAsset,
  onAttachAssetBatch,
  onSelectBuilderHdri,
  onOpenBuilderWithSelection,
}) => {
  const [activeTab, setActiveTab] = useState<LibraryTab>('htmlz');
  const [search, setSearch] = useState('');
  const [vaultCategory, setVaultCategory] = useState<'all' | AssetCategory>('all');
  const [previewAsset, setPreviewAsset] = useState<{ idOrUrl: string; label: string; desc: string }>(
    () => ({
      idOrUrl: '/htmlz-assets/03_Weapons/m4_carbine.glb',
      label: 'M4 Carbine',
      desc: 'Tactical FPS Warehouse · HTMLZ 1,920 PlayCanvas Library',
    })
  );

  // Full Official github.com/playcanvas/engine Repo Catalog state (410+ items, zero API key)
  const [pcRepoItems, setPcRepoItems] = useState<PlayCanvasRepoItem[]>([]);
  const [pcRepoTotal, setPcRepoTotal] = useState<number>(0);
  const [pcRepoFilter, setPcRepoFilter] = useState<PlayCanvasRepoFilter>('all');
  const [pcRepoLoading, setPcRepoLoading] = useState(false);

  // Live Poly Haven API state
  const [phItems, setPhItems] = useState<PolyHavenCatalogItem[]>([]);
  const [phTotal, setPhTotal] = useState<number>(0);
  const [phLoading, setPhLoading] = useState(false);
  const [phError, setPhError] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // Live Free Open 3D Game Kits (pmndrs CC0 + Khronos PBR — zero API key)
  const [open3dItems, setOpen3dItems] = useState<Open3DCatalogItem[]>([]);
  const [open3dTotal, setOpen3dTotal] = useState<number>(0);
  const [open3dSource, setOpen3dSource] = useState<'all' | 'pmndrs' | 'khronos'>('all');
  const [open3dLoading, setOpen3dLoading] = useState(false);

  // Fetch Official github.com/playcanvas/engine Repository Catalog
  useEffect(() => {
    if (!open || activeTab !== 'pc-repo') return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setPcRepoLoading(true);
      const params = new URLSearchParams({
        kind: pcRepoFilter,
        limit: '96',
      });
      if (search.trim()) params.set('q', search.trim());
      fetch(`/api/assets/playcanvas-repo/catalog?${params.toString()}`)
        .then((r) => (r.ok ? r.json() : { items: [], totalAvailable: 0 }))
        .then((data: { items?: PlayCanvasRepoItem[]; totalAvailable?: number }) => {
          if (cancelled) return;
          setPcRepoItems(data.items || []);
          setPcRepoTotal(data.totalAvailable || 0);
        })
        .catch(() => {
          if (!cancelled) setPcRepoItems([]);
        })
        .finally(() => {
          if (!cancelled) setPcRepoLoading(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, activeTab, search, pcRepoFilter]);

  useEffect(() => {
    if (!open || activeTab !== 'open3d') return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setOpen3dLoading(true);
      const params = new URLSearchParams({ source: open3dSource, limit: '60' });
      if (search.trim()) params.set('q', search.trim());
      fetch(`/api/assets/open3d/catalog?${params.toString()}`)
        .then((r) => (r.ok ? r.json() : { items: [], totalAvailable: 0 }))
        .then((data: { items?: Open3DCatalogItem[]; totalAvailable?: number }) => {
          if (cancelled) return;
          setOpen3dItems(data.items || []);
          setOpen3dTotal(data.totalAvailable || 0);
        })
        .catch(() => {
          if (!cancelled) setOpen3dItems([]);
        })
        .finally(() => {
          if (!cancelled) setOpen3dLoading(false);
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, activeTab, search, open3dSource]);

  // Fetch Poly Haven open CC0 catalog dynamically when switching to live tabs or searching
  useEffect(() => {
    if (!open) return;
    if (activeTab === 'htmlz' || activeTab === 'vault' || activeTab === 'pc-repo' || activeTab === 'open3d') return;

    const apiType =
      activeTab === 'polyhaven-models' ? 'models' : activeTab === 'pbr' ? 'textures' : 'hdris';

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setPhLoading(true);
      setPhError(null);
      const params = new URLSearchParams({
        type: apiType,
        limit: '48',
      });
      if (search.trim()) params.set('q', search.trim());

      fetch(`/api/assets/polyhaven/catalog?${params.toString()}`)
        .then(async (r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return (await r.json()) as {
            items?: PolyHavenCatalogItem[];
            totalAvailable?: number;
          };
        })
        .then((data) => {
          if (cancelled) return;
          setPhItems(data.items || []);
          setPhTotal(data.totalAvailable || 0);
        })
        .catch(() => {
          if (!cancelled) {
            setPhError('Live Poly Haven catalog temporarily unreachable. Bundled assets remain ready.');
            setPhItems([]);
          }
        })
        .finally(() => {
          if (!cancelled) setPhLoading(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, activeTab, search]);

  const filteredVault = useMemo<BundledAssetEntry[]>(() => {
    const q = search.trim().toLowerCase();
    return BUNDLED_GLB_ASSETS.filter((item) => {
      if (vaultCategory !== 'all' && item.category !== vaultCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [search, vaultCategory]);

  const filteredOfficialScripts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return PLAYCANVAS_OFFICIAL_ESM_SCRIPTS;
    return PLAYCANVAS_OFFICIAL_ESM_SCRIPTS.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.modulePath.toLowerCase().includes(q)
    );
  }, [search]);

  const filteredBundledPbr = useMemo<PbrSurfaceSpec[]>(() => {
    const q = search.trim().toLowerCase();
    if (!q) return PBR_SURFACE_LIBRARY;
    return PBR_SURFACE_LIBRARY.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
    );
  }, [search]);

  const filteredBundledHdris = useMemo<BundledHdriEntry[]>(() => {
    const q = search.trim().toLowerCase();
    if (!q) return BUNDLED_HDRI_ENVIRONMENTS;
    return BUNDLED_HDRI_ENVIRONMENTS.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.mood.toLowerCase().includes(q) ||
        h.description.toLowerCase().includes(q)
    );
  }, [search]);

  if (!open) return null;

  const resolvePolyHavenFiles = async (id: string): Promise<PolyHavenFilesResult | null> => {
    try {
      const res = await fetch(`/api/assets/polyhaven/files/${encodeURIComponent(id)}`);
      if (!res.ok) return null;
      return (await res.json()) as PolyHavenFilesResult;
    } catch {
      return null;
    }
  };

  const handleSpawnBundled = async (asset: BundledAssetEntry) => {
    if (!onSpawnPropInWorld) return;
    setBusyActionId(asset.id);
    try {
      await onSpawnPropInWorld(asset.id, asset.name, Math.min(4.8, Math.max(1.8, asset.targetSize)));
    } finally {
      setBusyActionId(null);
    }
  };

  const handlePlayCanvasRepoAction = async (item: PlayCanvasRepoItem) => {
    if (item.kind === 'model' || item.kind === 'gsplat') {
      if (inLive3DGame && onSpawnPropInWorld) {
        setBusyActionId(item.id);
        try {
          await onSpawnPropInWorld(item.fileUrl, item.name, item.kind === 'gsplat' ? 3.8 : 3.0);
        } finally {
          setBusyActionId(null);
        }
      } else {
        setPreviewAsset({
          idOrUrl: item.fileUrl,
          label: item.name,
          desc: `Official PlayCanvas Engine v2 ${item.kind === 'gsplat' ? '3D Gaussian Splat' : 'GLB Model'} (${item.path})`,
        });
      }
      return;
    }

    if (item.kind === 'env-atlas') {
      if (inLive3DGame && onApplyPlayCanvasEnvInWorld) {
        onApplyPlayCanvasEnvInWorld(item.fileUrl, item.name);
      } else {
        onSelectBuilderHdri(item.name);
      }
      return;
    }

    if (item.kind === 'hdri') {
      if (inLive3DGame && onApplyHdriInWorld) {
        onApplyHdriInWorld(item.fileUrl, item.name);
      } else {
        onSelectBuilderHdri(item.name);
      }
      return;
    }

    if (item.kind === 'texture' && inLive3DGame && onApplyDirectTextureInWorld) {
      setBusyActionId(item.id);
      try {
        await onApplyDirectTextureInWorld(item.fileUrl, item.name);
      } finally {
        setBusyActionId(null);
      }
    }
  };

  const handlePolyHavenModelAction = async (item: PolyHavenCatalogItem, mode: 'spawn' | 'preview') => {
    setBusyActionId(item.id);
    try {
      const files = await resolvePolyHavenFiles(item.id);
      if (files?.gltfUrl) {
        if (mode === 'preview') {
          setPreviewAsset({
            idOrUrl: files.gltfUrl,
            label: item.name,
            desc: `Live Poly Haven CC0 3D Model (${item.categories.join(', ')})`,
          });
        } else if (onSpawnPropInWorld) {
          await onSpawnPropInWorld(files.gltfUrl, item.name, 2.8);
        }
      }
    } finally {
      setBusyActionId(null);
    }
  };

  const handlePolyHavenHdriApply = async (item: PolyHavenCatalogItem) => {
    if (!onApplyHdriInWorld) return;
    setBusyActionId(item.id);
    try {
      const files = await resolvePolyHavenFiles(item.id);
      if (files?.hdrUrl) {
        onApplyHdriInWorld(files.hdrUrl, item.name);
      }
    } finally {
      setBusyActionId(null);
    }
  };

  const handlePolyHavenPbrApply = async (polyHavenId: string, label: string) => {
    if (!onApplyPbrInWorld) return;
    setBusyActionId(polyHavenId);
    try {
      await onApplyPbrInWorld(polyHavenId, label);
    } finally {
      setBusyActionId(null);
    }
  };

  const showTurntable =
    activeTab === 'htmlz' ||
    activeTab === 'vault' ||
    activeTab === 'open3d' ||
    activeTab === 'polyhaven-models' ||
    (activeTab === 'pc-repo' &&
      (pcRepoFilter === 'all' || pcRepoFilter === 'model' || pcRepoFilter === 'gsplat'));

  return (
    <div className="fixed inset-0 z-50 flex flex-col sm:items-center sm:justify-center bg-[#090B10]/85 backdrop-blur-sm sm:p-4">
      <div className="w-full h-full sm:h-[88vh] sm:max-w-5xl flex flex-col bg-[#111318] sm:rounded-3xl border border-white/10 overflow-hidden shadow-2xl text-white">
        {/* Header Bar */}
        <div
          className="shrink-0 px-4 sm:px-6 py-3.5 border-b border-white/[0.07] flex items-center justify-between gap-3 bg-[#141720]"
          style={{ paddingTop: 'max(0.85rem, env(safe-area-inset-top))' }}
        >
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-white truncate">
              PlayCanvas Engine v2 &amp; HTMLZ 3D Asset Vault
            </h2>
            <p className="text-xs text-[#9AA4B8] truncate">
              1,920 HTMLZ assets (58 packs · 394 ESM systems) + {BUNDLED_GLB_ASSETS.length} Studio GLBs &amp; Splats + PlayCanvas Repo
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Asset Library"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs & Live Search */}
        <div className="shrink-0 px-4 sm:px-6 pt-3 pb-3 border-b border-white/[0.06] space-y-3 bg-[#111318]">
          <div className="flex items-center gap-2 overflow-x-auto atelier-scroll">
            {(
              [
                { id: 'htmlz', label: 'HTMLZ 1,920 (58 Packs)', icon: Sparkles },
                { id: 'vault', label: `PlayCanvas Studio (${BUNDLED_GLB_ASSETS.length})`, icon: Box },
                { id: 'pc-repo', label: 'PlayCanvas Repo (410+)', icon: Cpu },
                { id: 'open3d', label: 'Free CC0 Kits (430+)', icon: Globe },
                { id: 'polyhaven-models', label: 'Poly Haven 3D', icon: Globe },
                { id: 'pbr', label: 'PBR Materials', icon: Layers },
                { id: 'hdris', label: 'Skies & HDRIs', icon: Sun },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#FACC15] text-[#14161D]'
                      : 'bg-[#1A1D25] text-[#CBD5E1] hover:text-white border border-white/[0.06]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#7F889B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  activeTab === 'htmlz'
                    ? 'Search 1,920 HTMLZ assets & 58 packs (carbine, cyberpunk, shinobi, podracer, seaplane, system)...'
                    : activeTab === 'vault'
                      ? 'Search Bitmoji, Biker Splat, Guitar Splat, Stanford Dragon, FPS Map, Ferrari...'
                      : activeTab === 'pc-repo'
                        ? 'Search PlayCanvas repo models, splats (.ply/.sog), HDRIs, textures, ESM scripts...'
                        : activeTab === 'open3d'
                          ? 'Search 430+ free CC0 cars, weapons, trees, castles, spaceships...'
                          : activeTab === 'polyhaven-models'
                            ? 'Search 500+ live CC0 3D models (crate, barrel, chair, plant, rock)...'
                            : activeTab === 'pbr'
                              ? 'Search asphalt, wood, grass, metal, brick, marble...'
                              : 'Search sunset, night, studio, forest, beach HDRIs...'
                }
                className="w-full min-h-[42px] pl-10 pr-9 rounded-xl bg-[#1A1D25] border border-white/10 focus:border-[#FACC15] focus:outline-none text-sm text-white placeholder:text-[#7F889B]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[32px] min-w-[32px] flex items-center justify-center text-[#9AA4B8] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {activeTab === 'vault' && (
              <div className="flex items-center gap-1.5 overflow-x-auto atelier-scroll">
                {VAULT_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setVaultCategory(c.id)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      vaultCategory === c.id
                        ? 'bg-white text-[#14161D]'
                        : 'bg-[#1A1D25] text-[#9AA4B8] hover:text-white'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            )}

            {activeTab === 'pc-repo' && (
              <div className="flex items-center gap-1.5 overflow-x-auto atelier-scroll">
                {(
                  [
                    { id: 'all', label: 'All Repo' },
                    { id: 'model', label: '3D Models' },
                    { id: 'gsplat', label: '3D Splats' },
                    { id: 'skies', label: 'Skies & HDRIs' },
                    { id: 'texture', label: 'Textures' },
                    { id: 'script', label: 'ESM Scripts' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPcRepoFilter(f.id)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      pcRepoFilter === f.id
                        ? 'bg-white text-[#14161D]'
                        : 'bg-[#1A1D25] text-[#9AA4B8] hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Main Content Grid */}
        <div className="flex-1 overflow-y-auto atelier-scroll p-4 sm:p-6 space-y-5">
          {/* Interactive Native PlayCanvas Engine v2 3D & GSplat Turntable Inspector */}
          {showTurntable && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center rounded-2xl bg-[#161A23] border border-white/[0.07] p-3.5">
              <div className="md:col-span-6">
                <LiveAssetTurntable assetIdOrUrl={previewAsset.idOrUrl} label={previewAsset.label} />
              </div>
              <div className="md:col-span-6 space-y-2.5 px-1">
                <div className="text-[11px] font-medium text-[#FACC15]">
                  Native PlayCanvas Engine v2 Inspector (GLB · Draco · Multi-Clip Anim · 3D Gaussian Splats)
                </div>
                <h3 className="font-display text-lg font-bold text-white leading-tight">
                  {previewAsset.label}
                </h3>
                <p className="text-xs text-[#9AA4B8] leading-relaxed">{previewAsset.desc}</p>
                <div className="pt-1 flex flex-wrap items-center gap-2">
                  {inLive3DGame && onSpawnPropInWorld && (
                    <button
                      type="button"
                      disabled={busyActionId === previewAsset.idOrUrl}
                      onClick={() => void onSpawnPropInWorld(previewAsset.idOrUrl, previewAsset.label, 3.2)}
                      className="min-h-[42px] px-4 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] font-display text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Spawn into PlayCanvas World</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onToggleBuilderAsset(previewAsset.idOrUrl)}
                    className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                      selectedBuilderAssets.includes(previewAsset.idOrUrl)
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                        : 'bg-[#1F2432] border-white/10 text-white hover:bg-[#272D3E]'
                    }`}
                  >
                    {selectedBuilderAssets.includes(previewAsset.idOrUrl) ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Attached to AI Builder</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 text-[#FACC15]" />
                        <span>Attach to AI Builder</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 0: HTMLZ 1,920 PlayCanvas v2+ Library (7 Categories · 58 Game Packs · 394 ESM Systems) */}
          {activeTab === 'htmlz' && (
            <HtmlzAssetBrowser
              open={open}
              search={search}
              inLive3DGame={inLive3DGame}
              selectedBuilderAssets={selectedBuilderAssets}
              selectedBuilderHdri={selectedBuilderHdri}
              previewAssetUrl={previewAsset.idOrUrl}
              onSelectGlbPreview={(asset) => setPreviewAsset(asset)}
              onSpawnPropInWorld={onSpawnPropInWorld}
              onApplyDirectTextureInWorld={onApplyDirectTextureInWorld}
              onApplyHtmlzSkyInWorld={onApplyHtmlzSkyInWorld}
              onToggleBuilderAsset={onToggleBuilderAsset}
              onAttachAssetBatch={onAttachAssetBatch}
              onSelectBuilderHdri={onSelectBuilderHdri}
            />
          )}

          {/* TAB 1: 97 Local Bundled GLBs & 3D Gaussian Splats */}
          {activeTab === 'vault' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredVault.map((asset) => {
                const isSelected = selectedBuilderAssets.includes(asset.id);
                const isInspecting = previewAsset.idOrUrl === asset.id;
                return (
                  <div
                    key={asset.id}
                    onClick={() =>
                      setPreviewAsset({
                        idOrUrl: asset.id,
                        label: asset.name,
                        desc: asset.description,
                      })
                    }
                    className={`rounded-2xl p-3.5 border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
                      isInspecting
                        ? 'bg-[#1E2432] border-[#FACC15]/60'
                        : 'bg-[#161922] border-white/[0.07] hover:border-white/20'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-display text-sm font-semibold text-white leading-snug">
                          {asset.name}
                        </div>
                        <span className="text-[10px] font-medium text-[#8E98AC] uppercase shrink-0">
                          {asset.assetFormat === 'gsplat' ? '3D SPLAT' : asset.category}
                        </span>
                      </div>
                      <p className="text-xs text-[#9AA4B8] mt-1 line-clamp-2 leading-relaxed">
                        {asset.description}
                      </p>
                      <div className="mt-2 text-[11px] text-[#7F889B] flex flex-wrap items-center gap-2">
                        <span>{asset.source}</span>
                        {asset.animated && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#FACC15]">
                              {asset.animUrls ? 'Multi-Clip StateGraph' : 'Rigged / Animated'}
                            </span>
                          </>
                        )}
                        {asset.assetFormat === 'gsplat' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-sky-300">GSplat Shader</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {inLive3DGame && onSpawnPropInWorld && (
                        <button
                          type="button"
                          disabled={busyActionId === asset.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleSpawnBundled(asset);
                          }}
                          className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          {busyActionId === asset.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          <span>Spawn</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleBuilderAsset(asset.id);
                        }}
                        className={`flex-1 min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 border cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                            : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/10 text-white'
                        }`}
                      >
                        {isSelected ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5 text-[#FACC15]" />
                        )}
                        <span>{isSelected ? 'Attached' : 'Use in AI'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 1A: Full Official github.com/playcanvas/engine Repository + Bundled ESM Script Suite */}
          {activeTab === 'pc-repo' && (
            <div className="space-y-5">
              {/* Bundled PlayCanvas Official ESM Script Suite */}
              {(pcRepoFilter === 'all' || pcRepoFilter === 'script') && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#9AA4B8]">
                    <span className="font-semibold text-white flex items-center gap-1.5">
                      <Code2 className="w-4 h-4 text-[#FACC15]" />
                      <span>
                        Bundled PlayCanvas Engine v2 Official ESM Script Suite ({filteredOfficialScripts.length})
                      </span>
                    </span>
                    <span>playcanvas/scripts/esm/*.mjs</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredOfficialScripts.map((script) => {
                      const isActive = activePlayCanvasScripts.includes(script.id);
                      return (
                        <div
                          key={script.id}
                          className={`rounded-2xl p-3.5 border flex flex-col justify-between gap-2.5 ${
                            isActive
                              ? 'bg-[#1D2433] border-[#FACC15]/70'
                              : 'bg-[#161922] border-white/[0.07]'
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="font-display text-xs font-bold text-white">
                                {script.name}
                              </div>
                              <span className="text-[10px] uppercase text-[#8E98AC] shrink-0">
                                {script.category}
                              </span>
                            </div>
                            <p className="text-xs text-[#9AA4B8] mt-1 leading-relaxed">
                              {script.description}
                            </p>
                            <div className="mt-1.5 text-[10px] text-[#7F889B] truncate">
                              {script.modulePath}
                            </div>
                          </div>

                          {inPlayCanvasGame && script.liveToggleable && onTogglePlayCanvasScript ? (
                            <button
                              type="button"
                              onClick={() => onTogglePlayCanvasScript(script.id, script.name)}
                              className={`w-full min-h-[36px] rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                                isActive
                                  ? 'bg-emerald-500/20 border border-emerald-400/60 text-emerald-200'
                                  : 'bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D]'
                              }`}
                            >
                              {isActive ? 'Active in World (Disable)' : 'Enable Live in World'}
                            </button>
                          ) : (
                            <div className="text-[11px] text-[#8E98AC]">
                              {script.liveToggleable
                                ? 'Launch any 3D game to toggle live'
                                : 'Registered in PlayCanvas Engine v2 runtime'}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Live Indexed github.com/playcanvas/engine Git Tree */}
              <section className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9AA4B8]">
                  <span>
                    Direct <strong className="text-white">github.com/playcanvas/engine</strong> Asset &amp; Splat Streamer (Zero API Key)
                  </span>
                  {pcRepoTotal > 0 && (
                    <span className="tabular-nums text-[#FACC15]">
                      {pcRepoTotal} official PlayCanvas repository files indexed
                    </span>
                  )}
                </div>

                {pcRepoLoading ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#9AA4B8]">
                    <Loader2 className="w-4 h-4 text-[#FACC15] animate-spin" />
                    <span>Indexing official github.com/playcanvas/engine tree...</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {pcRepoItems.map((item) => {
                      const isSelected = selectedBuilderAssets.includes(item.id);
                      const isPreviewable = item.kind === 'model' || item.kind === 'gsplat';
                      const isTexture = item.kind === 'texture' || item.kind === 'env-atlas';
                      return (
                        <div
                          key={item.id}
                          onClick={() => {
                            if (isPreviewable) {
                              setPreviewAsset({
                                idOrUrl: item.fileUrl,
                                label: item.name,
                                desc: `Official PlayCanvas Engine v2 ${item.kind === 'gsplat' ? '3D Gaussian Splat' : 'GLB Model'} (${item.path})`,
                              });
                            }
                          }}
                          className={`rounded-2xl p-3.5 bg-[#161922] border border-white/[0.07] hover:border-white/20 flex flex-col justify-between gap-3 ${
                            isPreviewable ? 'cursor-pointer' : ''
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            {isTexture && (
                              <img
                                src={item.fileUrl}
                                alt={item.name}
                                loading="lazy"
                                className="w-12 h-12 rounded-xl object-cover bg-[#0D1017] border border-white/10 shrink-0"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="font-display text-xs font-bold text-white truncate">
                                  {item.name}
                                </div>
                                <span className="text-[10px] uppercase text-[#FACC15] shrink-0">
                                  {item.kind}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#8E98AC] truncate mt-0.5">
                                {item.path}
                              </div>
                              {item.size > 0 && (
                                <div className="text-[10px] text-[#6E788C] mt-1 tabular-nums">
                                  {formatByteSize(item.size)}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {(item.kind === 'model' ||
                              item.kind === 'gsplat' ||
                              item.kind === 'hdri' ||
                              item.kind === 'env-atlas' ||
                              (item.kind === 'texture' && inLive3DGame)) && (
                              <button
                                type="button"
                                disabled={busyActionId === item.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handlePlayCanvasRepoAction(item);
                                }}
                                className="flex-1 min-h-[36px] px-3 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                              >
                                {busyActionId === item.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <span>
                                    {item.kind === 'model' || item.kind === 'gsplat'
                                      ? inLive3DGame
                                        ? 'Spawn'
                                        : '360° View'
                                      : item.kind === 'hdri' || item.kind === 'env-atlas'
                                        ? inLive3DGame
                                          ? 'Apply Sky'
                                          : 'Select Sky'
                                        : 'Apply PBR'}
                                  </span>
                                )}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleBuilderAsset(item.id);
                              }}
                              className={`flex-1 min-h-[36px] px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                                isSelected
                                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                  : 'bg-white/[0.06] border-white/10 text-white hover:bg-white/[0.12]'
                              }`}
                            >
                              {isSelected ? 'Attached' : '+ Use in AI'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 1B: Free Zero-Key Open 3D Game Kits (pmndrs CC0 + Khronos PBR) */}
          {activeTab === 'open3d' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-[#9AA4B8]">
                  Free Open-Source CC0 Game Kits &amp; Khronos PBR GLBs (no API key)
                  {open3dTotal > 0 ? ` · ${open3dTotal} models` : ''}
                </div>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'All Free' },
                      { id: 'pmndrs', label: 'CC0 Game Kits' },
                      { id: 'khronos', label: 'Khronos PBR' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setOpen3dSource(s.id)}
                      className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        open3dSource === s.id
                          ? 'bg-white text-[#14161D]'
                          : 'bg-[#1A1D25] text-[#9AA4B8] hover:text-white'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {open3dLoading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#9AA4B8]">
                  <Loader2 className="w-4 h-4 text-[#FACC15] animate-spin" />
                  <span>Loading free CC0 3D models...</span>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {open3dItems.map((item) => {
                    const key = `open3d:${item.id}`;
                    const isSelected = selectedBuilderAssets.includes(key);
                    return (
                      <div
                        key={`${item.source}-${item.id}`}
                        className="rounded-2xl overflow-hidden bg-[#161922] border border-white/[0.07] flex flex-col"
                      >
                        <div
                          onClick={() =>
                            setPreviewAsset({
                              idOrUrl: item.modelUrl,
                              label: item.name,
                              desc: `${item.source} — Free CC0 / Open GLB Model`,
                            })
                          }
                          className="aspect-[4/3] bg-[#0D1017] overflow-hidden cursor-pointer"
                        >
                          <img
                            src={item.thumbnail}
                            alt={item.name}
                            loading="lazy"
                            className="w-full h-full object-cover block"
                          />
                        </div>
                        <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                          <div>
                            <div className="text-xs font-semibold text-white truncate">{item.name}</div>
                            <div className="text-[11px] text-[#8E98AC] truncate">{item.source}</div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyActionId === item.modelUrl}
                              onClick={async () => {
                                if (inLive3DGame && onSpawnPropInWorld) {
                                  setBusyActionId(item.modelUrl);
                                  try {
                                    await onSpawnPropInWorld(item.modelUrl, item.name, 2.8);
                                  } finally {
                                    setBusyActionId(null);
                                  }
                                } else {
                                  setPreviewAsset({
                                    idOrUrl: item.modelUrl,
                                    label: item.name,
                                    desc: `${item.source} — Free CC0 / Open GLB Model`,
                                  });
                                }
                              }}
                              className="flex-1 min-h-[34px] px-2 rounded-lg bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] text-[11px] font-bold flex items-center justify-center cursor-pointer"
                            >
                              {busyActionId === item.modelUrl ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <span>{inLive3DGame ? 'Spawn' : '3D View'}</span>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleBuilderAsset(key)}
                              className={`min-h-[34px] px-2 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                                isSelected
                                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                  : 'bg-white/[0.06] border-white/10 text-white'
                              }`}
                            >
                              {isSelected ? 'Added' : '+ AI'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Live Poly Haven 3D Models (522+ CC0) */}
          {activeTab === 'polyhaven-models' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-[#9AA4B8]">
                <span>Live Poly Haven Open CC0 3D Library</span>
                {phTotal > 0 && <span className="tabular-nums">{phTotal.toLocaleString()} models available</span>}
              </div>

              {phLoading ? (
                <div className="py-14 flex items-center justify-center gap-2 text-xs text-[#9AA4B8]">
                  <Loader2 className="w-4 h-4 text-[#FACC15] animate-spin" />
                  <span>Loading live Poly Haven 3D models...</span>
                </div>
              ) : phError ? (
                <div className="rounded-2xl bg-[#161922] border border-white/[0.08] p-6 text-center text-xs text-[#9AA4B8]">
                  {phError}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {phItems.map((item) => {
                    const isSelected = selectedBuilderAssets.includes(`polyhaven:${item.id}`);
                    return (
                      <div
                        key={item.id}
                        className="rounded-2xl overflow-hidden bg-[#161922] border border-white/[0.07] flex flex-col"
                      >
                        <div className="aspect-[4/3] bg-[#0D1017] overflow-hidden relative">
                          <img
                            src={item.thumbnail}
                            alt={item.name}
                            loading="lazy"
                            className="w-full h-full object-cover block"
                          />
                        </div>
                        <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                          <div>
                            <div className="text-xs font-semibold text-white truncate">{item.name}</div>
                            <div className="text-[11px] text-[#8E98AC] truncate">
                              {item.categories.slice(0, 2).join(' · ') || 'CC0 3D Model'}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyActionId === item.id}
                              onClick={() => void handlePolyHavenModelAction(item, inLive3DGame ? 'spawn' : 'preview')}
                              className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                            >
                              {busyActionId === item.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <span>{inLive3DGame ? 'Spawn' : '3D View'}</span>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleBuilderAsset(`polyhaven:${item.id}`)}
                              className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                                isSelected
                                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                  : 'bg-white/[0.06] border-white/10 text-white'
                              }`}
                            >
                              {isSelected ? 'Added' : '+ AI'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Bundled + Live Photoscanned PBR Materials */}
          {activeTab === 'pbr' && (
            <div className="space-y-6">
              <section className="space-y-2.5">
                <div className="text-xs font-semibold text-[#9AA4B8]">
                  Bundled Studio PBR Surface Presets ({filteredBundledPbr.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredBundledPbr.map((mat) => (
                    <div
                      key={mat.id}
                      className="rounded-2xl p-3.5 bg-[#161922] border border-white/[0.07] flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className="w-11 h-11 rounded-xl shrink-0 border border-white/15"
                          style={{
                            background: `linear-gradient(135deg, ${mat.baseHex} 0%, ${mat.accentHex} 100%)`,
                          }}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">{mat.name}</div>
                          <p className="text-xs text-[#9AA4B8] mt-0.5 line-clamp-2">{mat.description}</p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#7F889B] tabular-nums">
                          Rough {mat.roughness} · Metal {mat.metalness}
                        </span>
                        {inLive3DGame && onApplyPbrInWorld && (
                          <button
                            type="button"
                            disabled={busyActionId === mat.polyHavenId}
                            onClick={() => void handlePolyHavenPbrApply(mat.polyHavenId, mat.name)}
                            className="min-h-[36px] px-3 rounded-lg bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] text-xs font-bold cursor-pointer"
                          >
                            {busyActionId === mat.polyHavenId ? 'Applying...' : 'Apply Ground'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="space-y-2.5">
                <div className="flex items-center justify-between text-xs text-[#9AA4B8]">
                  <span>Live Poly Haven Photoscanned PBR Textures</span>
                  {phTotal > 0 && <span className="tabular-nums">{phTotal.toLocaleString()} materials</span>}
                </div>
                {phLoading ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#9AA4B8]">
                    <Loader2 className="w-4 h-4 text-[#FACC15] animate-spin" />
                    <span>Fetching live PBR materials...</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {phItems.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-2xl overflow-hidden bg-[#161922] border border-white/[0.07] flex flex-col"
                      >
                        <div className="aspect-square bg-[#0D1017] overflow-hidden">
                          <img
                            src={item.thumbnail}
                            alt={item.name}
                            loading="lazy"
                            className="w-full h-full object-cover block"
                          />
                        </div>
                        <div className="p-2.5 space-y-2">
                          <div className="text-xs font-semibold text-white truncate">{item.name}</div>
                          {inLive3DGame && onApplyPbrInWorld ? (
                            <button
                              type="button"
                              disabled={busyActionId === item.id}
                              onClick={() => void handlePolyHavenPbrApply(item.id, item.name)}
                              className="w-full min-h-[34px] rounded-lg bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] text-[11px] font-bold cursor-pointer"
                            >
                              {busyActionId === item.id ? 'Streaming...' : 'Apply Live PBR'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onToggleBuilderAsset(`pbr:${item.id}`)}
                              className="w-full min-h-[34px] rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              {selectedBuilderAssets.includes(`pbr:${item.id}`) ? 'Attached' : '+ Attach to AI'}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 4: 7 PlayCanvas Env-Atlases + 6 Bundled HDRIs + Hundreds of Live Photographic HDRI Skies via pc.EnvLighting */}
          {activeTab === 'hdris' && (
            <div className="space-y-6">
              <section className="space-y-2.5">
                <div className="text-xs font-semibold text-[#9AA4B8]">
                  Bundled PlayCanvas Prefiltered PBR Skies ({PLAYCANVAS_ENV_ATLASES.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {PLAYCANVAS_ENV_ATLASES.map((atlas) => (
                    <div
                      key={atlas.id}
                      className="rounded-2xl p-3.5 bg-[#161922] border border-white/[0.07] flex flex-col justify-between gap-2.5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm font-semibold text-white truncate">{atlas.name}</span>
                          <span className="text-[10px] uppercase text-[#8E98AC] shrink-0">{atlas.mood}</span>
                        </div>
                        <p className="text-xs text-[#9AA4B8] mt-1 leading-relaxed">{atlas.description}</p>
                      </div>
                      {inPlayCanvasGame && onApplyPlayCanvasEnvInWorld ? (
                        <button
                          type="button"
                          onClick={() => onApplyPlayCanvasEnvInWorld(atlas.id, atlas.name)}
                          className="w-full min-h-[36px] rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] text-xs font-bold cursor-pointer"
                        >
                          Apply Live Sky
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectBuilderHdri(atlas.id)}
                          className={`w-full min-h-[36px] rounded-xl text-xs font-semibold border cursor-pointer ${
                            selectedBuilderHdri === atlas.id
                              ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                              : 'bg-white/[0.06] border-white/10 text-white hover:bg-white/[0.12]'
                          }`}
                        >
                          {selectedBuilderHdri === atlas.id ? 'Selected Sky' : 'Use in AI'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              <section className="space-y-2.5">
                <div className="text-xs font-semibold text-[#9AA4B8]">
                  Bundled Instant Photographic HDRI Environments via PlayCanvas EnvLighting ({filteredBundledHdris.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredBundledHdris.map((hdri) => {
                    const isBuilderSky = selectedBuilderHdri === hdri.id;
                    return (
                      <div
                        key={hdri.id}
                        className={`rounded-2xl p-3.5 border flex flex-col justify-between gap-3 ${
                          isBuilderSky
                            ? 'bg-[#1D2331] border-[#FACC15]/60'
                            : 'bg-[#161922] border-white/[0.07]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-4 h-4 rounded-full border border-white/20 shrink-0"
                                style={{ backgroundColor: hdri.skyTint }}
                              />
                              <span className="font-display text-sm font-semibold text-white truncate">
                                {hdri.name}
                              </span>
                            </div>
                            <span className="text-[10px] uppercase text-[#8E98AC] shrink-0">
                              {hdri.mood}
                            </span>
                          </div>
                          <p className="text-xs text-[#9AA4B8] mt-1.5 leading-relaxed">
                            {hdri.description}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          {inLive3DGame && onApplyHdriInWorld && (
                            <button
                              type="button"
                              onClick={() => onApplyHdriInWorld(hdri.id, hdri.name)}
                              className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] text-xs font-bold cursor-pointer"
                            >
                              Apply Live HDRI
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectBuilderHdri(hdri.id)}
                            className={`flex-1 min-h-[38px] px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                              isBuilderSky
                                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                : 'bg-white/[0.06] border-white/10 text-white hover:bg-white/[0.12]'
                            }`}
                          >
                            {isBuilderSky ? 'Builder Sky' : 'Use in AI'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-2.5">
                <div className="flex items-center justify-between text-xs text-[#9AA4B8]">
                  <span>Live Poly Haven 1K HDRI Sky Domes (GPU Prefiltered via pc.EnvLighting)</span>
                  {phTotal > 0 && <span className="tabular-nums">{phTotal.toLocaleString()} HDRIs</span>}
                </div>
                {phLoading ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#9AA4B8]">
                    <Loader2 className="w-4 h-4 text-[#FACC15] animate-spin" />
                    <span>Loading live Poly Haven HDRIs...</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {phItems.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-2xl overflow-hidden bg-[#161922] border border-white/[0.07] flex flex-col"
                      >
                        <div className="aspect-[2/1] bg-[#0D1017] overflow-hidden">
                          <img
                            src={item.thumbnail}
                            alt={item.name}
                            loading="lazy"
                            className="w-full h-full object-cover block"
                          />
                        </div>
                        <div className="p-2.5 space-y-2">
                          <div className="text-xs font-semibold text-white truncate">{item.name}</div>
                          {inLive3DGame && onApplyHdriInWorld ? (
                            <button
                              type="button"
                              disabled={busyActionId === item.id}
                              onClick={() => void handlePolyHavenHdriApply(item)}
                              className="w-full min-h-[34px] rounded-lg bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] text-[11px] font-bold cursor-pointer"
                            >
                              {busyActionId === item.id ? 'Streaming...' : 'Apply Live HDRI'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSelectBuilderHdri(item.id)}
                              className="w-full min-h-[34px] rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              {selectedBuilderHdri === item.id ? 'Selected Sky' : 'Use in AI'}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>

        {/* Footer Action Bar showing Attached Builder Assets */}
        <div
          className="shrink-0 px-4 sm:px-6 py-3 border-t border-white/[0.08] bg-[#141720] flex flex-wrap items-center justify-between gap-3"
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        >
          <div className="text-xs text-[#9AA4B8] tabular-nums">
            <span className="text-white font-semibold">{selectedBuilderAssets.length}</span> 3D assets attached
            {selectedBuilderHdri ? (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>HDRI: <strong className="text-[#FACC15]">{selectedBuilderHdri}</strong></span>
              </>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onOpenBuilderWithSelection}
            className="min-h-[42px] px-5 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] font-display text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Build Game with Selected Assets</span>
          </button>
        </div>
      </div>
    </div>
  );
};
