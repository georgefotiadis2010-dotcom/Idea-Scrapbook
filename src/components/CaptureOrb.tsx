import { useCallback, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useTransform,
  type PanInfo,
} from 'framer-motion';
import { Camera, ChevronLeft, ChevronRight, Mic, Plus } from 'lucide-react';
import { TACTILE_SPRING, useTactileFeedback } from '../hooks/useTactileFeedback';

export interface CaptureOrbProps {
  onOpenCapture: () => void;
  onQuickRecord: () => void;
  onQuickCamera: () => void;
}

type SwipeZone = 'idle' | 'camera' | 'audio';

const SWIPE_THRESHOLD_PX = 44;
const VELOCITY_THRESHOLD = 400;

export function CaptureOrb({
  onOpenCapture,
  onQuickRecord,
  onQuickCamera,
}: CaptureOrbProps) {
  const { playClick, playThud, playTick } = useTactileFeedback();
  const [swipeZone, setSwipeZone] = useState<SwipeZone>('idle');
  const [isDragging, setIsDragging] = useState(false);

  const lastZoneRef = useRef<SwipeZone>('idle');
  const didSwipeRef = useRef(false);

  const x = useMotionValue(0);

  // Flanking magnetic indicator transforms
  const leftOpacity = useTransform(x, [-72, -16, 0], [1, 0.75, 0.38]);
  const leftScale = useTransform(x, [-72, -16, 0], [1.18, 1.04, 0.92]);
  const rightOpacity = useTransform(x, [0, 16, 72], [0.38, 0.75, 1]);
  const rightScale = useTransform(x, [0, 16, 72], [0.92, 1.04, 1.18]);
  const orbRotate = useTransform(x, [-88, 0, 88], [-4, 0, 4]);

  useMotionValueEvent(x, 'change', (latest) => {
    let nextZone: SwipeZone = 'idle';
    if (latest <= -SWIPE_THRESHOLD_PX) {
      nextZone = 'camera';
    } else if (latest >= SWIPE_THRESHOLD_PX) {
      nextZone = 'audio';
    }

    if (nextZone !== lastZoneRef.current) {
      lastZoneRef.current = nextZone;
      setSwipeZone(nextZone);
      if (nextZone !== 'idle') {
        playTick();
      }
    }
  });

  const handleDragStart = useCallback(() => {
    didSwipeRef.current = false;
    setIsDragging(true);
  }, []);

  const handleDragEnd = useCallback(
    (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
      setIsDragging(false);
      const offsetX = info.offset.x;
      const velocityX = info.velocity.x;

      if (Math.abs(offsetX) > 10) {
        didSwipeRef.current = true;
      }

      if (offsetX <= -SWIPE_THRESHOLD_PX || velocityX <= -VELOCITY_THRESHOLD) {
        lastZoneRef.current = 'idle';
        setSwipeZone('idle');
        playThud();
        onQuickCamera();
        return;
      }

      if (offsetX >= SWIPE_THRESHOLD_PX || velocityX >= VELOCITY_THRESHOLD) {
        lastZoneRef.current = 'idle';
        setSwipeZone('idle');
        playThud();
        onQuickRecord();
        return;
      }

      lastZoneRef.current = 'idle';
      setSwipeZone('idle');
    },
    [onQuickCamera, onQuickRecord, playThud]
  );

  const handleTap = useCallback(() => {
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      return;
    }
    playClick();
    onOpenCapture();
  }, [onOpenCapture, playClick]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        playClick();
        onOpenCapture();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        playThud();
        onQuickCamera();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        playThud();
        onQuickRecord();
      }
    },
    [onOpenCapture, onQuickCamera, onQuickRecord, playClick, playThud]
  );

  const coreBg =
    swipeZone === 'audio'
      ? '#EF4444'
      : 'var(--accent-primary, #E8A838)';

  const coreColor =
    swipeZone === 'audio' ? '#FFFFFF' : 'var(--bg-canvas, #0B0B0C)';

  const label =
    swipeZone === 'camera'
      ? 'Camera'
      : swipeZone === 'audio'
        ? 'Voice'
        : 'Capture';

  return (
    <div
      className="fixed left-1/2 -translate-x-1/2 z-30 pointer-events-none flex items-center justify-center gap-3.5"
      style={{ bottom: 'calc(24px + env(safe-area-inset-bottom, 0px))' }}
    >
      {/* Left Swipe Magnetic Cue — Camera */}
      <motion.div
        aria-hidden="true"
        style={{ opacity: leftOpacity, scale: leftScale }}
        className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-secondary)] select-none"
      >
        <ChevronLeft className="h-3 w-3 opacity-70" />
        <span
          className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
            swipeZone === 'camera'
              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
              : 'border-[var(--border-hairline)] bg-[var(--bg-card)]/80 text-[var(--text-secondary)]'
          }`}
        >
          <Camera className="h-3.5 w-3.5" />
        </span>
      </motion.div>

      {/* Center Draggable Machined Capture Orb */}
      <motion.button
        type="button"
        drag="x"
        dragConstraints={{ left: -88, right: 88 }}
        dragElastic={0.22}
        dragSnapToOrigin
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onTap={handleTap}
        onKeyDown={handleKeyDown}
        onContextMenu={(e) => e.preventDefault()}
        whileTap={{ scale: 0.94 }}
        aria-label="Capture idea (tap for notes, swipe left for camera, swipe right for voice)"
        title="Tap for notes · Swipe left for camera · Swipe right for voice"
        animate={
          isDragging
            ? { scale: 1.04 }
            : { scale: [1, 1.03, 1] }
        }
        transition={
          isDragging
            ? TACTILE_SPRING
            : {
                scale: {
                  duration: 4,
                  repeat: Infinity,
                  ease: 'easeInOut',
                },
                layout: TACTILE_SPRING,
              }
        }
        className="pointer-events-auto relative group select-none touch-none cursor-grab active:cursor-grabbing h-16 px-7 rounded-full flex items-center justify-center gap-3 overflow-hidden"
        style={{
          x,
          rotate: orbRotate,
          background:
            'radial-gradient(120% 120% at 50% 12%, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.03) 48%, rgba(0, 0, 0, 0.16) 100%), var(--bg-card-elevated, var(--bg-card, #18181D))',
          border:
            swipeZone !== 'idle'
              ? `1px solid ${swipeZone === 'audio' ? '#EF4444' : 'var(--accent-primary, #E8A838)'}`
              : '1px solid var(--border-hairline, rgba(255, 255, 255, 0.14))',
          boxShadow:
            swipeZone === 'audio'
              ? '0 14px 36px -6px rgba(239, 68, 68, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.22)'
              : '0 14px 34px -8px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.22)',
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
        <motion.span
          layout
          transition={TACTILE_SPRING}
          className="relative flex h-8 w-8 items-center justify-center rounded-full"
          style={{
            backgroundColor: coreBg,
            color: coreColor,
            boxShadow:
              'inset 0 1px 1px rgba(255, 255, 255, 0.35), 0 4px 12px -2px rgba(0, 0, 0, 0.4)',
          }}
        >
          <AnimatePresence mode="wait" initial={false}>
            {swipeZone === 'camera' ? (
              <motion.span
                key="cam"
                initial={{ scale: 0.5, opacity: 0, rotate: -20 }}
                animate={{ scale: 1, opacity: 1, rotate: 0 }}
                exit={{ scale: 0.5, opacity: 0 }}
                transition={{ duration: 0.14 }}
                className="flex items-center justify-center"
              >
                <Camera className="h-4 w-4 stroke-[2.5]" />
              </motion.span>
            ) : swipeZone === 'audio' ? (
              <motion.span
                key="mic"
                initial={{ scale: 0.5, opacity: 0, rotate: 20 }}
                animate={{ scale: 1, opacity: 1, rotate: 0 }}
                exit={{ scale: 0.5, opacity: 0 }}
                transition={{ duration: 0.14 }}
                className="flex items-center justify-center"
              >
                <Mic className="h-4 w-4 stroke-[2.5]" />
              </motion.span>
            ) : (
              <motion.span
                key="plus"
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.5, opacity: 0 }}
                transition={{ duration: 0.14 }}
                className="flex items-center justify-center"
              >
                <Plus className="h-4.5 w-4.5 stroke-[2.5]" />
              </motion.span>
            )}
          </AnimatePresence>
        </motion.span>

        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={label}
            initial={{ y: 5, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -5, opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="text-[13px] font-medium tracking-[0.06em] uppercase min-w-[64px] text-center"
          >
            {label}
          </motion.span>
        </AnimatePresence>
      </motion.button>

      {/* Right Swipe Magnetic Cue — Voice */}
      <motion.div
        aria-hidden="true"
        style={{ opacity: rightOpacity, scale: rightScale }}
        className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-secondary)] select-none"
      >
        <span
          className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
            swipeZone === 'audio'
              ? 'border-red-500/60 bg-red-500/15 text-red-400'
              : 'border-[var(--border-hairline)] bg-[var(--bg-card)]/80 text-[var(--text-secondary)]'
          }`}
        >
          <Mic className="h-3.5 w-3.5" />
        </span>
        <ChevronRight className="h-3 w-3 opacity-70" />
      </motion.div>
    </div>
  );
}
