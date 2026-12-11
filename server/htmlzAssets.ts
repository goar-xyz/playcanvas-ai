import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const HTMLZ_CACHE_DIR = path.resolve(ROOT_DIR, '.cache', 'htmlz-assets');
const MANIFEST_CACHE_FILE = path.resolve(HTMLZ_CACHE_DIR, 'component_graph.json');

fs.mkdirSync(HTMLZ_CACHE_DIR, { recursive: true });

export const HTMLZ_CDN_BASE = 'https://cdn.jsdelivr.net/gh/goar-xyz/htmlz-3d-assets@main';
export const HTMLZ_MANIFEST_URL = `${HTMLZ_CDN_BASE}/component_graph.json`;

export type HtmlzBranchId =
  | '01_Characters'
  | '02_Vehicles'
  | '03_Weapons'
  | '04_Environments_Buildings'
  | '05_Props_Creatures'
  | '06_Textures_Skyboxes'
  | '07_Systems';

export const HTMLZ_BRANCHES: Array<{ id: HtmlzBranchId; label: string; shortLabel: string }> = [
  { id: '01_Characters', label: 'Characters', shortLabel: 'Characters' },
  { id: '02_Vehicles', label: 'Vehicles', shortLabel: 'Vehicles' },
  { id: '03_Weapons', label: 'Weapons', shortLabel: 'Weapons' },
  { id: '04_Environments_Buildings', label: 'Environments & Buildings', shortLabel: 'Environments' },
  { id: '05_Props_Creatures', label: 'Props & Creatures', shortLabel: 'Props' },
  { id: '06_Textures_Skyboxes', label: 'Textures & Skyboxes', shortLabel: 'Textures & Sky' },
  { id: '07_Systems', label: 'PlayCanvas ESM Systems', shortLabel: 'ESM Systems' },
];

const BRANCH_LABEL_MAP = new Map<string, string>(HTMLZ_BRANCHES.map((b) => [b.id, b.label]));
const VALID_BRANCH_SET = new Set<string>(HTMLZ_BRANCHES.map((b) => b.id));
const SAFE_FILE_PATTERN = /^[a-zA-Z0-9_.-]+\.(glb|gltf|png|jpg|jpeg|webp|js|mjs|json)$/i;

export interface HtmlzAssetEntry {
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

export interface HtmlzGamePack {
  id: string;
  number: number;
  name: string;
  totalAssets: number;
  counts: Record<HtmlzBranchId, number>;
  heroAssetPath: string | null;
  skyboxPath: string | null;
  attachPaths: string[];
}

interface RawGraphNode {
  file?: string;
  game?: string;
  engine?: string;
  assetType?: string;
  format?: string;
  bounds?: { width?: number; height?: number; depth?: number };
  nodeNames?: string[];
  animations?: string[];
  materials?: string[];
  exports?: string[];
  path?: string;
  cdnUrl?: string;
}

interface ParsedManifest {
  fetchedAt: number;
  assets: HtmlzAssetEntry[];
  byPath: Map<string, HtmlzAssetEntry>;
  byId: Map<string, HtmlzAssetEntry>;
  packs: HtmlzGamePack[];
  packsById: Map<string, HtmlzGamePack>;
  glbCount: number;
  textureCount: number;
  systemCount: number;
}

let cachedManifest: ParsedManifest | null = null;
let loadPromise: Promise<ParsedManifest> | null = null;

function formatHumanName(raw: string): string {
  return raw
    .replace(/\.[^.]+$/, '')
    .replace(/^\d+_/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function parseGameNumber(gameId: string): number {
  const m = gameId.match(/^(\d+)_/);
  return m ? Number(m[1]) : 999;
}

function defaultTargetSizeForBranch(
  branch: HtmlzBranchId,
  bounds?: { width: number; height: number; depth: number }
): number {
  if (bounds) {
    const maxAxis = Math.max(bounds.width || 0, bounds.height || 0, bounds.depth || 0);
    if (Number.isFinite(maxAxis) && maxAxis >= 0.25 && maxAxis <= 140) {
      return Number(maxAxis.toFixed(2));
    }
  }
  switch (branch) {
    case '01_Characters':
      return 1.9;
    case '02_Vehicles':
      return 4.6;
    case '03_Weapons':
      return 1.1;
    case '04_Environments_Buildings':
      return 18.0;
    case '05_Props_Creatures':
      return 2.4;
    default:
      return 3.0;
  }
}

function parseRawGraph(rawJson: { branches?: Record<string, Record<string, RawGraphNode>> }, fetchedAt: number): ParsedManifest {
  const assets: HtmlzAssetEntry[] = [];
  const byPath = new Map<string, HtmlzAssetEntry>();
  const byId = new Map<string, HtmlzAssetEntry>();
  const packBuckets = new Map<string, HtmlzAssetEntry[]>();

  let glbCount = 0;
  let textureCount = 0;
  let systemCount = 0;

  const branches = rawJson?.branches || {};
  for (const [branchKey, items] of Object.entries(branches)) {
    if (!VALID_BRANCH_SET.has(branchKey) || !items || typeof items !== 'object') continue;
    const branch = branchKey as HtmlzBranchId;
    const branchLabel = BRANCH_LABEL_MAP.get(branch) || branch;

    for (const [nodeId, raw] of Object.entries(items)) {
      if (!raw || typeof raw !== 'object') continue;
      const rawPath = typeof raw.path === 'string' && raw.path.trim() ? raw.path.trim() : '';
      const rawFile = typeof raw.file === 'string' ? raw.file.trim() : '';

      let resolvedBranch: HtmlzBranchId = branch;
      let file = rawFile;
      if (rawPath.includes('/')) {
        const parts = rawPath.split('/');
        if (parts.length === 2 && VALID_BRANCH_SET.has(parts[0])) {
          resolvedBranch = parts[0] as HtmlzBranchId;
          file = parts[1];
        }
      } else if (rawFile.includes('/')) {
        const parts = rawFile.split('/');
        if (parts.length === 2 && VALID_BRANCH_SET.has(parts[0])) {
          resolvedBranch = parts[0] as HtmlzBranchId;
          file = parts[1];
        }
      }

      if (!file || !SAFE_FILE_PATTERN.test(file) || file.includes('..')) continue;

      const resolvedBranchLabel = BRANCH_LABEL_MAP.get(resolvedBranch) || resolvedBranch;
      const relPath = `${resolvedBranch}/${file}`;
      const game = typeof raw.game === 'string' && raw.game.trim() ? raw.game.trim() : '00_Shared';
      const gameLabel = formatHumanName(game);
      const ext = file.split('.').pop()?.toLowerCase() || '';

      let assetType: HtmlzAssetEntry['assetType'] = 'other';
      if (ext === 'glb' || ext === 'gltf' || raw.assetType === 'container') {
        assetType = 'container';
        glbCount++;
      } else if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp' || raw.assetType === 'texture') {
        assetType = 'texture';
        textureCount++;
      } else if (ext === 'js' || ext === 'mjs' || raw.assetType === 'script') {
        assetType = 'script';
        systemCount++;
      }

      const bounds =
        raw.bounds &&
        typeof raw.bounds.width === 'number' &&
        typeof raw.bounds.height === 'number' &&
        typeof raw.bounds.depth === 'number'
          ? {
              width: Number(raw.bounds.width.toFixed(2)),
              height: Number(raw.bounds.height.toFixed(2)),
              depth: Number(raw.bounds.depth.toFixed(2)),
            }
          : undefined;

      const entry: HtmlzAssetEntry = {
        id: `htmlz:${nodeId}`,
        branch: resolvedBranch,
        branchLabel: resolvedBranchLabel,
        file,
        name: formatHumanName(file),
        path: relPath,
        game,
        gameLabel,
        assetType,
        format: typeof raw.format === 'string' ? raw.format : ext,
        bounds,
        targetSize: defaultTargetSizeForBranch(resolvedBranch, bounds),
        animations: Array.isArray(raw.animations)
          ? raw.animations.filter((a): a is string => typeof a === 'string').slice(0, 12)
          : [],
        nodeCount: Array.isArray(raw.nodeNames) ? raw.nodeNames.length : 0,
        materialsCount: Array.isArray(raw.materials) ? raw.materials.length : 0,
        exports: Array.isArray(raw.exports)
          ? raw.exports.filter((e): e is string => typeof e === 'string').slice(0, 20)
          : [],
        cdnUrl: `${HTMLZ_CDN_BASE}/${relPath}`,
        proxyUrl: `/htmlz-assets/${relPath}`,
      };

      assets.push(entry);
      byPath.set(relPath, entry);
      byId.set(entry.id, entry);

      const list = packBuckets.get(game) || [];
      list.push(entry);
      packBuckets.set(game, list);
    }
  }

  const packs: HtmlzGamePack[] = [];
  const packsById = new Map<string, HtmlzGamePack>();

  for (const [packId, list] of packBuckets.entries()) {
    const counts: Record<HtmlzBranchId, number> = {
      '01_Characters': 0,
      '02_Vehicles': 0,
      '03_Weapons': 0,
      '04_Environments_Buildings': 0,
      '05_Props_Creatures': 0,
      '06_Textures_Skyboxes': 0,
      '07_Systems': 0,
    };
    for (const item of list) {
      counts[item.branch] = (counts[item.branch] || 0) + 1;
    }

    const pickByBranch = (b: HtmlzBranchId) => list.find((a) => a.branch === b);
    const skyPick =
      list.find((a) => a.branch === '06_Textures_Skyboxes' && /sky|equirect|sunset|night|day/i.test(a.file)) ||
      list.find((a) => a.branch === '06_Textures_Skyboxes') ||
      null;
    const heroPick =
      pickByBranch('02_Vehicles') ||
      pickByBranch('01_Characters') ||
      pickByBranch('03_Weapons') ||
      pickByBranch('04_Environments_Buildings') ||
      pickByBranch('05_Props_Creatures') ||
      null;

    // Curated attach list (up to 6 key assets representing this pack)
    const attachCandidates = [
      pickByBranch('01_Characters'),
      pickByBranch('02_Vehicles'),
      pickByBranch('03_Weapons'),
      pickByBranch('04_Environments_Buildings'),
      pickByBranch('05_Props_Creatures'),
      skyPick,
      pickByBranch('07_Systems'),
    ].filter((x): x is HtmlzAssetEntry => Boolean(x));

    const attachPaths = Array.from(new Set(attachCandidates.map((a) => a.proxyUrl))).slice(0, 6);

    const pack: HtmlzGamePack = {
      id: packId,
      number: parseGameNumber(packId),
      name: formatHumanName(packId),
      totalAssets: list.length,
      counts,
      heroAssetPath: heroPick?.proxyUrl || null,
      skyboxPath: skyPick?.proxyUrl || null,
      attachPaths,
    };
    packs.push(pack);
    packsById.set(pack.id, pack);
  }

  packs.sort((a, b) => a.number - b.number || a.name.localeCompare(b.name));

  return {
    fetchedAt,
    assets,
    byPath,
    byId,
    packs,
    packsById,
    glbCount,
    textureCount,
    systemCount,
  };
}

function tryLoadFromDiskSync(): ParsedManifest | null {
  if (!fs.existsSync(MANIFEST_CACHE_FILE)) return null;
  try {
    const stat = fs.statSync(MANIFEST_CACHE_FILE);
    const raw = JSON.parse(fs.readFileSync(MANIFEST_CACHE_FILE, 'utf8'));
    return parseRawGraph(raw, stat.mtimeMs);
  } catch {
    return null;
  }
}

export async function ensureHtmlzManifestLoaded(forceRefresh = false): Promise<ParsedManifest> {
  const MAX_AGE_MS = 6 * 60 * 60 * 1000;
  if (!forceRefresh && cachedManifest && Date.now() - cachedManifest.fetchedAt < MAX_AGE_MS) {
    return cachedManifest;
  }
  if (!forceRefresh && !cachedManifest) {
    const disk = tryLoadFromDiskSync();
    if (disk && disk.assets.length > 0) {
      cachedManifest = disk;
      if (Date.now() - disk.fetchedAt < MAX_AGE_MS) {
        return cachedManifest;
      }
    }
  }
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const res = await fetch(HTMLZ_MANIFEST_URL, {
        headers: { 'User-Agent': 'PlayCanvas-Studio/2.24' },
        signal: AbortSignal.timeout(18000),
      });
      if (!res.ok) {
        throw new Error(`HTMLZ manifest fetch HTTP ${res.status}`);
      }
      const text = await res.text();
      const parsedJson = JSON.parse(text);
      fs.writeFileSync(MANIFEST_CACHE_FILE, text, 'utf8');
      const parsed = parseRawGraph(parsedJson, Date.now());
      cachedManifest = parsed;
      return parsed;
    } catch (err) {
      if (cachedManifest) return cachedManifest;
      const disk = tryLoadFromDiskSync();
      if (disk) {
        cachedManifest = disk;
        return disk;
      }
      throw err;
    } finally {
      loadPromise = null;
    }
  })();

  return loadPromise;
}

export function prewarmHtmlzManifest(): void {
  void ensureHtmlzManifestLoaded().catch((err) => {
    console.warn('HTMLZ manifest background warm-up skipped:', err instanceof Error ? err.message : err);
  });
}

export function getHtmlzStats(): {
  loaded: boolean;
  totalAssets: number;
  totalPacks: number;
  glbCount: number;
  textureCount: number;
  systemCount: number;
} {
  if (!cachedManifest) {
    const disk = tryLoadFromDiskSync();
    if (disk) cachedManifest = disk;
  }
  if (!cachedManifest) {
    return { loaded: false, totalAssets: 0, totalPacks: 0, glbCount: 0, textureCount: 0, systemCount: 0 };
  }
  return {
    loaded: true,
    totalAssets: cachedManifest.assets.length,
    totalPacks: cachedManifest.packs.length,
    glbCount: cachedManifest.glbCount,
    textureCount: cachedManifest.textureCount,
    systemCount: cachedManifest.systemCount,
  };
}

export function normalizeHtmlzRelPath(rawPathOrUrl: string): string | null {
  const clean = rawPathOrUrl.trim().split('?')[0];
  let rel = '';
  if (clean.startsWith('/htmlz-assets/')) {
    rel = clean.slice('/htmlz-assets/'.length);
  } else if (clean.startsWith(`${HTMLZ_CDN_BASE}/`)) {
    rel = clean.slice(`${HTMLZ_CDN_BASE}/`.length);
  } else if (/^0[1-7]_[A-Za-z_]+\//.test(clean)) {
    rel = clean;
  } else {
    return null;
  }
  const parts = rel.split('/');
  if (parts.length !== 2) return null;
  const [branch, file] = parts;
  if (!VALID_BRANCH_SET.has(branch) || !SAFE_FILE_PATTERN.test(file) || file.includes('..')) {
    return null;
  }
  return `${branch}/${file}`;
}

export function isVerifiedHtmlzPath(rawPathOrUrl: string): boolean {
  const rel = normalizeHtmlzRelPath(rawPathOrUrl);
  if (!rel) return false;
  if (!cachedManifest) {
    const disk = tryLoadFromDiskSync();
    if (disk) cachedManifest = disk;
  }
  if (!cachedManifest) return false;
  return cachedManifest.byPath.has(rel);
}

export function getHtmlzAssetByPath(rawPathOrUrl: string): HtmlzAssetEntry | null {
  const rel = normalizeHtmlzRelPath(rawPathOrUrl);
  if (!rel) return null;
  if (!cachedManifest) {
    const disk = tryLoadFromDiskSync();
    if (disk) cachedManifest = disk;
  }
  return cachedManifest?.byPath.get(rel) || null;
}

export async function listHtmlzGamePacks(query = ''): Promise<HtmlzGamePack[]> {
  const manifest = await ensureHtmlzManifestLoaded();
  const q = query.trim().toLowerCase();
  if (!q) return manifest.packs;
  return manifest.packs.filter(
    (p) => p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)
  );
}

export async function searchHtmlzAssets(opts: {
  query?: string;
  branch?: string;
  game?: string;
  limit?: number;
  offset?: number;
}): Promise<{
  totalMatched: number;
  totalCatalog: number;
  totalPacks: number;
  items: HtmlzAssetEntry[];
}> {
  const manifest = await ensureHtmlzManifestLoaded();
  const q = (opts.query || '').trim().toLowerCase();
  const terms = q.split(/\s+/).filter(Boolean);
  const branchFilter = opts.branch && VALID_BRANCH_SET.has(opts.branch) ? opts.branch : '';
  const gameFilter = (opts.game || '').trim().toLowerCase();
  const limit = Math.min(200, Math.max(1, Number(opts.limit) || 48));
  const offset = Math.max(0, Number(opts.offset) || 0);

  const scored: Array<{ entry: HtmlzAssetEntry; score: number }> = [];

  for (const entry of manifest.assets) {
    if (branchFilter && entry.branch !== branchFilter) continue;
    if (
      gameFilter &&
      entry.game.toLowerCase() !== gameFilter &&
      !entry.gameLabel.toLowerCase().includes(gameFilter)
    ) {
      continue;
    }

    if (terms.length === 0) {
      scored.push({ entry, score: 1 });
      continue;
    }

    const hay = `${entry.name} ${entry.file} ${entry.game} ${entry.gameLabel} ${entry.branchLabel}`.toLowerCase();
    let score = 0;
    let matchedAll = true;
    for (const t of terms) {
      if (hay.includes(t)) {
        score += entry.file.toLowerCase().includes(t) ? 5 : 2;
      } else {
        matchedAll = false;
      }
    }
    if (matchedAll || score >= 4) {
      scored.push({ entry, score: matchedAll ? score + 10 : score });
    }
  }

  if (terms.length > 0) {
    scored.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name));
  }

  return {
    totalMatched: scored.length,
    totalCatalog: manifest.assets.length,
    totalPacks: manifest.packs.length,
    items: scored.slice(offset, offset + limit).map((s) => s.entry),
  };
}

export async function getHtmlzPackDetail(packId: string): Promise<{
  pack: HtmlzGamePack;
  assets: HtmlzAssetEntry[];
} | null> {
  const manifest = await ensureHtmlzManifestLoaded();
  const clean = packId.trim().toLowerCase();
  const pack =
    manifest.packsById.get(packId.trim()) ||
    manifest.packs.find(
      (p) => p.id.toLowerCase() === clean || p.name.toLowerCase() === clean || p.id.toLowerCase().includes(clean)
    );
  if (!pack) return null;
  const assets = manifest.assets.filter((a) => a.game === pack.id);
  return { pack, assets };
}

function mimeForExt(file: string): string {
  const lower = file.toLowerCase();
  if (lower.endsWith('.glb')) return 'model/gltf-binary';
  if (lower.endsWith('.gltf')) return 'model/gltf+json';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'application/javascript; charset=utf-8';
  if (lower.endsWith('.json')) return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}

function rewritePlayCanvasBareImports(jsSource: string): string {
  return jsSource.replace(
    /(from\s*|import\s*\(\s*)(['"])playcanvas\2/g,
    '$1$2/playcanvas-runtime/playcanvas.min.mjs$2'
  );
}

/**
 * Fetches & disk-caches any verified HTMLZ asset from jsDelivr for same-origin CORS-safe serving.
 * Automatically rewrites bare `'playcanvas'` ESM specifiers in `07_Systems/*.js` to `/playcanvas-runtime/playcanvas.min.mjs`.
 */
export async function fetchHtmlzAssetFile(
  branch: string,
  file: string
): Promise<{ buffer: Buffer; contentType: string; entry: HtmlzAssetEntry } | null> {
  if (!VALID_BRANCH_SET.has(branch) || !SAFE_FILE_PATTERN.test(file) || file.includes('..')) {
    return null;
  }
  const manifest = await ensureHtmlzManifestLoaded();
  const relPath = `${branch}/${file}`;
  const entry = manifest.byPath.get(relPath);
  if (!entry) return null;

  const branchCacheDir = path.resolve(HTMLZ_CACHE_DIR, branch);
  fs.mkdirSync(branchCacheDir, { recursive: true });
  const cacheFile = path.resolve(branchCacheDir, file);
  if (!cacheFile.startsWith(branchCacheDir + path.sep)) return null;

  const contentType = mimeForExt(file);

  if (fs.existsSync(cacheFile)) {
    const rawBuf = fs.readFileSync(cacheFile);
    if (branch === '07_Systems' && file.endsWith('.js')) {
      return {
        buffer: Buffer.from(rewritePlayCanvasBareImports(rawBuf.toString('utf8')), 'utf8'),
        contentType,
        entry,
      };
    }
    return { buffer: rawBuf, contentType, entry };
  }

  const upstream = await fetch(entry.cdnUrl, {
    headers: { 'User-Agent': 'PlayCanvas-Studio/2.24' },
    signal: AbortSignal.timeout(25000),
  });
  if (!upstream.ok) {
    throw new Error(`Upstream HTMLZ asset HTTP ${upstream.status} (${relPath})`);
  }

  const rawBuf = Buffer.from(await upstream.arrayBuffer());
  if (rawBuf.length > 35 * 1024 * 1024) {
    throw new Error('HTMLZ asset exceeds safe proxy size limit.');
  }

  fs.writeFileSync(cacheFile, rawBuf);

  if (branch === '07_Systems' && file.endsWith('.js')) {
    return {
      buffer: Buffer.from(rewritePlayCanvasBareImports(rawBuf.toString('utf8')), 'utf8'),
      contentType,
      entry,
    };
  }
  return { buffer: rawBuf, contentType, entry };
}

function extractJsExports(source: string): string[] {
  const found = new Set<string>();
  const patterns = [
    /export\s+(?:async\s+)?function\s+([A-Za-z0-9_$]+)/g,
    /export\s+class\s+([A-Za-z0-9_$]+)/g,
    /export\s+(?:const|let|var)\s+([A-Za-z0-9_$]+)/g,
  ];
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(source)) !== null) {
      if (m[1]) found.add(m[1]);
    }
  }
  return Array.from(found).slice(0, 24);
}

/**
 * Reads an HTMLZ PlayCanvas v2 ESM module from 07_Systems/ so the AI agent or Asset Vault inspector
 * can see its exact exported classes, functions, and constructor/script contracts.
 */
export async function readHtmlzSystemScript(pathOrFile: string): Promise<{
  ok: boolean;
  path?: string;
  proxyUrl?: string;
  game?: string;
  exports?: string[];
  code?: string;
  error?: string;
}> {
  const manifest = await ensureHtmlzManifestLoaded();
  const clean = pathOrFile.trim();
  let rel = normalizeHtmlzRelPath(clean);
  if (!rel && SAFE_FILE_PATTERN.test(clean) && clean.endsWith('.js')) {
    rel = `07_Systems/${clean}`;
  }
  if (!rel) {
    const q = clean.toLowerCase();
    const fuzzy = manifest.assets.find(
      (a) =>
        a.branch === '07_Systems' &&
        (a.file.toLowerCase() === q || a.file.toLowerCase().includes(q) || a.name.toLowerCase().includes(q))
    );
    if (fuzzy) rel = fuzzy.path;
  }

  if (!rel || !rel.startsWith('07_Systems/')) {
    return { ok: false, error: `HTMLZ ESM system script "${pathOrFile}" not found in 07_Systems/.` };
  }

  const [, file] = rel.split('/');
  try {
    const fetched = await fetchHtmlzAssetFile('07_Systems', file);
    if (!fetched) {
      return { ok: false, error: `HTMLZ ESM system script "${rel}" not found in manifest.` };
    }
    const text = fetched.buffer.toString('utf8');
    const exportsList = extractJsExports(text);
    return {
      ok: true,
      path: rel,
      proxyUrl: fetched.entry.proxyUrl,
      game: fetched.entry.gameLabel,
      exports: exportsList.length > 0 ? exportsList : fetched.entry.exports,
      code: text.slice(0, 14000),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to fetch HTMLZ system script.',
    };
  }
}
