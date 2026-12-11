/**
 * Payload-First Security TDD specification for GameWave Firestore Rules.
 * Verifies all 12 Dirty Dozen adversarial payloads expect PERMISSION_DENIED.
 */

export interface AdversarialCase {
  id: number;
  name: string;
  actorUid: string | null;
  emailVerified: boolean;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_SECURITY_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'PII Cross-Read on private user info',
    actorUid: 'user_b',
    emailVerified: true,
    operation: 'get',
    path: '/users/user_a/private/info',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'GamerTag Hijack overwrite attempt',
    actorUid: 'user_b',
    emailVerified: true,
    operation: 'update',
    path: '/gamerTags/ace_racer',
    payload: { tagLower: 'ace_racer', uid: 'user_b' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Orphan Public Profile without atomic GamerTag lock',
    actorUid: 'user_a',
    emailVerified: true,
    operation: 'create',
    path: '/users/user_a/public/profile',
    payload: { uid: 'user_a', gamerTag: 'unclaimed_tag', displayName: 'Ace' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow Field Injection on CommunityGame create',
    actorUid: 'user_a',
    emailVerified: true,
    operation: 'create',
    path: '/games/game_shadow_1',
    payload: { id: 'game_shadow_1', title: 'Shadow', isVerified: true, isFeatured: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Author UID / GamerTag spoofing on create',
    actorUid: 'user_a',
    emailVerified: true,
    operation: 'create',
    path: '/games/game_spoof_1',
    payload: { id: 'game_spoof_1', authorUid: 'user_b', authorTag: 'other_user' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Pre-inflated likesCount and playsCount on create',
    actorUid: 'user_a',
    emailVerified: true,
    operation: 'create',
    path: '/games/game_inflate_1',
    payload: { id: 'game_inflate_1', authorUid: 'user_a', likesCount: 5000, playsCount: 10000 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Unbacked likesCount jump without atomic like subdoc',
    actorUid: 'user_b',
    emailVerified: true,
    operation: 'update',
    path: '/games/game_pub_1',
    payload: { likesCount: 999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Value Poisoning on playsCount with string type',
    actorUid: 'user_b',
    emailVerified: true,
    operation: 'update',
    path: '/games/game_pub_1',
    payload: { playsCount: '999999' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Unscoped list query attempting to scrape private drafts',
    actorUid: 'user_b',
    emailVerified: true,
    operation: 'list',
    path: '/games',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Document ID Poisoning with invalid characters and >128 chars',
    actorUid: 'user_a',
    emailVerified: true,
    operation: 'create',
    path: `/games/${'x'.repeat(200)} bad id`,
    payload: { id: 'bad' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Oversized Pro HTML payload exceeding 180KB ceiling',
    actorUid: 'user_a',
    emailVerified: true,
    operation: 'create',
    path: '/games/game_huge_1',
    payload: { id: 'game_huge_1', mode: 'pro', proHtmlCode: 'a'.repeat(200000) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unverified email write bypass attempt',
    actorUid: 'user_unverified',
    emailVerified: false,
    operation: 'create',
    path: '/games/game_unverified_1',
    payload: { id: 'game_unverified_1', authorUid: 'user_unverified' },
    expected: 'PERMISSION_DENIED',
  },
];
