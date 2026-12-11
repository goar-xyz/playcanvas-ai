import { useEffect, useState } from 'react';
import type { CoverQualityMode, GameTemplate } from '../types/game';
import { buildLockedCoverArtCue, COVER_MANIFEST_VERSION } from '../data/sceneManifest';

export type CoverStatus = 'idle' | 'queued' | 'generating' | 'ready' | 'error';

interface QueueItem {
  template: GameTemplate;
  quality: CoverQualityMode;
  force: boolean;
}

export interface CoverRegistrySnapshot {
  urls: Record<string, string>;
  statuses: Record<string, CoverStatus>;
  readyCount: number;
  activeCount: number;
  queuedCount: number;
  lastError: string | null;
}

class NanoBananaCoverManager {
  private urls: Record<string, string> = {};
  private statuses: Record<string, CoverStatus> = {};
  private queue: QueueItem[] = [];
  private activeCount = 0;
  private readonly maxConcurrency = 2;
  private lastError: string | null = null;
  private hydrated = false;
  private listeners = new Set<() => void>();
  private snapshot: CoverRegistrySnapshot = {
    urls: {},
    statuses: {},
    readyCount: 0,
    activeCount: 0,
    queuedCount: 0,
    lastError: null,
  };

  private emit(): void {
    this.snapshot = {
      urls: { ...this.urls },
      statuses: { ...this.statuses },
      readyCount: Object.keys(this.urls).length,
      activeCount: this.activeCount,
      queuedCount: this.queue.length,
      lastError: this.lastError,
    };
    this.listeners.forEach((fn) => fn());
  }

  public getSnapshot(): CoverRegistrySnapshot {
    return this.snapshot;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    if (!this.hydrated) {
      void this.hydrateFromCache();
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  public async hydrateFromCache(): Promise<void> {
    if (this.hydrated) return;
    this.hydrated = true;
    try {
      const res = await fetch('/api/covers');
      if (!res.ok) return;
      const data = (await res.json()) as { covers?: Record<string, string> };
      if (data.covers) {
        const verSuffix = `-${COVER_MANIFEST_VERSION}`;
        for (const [rawId, url] of Object.entries(data.covers)) {
          if (rawId.endsWith(verSuffix)) {
            const cleanId = rawId.slice(0, -verSuffix.length);
            this.urls[cleanId] = url;
            this.statuses[cleanId] = 'ready';
          }
        }
        this.emit();
      }
    } catch {
      // Cache hydration is opportunistic; generation endpoints still work on demand
    }
  }

  public queueCovers(
    templates: GameTemplate[],
    quality: CoverQualityMode,
    options?: { force?: boolean; prioritize?: boolean }
  ): void {
    const force = Boolean(options?.force);
    const prioritize = Boolean(options?.prioritize);
    let added = false;

    for (const template of templates) {
      const currentStatus = this.statuses[template.id];
      if (!force && (this.urls[template.id] || currentStatus === 'queued' || currentStatus === 'generating')) {
        continue;
      }
      if (force && currentStatus === 'generating') continue;

      // Remove existing queued duplicate if prioritizing/forcing
      const existingIdx = this.queue.findIndex((q) => q.template.id === template.id);
      if (existingIdx !== -1) {
        this.queue.splice(existingIdx, 1);
      }

      const item: QueueItem = { template, quality, force };
      if (prioritize) {
        this.queue.unshift(item);
      } else {
        this.queue.push(item);
      }
      this.statuses[template.id] = 'queued';
      added = true;
    }

    if (added) {
      this.emit();
      this.pumpQueue();
    }
  }

  public clearQueue(): void {
    for (const item of this.queue) {
      if (this.statuses[item.template.id] === 'queued') {
        this.statuses[item.template.id] = this.urls[item.template.id] ? 'ready' : 'idle';
      }
    }
    this.queue = [];
    this.emit();
  }

  public clearError(): void {
    this.lastError = null;
    this.emit();
  }

  private pumpQueue(): void {
    while (this.activeCount < this.maxConcurrency && this.queue.length > 0) {
      const next = this.queue.shift();
      if (!next) break;
      void this.runGeneration(next);
    }
  }

  private async runGeneration(item: QueueItem): Promise<void> {
    const { template, quality, force } = item;
    this.activeCount += 1;
    this.statuses[template.id] = 'generating';
    this.emit();

    try {
      const res = await fetch('/api/covers/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: template.id,
          cacheVersion: COVER_MANIFEST_VERSION,
          title: template.title,
          subtitle: template.subtitle,
          engineName: template.engineName,
          dimension: template.dimension,
          artCue: buildLockedCoverArtCue(template),
          accentHex: template.palette.accent,
          primaryHex: template.palette.primary,
          quality,
          aspectRatio: '3:4',
          force,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };

      if (!res.ok || !data.url) {
        const msg = data.error || `Cover generation failed (HTTP ${res.status})`;
        this.statuses[template.id] = 'error';
        this.lastError = msg;
        // Stop draining auto-queue on quota or auth errors to avoid flooding
        if (res.status === 429 || res.status === 401 || res.status === 403 || res.status === 503) {
          this.clearQueue();
        }
      } else {
        // Bust browser image cache when regenerating
        const cacheBusted = force ? `${data.url}?v=${Date.now()}` : data.url;
        this.urls[template.id] = cacheBusted;
        this.statuses[template.id] = 'ready';
        this.lastError = null;
      }
    } catch (err) {
      this.statuses[template.id] = 'error';
      this.lastError = err instanceof Error ? err.message : 'Network error generating cover art';
    } finally {
      this.activeCount = Math.max(0, this.activeCount - 1);
      this.emit();
      this.pumpQueue();
    }
  }
}

export const coverManager = new NanoBananaCoverManager();

export function useCoverRegistry(): CoverRegistrySnapshot {
  const [snap, setSnap] = useState<CoverRegistrySnapshot>(() => coverManager.getSnapshot());
  useEffect(() => {
    setSnap(coverManager.getSnapshot());
    return coverManager.subscribe(() => {
      setSnap(coverManager.getSnapshot());
    });
  }, []);
  return snap;
}
