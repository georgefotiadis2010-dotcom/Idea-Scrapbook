import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Mic, Plus } from 'lucide-react';
import { TACTILE_SPRING, useTactileFeedback } from '../hooks/useTactileFeedback';

export interface CaptureOrbProps {
  onOpenCapture: () => void;
  onQuickRecord: () => void;
}

const HOLD_THRESHOLD_MS = 350;

export function CaptureOrb({ onOpenCapture, onQuickRecord }: CaptureOrbProps) {
  const { playClick, playThud } = useTactileFeedback();
  const [isPressing, setIsPressing] = useState(false);

  const holdTimerRef = useRef<number | null>(null);
  const holdTriggeredRef = useRef(false);
  const pointerActiveRef = useRef(false);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearHoldTimer();
    };
  }, [clearHoldTimer]);

  const handlePointerDown = useCallback(() => {
    pointerActiveRef.current = true;
    holdTriggeredRef.current = false;
    setIsPressing(true);
    clearHoldTimer();

    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      if (!pointerActiveRef.current) return;
      holdTriggeredRef.current = true;
      pointerActiveRef.current = false;
      setIsPressing(false);
      playThud();
      onQuickRecord();
    }, HOLD_THRESHOLD_MS);
  }, [clearHoldTimer, onQuickRecord, playThud]);

  const handlePointerUp = useCallback(() => {
    if (!pointerActiveRef.current) return;
    pointerActiveRef.current = false;
    setIsPressing(false);
    clearHoldTimer();

    if (!holdTriggeredRef.current) {
      playClick();
      onOpenCapture();
    }
  }, [clearHoldTimer, onOpenCapture, playClick]);

  const handlePointerCancel = useCallback(() => {
    pointerActiveRef.current = false;
    holdTriggeredRef.current = false;
    setIsPressing(false);
    clearHoldTimer();
  }, [clearHoldTimer]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        playClick();
        onOpenCapture();
      }
    },
    [onOpenCapture, playClick]
  );

  return (
    <div
      className="fixed left-1/2 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center gap-2"
      style={{ bottom: 'calc(24px + env(safe-area-inset-bottom, 0px))' }}
    >
      <motion.button
        type="button"
        layoutId="capture-orb-morph"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerCancel}
        onKeyDown={handleKeyDown}
        onContextMenu={(e) => e.preventDefault()}
        aria-label="Capture idea (tap to compose, hold to record voice)"
        title="Tap to compose · Hold for instant voice memo"
        animate={
          isPressing
            ? { scale: 0.91 }
            : {
                scale: [1, 1.035, 1],
                boxShadow: [
                  '0 14px 34px -8px rgba(0, 0, 0, 0.55), 0 0 0 1px var(--border-hairline, rgba(255, 255, 255, 0.14)), inset 0 1px 0 rgba(255, 255, 255, 0.22)',
                  '0 18px 42px -6px rgba(0, 0, 0, 0.65), 0 0 22px -4px var(--accent-glow, rgba(232, 168, 56, 0.28)), inset 0 1px 0 rgba(255, 255, 255, 0.28)',
                  '0 14px 34px -8px rgba(0, 0, 0, 0.55), 0 0 0 1px var(--border-hairline, rgba(255, 255, 255, 0.14)), inset 0 1px 0 rgba(255, 255, 255, 0.22)',
                ],
              }
        }
        transition={
          isPressing
            ? TACTILE_SPRING
            : {
                duration: 4,
                repeat: Infinity,
                ease: 'easeInOut',
              }
        }
        className="pointer-events-auto relative group select-none touch-none cursor-pointer h-16 px-7 rounded-full flex items-center justify-center gap-3 overflow-hidden"
        style={{
          background:
            'radial-gradient(120% 120% at 50% 12%, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.03) 48%, rgba(0, 0, 0, 0.16) 100%), var(--bg-elevated, var(--bg-card, #18181D))',
          border: '1px solid var(--border-hairline, rgba(255, 255, 255, 0.14))',
          color: 'var(--text-primary, #F4F4F0)',
        }}
      >
        {/* Subtle machined radial inner highlight */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 top-0.5 h-px rounded-full opacity-60"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.45) 50%, transparent 100%)',
          }}
        />

        {/* Accent core indicator */}
        <span
          className="relative flex h-8 w-8 items-center justify-center rounded-full transition-transform duration-200 group-hover:scale-105"
          style={{
            backgroundColor: 'var(--accent-primary, #E8A838)',
            color: 'var(--bg-canvas, #0B0B0C)',
            boxShadow:
              'inset 0 1px 1px rgba(255, 255, 255, 0.35), 0 4px 12px -2px rgba(0, 0, 0, 0.4)',
          }}
        >
          {isPressing ? (
            <Mic className="h-4 w-4 stroke-[2.5] animate-pulse" />
          ) : (
            <Plus className="h-4.5 w-4.5 stroke-[2.5]" />
          )}
        </span>

        <span className="text-[13px] font-medium tracking-[0.06em] uppercase">
          {isPressing ? 'Hold to Mic' : 'Capture'}
        </span>
      </motion.button>
    </div>
  );
}
