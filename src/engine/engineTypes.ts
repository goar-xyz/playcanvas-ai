import type * as pc from 'playcanvas';
import type {
  GamePhase,
  GameTemplate,
  HudSnapshot,
  StudioConfig,
  UnifiedInputState,
} from '../types/game';
import type { PbrFactory, ParticlePool } from './pbrFactory';

export interface EngineContext {
  app: pc.AppBase;
  worldRoot: pc.Entity;
  camera: pc.Entity;
  template: GameTemplate;
  studio: StudioConfig;
  pbr: PbrFactory;
  particles: ParticlePool;
  isSoftwareGl: boolean;
  triggerShake: (intensity: number) => void;
  triggerHitstop: (seconds: number) => void;
  reportHud: (partial: Partial<HudSnapshot>) => void;
  finishRun: (outcome: 'gameover' | 'victory', finalScore: number, bannerText?: string) => void;
}

export interface PlayableEngineModule {
  mount(ctx: EngineContext): void;
  startRun(): void;
  update(dt: number, input: UnifiedInputState, phase: GamePhase): void;
  applyStudio(config: StudioConfig): void;
  dispose(): void;
}

export function createSeededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}
