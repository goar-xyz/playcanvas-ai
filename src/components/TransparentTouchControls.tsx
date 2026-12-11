import React, { useRef, useState } from 'react';
import type { GameTemplate } from '../types/game';
import type { UnifiedInputController } from '../engine/input';

interface TransparentTouchControlsProps {
  template: GameTemplate;
  input: UnifiedInputController | null;
  visible: boolean;
  opacity: number;
}

export const TransparentTouchControls: React.FC<TransparentTouchControlsProps> = ({
  template,
  input,
  visible,
  opacity,
}) => {
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const [primaryActive, setPrimaryActive] = useState(false);
  const [secondaryActive, setSecondaryActive] = useState(false);

  const stickRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);

  if (!visible || !input) return null;

  const isPinball = template.controlProfile === 'flipper-dual';
  const isOneTap = template.controlProfile === 'one-tap-timing';
  const isTactical = template.controlProfile === 'tap-tactical';

  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.4;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    const nx = dx / maxR;
    const ny = -dy / maxR; // Up is +1
    setKnob({ x: dx, y: dy, active: true });
    input.setVirtualStick(nx, ny);
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    stickPointerId.current = e.pointerId;
    updateStickFromPointer(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateStickFromPointer(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    stickPointerId.current = null;
    setKnob({ x: 0, y: 0, active: false });
    input.setVirtualStick(0, 0);
  };

  const idleAlpha = Math.max(0.2, Math.min(0.75, opacity));
  const activeAlpha = Math.min(0.92, idleAlpha + 0.36);

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-20 pointer-events-none select-none flex items-end justify-between px-5 pb-6 sm:px-8 sm:pb-8"
      style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
    >
      {/* Left Thumb Zone */}
      <div className="pointer-events-auto touch-none">
        {isPinball ? (
          <button
            type="button"
            aria-label="Left Flipper"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              setSecondaryActive(true);
              input.setVirtualDirectional('left', true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setSecondaryActive(false);
              input.setVirtualDirectional('left', false);
            }}
            onPointerCancel={() => {
              setSecondaryActive(false);
              input.setVirtualDirectional('left', false);
            }}
            style={{ opacity: secondaryActive ? activeAlpha : idleAlpha }}
            className="w-24 h-24 sm:w-28 sm:h-28 rounded-full border-2 border-white/60 bg-white/[0.06] flex flex-col items-center justify-center text-white transition-transform duration-100 active:scale-95"
          >
            <span className="font-display text-sm font-semibold tracking-wider">LEFT</span>
            <span className="text-[11px] text-white/70 mt-0.5">Flipper</span>
          </button>
        ) : isOneTap ? (
          <button
            type="button"
            aria-label="Focus Slowdown"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              setSecondaryActive(true);
              input.setVirtualAction('secondary', true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setSecondaryActive(false);
              input.setVirtualAction('secondary', false);
            }}
            onPointerCancel={() => {
              setSecondaryActive(false);
              input.setVirtualAction('secondary', false);
            }}
            style={{ opacity: secondaryActive ? activeAlpha : idleAlpha }}
            className="w-20 h-20 rounded-full border border-white/55 bg-white/[0.05] flex items-center justify-center text-white font-display text-xs font-semibold tracking-wider transition-transform duration-100 active:scale-95"
          >
            {template.secondaryActionLabel}
          </button>
        ) : (
          /* Translucent Virtual Thumbstick */
          <div
            ref={stickRef}
            role="application"
            aria-label="Virtual movement thumbstick"
            onPointerDown={handleStickDown}
            onPointerMove={handleStickMove}
            onPointerUp={handleStickUp}
            onPointerCancel={handleStickUp}
            style={{ opacity: knob.active ? activeAlpha : idleAlpha }}
            className="relative w-32 h-32 sm:w-36 sm:h-36 rounded-full border border-white/50 bg-white/[0.04] flex items-center justify-center touch-none cursor-pointer"
          >
            {/* Thin directional crosshairs */}
            <svg
              viewBox="0 0 120 120"
              className="absolute inset-0 w-full h-full pointer-events-none"
              aria-hidden="true"
            >
              <circle
                cx="60"
                cy="60"
                r="42"
                fill="none"
                stroke="rgba(255,255,255,0.22)"
                strokeDasharray="3 5"
                strokeWidth="1"
              />
              <path
                d="M60 12 L60 22 M60 98 L60 108 M12 60 L22 60 M98 60 L108 60"
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
            {/* Floating tactile thumb nub */}
            <div
              style={{
                transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
              }}
              className="w-12 h-12 rounded-full border-2 border-white/80 bg-white/20 transition-transform duration-75"
            />
            {(template.controlProfile === 'interactive-orbit' ||
              template.controlProfile === 'fps-shooter' ||
              template.controlProfile === 'sports-meter' ||
              template.controlProfile === 'combat-mma') && (
              <span className="absolute -bottom-5 text-[10px] font-display tracking-widest text-white/75 uppercase pointer-events-none">
                {template.controlProfile === 'interactive-orbit'
                  ? 'Orbit'
                  : template.controlProfile === 'fps-shooter'
                    ? 'Aim / Move'
                    : template.controlProfile === 'sports-meter'
                      ? 'Aim'
                      : 'Footwork'}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Right Thumb Zone: Transparent Action Rings */}
      <div className="pointer-events-auto touch-none flex items-end gap-3.5">
        {!isPinball && !isOneTap && (
          <button
            type="button"
            aria-label={template.secondaryActionLabel}
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              setSecondaryActive(true);
              input.setVirtualAction('secondary', true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setSecondaryActive(false);
              input.setVirtualAction('secondary', false);
            }}
            onPointerCancel={() => {
              setSecondaryActive(false);
              input.setVirtualAction('secondary', false);
            }}
            style={{ opacity: secondaryActive ? activeAlpha : idleAlpha }}
            className="w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-full border border-white/55 bg-white/[0.05] flex items-center justify-center text-white font-display text-xs font-semibold tracking-wider transition-transform duration-100 active:scale-95 mb-1"
          >
            {isTactical ? 'Build' : template.secondaryActionLabel}
          </button>
        )}

        <button
          type="button"
          aria-label={isPinball ? 'Right Flipper' : template.primaryActionLabel}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            setPrimaryActive(true);
            if (isPinball) {
              input.setVirtualDirectional('right', true);
            } else {
              input.setVirtualAction('primary', true);
            }
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            setPrimaryActive(false);
            if (isPinball) {
              input.setVirtualDirectional('right', false);
            } else {
              input.setVirtualAction('primary', false);
            }
          }}
          onPointerCancel={() => {
            setPrimaryActive(false);
            if (isPinball) {
              input.setVirtualDirectional('right', false);
            } else {
              input.setVirtualAction('primary', false);
            }
          }}
          style={{
            opacity: primaryActive ? activeAlpha : Math.min(0.85, idleAlpha + 0.08),
            borderColor: primaryActive ? '#F59E0B' : 'rgba(245, 158, 11, 0.72)',
          }}
          className="w-22 h-22 sm:w-24 sm:h-24 rounded-full border-2 bg-amber-500/[0.10] flex flex-col items-center justify-center text-white transition-transform duration-100 active:scale-95"
        >
          <span className="font-display text-sm font-semibold tracking-wider">
            {isPinball ? 'RIGHT' : template.primaryActionLabel.toUpperCase()}
          </span>
          {isPinball && <span className="text-[11px] text-white/75 mt-0.5">Flipper</span>}
        </button>
      </div>
    </div>
  );
};
