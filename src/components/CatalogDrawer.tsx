import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Heart,
  Image as ImageIcon,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { ENGINE_CATALOG, GAME_TEMPLATES } from '../data/catalog';
import { coverManager, useCoverRegistry, type CoverStatus } from '../store/coverManager';
import type {
  ArcadeSaveData,
  CoverQualityMode,
  EngineId,
  GameDimension,
  GameTemplate,
} from '../types/game';

interface CatalogDrawerProps {
  open: boolean;
  activeTemplateId: string;
  saveData: ArcadeSaveData;
  onClose: () => void;
  onSelectTemplate: (template: GameTemplate, autoPlay: boolean) => void;
  onToggleFavorite: (templateId: string) => void;
  onUpdateCoverSettings: (autoGenerate: boolean, quality: CoverQualityMode) => void;
}

const EngineEmblemFallback: React.FC<{ template: GameTemplate }> = ({ template }) => {
  const { palette, engineId, params, dimension } = template;
  const rot = (params.variantStyle * 23) % 360;

  return (
    <div
      className="w-full h-full"
      style={{
        background: `radial-gradient(circle at 75% 25%, ${palette.accent}2b 0%, ${palette.primary} 56%, ${palette.sky} 100%)`,
      }}
    >
      <svg
        viewBox="0 0 240 135"
        className="w-full h-full"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`g-${template.id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={palette.accent} stopOpacity="0.92" />
            <stop offset="100%" stopColor={palette.secondary} stopOpacity="0.28" />
          </linearGradient>
        </defs>
        <path
          d="M0 100 L240 100 M0 68 L240 68 M0 36 L240 36 M60 0 L60 135 M120 0 L120 135 M180 0 L180 135"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth="1"
        />

        {engineId === 'open-world' && (
          <g>
            <path d="M10 112 L72 52 L118 82 L168 34 L230 112 Z" fill={`url(#g-${template.id})`} />
            <circle cx="174" cy="36" r="10" fill={palette.accent} fillOpacity="0.7" />
          </g>
        )}
        {engineId === 'fps-arena' && (
          <g>
            <circle cx="120" cy="68" r="28" fill="none" stroke={palette.accent} strokeWidth="2.2" />
            <circle cx="120" cy="68" r="6" fill={palette.accent} />
            <path d="M120 26 L120 46 M120 90 L120 110 M78 68 L98 68 M142 68 L162 68" stroke="#F8FAFC" strokeWidth="2" />
          </g>
        )}
        {(engineId === 'skate-park' || engineId === 'bike-downhill') && (
          <g>
            <path d="M24 102 Q120 34 216 96" fill="none" stroke={palette.accent} strokeWidth="3.5" />
            <circle cx="94" cy="68" r="11" fill="none" stroke="#F8FAFC" strokeWidth="2.5" />
            <circle cx="146" cy="68" r="11" fill="none" stroke="#F8FAFC" strokeWidth="2.5" />
          </g>
        )}
        {(engineId === 'ufc-octagon' || engineId === '2d-fighter') && (
          <g>
            <polygon points="88,24 152,24 182,54 182,86 152,114 88,114 58,86 58,54" fill="none" stroke={palette.accent} strokeWidth="2.4" />
            <polygon points="104,42 136,42 152,58 152,78 136,94 104,94 88,78 88,58" fill={`url(#g-${template.id})`} />
          </g>
        )}
        {engineId === 'bowling-alley' && (
          <g>
            <path d="M62 130 L96 22 L144 22 L178 130" fill="none" stroke={palette.accent} strokeWidth="2" />
            <circle cx="120" cy="40" r="6" fill="#F8FAFC" />
            <circle cx="109" cy="54" r="6" fill="#F8FAFC" />
            <circle cx="131" cy="54" r="6" fill="#F8FAFC" />
            <circle cx="120" cy="96" r="15" fill={`url(#g-${template.id})`} />
          </g>
        )}
        {engineId === 'golf-tour' && (
          <g>
            <ellipse cx="120" cy="98" rx="68" ry="18" fill={`url(#g-${template.id})`} />
            <line x1="120" y1="98" x2="120" y2="28" stroke="#F8FAFC" strokeWidth="2.2" />
            <polygon points="120,28 158,40 120,52" fill={palette.accent} />
          </g>
        )}
        {(engineId === 'basketball-court' || engineId === 'soccer-stadium') && (
          <g>
            <rect x="64" y="26" width="112" height="68" rx="4" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="2.2" />
            <circle cx="120" cy="70" r="18" fill={`url(#g-${template.id})`} stroke="#F8FAFC" strokeWidth="1.5" />
          </g>
        )}
        {engineId === 'interactive-xp' && (
          <g transform={`rotate(${rot} 120 68)`}>
            <polygon points="120,20 166,46 166,90 120,116 74,90 74,46" fill="none" stroke={palette.accent} strokeWidth="2.2" />
            <circle cx="120" cy="68" r="18" fill={`url(#g-${template.id})`} />
            <circle cx="166" cy="46" r="5" fill="#38BDF8" />
            <circle cx="74" cy="90" r="5" fill="#38BDF8" />
          </g>
        )}
        {dimension === '2D' && engineId !== '2d-fighter' && (
          <g>
            <rect x="64" y="34" width="112" height="68" rx="6" fill="none" stroke={palette.accent} strokeWidth="2.2" />
            <polygon points="120,44 146,68 120,92 94,68" fill={`url(#g-${template.id})`} />
          </g>
        )}
        {dimension === '3D' &&
          ![
            'open-world',
            'fps-arena',
            'skate-park',
            'bike-downhill',
            'ufc-octagon',
            'bowling-alley',
            'golf-tour',
            'basketball-court',
            'soccer-stadium',
          ].includes(engineId) && (
            <g transform={`rotate(${rot} 120 68)`}>
              <polygon points="120,24 162,48 162,88 120,112 78,88 78,48" fill="none" stroke={palette.accent} strokeWidth="2" />
              <polygon points="120,40 144,54 144,82 120,96 96,82 96,54" fill={`url(#g-${template.id})`} />
            </g>
          )}
      </svg>
    </div>
  );
};

interface CoverFrameProps {
  template: GameTemplate;
  coverUrl?: string;
  status?: CoverStatus;
  onRegenerate: (e: React.MouseEvent) => void;
}

const CoverFrame: React.FC<CoverFrameProps> = ({ template, coverUrl, status, onRegenerate }) => {
  const isBusy = status === 'generating' || status === 'queued';

  return (
    <div className="relative aspect-[16/9] w-full overflow-hidden rounded-t-xl border-b border-white/[0.06] bg-[#0B0E15]">
      <EngineEmblemFallback template={template} />

      {coverUrl && (
        <img
          src={coverUrl}
          alt={`${template.title} cover art`}
          loading="lazy"
          className="absolute inset-0 w-full h-full object-cover transition-opacity duration-300"
        />
      )}

      {/* Subtle gradient scrim for crisp index & action icon readability */}
      <div
        className="absolute inset-x-0 top-0 h-11 pointer-events-none"
        style={{
          background: 'linear-gradient(180deg, rgba(9,11,16,0.72) 0%, rgba(9,11,16,0) 100%)',
        }}
      />

      {/* Numerical index */}
      <span className="absolute top-2.5 left-3 font-mono-num text-[11px] text-white/85">
        {String(template.index).padStart(3, '0')}
      </span>

      {/* Per-card Nano Banana cover regenerate button */}
      <button
        type="button"
        onClick={onRegenerate}
        title={coverUrl ? 'Regenerate Nano Banana cover art' : 'Generate Nano Banana cover art'}
        aria-label={`Generate cover art for ${template.title}`}
        className="absolute top-2 right-2 w-8 h-8 rounded-lg bg-[#090B10]/76 hover:bg-amber-500 hover:text-[#090B10] border border-white/15 text-white/85 flex items-center justify-center transition-colors cursor-pointer"
      >
        {isBusy ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
        ) : (
          <RefreshCw className="w-3.5 h-3.5" />
        )}
      </button>
    </div>
  );
};

export const CatalogDrawer: React.FC<CatalogDrawerProps> = ({
  open,
  activeTemplateId,
  saveData,
  onClose,
  onSelectTemplate,
  onToggleFavorite,
  onUpdateCoverSettings,
}) => {
  const [dimensionFilter, setDimensionFilter] = useState<'all' | 'favorites' | GameDimension>('all');
  const [selectedEngine, setSelectedEngine] = useState<'all' | EngineId>('all');
  const [query, setQuery] = useState('');
  const covers = useCoverRegistry();

  const availableEngines = useMemo(() => {
    if (dimensionFilter === 'all' || dimensionFilter === 'favorites') {
      return ENGINE_CATALOG;
    }
    return ENGINE_CATALOG.filter((e) => e.dimension === dimensionFilter);
  }, [dimensionFilter]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAME_TEMPLATES.filter((t) => {
      if (dimensionFilter === 'favorites' && !saveData.favorites.includes(t.id)) return false;
      if (
        dimensionFilter !== 'all' &&
        dimensionFilter !== 'favorites' &&
        t.dimension !== dimensionFilter
      ) {
        return false;
      }
      if (selectedEngine !== 'all' && t.engineId !== selectedEngine) {
        return false;
      }
      if (q) {
        return (
          t.title.toLowerCase().includes(q) ||
          t.subtitle.toLowerCase().includes(q) ||
          t.engineName.toLowerCase().includes(q) ||
          t.dimension.toLowerCase().includes(q) ||
          String(t.index).includes(q)
        );
      }
      return true;
    });
  }, [dimensionFilter, selectedEngine, query, saveData.favorites]);

  // Automatically generate Nano Banana covers for visible catalog templates when enabled
  useEffect(() => {
    if (!open || !saveData.autoGenerateCovers) return;
    const batch = filtered.slice(0, 12);
    if (batch.length > 0) {
      coverManager.queueCovers(batch, saveData.coverQuality);
    }
  }, [open, filtered, saveData.autoGenerateCovers, saveData.coverQuality]);

  const totalStars = useMemo(() => {
    return Object.values(saveData.progress).reduce((sum, p) => sum + p.stars, 0);
  }, [saveData.progress]);

  const counts = useMemo(() => {
    let d3 = 0;
    let d2 = 0;
    let ix = 0;
    for (const t of GAME_TEMPLATES) {
      if (t.dimension === '3D') d3++;
      else if (t.dimension === '2D') d2++;
      else ix++;
    }
    return { total: GAME_TEMPLATES.length, d3, d2, ix };
  }, []);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#090B10]/98 text-[#F5F7FA]">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10 shrink-0">
        <div className="min-w-0">
          <h2 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-white truncate">
            PlayCanvas Catalog
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#8E98AC] mt-0.5 tabular-nums">
            <span>{counts.total} Playable Titles</span>
            <span aria-hidden="true">·</span>
            <span>{ENGINE_CATALOG.length} PlayCanvas 3D & Interactive Worlds</span>
            <span aria-hidden="true">·</span>
            <span>
              {totalStars} / {counts.total * 3} Stars
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-300">
              {covers.readyCount} / {counts.total} Covers
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close catalog"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] text-white cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Filter, Search & Nano Banana Auto-Cover Toolbar */}
      <div className="px-5 py-3 border-b border-white/[0.07] space-y-2.5 shrink-0 bg-[#0C0F16]">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-[#8E98AC] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${counts.total} PlayCanvas games (Open World, FPS, Drift, UFC, Skate, Golf)...`}
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#131722] border border-white/10 text-sm text-white placeholder:text-[#6E788C] focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Nano Banana Cover Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const nextAuto = !saveData.autoGenerateCovers;
                onUpdateCoverSettings(nextAuto, saveData.coverQuality);
                if (!nextAuto) coverManager.clearQueue();
              }}
              className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                saveData.autoGenerateCovers
                  ? 'border-amber-500/70 bg-amber-500/15 text-amber-300'
                  : 'border-white/12 bg-white/[0.03] text-[#9BA5B8] hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Auto Covers: {saveData.autoGenerateCovers ? 'On' : 'Off'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateCoverSettings(
                  saveData.autoGenerateCovers,
                  saveData.coverQuality === 'fast' ? 'pro' : 'fast'
                )
              }
              title="Switch between Nano Banana Fast and Nano Banana 2.1"
              className="min-h-[38px] px-3 rounded-xl border border-white/12 bg-white/[0.03] hover:bg-white/[0.08] text-xs font-medium text-[#CBD5E1] whitespace-nowrap cursor-pointer"
            >
              {saveData.coverQuality === 'pro' ? 'Nano Banana 2.1' : 'Nano Banana Fast'}
            </button>

            <button
              type="button"
              onClick={() => {
                coverManager.clearError();
                coverManager.queueCovers(filtered.slice(0, 24), saveData.coverQuality);
              }}
              className="min-h-[38px] px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#090B10] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              {covers.activeCount > 0 ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5" />
              )}
              <span>
                {covers.activeCount > 0
                  ? `Rendering (${covers.activeCount + covers.queuedCount})`
                  : 'Generate Visible Covers'}
              </span>
            </button>
          </div>
        </div>

        {/* Surface real API errors cleanly without masking */}
        {covers.lastError && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-rose-500/35 bg-rose-500/10 text-xs text-rose-200">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="truncate">{covers.lastError}</span>
            </div>
            <button
              type="button"
              onClick={() => coverManager.clearError()}
              className="text-rose-300 hover:text-white shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Dimension Tabs (All / 3D / 2D / Interactive XP / Favorites) */}
        <div className="flex items-center gap-1.5 overflow-x-auto atelier-scroll">
          {(
            [
              { id: 'all', label: `All ${counts.total}` },
              { id: '3D', label: `3D Games (${counts.d3})` },
              { id: 'Interactive', label: `Interactive 3D (${counts.ix})` },
              { id: 'favorites', label: `Favorites (${saveData.favorites.length})` },
            ] as const
          ).map((tab) => {
            const active = dimensionFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setDimensionFilter(tab.id);
                  setSelectedEngine('all');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-amber-500 text-[#090B10] font-semibold'
                    : 'bg-white/[0.05] text-[#CBD5E1] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Engine Genre Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 atelier-scroll">
          <button
            type="button"
            onClick={() => setSelectedEngine('all')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              selectedEngine === 'all'
                ? 'bg-white text-[#090B10] font-semibold'
                : 'bg-white/[0.04] text-[#8E98AC] hover:text-white'
            }`}
          >
            All Genres
          </button>
          {availableEngines.map((eng) => {
            const active = selectedEngine === eng.id;
            return (
              <button
                key={eng.id}
                type="button"
                onClick={() => setSelectedEngine(eng.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-white text-[#090B10] font-semibold'
                    : 'bg-white/[0.04] text-[#8E98AC] hover:text-white'
                }`}
              >
                {eng.shortName}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Unique-Game Grid */}
      <div className="flex-1 overflow-y-auto p-5 atelier-scroll">
        {filtered.length === 0 ? (
          <div className="h-60 flex flex-col items-center justify-center text-center text-[#8E98AC]">
            <p className="text-sm text-white font-medium">No matching games or experiences found</p>
            <p className="text-xs mt-1">Try clearing your search or selecting All {counts.total}.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 max-w-[1440px] mx-auto">
            {filtered.map((tpl) => {
              const prog = saveData.progress[tpl.id];
              const isFav = saveData.favorites.includes(tpl.id);
              const isCurrent = tpl.id === activeTemplateId;
              const coverUrl = covers.urls[tpl.id];
              const coverStatus = covers.statuses[tpl.id];

              return (
                <div
                  key={tpl.id}
                  className={`group rounded-xl border transition-colors bg-[#121620] overflow-hidden flex flex-col ${
                    isCurrent
                      ? 'border-amber-500/80'
                      : 'border-white/[0.08] hover:border-white/24'
                  }`}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectTemplate(tpl, true)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectTemplate(tpl, true);
                      }
                    }}
                    className="text-left focus:outline-none cursor-pointer"
                  >
                    <CoverFrame
                      template={tpl}
                      coverUrl={coverUrl}
                      status={coverStatus}
                      onRegenerate={(e) => {
                        e.stopPropagation();
                        coverManager.queueCovers([tpl], saveData.coverQuality, {
                          force: Boolean(coverUrl),
                          prioritize: true,
                        });
                      }}
                    />
                  </div>

                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectTemplate(tpl, true)}
                          className="text-left cursor-pointer"
                        >
                          <h3 className="font-display text-sm font-semibold text-white group-hover:text-amber-400 transition-colors">
                            {tpl.title}
                          </h3>
                        </button>
                        <button
                          type="button"
                          aria-label={
                            isFav ? `Remove ${tpl.title} from favorites` : `Add ${tpl.title} to favorites`
                          }
                          onClick={() => onToggleFavorite(tpl.id)}
                          className="p-1.5 -mt-1 -mr-1 rounded-lg text-[#8E98AC] hover:text-amber-400 cursor-pointer shrink-0"
                        >
                          <Heart
                            className="w-4 h-4"
                            fill={isFav ? '#F59E0B' : 'none'}
                            stroke={isFav ? '#F59E0B' : 'currentColor'}
                          />
                        </button>
                      </div>

                      <p className="text-xs text-[#8E98AC] mt-1 line-clamp-2 leading-relaxed">
                        {tpl.subtitle}
                      </p>

                      {/* Zero-pill clean metadata row */}
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#7A8499] mt-2.5 tabular-nums">
                        <span className="text-[#CBD5E1]">{tpl.dimension}</span>
                        <span aria-hidden="true">·</span>
                        <span>{tpl.engineName}</span>
                        <span aria-hidden="true">·</span>
                        <span>Tier {tpl.difficulty}</span>
                        {prog?.bestScore ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-300">Best {prog.bestScore.toLocaleString()}</span>
                          </>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2.5 border-t border-white/[0.06]">
                      <div
                        className="flex items-center gap-0.5"
                        aria-label={`${prog?.stars ?? 0} of 3 stars`}
                      >
                        {[1, 2, 3].map((n) => (
                          <Star
                            key={n}
                            className="w-3.5 h-3.5"
                            fill={(prog?.stars ?? 0) >= n ? '#F59E0B' : 'none'}
                            stroke={(prog?.stars ?? 0) >= n ? '#F59E0B' : '#475569'}
                          />
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectTemplate(tpl, true)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-amber-500 hover:text-[#090B10] text-xs font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>{tpl.dimension === 'Interactive' ? 'Explore' : 'Play'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
