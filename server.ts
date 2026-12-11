import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  extractPlayCanvasSourceFromHtml,
  getAllPlayCanvasLlmsSymbols,
  getPlayCanvasSkillsCatalog,
  runPlayCanvasGameAgent,
} from './server/playcanvasAgent.ts';
import {
  ensureHtmlzManifestLoaded,
  fetchHtmlzAssetFile,
  getHtmlzPackDetail,
  getHtmlzStats,
  HTMLZ_BRANCHES,
  listHtmlzGamePacks,
  prewarmHtmlzManifest,
  readHtmlzSystemScript,
  searchHtmlzAssets,
} from './server/htmlzAssets.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLAYCANVAS_BUILD_DIR = path.resolve(__dirname, 'node_modules', 'playcanvas', 'build');
const PLAYCANVAS_ESM_DIR = path.resolve(__dirname, 'node_modules', 'playcanvas', 'scripts', 'esm');
const PLAYCANVAS_WC_DIR = path.resolve(__dirname, 'node_modules', '@playcanvas', 'web-components', 'dist');

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const CACHE_DIR = path.resolve(__dirname, '.cache', 'covers');
const ASSET_CACHE_DIR = path.resolve(__dirname, '.cache', 'open-assets');

fs.mkdirSync(CACHE_DIR, { recursive: true });
fs.mkdirSync(ASSET_CACHE_DIR, { recursive: true });

const ID_PATTERN = /^[a-z0-9-]{2,96}$/;
const HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;
const POLYHAVEN_ID_PATTERN = /^[a-zA-Z0-9_-]{2,80}$/;

const ALLOWED_PROXY_PREFIXES = [
  'https://dl.polyhaven.org/',
  'https://cdn.polyhaven.com/',
  'https://raw.githubusercontent.com/KhronosGroup/',
  'https://raw.githubusercontent.com/mrdoob/three.js/',
  'https://raw.githubusercontent.com/pmndrs/',
  'https://raw.githubusercontent.com/playcanvas/engine/',
  'https://cdn.jsdelivr.net/gh/goar-xyz/htmlz-3d-assets@main/',
];

interface Open3DEntry {
  id: string;
  name: string;
  source: 'pmndrs' | 'khronos';
  sourceLabel: string;
  thumbnail: string;
  modelUrl: string;
}

type PlayCanvasRepoKind =
  | 'model'
  | 'gsplat'
  | 'hdri'
  | 'env-atlas'
  | 'texture'
  | 'lut'
  | 'audio'
  | 'script';

interface PlayCanvasRepoEntry {
  id: string;
  name: string;
  path: string;
  kind: PlayCanvasRepoKind;
  size: number;
  fileUrl: string;
}

const PLAYCANVAS_REPO_PATH_PATTERN =
  /^(examples\/assets|scripts\/esm)\/[a-zA-Z0-9_./-]+\.(glb|gltf|bin|ply|sog|hdr|png|jpg|jpeg|webp|mp3|ogg|wav|mjs)$/i;

const polyHavenCatalogCache = new Map<
  string,
  { fetchedAt: number; data: Record<string, Record<string, unknown>> }
>();
const polyHavenFilesCache = new Map<string, { fetchedAt: number; data: unknown }>();
let open3dCatalogCache: { fetchedAt: number; items: Open3DEntry[] } | null = null;
let playCanvasRepoCache: { fetchedAt: number; items: PlayCanvasRepoEntry[] } | null = null;

function classifyPlayCanvasRepoBlob(repoPath: string): PlayCanvasRepoKind | null {
  if (
    !PLAYCANVAS_REPO_PATH_PATTERN.test(repoPath) ||
    repoPath.includes('..') ||
    repoPath.includes('//') ||
    repoPath.includes('\\')
  ) {
    return null;
  }
  const lower = repoPath.toLowerCase();
  if (lower.startsWith('scripts/esm/') && lower.endsWith('.mjs')) {
    return 'script';
  }
  if (lower.startsWith('examples/assets/models/') && /\.(glb|gltf)$/.test(lower)) {
    return 'model';
  }
  if (lower.startsWith('examples/assets/splats/') && /\.(ply|sog)$/.test(lower)) {
    return 'gsplat';
  }
  if (lower.startsWith('examples/assets/hdri/') && lower.endsWith('.hdr')) {
    return 'hdri';
  }
  if (
    lower.startsWith('examples/assets/cubemaps/') &&
    lower.includes('env-atlas') &&
    lower.endsWith('.png')
  ) {
    return 'env-atlas';
  }
  if (lower.startsWith('examples/assets/textures/') && /\.(png|jpg|jpeg|webp)$/.test(lower)) {
    return 'texture';
  }
  if (lower.startsWith('examples/assets/cube-luts/') && /\.(png|bin)$/.test(lower)) {
    return 'lut';
  }
  if (lower.startsWith('examples/assets/sounds/') && /\.(mp3|ogg|wav)$/.test(lower)) {
    return 'audio';
  }
  return null;
}

function safeCoverPath(id: string): string | null {
  if (!ID_PATTERN.test(id)) return null;
  const resolved = path.resolve(CACHE_DIR, `${id}.png`);
  if (!resolved.startsWith(CACHE_DIR + path.sep)) return null;
  return resolved;
}

function isAllowedAssetProxyUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_PROXY_PREFIXES.some((prefix) => parsed.href.startsWith(prefix));
  } catch {
    return false;
  }
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function getGenAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildCoverPrompt(input: {
  title: string;
  subtitle: string;
  engineName: string;
  dimension: string;
  accentHex: string;
  artCue: string;
  aspectRatio?: string;
}): string {
  const styleLine =
    input.dimension === '2D'
      ? 'crisp high-craft stylized 2D arcade key art illustration, dynamic kinetic composition, rich dark contrast and balanced cel-shaded highlights'
      : input.dimension === 'Interactive'
        ? 'photorealistic WebGL 3D studio exhibition showcase render, balanced architectural HDRI lighting, crisp brushed metal and glass reflections, zero overexposure'
        : 'flagship AAA video game cover key art, balanced cinematic HDRI PBR lighting, rich natural shadows, crisp surface detail, zero blown-out white glare';

  const framing =
    input.aspectRatio === '3:4'
      ? 'bold vertical 3:4 portrait game poster framing'
      : 'bold 16:9 widescreen hero framing';

  return [
    `Game cover artwork for "${input.title}" (${input.engineName}).`,
    input.artCue ? `Exact in-game scene & assets: ${input.artCue}.` : `Theme: ${input.subtitle}.`,
    `Art direction: ${styleLine}.`,
    `Accent color: ${input.accentHex} paired with grounded shadows and accurate material textures.`,
    `Composition: ${framing}, focal hero silhouette matching the exact described 3D assets, zero UI buttons, zero watermarks, no text clutter.`,
  ].join(' ');
}

const NVIDIA_ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NVIDIA_ULTRA_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';

interface EngineSpec {
  id: string;
  name: string;
  dimension: '3D' | '2D' | 'Interactive';
  keywords: string;
}

const STUDIO_ENGINES: EngineSpec[] = [
  { id: 'htmlz-tactical-warehouse', name: 'HTMLZ Tactical Warehouse Ops', dimension: '3D', keywords: 'tactical warehouse fps m4 carbine rifle soldier container shooter htmlz' },
  { id: 'htmlz-cyberpunk-drive', name: 'HTMLZ Cyberpunk Night Drive', dimension: '3D', keywords: 'cyberpunk vanta hypercar neon highway city night drift racing htmlz' },
  { id: 'htmlz-shinobi-duel', name: 'HTMLZ Shinobi Blade Duel', dimension: '3D', keywords: 'shinobi samurai katana sword ninja duel boss dojo melee combat htmlz' },
  { id: 'htmlz-scorch-podracer', name: 'HTMLZ Scorch Podracer Canyon', dimension: '3D', keywords: 'podracer canyon desert turbine hovercraft racer sandstone boost htmlz' },
  { id: 'htmlz-fjord-seaplane', name: 'HTMLZ Fjord Seaplane Flight', dimension: '3D', keywords: 'seaplane fjord flight airplane nordic mountain water wings rings htmlz' },
  { id: 'htmlz-ocean-drive', name: 'HTMLZ Ocean Drive Cruise', dimension: '3D', keywords: 'ocean drive convertible miami coastal beach palm sunset cruise open world htmlz' },
  { id: 'open-world', name: 'Open World Sandbox', dimension: '3D', keywords: 'open world car ferrari explore city island drive roam' },
  { id: 'velocity-drift', name: 'Velocity Drift', dimension: '3D', keywords: 'race racing drift car supercar ferrari highway speed nitro' },
  { id: 'fps-arena', name: 'FPS Tactical Arena', dimension: '3D', keywords: 'fps shooter gun rifle tactical combat soldier arena first person' },
  { id: 'skate-park', name: 'Skate Park 3D', dimension: '3D', keywords: 'skate skateboard grind trick ramp halfpipe park' },
  { id: 'bike-downhill', name: 'Downhill MTB', dimension: '3D', keywords: 'bike bmx bicycle mountain downhill cycling moto' },
  { id: 'ufc-octagon', name: 'UFC Octagon MMA', dimension: '3D', keywords: 'ufc mma fight boxing punch kick octagon martial arts' },
  { id: 'bowling-alley', name: 'Pro Bowling 3D', dimension: '3D', keywords: 'bowling pins strike alley lane' },
  { id: 'golf-tour', name: 'Championship Golf', dimension: '3D', keywords: 'golf putt fairway course hole' },
  { id: 'basketball-court', name: 'Street Basketball', dimension: '3D', keywords: 'basketball hoop dunk shot court' },
  { id: 'soccer-stadium', name: 'Soccer Stadium', dimension: '3D', keywords: 'soccer football goal penalty kick stadium' },
  { id: 'interactive-xp', name: 'Interactive Showcase', dimension: 'Interactive', keywords: 'interactive experience showroom art museum gallery orbit showcase' },
  { id: 'starfall-vanguard', name: 'Starfall Vanguard', dimension: '3D', keywords: 'space starfighter jet flying laser rail shooter canyon' },
  { id: 'kinetic-labyrinth', name: 'Kinetic Labyrinth', dimension: '3D', keywords: 'marble ball labyrinth maze roll balance obstacle' },
  { id: 'aegis-bastion', name: 'Aegis Bastion', dimension: '3D', keywords: 'tower defense strategy turret wave base' },
  { id: 'apex-strider', name: 'Apex Strider', dimension: '3D', keywords: 'parkour platformer jump ladder climb runner dash sky' },
  { id: 'pulse-corridor', name: 'Pulse Corridor', dimension: '3D', keywords: 'rhythm tunnel music synth dodge neon speed' },
  { id: 'iron-crucible', name: 'Iron Crucible', dimension: '3D', keywords: 'tank mech arena twin stick battle' },
  { id: 'thermals-wings', name: 'Thermals & Wings', dimension: '3D', keywords: 'glider wings fly plane sky rings' },
  { id: 'prism-cascade', name: 'Prism Cascade', dimension: '3D', keywords: 'pinball flipper bumper arcade table' },
  { id: 'monolith-forge', name: 'Monolith Forge', dimension: '3D', keywords: 'stack tower timing blocks puzzle' },
];

const LIGHTING_PRESETS = ['atelier-warm', 'tungsten-cool', 'solar-forge', 'deep-eclipse'] as const;
const MATERIAL_PRESETS = ['obsidian-matte', 'brushed-titanium', 'anodized-gold', 'ceramic-gloss', 'carbon-grid'] as const;
const CAMERA_PRESETS = ['standard', 'dynamic', 'overhead'] as const;

function hasValidNvidiaKey(): boolean {
  const key = (process.env.NVIDIA_API_KEY || '').trim();
  return key.length > 10 && key !== 'MY_NVIDIA_API_KEY';
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Number(n.toFixed(2))));
}

function safeHex(val: unknown, fallback: string): string {
  if (typeof val === 'string' && HEX_PATTERN.test(val.trim())) {
    return val.trim().toUpperCase();
  }
  return fallback;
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

async function callNvidiaUltra(systemPrompt: string, userPrompt: string, maxTokens: number): Promise<string> {
  const apiKey = (process.env.NVIDIA_API_KEY || '').trim();
  const response = await fetch(NVIDIA_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: NVIDIA_ULTRA_MODEL,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      max_tokens: maxTokens,
      stream: false,
    }),
    signal: AbortSignal.timeout(55000),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`NVIDIA NIM HTTP ${response.status}: ${errText.slice(0, 180)}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content || typeof content !== 'string') {
    throw new Error('NVIDIA NIM returned an empty completion.');
  }
  return content;
}

async function synthesizeWithProvider(
  mode: 'quick' | 'pro',
  systemPrompt: string,
  userPrompt: string
): Promise<{ text: string; provider: string }> {
  // 1. Primary: NVIDIA NIM Nemotron Ultra when NVIDIA_API_KEY is set
  if (hasValidNvidiaKey()) {
    try {
      const text = await callNvidiaUltra(systemPrompt, userPrompt, mode === 'pro' ? 8192 : 1600);
      return { text, provider: 'NVIDIA Nemotron Ultra' };
    } catch (err) {
      console.warn('NVIDIA Ultra unavailable, falling back to Gemini:', err instanceof Error ? err.message : err);
    }
  }

  // 2. Fallback: Server-side @google/genai
  const ai = getGenAiClient();
  const model = mode === 'pro' ? 'gemini-4-neon' : 'gemini-4-hydrogen';
  const response = await ai.models.generateContent({
    model,
    contents: userPrompt,
    config: {
      systemInstruction: systemPrompt,
      ...(mode === 'quick' ? { responseMimeType: 'application/json' } : {}),
    },
  });
  const text = (response.text || '').trim();
  if (!text) {
    throw new Error('AI game generator returned an empty response.');
  }
  return {
    text,
    provider: mode === 'pro' ? 'Gemini 4 Pro' : 'Gemini 4 Flash',
  };
}

function buildQuickSystemPrompt(): string {
  const engineList = STUDIO_ENGINES.map(
    (e) => `- "${e.id}" (PlayCanvas ${e.dimension} · ${e.name}): ${e.keywords}`
  ).join('\n');

  return [
    'You are the Lead PlayCanvas Engine v2.24.3 Game Director for PlayCanvas.',
    'Both Quick Mode and Pro Mode run 100% natively on PlayCanvas Engine v2.24.3 WebGL2 with real GLB models, Ammo.js physics, and prefiltered HDR Env-Atlas skies.',
    'Given a player prompt, design a vivid, well-lit, tuned playable PlayCanvas 3D game targeting the single best PlayCanvas world engine from this list:',
    engineList,
    '',
    'Return ONLY valid raw JSON (no markdown commentary) with this exact shape:',
    '{',
    '  "title": "Short punchy game title (2-4 words, max 48 chars)",',
    '  "subtitle": "Crisp 1-sentence PlayCanvas 3D hook describing the objective (max 140 chars)",',
    '  "engineId": "exact PlayCanvas engine id from list above",',
    '  "difficulty": 3,',
    '  "baseSpeed": 1.2,',
    '  "hazardDensity": 1.1,',
    '  "gravity": 1.0,',
    '  "trackWidth": 1.1,',
    '  "primaryHex": "#FACC15",',
    '  "secondaryHex": "#38BDF8",',
    '  "accentHex": "#F59E0B",',
    '  "groundHex": "#263144",',
    '  "skyHex": "#4B86C4",',
    '  "fogHex": "#7FA4C8",',
    '  "lightingPreset": "atelier-warm | tungsten-cool | solar-forge | deep-eclipse",',
    '  "materialPreset": "obsidian-matte | brushed-titanium | anodized-gold | ceramic-gloss | carbon-grid",',
    '  "cameraPreset": "standard | dynamic | overhead",',
    '  "artCue": "Visual cover art description for cover generator (max 180 chars)"',
    '}',
  ].join('\n');
}

const inFlight = new Map<string, Promise<{ mimeType: string; filePath: string }>>();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  // Pre-warm HTMLZ 1,920-asset component_graph.json manifest on boot
  prewarmHtmlzManifest();

  // Scoped read-only CORS headers strictly for local PlayCanvas runtime & 3D asset directories
  // so sandbox="allow-scripts" (opaque-origin, no allow-same-origin) frames can load local PlayCanvas, GLBs, and HTMLZ ESM modules securely.
  const SANDBOX_ASSET_PREFIXES = [
    '/playcanvas-runtime/',
    '/htmlz-assets/',
    '/models/',
    '/splats/',
    '/playcanvas-env/',
    '/hdris/',
    '/ammo/',
    '/draco/',
    '/basis/',
  ];
  app.use((req, res, next) => {
    if (
      (req.method === 'GET' || req.method === 'HEAD') &&
      SANDBOX_ASSET_PREFIXES.some((prefix) => req.path.startsWith(prefix))
    ) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    }
    next();
  });

  // Local PlayCanvas Engine v2.24.3 runtime & official ESM script endpoints (zero external CDN, zero API keys)
  app.get('/playcanvas-runtime/playcanvas.min.js', (_req, res) => {
    const file = path.resolve(PLAYCANVAS_BUILD_DIR, 'playcanvas.min.js');
    if (!file.startsWith(PLAYCANVAS_BUILD_DIR + path.sep) || !fs.existsSync(file)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(file);
  });

  app.get('/playcanvas-runtime/playcanvas.min.mjs', (_req, res) => {
    const file = path.resolve(PLAYCANVAS_BUILD_DIR, 'playcanvas.min.mjs');
    if (!file.startsWith(PLAYCANVAS_BUILD_DIR + path.sep) || !fs.existsSync(file)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(file);
  });

  app.get('/playcanvas-runtime/esm/:scriptPath(*)', (req, res) => {
    const rawRel = cleanText(req.params.scriptPath, 160);
    if (!rawRel || !/^[a-zA-Z0-9_./-]+\.mjs$/.test(rawRel) || rawRel.includes('..')) {
      res.status(400).end();
      return;
    }
    const resolved = path.resolve(PLAYCANVAS_ESM_DIR, rawRel);
    if (!resolved.startsWith(PLAYCANVAS_ESM_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolved);
  });

  // Local @playcanvas/web-components runtime (pwc.min.js / pwc.min.mjs)
  app.get('/playcanvas-runtime/pwc.min.js', (_req, res) => {
    const file = path.resolve(PLAYCANVAS_WC_DIR, 'pwc.min.js');
    if (!file.startsWith(PLAYCANVAS_WC_DIR + path.sep) || !fs.existsSync(file)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(file);
  });

  app.get('/playcanvas-runtime/pwc.min.mjs', (_req, res) => {
    const file = path.resolve(PLAYCANVAS_WC_DIR, 'pwc.min.mjs');
    if (!file.startsWith(PLAYCANVAS_WC_DIR + path.sep) || !fs.existsSync(file)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(file);
  });

  // HTMLZ 3D Asset Library (goar-xyz/htmlz-3d-assets · 1,920 PlayCanvas v2+ assets across 58 games)
  app.get('/api/htmlz-assets/catalog', async (req, res) => {
    try {
      await ensureHtmlzManifestLoaded();
      const query = cleanText(req.query.q, 96);
      const branch = cleanText(req.query.branch, 48);
      const game = cleanText(req.query.game, 64);
      const limit = Math.min(200, Math.max(12, Number(req.query.limit) || 60));
      const offset = Math.max(0, Number(req.query.offset) || 0);
      const includePacks = req.query.includePacks !== 'false';

      const [searchRes, packs] = await Promise.all([
        searchHtmlzAssets({ query, branch, game, limit, offset }),
        includePacks ? listHtmlzGamePacks(query) : Promise.resolve([]),
      ]);

      res.json({
        branches: HTMLZ_BRANCHES,
        stats: getHtmlzStats(),
        packs,
        ...searchRes,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to load HTMLZ 3D Asset Library.',
      });
    }
  });

  app.get('/api/htmlz-assets/pack/:packId', async (req, res) => {
    try {
      const packId = cleanText(req.params.packId, 80);
      if (!packId) {
        res.status(400).json({ error: 'Pack ID is required.' });
        return;
      }
      const detail = await getHtmlzPackDetail(packId);
      if (!detail) {
        res.status(404).json({ error: `HTMLZ game pack "${packId}" not found.` });
        return;
      }
      res.json(detail);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to load HTMLZ game pack.',
      });
    }
  });

  app.get('/api/htmlz-assets/script', async (req, res) => {
    try {
      const scriptPath = cleanText(req.query.path, 160);
      if (!scriptPath) {
        res.status(400).json({ error: 'Script path is required.' });
        return;
      }
      const result = await readHtmlzSystemScript(scriptPath);
      if (!result.ok) {
        res.status(404).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to read HTMLZ ESM script.',
      });
    }
  });

  // Same-origin disk-cached CORS-safe proxy for all 1,920 HTMLZ GLBs, PNG textures/skyboxes, and PlayCanvas v2 ESM scripts
  app.get('/htmlz-assets/:branch/:file', async (req, res) => {
    try {
      const branch = cleanText(req.params.branch, 48);
      const file = cleanText(req.params.file, 140);
      const fetched = await fetchHtmlzAssetFile(branch, file);
      if (!fetched) {
        res.status(404).json({ error: 'HTMLZ asset not found in component_graph.json.' });
        return;
      }
      res.setHeader('Content-Type', fetched.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(fetched.buffer);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to fetch HTMLZ asset.',
      });
    }
  });

  // Report server AI provider readiness & PlayCanvas llms.txt + official skills + HTMLZ 1,920 status
  app.get('/api/ai/status', async (_req, res) => {
    const llmsSymbolsLoaded = getAllPlayCanvasLlmsSymbols().length;
    const skillsLoaded = getPlayCanvasSkillsCatalog().length;
    try {
      await ensureHtmlzManifestLoaded();
    } catch {
      // Non-fatal; stats will report loaded: false if offline
    }
    const htmlz = getHtmlzStats();
    res.json({
      nvidiaConfigured: hasValidNvidiaKey(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      primaryModel: process.env.GEMINI_API_KEY
        ? 'PlayCanvas Agent (Gemini 4 Pro · llms.txt + Skills + HTMLZ 1,920)'
        : hasValidNvidiaKey()
          ? 'PlayCanvas Agent (NVIDIA Nemotron Ultra · llms.txt + Skills + HTMLZ 1,920)'
          : 'PlayCanvas Agent',
      llmsSymbolsLoaded,
      skillsLoaded,
      htmlzAssetsLoaded: htmlz.totalAssets,
      htmlzPacksLoaded: htmlz.totalPacks,
      webComponentsReady: fs.existsSync(path.resolve(PLAYCANVAS_WC_DIR, 'pwc.min.mjs')),
    });
  });

  // Synthesize Quick (PlayCanvas Engine v2 Tuned) or Pro (PlayCanvas Engine v2.24.3 3D Game built via llms.txt + HTMLZ Agent)
  app.post('/api/ai/build-game', async (req, res) => {
    try {
      const mode = req.body?.mode === 'pro' ? 'pro' : 'quick';
      const prompt = cleanText(req.body?.prompt, 600);
      if (prompt.length < 4) {
        res.status(400).json({ error: 'Please describe your game idea in at least a few words.' });
        return;
      }

      const audioMood = cleanText(req.body?.audioMood, 32) || 'synthwave';
      const avatarPreset = cleanText(req.body?.avatarPreset, 48) || 'ferrari';
      const imageStyle = cleanText(req.body?.imageStyle, 32) || 'cinematic-3d';
      const selectedHdri = cleanText(req.body?.selectedHdri, 160) || '';
      const selectedAssetsRaw = Array.isArray(req.body?.selectedAssets)
        ? (req.body.selectedAssets as unknown[])
            .map((a) => cleanText(a, 180))
            .filter(Boolean)
            .slice(0, 16)
        : [];
      const existingRaw = typeof req.body?.existingCode === 'string' ? req.body.existingCode : '';
      const existingCode = existingRaw ? extractPlayCanvasSourceFromHtml(existingRaw) : '';
      const errorContext = cleanText(req.body?.errorContext, 1000);

      if (mode === 'quick') {
        const enrichedUserPrompt = [
          `Player Game Prompt: ${prompt}`,
          `Requested Audio Vibe: ${audioMood}`,
          `Requested Featured Avatar / Hero 3D Model: ${avatarPreset}`,
          selectedAssetsRaw.length > 0 ? `Attached 3D Assets: ${selectedAssetsRaw.join(', ')}` : '',
          selectedHdri ? `Selected Photographic HDRI Environment: ${selectedHdri}` : '',
          `Requested Visual Direction: ${imageStyle}`,
        ]
          .filter(Boolean)
          .join('\n');

        const { text, provider } = await synthesizeWithProvider(
          'quick',
          buildQuickSystemPrompt(),
          enrichedUserPrompt
        );
        const parsed = JSON.parse(extractJsonBlock(text)) as Record<string, unknown>;
        const matchedEngine =
          STUDIO_ENGINES.find((e) => e.id === parsed.engineId) || STUDIO_ENGINES[0];

        const lighting = LIGHTING_PRESETS.includes(parsed.lightingPreset as (typeof LIGHTING_PRESETS)[number])
          ? (parsed.lightingPreset as string)
          : 'atelier-warm';
        const material = MATERIAL_PRESETS.includes(parsed.materialPreset as (typeof MATERIAL_PRESETS)[number])
          ? (parsed.materialPreset as string)
          : 'obsidian-matte';
        const camera = CAMERA_PRESETS.includes(parsed.cameraPreset as (typeof CAMERA_PRESETS)[number])
          ? (parsed.cameraPreset as string)
          : 'dynamic';

        const accentHex = safeHex(parsed.accentHex, '#FACC15');
        const title = cleanText(parsed.title, 56) || 'Neon Wave Runner';
        const subtitle =
          cleanText(parsed.subtitle, 160) || prompt.slice(0, 140);
        const artCue =
          cleanText(parsed.artCue, 200) || `${title}, ${imageStyle}, ${prompt.slice(0, 110)}`;

        res.json({
          mode: 'quick',
          title,
          subtitle,
          prompt,
          engineId: matchedEngine.id,
          engineName: matchedEngine.name,
          dimension: matchedEngine.dimension,
          accentHex,
          audioMood,
          avatarPreset,
          modelProvider: provider,
          quickConfig: {
            difficulty: Math.round(clampNum(parsed.difficulty, 1, 5, 3)),
            baseSpeed: clampNum(parsed.baseSpeed, 0.5, 2.2, 1.15),
            hazardDensity: clampNum(parsed.hazardDensity, 0.5, 2.2, 1.1),
            gravity: clampNum(parsed.gravity, 0.6, 1.8, 1.0),
            trackWidth: clampNum(parsed.trackWidth, 0.8, 1.8, 1.05),
            primaryHex: safeHex(parsed.primaryHex, '#FACC15'),
            secondaryHex: safeHex(parsed.secondaryHex, '#38BDF8'),
            accentHex,
            groundHex: safeHex(parsed.groundHex, '#141822'),
            skyHex: safeHex(parsed.skyHex, '#090B10'),
            fogHex: safeHex(parsed.fogHex, '#101521'),
            lightingPreset: lighting,
            materialPreset: material,
            cameraPreset: camera,
            artCue,
          },
          proHtmlCode: '',
        });
        return;
      }

      // Pro Mode: Run the PlayCanvas Engine v2.24.3 llms.txt AI Game-Building Agent
      const built = await runPlayCanvasGameAgent(
        {
          prompt,
          audioMood,
          avatarPreset,
          imageStyle,
          selectedAssets: selectedAssetsRaw,
          selectedHdri,
          existingCode: existingCode || undefined,
          errorContext: errorContext || undefined,
        },
        {
          getGenAiClient,
          hasValidNvidiaKey,
          callNvidiaUltra,
        }
      );

      res.json({
        mode: 'pro',
        title: built.title,
        subtitle: built.subtitle,
        prompt,
        engineId: 'playcanvas-agent',
        engineName: 'PlayCanvas Engine v2.24',
        dimension: built.dimension,
        accentHex: built.accentHex,
        audioMood,
        avatarPreset,
        modelProvider: built.provider,
        docsConsulted: built.docsConsulted,
        assetsUsed: built.assetsUsed,
        quickConfig: {
          artCue: built.artCue,
          accentHex: built.accentHex,
        },
        proHtmlCode: built.html,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to generate game right now.';
      console.error('AI game builder error:', msg);
      if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
        res.status(429).json({ error: 'AI generation rate limit reached. Please retry in a moment.' });
      } else if (/403|PERMISSION_DENIED|API_KEY|not configured/i.test(msg)) {
        res.status(403).json({
          error: 'Server AI model service is temporarily unavailable. Please retry in a moment.',
        });
      } else {
        res.status(500).json({ error: msg.slice(0, 220) });
      }
    }
  });

  // List all cached cover IDs so client hydrates immediately
  app.get('/api/covers', (_req, res) => {
    try {
      const files = fs.readdirSync(CACHE_DIR);
      const covers: Record<string, string> = {};
      for (const file of files) {
        if (!file.endsWith('.png')) continue;
        const id = file.slice(0, -4);
        if (ID_PATTERN.test(id)) {
          covers[id] = `/api/covers/${id}.png`;
        }
      }
      res.json({ covers });
    } catch {
      res.json({ covers: {} });
    }
  });

  // Serve cached Nano Banana cover image
  app.get('/api/covers/:file', (req, res) => {
    const raw = req.params.file || '';
    const id = raw.endsWith('.png') ? raw.slice(0, -4) : raw;
    const filePath = safeCoverPath(id);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Cover not generated yet.' });
      return;
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(filePath);
  });

  // Live Poly Haven Open CC0 Asset Catalog API (HDRIs, PBR Textures, 3D Models — thousands of free assets)
  app.get('/api/assets/polyhaven/catalog', async (req, res) => {
    try {
      const typeRaw = cleanText(req.query.type, 16);
      const type =
        typeRaw === 'hdris' || typeRaw === 'textures' || typeRaw === 'models' ? typeRaw : 'models';
      const q = cleanText(req.query.q, 64).toLowerCase();
      const category = cleanText(req.query.category, 32).toLowerCase();
      const limit = Math.min(120, Math.max(12, Number(req.query.limit) || 48));

      let cached = polyHavenCatalogCache.get(type);
      if (!cached || Date.now() - cached.fetchedAt > 30 * 60 * 1000) {
        const upstream = await fetch(`https://api.polyhaven.com/assets?t=${type}`, {
          headers: { 'User-Agent': 'GameWave-Studio/2.0' },
          signal: AbortSignal.timeout(12000),
        });
        if (!upstream.ok) {
          res.status(502).json({ error: `Poly Haven API returned HTTP ${upstream.status}` });
          return;
        }
        const data = (await upstream.json()) as Record<string, Record<string, unknown>>;
        cached = { fetchedAt: Date.now(), data };
        polyHavenCatalogCache.set(type, cached);
      }

      const entries = Object.entries(cached.data);
      const filtered: Array<{
        id: string;
        name: string;
        type: string;
        categories: string[];
        tags: string[];
        downloadCount: number;
        thumbnail: string;
      }> = [];

      for (const [id, meta] of entries) {
        if (!POLYHAVEN_ID_PATTERN.test(id)) continue;
        const name = typeof meta.name === 'string' ? meta.name : id;
        const categories = Array.isArray(meta.categories)
          ? meta.categories.filter((c): c is string => typeof c === 'string')
          : [];
        const tags = Array.isArray(meta.tags)
          ? meta.tags.filter((t): t is string => typeof t === 'string')
          : [];
        const downloadCount = typeof meta.download_count === 'number' ? meta.download_count : 0;

        if (category && category !== 'all' && !categories.some((c) => c.toLowerCase().includes(category))) {
          continue;
        }
        if (q) {
          const hay = `${id} ${name} ${categories.join(' ')} ${tags.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }

        filtered.push({
          id,
          name,
          type,
          categories,
          tags: tags.slice(0, 8),
          downloadCount,
          thumbnail: `/api/assets/proxy?url=${encodeURIComponent(
            `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=320`
          )}`,
        });
      }

      filtered.sort((a, b) => b.downloadCount - a.downloadCount);
      res.json({
        type,
        totalAvailable: entries.length,
        matched: filtered.length,
        items: filtered.slice(0, limit),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to reach Poly Haven open catalog.',
      });
    }
  });

  // Resolve direct 1k HDRI, PBR texture set, or GLTF files for any Poly Haven CC0 asset
  app.get('/api/assets/polyhaven/files/:id', async (req, res) => {
    try {
      const id = cleanText(req.params.id, 80);
      if (!POLYHAVEN_ID_PATTERN.test(id)) {
        res.status(400).json({ error: 'Invalid Poly Haven asset id.' });
        return;
      }

      let cached = polyHavenFilesCache.get(id);
      if (!cached || Date.now() - cached.fetchedAt > 30 * 60 * 1000) {
        const upstream = await fetch(`https://api.polyhaven.com/files/${id}`, {
          headers: { 'User-Agent': 'GameWave-Studio/2.0' },
          signal: AbortSignal.timeout(12000),
        });
        if (!upstream.ok) {
          res.status(502).json({ error: `Poly Haven files API returned HTTP ${upstream.status}` });
          return;
        }
        const data = await upstream.json();
        cached = { fetchedAt: Date.now(), data };
        polyHavenFilesCache.set(id, cached);
      }

      const raw = cached.data as Record<string, any>;
      const proxyWrap = (u?: string) =>
        typeof u === 'string' && isAllowedAssetProxyUrl(u)
          ? `/api/assets/proxy?url=${encodeURIComponent(u)}`
          : null;

      const hdrUrl = proxyWrap(raw?.hdri?.['1k']?.hdr?.url || raw?.hdri?.['2k']?.hdr?.url);
      const diffuseUrl = proxyWrap(raw?.Diffuse?.['1k']?.jpg?.url || raw?.Diffuse?.['1k']?.png?.url);
      const roughUrl = proxyWrap(raw?.Rough?.['1k']?.jpg?.url || raw?.Rough?.['1k']?.png?.url);
      const normalUrl = proxyWrap(raw?.nor_gl?.['1k']?.jpg?.url || raw?.nor_gl?.['1k']?.png?.url);
      const gltfUrl = proxyWrap(raw?.gltf?.['1k']?.gltf?.url || raw?.gltf?.['2k']?.gltf?.url);

      res.json({
        id,
        hdrUrl,
        pbr: {
          diffuseUrl,
          roughUrl,
          normalUrl,
        },
        gltfUrl,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to resolve Poly Haven asset files.',
      });
    }
  });

  // Allowlisted CORS-safe asset stream proxy with local disk cache (Poly Haven, Khronos, Three.js only)
  app.get('/api/assets/proxy', async (req, res) => {
    try {
      const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
      if (!rawUrl || !isAllowedAssetProxyUrl(rawUrl)) {
        res.status(403).json({ error: 'Asset URL is not in the open-source allowlist.' });
        return;
      }

      const safeKey = Buffer.from(rawUrl).toString('base64url').slice(0, 120);
      const extMatch = rawUrl.match(/\.(hdr|png|jpg|jpeg|glb|gltf|bin)(\?|$)/i);
      const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : '.bin';
      const cacheFile = path.resolve(ASSET_CACHE_DIR, `${safeKey}${ext}`);

      if (cacheFile.startsWith(ASSET_CACHE_DIR + path.sep) && fs.existsSync(cacheFile)) {
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.sendFile(cacheFile);
        return;
      }

      const upstream = await fetch(rawUrl, {
        headers: { 'User-Agent': 'GameWave-Studio/2.0' },
        signal: AbortSignal.timeout(20000),
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'Upstream open asset unavailable.' });
        return;
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > 18 * 1024 * 1024) {
        res.status(413).json({ error: 'Asset exceeds safe streaming limit.' });
        return;
      }

      if (cacheFile.startsWith(ASSET_CACHE_DIR + path.sep)) {
        fs.writeFileSync(cacheFile, buf);
      }

      const ct = upstream.headers.get('content-type') || 'application/octet-stream';
      res.setHeader('Content-Type', ct);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(502).json({ error: 'Failed to proxy open-source asset.' });
    }
  });

  // Free Zero-API-Key Open 3D Game Kits Catalog (pmndrs CC0 310 models + Khronos 123 PBR GLBs)
  app.get('/api/assets/open3d/catalog', async (req, res) => {
    try {
      const sourceParam = cleanText(req.query.source, 16).toLowerCase();
      const source =
        sourceParam === 'pmndrs' || sourceParam === 'khronos' ? sourceParam : 'all';
      const q = cleanText(req.query.q, 64).toLowerCase();
      const limit = Math.min(120, Math.max(12, Number(req.query.limit) || 60));

      if (!open3dCatalogCache || Date.now() - open3dCatalogCache.fetchedAt > 60 * 60 * 1000) {
        const collected: Open3DEntry[] = [];

        const [pmndrsRes, khronosRes] = await Promise.allSettled([
          fetch('https://api.github.com/repos/pmndrs/market-assets/contents/files/models', {
            headers: {
              'User-Agent': 'GameWave-Studio/2.0',
              Accept: 'application/vnd.github+json',
            },
            signal: AbortSignal.timeout(12000),
          }),
          fetch(
            'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/model-index.json',
            {
              headers: { 'User-Agent': 'GameWave-Studio/2.0' },
              signal: AbortSignal.timeout(12000),
            }
          ),
        ]);

        if (pmndrsRes.status === 'fulfilled' && pmndrsRes.value.ok) {
          const dirs = (await pmndrsRes.value.json()) as Array<{ name?: string; type?: string }>;
          if (Array.isArray(dirs)) {
            for (const dir of dirs) {
              if (dir.type !== 'dir' || typeof dir.name !== 'string') continue;
              if (!POLYHAVEN_ID_PATTERN.test(dir.name)) continue;
              const niceName = dir.name
                .replace(/[-_]+/g, ' ')
                .replace(/\b\w/g, (c) => c.toUpperCase());
              collected.push({
                id: `pmndrs:${dir.name}`,
                name: niceName,
                source: 'pmndrs',
                sourceLabel: 'pmndrs CC0',
                thumbnail: `/api/assets/open3d/file?source=pmndrs&id=${encodeURIComponent(dir.name)}&kind=thumb`,
                modelUrl: `/api/assets/open3d/file?source=pmndrs&id=${encodeURIComponent(dir.name)}&kind=model`,
              });
            }
          }
        }

        if (khronosRes.status === 'fulfilled' && khronosRes.value.ok) {
          const list = (await khronosRes.value.json()) as Array<{
            name?: string;
            label?: string;
            screenshot?: string;
            variants?: Record<string, string>;
          }>;
          if (Array.isArray(list)) {
            for (const item of list) {
              const id = typeof item.name === 'string' ? item.name : '';
              const glbFile = item.variants?.['glTF-Binary'];
              if (!id || !glbFile || !POLYHAVEN_ID_PATTERN.test(id)) continue;
              if (!/^[a-zA-Z0-9_.-]+\.glb$/i.test(glbFile)) continue;
              const shot =
                typeof item.screenshot === 'string' &&
                /^[a-zA-Z0-9_./-]+\.(png|jpg|jpeg)$/i.test(item.screenshot) &&
                !item.screenshot.includes('..')
                  ? item.screenshot
                  : '';
              const niceName =
                typeof item.label === 'string' && item.label.trim()
                  ? item.label.trim()
                  : id.replace(/([a-z])([A-Z])/g, '$1 $2');
              collected.push({
                id: `khronos:${id}`,
                name: niceName,
                source: 'khronos',
                sourceLabel: 'Khronos PBR',
                thumbnail: shot
                  ? `/api/assets/open3d/file?source=khronos&id=${encodeURIComponent(id)}&kind=thumb&file=${encodeURIComponent(shot)}`
                  : '',
                modelUrl: `/api/assets/open3d/file?source=khronos&id=${encodeURIComponent(id)}&kind=model&file=${encodeURIComponent(glbFile)}`,
              });
            }
          }
        }

        if (collected.length > 0) {
          open3dCatalogCache = { fetchedAt: Date.now(), items: collected };
        }
      }

      const pool = open3dCatalogCache?.items ?? [];
      const filtered = pool.filter((item) => {
        if (source !== 'all' && item.source !== source) return false;
        if (q) {
          const hay = `${item.id} ${item.name} ${item.sourceLabel}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      res.json({
        source,
        totalAvailable: filtered.length,
        items: filtered.slice(0, limit).map((item) => ({
          id: item.id,
          name: item.name,
          source: item.sourceLabel,
          thumbnail: item.thumbnail,
          modelUrl: item.modelUrl,
        })),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to load free 3D asset kits.',
      });
    }
  });

  // Stream & disk-cache free CC0 3D models/thumbnails from hardcoded GitHub raw repositories
  app.get('/api/assets/open3d/file', async (req, res) => {
    try {
      const source = cleanText(req.query.source, 16).toLowerCase();
      const id = cleanText(req.query.id, 80);
      const kind = cleanText(req.query.kind, 16).toLowerCase();
      const file = cleanText(req.query.file, 120);

      if (!POLYHAVEN_ID_PATTERN.test(id)) {
        res.status(400).json({ error: 'Invalid open 3D asset id.' });
        return;
      }

      let upstreamUrl = '';
      let ext = '.glb';
      let contentType = 'model/gltf-binary';

      if (source === 'pmndrs') {
        if (kind === 'thumb') {
          upstreamUrl = `https://raw.githubusercontent.com/pmndrs/market-assets/main/files/models/${id}/thumbnail.png`;
          ext = '.png';
          contentType = 'image/png';
        } else if (kind === 'model') {
          upstreamUrl = `https://raw.githubusercontent.com/pmndrs/market-assets/main/files/models/${id}/model.gltf`;
          ext = '.gltf';
          contentType = 'model/gltf+json';
        } else {
          res.status(400).json({ error: 'Invalid pmndrs asset kind.' });
          return;
        }
      } else if (source === 'khronos') {
        if (
          !file ||
          file.includes('..') ||
          file.startsWith('/') ||
          file.includes('\\') ||
          !/^[a-zA-Z0-9_./-]+$/.test(file)
        ) {
          res.status(400).json({ error: 'Invalid Khronos asset file.' });
          return;
        }
        if (kind === 'thumb' && /\.(png|jpg|jpeg)$/i.test(file)) {
          upstreamUrl = `https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/${id}/${file}`;
          ext = file.toLowerCase().endsWith('.png') ? '.png' : '.jpg';
          contentType = ext === '.png' ? 'image/png' : 'image/jpeg';
        } else if (kind === 'model' && /^[a-zA-Z0-9_.-]+\.glb$/i.test(file)) {
          upstreamUrl = `https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/${id}/glTF-Binary/${file}`;
          ext = '.glb';
          contentType = 'model/gltf-binary';
        } else {
          res.status(400).json({ error: 'Unsupported Khronos asset file extension.' });
          return;
        }
      } else {
        res.status(400).json({ error: 'Unsupported free 3D asset source.' });
        return;
      }

      const safeKey = Buffer.from(upstreamUrl).toString('base64url').slice(0, 120);
      const cacheFile = path.resolve(ASSET_CACHE_DIR, `o3d_${safeKey}${ext}`);
      if (cacheFile.startsWith(ASSET_CACHE_DIR + path.sep) && fs.existsSync(cacheFile)) {
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.sendFile(cacheFile);
        return;
      }

      const upstream = await fetch(upstreamUrl, {
        headers: { 'User-Agent': 'GameWave-Studio/2.0' },
        signal: AbortSignal.timeout(25000),
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'Free 3D asset file unavailable.' });
        return;
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > 24 * 1024 * 1024) {
        res.status(413).json({ error: 'Asset exceeds 24MB safe streaming limit.' });
        return;
      }

      if (cacheFile.startsWith(ASSET_CACHE_DIR + path.sep)) {
        fs.writeFileSync(cacheFile, buf);
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(502).json({ error: 'Failed to stream free 3D asset file.' });
    }
  });

  // Full Official github.com/playcanvas/engine Repository Catalog (410+ Models, 3D Gaussian Splats, HDRIs, PBR Textures, LUTs, Audio & ESM Scripts — zero API key)
  app.get('/api/assets/playcanvas-repo/catalog', async (req, res) => {
    try {
      const kindRaw = cleanText(req.query.kind, 20).toLowerCase();
      const q = cleanText(req.query.q, 64).toLowerCase();
      const limit = Math.min(200, Math.max(12, Number(req.query.limit) || 84));

      if (!playCanvasRepoCache || Date.now() - playCanvasRepoCache.fetchedAt > 60 * 60 * 1000) {
        const upstream = await fetch(
          'https://api.github.com/repos/playcanvas/engine/git/trees/main?recursive=1',
          {
            headers: {
              'User-Agent': 'GameWave-Studio/2.0',
              Accept: 'application/vnd.github+json',
            },
            signal: AbortSignal.timeout(15000),
          }
        );

        if (upstream.ok) {
          const payload = (await upstream.json()) as {
            tree?: Array<{ path?: string; type?: string; size?: number }>;
          };
          const items: PlayCanvasRepoEntry[] = [];
          if (Array.isArray(payload.tree)) {
            for (const node of payload.tree) {
              if (node.type !== 'blob' || typeof node.path !== 'string') continue;
              const kind = classifyPlayCanvasRepoBlob(node.path);
              if (!kind) continue;
              const baseFile = node.path.split('/').pop() || node.path;
              const cleanLabel = baseFile
                .replace(/\.(compressed\.ply|glb|gltf|ply|sog|hdr|png|jpg|jpeg|webp|mp3|ogg|wav|mjs)$/i, '')
                .replace(/[-_.]+/g, ' ')
                .replace(/\b\w/g, (c) => c.toUpperCase());
              items.push({
                id: `pcrepo:${node.path}`,
                name: cleanLabel || baseFile,
                path: node.path,
                kind,
                size: typeof node.size === 'number' ? node.size : 0,
                fileUrl: `/api/assets/playcanvas-repo/file?path=${encodeURIComponent(node.path)}`,
              });
            }
          }
          if (items.length > 0) {
            playCanvasRepoCache = { fetchedAt: Date.now(), items };
          }
        }
      }

      const pool = playCanvasRepoCache?.items ?? [];
      const countsByKind: Record<string, number> = {
        all: pool.length,
        model: 0,
        gsplat: 0,
        hdri: 0,
        'env-atlas': 0,
        texture: 0,
        lut: 0,
        audio: 0,
        script: 0,
      };
      for (const item of pool) {
        countsByKind[item.kind] = (countsByKind[item.kind] || 0) + 1;
      }

      const filtered = pool.filter((item) => {
        if (kindRaw && kindRaw !== 'all') {
          if (kindRaw === 'skies') {
            if (item.kind !== 'hdri' && item.kind !== 'env-atlas') return false;
          } else if (item.kind !== kindRaw) {
            return false;
          }
        }
        if (q) {
          const hay = `${item.name} ${item.path} ${item.kind}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      res.json({
        totalAvailable: pool.length,
        matched: filtered.length,
        countsByKind,
        items: filtered.slice(0, limit),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to load PlayCanvas repository catalog.',
      });
    }
  });

  // Stream & disk-cache official github.com/playcanvas/engine files directly from hardcoded upstream origin
  app.get('/api/assets/playcanvas-repo/file', async (req, res) => {
    try {
      const repoPath = cleanText(req.query.path, 220);
      if (
        !repoPath ||
        repoPath.includes('..') ||
        repoPath.includes('//') ||
        repoPath.includes('\\') ||
        !PLAYCANVAS_REPO_PATH_PATTERN.test(repoPath)
      ) {
        res.status(400).json({ error: 'Invalid PlayCanvas repository asset path.' });
        return;
      }

      const extMatch = repoPath.match(/\.(glb|gltf|bin|ply|sog|hdr|png|jpg|jpeg|webp|mp3|ogg|wav|mjs)$/i);
      const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : '.bin';
      const contentTypeMap: Record<string, string> = {
        '.glb': 'model/gltf-binary',
        '.gltf': 'model/gltf+json',
        '.bin': 'application/octet-stream',
        '.ply': 'application/octet-stream',
        '.sog': 'application/octet-stream',
        '.hdr': 'application/octet-stream',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.webp': 'image/webp',
        '.mp3': 'audio/mpeg',
        '.ogg': 'audio/ogg',
        '.wav': 'audio/wav',
        '.mjs': 'text/javascript; charset=utf-8',
      };
      const contentType = contentTypeMap[ext] || 'application/octet-stream';

      const safeKey = Buffer.from(repoPath).toString('base64url').slice(0, 130);
      const cacheFile = path.resolve(ASSET_CACHE_DIR, `pc_${safeKey}${ext}`);
      if (cacheFile.startsWith(ASSET_CACHE_DIR + path.sep) && fs.existsSync(cacheFile)) {
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.sendFile(cacheFile);
        return;
      }

      const upstreamUrl = `https://raw.githubusercontent.com/playcanvas/engine/main/${repoPath}`;
      const upstream = await fetch(upstreamUrl, {
        headers: { 'User-Agent': 'GameWave-Studio/2.0' },
        signal: AbortSignal.timeout(25000),
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'PlayCanvas repository asset unavailable.' });
        return;
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > 28 * 1024 * 1024) {
        res.status(413).json({ error: 'PlayCanvas asset exceeds 28MB safe streaming limit.' });
        return;
      }

      if (cacheFile.startsWith(ASSET_CACHE_DIR + path.sep)) {
        fs.writeFileSync(cacheFile, buf);
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(502).json({ error: 'Failed to stream PlayCanvas repository asset.' });
    }
  });

  // Generate cover art via Nano Banana (server-side @google/genai)
  app.post('/api/covers/generate', async (req, res) => {
    try {
      const id = cleanText(req.body?.id, 96);
      const cacheVer = cleanText(req.body?.cacheVersion, 12);
      const cacheId = cacheVer && /^[a-z0-9]{1,8}$/i.test(cacheVer) ? `${id}-${cacheVer}` : id;
      const filePath = safeCoverPath(cacheId);
      if (!filePath) {
        res.status(400).json({ error: 'Invalid game template id.' });
        return;
      }

      const force = Boolean(req.body?.force);
      if (!force && fs.existsSync(filePath)) {
        res.json({
          id,
          url: `/api/covers/${cacheId}.png`,
          cached: true,
        });
        return;
      }

      const title = cleanText(req.body?.title, 80) || 'PlayCanvas Game';
      const subtitle = cleanText(req.body?.subtitle, 160);
      const engineName = cleanText(req.body?.engineName, 60) || '3D Game';
      const artCue = cleanText(req.body?.artCue, 460);
      const dimensionRaw = cleanText(req.body?.dimension, 20);
      const dimension =
        dimensionRaw === '2D' || dimensionRaw === 'Interactive' ? dimensionRaw : '3D';
      const accentRaw = cleanText(req.body?.accentHex, 12);
      const accentHex = HEX_PATTERN.test(accentRaw) ? accentRaw : '#FACC15';
      const quality = req.body?.quality === 'pro' ? 'pro' : 'fast';
      const aspectRatio = req.body?.aspectRatio === '3:4' ? '3:4' : '16:9';

      const model =
        quality === 'pro' ? 'gemini-nano-banana-2.1' : 'gemini-3.1-flash-lite-image';

      let task = inFlight.get(cacheId);
      if (!task || force) {
        if (inFlight.size >= 6) {
          res.status(429).json({
            error: 'Cover generator is busy processing other covers. Please try again in a moment.',
          });
          return;
        }
        const prompt = buildCoverPrompt({
          title,
          subtitle,
          engineName,
          dimension,
          accentHex,
          artCue,
          aspectRatio,
        });

        task = (async () => {
          const ai = getGenAiClient();
          const response = await ai.models.generateContent({
            model,
            contents: {
              parts: [{ text: prompt }],
            },
            config: {
              imageConfig: {
                aspectRatio,
                ...(quality === 'pro' ? { imageSize: '1K' } : {}),
              },
            },
          });

          let imageBase64: string | null = null;
          let mimeType = 'image/png';

          const parts = response.candidates?.[0]?.content?.parts ?? [];
          for (const part of parts) {
            if (part.inlineData?.data) {
              imageBase64 = part.inlineData.data;
              mimeType = part.inlineData.mimeType ?? 'image/png';
              break;
            }
          }

          if (!imageBase64) {
            throw new Error('Nano Banana did not return an image payload.');
          }

          const buffer = Buffer.from(imageBase64, 'base64');
          const tmpPath = `${filePath}.tmp`;
          fs.writeFileSync(tmpPath, buffer);
          fs.renameSync(tmpPath, filePath);
          return { mimeType, filePath };
        })();

        inFlight.set(cacheId, task);
      }

      try {
        await task;
      } finally {
        if (inFlight.get(cacheId) === task) {
          inFlight.delete(cacheId);
        }
      }

      res.json({
        id,
        url: `/api/covers/${cacheId}.png?v=${Date.now()}`,
        cached: false,
        model,
      });
    } catch (err: unknown) {
      const rawMessage = err instanceof Error ? err.message : '';
      console.error('Nano Banana cover error:', rawMessage);
      if (/429|RESOURCE_EXHAUSTED|quota/i.test(rawMessage)) {
        res.status(429).json({
          error: 'Nano Banana rate or quota limit reached. Pause Auto Covers or retry shortly.',
        });
      } else if (/403|PERMISSION_DENIED|API_KEY|not configured/i.test(rawMessage)) {
        res.status(403).json({
          error: 'Server Gemini API key is missing or lacks image generation permissions.',
        });
      } else {
        res.status(500).json({ error: 'Unable to generate cover art right now. Please retry.' });
      }
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PlayCanvas Engine v2.24.3 Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
