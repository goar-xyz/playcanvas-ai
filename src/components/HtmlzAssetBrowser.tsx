import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Code2,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  Package,
  Plus,
  Sparkles,
  Sun,
} from 'lucide-react';

export type HtmlzBranchId =
  | '01_Characters'
  | '02_Vehicles'
  | '03_Weapons'
  | '04_Environments_Buildings'
  | '05_Props_Creatures'
  | '06_Textures_Skyboxes'
  | '07_Systems';

export interface HtmlzAssetItem {
  id: string;
  branch: HtmlzBranchId;
  branchLabel: string;
  file: string;
  name: string;
  path: string;
  game: string;
  gameLabel: string;
  assetType: 'container' | 'texture' | 'script' | 'other';
  format: string;
  bounds?: { width: number; height: number; depth: number };
  targetSize: number;
  animations: string[];
  nodeCount: number;
  materialsCount: number;
  exports: string[];
  cdnUrl: string;
  proxyUrl: string;
}

export interface HtmlzGamePackItem {
  id: string;
  number: number;
  name: string;
  totalAssets: number;
  counts: Record<HtmlzBranchId, number>;
  heroAssetPath: string | null;
  skyboxPath: string | null;
  attachPaths: string[];
}

interface HtmlzCatalogResponse {
  stats?: {
    totalAssets: number;
    totalPacks: number;
    glbCount: number;
    textureCount: number;
    systemCount: number;
  };
  packs?: HtmlzGamePackItem[];
  items?: HtmlzAssetItem[];
  totalMatched?: number;
}

interface HtmlzPackDetailResponse {
  pack: HtmlzGamePackItem;
  assets: HtmlzAssetItem[];
}

interface HtmlzScriptResponse {
  ok: boolean;
  path?: string;
  exports?: string[];
  code?: string;
  truncated?: boolean;
  error?: string;
}

const HTMLZ_CATEGORY_FILTERS: Array<{ id: 'all' | HtmlzBranchId; label: string }> = [
  { id: 'all', label: 'All' },
  { id: '01_Characters', label: 'Characters' },
  { id: '02_Vehicles', label: 'Vehicles' },
  { id: '03_Weapons', label: 'Weapons' },
  { id: '04_Environments_Buildings', label: 'Environments' },
  { id: '05_Props_Creatures', label: 'Props' },
  { id: '06_Textures_Skyboxes', label: 'Textures & Sky' },
  { id: '07_Systems', label: 'ESM Systems' },
];

function isSkyboxAsset(asset: HtmlzAssetItem): boolean {
  return (
    asset.branch === '06_Textures_Skyboxes' &&
    /sky|horizon|sunset|night|nebula|cloud|dome|atmosphere|dusk|dawn|space/i.test(
      `${asset.file} ${asset.name}`
    )
  );
}

function formatBounds(bounds?: { width: number; height: number; depth: number }): string | null {
  if (!bounds) return null;
  const { width, height, depth } = bounds;
  if (!Number.isFinite(width) || !Number.isFinite(height) || !Number.isFinite(depth)) return null;
  if (width <= 0 && height <= 0 && depth <= 0) return null;
  return `${width.toFixed(1)}×${height.toFixed(1)}×${depth.toFixed(1)}m`;
}

function formatPackBreakdown(counts: Record<HtmlzBranchId, number>): string {
  const parts: string[] = [];
  if (counts['01_Characters']) parts.push(`${counts['01_Characters']} Chars`);
  if (counts['02_Vehicles']) parts.push(`${counts['02_Vehicles']} Veh`);
  if (counts['03_Weapons']) parts.push(`${counts['03_Weapons']} Weap`);
  if (counts['04_Environments_Buildings']) parts.push(`${counts['04_Environments_Buildings']} Env`);
  if (counts['05_Props_Creatures']) parts.push(`${counts['05_Props_Creatures']} Props`);
  if (counts['06_Textures_Skyboxes']) parts.push(`${counts['06_Textures_Skyboxes']} Tex`);
  if (counts['07_Systems']) parts.push(`${counts['07_Systems']} Sys`);
  return parts.join(' · ');
}

const TextureCardThumb: React.FC<{ src: string; alt: string; className?: string }> = ({
  src,
  alt,
  className = 'w-full h-24 rounded-xl object-cover',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed) {
    return (
      <div
        className={`${className} bg-[#10141E] border border-white/10 flex items-center justify-center text-[#7F889B]`}
      >
        <ImageIcon className="w-5 h-5" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} bg-[#0D1017] border border-white/10 block`}
    />
  );
};

export interface HtmlzAssetBrowserProps {
  open: boolean;
  search: string;
  inLive3DGame: boolean;
  selectedBuilderAssets: string[];
  selectedBuilderHdri: string;
  previewAssetUrl: string;
  onSelectGlbPreview: (asset: { idOrUrl: string; label: string; desc: string }) => void;
  onSpawnPropInWorld?: (assetIdOrUrl: string, label: string, targetSize?: number) => Promise<void>;
  onApplyDirectTextureInWorld?: (textureUrl: string, label: string) => Promise<void>;
  onApplyHtmlzSkyInWorld?: (skyUrl: string, label: string) => Promise<void>;
  onToggleBuilderAsset: (assetId: string) => void;
  onAttachAssetBatch?: (assetIds: string[], packLabel: string, skyboxUrl?: string | null) => void;
  onSelectBuilderHdri: (hdriId: string) => void;
}

export const HtmlzAssetBrowser: React.FC<HtmlzAssetBrowserProps> = ({
  open,
  search,
  inLive3DGame,
  selectedBuilderAssets,
  selectedBuilderHdri,
  previewAssetUrl,
  onSelectGlbPreview,
  onSpawnPropInWorld,
  onApplyDirectTextureInWorld,
  onApplyHtmlzSkyInWorld,
  onToggleBuilderAsset,
  onAttachAssetBatch,
  onSelectBuilderHdri,
}) => {
  const [browseMode, setBrowseMode] = useState<'category' | 'packs'>('category');
  const [branchFilter, setBranchFilter] = useState<'all' | HtmlzBranchId>('all');
  const [items, setItems] = useState<HtmlzAssetItem[]>([]);
  const [totalMatched, setTotalMatched] = useState(0);
  const [totalStats, setTotalStats] = useState({ totalAssets: 1920, totalPacks: 58 });
  const [packs, setPacks] = useState<HtmlzGamePackItem[]>([]);
  const [activePack, setActivePack] = useState<HtmlzPackDetailResponse | null>(null);
  const [packLoading, setPackLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // Selected texture or ESM system for inline inspection
  const [inspectedTexture, setInspectedTexture] = useState<HtmlzAssetItem | null>(null);
  const [inspectedScript, setInspectedScript] = useState<HtmlzAssetItem | null>(null);
  const [scriptPreview, setScriptPreview] = useState<HtmlzScriptResponse | null>(null);
  const [scriptLoading, setScriptLoading] = useState(false);

  // Load paginated catalog & 58-pack index
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setErrorMsg(null);
      const params = new URLSearchParams({
        limit: '48',
        offset: '0',
        includePacks: 'true',
      });
      if (search.trim()) params.set('q', search.trim());
      if (branchFilter !== 'all') params.set('branch', branchFilter);

      fetch(`/api/htmlz-assets/catalog?${params.toString()}`)
        .then(async (r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return (await r.json()) as HtmlzCatalogResponse;
        })
        .then((data) => {
          if (cancelled) return;
          setItems(data.items || []);
          setTotalMatched(data.totalMatched ?? 0);
          if (data.packs) setPacks(data.packs);
          if (data.stats?.totalAssets) {
            setTotalStats({
              totalAssets: data.stats.totalAssets,
              totalPacks: data.stats.totalPacks || 58,
            });
          }
        })
        .catch(() => {
          if (!cancelled) {
            setErrorMsg('Unable to load HTMLZ 3D catalog right now. Please try again in a moment.');
            setItems([]);
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 160);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, search, branchFilter]);

  // Fetch script code when inspecting an ESM system module
  useEffect(() => {
    if (!inspectedScript) {
      setScriptPreview(null);
      return;
    }
    let cancelled = false;
    setScriptLoading(true);
    fetch(`/api/htmlz-assets/script?path=${encodeURIComponent(inspectedScript.path)}`)
      .then((r) => r.json())
      .then((data: HtmlzScriptResponse) => {
        if (!cancelled) setScriptPreview(data);
      })
      .catch(() => {
        if (!cancelled) setScriptPreview({ ok: false, error: 'Failed to load ESM module source.' });
      })
      .finally(() => {
        if (!cancelled) setScriptLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [inspectedScript]);

  const handleLoadMore = async () => {
    if (loadingMore || items.length >= totalMatched) return;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({
        limit: '48',
        offset: String(items.length),
        includePacks: 'false',
      });
      if (search.trim()) params.set('q', search.trim());
      if (branchFilter !== 'all') params.set('branch', branchFilter);
      const res = await fetch(`/api/htmlz-assets/catalog?${params.toString()}`);
      if (!res.ok) return;
      const data = (await res.json()) as HtmlzCatalogResponse;
      if (data.items?.length) {
        setItems((prev) => [...prev, ...data.items!]);
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const handleOpenPack = async (packId: string) => {
    setPackLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/htmlz-assets/pack/${encodeURIComponent(packId)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const detail = (await res.json()) as HtmlzPackDetailResponse;
      setActivePack(detail);
      const firstGlb = detail.assets.find((a) => a.assetType === 'container');
      if (firstGlb) {
        onSelectGlbPreview({
          idOrUrl: firstGlb.proxyUrl,
          label: firstGlb.name,
          desc: `${detail.pack.name} · ${firstGlb.branchLabel}`,
        });
      }
    } catch {
      setErrorMsg('Unable to load pack assets.');
    } finally {
      setPackLoading(false);
    }
  };

  const handleAttachPack = (pack: HtmlzGamePackItem) => {
    if (onAttachAssetBatch) {
      const skyUrl = pack.skyboxPath ? `/htmlz-assets/${pack.skyboxPath}` : null;
      onAttachAssetBatch(pack.attachPaths, pack.name, skyUrl);
      return;
    }
    for (const url of pack.attachPaths) {
      if (!selectedBuilderAssets.includes(url)) {
        onToggleBuilderAsset(url);
      }
    }
  };

  const handleInspectAsset = (asset: HtmlzAssetItem) => {
    if (asset.assetType === 'container') {
      setInspectedTexture(null);
      setInspectedScript(null);
      const bStr = formatBounds(asset.bounds);
      const animStr = asset.animations.length > 0 ? ` · ${asset.animations.length} animations` : '';
      onSelectGlbPreview({
        idOrUrl: asset.proxyUrl,
        label: asset.name,
        desc: `${asset.gameLabel} · ${asset.branchLabel}${bStr ? ` · ${bStr}` : ''}${animStr}`,
      });
    } else if (asset.assetType === 'texture') {
      setInspectedScript(null);
      setInspectedTexture(asset);
    } else if (asset.assetType === 'script') {
      setInspectedTexture(null);
      setInspectedScript(asset);
    }
  };

  const handleSpawnAsset = async (asset: HtmlzAssetItem) => {
    if (!onSpawnPropInWorld) return;
    setBusyActionId(asset.id);
    try {
      const clampedSize = Math.min(8.5, Math.max(1.2, asset.targetSize || 2.8));
      await onSpawnPropInWorld(asset.proxyUrl, asset.name, clampedSize);
    } finally {
      setBusyActionId(null);
    }
  };

  const handleApplyTextureOrSky = async (asset: HtmlzAssetItem) => {
    const isSky = isSkyboxAsset(asset);
    if (isSky) {
      if (inLive3DGame && onApplyHtmlzSkyInWorld) {
        setBusyActionId(asset.id);
        try {
          await onApplyHtmlzSkyInWorld(asset.proxyUrl, asset.name);
        } finally {
          setBusyActionId(null);
        }
      } else {
        onSelectBuilderHdri(asset.proxyUrl);
      }
      return;
    }

    if (inLive3DGame && onApplyDirectTextureInWorld) {
      setBusyActionId(asset.id);
      try {
        await onApplyDirectTextureInWorld(asset.proxyUrl, asset.name);
      } finally {
        setBusyActionId(null);
      }
    } else {
      onToggleBuilderAsset(asset.proxyUrl);
    }
  };

  const filteredPackAssets = useMemo(() => {
    if (!activePack) return [];
    const q = search.trim().toLowerCase();
    return activePack.assets.filter((a) => {
      if (branchFilter !== 'all' && a.branch !== branchFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.file.toLowerCase().includes(q) ||
        a.branchLabel.toLowerCase().includes(q)
      );
    });
  }, [activePack, branchFilter, search]);

  const displayedAssets = browseMode === 'packs' && activePack ? filteredPackAssets : items;

  const renderAssetCard = (asset: HtmlzAssetItem) => {
    const isSelected = selectedBuilderAssets.includes(asset.proxyUrl);
    const isSky = isSkyboxAsset(asset);
    const isSelectedSky = isSky && selectedBuilderHdri === asset.proxyUrl;
    const isInspecting =
      previewAssetUrl === asset.proxyUrl ||
      inspectedTexture?.id === asset.id ||
      inspectedScript?.id === asset.id;
    const boundsStr = formatBounds(asset.bounds);

    return (
      <div
        key={asset.id}
        onClick={() => handleInspectAsset(asset)}
        className={`rounded-2xl p-3.5 border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
          isInspecting
            ? 'bg-[#1E2432] border-[#FACC15]/60'
            : 'bg-[#161922] border-white/[0.07] hover:border-white/20'
        }`}
      >
        <div className="space-y-2">
          {asset.assetType === 'texture' && (
            <TextureCardThumb src={asset.proxyUrl} alt={asset.name} className="w-full h-24 rounded-xl object-cover" />
          )}

          <div>
            <div className="flex items-start justify-between gap-2">
              <div className="font-display text-sm font-semibold text-white leading-snug truncate">
                {asset.name}
              </div>
              <span className="text-[10px] font-medium text-[#8E98AC] uppercase shrink-0">
                {asset.assetType === 'container'
                  ? 'GLB'
                  : asset.assetType === 'script'
                    ? 'ESM'
                    : isSky
                      ? 'SKY'
                      : 'PNG'}
              </span>
            </div>

            <div className="mt-1 text-[11px] text-[#9AA4B8] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="truncate max-w-[140px]">{asset.gameLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#CBD5E1]">{asset.branchLabel}</span>
              {boundsStr && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums text-[#8E98AC]">{boundsStr}</span>
                </>
              )}
              {asset.animations.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#FACC15]">Rigged ({asset.animations.length})</span>
                </>
              )}
              {asset.assetType === 'script' && asset.exports.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-sky-300">{asset.exports.length} exports</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-0.5">
          {asset.assetType === 'container' && (
            <button
              type="button"
              disabled={busyActionId === asset.id}
              onClick={(e) => {
                e.stopPropagation();
                if (inLive3DGame && onSpawnPropInWorld) {
                  void handleSpawnAsset(asset);
                } else {
                  handleInspectAsset(asset);
                }
              }}
              className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
            >
              {busyActionId === asset.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : inLive3DGame ? (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Spawn</span>
                </>
              ) : (
                <span>360° View</span>
              )}
            </button>
          )}

          {asset.assetType === 'texture' && (
            <button
              type="button"
              disabled={busyActionId === asset.id}
              onClick={(e) => {
                e.stopPropagation();
                void handleApplyTextureOrSky(asset);
              }}
              className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
            >
              {busyActionId === asset.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isSky ? (
                <>
                  <Sun className="w-3.5 h-3.5" />
                  <span>{inLive3DGame ? 'Apply Sky' : isSelectedSky ? 'Sky Set' : 'Use Sky'}</span>
                </>
              ) : (
                <>
                  <Layers className="w-3.5 h-3.5" />
                  <span>{inLive3DGame ? 'Apply Surface' : 'Preview'}</span>
                </>
              )}
            </button>
          )}

          {asset.assetType === 'script' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleInspectAsset(asset);
              }}
              className="flex-1 min-h-[38px] px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5 text-[#FACC15]" />
              <span>Inspect Code</span>
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleBuilderAsset(asset.proxyUrl);
            }}
            className={`flex-1 min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 border whitespace-nowrap cursor-pointer ${
              isSelected
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/10 text-white'
            }`}
          >
            {isSelected ? <Check className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5 text-[#FACC15]" />}
            <span>{isSelected ? 'Attached' : 'Use in AI'}</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Segmented Mode Bar + Category Filters */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex items-center p-1 rounded-xl bg-[#161922] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setBrowseMode('category');
                setActivePack(null);
              }}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                browseMode === 'category'
                  ? 'bg-[#FACC15] text-[#14161D]'
                  : 'text-[#CBD5E1] hover:text-white'
              }`}
            >
              By Category (7)
            </button>
            <button
              type="button"
              onClick={() => setBrowseMode('packs')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                browseMode === 'packs'
                  ? 'bg-[#FACC15] text-[#14161D]'
                  : 'text-[#CBD5E1] hover:text-white'
              }`}
            >
              By Game Pack ({totalStats.totalPacks})
            </button>
          </div>

          <div className="text-xs text-[#9AA4B8] tabular-nums">
            <strong className="text-white">{totalStats.totalAssets.toLocaleString()}</strong> PlayCanvas v2+ assets ·{' '}
            <strong className="text-[#FACC15]">{totalStats.totalPacks}</strong> game packs · GLB · PNG · ESM
          </div>
        </div>

        {/* Category bar (shown in Category mode or inside a selected Game Pack) */}
        {(browseMode === 'category' || activePack) && (
          <div className="flex items-center gap-1.5 overflow-x-auto atelier-scroll pb-0.5">
            {HTMLZ_CATEGORY_FILTERS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setBranchFilter(cat.id)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  branchFilter === cat.id
                    ? 'bg-white text-[#14161D]'
                    : 'bg-[#1A1D25] text-[#9AA4B8] hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Inline Texture / Skybox Inspector */}
      {inspectedTexture && (
        <div className="rounded-2xl bg-[#161A23] border border-white/[0.08] p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-5">
            <TextureCardThumb
              src={inspectedTexture.proxyUrl}
              alt={inspectedTexture.name}
              className="w-full h-44 rounded-xl object-cover"
            />
          </div>
          <div className="md:col-span-7 space-y-2.5">
            <div className="text-[11px] font-medium text-[#FACC15]">
              {isSkyboxAsset(inspectedTexture) ? 'HTMLZ 360° Skybox Texture' : 'HTMLZ PBR Surface Texture'} ·{' '}
              {inspectedTexture.gameLabel}
            </div>
            <h3 className="font-display text-lg font-bold text-white leading-tight">
              {inspectedTexture.name}
            </h3>
            <div className="text-xs text-[#9AA4B8] font-mono truncate">{inspectedTexture.proxyUrl}</div>
            <div className="pt-1 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyActionId === inspectedTexture.id}
                onClick={() => void handleApplyTextureOrSky(inspectedTexture)}
                className="min-h-[42px] px-4 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] font-display text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {isSkyboxAsset(inspectedTexture) ? (
                  <>
                    <Sun className="w-4 h-4" />
                    <span>{inLive3DGame ? 'Apply Skybox to World' : 'Use as Creator Sky'}</span>
                  </>
                ) : (
                  <>
                    <Layers className="w-4 h-4" />
                    <span>{inLive3DGame ? 'Apply Texture to World' : 'Attach Surface'}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onToggleBuilderAsset(inspectedTexture.proxyUrl)}
                className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold border cursor-pointer ${
                  selectedBuilderAssets.includes(inspectedTexture.proxyUrl)
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-[#1F2432] border-white/10 text-white hover:bg-[#272D3E]'
                }`}
              >
                {selectedBuilderAssets.includes(inspectedTexture.proxyUrl) ? 'Attached to AI' : 'Attach to AI Builder'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inline ESM System Code Inspector */}
      {inspectedScript && (
        <div className="rounded-2xl bg-[#161A23] border border-white/[0.08] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-[#FACC15]">
                PlayCanvas v2 ESM System · {inspectedScript.gameLabel}
              </div>
              <h3 className="font-display text-base font-bold text-white truncate">
                {inspectedScript.name} ({inspectedScript.file})
              </h3>
              {inspectedScript.exports.length > 0 && (
                <div className="text-xs text-sky-300 mt-0.5 truncate">
                  Exports: {inspectedScript.exports.join(' · ')}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onToggleBuilderAsset(inspectedScript.proxyUrl)}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 border shrink-0 cursor-pointer ${
                selectedBuilderAssets.includes(inspectedScript.proxyUrl)
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                  : 'bg-[#FACC15] border-[#FACC15] text-[#14161D] font-bold'
              }`}
            >
              {selectedBuilderAssets.includes(inspectedScript.proxyUrl) ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Attached to AI</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Attach System to AI</span>
                </>
              )}
            </button>
          </div>

          <div className="rounded-xl bg-[#0C0F16] border border-white/[0.07] p-3 max-h-56 overflow-auto atelier-scroll">
            {scriptLoading ? (
              <div className="py-6 flex items-center justify-center gap-2 text-xs text-[#9AA4B8]">
                <Loader2 className="w-4 h-4 text-[#FACC15] animate-spin" />
                <span>Reading PlayCanvas ESM module...</span>
              </div>
            ) : scriptPreview?.ok && scriptPreview.code ? (
              <pre className="text-[11px] leading-relaxed text-[#CBD5E1] font-mono whitespace-pre-wrap break-words">
                {scriptPreview.code}
              </pre>
            ) : (
              <div className="text-xs text-[#9AA4B8]">
                {scriptPreview?.error || 'Module source ready to attach directly to the PlayCanvas AI Creator.'}
              </div>
            )}
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-2xl bg-[#161922] border border-white/[0.08] p-5 text-center text-xs text-[#9AA4B8]">
          {errorMsg}
        </div>
      )}

      {/* VIEW A: 58 Game Packs Grid (when in packs mode and no specific pack opened) */}
      {browseMode === 'packs' && !activePack && (
        <div className="space-y-3">
          {loading && packs.length === 0 ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#9AA4B8]">
              <Loader2 className="w-4 h-4 text-[#FACC15] animate-spin" />
              <span>Loading 58 HTMLZ game packs...</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {packs.map((pack) => {
                const attachedCount = pack.attachPaths.filter((p) =>
                  selectedBuilderAssets.includes(p)
                ).length;
                const allAttached =
                  pack.attachPaths.length > 0 && attachedCount === pack.attachPaths.length;
                const breakdown = formatPackBreakdown(pack.counts);

                return (
                  <div
                    key={pack.id}
                    onClick={() => void handleOpenPack(pack.id)}
                    className="rounded-2xl p-4 bg-[#161922] border border-white/[0.07] hover:border-[#FACC15]/50 transition-colors cursor-pointer flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-display text-sm font-bold text-white leading-snug">
                          <span className="text-[#FACC15] tabular-nums mr-1.5">
                            #{String(pack.number).padStart(2, '0')}
                          </span>
                          <span>{pack.name}</span>
                        </div>
                        <span className="text-[11px] font-medium text-[#8E98AC] tabular-nums shrink-0">
                          {pack.totalAssets} assets
                        </span>
                      </div>
                      <div className="text-[11px] text-[#9AA4B8] mt-1.5 leading-relaxed">
                        {breakdown || 'PlayCanvas v2 asset pack'}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleOpenPack(pack.id);
                        }}
                        className="flex-1 min-h-[38px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-[#FACC15]" />
                        <span>Browse Pack</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAttachPack(pack);
                        }}
                        className={`flex-1 min-h-[38px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                          allAttached
                            ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                            : 'bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D]'
                        }`}
                      >
                        {allAttached ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Pack Attached</span>
                          </>
                        ) : (
                          <>
                            <Package className="w-3.5 h-3.5" />
                            <span>Attach Pack</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW B: Pack Drill-Down Header */}
      {browseMode === 'packs' && activePack && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-3 rounded-2xl bg-[#161922] border border-white/[0.08]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setActivePack(null);
                setBranchFilter('all');
              }}
              className="min-h-[38px] px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#FACC15]" />
              <span>All {totalStats.totalPacks} Packs</span>
            </button>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-white truncate">
                #{String(activePack.pack.number).padStart(2, '0')} {activePack.pack.name}
              </div>
              <div className="text-[11px] text-[#9AA4B8] truncate">
                {activePack.pack.totalAssets} assets · {formatPackBreakdown(activePack.pack.counts)}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleAttachPack(activePack.pack)}
            className="min-h-[40px] px-4 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] font-display text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Package className="w-3.5 h-3.5" />
            <span>Attach Key Pack ({activePack.pack.attachPaths.length})</span>
          </button>
        </div>
      )}

      {/* VIEW C: Asset Grid (Category Mode OR Pack Drill-Down) */}
      {(browseMode === 'category' || activePack) && (
        <>
          {loading || packLoading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#9AA4B8]">
              <Loader2 className="w-4 h-4 text-[#FACC15] animate-spin" />
              <span>Loading HTMLZ PlayCanvas assets...</span>
            </div>
          ) : displayedAssets.length === 0 ? (
            <div className="rounded-2xl bg-[#161922] border border-white/[0.07] p-8 text-center text-xs text-[#9AA4B8]">
              No matching HTMLZ assets found. Try clearing search or choosing another category.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {displayedAssets.map(renderAssetCard)}
              </div>

              {browseMode === 'category' && items.length < totalMatched && (
                <div className="flex items-center justify-center pt-1">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void handleLoadMore()}
                    className="min-h-[44px] px-6 rounded-xl bg-[#1A1D25] hover:bg-[#232836] border border-white/10 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="w-4 h-4 text-[#FACC15] animate-spin" />
                        <span>Loading more assets...</span>
                      </>
                    ) : (
                      <span>
                        Load More ({items.length.toLocaleString()} of {totalMatched.toLocaleString()})
                      </span>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
