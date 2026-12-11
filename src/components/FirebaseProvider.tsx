import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../firebase';
import {
  claimGamerTagProfile,
  fetchPublicProfile,
  fetchUserLikedGameIds,
  publishCommunityGame,
  removeCommunityGame,
  signInWithGoogle,
  signOutAccount,
  subscribePublicCommunityGames,
  toggleCommunityGameLike,
  toggleStudioGameLike,
  updateGamerProfile,
} from '../store/socialService';
import type { BuiltGameDraft, CommunityGame, PublicGamerProfile } from '../types/social';

interface FirebaseContextValue {
  authReady: boolean;
  user: User | null;
  profile: PublicGamerProfile | null;
  profileLoading: boolean;
  needsGamerTag: boolean;
  communityGames: CommunityGame[];
  gamesLoading: boolean;
  likedIds: Set<string>;
  authError: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  claimTag: (input: {
    gamerTag: string;
    displayName: string;
    avatarId: string;
    bio: string;
  }) => Promise<PublicGamerProfile>;
  updateProfile: (input: {
    displayName: string;
    avatarId: string;
    bio: string;
  }) => Promise<void>;
  publishDraft: (draft: BuiltGameDraft) => Promise<CommunityGame>;
  deleteGame: (gameId: string) => Promise<void>;
  toggleLikeCommunity: (game: CommunityGame) => Promise<void>;
  toggleLikeStudio: (templateId: string, title: string) => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<PublicGamerProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [communityGames, setCommunityGames] = useState<CommunityGame[]>([]);
  const [gamesLoading, setGamesLoading] = useState(true);
  const [likedIds, setLikedIds] = useState<Set<string>>(() => new Set());
  const [authError, setAuthError] = useState<string | null>(null);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Load profile + user's liked game IDs whenever user changes
  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setProfile(null);
      setLikedIds(new Set());
      setProfileLoading(false);
      return;
    }

    setProfileLoading(true);
    Promise.all([
      fetchPublicProfile(user.uid).catch(() => null),
      fetchUserLikedGameIds(user.uid).catch(() => []),
    ]).then(([loadedProfile, likedList]) => {
      if (cancelled) return;
      setProfile(loadedProfile);
      setLikedIds(new Set(likedList));
      setProfileLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [user]);

  // Subscribe to public community games feed (bounded limit(80), isPublic == true)
  useEffect(() => {
    setGamesLoading(true);
    const unsub = subscribePublicCommunityGames(
      (games) => {
        setCommunityGames(games);
        setGamesLoading(false);
      },
      (err) => {
        console.error('Public feed subscription warning:', err.message);
        setGamesLoading(false);
      }
    );
    return unsub;
  }, []);

  const signIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (!/popup-closed-by-user|cancelled-popup-request/i.test(msg)) {
        setAuthError(msg);
      }
    }
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    await signOutAccount();
    setProfile(null);
    setLikedIds(new Set());
  }, []);

  const claimTag = useCallback(
    async (input: { gamerTag: string; displayName: string; avatarId: string; bio: string }) => {
      if (!user) throw new Error('Sign in with Google before claiming a gamer tag.');
      const created = await claimGamerTagProfile({
        user,
        gamerTag: input.gamerTag,
        displayName: input.displayName,
        avatarId: input.avatarId,
        bio: input.bio,
      });
      setProfile(created);
      return created;
    },
    [user]
  );

  const updateProfile = useCallback(
    async (input: { displayName: string; avatarId: string; bio: string }) => {
      if (!user || !profile) return;
      await updateGamerProfile(user.uid, {
        ...input,
        photoUrl: profile.photoUrl,
      });
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              displayName: input.displayName.trim().slice(0, 48) || prev.displayName,
              avatarId: input.avatarId,
              bio: input.bio.trim().slice(0, 160),
              updatedAtMs: Date.now(),
            }
          : prev
      );
    },
    [user, profile]
  );

  const publishDraft = useCallback(
    async (draft: BuiltGameDraft) => {
      if (!user || !profile) {
        throw new Error('Sign in and claim your @gamerTag before publishing.');
      }
      const created = await publishCommunityGame(draft, profile);
      setProfile((prev) =>
        prev ? { ...prev, gamesPublished: prev.gamesPublished + 1 } : prev
      );
      return created;
    },
    [user, profile]
  );

  const deleteGame = useCallback(
    async (gameId: string) => {
      if (!user) return;
      await removeCommunityGame(gameId, user.uid);
      setProfile((prev) =>
        prev ? { ...prev, gamesPublished: Math.max(0, prev.gamesPublished - 1) } : prev
      );
    },
    [user]
  );

  const toggleLikeCommunity = useCallback(
    async (game: CommunityGame) => {
      if (!user) {
        await signIn();
        return;
      }
      const currentlyLiked = likedIds.has(game.id);
      // Optimistic toggle
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (currentlyLiked) next.delete(game.id);
        else next.add(game.id);
        return next;
      });
      try {
        await toggleCommunityGameLike({ game, uid: user.uid, currentlyLiked });
      } catch (err) {
        // Revert optimistic update on failure
        setLikedIds((prev) => {
          const next = new Set(prev);
          if (currentlyLiked) next.add(game.id);
          else next.delete(game.id);
          return next;
        });
        throw err;
      }
    },
    [user, likedIds, signIn]
  );

  const toggleLikeStudio = useCallback(
    async (templateId: string, title: string) => {
      if (!user) return;
      const currentlyLiked = likedIds.has(templateId);
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (currentlyLiked) next.delete(templateId);
        else next.add(templateId);
        return next;
      });
      try {
        await toggleStudioGameLike({ templateId, title, uid: user.uid, currentlyLiked });
      } catch {
        setLikedIds((prev) => {
          const next = new Set(prev);
          if (currentlyLiked) next.add(templateId);
          else next.delete(templateId);
          return next;
        });
      }
    },
    [user, likedIds]
  );

  const value = useMemo<FirebaseContextValue>(
    () => ({
      authReady,
      user,
      profile,
      profileLoading,
      needsGamerTag: Boolean(authReady && user && !profileLoading && !profile),
      communityGames,
      gamesLoading,
      likedIds,
      authError,
      signIn,
      signOut,
      claimTag,
      updateProfile,
      publishDraft,
      deleteGame,
      toggleLikeCommunity,
      toggleLikeStudio,
      clearAuthError: () => setAuthError(null),
    }),
    [
      authReady,
      user,
      profile,
      profileLoading,
      communityGames,
      gamesLoading,
      likedIds,
      authError,
      signIn,
      signOut,
      claimTag,
      updateProfile,
      publishDraft,
      deleteGame,
      toggleLikeCommunity,
      toggleLikeStudio,
    ]
  );

  return <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>;
};

export function useFirebaseSocial(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) throw new Error('useFirebaseSocial must be used inside FirebaseProvider');
  return ctx;
}
