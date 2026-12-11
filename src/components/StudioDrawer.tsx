import React, { useState } from 'react';
import {
  Box,
  Camera,
  ChevronDown,
  Image as ImageIcon,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
  Sun,
  Trash2,
  Smartphone,
} from 'lucide-react';
import { coverManager, useCoverRegistry } from '../store/coverManager';
import type {
  CameraRigMode,
  CoverQualityMode,
  GameTemplate,
  LightingPresetId,
  MaterialFinishId,
  SavedRemix,
  StudioConfig,
  TouchControlMode,
} from '../types/game';

interface StudioDrawerProps {
  open: boolean;
  template: GameTemplate;
  config: StudioConfig;
  remixes: SavedRemix[];
  touchMode: TouchControlMode;
  touchOpacity: number;
  coverQuality: CoverQualityMode;
  isPlayCanvasActive?: boolean;
  ssaoEnabled?: boolean;
  hdrBloomEnabled?: boolean;
  ammoReady?: boolean;
  activeScripts?: string[];
  onClose: () => void;
  onChangeConfig: (next: StudioConfig) => void;
  onResetConfig: () => void;
  onSaveRemix: (name: string) => void;
  onApplyRemix: (remix: SavedRemix) => void;
  onDeleteRemix: (remixId: string) => void;
  onChangeTouch: (mode: TouchControlMode, opacity: number) => void;
  onToggleSsao?: (enabled: boolean) => void;
  onToggleHdrBloom?: (enabled: boolean) => void;
  onToggleScript?: (scriptId: string, label: string) => void;
  onDropPhysicsProp?: () => void;
}

const FINISH_OPTIONS: Array<{ id: MaterialFinishId; label: string; swatch: string }> = [
  { id: 'obsidian-matte', label: 'Obsidian', swatch: '#1C222D' },
  { id: 'brushed-titanium', label: 'Titanium', swatch: '#8D99AE' },
  { id: 'anodized-gold', label: 'Brass Gold', swatch: '#D4A143' },
  { id: 'ceramic-gloss', label: 'Ceramic', swatch: '#DCE5F0' },
  { id: 'carbon-grid', label: 'Carbon', swatch: '#28303B' },
];

const LIGHTING_OPTIONS: Array<{ id: LightingPresetId; label: string }> = [
  { id: 'atelier-warm', label: 'Atelier Warm' },
  { id: 'tungsten-cool', label: 'Tungsten Cool' },
  { id: 'solar-forge', label: 'Solar Forge' },
  { id: 'deep-eclipse', label: 'Deep Eclipse' },
];

const ACCENT_SWATCHES = [
  '#F59E0B',
  '#38BDF8',
  '#10B981',
  '#F43F5E',
  '#C084FC',
  '#A3E635',
  '#FB923C',
  '#F8FAFC',
];

const CAMERA_MODES: Array<{ id: CameraRigMode; label: string }> = [
  { id: 'standard', label: 'Standard' },
  { id: 'dynamic', label: 'Dynamic' },
  { id: 'overhead', label: 'Overhead' },
];

type StudioTab = 'materials' | 'lighting' | 'physics' | 'controls' | 'remixes';

export const StudioDrawer: React.FC<StudioDrawerProps> = ({
  open,
  template,
  config,
  remixes,
  touchMode,
  touchOpacity,
  coverQuality,
  isPlayCanvasActive = false,
  ssaoEnabled = true,
  hdrBloomEnabled = true,
  ammoReady = true,
  activeScripts = [],
  onClose,
  onChangeConfig,
  onResetConfig,
  onSaveRemix,
  onApplyRemix,
  onDeleteRemix,
  onChangeTouch,
  onToggleSsao,
  onToggleHdrBloom,
  onToggleScript,
  onDropPhysicsProp,
}) => {
  const [tab, setTab] = useState<StudioTab>('materials');
  const [remixName, setRemixName] = useState('');
  const covers = useCoverRegistry();

  if (!open) return null;

  const templateRemixes = remixes.filter((r) => r.templateId === template.id);
  const currentCover = covers.urls[template.id];
  const coverStatus = covers.statuses[template.id];
  const isGeneratingCover = coverStatus === 'generating' || coverStatus === 'queued';

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveRemix(remixName || `${template.title} Custom`);
    setRemixName('');
  };

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-3 sm:px-6 sm:pb-5 pointer-events-none"
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
    >
      <div className="pointer-events-auto w-full max-w-[920px] rounded-2xl border border-white/12 bg-[#0D1017]/96 text-[#F5F7FA] shadow-2xl overflow-hidden">
        {/* Top Drawer Bar */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-white/10">
          <div className="flex items-center gap-1 overflow-x-auto atelier-scroll">
            {(
              [
                { id: 'materials', label: 'Materials & Art', icon: Layers },
                { id: 'lighting', label: 'Lighting', icon: Sun },
                { id: 'physics', label: 'Physics & Cam', icon: Sliders },
                { id: 'controls', label: 'Touch HUD', icon: Smartphone },
                { id: 'remixes', label: `Remixes (${templateRemixes.length})`, icon: Save },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-[#090B10] font-semibold'
                      : 'text-[#9BA5B8] hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onResetConfig}
              title="Reset to template defaults"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-[#9BA5B8] hover:text-white hover:bg-white/[0.06] whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Hide Studio Controls"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-white bg-white/[0.08] hover:bg-white/[0.14] whitespace-nowrap cursor-pointer"
            >
              <ChevronDown className="w-4 h-4" />
              <span className="hidden sm:inline">Hide</span>
            </button>
          </div>
        </div>

        {/* Active Studio Panel */}
        <div className="p-4 max-h-[42vh] overflow-y-auto atelier-scroll">
          {tab === 'materials' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div>
                <div className="text-xs text-[#8E98AC] mb-2.5">PBR Surface Finish</div>
                <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-3 gap-2">
                  {FINISH_OPTIONS.map((f) => {
                    const active = config.finishId === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => onChangeConfig({ ...config, finishId: f.id })}
                        className={`flex flex-col items-center gap-1.5 p-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                          active
                            ? 'border-amber-500 bg-amber-500/12 text-white'
                            : 'border-white/10 bg-white/[0.02] text-[#A2ACC0] hover:border-white/25'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-full border border-white/25"
                          style={{ backgroundColor: f.swatch }}
                        />
                        <span className="whitespace-nowrap text-[11px]">{f.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-xs text-[#8E98AC] mb-2.5">Emissive Accent Hue</div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {ACCENT_SWATCHES.map((hex) => {
                    const active = config.accentHex.toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Set accent ${hex}`}
                        onClick={() => onChangeConfig({ ...config, accentHex: hex })}
                        className={`w-9 h-9 rounded-full border-2 transition-transform cursor-pointer ${
                          active ? 'border-white scale-110' : 'border-white/15 hover:scale-105'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-[#8E98AC] mb-2">
                  <span className="flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                    <span>Nano Banana Cover Art</span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      coverManager.queueCovers([template], coverQuality, {
                        force: Boolean(currentCover),
                        prioritize: true,
                      })
                    }
                    className="flex items-center gap-1 text-amber-400 hover:text-amber-300 font-medium cursor-pointer"
                  >
                    {isGeneratingCover ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3 h-3" />
                    )}
                    <span>{currentCover ? 'Regenerate' : 'Generate'}</span>
                  </button>
                </div>
                <div className="aspect-[16/9] w-full rounded-xl overflow-hidden border border-white/12 bg-[#141822] flex items-center justify-center">
                  {currentCover ? (
                    <img
                      src={currentCover}
                      alt={`${template.title} cover art`}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[11px] text-[#8E98AC] px-3 text-center">
                      {isGeneratingCover
                        ? 'Rendering Nano Banana cover art...'
                        : 'Click Generate to render custom Nano Banana cover art'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'lighting' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <div className="text-xs text-[#8E98AC] mb-2.5">Three-Point Studio Lighting Rig</div>
                <div className="grid grid-cols-2 gap-2">
                  {LIGHTING_OPTIONS.map((l) => {
                    const active = config.lightingId === l.id;
                    return (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => onChangeConfig({ ...config, lightingId: l.id })}
                        className={`px-3 py-2.5 rounded-xl border text-xs font-medium text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-amber-500 bg-amber-500/14 text-white'
                            : 'border-white/10 bg-white/[0.02] text-[#A2ACC0] hover:border-white/25'
                        }`}
                      >
                        {l.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-[#8E98AC]">ACES Exposure</span>
                    <span className="font-mono-num text-white">{config.exposure.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.75}
                    max={1.75}
                    step={0.05}
                    value={config.exposure}
                    onChange={(e) =>
                      onChangeConfig({ ...config, exposure: parseFloat(e.target.value) })
                    }
                    className="atelier-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-[#8E98AC]">Atmospheric Horizon Fog</span>
                    <span className="font-mono-num text-white">
                      {Math.round(config.fogScale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={config.fogScale}
                    onChange={(e) =>
                      onChangeConfig({ ...config, fogScale: parseFloat(e.target.value) })
                    }
                    className="atelier-slider"
                  />
                </div>
              </div>

              {isPlayCanvasActive && (
                <div className="md:col-span-2 pt-3 border-t border-white/10 space-y-2">
                  <div className="text-xs text-[#8E98AC]">
                    PlayCanvas Engine v2 CameraFrame HDR Pipeline &amp; Official ESM Scripts
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {onToggleSsao && (
                      <button
                        type="button"
                        onClick={() => onToggleSsao(!ssaoEnabled)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                          ssaoEnabled
                            ? 'border-amber-500 bg-amber-500/16 text-white'
                            : 'border-white/10 text-[#9BA5B8] hover:text-white'
                        }`}
                      >
                        SSAO Occlusion: {ssaoEnabled ? 'On' : 'Off'}
                      </button>
                    )}
                    {onToggleHdrBloom && (
                      <button
                        type="button"
                        onClick={() => onToggleHdrBloom(!hdrBloomEnabled)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                          hdrBloomEnabled
                            ? 'border-amber-500 bg-amber-500/16 text-white'
                            : 'border-white/10 text-[#9BA5B8] hover:text-white'
                        }`}
                      >
                        ACES2 HDR Bloom: {hdrBloomEnabled ? 'On' : 'Off'}
                      </button>
                    )}
                    {onToggleScript &&
                      [
                        { id: 'pc-script-dynamic-sky', label: 'Dynamic Sky' },
                        { id: 'pc-script-auto-exposure', label: 'Auto-Exposure' },
                        { id: 'pc-script-grid', label: 'World Grid' },
                        { id: 'pc-script-shadow-catcher', label: 'Shadow Catcher' },
                      ].map((s) => {
                        const on = activeScripts.includes(s.id);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => onToggleScript(s.id, s.label)}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                              on
                                ? 'border-emerald-400 bg-emerald-500/18 text-emerald-200'
                                : 'border-white/10 text-[#9BA5B8] hover:text-white'
                            }`}
                          >
                            {s.label}: {on ? 'Active' : 'Off'}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'physics' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-[#8E98AC]">Simulation Speed Scale</span>
                    <span className="font-mono-num text-white">{config.speedScale.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.65}
                    max={1.5}
                    step={0.05}
                    value={config.speedScale}
                    onChange={(e) =>
                      onChangeConfig({ ...config, speedScale: parseFloat(e.target.value) })
                    }
                    className="atelier-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-[#8E98AC]">Gravity / Impulse Scale</span>
                    <span className="font-mono-num text-white">
                      {config.gravityScale.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.65}
                    max={1.5}
                    step={0.05}
                    value={config.gravityScale}
                    onChange={(e) =>
                      onChangeConfig({ ...config, gravityScale: parseFloat(e.target.value) })
                    }
                    className="atelier-slider"
                  />
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-[#8E98AC]">Camera Field of View</span>
                    <span className="font-mono-num text-white">{Math.round(config.cameraFov)}°</span>
                  </div>
                  <input
                    type="range"
                    min={46}
                    max={84}
                    step={1}
                    value={config.cameraFov}
                    onChange={(e) =>
                      onChangeConfig({ ...config, cameraFov: parseFloat(e.target.value) })
                    }
                    className="atelier-slider"
                  />
                </div>
                <div>
                  <div className="flex items-center gap-1.5 text-xs text-[#8E98AC] mb-2">
                    <Camera className="w-3.5 h-3.5" />
                    <span>Camera Rig Mode</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {CAMERA_MODES.map((m) => {
                      const active = config.cameraMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onChangeConfig({ ...config, cameraMode: m.id })}
                          className={`px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                            active
                              ? 'border-amber-500 bg-amber-500/14 text-white'
                              : 'border-white/10 text-[#9BA5B8] hover:text-white'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {isPlayCanvasActive && onDropPhysicsProp && (
                <div className="md:col-span-2 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[#9BA5B8]">
                    <span className="font-semibold text-white">Ammo.js WASM 3D RigidBody Physics:</span>{' '}
                    {ammoReady ? 'Active (-9.81 m/s² gravity & collision floor)' : 'Standby'}
                  </div>
                  <button
                    type="button"
                    onClick={onDropPhysicsProp}
                    className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#090B10] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Box className="w-3.5 h-3.5" />
                    <span>Drop Dynamic Physics Prop</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'controls' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <div className="text-xs text-[#8E98AC] mb-2">Transparent Touch Controls</div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'auto', label: 'Auto Detect' },
                      { id: 'always', label: 'Always On' },
                      { id: 'hidden', label: 'Hidden' },
                    ] as const
                  ).map((opt) => {
                    const active = touchMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeTouch(opt.id, touchOpacity)}
                        className={`px-3 py-2.5 rounded-lg border text-xs font-medium cursor-pointer ${
                          active
                            ? 'border-amber-500 bg-amber-500/14 text-white'
                            : 'border-white/10 text-[#9BA5B8] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[#8E98AC]">Idle Touch Control Opacity</span>
                  <span className="font-mono-num text-white">
                    {Math.round(touchOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.18}
                  max={0.72}
                  step={0.02}
                  value={touchOpacity}
                  onChange={(e) => onChangeTouch(touchMode, parseFloat(e.target.value))}
                  className="atelier-slider"
                />
                <p className="text-[11px] text-[#8E98AC] mt-2">
                  Transparent controls brighten automatically on touch and never block WebGL framing.
                </p>
              </div>
            </div>
          )}

          {tab === 'remixes' && (
            <div className="space-y-4">
              <form onSubmit={handleSave} className="flex items-center gap-2">
                <input
                  type="text"
                  value={remixName}
                  onChange={(e) => setRemixName(e.target.value)}
                  placeholder={`Name custom preset for ${template.title}...`}
                  className="flex-1 px-3 py-2 rounded-lg bg-[#141822] border border-white/12 text-xs text-white placeholder:text-[#6E788C] focus:outline-none focus:border-amber-500"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-amber-500 text-[#090B10] text-xs font-semibold hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Save Preset
                </button>
              </form>

              {templateRemixes.length === 0 ? (
                <p className="text-xs text-[#8E98AC]">
                  Tune materials, lighting, or physics in the tabs above, then save your custom design preset locally.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {templateRemixes.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-white/10 bg-white/[0.03]"
                    >
                      <button
                        type="button"
                        onClick={() => onApplyRemix(r)}
                        className="flex items-center gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0"
                          style={{ backgroundColor: r.config.accentHex }}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-white truncate">{r.name}</div>
                          <div className="text-[11px] text-[#8E98AC] truncate">
                            {r.config.finishId} · {r.config.speedScale.toFixed(1)}x
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete preset ${r.name}`}
                        onClick={() => onDeleteRemix(r.id)}
                        className="p-1.5 rounded-lg text-[#8E98AC] hover:text-rose-400 hover:bg-white/[0.05] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
