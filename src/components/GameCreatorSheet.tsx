import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Music,
  Sparkles,
  User as UserIcon,
  X,
  Zap,
} from 'lucide-react';
import type { BuilderMode, BuiltGameDraft } from '../types/social';

interface GameCreatorSheetProps {
  open: boolean;
  initialPrompt?: string;
  initialMode?: BuilderMode;
  existingProCode?: string;
  remixTitle?: string;
  selectedAssets?: string[];
  selectedHdri?: string;
  onClose: () => void;
  onOpenAssetLibrary?: () => void;
  onGameBuilt: (draft: BuiltGameDraft) => void;
}

const IMAGE_STYLES = [
  { id: 'cinematic-3d', label: 'Cinematic 3D' },
  { id: 'vibrant-arcade', label: 'Vibrant Arcade' },
  { id: 'noir-neon', label: 'Noir Neon' },
  { id: 'retro-pixel', label: 'Retro Pixel' },
];

const AUDIO_MOODS = [
  { id: 'synthwave', label: 'Synthwave' },
  { id: 'stadium', label: 'Stadium' },
  { id: 'neon-arcade', label: 'Neon Arcade' },
  { id: 'ambient', label: 'Ambient' },
];

const AVATAR_PRESETS = [
  { id: 'ferrari', label: 'Ferrari 458' },
  { id: 'car-concept', label: 'Concept Hypercar' },
  { id: 'soldier', label: 'Tactical Soldier' },
  { id: 'xbot', label: 'Xbot Striker' },
  { id: 'robot', label: 'Expressive Mech' },
  { id: 'dragon', label: 'Crystal Dragon' },
  { id: 'ion-drive', label: 'Ion Starship' },
  { id: 'littlest-tokyo', label: 'Tokyo District' },
  { id: 'horse', label: 'Galloping Horse' },
  { id: 'fox', label: 'Wild Fox' },
];

const PROMPT_IDEAS = [
  'Tactical 3D rooftop drone arena shooter with cover crates and laser rifles.',
  'Midnight Ferrari 458 coastal highway drift with glowing boost pads.',
  'Neon street basketball buzzer-beater shootaround under stadium lights.',
  'High-speed rooftop skateboard parkour with grind rails and big air.',
];

type AttachmentPanel = 'none' | 'image' | 'audio' | 'avatar';

export const GameCreatorSheet: React.FC<GameCreatorSheetProps> = ({
  open,
  initialPrompt = '',
  initialMode = 'pro',
  existingProCode = '',
  remixTitle = '',
  selectedAssets = [],
  selectedHdri = '',
  onClose,
  onOpenAssetLibrary,
  onGameBuilt,
}) => {
  const [mode, setMode] = useState<BuilderMode>(initialMode);
  const [prompt, setPrompt] = useState(initialPrompt);
  const [imageStyle, setImageStyle] = useState('cinematic-3d');
  const [audioMood, setAudioMood] = useState('synthwave');
  const [avatarPreset, setAvatarPreset] = useState('ferrari');
  const [activeTray, setActiveTray] = useState<AttachmentPanel>('none');
  const [building, setBuilding] = useState(false);
  const [buildStep, setBuildStep] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [providerLabel, setProviderLabel] = useState('PlayCanvas Agent · llms.txt');
  const [listening, setListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    if (open) {
      if (initialPrompt) setPrompt(initialPrompt);
      setMode(initialMode);
      setErrorMsg(null);
    }
  }, [open, initialPrompt, initialMode]);

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    setSpeechSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
  }, []);

  useEffect(() => {
    if (!open) return;
    fetch('/api/ai/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { primaryModel?: string } | null) => {
        if (data?.primaryModel) setProviderLabel(data.primaryModel);
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const toggleVoiceInput = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setPrompt((prev) => `${prev ? `${prev.trim()} ` : ''}${transcript}`.slice(0, 600));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleBuild = async () => {
    const cleanPrompt = prompt.trim();
    if (cleanPrompt.length < 4) {
      setErrorMsg('Describe your game idea first (at least a few words).');
      return;
    }

    setBuilding(true);
    setErrorMsg(null);
    setBuildStep(
      mode === 'pro'
        ? existingProCode
          ? 'Updating PlayCanvas 3D game with llms.txt & HTMLZ 1,920...'
          : 'Searching HTMLZ 1,920 assets & coding PlayCanvas 3D world...'
        : 'Tuning PlayCanvas Engine v2 3D world...'
    );

    try {
      const res = await fetch('/api/ai/build-game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          prompt: cleanPrompt,
          imageStyle,
          audioMood,
          avatarPreset,
          selectedAssets,
          selectedHdri,
          ...(mode === 'pro' && existingProCode ? { existingCode: existingProCode } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<BuiltGameDraft> & { error?: string };

      if (!res.ok || !data.title) {
        throw new Error(data.error || `Game builder failed (HTTP ${res.status})`);
      }

      const draftId = `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      setBuildStep('Generating portrait cover artwork...');

      let coverUrl = '';
      try {
        const coverRes = await fetch('/api/covers/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: draftId,
            title: data.title,
            subtitle: data.subtitle || cleanPrompt.slice(0, 120),
            engineName: data.engineName || 'PlayCanvas Engine',
            dimension: data.dimension || '3D',
            artCue: data.quickConfig?.artCue || cleanPrompt.slice(0, 160),
            accentHex: data.accentHex || '#FACC15',
            quality: 'fast',
            aspectRatio: '3:4',
          }),
        });
        if (coverRes.ok) {
          const cData = (await coverRes.json()) as { url?: string };
          if (cData.url) coverUrl = cData.url;
        }
      } catch {
        // Resilient fallback cover is shown automatically
      }

      const draft: BuiltGameDraft = {
        id: draftId,
        mode: data.mode === 'pro' ? 'pro' : 'quick',
        title: data.title,
        subtitle: data.subtitle || cleanPrompt.slice(0, 140),
        prompt: cleanPrompt,
        engineId: data.engineId || 'velocity-drift',
        engineName: data.engineName || 'PlayCanvas Engine',
        dimension: data.dimension === '2D' || data.dimension === 'Interactive' ? data.dimension : '3D',
        accentHex: data.accentHex || '#FACC15',
        audioMood,
        avatarPreset,
        modelProvider: data.modelProvider || providerLabel,
        coverUrl,
        quickConfig: data.quickConfig || {},
        proHtmlCode: data.proHtmlCode || '',
      };

      onGameBuilt(draft);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to build game right now.');
    } finally {
      setBuilding(false);
      setBuildStep('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col sm:items-center sm:justify-center bg-[#12141B] sm:bg-black/75 sm:backdrop-blur-sm sm:p-4">
      <div className="w-full h-full sm:h-auto sm:max-w-xl flex flex-col bg-[#14161D] sm:rounded-[32px] overflow-hidden sm:border sm:border-white/10 shadow-2xl">
        {/* Vibrant Warm-Yellow Quick / Pro Prompt Canvas */}
        <div
          className="flex-1 sm:flex-none sm:min-h-[430px] flex flex-col justify-between rounded-b-[32px] px-5 pt-4 pb-5 text-[#14161D]"
          style={{
            background: 'linear-gradient(180deg, #FEF48E 0%, #FDF07A 58%, #FCE855 100%)',
            paddingTop: 'max(1rem, env(safe-area-inset-top))',
          }}
        >
          {/* Top Row: Close X + Centered Quick | Pro Switch */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close creator"
              className="min-h-[44px] min-w-[44px] rounded-full bg-black/10 hover:bg-black/16 text-[#14161D] flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center p-1 rounded-full bg-black/10">
              <button
                type="button"
                onClick={() => setMode('quick')}
                disabled={building}
                className={`min-h-[38px] px-4 rounded-full text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'quick'
                    ? 'bg-[#14161D] text-[#FDF07A] shadow-sm'
                    : 'text-[#14161D]/80 hover:text-[#14161D]'
                }`}
              >
                <Zap className="w-3.5 h-3.5 fill-current" />
                <span>Quick</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('pro')}
                disabled={building}
                className={`min-h-[38px] px-4 rounded-full text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'pro'
                    ? 'bg-[#14161D] text-[#FDF07A] shadow-sm'
                    : 'text-[#14161D]/80 hover:text-[#14161D]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Pro</span>
              </button>
            </div>

            <div className="min-w-[44px]" aria-hidden="true" />
          </div>

          {/* Center Large Expressive Prompt Input */}
          <div className="flex-1 flex flex-col justify-start mt-6">
            {mode === 'pro' && existingProCode && remixTitle && (
              <div className="mb-2 text-xs font-semibold text-[#14161D]/80">
                Remixing PlayCanvas 3D game: <span className="underline">{remixTitle}</span>
              </div>
            )}
            <div className="relative flex-1 flex flex-col">
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value.slice(0, 600))}
                disabled={building}
                placeholder={
                  mode === 'pro' && existingProCode
                    ? 'Describe what to change (e.g., add turbo ramps, night sky, and moving drones)...'
                    : 'Midnight Ferrari 458 coastal highway drift with glowing boost pads and jumps.'
                }
                rows={5}
                className="w-full flex-1 bg-transparent text-[#14161D] placeholder:text-[#14161D]/45 text-2xl sm:text-[26px] font-medium leading-snug tracking-tight resize-none focus:outline-none pr-10"
              />

              {speechSupported && (
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  disabled={building}
                  aria-label={listening ? 'Stop voice dictation' : 'Voice prompt dictation'}
                  className={`absolute right-0 top-1 min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    listening
                      ? 'bg-[#14161D] text-[#FDF07A]'
                      : 'bg-black/8 hover:bg-black/14 text-[#14161D]/75'
                  }`}
                >
                  {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>
              )}
            </div>

            {/* Quick Inspiration Prompts when empty */}
            {!prompt.trim() && !building && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {PROMPT_IDEAS.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => setPrompt(idea)}
                    className="text-left text-xs font-medium px-3 py-1.5 rounded-xl bg-black/8 hover:bg-black/14 text-[#14161D]/85 transition-colors cursor-pointer line-clamp-1 max-w-full"
                  >
                    {idea}
                  </button>
                ))}
              </div>
            )}

            {errorMsg && (
              <div className="mt-3 rounded-xl bg-[#14161D] text-rose-300 px-3.5 py-2.5 text-xs font-medium">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Bottom Row of Yellow Canvas: Mode hint + Dark Obsidian Send CTA */}
          <div className="mt-4 flex items-end justify-between gap-3">
            <div className="text-xs font-medium text-[#14161D]/70 leading-snug">
              {building ? (
                <span className="flex items-center gap-2 text-[#14161D] font-semibold">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>{buildStep}</span>
                </span>
              ) : (
                <span>
                  {mode === 'quick'
                    ? 'Quick builds on PlayCanvas Engine v2 · 26 3D worlds'
                    : 'Pro codes custom PlayCanvas 3D games · llms.txt + HTMLZ 1,920'}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleBuild}
              disabled={building || prompt.trim().length < 4}
              className="min-h-[48px] px-7 rounded-2xl bg-[#14161D] hover:bg-[#232734] disabled:opacity-45 text-white font-display text-sm font-bold tracking-wide flex items-center justify-center gap-2 transition-transform active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {building ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Building</span>
                </>
              ) : (
                <span>Send</span>
              )}
            </button>
          </div>
        </div>

        {/* Lower Dark Obsidian Attachment Tray (Image · Audio · Avatar) */}
        <div
          className="bg-[#14161D] px-4 pt-3.5 pb-4 space-y-3"
          style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        >
          {activeTray !== 'none' && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1 atelier-scroll">
              {activeTray === 'image' &&
                IMAGE_STYLES.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setImageStyle(opt.id)}
                    className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      imageStyle === opt.id
                        ? 'bg-[#FACC15] text-[#14161D]'
                        : 'bg-[#1F2330] text-[#CBD5E1] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              {activeTray === 'audio' &&
                AUDIO_MOODS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAudioMood(opt.id)}
                    className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      audioMood === opt.id
                        ? 'bg-[#FACC15] text-[#14161D]'
                        : 'bg-[#1F2330] text-[#CBD5E1] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              {activeTray === 'avatar' &&
                AVATAR_PRESETS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAvatarPreset(opt.id)}
                    className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      avatarPreset === opt.id
                        ? 'bg-[#FACC15] text-[#14161D]'
                        : 'bg-[#1F2330] text-[#CBD5E1] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
            </div>
          )}

          {(selectedAssets.length > 0 || selectedHdri) && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#1C202C] border border-[#FACC15]/30 text-xs text-[#CBD5E1]">
              <span className="truncate">
                3D Vault: <strong className="text-[#FACC15]">{selectedAssets.length}</strong> attached
                {selectedHdri ? ` · Sky: ${selectedHdri.split('/').pop()}` : ''}
              </span>
              {onOpenAssetLibrary && (
                <button
                  type="button"
                  onClick={onOpenAssetLibrary}
                  className="text-[#FACC15] font-semibold shrink-0 hover:underline cursor-pointer"
                >
                  Edit
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => setActiveTray((t) => (t === 'image' ? 'none' : 'image'))}
              className={`min-h-[48px] px-2.5 rounded-2xl text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeTray === 'image'
                  ? 'bg-[#2A2F40] text-[#FACC15]'
                  : 'bg-[#1E222E] hover:bg-[#252A38] text-white'
              }`}
            >
              <ImageIcon className="w-4 h-4 shrink-0" />
              <span>Style</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTray((t) => (t === 'audio' ? 'none' : 'audio'))}
              className={`min-h-[48px] px-2.5 rounded-2xl text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeTray === 'audio'
                  ? 'bg-[#2A2F40] text-[#FACC15]'
                  : 'bg-[#1E222E] hover:bg-[#252A38] text-white'
              }`}
            >
              <Music className="w-4 h-4 shrink-0" />
              <span>Audio</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTray((t) => (t === 'avatar' ? 'none' : 'avatar'))}
              className={`min-h-[48px] px-2.5 rounded-2xl text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeTray === 'avatar'
                  ? 'bg-[#2A2F40] text-[#FACC15]'
                  : 'bg-[#1E222E] hover:bg-[#252A38] text-white'
              }`}
            >
              <UserIcon className="w-4 h-4 shrink-0" />
              <span>Hero</span>
            </button>

            <button
              type="button"
              onClick={onOpenAssetLibrary}
              className={`min-h-[48px] px-2.5 rounded-2xl text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                selectedAssets.length > 0
                  ? 'bg-[#2A2F40] text-[#FACC15] border border-[#FACC15]/40'
                  : 'bg-[#1E222E] hover:bg-[#252A38] text-white'
              }`}
            >
              <Box className="w-4 h-4 shrink-0" />
              <span>Vault</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
