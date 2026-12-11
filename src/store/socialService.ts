import { signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import type {
  BuiltGameDraft,
  CommunityGame,
  PublicGamerProfile,
  QuickGameConfig,
} from '../types/social';

export const GAMER_TAG_PATTERN = /^[a-z0-9_]{3,20}$/;
export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

function tsToMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number') return value;
  return Date.now();
}

export function normalizeGamerTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 20);
}

export function validateGamerTag(raw: string): { valid: boolean; normalized: string; reason?: string } {
  const normalized = normalizeGamerTag(raw);
  if (normalized.length < 3) {
    return { valid: false, normalized, reason: 'Gamer tag must be at least 3 characters.' };
  }
  if (!GAMER_TAG_PATTERN.test(normalized)) {
    return { valid: false, normalized, reason: 'Use lowercase letters, numbers, and underscores only.' };
  }
  return { valid: true, normalized };
}

function makeSlugId(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'wave-game';
  const suffix = Math.random().toString(36).slice(2, 8);
  return `gw-${base}-${suffix}`;
}

function sanitizeQuickConfig(cfg: QuickGameConfig | undefined): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (!cfg) return out;
  const numClamp = (v: unknown, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : undefined;

  const difficulty = numClamp(cfg.difficulty, 1, 5);
  if (difficulty !== undefined) out.difficulty = Math.round(difficulty);
  const baseSpeed = numClamp(cfg.baseSpeed, 0.2, 5);
  if (baseSpeed !== undefined) out.baseSpeed = baseSpeed;
  const hazardDensity = numClamp(cfg.hazardDensity, 0.2, 5);
  if (hazardDensity !== undefined) out.hazardDensity = hazardDensity;
  const gravity = numClamp(cfg.gravity, 0.2, 5);
  if (gravity !== undefined) out.gravity = gravity;
  const trackWidth = numClamp(cfg.trackWidth, 0.5, 3);
  if (trackWidth !== undefined) out.trackWidth = trackWidth;

  const hexKeys = ['primaryHex', 'secondaryHex', 'accentHex', 'groundHex', 'skyHex', 'fogHex'] as const;
  for (const key of hexKeys) {
    const val = cfg[key];
    if (typeof val === 'string' && HEX_COLOR_PATTERN.test(val.trim())) {
      out[key] = val.trim().toUpperCase();
    }
  }
  if (typeof cfg.lightingPreset === 'string' && cfg.lightingPreset.length <= 32) {
    out.lightingPreset = cfg.lightingPreset.slice(0, 32);
  }
  if (typeof cfg.materialPreset === 'string' && cfg.materialPreset.length <= 32) {
    out.materialPreset = cfg.materialPreset.slice(0, 32);
  }
  if (typeof cfg.cameraPreset === 'string' && cfg.cameraPreset.length <= 32) {
    out.cameraPreset = cfg.cameraPreset.slice(0, 32);
  }
  if (typeof cfg.artCue === 'string' && cfg.artCue.trim().length > 0) {
    out.artCue = cfg.artCue.trim().slice(0, 240);
  }
  return out;
}

function mapDocToGame(data: Record<string, unknown>, id: string): CommunityGame {
  return {
    id,
    title: String(data.title ?? 'Untitled Game'),
    subtitle: String(data.subtitle ?? ''),
    prompt: String(data.prompt ?? ''),
    mode: data.mode === 'pro' ? 'pro' : 'quick',
    engineId: String(data.engineId ?? 'velocity-drift'),
    engineName: String(data.engineName ?? '3D Engine'),
    dimension:
      data.dimension === '2D' || data.dimension === 'Interactive' ? data.dimension : '3D',
    authorUid: String(data.authorUid ?? ''),
    authorTag: String(data.authorTag ?? 'creator'),
    authorAvatar: String(data.authorAvatar ?? 'volt-gold'),
    coverUrl: String(data.coverUrl ?? ''),
    accentHex:
      typeof data.accentHex === 'string' && HEX_COLOR_PATTERN.test(data.accentHex)
        ? data.accentHex
        : '#FACC15',
    audioMood: String(data.audioMood ?? 'synthwave'),
    avatarPreset: String(data.avatarPreset ?? 'ferrari-458'),
    modelProvider: String(data.modelProvider ?? 'NVIDIA Nemotron Ultra'),
    quickConfig: (data.quickConfig as QuickGameConfig) ?? {},
    proHtmlCode: String(data.proHtmlCode ?? ''),
    likesCount: typeof data.likesCount === 'number' ? data.likesCount : 0,
    playsCount: typeof data.playsCount === 'number' ? data.playsCount : 0,
    isPublic: Boolean(data.isPublic),
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

export async function fetchPublicProfile(uid: string): Promise<PublicGamerProfile | null> {
  const path = `users/${uid}/public/profile`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'public', 'profile'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      uid: String(d.uid ?? uid),
      gamerTag: String(d.gamerTag ?? ''),
      displayName: String(d.displayName ?? 'Player'),
      avatarId: String(d.avatarId ?? 'volt-gold'),
      photoUrl: String(d.photoUrl ?? ''),
      bio: String(d.bio ?? ''),
      gamesPublished: typeof d.gamesPublished === 'number' ? d.gamesPublished : 0,
      totalLikes: typeof d.totalLikes === 'number' ? d.totalLikes : 0,
      createdAtMs: tsToMs(d.createdAt),
      updatedAtMs: tsToMs(d.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function checkGamerTagAvailable(rawTag: string): Promise<boolean> {
  const { valid, normalized } = validateGamerTag(rawTag);
  if (!valid) return false;
  const path = `gamerTags/${normalized}`;
  try {
    const snap = await getDoc(doc(db, 'gamerTags', normalized));
    return !snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function claimGamerTagProfile(params: {
  user: User;
  gamerTag: string;
  displayName: string;
  avatarId: string;
  bio: string;
}): Promise<PublicGamerProfile> {
  const { valid, normalized, reason } = validateGamerTag(params.gamerTag);
  if (!valid) throw new Error(reason || 'Invalid gamer tag.');

  const uid = params.user.uid;
  const email = (params.user.email || 'player@gamewave.local').slice(0, 254);
  const displayName = (params.displayName.trim() || normalized).slice(0, 48);
  const avatarId = params.avatarId.replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || 'volt-gold';
  const photoUrl = (params.user.photoURL || '').slice(0, 512);
  const bio = params.bio.trim().slice(0, 160);

  const path = `users/${uid}/public/profile`;
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();

    batch.set(doc(db, 'users', uid, 'private', 'info'), {
      uid,
      email,
      createdAt: now,
      updatedAt: now,
    });

    batch.set(doc(db, 'gamerTags', normalized), {
      tagLower: normalized,
      uid,
      createdAt: now,
    });

    batch.set(doc(db, 'users', uid, 'public', 'profile'), {
      uid,
      gamerTag: normalized,
      displayName,
      avatarId,
      photoUrl,
      bio,
      gamesPublished: 0,
      totalLikes: 0,
      createdAt: now,
      updatedAt: now,
    });

    await batch.commit();

    return {
      uid,
      gamerTag: normalized,
      displayName,
      avatarId,
      photoUrl,
      bio,
      gamesPublished: 0,
      totalLikes: 0,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateGamerProfile(
  uid: string,
  updates: { displayName: string; avatarId: string; bio: string; photoUrl?: string }
): Promise<void> {
  const path = `users/${uid}/public/profile`;
  try {
    await updateDoc(doc(db, 'users', uid, 'public', 'profile'), {
      displayName: updates.displayName.trim().slice(0, 48) || 'Player',
      avatarId: updates.avatarId.replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || 'volt-gold',
      bio: updates.bio.trim().slice(0, 160),
      photoUrl: (updates.photoUrl ?? '').slice(0, 512),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribePublicCommunityGames(
  onGames: (games: CommunityGame[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'games';
  const q = query(collection(db, path), where('isPublic', '==', true), limit(80));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapDocToGame(d.data() as Record<string, unknown>, d.id))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onGames(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function fetchCommunityGameById(gameId: string): Promise<CommunityGame | null> {
  const path = `games/${gameId}`;
  try {
    const snap = await getDoc(doc(db, 'games', gameId));
    if (!snap.exists()) return null;
    return mapDocToGame(snap.data() as Record<string, unknown>, snap.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function fetchUserLikedGameIds(uid: string): Promise<string[]> {
  const path = `users/${uid}/likedGames`;
  try {
    const q = query(
      collection(db, 'users', uid, 'likedGames'),
      where('uid', '==', uid),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function publishCommunityGame(
  draft: BuiltGameDraft,
  profile: PublicGamerProfile
): Promise<CommunityGame> {
  const gameId = makeSlugId(draft.title);
  let coverUrl = draft.coverUrl || '';

  // Attempt to generate a crisp 3:4 portrait cover via Nano Banana on server before publishing
  if (!coverUrl) {
    try {
      const coverRes = await fetch('/api/covers/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: gameId,
          title: draft.title,
          subtitle: draft.subtitle,
          engineName: draft.engineName,
          dimension: draft.dimension,
          artCue: draft.quickConfig?.artCue || draft.prompt.slice(0, 160),
          accentHex: draft.accentHex,
          quality: 'fast',
          aspectRatio: '3:4',
        }),
      });
      if (coverRes.ok) {
        const data = (await coverRes.json()) as { url?: string };
        if (data.url) coverUrl = data.url.split('?')[0].slice(0, 512);
      }
    } catch {
      // Cover fallback renders styled SVG artwork if image generation is busy
    }
  }

  const sanitizedQuick = sanitizeQuickConfig(draft.quickConfig);
  const safeAccent = HEX_COLOR_PATTERN.test(draft.accentHex) ? draft.accentHex.toUpperCase() : '#FACC15';
  const safeEngineId = draft.engineId.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 48) || 'velocity-drift';
  const safeProCode = draft.mode === 'pro' ? draft.proHtmlCode.slice(0, 179000) : '';

  const path = `games/${gameId}`;
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();

    batch.set(doc(db, 'games', gameId), {
      id: gameId,
      title: draft.title.trim().slice(0, 64) || 'Untitled Wave',
      subtitle: draft.subtitle.trim().slice(0, 180) || 'Community AI game',
      prompt: draft.prompt.trim().slice(0, 600) || draft.title.slice(0, 64),
      mode: draft.mode,
      engineId: safeEngineId,
      engineName: draft.engineName.trim().slice(0, 64) || 'PlayCanvas Engine',
      dimension: draft.dimension,
      authorUid: profile.uid,
      authorTag: profile.gamerTag,
      authorAvatar: profile.avatarId.slice(0, 32) || 'volt-gold',
      coverUrl: coverUrl.slice(0, 512),
      accentHex: safeAccent,
      audioMood: (draft.audioMood || 'synthwave').slice(0, 32),
      avatarPreset: (draft.avatarPreset || 'ferrari-458').slice(0, 32),
      modelProvider: (draft.modelProvider || 'PlayCanvas Agent').slice(0, 48),
      quickConfig: sanitizedQuick,
      proHtmlCode: safeProCode,
      likesCount: 0,
      playsCount: 0,
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    });

    batch.update(doc(db, 'users', profile.uid, 'public', 'profile'), {
      gamesPublished: increment(1),
      updatedAt: now,
    });

    await batch.commit();

    return {
      id: gameId,
      title: draft.title.trim().slice(0, 64),
      subtitle: draft.subtitle.trim().slice(0, 180),
      prompt: draft.prompt.trim().slice(0, 600),
      mode: draft.mode,
      engineId: safeEngineId,
      engineName: draft.engineName.trim().slice(0, 64),
      dimension: draft.dimension,
      authorUid: profile.uid,
      authorTag: profile.gamerTag,
      authorAvatar: profile.avatarId,
      coverUrl,
      accentHex: safeAccent,
      audioMood: draft.audioMood,
      avatarPreset: draft.avatarPreset,
      modelProvider: draft.modelProvider,
      quickConfig: sanitizedQuick as QuickGameConfig,
      proHtmlCode: safeProCode,
      likesCount: 0,
      playsCount: 0,
      isPublic: true,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function removeCommunityGame(gameId: string, uid: string): Promise<void> {
  const path = `games/${gameId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'games', gameId));
    batch.update(doc(db, 'users', uid, 'public', 'profile'), {
      gamesPublished: increment(-1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function toggleCommunityGameLike(params: {
  game: CommunityGame;
  uid: string;
  currentlyLiked: boolean;
}): Promise<boolean> {
  const { game, uid, currentlyLiked } = params;
  const path = `games/${game.id}/likes/${uid}`;
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();
    const likeRef = doc(db, 'games', game.id, 'likes', uid);
    const userLikeRef = doc(db, 'users', uid, 'likedGames', game.id);
    const gameRef = doc(db, 'games', game.id);

    if (currentlyLiked) {
      batch.delete(likeRef);
      batch.delete(userLikeRef);
      batch.update(gameRef, {
        likesCount: increment(-1),
        updatedAt: now,
      });
    } else {
      batch.set(likeRef, {
        uid,
        gameId: game.id,
        createdAt: now,
      });
      batch.set(userLikeRef, {
        uid,
        gameId: game.id,
        gameTitle: game.title.slice(0, 64),
        createdAt: now,
      });
      batch.update(gameRef, {
        likesCount: increment(1),
        updatedAt: now,
      });
    }

    await batch.commit();
    return !currentlyLiked;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function toggleStudioGameLike(params: {
  templateId: string;
  title: string;
  uid: string;
  currentlyLiked: boolean;
}): Promise<boolean> {
  const { templateId, title, uid, currentlyLiked } = params;
  const path = `users/${uid}/likedGames/${templateId}`;
  try {
    const ref = doc(db, 'users', uid, 'likedGames', templateId);
    if (currentlyLiked) {
      await deleteDoc(ref);
      return false;
    }
    await setDoc(ref, {
      uid,
      gameId: templateId,
      gameTitle: title.slice(0, 64),
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function recordCommunityPlay(gameId: string): Promise<void> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) return;
  const path = `games/${gameId}`;
  try {
    await updateDoc(doc(db, 'games', gameId), {
      playsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking telemetry counter; ignore if game was deleted or offline
  }
}

export async function saveCloudPlayerScore(params: {
  uid: string;
  gameId: string;
  title: string;
  score: number;
  stars: number;
}): Promise<void> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) return;
  const { uid, gameId, title, score, stars } = params;
  const safeId = gameId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 96);
  if (safeId.length < 2) return;
  const path = `users/${uid}/scores/${safeId}`;
  try {
    const ref = doc(db, 'users', uid, 'scores', safeId);
    const existing = await getDoc(ref);
    const safeScore = Math.max(0, Math.min(100000000, Math.floor(score)));
    const safeStars = Math.max(0, Math.min(3, Math.floor(stars)));

    if (!existing.exists()) {
      await setDoc(ref, {
        uid,
        gameId: safeId,
        title: title.slice(0, 80) || 'Game',
        bestScore: safeScore,
        stars: safeStars,
        plays: 1,
        updatedAt: serverTimestamp(),
      });
    } else {
      const prev = existing.data();
      const prevBest = typeof prev.bestScore === 'number' ? prev.bestScore : 0;
      const prevStars = typeof prev.stars === 'number' ? prev.stars : 0;
      const prevPlays = typeof prev.plays === 'number' ? prev.plays : 0;
      await updateDoc(ref, {
        title: title.slice(0, 80) || 'Game',
        bestScore: Math.max(prevBest, safeScore),
        stars: Math.max(prevStars, safeStars),
        plays: Math.min(1000000, prevPlays + 1),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
