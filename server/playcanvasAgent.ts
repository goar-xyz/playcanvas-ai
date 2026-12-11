import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, type Content, type FunctionDeclaration } from '@google/genai';
import {
  BUNDLED_GLB_ASSETS,
  PLAYCANVAS_ENV_ATLASES,
  type BundledAssetEntry,
} from '../src/data/assetLibrary.ts';
import {
  ensureHtmlzManifestLoaded,
  getHtmlzAssetByPath,
  HTMLZ_CDN_BASE,
  isVerifiedHtmlzPath,
  listHtmlzGamePacks,
  readHtmlzSystemScript,
  searchHtmlzAssets,
} from './htmlzAssets.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.resolve(ROOT_DIR, 'public');
const PLAYCANVAS_API_REF_DIR = path.resolve(PUBLIC_DIR, 'playcanvas-api-ref');
const PLAYCANVAS_SKILLS_DIR = path.resolve(PUBLIC_DIR, 'playcanvas-skills');
const DOC_CACHE_DIR = path.resolve(ROOT_DIR, '.cache', 'open-assets');

fs.mkdirSync(DOC_CACHE_DIR, { recursive: true });

export type PlayCanvasApiProductId =
  | 'engine'
  | 'engine-manual'
  | 'web-components'
  | 'splat-transform'
  | 'editor'
  | 'pcui'
  | 'pcui-graph'
  | 'observer';

interface PlayCanvasApiProductSpec {
  id: PlayCanvasApiProductId;
  label: string;
  baseUrl: string;
}

const PLAYCANVAS_API_PRODUCTS: PlayCanvasApiProductSpec[] = [
  { id: 'engine', label: 'PlayCanvas Engine v2.24.3', baseUrl: 'https://api.playcanvas.com/engine/' },
  {
    id: 'engine-manual',
    label: 'PlayCanvas Engine User Manual',
    baseUrl: 'https://developer.playcanvas.com/user-manual/engine/',
  },
  {
    id: 'web-components',
    label: 'PlayCanvas Web Components',
    baseUrl: 'https://api.playcanvas.com/web-components/',
  },
  {
    id: 'splat-transform',
    label: 'PlayCanvas SplatTransform',
    baseUrl: 'https://api.playcanvas.com/splat-transform/',
  },
  { id: 'editor', label: 'PlayCanvas Editor API', baseUrl: 'https://api.playcanvas.com/editor/' },
  { id: 'pcui', label: 'PlayCanvas PCUI', baseUrl: 'https://api.playcanvas.com/pcui/' },
  {
    id: 'pcui-graph',
    label: 'PlayCanvas PCUI Graph',
    baseUrl: 'https://api.playcanvas.com/pcui-graph/',
  },
  { id: 'observer', label: 'PlayCanvas Observer', baseUrl: 'https://api.playcanvas.com/observer/' },
];

const PRODUCT_MAP = new Map<string, PlayCanvasApiProductSpec>(
  PLAYCANVAS_API_PRODUCTS.map((p) => [p.id, p])
);

const DOC_PATH_PATTERN = /^[a-zA-Z0-9_./-]+\.md$/;
const HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;

export interface PlayCanvasSymbolEntry {
  product: PlayCanvasApiProductId;
  productLabel: string;
  category: string;
  name: string;
  docPath: string;
  summary: string;
}

export interface PlayCanvasAgentBuildInput {
  prompt: string;
  audioMood: string;
  avatarPreset: string;
  imageStyle: string;
  selectedAssets: string[];
  selectedHdri: string;
  existingCode?: string;
  errorContext?: string;
}

export interface PlayCanvasAgentBuildResult {
  title: string;
  subtitle: string;
  dimension: '3D' | '2D';
  accentHex: string;
  artCue: string;
  jsCode: string;
  html: string;
  provider: string;
  docsConsulted: string[];
  assetsUsed: string[];
}

export interface ValidationReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

let cachedCatalog: PlayCanvasSymbolEntry[] | null = null;
let cachedEngineLlmsCompact: string | null = null;
let cachedManualLlmsCompact: string | null = null;

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function safeHex(val: unknown, fallback: string): string {
  if (typeof val === 'string' && HEX_PATTERN.test(val.trim())) {
    return val.trim().toUpperCase();
  }
  return fallback;
}

function parseLlmsManifest(
  spec: PlayCanvasApiProductSpec,
  rawText: string
): PlayCanvasSymbolEntry[] {
  const entries: PlayCanvasSymbolEntry[] = [];
  const seen = new Set<string>();
  let currentCategory = 'Overview';

  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('## ')) {
      currentCategory = line.slice(3).trim();
      continue;
    }
    const match = line.match(
      /^-\s+\[([^\]]+)\]\((https:\/\/(?:api|developer)\.playcanvas\.com\/[^)]+)\)(?::\s*(.*))?$/
    );
    if (!match) continue;
    const name = match[1].trim();
    const fullUrl = match[2].trim();
    const summary = (match[3] || '').trim();

    let docPath = '';
    if (fullUrl.startsWith(spec.baseUrl)) {
      docPath = fullUrl.slice(spec.baseUrl.length);
    } else if (
      spec.id === 'engine-manual' &&
      fullUrl.startsWith('https://developer.playcanvas.com/user-manual/')
    ) {
      docPath = fullUrl.slice('https://developer.playcanvas.com/user-manual/'.length);
    } else {
      continue;
    }

    if (!docPath.endsWith('.md')) continue;
    if (
      !DOC_PATH_PATTERN.test(docPath) ||
      docPath.includes('..') ||
      docPath.includes('//') ||
      docPath.startsWith('/')
    ) {
      continue;
    }

    const dedupe = `${spec.id}:${docPath}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);

    entries.push({
      product: spec.id,
      productLabel: spec.label,
      category: currentCategory,
      name,
      docPath,
      summary,
    });
  }

  return entries;
}

/**
 * Loads and parses all 7 playcanvas/api-reference llms.txt manifests + engine-manual.llms.txt from disk.
 */
export function getAllPlayCanvasLlmsSymbols(): PlayCanvasSymbolEntry[] {
  if (cachedCatalog && cachedCatalog.length > 0) return cachedCatalog;
  const all: PlayCanvasSymbolEntry[] = [];
  for (const spec of PLAYCANVAS_API_PRODUCTS) {
    const filePath = path.resolve(PLAYCANVAS_API_REF_DIR, `${spec.id}.llms.txt`);
    if (!filePath.startsWith(PLAYCANVAS_API_REF_DIR + path.sep) || !fs.existsSync(filePath)) {
      continue;
    }
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      all.push(...parseLlmsManifest(spec, raw));
    } catch {
      // Skip unreadable file
    }
  }
  cachedCatalog = all;
  return all;
}

export interface PlayCanvasSkillEntry {
  id: string;
  relPath: string;
  title: string;
}

let cachedSkills: PlayCanvasSkillEntry[] | null = null;

/**
 * Indexes all official PlayCanvas skill & prompt playbooks downloaded from
 * github.com/playcanvas/skills and github.com/playcanvas/prompts.
 */
export function getPlayCanvasSkillsCatalog(): PlayCanvasSkillEntry[] {
  if (cachedSkills) return cachedSkills;
  const entries: PlayCanvasSkillEntry[] = [];
  if (!fs.existsSync(PLAYCANVAS_SKILLS_DIR)) {
    cachedSkills = entries;
    return entries;
  }

  const walk = (dir: string, prefix = '') => {
    for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
      const nextRel = prefix ? `${prefix}/${dirent.name}` : dirent.name;
      const abs = path.resolve(dir, dirent.name);
      if (dirent.isDirectory()) {
        walk(abs, nextRel);
      } else if (dirent.isFile() && dirent.name.endsWith('.md')) {
        const id = nextRel
          .replace(/\/SKILL\.md$/i, '')
          .replace(/\/prompt\.md$/i, '')
          .replace(/\.md$/i, '');
        entries.push({
          id,
          relPath: nextRel,
          title: id.replace(/[/-]+/g, ' '),
        });
      }
    }
  };
  walk(PLAYCANVAS_SKILLS_DIR);
  cachedSkills = entries;
  return entries;
}

/**
 * Reads an official PlayCanvas engineering skill or reference prompt playbook from disk.
 */
export function readPlayCanvasSkill(skillNameRaw: string): {
  ok: boolean;
  skillName: string;
  markdown?: string;
  availableSkills?: string[];
  error?: string;
} {
  const query = cleanText(skillNameRaw, 96).toLowerCase();
  const catalog = getPlayCanvasSkillsCatalog();
  const match =
    catalog.find((s) => s.id.toLowerCase() === query) ||
    catalog.find((s) => s.id.toLowerCase().includes(query) || s.relPath.toLowerCase().includes(query));

  if (!match) {
    return {
      ok: false,
      skillName: query,
      availableSkills: catalog.map((c) => c.id),
      error: `Skill "${query}" not found. Pick one of: ${catalog.map((c) => c.id).join(', ')}`,
    };
  }

  const resolved = path.resolve(PLAYCANVAS_SKILLS_DIR, match.relPath);
  if (!resolved.startsWith(PLAYCANVAS_SKILLS_DIR + path.sep) || !fs.existsSync(resolved)) {
    return { ok: false, skillName: query, error: 'Skill file unavailable.' };
  }
  const markdown = fs.readFileSync(resolved, 'utf8');
  return {
    ok: true,
    skillName: match.id,
    markdown: markdown.slice(0, 6500),
  };
}

/**
 * Produces a compact, token-efficient representation of the full PlayCanvas Engine v2.24.3 llms.txt
 * and Engine User Manual llms.txt so the agent always sees the authoritative PlayCanvas v2 API map.
 */
function getCompactLlmsIndexForPrompt(): string {
  if (!cachedEngineLlmsCompact) {
    const symbols = getAllPlayCanvasLlmsSymbols();
    const byCategory = new Map<string, string[]>();
    for (const sym of symbols) {
      if (sym.product !== 'engine') continue;
      if (sym.category.toLowerCase().includes('legacy') || sym.category === 'Optional') continue;
      const list = byCategory.get(sym.category) || [];
      list.push(`${sym.name} (${sym.docPath})`);
      byCategory.set(sym.category, list);
    }

    const lines: string[] = [
      '=== OFFICIAL PLAYCANVAS ENGINE v2.24.3 llms.txt INDEX (engine.llms.txt) ===',
    ];
    for (const [cat, list] of byCategory.entries()) {
      lines.push(`[${cat}] ${list.join(', ')}`);
    }

    // Also include concise counts & highlights of the other 6 playcanvas/api-reference products
    const otherProducts: string[] = [];
    for (const spec of PLAYCANVAS_API_PRODUCTS) {
      if (spec.id === 'engine' || spec.id === 'engine-manual') continue;
      const count = symbols.filter((s) => s.product === spec.id).length;
      if (count > 0) {
        const sample = symbols
          .filter((s) => s.product === spec.id)
          .slice(0, 6)
          .map((s) => `${s.name} (${s.docPath})`)
          .join(', ');
        otherProducts.push(`- ${spec.id} (${count} symbols): ${sample}`);
      }
    }
    if (otherProducts.length > 0) {
      lines.push('');
      lines.push('=== COMPANION PLAYCANVAS API-REFERENCE llms.txt PRODUCTS ===');
      lines.push(...otherProducts);
    }

    cachedEngineLlmsCompact = lines.join('\n');
  }

  if (!cachedManualLlmsCompact) {
    const manualSymbols = getAllPlayCanvasLlmsSymbols().filter((s) => s.product === 'engine-manual');
    const lines: string[] = [
      '=== OFFICIAL PLAYCANVAS ENGINE USER MANUAL llms.txt (engine-manual.llms.txt) ===',
    ];
    for (const sym of manualSymbols.slice(0, 50)) {
      lines.push(`- [${sym.category}] ${sym.name} (${sym.docPath}): ${sym.summary.slice(0, 100)}`);
    }
    cachedManualLlmsCompact = lines.join('\n');
  }

  return `${cachedEngineLlmsCompact}\n\n${cachedManualLlmsCompact}`;
}

/**
 * Tool 1: Fetches & disk-caches the official Markdown documentation page for any PlayCanvas symbol
 * listed in the 7 api-reference llms.txt manifests or the Engine User Manual llms.txt.
 */
export async function readPlayCanvasApiDoc(
  productRaw: string,
  docPathRaw: string
): Promise<{ ok: boolean; product: string; docPath: string; sourceUrl?: string; markdown?: string; error?: string }> {
  const product = cleanText(productRaw, 32).toLowerCase();
  const spec = PRODUCT_MAP.get(product);
  if (!spec) {
    return {
      ok: false,
      product,
      docPath: docPathRaw,
      error: `Unknown product "${product}". Valid products: ${Array.from(PRODUCT_MAP.keys()).join(', ')}.`,
    };
  }

  let docPath = cleanText(docPathRaw, 180).replace(/^\/+/, '');
  // Allow short symbol names like "CameraComponent" by resolving against the llms.txt catalog
  if (!docPath.endsWith('.md')) {
    const match = getAllPlayCanvasLlmsSymbols().find(
      (s) =>
        s.product === spec.id &&
        (s.name.toLowerCase() === docPath.toLowerCase() ||
          s.docPath.toLowerCase().endsWith(`/${docPath.toLowerCase()}.md`))
    );
    if (match) {
      docPath = match.docPath;
    } else {
      docPath = `classes/${docPath}.md`;
    }
  }

  if (
    !DOC_PATH_PATTERN.test(docPath) ||
    docPath.includes('..') ||
    docPath.includes('//') ||
    docPath.includes('\\')
  ) {
    return { ok: false, product, docPath, error: 'Invalid documentation path format.' };
  }

  const sourceUrl =
    spec.id === 'engine-manual' && !docPath.startsWith('engine/')
      ? `https://developer.playcanvas.com/user-manual/${docPath}`
      : `${spec.baseUrl}${docPath}`;

  const safeKey = Buffer.from(`${spec.id}:${docPath}`).toString('base64url').slice(0, 128);
  const cacheFile = path.resolve(DOC_CACHE_DIR, `pcapi_${safeKey}.md`);

  try {
    if (cacheFile.startsWith(DOC_CACHE_DIR + path.sep) && fs.existsSync(cacheFile)) {
      const cached = fs.readFileSync(cacheFile, 'utf8');
      return {
        ok: true,
        product: spec.id,
        docPath,
        sourceUrl,
        markdown: cached.slice(0, 6500),
      };
    }

    const upstream = await fetch(sourceUrl, {
      headers: { 'User-Agent': 'GameWave-PlayCanvas-Agent/2.0' },
      signal: AbortSignal.timeout(12000),
    });
    if (!upstream.ok) {
      return {
        ok: false,
        product: spec.id,
        docPath,
        sourceUrl,
        error: `PlayCanvas doc HTTP ${upstream.status}`,
      };
    }

    const markdown = await upstream.text();
    if (Buffer.byteLength(markdown, 'utf8') <= 1.5 * 1024 * 1024) {
      if (cacheFile.startsWith(DOC_CACHE_DIR + path.sep)) {
        fs.writeFileSync(cacheFile, markdown, 'utf8');
      }
    }

    return {
      ok: true,
      product: spec.id,
      docPath,
      sourceUrl,
      markdown: markdown.slice(0, 6500),
    };
  } catch (err) {
    return {
      ok: false,
      product: spec.id,
      docPath,
      sourceUrl,
      error: err instanceof Error ? err.message : 'Unable to fetch PlayCanvas doc.',
    };
  }
}

/**
 * Tool 2: Searches all 97 bundled local 3D GLBs & 3D Gaussian Splats + 7 local PlayCanvas PBR Env-Atlases.
 */
export function searchBundledAssets(
  queryRaw: string,
  categoryRaw?: string
): {
  models: Array<{
    id: string;
    name: string;
    url: string;
    category: string;
    assetFormat: 'glb' | 'gsplat';
    targetSize: number;
    animated: boolean;
    description: string;
  }>;
  skies: Array<{ id: string; name: string; url: string; mood: string }>;
} {
  const query = cleanText(queryRaw, 80).toLowerCase();
  const category = cleanText(categoryRaw, 32).toLowerCase();
  const tokens = query
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const scored: Array<{ asset: BundledAssetEntry; score: number }> = [];
  for (const asset of BUNDLED_GLB_ASSETS) {
    if (category && category !== 'all' && asset.category.toLowerCase() !== category) {
      continue;
    }
    const hay = `${asset.id} ${asset.name} ${asset.category} ${asset.tags.join(' ')} ${asset.description}`.toLowerCase();
    let score = tokens.length === 0 ? 1 : 0;
    for (const tok of tokens) {
      if (asset.id.toLowerCase().includes(tok) || asset.name.toLowerCase().includes(tok)) {
        score += 4;
      } else if (asset.tags.some((t) => t.toLowerCase().includes(tok))) {
        score += 3;
      } else if (hay.includes(tok)) {
        score += 1;
      }
    }
    if (score > 0) {
      scored.push({ asset, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const picked =
    scored.length > 0
      ? scored.slice(0, 14).map((x) => x.asset)
      : BUNDLED_GLB_ASSETS.slice(0, 12);

  const skies = PLAYCANVAS_ENV_ATLASES.map((s) => ({
    id: s.id,
    name: s.name,
    url: s.url,
    mood: s.mood,
  }));

  return {
    models: picked.map((a) => ({
      id: a.id,
      name: a.name,
      url: a.url,
      category: a.category,
      assetFormat: a.assetFormat === 'gsplat' ? 'gsplat' : 'glb',
      targetSize: a.targetSize,
      animated: Boolean(a.animated),
      description: a.description,
    })),
    skies,
  };
}

/**
 * Tool 3: Statically parses & validates generated PlayCanvas Engine v2.24.3 game JS
 * (syntax-only compile via vm.Script — NEVER executes code) plus PlayCanvas v2 & local-asset checks.
 */
export function validatePlayCanvasGameCode(jsCode: string): ValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!jsCode || jsCode.trim().length < 80) {
    return {
      valid: false,
      errors: ['PlayCanvas game script is empty or too short.'],
      warnings: [],
    };
  }

  if (jsCode.length > 90000) {
    errors.push('PlayCanvas game script exceeds 90KB size limit.');
  }

  // 1. Syntax-only parse inside an async wrapper (never executes!)
  try {
    new vm.Script(`async function __playcanvas_game__(GW, pc, app) {\n${jsCode}\n}`);
  } catch (err) {
    errors.push(`JavaScript syntax error: ${err instanceof Error ? err.message : String(err)}`);
  }

  // 2. Security & sandbox isolation checks
  if (/window\.top|top\.location|parent\.document|document\.cookie/i.test(jsCode)) {
    errors.push('Forbidden parent-DOM or cookie access detected.');
  }
  if (/\blocalStorage\b|\bsessionStorage\b/.test(jsCode)) {
    errors.push('Do not access localStorage/sessionStorage inside sandboxed games.');
  }
  const externalUrls = jsCode.match(/https?:\/\/[^\s'"`)]+/gi) || [];
  for (const extUrl of externalUrls) {
    if (extUrl.startsWith(`${HTMLZ_CDN_BASE}/`)) {
      if (!isVerifiedHtmlzPath(extUrl)) {
        errors.push(`HTMLZ asset URL "${extUrl}" does not exist in component_graph.json. Call searchHtmlzAssets to get exact verified URLs.`);
      }
    } else {
      errors.push(`External URL "${extUrl}" is forbidden; use only local /models/, /splats/, /playcanvas-env/, or verified /htmlz-assets/ paths.`);
    }
  }

  // 3. PlayCanvas Engine v2.24.3 API correctness checks
  if (/addComponent\s*\(\s*['"]model['"]/.test(jsCode) || /\bpc\.ModelComponent\b/.test(jsCode)) {
    errors.push('Deprecated PlayCanvas v1 ModelComponent detected; use addComponent("render", ...) or GW.loadGlb(...).');
  }
  if (/scene\.fog\s*=\s*pc\.FOG_/.test(jsCode)) {
    errors.push('PlayCanvas v2 fog API error: set app.scene.fog.type = pc.FOG_EXP2 (and app.scene.fog.color / density), never assign app.scene.fog = pc.FOG_*.');
  }
  if (!/app\.on\s*\(\s*['"]update['"]/.test(jsCode) && !/requestAnimationFrame/.test(jsCode)) {
    warnings.push('No app.on("update", dt => ...) game loop detected.');
  }
  if (!/GW\.setHud\s*\(/.test(jsCode)) {
    warnings.push('Call GW.setHud({ score, label, value, gameOver, victory }) to update HUD and report scores.');
  }

  // 4. Verify every local /models/, /splats/, /playcanvas-env/, and /htmlz-assets/ path actually exists
  const localPathMatches = jsCode.match(/['"](\/(?:models|splats|playcanvas-env|htmlz-assets)\/[^'"]+)['"]/g) || [];
  const checkedPaths = new Set<string>();
  for (const rawMatch of localPathMatches) {
    const cleanRel = rawMatch.slice(1, -1).split('?')[0];
    if (checkedPaths.has(cleanRel)) continue;
    checkedPaths.add(cleanRel);
    if (cleanRel.startsWith('/htmlz-assets/')) {
      if (!isVerifiedHtmlzPath(cleanRel)) {
        errors.push(`HTMLZ asset path "${cleanRel}" does not exist in component_graph.json. Call searchHtmlzAssets to get exact verified paths.`);
      }
      continue;
    }
    const resolved = path.resolve(PUBLIC_DIR, cleanRel.replace(/^\/+/, ''));
    if (!resolved.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(resolved)) {
      errors.push(`Asset path "${cleanRel}" does not exist locally. Call searchBundledAssets to get exact verified URLs.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Extracts raw editable PlayCanvas JS source back out of a wrapped PlayCanvas Boot Shell HTML document
 * for iterative Remixing and Auto-Fix repair.
 */
export function extractPlayCanvasSourceFromHtml(html: string): string {
  if (!html) return '';
  const match = html.match(
    /<script\s+id=["']gw-playcanvas-source["']\s+type=["']application\/json["']>([\s\S]*?)<\/script>/i
  );
  if (match && match[1]) {
    try {
      const decoded = JSON.parse(match[1].replace(/<\\\/script/gi, '</script'));
      if (typeof decoded === 'string' && decoded.trim().length > 20) {
        return decoded;
      }
    } catch {
      // Fallback below
    }
  }
  return html.slice(0, 24000);
}

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Wraps validated PlayCanvas Engine v2.24.3 game JS into a self-contained local PlayCanvas Boot Shell.
 * Loads local /playcanvas-runtime/playcanvas.min.js (zero external CDNs, zero PlayCanvas API keys),
 * initializes Draco/Basis/Ammo.js WASM, builds a full PlayCanvas AppBase, provides GW helpers + mobile touch HUD,
 * and bridges score + runtime error reporting cleanly to the parent player.
 */
export function wrapPlayCanvasGameShell(
  jsCode: string,
  meta: {
    title: string;
    subtitle: string;
    accentHex: string;
    defaultSkyUrl?: string;
  }
): string {
  const safeTitle = escapeHtmlText(meta.title || 'PlayCanvas 3D Game');
  const safeSubtitle = escapeHtmlText(meta.subtitle || 'PlayCanvas Engine v2.24.3');
  const safeAccent = safeHex(meta.accentHex, '#FACC15');
  const defaultSky =
    meta.defaultSkyUrl && meta.defaultSkyUrl.startsWith('/playcanvas-env/')
      ? meta.defaultSkyUrl
      : '/playcanvas-env/product-studio-env-atlas.png';

  const safeEmbeddedSource = JSON.stringify(jsCode).replace(/<\/script/gi, '<\\/script');
  const safeExecutableScript = jsCode.replace(/<\/script/gi, '<\\/script');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
  <title>${safeTitle}</title>
  <script type="importmap">
  {
    "imports": {
      "playcanvas": "/playcanvas-runtime/playcanvas.min.mjs"
    }
  }
  </script>
  <style>
    * { box-sizing: border-box; user-select: none; -webkit-user-select: none; }
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #090B10; color: #F8FAFC; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
    #pc-canvas { position: fixed; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
    #gw-hud { position: fixed; top: 68px; left: 16px; right: 16px; display: flex; justify-content: space-between; align-items: flex-start; pointer-events: none; z-index: 10; }
    .gw-hud-card { background: rgba(13,16,23,0.78); border: 1px solid rgba(255,255,255,0.12); backdrop-filter: blur(8px); border-radius: 12px; padding: 8px 14px; }
    .gw-hud-label { font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; color: #94A3B8; }
    .gw-hud-val { font-size: 20px; font-weight: 800; font-variant-numeric: tabular-nums; color: #FFFFFF; line-height: 1.15; }
    .gw-hud-accent { color: ${safeAccent}; }
    #gw-toast { position: fixed; top: 132px; left: 50%; transform: translateX(-50%); background: rgba(13,16,23,0.86); border: 1px solid ${safeAccent}66; color: #F8FAFC; font-size: 13px; font-weight: 600; padding: 8px 16px; border-radius: 12px; pointer-events: none; z-index: 12; opacity: 0; transition: opacity 180ms ease; max-width: 86vw; text-align: center; }
    #gw-toast.show { opacity: 1; }
    #gw-overlay { position: fixed; inset: 0; z-index: 20; display: none; align-items: center; justify-content: center; background: rgba(9,11,16,0.72); backdrop-filter: blur(6px); padding: 20px; }
    #gw-overlay.open { display: flex; }
    .gw-modal { width: 100%; max-width: 380px; background: #141822; border: 1px solid rgba(255,255,255,0.14); border-radius: 20px; padding: 24px; text-align: center; box-shadow: 0 24px 60px rgba(0,0,0,0.55); }
    .gw-modal h2 { margin: 0 0 6px; font-size: 24px; font-weight: 800; }
    .gw-modal p { margin: 0 0 18px; font-size: 13px; color: #94A3B8; }
    .gw-modal-score { font-size: 38px; font-weight: 900; color: ${safeAccent}; font-variant-numeric: tabular-nums; margin-bottom: 18px; }
    .gw-btn { appearance: none; border: 0; background: ${safeAccent}; color: #0F1219; font-weight: 800; font-size: 14px; padding: 12px 24px; border-radius: 12px; cursor: pointer; width: 100%; }
    .gw-btn:active { transform: scale(0.98); }
    #gw-touch { position: fixed; inset: 0; pointer-events: none; z-index: 15; display: none; }
    #gw-touch.visible { display: block; }
    #gw-stick-zone { position: fixed; left: 18px; bottom: 22px; width: 126px; height: 126px; border-radius: 999px; background: rgba(255,255,255,0.08); border: 1.5px solid rgba(255,255,255,0.22); pointer-events: auto; touch-action: none; }
    #gw-stick-knob { position: absolute; left: 50%; top: 50%; width: 48px; height: 48px; margin: -24px 0 0 -24px; border-radius: 999px; background: rgba(250,204,21,0.75); border: 2px solid #fff; pointer-events: none; }
    .gw-touch-btns { position: fixed; right: 18px; bottom: 26px; display: flex; flex-direction: column; gap: 10px; pointer-events: auto; }
    .gw-tbtn { width: 68px; height: 54px; border-radius: 16px; border: 1.5px solid rgba(255,255,255,0.24); background: rgba(13,16,23,0.62); color: #fff; font-weight: 700; font-size: 12px; touch-action: none; }
    .gw-tbtn:active { background: ${safeAccent}; color: #090B10; }
    #gw-boot { position: fixed; inset: 0; z-index: 30; display: flex; flex-direction: column; align-items: center; justify-content: center; background: #090B10; transition: opacity 250ms ease; }
    #gw-boot.done { opacity: 0; pointer-events: none; }
  </style>
</head>
<body>
  <canvas id="pc-canvas"></canvas>

  <div id="gw-boot">
    <div style="font-size:18px;font-weight:800;letter-spacing:-0.02em;">${safeTitle}</div>
    <div style="font-size:12px;color:#94A3B8;margin-top:6px;">Booting PlayCanvas Engine v2.24.3...</div>
  </div>

  <div id="gw-hud">
    <div class="gw-hud-card">
      <div class="gw-hud-label">Score</div>
      <div id="gw-score-val" class="gw-hud-val">0</div>
    </div>
    <div class="gw-hud-card" id="gw-metric-box" style="text-align:right;">
      <div id="gw-metric-label" class="gw-hud-label">PlayCanvas 3D</div>
      <div id="gw-metric-val" class="gw-hud-val gw-hud-accent">Ready</div>
    </div>
  </div>

  <div id="gw-toast"></div>

  <div id="gw-overlay">
    <div class="gw-modal">
      <h2 id="gw-ov-title">Run Complete</h2>
      <p id="gw-ov-sub">${safeSubtitle}</p>
      <div id="gw-ov-score" class="gw-modal-score">0</div>
      <button id="gw-restart-btn" class="gw-btn" type="button">Play Again</button>
    </div>
  </div>

  <div id="gw-touch">
    <div id="gw-stick-zone"><div id="gw-stick-knob"></div></div>
    <div class="gw-touch-btns">
      <button id="gw-btn-action" class="gw-tbtn" type="button">ACTION</button>
      <button id="gw-btn-boost" class="gw-tbtn" type="button">BOOST</button>
    </div>
  </div>

  <script id="gw-playcanvas-source" type="application/json">${safeEmbeddedSource}</script>
  <script src="/playcanvas-runtime/playcanvas.min.js"></script>
  <script>
  (async function () {
    function reportError(err) {
      var msg = (err && (err.stack || err.message)) ? String(err.message || err) : String(err || 'Runtime error');
      try { window.parent.postMessage({ type: 'GAMEWAVE_ERROR', message: msg.slice(0, 800) }, '*'); } catch (_) {}
      var boot = document.getElementById('gw-boot');
      if (boot) {
        boot.classList.remove('done');
        boot.innerHTML = '<div style="max-width:440px;padding:20px;text-align:center;"><div style="font-size:16px;font-weight:800;color:#F87171;">PlayCanvas Runtime Error</div><div style="font-size:12px;color:#CBD5E1;margin-top:8px;word-break:break-word;">' + msg.replace(/</g, '&lt;') + '</div></div>';
      }
    }

    window.addEventListener('error', function (e) { reportError(e.error || e.message); });
    window.addEventListener('unhandledrejection', function (e) { reportError(e.reason); });

    if (typeof window.pc === 'undefined') {
      reportError('PlayCanvas runtime failed to load from /playcanvas-runtime/playcanvas.min.js');
      return;
    }

    var pc = window.pc;
    var canvas = document.getElementById('pc-canvas');

    // Configure local Draco, Basis, and Ammo.js WASM decoders (100% local, zero CDN)
    try {
      pc.WasmModule.setConfig('DracoDecoderModule', {
        glueUrl: '/draco/draco_wasm_wrapper.js',
        wasmUrl: '/draco/draco_decoder.wasm',
        fallbackUrl: '/draco/draco_decoder.js'
      });
      if (typeof pc.dracoInitialize === 'function') {
        pc.dracoInitialize({
          jsUrl: '/draco/draco_wasm_wrapper.js',
          wasmUrl: '/draco/draco_decoder.wasm',
          numWorkers: 2,
          lazyInit: true
        });
      }
      if (typeof pc.basisInitialize === 'function') {
        pc.basisInitialize({
          glueUrl: '/basis/basis_transcoder.js',
          wasmUrl: '/basis/basis_transcoder.wasm',
          fallbackUrl: '/basis/basis_transcoder.js',
          lazyInit: true
        });
      }
      pc.WasmModule.setConfig('Ammo', {
        glueUrl: '/ammo/ammo.wasm.js',
        wasmUrl: '/ammo/ammo.wasm.wasm',
        fallbackUrl: '/ammo/ammo.js'
      });
    } catch (_) {}

    var ammoReady = await new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve(false); } }, 4500);
      try {
        pc.WasmModule.getInstance('Ammo', function () {
          if (!done) { done = true; clearTimeout(timer); resolve(true); }
        });
      } catch (_) {
        if (!done) { done = true; clearTimeout(timer); resolve(false); }
      }
    });

    var device = await pc.createGraphicsDevice(canvas, {
      deviceTypes: [pc.DEVICETYPE_WEBGL2],
      antialias: true,
      powerPreference: 'high-performance'
    });
    device.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    var options = new pc.AppOptions();
    options.graphicsDevice = device;
    options.mouse = new pc.Mouse(canvas);
    options.touch = new pc.TouchDevice(canvas);
    options.keyboard = new pc.Keyboard(window);
    options.componentSystems = [
      pc.RenderComponentSystem,
      pc.CameraComponentSystem,
      pc.LightComponentSystem,
      pc.AnimComponentSystem,
      pc.GSplatComponentSystem,
      pc.ParticleSystemComponentSystem,
      pc.SoundComponentSystem,
      pc.AudioListenerComponentSystem,
      pc.ScriptComponentSystem,
      pc.ElementComponentSystem,
      pc.ScreenComponentSystem,
      pc.ButtonComponentSystem,
      pc.RigidBodyComponentSystem,
      pc.CollisionComponentSystem
    ].filter(Boolean);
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
      pc.AudioHandler,
      pc.FontHandler
    ].filter(Boolean);

    var app = new pc.AppBase(canvas);
    app.init(options);
    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    window.addEventListener('resize', function () { app.resizeCanvas(); });

    app.scene.exposure = 1.05;
    app.scene.skyboxIntensity = 0.82;
    app.scene.ambientLight = new pc.Color(0.22, 0.25, 0.32);

    var camera = new pc.Entity('MainCamera');
    camera.addComponent('camera', {
      clearColor: new pc.Color(0.05, 0.06, 0.09, 1),
      fov: 58,
      nearClip: 0.1,
      farClip: 420,
      toneMapping: pc.TONEMAP_ACES2
    });
    camera.setPosition(0, 5, 12);
    camera.lookAt(0, 1, 0);
    app.root.addChild(camera);

    var keyLight = new pc.Entity('KeyLight');
    keyLight.addComponent('light', {
      type: 'directional',
      color: new pc.Color(1.0, 0.96, 0.89),
      intensity: 1.35,
      castShadows: true,
      shadowBias: 0.25,
      normalOffsetBias: 0.06,
      shadowDistance: 95,
      shadowResolution: 2048,
      shadowType: pc.SHADOW_PCF3_32F
    });
    keyLight.setEulerAngles(48, 34, 0);
    app.root.addChild(keyLight);

    // Unified Keyboard + Pointer + Touch Input
    var keys = {};
    window.addEventListener('keydown', function (e) {
      keys[e.code] = true;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) !== -1) {
        e.preventDefault();
      }
      if (e.code === 'KeyR' && typeof restartHandler === 'function' && isGameOver) {
        triggerRestart();
      }
    });
    window.addEventListener('keyup', function (e) { keys[e.code] = false; });

    var touchState = { x: 0, y: 0, action: false, boost: false };
    var pointerState = { down: false, x: 0, y: 0, dx: 0, dy: 0 };
    canvas.addEventListener('pointerdown', function (e) {
      pointerState.down = true;
      pointerState.x = e.clientX / Math.max(1, window.innerWidth);
      pointerState.y = e.clientY / Math.max(1, window.innerHeight);
    });
    window.addEventListener('pointermove', function (e) {
      var nx = e.clientX / Math.max(1, window.innerWidth);
      var ny = e.clientY / Math.max(1, window.innerHeight);
      if (pointerState.down) {
        pointerState.dx += nx - pointerState.x;
        pointerState.dy += ny - pointerState.y;
      }
      pointerState.x = nx;
      pointerState.y = ny;
    });
    window.addEventListener('pointerup', function () { pointerState.down = false; });

    var isTouch = window.matchMedia && (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);
    var touchWrap = document.getElementById('gw-touch');
    if (isTouch && touchWrap) {
      touchWrap.classList.add('visible');
      var stickZone = document.getElementById('gw-stick-zone');
      var stickKnob = document.getElementById('gw-stick-knob');
      var stickId = null;
      var updateStick = function (clientX, clientY) {
        var r = stickZone.getBoundingClientRect();
        var cx = r.left + r.width / 2;
        var cy = r.top + r.height / 2;
        var maxR = r.width * 0.38;
        var dx = clientX - cx;
        var dy = clientY - cy;
        var dist = Math.hypot(dx, dy);
        if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
        touchState.x = dx / maxR;
        touchState.y = dy / maxR;
        stickKnob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
      };
      stickZone.addEventListener('pointerdown', function (e) { stickId = e.pointerId; stickZone.setPointerCapture(e.pointerId); updateStick(e.clientX, e.clientY); });
      stickZone.addEventListener('pointermove', function (e) { if (e.pointerId === stickId) updateStick(e.clientX, e.clientY); });
      var endStick = function (e) { if (e.pointerId === stickId) { stickId = null; touchState.x = 0; touchState.y = 0; stickKnob.style.transform = 'translate(0,0)'; } };
      stickZone.addEventListener('pointerup', endStick);
      stickZone.addEventListener('pointercancel', endStick);

      var btnAction = document.getElementById('gw-btn-action');
      var btnBoost = document.getElementById('gw-btn-boost');
      btnAction.addEventListener('pointerdown', function () { touchState.action = true; });
      btnAction.addEventListener('pointerup', function () { touchState.action = false; });
      btnAction.addEventListener('pointercancel', function () { touchState.action = false; });
      btnBoost.addEventListener('pointerdown', function () { touchState.boost = true; });
      btnBoost.addEventListener('pointerup', function () { touchState.boost = false; });
      btnBoost.addEventListener('pointercancel', function () { touchState.boost = false; });
    }

    var input = {
      keys: keys,
      isDown: function (code) { return Boolean(keys[code]); },
      get moveX() {
        var k = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
        return Math.max(-1, Math.min(1, k + touchState.x));
      },
      get moveY() {
        var k = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
        return Math.max(-1, Math.min(1, k - touchState.y));
      },
      get action() { return Boolean(keys['Space'] || keys['KeyE'] || touchState.action); },
      get boost() { return Boolean(keys['ShiftLeft'] || keys['ShiftRight'] || touchState.boost); },
      pointer: pointerState,
      consumePointerDelta: function () {
        var out = { dx: pointerState.dx, dy: pointerState.dy };
        pointerState.dx = 0;
        pointerState.dy = 0;
        return out;
      }
    };

    // Audio SFX Helper
    var audioCtx = null;
    function playTone(freq, duration, type, volume) {
      try {
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        if (!audioCtx) audioCtx = new Ctx();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        var osc = audioCtx.createOscillator();
        var gain = audioCtx.createGain();
        osc.type = type || 'triangle';
        osc.frequency.setValueAtTime(freq || 440, audioCtx.currentTime);
        gain.gain.setValueAtTime(volume || 0.12, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + (duration || 0.14));
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + (duration || 0.14));
      } catch (_) {}
    }

    // HUD & Score Bridge
    var lastScore = 0;
    var isGameOver = false;
    var restartHandler = null;
    var toastTimer = null;

    function triggerRestart() {
      isGameOver = false;
      document.getElementById('gw-overlay').classList.remove('open');
      try { window.parent.postMessage({ type: 'GAMEWAVE_SCORE', score: 0, gameOver: false, victory: false }, '*'); } catch (_) {}
      if (typeof restartHandler === 'function') {
        try { restartHandler(); } catch (err) { reportError(err); }
      } else {
        window.location.reload();
      }
    }
    document.getElementById('gw-restart-btn').addEventListener('click', triggerRestart);

    function setHud(opts) {
      if (!opts) return;
      if (typeof opts.score === 'number' && Number.isFinite(opts.score)) {
        lastScore = Math.max(0, Math.floor(opts.score));
        document.getElementById('gw-score-val').textContent = lastScore.toLocaleString();
      }
      if (typeof opts.label === 'string') {
        document.getElementById('gw-metric-label').textContent = opts.label;
      }
      if (opts.value !== undefined) {
        document.getElementById('gw-metric-val').textContent = String(opts.value);
      }
      if (typeof opts.message === 'string' && opts.message.trim()) {
        var toast = document.getElementById('gw-toast');
        toast.textContent = opts.message;
        toast.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { toast.classList.remove('show'); }, 2400);
      }
      if (opts.gameOver === true || opts.victory === true) {
        isGameOver = true;
        document.getElementById('gw-ov-title').textContent = opts.victory ? (opts.message || 'Victory!') : (opts.message || 'Game Over');
        document.getElementById('gw-ov-score').textContent = lastScore.toLocaleString();
        document.getElementById('gw-overlay').classList.add('open');
      } else if (opts.gameOver === false && opts.victory === false) {
        isGameOver = false;
        document.getElementById('gw-overlay').classList.remove('open');
      }
      try {
        window.parent.postMessage({
          type: 'GAMEWAVE_SCORE',
          score: lastScore,
          gameOver: Boolean(opts.gameOver),
          victory: Boolean(opts.victory)
        }, '*');
      } catch (_) {}
    }

    function createMaterial(opts) {
      var o = opts || {};
      var mat = new pc.StandardMaterial();
      mat.useMetalness = true;
      if (o.color) mat.diffuse = new pc.Color().fromString(o.color);
      mat.metalness = typeof o.metalness === 'number' ? o.metalness : 0.2;
      mat.gloss = typeof o.roughness === 'number' ? Math.max(0.05, Math.min(0.96, 1 - o.roughness)) : 0.55;
      if (o.emissive) {
        mat.emissive = new pc.Color().fromString(o.emissive);
        mat.emissiveIntensity = typeof o.emissiveIntensity === 'number' ? o.emissiveIntensity : 1.0;
      }
      if (typeof o.opacity === 'number' && o.opacity < 1) {
        mat.opacity = o.opacity;
        mat.blendType = pc.BLEND_NORMAL;
      }
      mat.update();
      return mat;
    }

    var containerCache = {};
    function loadGlb(url, opts) {
      var o = opts || {};
      var targetSize = typeof o.targetSize === 'number' ? o.targetSize : 2.5;
      var root = new pc.Entity(o.name || 'GlbEntity');

      function makeFallbackBox() {
        var box = new pc.Entity('FallbackMesh');
        box.addComponent('render', { type: 'box' });
        box.setLocalScale(targetSize * 0.6, targetSize * 0.6, targetSize * 0.6);
        box.setLocalPosition(0, targetSize * 0.3, 0);
        var m = createMaterial({ color: o.tintHex || '${safeAccent}', roughness: 0.35, metalness: 0.4 });
        if (box.render) box.render.meshInstances.forEach(function (mi) { mi.material = m; });
        root.addChild(box);
        return root;
      }

      var isAllowedGlbUrl =
        typeof url === 'string' &&
        (url.startsWith('/') || url.startsWith('${HTMLZ_CDN_BASE}/'));
      if (!isAllowedGlbUrl) {
        return Promise.resolve(makeFallbackBox());
      }

      if (!containerCache[url]) {
        containerCache[url] = new Promise(function (resolve, reject) {
          app.assets.loadFromUrl(url, 'container', function (err, asset) {
            if (err || !asset || !asset.resource) reject(err || new Error('Failed to load ' + url));
            else resolve(asset);
          });
        });
      }

      return containerCache[url].then(function (asset) {
        var model = asset.resource.instantiateRenderEntity({
          castShadows: o.castShadows !== false,
          receiveShadows: o.receiveShadows !== false
        });
        root.addChild(model);

        // Normalize bounding box to targetSize & ground bottom to y = 0
        var box = new pc.BoundingBox();
        var renders = model.findComponents('render');
        var hasBox = false;
        for (var i = 0; i < renders.length; i++) {
          var mis = renders[i].meshInstances || [];
          for (var j = 0; j < mis.length; j++) {
            if (!hasBox) { box.copy(mis[j].aabb); hasBox = true; }
            else { box.add(mis[j].aabb); }
          }
        }
        if (hasBox) {
          var maxAxis = Math.max(box.halfExtents.x * 2, box.halfExtents.y * 2, box.halfExtents.z * 2, 0.01);
          var scale = targetSize / maxAxis;
          model.setLocalScale(scale, scale, scale);
          var minY = box.center.y - box.halfExtents.y;
          model.setLocalPosition(-box.center.x * scale, -minY * scale, -box.center.z * scale);
        }

        if (o.autoPlayAnim !== false && asset.resource.animations && asset.resource.animations.length > 0) {
          try {
            model.addComponent('anim', { activate: true, speed: 1 });
            model.anim.assignAnimation('Default', asset.resource.animations[0].resource);
          } catch (_) {}
        }

        if (o.tintHex) {
          var tint = new pc.Color().fromString(o.tintHex);
          for (var r = 0; r < renders.length; r++) {
            var list = renders[r].meshInstances || [];
            for (var k = 0; k < list.length; k++) {
              var mat = list[k].material;
              if (mat && mat.diffuse && !mat.diffuseMap) {
                mat.diffuse.lerp(mat.diffuse, tint, 0.2);
                mat.update();
              }
            }
          }
        }
        return root;
      }).catch(function () {
        return makeFallbackBox();
      });
    }

    function loadSplat(url, opts) {
      var o = opts || {};
      var ent = new pc.Entity(o.name || 'GSplatEntity');
      if (!url || !url.startsWith('/')) return Promise.resolve(ent);
      return new Promise(function (resolve) {
        app.assets.loadFromUrl(url, 'gsplat', function (err, asset) {
          if (!err && asset) {
            ent.addComponent('gsplat', { asset: asset });
            var s = typeof o.scale === 'number' ? o.scale : 1;
            ent.setLocalScale(s, s, s);
            if (o.position) ent.setLocalPosition(o.position[0], o.position[1], o.position[2]);
            if (o.rotation) ent.setLocalEulerAngles(o.rotation[0], o.rotation[1], o.rotation[2]);
          }
          resolve(ent);
        });
      });
    }

    function loadEnvAtlas(url, opts) {
      var o = opts || {};
      return new Promise(function (resolve) {
        var asset = new pc.Asset('env-' + Date.now(), 'texture', { url: url }, {
          type: pc.TEXTURETYPE_RGBP,
          mipmaps: false
        });
        asset.once('load', function () {
          app.scene.envAtlas = asset.resource;
          if (o.showSkybox !== false) {
            app.scene.skybox = null;
            app.scene.sky.type = pc.SKYTYPE_INFINITE;
            app.scene.skyboxMip = 0;
          }
          app.scene.skyboxIntensity = typeof o.skyboxIntensity === 'number' ? o.skyboxIntensity : 1.15;
          app.scene.exposure = typeof o.exposure === 'number' ? o.exposure : 1.2;
          resolve(asset.resource);
        });
        asset.once('error', function () { resolve(null); });
        app.assets.add(asset);
        app.assets.load(asset);
      });
    }

    var texCache = {};
    function loadTexture(url, srgb) {
      var isAllowed =
        typeof url === 'string' &&
        (url.startsWith('/') || url.startsWith('${HTMLZ_CDN_BASE}/'));
      if (!isAllowed) return Promise.resolve(null);
      var key = url + '|' + (srgb !== false);
      if (texCache[key]) return texCache[key];
      texCache[key] = new Promise(function (resolve) {
        var asset = new pc.Asset('tex-' + Date.now() + Math.random(), 'texture', { url: url }, { srgb: srgb !== false });
        asset.once('load', function () {
          var t = asset.resource;
          t.addressU = pc.ADDRESS_REPEAT;
          t.addressV = pc.ADDRESS_REPEAT;
          t.anisotropy = 4;
          resolve(t);
        });
        asset.once('error', function () { resolve(null); });
        app.assets.add(asset);
        app.assets.load(asset);
      });
      return texCache[key];
    }

    var customSkyDome = null;
    function setSkyImage(url) {
      return loadTexture(url, true).then(function (tex) {
        if (!tex) return null;
        tex.addressU = pc.ADDRESS_CLAMP_TO_EDGE;
        tex.addressV = pc.ADDRESS_CLAMP_TO_EDGE;
        if (customSkyDome) { try { customSkyDome.destroy(); } catch (_) {} }
        var dome = new pc.Entity('HtmlzSkyDome');
        dome.addComponent('render', { type: 'sphere', castShadows: false, receiveShadows: false });
        dome.setLocalScale(-320, 320, 320);
        var mat = new pc.StandardMaterial();
        mat.diffuse.set(0, 0, 0);
        mat.emissive.set(1, 1, 1);
        mat.emissiveMap = tex;
        mat.emissiveIntensity = 1.05;
        mat.useLighting = false;
        mat.useFog = false;
        mat.cull = pc.CULLFACE_NONE;
        mat.depthWrite = false;
        mat.update();
        if (dome.render) dome.render.meshInstances.forEach(function (mi) { mi.material = mat; });
        app.root.addChild(dome);
        customSkyDome = dome;
        return dome;
      });
    }

    function importHtmlzSystem(pathOrUrl) {
      if (typeof pathOrUrl !== 'string' || !pathOrUrl.trim()) return Promise.resolve(null);
      var clean = pathOrUrl.trim();
      var resolved = clean;
      if (clean.startsWith('07_Systems/')) resolved = '/htmlz-assets/' + clean;
      else if (!clean.startsWith('/') && !clean.startsWith('http')) resolved = '/htmlz-assets/07_Systems/' + clean;
      else if (clean.startsWith('${HTMLZ_CDN_BASE}/')) {
        resolved = '/htmlz-assets/' + clean.slice('${HTMLZ_CDN_BASE}/'.length);
      }
      if (!resolved.startsWith('/htmlz-assets/07_Systems/')) return Promise.resolve(null);
      return import(resolved).catch(function (err) {
        console.warn('HTMLZ ESM system skipped:', resolved, err && err.message ? err.message : err);
        return null;
      });
    }

    app.scene.ambientLight = new pc.Color(0.28, 0.34, 0.45);
    if (keyLight && keyLight.light) keyLight.light.intensity = 2.1;
    app.start();
    void loadEnvAtlas('${defaultSky}', { showSkybox: true, skyboxIntensity: 1.12, exposure: 1.2 });

    var GW = {
      pc: pc,
      app: app,
      canvas: canvas,
      camera: camera,
      keyLight: keyLight,
      ammoReady: ammoReady,
      input: input,
      loadGlb: loadGlb,
      loadSplat: loadSplat,
      loadEnvAtlas: loadEnvAtlas,
      loadTexture: loadTexture,
      setSkyImage: setSkyImage,
      importHtmlzSystem: importHtmlzSystem,
      createMaterial: createMaterial,
      setHud: setHud,
      playTone: playTone,
      onRestart: function (fn) { restartHandler = fn; }
    };
    window.GW = GW;

    try {
      var boot = document.getElementById('gw-boot');
      if (boot) boot.classList.add('done');

      // === AGENT-GENERATED PLAYCANVAS ENGINE v2.24.3 GAME ===
      await (async function (GW, pc, app) {
${safeExecutableScript}
      })(GW, pc, app);
    } catch (err) {
      reportError(err);
    }
  })();
  </script>
</body>
</html>`;
}

const AGENT_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'readPlayCanvasApiDoc',
    description:
      'Fetch the official PlayCanvas Markdown API documentation page from playcanvas/api-reference (all 7 products: engine, web-components, splat-transform, editor, pcui, pcui-graph, observer) or engine-manual. Always inspect the PlayCanvas v2.24.3 classes you plan to use before writing code.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        product: {
          type: Type.STRING,
          description:
            'One of: engine, engine-manual, web-components, splat-transform, editor, pcui, pcui-graph, observer',
        },
        docPath: {
          type: Type.STRING,
          description:
            'Exact Markdown path from llms.txt (e.g. "classes/CameraComponent.md", "classes/RigidBodyComponent.md", "classes/GSplatComponent.md", "classes/StandardMaterial.md")',
        },
      },
      required: ['product', 'docPath'],
    },
  },
  {
    name: 'searchBundledAssets',
    description:
      'Search the 97 local bundled 3D GLB models, 3D Gaussian Splats (.compressed.ply), and 7 PlayCanvas PBR Env-Atlas skies available locally on the server. Always call this to obtain verified /models/*.glb, /splats/*.ply, and /playcanvas-env/*.png URLs.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Search keywords such as "car", "soldier", "island", "fps", "dragon", "basketball", "splat", "robot", "city"',
        },
        category: {
          type: Type.STRING,
          description: 'Optional category: all, vehicles, characters, wildlife, scifi, sports, architecture, lighting, props, splats',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'readPlayCanvasSkill',
    description:
      'Read an official PlayCanvas engineering playbook from github.com/playcanvas/skills or playcanvas/prompts (e.g. "apply-conventions", "light-scene", "calibrate-model", "assemble-scene", "build-app", "configure-animation", "add-effects", "reuse-scripts", "prompts/blaster-range", "prompts/freerun-08").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        skillName: {
          type: Type.STRING,
          description: 'Skill or prompt ID (e.g. "light-scene", "apply-conventions", "assemble-scene", "prompts/blaster-range")',
        },
      },
      required: ['skillName'],
    },
  },
  {
    name: 'searchHtmlzAssets',
    description:
      'Search all 1,920 standalone PlayCanvas v2+ assets in the HTMLZ 3D Asset Library (goar-xyz/htmlz-3d-assets) across 7 folders (01_Characters, 02_Vehicles, 03_Weapons, 04_Environments_Buildings, 05_Props_Creatures, 06_Textures_Skyboxes, 07_Systems) and 58 themed game packs. Returns exact verified /htmlz-assets/... URLs, physical bounds (width/height/depth), animations, and ESM exports.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Keywords like "rifle", "katana", "podracer", "seaplane", "convertible", "cyberpunk", "soldier", "skateboard", "sky", "audio"',
        },
        branch: {
          type: Type.STRING,
          description: 'Optional folder filter: 01_Characters, 02_Vehicles, 03_Weapons, 04_Environments_Buildings, 05_Props_Creatures, 06_Textures_Skyboxes, 07_Systems',
        },
        game: {
          type: Type.STRING,
          description: 'Optional game pack filter (e.g. "01_Tactical_FPS_Warehouse", "23_Shinobi_Duel", "54_Cyberpunk_Drive", "11_Ocean_Drive")',
        },
        limit: {
          type: Type.NUMBER,
          description: 'Max results to return (default 18, max 40)',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'listHtmlzGamePacks',
    description:
      'List all 58 themed game packs in the HTMLZ 3D Asset Library (with counts of Characters, Vehicles, Weapons, Environments, Props, Textures/Skyboxes, and ESM Systems plus curated hero URLs).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Optional search filter for pack names (leave empty to list all 58 packs)',
        },
      },
    },
  },
  {
    name: 'readHtmlzSystemScript',
    description:
      'Read the PlayCanvas v2 ESM JavaScript source code and exported functions/classes of any module in 07_Systems/ from the HTMLZ 3D Asset Library before importing it with await GW.importHtmlzSystem(proxyUrl).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        scriptPath: {
          type: Type.STRING,
          description: 'Exact script path or filename (e.g. "07_Systems/tactical_fps_audio_sfx.js" or "/htmlz-assets/07_Systems/cyberpunk_drive_engine_audio.js")',
        },
      },
      required: ['scriptPath'],
    },
  },
  {
    name: 'validatePlayCanvasGameCode',
    description:
      'Statically parse and validate your PlayCanvas Engine v2.24.3 JavaScript code for syntax errors, PlayCanvas v1 mistakes, security violations, and missing local or HTMLZ asset paths BEFORE returning your final JSON response.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        jsCode: {
          type: Type.STRING,
          description: 'The complete PlayCanvas Engine v2.24.3 game JS body to validate',
        },
      },
      required: ['jsCode'],
    },
  },
];

function buildPlayCanvasAgentSystemPrompt(): string {
  const llmsIndex = getCompactLlmsIndexForPrompt();
  const skillIds = getPlayCanvasSkillsCatalog().map((s) => s.id);

  return [
    'You are the Principal PlayCanvas Engine v2.24.3 3D Game Engineer for PlayCanvas.',
    'You build real, playable, vivid, high-craft 3D PlayCanvas Engine v2.24.3 games using the official PlayCanvas llms.txt API manifests, official PlayCanvas skills (playcanvas/skills & playcanvas/prompts), @playcanvas/web-components, our 97 local bundled PlayCanvas Studio assets, AND the 1,920-asset HTMLZ 3D Asset Library (58 themed game packs of rigged GLBs, weapons, vehicles, environments, props, PBR textures/skyboxes, and PlayCanvas v2 ESM 07_Systems modules).',
    '',
    `OFFICIAL PLAYCANVAS SKILLS AVAILABLE VIA readPlayCanvasSkill (${skillIds.length}): ${skillIds.join(', ')}`,
    '',
    'WORKFLOW (MANDATORY):',
    '1. Inspect the PlayCanvas llms.txt index below and call `readPlayCanvasApiDoc` on 1-2 key classes AND optionally `readPlayCanvasSkill` (e.g. "light-scene", "apply-conventions", "assemble-scene") to verify exact PlayCanvas v2.24.3 APIs and lighting conventions.',
    '2. Call `searchHtmlzAssets` (and/or `listHtmlzGamePacks` + `searchBundledAssets`) to find verified real GLB characters, vehicles, weapons, environments, props, skyboxes, and `07_Systems/` ESM modules that fit the prompt. Prefer real GLB assets over raw primitive boxes!',
    '3. If you want to reuse a `07_Systems/*.js` PlayCanvas v2 ESM audio/camera/gameplay module, call `readHtmlzSystemScript` FIRST to verify its exact exported function/class names, then load it at runtime with `const mod = await GW.importHtmlzSystem("/htmlz-assets/07_Systems/...")`.',
    '4. Write clean, fun, immediately playable PlayCanvas Engine v2.24.3 JavaScript code for the game body (executed inside `async function(GW, pc, app) { ... }`).',
    '5. Call `validatePlayCanvasGameCode` with your complete `jsCode`. If `valid` is false, fix every error before finishing.',
    '6. Output ONLY a single raw JSON object (no markdown commentary outside the JSON) with these exact keys:',
    '{',
    '  "title": "Short punchy 2-4 word game title",',
    '  "subtitle": "Crisp 1-sentence arcade hook (max 140 chars)",',
    '  "dimension": "3D",',
    '  "accentHex": "#FACC15",',
    '  "artCue": "Vivid 3D cover artwork description matching the exact in-game models and environment (max 180 chars)",',
    '  "jsCode": "// Complete validated PlayCanvas Engine v2.24.3 async body using GW, pc, and app"',
    '}',
    '',
    'PLAYCANVAS v2.24.3 RUNTIME CONTRACT (already initialized before your jsCode runs):',
    '- `pc`: Full PlayCanvas Engine v2.24.3 namespace (`pc.Entity`, `pc.Vec3`, `pc.Color`, `pc.StandardMaterial`, `pc.FOG_EXP2`, `pc.TONEMAP_ACES2`, `pc.BODYTYPE_DYNAMIC`, `pc.BODYTYPE_STATIC`, etc.).',
    '- `app`: Running `pc.AppBase` (WebGL2, Draco, Basis, Ammo.js WASM physics, all ComponentSystems & ResourceHandlers registered).',
    '- `GW.camera`: Main `pc.Entity` with `camera` component (ACES2 tonemapping enabled). Reposition and `lookAt(...)` freely.',
    '- `GW.keyLight`: Main shadow-casting directional `pc.Entity` light (intensity 2.1).',
    '- `GW.ammoReady`: Boolean indicating Ammo.js WASM rigid-body physics is ready.',
    '- `await GW.loadGlb(url, { targetSize, name, castShadows, receiveShadows, autoPlayAnim })`: Loads any verified `/htmlz-assets/...` OR `/models/...` GLB, normalizes longest axis to `targetSize` meters, grounds bottom to y=0, and returns a `pc.Entity` (call `app.root.addChild(ent)`!). Do NOT pass dark tintHex on textured hero models.',
    '- `await GW.loadTexture(url, srgb)`: Loads any verified `/htmlz-assets/06_Textures_Skyboxes/*.png` as a tiling `pc.Texture` for PBR materials (`mat.diffuseMap = tex; mat.diffuseMapTiling.set(8, 8); mat.update()`).',
    '- `await GW.setSkyImage(url)`: Applies any verified `/htmlz-assets/06_Textures_Skyboxes/*.png` sky image as a crisp 360° sky dome.',
    '- `await GW.importHtmlzSystem(proxyUrl)`: Dynamically imports any verified `/htmlz-assets/07_Systems/*.js` PlayCanvas v2 ESM module (returns the ES module namespace or `null` if unavailable).',
    '- `await GW.loadSplat(url, { scale, position, rotation })`: Loads a verified local `/splats/...` 3D Gaussian Splat and returns a `pc.Entity`.',
    '- `await GW.loadEnvAtlas(url, { skyboxIntensity, exposure, showSkybox })`: Loads a local `/playcanvas-env/*.png` PBR sky & renders the real 360° skybox (`showSkybox: true` by default).',
    '- `GW.createMaterial({ color, metalness, roughness, emissive, emissiveIntensity, opacity })`: Returns an updated `pc.StandardMaterial`.',
    '- `GW.setHud({ score, label, value, message, gameOver, victory })`: Updates live HUD, shows transient messages, shows Game Over / Victory modal, and reports score to leaderboards.',
    '- `GW.onRestart(fn)`: Registers your clean reset callback for the Play Again button and R key.',
    '- `GW.input`: Unified keyboard + mouse + mobile touch (`GW.input.moveX` [-1..1], `GW.input.moveY` [-1..1], `GW.input.action` [Space/E/Touch], `GW.input.boost` [Shift/Touch], `GW.input.isDown("KeyW")`, `GW.input.pointer`, `GW.input.consumePointerDelta()`).',
    '- `GW.playTone(freq, duration, type, volume)`: Lightweight Web Audio SFX.',
    '',
    'CRITICAL PLAYCANVAS OFFICIAL SKILLS RULES (apply-conventions + light-scene + calibrate-model):',
    '- Right-handed +Y up, metres. `entity.forward` and cameras face -Z. Aim directional/spot lights with `setEulerAngles` (never `lookAt`).',
    '- NEVER leave a scene dark or flat! Keep `app.scene.ambientLight` >= `(0.25, 0.30, 0.38)`, load a matching `/playcanvas-env/*.png` or HTMLZ skybox, `exposure: 1.18–1.28`, `skyboxIntensity: 1.1`, and avoid heavy black fog.',
    '- NEVER use PlayCanvas v1 `addComponent("model", ...)` — ALWAYS use `addComponent("render", { type: "box" | "sphere" | "cylinder" | "capsule" | "plane" })` or `await GW.loadGlb(...)`.',
    '- For PlayCanvas v2 fog, NEVER assign `app.scene.fog = pc.FOG_EXP2`; set `app.scene.fog.type = pc.FOG_EXP2; app.scene.fog.color = new pc.Color(...); app.scene.fog.density = 0.0025;`.',
    '- `StandardMaterial.useMetalness` defaults to `false`; enable `mat.useMetalness = true` before setting `mat.metalness`, and call `mat.update()` after edits.',
    '- Clamp `dt = Math.min(dt, 0.05)` inside `app.on("update", (dt) => { ... })`.',
    '- Build a genuinely fun, responsive 3D game with real GLB assets, crisp controls, clear goals, collectibles/enemies/ramps/targets, dynamic camera follow, sound cues, live scoring (`GW.setHud`), and a clean reset (`GW.onRestart`).',
    '- NEVER use arbitrary external `http://` or `https://` URLs (use verified `/htmlz-assets/...`, `/models/...`, `/splats/...`, and `/playcanvas-env/...` paths), `localStorage`, `document.cookie`, or `window.top`.',
    '',
    llmsIndex,
  ].join('\n');
}

function extractJsonBlock(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function extractRawJsFallback(raw: string): string {
  const fenced = raw.match(/```(?:javascript|js)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) return fenced[1].trim();
  return '';
}

function selectAutoDocsForPrompt(prompt: string): Array<{ product: PlayCanvasApiProductId; docPath: string }> {
  const lower = prompt.toLowerCase();
  const picks: Array<{ product: PlayCanvasApiProductId; docPath: string }> = [
    { product: 'engine', docPath: 'classes/Entity.md' },
    { product: 'engine', docPath: 'classes/RenderComponent.md' },
  ];
  if (/physics|ragdoll|bounce|ball|car|drive|drift|rigid|gravity|bowling|golf|crash/.test(lower)) {
    picks.push({ product: 'engine', docPath: 'classes/RigidBodyComponent.md' });
    picks.push({ product: 'engine', docPath: 'classes/CollisionComponent.md' });
  }
  if (/splat|gaussian|ply|gallery|museum/.test(lower)) {
    picks.push({ product: 'engine', docPath: 'classes/GSplatComponent.md' });
  }
  if (/shoot|fps|gun|laser|particle|fire|explosion|magic|neon/.test(lower)) {
    picks.push({ product: 'engine', docPath: 'classes/ParticleSystemComponent.md' });
  }
  if (/anim|character|soldier|fight|run|walk|horse|fox|dragon/.test(lower)) {
    picks.push({ product: 'engine', docPath: 'classes/AnimComponent.md' });
  }
  return picks.slice(0, 4);
}

/**
 * Runs the PlayCanvas llms.txt Game-Building Agent via @google/genai multi-turn tool calling
 * (with full support for NVIDIA Nemotron Ultra pre-grounded with live llms.txt class docs).
 */
export async function runPlayCanvasGameAgent(
  input: PlayCanvasAgentBuildInput,
  providers: {
    getGenAiClient: () => GoogleGenAI;
    hasValidNvidiaKey: () => boolean;
    callNvidiaUltra: (systemPrompt: string, userPrompt: string, maxTokens: number) => Promise<string>;
  }
): Promise<PlayCanvasAgentBuildResult> {
  const systemPrompt = buildPlayCanvasAgentSystemPrompt();
  const docsConsulted: string[] = [];
  const assetsUsed: string[] = [];

  // Ensure HTMLZ component_graph.json is loaded so validation & asset resolution are 100% grounded
  try {
    await ensureHtmlzManifestLoaded();
  } catch {
    // Non-fatal; local bundled assets still work even offline
  }

  // Resolve any explicitly attached bundled or HTMLZ assets to exact local URLs for the prompt
  const attachedResolved: string[] = [];
  for (const idOrUrl of input.selectedAssets) {
    const htmlz = getHtmlzAssetByPath(idOrUrl);
    if (htmlz) {
      const dims = htmlz.bounds
        ? `bounds=${htmlz.bounds.width}x${htmlz.bounds.height}x${htmlz.bounds.depth}m`
        : `targetSize=${htmlz.targetSize}m`;
      attachedResolved.push(
        `[HTMLZ ${htmlz.branchLabel} · ${htmlz.gameLabel}] ${htmlz.name}: ${htmlz.proxyUrl} (type=${htmlz.assetType}, ${dims}${htmlz.exports.length ? `, exports=[${htmlz.exports.slice(0, 6).join(', ')}]` : ''})`
      );
      continue;
    }
    const bundled = BUNDLED_GLB_ASSETS.find((a) => a.id === idOrUrl || a.url === idOrUrl);
    if (bundled) {
      attachedResolved.push(`${bundled.name}: ${bundled.url} (targetSize=${bundled.targetSize}, format=${bundled.assetFormat || 'glb'})`);
    } else if (idOrUrl.startsWith('/')) {
      attachedResolved.push(idOrUrl);
    }
  }

  const matchedSky = PLAYCANVAS_ENV_ATLASES.find(
    (s) => s.id === input.selectedHdri || s.name.toLowerCase().includes(input.selectedHdri.toLowerCase())
  );
  const matchedHtmlzSky = getHtmlzAssetByPath(input.selectedHdri);

  const userTaskLines = [
    input.existingCode
      ? 'TASK: Modify / Repair the existing PlayCanvas Engine v2.24.3 3D game below.'
      : 'TASK: Build a brand-new, ultra-polished, immediately playable PlayCanvas Engine v2.24.3 3D game.',
    `Player Prompt: ${input.prompt}`,
    `Visual Direction: ${input.imageStyle}`,
    `Audio Vibe: ${input.audioMood}`,
    `Preferred Hero Style: ${input.avatarPreset}`,
    attachedResolved.length > 0 ? `User-Attached 3D Assets & Systems (USE THESE!):\n- ${attachedResolved.join('\n- ')}` : '',
    matchedSky ? `Preferred Local PBR Sky: ${matchedSky.name} (${matchedSky.url})` : '',
    matchedHtmlzSky ? `Preferred HTMLZ Sky Image (apply with GW.setSkyImage): ${matchedHtmlzSky.name} (${matchedHtmlzSky.proxyUrl})` : '',
    input.errorContext ? `RUNTIME ERROR TO FIX IMMEDIATELY:\n${input.errorContext}` : '',
    input.existingCode ? `EXISTING PLAYCANVAS JS CODE TO ITERATE ON / REPAIR:\n\`\`\`js\n${input.existingCode.slice(0, 26000)}\n\`\`\`` : '',
  ].filter(Boolean);

  const userPrompt = userTaskLines.join('\n\n');

  let finalRawText = '';
  let usedProvider = 'PlayCanvas Agent (Gemini 4 Pro)';

  // Path A: Primary @google/genai multi-turn tool-calling agent (Gemini 4 Pro with full llms.txt tool loop)
  if (process.env.GEMINI_API_KEY) {
    try {
      const ai = providers.getGenAiClient();
      const contents: Content[] = [{ role: 'user', parts: [{ text: userPrompt }] }];

      for (let turn = 0; turn < 7; turn++) {
        const response = await ai.models.generateContent({
          model: 'gemini-4-neon',
          contents,
          config: {
            systemInstruction: systemPrompt,
            tools: [{ functionDeclarations: AGENT_TOOL_DECLARATIONS }],
          },
        });

        const modelContent = response.candidates?.[0]?.content;
        if (modelContent) {
          contents.push(modelContent);
        }

        const calls = response.functionCalls;
        if (!calls || calls.length === 0) {
          finalRawText = (response.text || '').trim();
          break;
        }

        const responseParts: Array<{
          functionResponse: {
            id?: string;
            name: string;
            response: Record<string, unknown>;
          };
        }> = [];

        for (const call of calls) {
          const fnName = call.name || '';
          const args = (call.args || {}) as Record<string, unknown>;
          let result: Record<string, unknown> = { error: 'Unknown tool' };

          if (fnName === 'readPlayCanvasApiDoc') {
            const docRes = await readPlayCanvasApiDoc(
              String(args.product || 'engine'),
              String(args.docPath || '')
            );
            if (docRes.ok) {
              docsConsulted.push(`${docRes.product}/${docRes.docPath}`);
            }
            result = docRes as unknown as Record<string, unknown>;
          } else if (fnName === 'searchBundledAssets') {
            const searchRes = searchBundledAssets(
              String(args.query || input.prompt),
              args.category ? String(args.category) : undefined
            );
            result = searchRes as unknown as Record<string, unknown>;
          } else if (fnName === 'readPlayCanvasSkill') {
            const skillRes = readPlayCanvasSkill(String(args.skillName || 'apply-conventions'));
            if (skillRes.ok) {
              docsConsulted.push(`skill/${skillRes.skillName}`);
            }
            result = skillRes as unknown as Record<string, unknown>;
          } else if (fnName === 'searchHtmlzAssets') {
            const hRes = await searchHtmlzAssets({
              query: String(args.query || ''),
              branch: args.branch ? String(args.branch) : undefined,
              game: args.game ? String(args.game) : undefined,
              limit: Math.min(40, Math.max(6, Number(args.limit) || 18)),
            });
            result = {
              totalMatched: hRes.totalMatched,
              totalCatalog: hRes.totalCatalog,
              items: hRes.items.map((a) => ({
                name: a.name,
                branch: a.branch,
                game: a.game,
                assetType: a.assetType,
                proxyUrl: a.proxyUrl,
                targetSize: a.targetSize,
                bounds: a.bounds,
                animations: a.animations,
                exports: a.exports,
              })),
            };
          } else if (fnName === 'listHtmlzGamePacks') {
            const packs = await listHtmlzGamePacks(args.query ? String(args.query) : '');
            result = {
              totalPacks: packs.length,
              packs: packs.slice(0, 60).map((p) => ({
                id: p.id,
                name: p.name,
                totalAssets: p.totalAssets,
                counts: p.counts,
                attachPaths: p.attachPaths,
              })),
            };
          } else if (fnName === 'readHtmlzSystemScript') {
            const sRes = await readHtmlzSystemScript(String(args.scriptPath || ''));
            if (sRes.ok && sRes.path) {
              docsConsulted.push(`htmlz/${sRes.path}`);
            }
            result = sRes as unknown as Record<string, unknown>;
          } else if (fnName === 'validatePlayCanvasGameCode') {
            const report = validatePlayCanvasGameCode(String(args.jsCode || ''));
            result = report as unknown as Record<string, unknown>;
          }

          responseParts.push({
            functionResponse: {
              ...(call.id ? { id: call.id } : {}),
              name: fnName,
              response: result,
            },
          });
        }

        contents.push({ role: 'user', parts: responseParts });
      }
    } catch (err) {
      console.warn(
        'Gemini PlayCanvas agent tool loop failed, checking fallback:',
        err instanceof Error ? err.message : err
      );
      if (!providers.hasValidNvidiaKey()) {
        throw err;
      }
    }
  }

  // Path B: NVIDIA Nemotron Ultra (pre-grounded with fetched PlayCanvas llms.txt Markdown docs + local assets)
  if (!finalRawText && providers.hasValidNvidiaKey()) {
    usedProvider = 'PlayCanvas Agent (NVIDIA Nemotron Ultra)';
    const autoDocs = selectAutoDocsForPrompt(input.prompt);
    const fetchedDocs = await Promise.all(
      autoDocs.map((d) => readPlayCanvasApiDoc(d.product, d.docPath))
    );
    const docSnippets: string[] = [];
    for (const d of fetchedDocs) {
      if (d.ok && d.markdown) {
        docsConsulted.push(`${d.product}/${d.docPath}`);
        docSnippets.push(`--- ${d.product}/${d.docPath} ---\n${d.markdown.slice(0, 2600)}`);
      }
    }
    const assetSearch = searchBundledAssets(`${input.prompt} ${input.avatarPreset}`);
    const htmlzSearch = await searchHtmlzAssets({ query: input.prompt, limit: 16 }).catch(() => ({ items: [] }));
    const groundedUserPrompt = [
      userPrompt,
      'VERIFIED HTMLZ 3D ASSETS YOU CAN LOAD WITH GW.loadGlb / GW.loadTexture / GW.setSkyImage / GW.importHtmlzSystem:',
      JSON.stringify(
        htmlzSearch.items.map((a) => ({
          name: a.name,
          branch: a.branch,
          game: a.game,
          proxyUrl: a.proxyUrl,
          targetSize: a.targetSize,
        })),
        null,
        2
      ),
      'VERIFIED LOCAL BUNDLED 3D ASSETS YOU CAN LOAD WITH GW.loadGlb / GW.loadSplat:',
      JSON.stringify(assetSearch.models.slice(0, 10), null, 2),
      'VERIFIED LOCAL PBR SKIES FOR GW.loadEnvAtlas:',
      JSON.stringify(assetSearch.skies, null, 2),
      docSnippets.length > 0
        ? `PRE-FETCHED PLAYCANVAS v2.24.3 API DOCS (from llms.txt):\n${docSnippets.join('\n\n')}`
        : '',
      'Note: Tool calls are pre-resolved above. Output ONLY the final valid JSON object directly.',
    ]
      .filter(Boolean)
      .join('\n\n');

    finalRawText = await providers.callNvidiaUltra(systemPrompt, groundedUserPrompt, 8192);
  }

  if (!finalRawText) {
    throw new Error('PlayCanvas AI game builder returned an empty response. Please retry.');
  }

  let title = 'PlayCanvas 3D World';
  let subtitle = input.prompt.slice(0, 140);
  let dimension: '3D' | '2D' = '3D';
  let accentHex = '#FACC15';
  let artCue = `${input.imageStyle} 3D PlayCanvas game artwork for ${input.prompt.slice(0, 120)}`;
  let jsCode = '';

  try {
    const parsed = JSON.parse(extractJsonBlock(finalRawText)) as Record<string, unknown>;
    title = cleanText(parsed.title, 56) || title;
    subtitle = cleanText(parsed.subtitle, 160) || subtitle;
    dimension = parsed.dimension === '2D' ? '2D' : '3D';
    accentHex = safeHex(parsed.accentHex, '#FACC15');
    artCue = cleanText(parsed.artCue, 200) || artCue;
    if (typeof parsed.jsCode === 'string' && parsed.jsCode.trim().length > 50) {
      jsCode = parsed.jsCode.trim();
    }
  } catch {
    jsCode = extractRawJsFallback(finalRawText);
  }

  // Final server-side validation + automatic 1-pass repair if any syntax/v2 API/path errors exist
  let report = validatePlayCanvasGameCode(jsCode);
  if (!report.valid && jsCode.length > 40) {
    const repairPrompt = [
      'Your PlayCanvas Engine v2.24.3 jsCode failed static validation with these exact errors:',
      ...report.errors.map((e) => `- ${e}`),
      '',
      'Fix ALL errors and output ONLY the corrected JSON object with keys: title, subtitle, dimension, accentHex, artCue, jsCode.',
      `Original jsCode:\n\`\`\`js\n${jsCode.slice(0, 28000)}\n\`\`\``,
    ].join('\n');

    try {
      let repairedText = '';
      if (process.env.GEMINI_API_KEY) {
        const ai = providers.getGenAiClient();
        const repairRes = await ai.models.generateContent({
          model: 'gemini-4-neon',
          contents: repairPrompt,
          config: {
            systemInstruction:
              'You fix PlayCanvas Engine v2.24.3 game scripts. Return ONLY valid JSON with title, subtitle, dimension, accentHex, artCue, jsCode.',
            responseMimeType: 'application/json',
          },
        });
        repairedText = (repairRes.text || '').trim();
      } else if (providers.hasValidNvidiaKey()) {
        repairedText = await providers.callNvidiaUltra(
          'Fix the PlayCanvas Engine v2.24.3 script and output ONLY valid JSON with title, subtitle, dimension, accentHex, artCue, jsCode.',
          repairPrompt,
          8192
        );
      }
      if (repairedText) {
        const repaired = JSON.parse(extractJsonBlock(repairedText)) as Record<string, unknown>;
        if (typeof repaired.jsCode === 'string' && repaired.jsCode.trim().length > 50) {
          jsCode = repaired.jsCode.trim();
          report = validatePlayCanvasGameCode(jsCode);
        }
      }
    } catch {
      // Keep best version and report cleanly below if still invalid
    }
  }

  if (!report.valid) {
    throw new Error(`PlayCanvas build validation failed: ${report.errors[0]}`);
  }

  // Record which local bundled or HTMLZ assets the generated PlayCanvas script actually loads
  const usedMatches = jsCode.match(/['"](\/(?:models|splats|playcanvas-env|htmlz-assets)\/[^'"]+)['"]/g) || [];
  for (const m of usedMatches) {
    const cleanUrl = m.slice(1, -1);
    if (!assetsUsed.includes(cleanUrl)) assetsUsed.push(cleanUrl);
  }

  const html = wrapPlayCanvasGameShell(jsCode, {
    title,
    subtitle,
    accentHex,
    defaultSkyUrl: matchedSky?.url,
  });

  return {
    title,
    subtitle,
    dimension,
    accentHex,
    artCue,
    jsCode,
    html,
    provider: usedProvider,
    docsConsulted: Array.from(new Set(docsConsulted)),
    assetsUsed,
  };
}
