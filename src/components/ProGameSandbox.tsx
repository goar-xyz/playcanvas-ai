import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Loader2, Wrench, X } from 'lucide-react';

interface ProGameSandboxProps {
  title: string;
  htmlCode: string;
  runKey: number;
  fixing?: boolean;
  onScoreUpdate?: (score: number) => void;
  onRunFinished?: (outcome: 'gameover' | 'victory', finalScore: number) => void;
  onAutoFix?: (errorMessage: string) => void;
}

function injectLocalBaseHref(rawHtml: string): string {
  if (!rawHtml || typeof window === 'undefined') return rawHtml;
  const origin = window.location.origin;
  if (!origin || origin === 'null') return rawHtml;
  const baseTag = `<base href="${origin}/" />`;
  if (/<base\s/i.test(rawHtml)) return rawHtml;
  if (/<head[^>]*>/i.test(rawHtml)) {
    return rawHtml.replace(/<head([^>]*)>/i, `<head$1>\n  ${baseTag}`);
  }
  return `${baseTag}\n${rawHtml}`;
}

export const ProGameSandbox: React.FC<ProGameSandboxProps> = ({
  title,
  htmlCode,
  runKey,
  fixing = false,
  onScoreUpdate,
  onRunFinished,
  onAutoFix,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const finishedRef = useRef(false);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  const hydratedSrcDoc = useMemo(() => injectLocalBaseHref(htmlCode), [htmlCode]);

  useEffect(() => {
    finishedRef.current = false;
    setRuntimeError(null);
  }, [htmlCode, runKey]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const frameWin = iframeRef.current?.contentWindow;
      if (!frameWin || event.source !== frameWin) return;
      const data = event.data as Record<string, unknown> | null;
      if (!data || typeof data.type !== 'string') return;

      if (data.type === 'GAMEWAVE_ERROR') {
        const msg = typeof data.message === 'string' ? data.message.trim() : 'PlayCanvas runtime error.';
        if (msg) setRuntimeError(msg.slice(0, 420));
        return;
      }

      if (data.type !== 'GAMEWAVE_SCORE') return;

      const rawScore = Number(data.score);
      if (!Number.isFinite(rawScore)) return;
      const safeScore = Math.max(0, Math.min(100000000, Math.floor(rawScore)));

      onScoreUpdate?.(safeScore);

      if ((data.gameOver === true || data.victory === true) && !finishedRef.current) {
        finishedRef.current = true;
        onRunFinished?.(data.victory === true ? 'victory' : 'gameover', safeScore);
      } else if (data.gameOver === false && data.victory === false) {
        finishedRef.current = false;
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onScoreUpdate, onRunFinished]);

  return (
    <div className="relative w-full h-full bg-[#090B10]">
      <iframe
        key={`${runKey}-${title}`}
        ref={iframeRef}
        title={title}
        srcDoc={hydratedSrcDoc}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        className="w-full h-full border-0 block bg-[#090B10]"
      />

      {runtimeError && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,520px)] rounded-2xl border border-rose-400/40 bg-[#12151E]/95 p-4 text-white shadow-2xl backdrop-blur-md">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-rose-200">PlayCanvas Runtime Error</div>
              <p className="text-xs text-[#CBD5E1] mt-1 break-words line-clamp-3">{runtimeError}</p>
              <div className="mt-3 flex items-center gap-2">
                {onAutoFix && (
                  <button
                    type="button"
                    disabled={fixing}
                    onClick={() => onAutoFix(runtimeError)}
                    className="min-h-[38px] px-4 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] disabled:opacity-50 text-[#14161D] font-display text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {fixing ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Repairing via llms.txt...</span>
                      </>
                    ) : (
                      <>
                        <Wrench className="w-3.5 h-3.5" />
                        <span>Auto-Fix with PlayCanvas Agent</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRuntimeError(null)}
                  className="min-h-[38px] px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-[#CBD5E1] cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRuntimeError(null)}
              aria-label="Close error banner"
              className="p-1 text-[#9AA4B8] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
