import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Box,
  Compass,
  Flame,
  Heart,
  LogIn,
  LogOut,
  Plus,
  Search,
  Share2,
  Sparkles,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { GAME_TEMPLATES } from '../data/catalog';
import { coverManager, useCoverRegistry } from '../store/coverManager';
import { useFirebaseSocial } from './FirebaseProvider';
import { getAvatarOption, GAMER_AVATARS, type CommunityGame } from '../types/social';
import type { ArcadeSaveData, CoverQualityMode, GameTemplate } from '../types/game';

type TopFeedTab = 'charts' | 'collections' | 'explore';
type BottomNavTab = 'trending' | 'explore' | 'activity' | 'profile';
type CollectionFilter =
  | 'all'
  | 'community'
  | 'cars-openworld'
  | 'sports-combat'
  | 'arcade-3d'
  | 'interactive';

export interface UnifiedFeedItem {
  key: string;
  kind: 'community' | 'studio';
  id: string;
  title: string;
  subtitle: string;
  dimension: '3D' | '2D' | 'Interactive';
  engineId: string;
  engineName: string;
  accentHex: string;
  primaryHex: string;
  secondaryHex: string;
  authorTag: string;
  authorAvatarId: string;
  likesCount: number;
  playsCount: number;
  createdAtMs: number;
  coverUrl?: string;
  communityGame?: CommunityGame;
  studioTemplate?: GameTemplate;
}

interface GameWaveHubProps {
  saveData: ArcadeSaveData;
  onPlayStudioGame: (template: GameTemplate) => void;
  onPlayCommunityGame: (game: CommunityGame) => void;
  onOpenCreator: () => void;
  onOpenAssetLibrary: () => void;
  onToggleStudioFavorite: (templateId: string) => void;
  onUpdateCoverSettings: (autoGenerate: boolean, quality: CoverQualityMode) => void;
  onShareLink: (gameId?: string, title?: string) => void;
}

const COLLECTIONS: Array<{ id: CollectionFilter; label: string }> = [
  { id: 'all', label: 'All Games' },
  { id: 'community', label: 'Community AI' },
  { id: 'cars-openworld', label: 'Cars & Open World' },
  { id: 'sports-combat', label: 'Sports & Combat' },
  { id: 'arcade-3d', label: '3D Arcade' },
  { id: 'interactive', label: 'Interactive 3D' },
];

function deterministicLikes(seedStr: string): number {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 18 + (Math.abs(h) % 142);
}

function formatCompactCount(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
}

function matchesCollection(item: UnifiedFeedItem, filter: CollectionFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'community') return item.kind === 'community';
  if (filter === 'interactive') return item.dimension === 'Interactive';
  if (filter === 'cars-openworld') {
    return [
      'open-world',
      'velocity-drift',
      'htmlz-cyberpunk-drive',
      'htmlz-scorch-podracer',
      'htmlz-ocean-drive',
      'htmlz-fjord-seaplane',
    ].includes(item.engineId);
  }
  if (filter === 'sports-combat') {
    return [
      'fps-arena',
      'htmlz-tactical-warehouse',
      'htmlz-shinobi-duel',
      'skate-park',
      'bike-downhill',
      'ufc-octagon',
      'bowling-alley',
      'golf-tour',
      'basketball-court',
      'soccer-stadium',
    ].includes(item.engineId);
  }
  if (filter === 'arcade-3d') {
    return item.dimension === '3D';
  }
  return true;
}

const PortraitPosterArt: React.FC<{ item: UnifiedFeedItem; resolvedCover?: string }> = ({
  item,
  resolvedCover,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedCover]);

  if (resolvedCover && !imgFailed) {
    return (
      <img
        src={resolvedCover}
        alt={item.title}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="w-full h-full object-cover block transition-transform duration-300 group-hover:scale-[1.03]"
      />
    );
  }

  // Bespoke high-craft SVG cover artwork fallback when Nano Banana cover is pending
  const p = item.primaryHex || '#FACC15';
  const s = item.secondaryHex || '#38BDF8';
  const a = item.accentHex || '#F59E0B';
  const words = item.title.split(' ').slice(0, 3);

  return (
    <div
      className="relative w-full h-full overflow-hidden flex flex-col justify-between p-3.5"
      style={{
        background: `radial-gradient(circle at 75% 22%, ${p}42 0%, transparent 56%), radial-gradient(circle at 22% 80%, ${s}35 0%, transparent 58%), linear-gradient(160deg, #1A1F2E 0%, #0E1118 68%, #090B10 100%)`,
      }}
    >
      {/* Dynamic geometric horizon / arena silhouette */}
      <svg
        viewBox="0 0 240 320"
        className="absolute inset-0 w-full h-full opacity-55 pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`grad-${item.key}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={p} stopOpacity="0.9" />
            <stop offset="100%" stopColor={s} stopOpacity="0.15" />
          </linearGradient>
        </defs>
        <circle cx="176" cy="86" r="64" fill={`url(#grad-${item.key})`} opacity="0.45" />
        <path
          d="M-10 245 Q 120 175 250 230 L 250 330 L -10 330 Z"
          fill="#0B0E15"
          opacity="0.72"
        />
        <path
          d="M0 248 L240 202 M0 278 L240 238 M0 308 L240 274"
          stroke={a}
          strokeWidth="1.2"
          strokeOpacity="0.35"
        />
        <polygon
          points="120,76 172,158 68,158"
          fill="none"
          stroke={p}
          strokeWidth="2"
          strokeOpacity="0.55"
        />
        <circle cx="120" cy="134" r="22" fill={a} fillOpacity="0.22" stroke={a} strokeWidth="1.5" />
      </svg>

      <div className="relative z-10 text-[10px] font-medium text-white/75 tracking-wide">
        {item.engineName}
      </div>

      <div className="relative z-10 mt-auto">
        <div className="font-display text-xl sm:text-2xl font-bold uppercase leading-[1.02] tracking-tight text-white drop-shadow-[0_3px_12px_rgba(0,0,0,0.85)]">
          {words.map((w, idx) => (
            <span key={idx} className="block truncate">
              {w}
            </span>
          ))}
        </div>
        <div
          className="h-1 w-10 rounded-full mt-2"
          style={{ backgroundColor: a }}
        />
      </div>
    </div>
  );
};

export const GameWaveHub: React.FC<GameWaveHubProps> = ({
  saveData,
  onPlayStudioGame,
  onPlayCommunityGame,
  onOpenCreator,
  onOpenAssetLibrary,
  onToggleStudioFavorite,
  onUpdateCoverSettings,
  onShareLink,
}) => {
  const {
    user,
    profile,
    communityGames,
    gamesLoading,
    likedIds,
    signIn,
    signOut,
    updateProfile,
    deleteGame,
    toggleLikeCommunity,
    toggleLikeStudio,
  } = useFirebaseSocial();

  const covers = useCoverRegistry();

  const [topTab, setTopTab] = useState<TopFeedTab>('explore');
  const [bottomTab, setBottomTab] = useState<BottomNavTab>('explore');
  const [collectionFilter, setCollectionFilter] = useState<CollectionFilter>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(32);

  // Profile editor state
  const [profileSubTab, setProfileSubTab] = useState<'published' | 'liked'>('published');
  const [editingProfile, setEditingProfile] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editAvatar, setEditAvatar] = useState(GAMER_AVATARS[0].id);
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (profile) {
      setEditName(profile.displayName);
      setEditBio(profile.bio);
      setEditAvatar(profile.avatarId);
    }
  }, [profile]);

  // Merge live Firestore community games + 26 unique real-asset flagship games
  const unifiedFeed = useMemo<UnifiedFeedItem[]>(() => {
    const communityItems: UnifiedFeedItem[] = communityGames.map((g) => ({
      key: `comm-${g.id}`,
      kind: 'community',
      id: g.id,
      title: g.title,
      subtitle: g.subtitle,
      dimension: g.dimension,
      engineId: g.engineId,
      engineName: g.mode === 'pro' ? 'Pro Custom' : g.engineName,
      accentHex: g.accentHex,
      primaryHex: g.quickConfig?.primaryHex || g.accentHex,
      secondaryHex: g.quickConfig?.secondaryHex || '#38BDF8',
      authorTag: g.authorTag,
      authorAvatarId: g.authorAvatar,
      likesCount: g.likesCount,
      playsCount: g.playsCount,
      createdAtMs: g.createdAtMs,
      coverUrl: g.coverUrl || undefined,
      communityGame: g,
    }));

    const studioItems: UnifiedFeedItem[] = GAME_TEMPLATES.map((t) => {
      const baseLikes = deterministicLikes(t.id);
      const localLiked = saveData.favorites.includes(t.id) || likedIds.has(t.id);
      return {
        key: `studio-${t.id}`,
        kind: 'studio',
        id: t.id,
        title: t.title,
        subtitle: t.subtitle,
        dimension: t.dimension,
        engineId: t.engineId,
        engineName: t.engineName,
        accentHex: t.palette.accent,
        primaryHex: t.palette.primary,
        secondaryHex: t.palette.secondary,
        authorTag: 'atelier_studio',
        authorAvatarId: t.dimension === '2D' ? 'cyber-sky' : t.dimension === 'Interactive' ? 'violet-drift' : 'volt-gold',
        likesCount: baseLikes + (localLiked ? 1 : 0),
        playsCount: (saveData.progress[t.id]?.plays ?? 0) + baseLikes * 4,
        createdAtMs: 1730000000000 - t.index * 10000,
        studioTemplate: t,
      };
    });

    return [...communityItems, ...studioItems];
  }, [communityGames, saveData.favorites, saveData.progress, likedIds]);

  // Filtered & sorted feed based on active tabs + search query
  const displayedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = unifiedFeed;

    if (q) {
      list = list.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.engineName.toLowerCase().includes(q) ||
          item.authorTag.toLowerCase().includes(q)
      );
    }

    if (topTab === 'collections' && bottomTab === 'explore') {
      list = list.filter((item) => matchesCollection(item, collectionFilter));
    }

    if (bottomTab === 'trending') {
      return [...list].sort((a, b) => {
        const aBoost = a.kind === 'community' ? 120 : 0;
        const bBoost = b.kind === 'community' ? 120 : 0;
        return b.likesCount + bBoost - (a.likesCount + aBoost);
      });
    }

    if (topTab === 'charts') {
      return [...list].sort((a, b) => b.likesCount - a.likesCount);
    }

    return list;
  }, [unifiedFeed, searchQuery, topTab, bottomTab, collectionFilter]);

  // Auto-generate Nano Banana portrait covers for top visible flagship cards when enabled
  useEffect(() => {
    if (!saveData.autoGenerateCovers) return;
    if (bottomTab !== 'explore' && bottomTab !== 'trending') return;
    const topStudio = displayedItems
      .slice(0, 8)
      .filter((i) => i.kind === 'studio' && i.studioTemplate && !covers.urls[i.id])
      .map((i) => i.studioTemplate as GameTemplate);
    if (topStudio.length > 0) {
      coverManager.queueCovers(topStudio, saveData.coverQuality);
    }
  }, [displayedItems, bottomTab, saveData.autoGenerateCovers, saveData.coverQuality, covers.urls]);

  const handleCardLike = async (e: React.MouseEvent, item: UnifiedFeedItem) => {
    e.stopPropagation();
    if (item.kind === 'community' && item.communityGame) {
      await toggleLikeCommunity(item.communityGame);
    } else if (item.studioTemplate) {
      onToggleStudioFavorite(item.studioTemplate.id);
      if (user) {
        await toggleLikeStudio(item.studioTemplate.id, item.studioTemplate.title);
      }
    }
  };

  const handleCardOpen = (item: UnifiedFeedItem) => {
    if (item.kind === 'community' && item.communityGame) {
      onPlayCommunityGame(item.communityGame);
    } else if (item.studioTemplate) {
      onPlayStudioGame(item.studioTemplate);
    }
  };

  const myPublishedGames = useMemo(
    () => (user ? communityGames.filter((g) => g.authorUid === user.uid) : []),
    [communityGames, user]
  );

  const myLikedItems = useMemo(
    () =>
      unifiedFeed.filter(
        (item) => likedIds.has(item.id) || saveData.favorites.includes(item.id)
      ),
    [unifiedFeed, likedIds, saveData.favorites]
  );

  const totalStarsEarned = useMemo(
    () =>
      Object.values(saveData.progress).reduce((sum, entry) => sum + entry.stars, 0),
    [saveData.progress]
  );

  const profileAvatar = profile ? getAvatarOption(profile.avatarId) : GAMER_AVATARS[0];

  const handleSaveProfileEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateProfile({
        displayName: editName,
        avatarId: editAvatar,
        bio: editBio,
      });
      setEditingProfile(false);
    } finally {
      setSavingProfile(false);
    }
  };

  const isFeedTab = bottomTab === 'explore' || bottomTab === 'trending';

  return (
    <div className="relative w-full h-full flex flex-col bg-[#111318] text-[#F5F7FA] overflow-hidden">
      {/* Compact Sticky Top App Bar (54px — stays well within 15% mobile sticky cap) */}
      <header
        className="shrink-0 z-30 bg-[#111318]/95 backdrop-blur-md border-b border-white/[0.06]"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="max-w-7xl mx-auto h-[54px] px-3 sm:px-6 flex items-center justify-between gap-3">
          {/* Left: Quick Share Hub & PlayCanvas Wordmark */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onShareLink()}
              aria-label="Share PlayCanvas link"
              className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-white/[0.06] text-[#CBD5E1] hover:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              <Share2 className="w-5 h-5" />
            </button>
            <span className="hidden md:inline font-display text-sm font-bold tracking-tight text-white">
              PlayCanvas
            </span>
          </div>

          {/* Center: Clean Horizontal Text Tabs matching GameWave Reference */}
          {isFeedTab ? (
            <nav className="flex items-center gap-6 sm:gap-8 h-full">
              {(
                [
                  { id: 'charts', label: 'Charts' },
                  { id: 'collections', label: 'Collections' },
                  { id: 'explore', label: 'Explore' },
                ] as const
              ).map((tab) => {
                const active = bottomTab === 'explore' && topTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setBottomTab('explore');
                      setTopTab(tab.id);
                      setVisibleLimit(32);
                    }}
                    className={`relative h-full flex items-center text-[15px] font-semibold tracking-tight whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active ? 'text-white' : 'text-[#7F889B] hover:text-[#CBD5E1]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {active && (
                      <span
                        className="absolute bottom-0 inset-x-0 h-[2.5px] rounded-full bg-[#FACC15]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          ) : (
            <div className="font-display text-base font-bold text-white tracking-tight">
              {bottomTab === 'activity' ? 'Activity' : profile ? `@${profile.gamerTag}` : 'Profile'}
            </div>
          )}

          {/* Right: 3D Asset Vault & Search Toggle */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAssetLibrary}
              aria-label="Open 3D Asset, PBR & HDRI Vault"
              title="3D Asset, PBR & HDRI Vault"
              className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-white/[0.06] text-[#FACC15] hover:text-[#FDE047] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              <Box className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setSearchOpen((v) => !v);
                if (searchOpen) setSearchQuery('');
              }}
              aria-label={searchOpen ? 'Close search' : 'Search games'}
              className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-white/[0.06] text-[#CBD5E1] hover:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              {searchOpen ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Expandable Live Search Input Bar */}
        {searchOpen && (
          <div className="max-w-7xl mx-auto px-3 sm:px-6 pb-3">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-[#7F889B] absolute left-3.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (!isFeedTab) setBottomTab('explore');
                }}
                placeholder="Search PlayCanvas 3D games, Ferrari, FPS, UFC, or @creators..."
                autoFocus
                className="w-full min-h-[42px] pl-10 pr-9 rounded-xl bg-[#1A1D25] border border-white/10 focus:border-[#FACC15] focus:outline-none text-sm text-white placeholder:text-[#7F889B]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 min-h-[34px] min-w-[34px] flex items-center justify-center text-[#9AA4B8] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Scrollable Main Content Viewport */}
      <main className="flex-1 overflow-y-auto atelier-scroll pb-24">
        {isFeedTab && (
          <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3 sm:pt-5">
            {/* Collections Interactive Filter Strip */}
            {bottomTab === 'explore' && topTab === 'collections' && (
              <div className="flex items-center gap-2 overflow-x-auto pb-3.5 atelier-scroll">
                {COLLECTIONS.map((col) => {
                  const active = collectionFilter === col.id;
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => {
                        setCollectionFilter(col.id);
                        setVisibleLimit(32);
                      }}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#FACC15] text-[#14161D]'
                          : 'bg-[#1A1D25] text-[#B4BECE] hover:text-white border border-white/[0.07]'
                      }`}
                    >
                      {col.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Subtle Subheading for Trending or Charts */}
            {(bottomTab === 'trending' || topTab === 'charts') && (
              <div className="flex items-center justify-between mb-3.5">
                <div className="text-xs text-[#9AA4B8]">
                  {bottomTab === 'trending'
                    ? 'Rising community builds and top-played real-asset 3D worlds'
                    : 'Ranked by community likes across all playable worlds'}
                </div>
                <span className="text-xs text-[#7F889B] tabular-nums">
                  {displayedItems.length} games
                </span>
              </div>
            )}

            {/* Portrait 3:4 Feed Grid (2 columns mobile -> 3 tablet -> 4-5 desktop) */}
            {gamesLoading && displayedItems.length === 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
                {Array.from({ length: 10 }).map((_, i) => (
                  <div key={i} className="space-y-2">
                    <div className="aspect-[3/4] rounded-2xl bg-[#1A1D25] animate-pulse" />
                    <div className="h-3.5 w-3/4 rounded bg-[#1A1D25]" />
                    <div className="h-3 w-1/2 rounded bg-[#1A1D25]" />
                  </div>
                ))}
              </div>
            ) : displayedItems.length === 0 ? (
              <div className="py-16 text-center max-w-sm mx-auto">
                <p className="font-display text-lg font-semibold text-white">No games matched</p>
                <p className="text-xs text-[#9AA4B8] mt-1">
                  Try another search term or build your own game with the + creator.
                </p>
                <div className="mt-4 flex items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setCollectionFilter('all');
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-[#1A1D25] border border-white/10 text-xs font-semibold text-white cursor-pointer"
                  >
                    Reset Filters
                  </button>
                  <button
                    type="button"
                    onClick={onOpenCreator}
                    className="min-h-[42px] px-4 rounded-xl bg-[#FACC15] text-[#14161D] text-xs font-bold cursor-pointer"
                  >
                    Create Game
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-x-3 gap-y-5 sm:gap-x-4 sm:gap-y-6">
                  {displayedItems.slice(0, visibleLimit).map((item, idx) => {
                    const isLiked = likedIds.has(item.id) || saveData.favorites.includes(item.id);
                    const avatar = getAvatarOption(item.authorAvatarId);
                    const coverSrc = item.coverUrl || covers.urls[item.id];
                    return (
                      <article
                        key={item.key}
                        onClick={() => handleCardOpen(item)}
                        className="group flex flex-col cursor-pointer select-none"
                      >
                        {/* 3:4 Portrait Cover Surface */}
                        <div className="relative aspect-[3/4] w-full rounded-2xl overflow-hidden bg-[#1A1D25] border border-white/[0.07] transition-transform duration-200 group-active:scale-[0.98]">
                          <PortraitPosterArt item={item} resolvedCover={coverSrc} />

                          {/* Subtle bottom gradient for legibility */}
                          <div
                            className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/55 to-transparent"
                            aria-hidden="true"
                          />

                          {/* Clean Typographic Rank Index strictly on Charts view */}
                          {topTab === 'charts' && bottomTab === 'explore' && (
                            <span className="absolute top-2.5 left-2.5 font-mono-num text-xs font-bold text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                          )}
                        </div>

                        {/* Title + Creator Avatar + Like Row (Exact GameWave Card Anatomy) */}
                        <h3 className="mt-2 text-[13px] sm:text-sm font-semibold text-white truncate leading-snug group-hover:text-[#FACC15] transition-colors">
                          {item.title}
                        </h3>

                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
                              style={{ backgroundColor: avatar.bg, color: avatar.accent }}
                              aria-hidden="true"
                            >
                              {avatar.glyph}
                            </span>
                            <span className="text-[11px] sm:text-xs text-[#9AA4B8] truncate">
                              @{item.authorTag}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => void handleCardLike(e, item)}
                            aria-label={isLiked ? `Unlike ${item.title}` : `Like ${item.title}`}
                            className="min-h-[34px] pl-2 pr-0.5 flex items-center gap-1 text-[#9AA4B8] hover:text-white transition-colors shrink-0 cursor-pointer"
                          >
                            <Heart
                              className="w-3.5 h-3.5 transition-transform active:scale-125"
                              fill={isLiked ? '#FACC15' : 'none'}
                              stroke={isLiked ? '#FACC15' : 'currentColor'}
                            />
                            <span className="text-[11px] sm:text-xs tabular-nums">
                              {formatCompactCount(item.likesCount)}
                            </span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {displayedItems.length > visibleLimit && (
                  <div className="mt-8 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setVisibleLimit((v) => v + 36)}
                      className="min-h-[44px] px-6 rounded-xl bg-[#1A1D25] hover:bg-[#232836] border border-white/10 text-xs font-semibold text-white transition-colors cursor-pointer"
                    >
                      Load More Games ({displayedItems.length - visibleLimit} remaining)
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Activity Feed Tab */}
        {bottomTab === 'activity' && (
          <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 space-y-6">
            <section>
              <h2 className="font-display text-sm font-semibold text-[#9AA4B8] mb-3">
                Latest Community Creations
              </h2>
              {communityGames.length === 0 ? (
                <div className="rounded-2xl bg-[#1A1D25] border border-white/[0.07] p-6 text-center">
                  <p className="text-sm font-semibold text-white">No community games published yet</p>
                  <p className="text-xs text-[#9AA4B8] mt-1">
                    Tap the + button below to build and publish the first community game on PlayCanvas.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenCreator}
                    className="mt-4 min-h-[44px] px-5 rounded-xl bg-[#FACC15] text-[#14161D] font-bold text-xs cursor-pointer"
                  >
                    Create First Game
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#1A1D25] border border-white/[0.07] overflow-hidden">
                  {communityGames.slice(0, 15).map((game) => {
                    const av = getAvatarOption(game.authorAvatar);
                    return (
                      <button
                        key={game.id}
                        type="button"
                        onClick={() => onPlayCommunityGame(game)}
                        className="w-full min-h-[64px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.04] text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                            style={{ backgroundColor: av.bg, color: av.accent }}
                          >
                            {av.glyph}
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">
                              {game.title}
                            </div>
                            <div className="text-xs text-[#9AA4B8] truncate">
                              @{game.authorTag} · {game.mode === 'pro' ? 'Pro Build' : game.engineName}
                            </div>
                          </div>
                        </div>
                        <div className="text-xs text-[#CBD5E1] tabular-nums shrink-0 flex items-center gap-3">
                          <span>{game.likesCount} likes</span>
                          <span className="text-[#FACC15] font-semibold">Play</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {myPublishedGames.length > 0 && (
              <section>
                <h2 className="font-display text-sm font-semibold text-[#9AA4B8] mb-3">
                  Your Published Games Stats
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {myPublishedGames.map((game) => (
                    <div
                      key={game.id}
                      className="rounded-2xl bg-[#1A1D25] border border-white/[0.07] p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">{game.title}</div>
                        <div className="text-xs text-[#9AA4B8] tabular-nums mt-0.5">
                          {game.likesCount} likes · {game.playsCount} plays
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onShareLink(game.id, game.title)}
                        className="min-h-[38px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-white cursor-pointer"
                      >
                        Share
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* Profile & Social Identity Tab */}
        {bottomTab === 'profile' && (
          <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-5 space-y-6">
            {!user ? (
              <div className="rounded-3xl bg-[#1A1D25] border border-white/[0.08] p-7 text-center max-w-md mx-auto">
                <div className="w-16 h-16 rounded-full bg-[#FACC15] text-[#14161D] font-display text-2xl font-bold flex items-center justify-center mx-auto">
                  P
                </div>
                <h2 className="font-display text-xl font-bold text-white mt-4">
                  Sign in to PlayCanvas
                </h2>
                <p className="text-xs text-[#9AA4B8] mt-1.5 leading-relaxed">
                  Claim your unique @gamerTag, publish custom PlayCanvas 3D games, like community worlds, and sync high scores.
                </p>
                <button
                  type="button"
                  onClick={() => void signIn()}
                  className="mt-5 w-full min-h-[48px] rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] font-display text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Continue with Google</span>
                </button>
              </div>
            ) : (
              <>
                <div className="rounded-3xl bg-[#1A1D25] border border-white/[0.08] p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <div
                        className="w-16 h-16 rounded-full flex items-center justify-center font-display text-2xl font-bold shrink-0"
                        style={{ backgroundColor: profileAvatar.bg, color: profileAvatar.accent }}
                      >
                        {profileAvatar.glyph}
                      </div>
                      <div className="min-w-0">
                        <h2 className="font-display text-xl font-bold text-white truncate">
                          {profile?.displayName || user.displayName || 'Player'}
                        </h2>
                        <div className="text-sm font-medium text-[#FACC15] truncate">
                          @{profile?.gamerTag || 'claiming_tag'}
                        </div>
                        {profile?.bio && (
                          <p className="text-xs text-[#9AA4B8] mt-1 max-w-md">{profile.bio}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingProfile((v) => !v)}
                        className="min-h-[40px] px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-semibold text-white cursor-pointer"
                      >
                        {editingProfile ? 'Cancel' : 'Edit Profile'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void signOut()}
                        aria-label="Sign out"
                        className="min-h-[40px] min-w-[40px] rounded-xl bg-white/[0.07] hover:bg-rose-500/20 text-[#CBD5E1] hover:text-rose-300 flex items-center justify-center cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Clean Numeric Stats Row */}
                  <div className="mt-5 pt-4 border-t border-white/[0.07] grid grid-cols-3 gap-4 text-center">
                    <div>
                      <div className="font-display text-lg font-bold text-white tabular-nums">
                        {myPublishedGames.length}
                      </div>
                      <div className="text-[11px] text-[#8E98AC]">Published</div>
                    </div>
                    <div>
                      <div className="font-display text-lg font-bold text-white tabular-nums">
                        {myLikedItems.length}
                      </div>
                      <div className="text-[11px] text-[#8E98AC]">Liked</div>
                    </div>
                    <div>
                      <div className="font-display text-lg font-bold text-[#FACC15] tabular-nums">
                        {totalStarsEarned}
                      </div>
                      <div className="text-[11px] text-[#8E98AC]">Stars Earned</div>
                    </div>
                  </div>

                  {/* Inline Profile Editor */}
                  {editingProfile && (
                    <form onSubmit={handleSaveProfileEdit} className="mt-5 pt-4 border-t border-white/[0.08] space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] text-[#9AA4B8] mb-1">Display Name</label>
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value.slice(0, 48))}
                            className="w-full min-h-[42px] px-3 rounded-xl bg-[#111318] border border-white/10 text-sm text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#9AA4B8] mb-1">Bio</label>
                          <input
                            type="text"
                            value={editBio}
                            onChange={(e) => setEditBio(e.target.value.slice(0, 160))}
                            className="w-full min-h-[42px] px-3 rounded-xl bg-[#111318] border border-white/10 text-sm text-white"
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        {GAMER_AVATARS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setEditAvatar(opt.id)}
                            className={`w-9 h-9 rounded-full flex items-center justify-center font-display text-xs font-bold cursor-pointer ${
                              editAvatar === opt.id ? 'ring-2 ring-white ring-offset-2 ring-offset-[#1A1D25]' : 'opacity-75'
                            }`}
                            style={{ backgroundColor: opt.bg, color: opt.accent }}
                          >
                            {opt.glyph}
                          </button>
                        ))}
                      </div>
                      <button
                        type="submit"
                        disabled={savingProfile}
                        className="min-h-[42px] px-5 rounded-xl bg-[#FACC15] text-[#14161D] font-bold text-xs cursor-pointer"
                      >
                        {savingProfile ? 'Saving...' : 'Save Changes'}
                      </button>
                    </form>
                  )}
                </div>

                {/* Cover Art Studio Settings Strip */}
                <div className="rounded-2xl bg-[#1A1D25] border border-white/[0.07] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-[#CBD5E1]">
                    <Sparkles className="w-4 h-4 text-[#FACC15]" />
                    <span>Auto Nano Banana Portrait Covers ({covers.readyCount} cached)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCoverSettings(!saveData.autoGenerateCovers, saveData.coverQuality)
                      }
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                        saveData.autoGenerateCovers
                          ? 'bg-[#FACC15] text-[#14161D]'
                          : 'bg-white/[0.07] text-[#CBD5E1]'
                      }`}
                    >
                      {saveData.autoGenerateCovers ? 'Auto On' : 'Auto Off'}
                    </button>
                  </div>
                </div>

                {/* Published / Liked Switch */}
                <div>
                  <div className="flex items-center gap-5 border-b border-white/[0.08] mb-4">
                    <button
                      type="button"
                      onClick={() => setProfileSubTab('published')}
                      className={`pb-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                        profileSubTab === 'published'
                          ? 'border-[#FACC15] text-white'
                          : 'border-transparent text-[#7F889B]'
                      }`}
                    >
                      Published ({myPublishedGames.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setProfileSubTab('liked')}
                      className={`pb-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                        profileSubTab === 'liked'
                          ? 'border-[#FACC15] text-white'
                          : 'border-transparent text-[#7F889B]'
                      }`}
                    >
                      Liked ({myLikedItems.length})
                    </button>
                  </div>

                  {profileSubTab === 'published' ? (
                    myPublishedGames.length === 0 ? (
                      <div className="py-10 text-center rounded-2xl bg-[#1A1D25]/60 border border-white/[0.06]">
                        <p className="text-sm font-semibold text-white">No games published yet</p>
                        <button
                          type="button"
                          onClick={onOpenCreator}
                          className="mt-3 min-h-[42px] px-5 rounded-xl bg-[#FACC15] text-[#14161D] font-bold text-xs cursor-pointer"
                        >
                          Build Your First Game
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                        {myPublishedGames.map((g) => {
                          const item: UnifiedFeedItem = {
                            key: `mine-${g.id}`,
                            kind: 'community',
                            id: g.id,
                            title: g.title,
                            subtitle: g.subtitle,
                            dimension: g.dimension,
                            engineId: g.engineId,
                            engineName: g.engineName,
                            accentHex: g.accentHex,
                            primaryHex: g.quickConfig?.primaryHex || g.accentHex,
                            secondaryHex: g.quickConfig?.secondaryHex || '#38BDF8',
                            authorTag: g.authorTag,
                            authorAvatarId: g.authorAvatar,
                            likesCount: g.likesCount,
                            playsCount: g.playsCount,
                            createdAtMs: g.createdAtMs,
                            coverUrl: g.coverUrl || undefined,
                            communityGame: g,
                          };
                          return (
                            <div key={g.id} className="group flex flex-col">
                              <div
                                onClick={() => onPlayCommunityGame(g)}
                                className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-[#1A1D25] border border-white/[0.07] cursor-pointer"
                              >
                                <PortraitPosterArt item={item} resolvedCover={g.coverUrl || undefined} />
                              </div>
                              <div className="mt-2 flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-white truncate">
                                  {g.title}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => onShareLink(g.id, g.title)}
                                    aria-label={`Share ${g.title}`}
                                    className="min-h-[32px] min-w-[32px] flex items-center justify-center text-[#9AA4B8] hover:text-white cursor-pointer"
                                  >
                                    <Share2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void deleteGame(g.id)}
                                    aria-label={`Delete ${g.title}`}
                                    className="min-h-[32px] min-w-[32px] flex items-center justify-center text-[#9AA4B8] hover:text-rose-400 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )
                  ) : myLikedItems.length === 0 ? (
                    <div className="py-10 text-center text-xs text-[#9AA4B8]">
                      Tap the heart on any game in Explore to bookmark it here.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                      {myLikedItems.slice(0, 24).map((item) => (
                        <div
                          key={item.key}
                          onClick={() => handleCardOpen(item)}
                          className="group cursor-pointer"
                        >
                          <div className="aspect-[3/4] rounded-2xl overflow-hidden bg-[#1A1D25] border border-white/[0.07]">
                            <PortraitPosterArt
                              item={item}
                              resolvedCover={item.coverUrl || covers.urls[item.id]}
                            />
                          </div>
                          <div className="mt-2 text-xs font-semibold text-white truncate">
                            {item.title}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </main>

      {/* Fixed Bottom 5-Slot Navigation Bar matching GameWave Reference */}
      <nav
        className="fixed bottom-0 inset-x-0 z-40 bg-[#111318]/96 backdrop-blur-md border-t border-white/[0.07]"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        aria-label="Primary navigation"
      >
        <div className="max-w-xl mx-auto h-[60px] px-2 grid grid-cols-5 items-center">
          <button
            type="button"
            onClick={() => setBottomTab('trending')}
            aria-label="Trending"
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              bottomTab === 'trending' ? 'text-white' : 'text-[#7F889B] hover:text-[#CBD5E1]'
            }`}
          >
            <Flame
              className="w-[22px] h-[22px]"
              fill={bottomTab === 'trending' ? 'currentColor' : 'none'}
            />
          </button>

          <button
            type="button"
            onClick={() => setBottomTab('explore')}
            aria-label="Explore"
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              bottomTab === 'explore' ? 'text-white' : 'text-[#7F889B] hover:text-[#CBD5E1]'
            }`}
          >
            <Compass className="w-[22px] h-[22px]" />
          </button>

          {/* Center Rounded-Square [+] Create Button */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={onOpenCreator}
              aria-label="Create new AI game"
              className="w-[46px] h-[38px] rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] flex items-center justify-center shadow-lg shadow-[#FACC15]/15 transition-transform active:scale-95 cursor-pointer"
            >
              <Plus className="w-5 h-5 stroke-[2.75]" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setBottomTab('activity')}
            aria-label="Activity"
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              bottomTab === 'activity' ? 'text-white' : 'text-[#7F889B] hover:text-[#CBD5E1]'
            }`}
          >
            <div className="relative">
              <Bell className="w-[22px] h-[22px]" />
              {communityGames.length > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[#FACC15] text-[#14161D] font-mono-num text-[10px] font-bold flex items-center justify-center">
                  {Math.min(99, communityGames.length)}
                </span>
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setBottomTab('profile')}
            aria-label="Profile"
            className="min-h-[44px] flex items-center justify-center cursor-pointer"
          >
            {user && profile ? (
              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center font-display text-xs font-bold transition-transform ${
                  bottomTab === 'profile' ? 'ring-2 ring-[#FACC15] ring-offset-2 ring-offset-[#111318]' : ''
                }`}
                style={{ backgroundColor: profileAvatar.bg, color: profileAvatar.accent }}
              >
                {profileAvatar.glyph}
              </span>
            ) : (
              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center border transition-colors ${
                  bottomTab === 'profile'
                    ? 'border-[#FACC15] text-[#FACC15] bg-[#FACC15]/10'
                    : 'border-white/20 text-[#9AA4B8] bg-white/[0.04]'
                }`}
              >
                <UserIcon className="w-4 h-4" />
              </span>
            )}
          </button>
        </div>
      </nav>
    </div>
  );
};
