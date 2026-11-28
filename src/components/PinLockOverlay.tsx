import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Delete, Lock, RotateCcw } from 'lucide-react';
import { verifyPinCode } from '../utils/pin';
import { TACTILE_SPRING, useTactileFeedback } from '../hooks/useTactileFeedback';

export interface PinLockOverlayProps {
  isLocked: boolean;
  onUnlock: () => void;
}

const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export function PinLockOverlay({ isLocked, onUnlock }: PinLockOverlayProps) {
  const [digits, setDigits] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const onUnlockRef = useRef(onUnlock);
  onUnlockRef.current = onUnlock;

  const { playClick, playThud } = useTactileFeedback();

  useEffect(() => {
    if (!isLocked) {
      setDigits('');
      setErrorMessage(null);
      setIsShaking(false);
      setIsVerifying(false);
    }
  }, [isLocked]);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current !== null) {
        window.clearTimeout(shakeTimerRef.current);
      }
    };
  }, []);

  const triggerShake = useCallback(
    (message: string) => {
      playThud();
      setErrorMessage(message);
      setIsShaking(true);
      if (shakeTimerRef.current !== null) {
        window.clearTimeout(shakeTimerRef.current);
      }
      shakeTimerRef.current = window.setTimeout(() => {
        setIsShaking(false);
        setDigits('');
        setIsVerifying(false);
      }, 420);
    },
    [playThud]
  );

  const submitPin = useCallback(
    async (candidate: string) => {
      setIsVerifying(true);
      try {
        const valid = await verifyPinCode(candidate);
        if (valid) {
          setDigits('');
          setErrorMessage(null);
          setIsVerifying(false);
          onUnlockRef.current();
        } else {
          triggerShake('Incorrect passcode. Try again.');
        }
      } catch {
        triggerShake('Could not verify passcode.');
      }
    },
    [triggerShake]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (!isLocked || isVerifying || isShaking) return;
      if (digits.length >= 4) return;

      playClick();
      setErrorMessage(null);
      const next = digits + digit;
      setDigits(next);

      if (next.length === 4) {
        void submitPin(next);
      }
    },
    [digits, isLocked, isShaking, isVerifying, playClick, submitPin]
  );

  const handleBackspace = useCallback(() => {
    if (!isLocked || isVerifying || isShaking) return;
    playClick();
    setErrorMessage(null);
    setDigits((prev) => prev.slice(0, -1));
  }, [isLocked, isShaking, isVerifying, playClick]);

  const handleClear = useCallback(() => {
    if (!isLocked || isVerifying || isShaking) return;
    playClick();
    setErrorMessage(null);
    setDigits('');
  }, [isLocked, isShaking, isVerifying, playClick]);

  useEffect(() => {
    if (!isLocked) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (/^\d$/.test(event.key)) {
        event.preventDefault();
        handleDigit(event.key);
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        handleBackspace();
      } else if (event.key === 'Escape' || event.key === 'Delete') {
        event.preventDefault();
        handleClear();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBackspace, handleClear, handleDigit, isLocked]);

  return (
    <AnimatePresence>
      {isLocked && (
        <motion.div
          key="pin-lock-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.03, filter: 'blur(6px)' }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          role="dialog"
          aria-modal="true"
          aria-label="Passcode Lock"
          className="fixed inset-0 z-50 flex min-h-[100dvh] flex-col items-center justify-center bg-[var(--bg-canvas,#0B0B0C)] px-6 p-safe text-[var(--text-primary,#F4F4F0)] select-none overflow-hidden"
        >
          <div className="relative z-10 flex w-full max-w-[300px] flex-col items-center">
            {/* Minimal tactile lock emblem */}
            <motion.div
              initial={{ scale: 0.88, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={TACTILE_SPRING}
              className="mb-5 flex h-12 w-12 items-center justify-center rounded-full border border-[var(--border-hairline,rgba(255,255,255,0.12))] border-t-white/25 bg-[var(--bg-surface,var(--bg-card,#18181D))] text-[var(--accent-primary,var(--accent-coral,#E8A838))] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_8px_20px_-8px_rgba(0,0,0,0.6)]"
            >
              <Lock className="h-5 w-5" strokeWidth={1.9} />
            </motion.div>

            <h1 className="font-serif text-2xl tracking-tight text-[var(--text-primary)]">
              Scrapbook Locked
            </h1>
            <p className="mt-1 text-xs font-mono uppercase tracking-widest text-[var(--text-muted)]">
              Enter 4-digit passcode
            </p>

            {/* 4-dot spring indicator */}
            <motion.div
              animate={
                isShaking
                  ? { x: [0, -14, 14, -10, 10, -5, 5, 0] }
                  : { x: 0 }
              }
              transition={
                isShaking
                  ? { type: 'spring', stiffness: 700, damping: 16 }
                  : TACTILE_SPRING
              }
              className="mt-7 mb-3 flex items-center gap-4"
              aria-label={`${digits.length} of 4 digits entered`}
            >
              {[0, 1, 2, 3].map((index) => {
                const isFilled = index < digits.length;
                return (
                  <motion.div
                    key={index}
                    initial={false}
                    animate={{
                      scale: isShaking ? [1, 1.2, 1] : isFilled ? 1.2 : 1,
                    }}
                    transition={TACTILE_SPRING}
                    className={`h-3.5 w-3.5 rounded-full border transition-colors ${
                      isShaking
                        ? 'border-red-500 bg-red-500 shadow-[0_0_12px_rgba(239,68,68,0.5)]'
                        : isFilled
                          ? 'border-[var(--accent-primary,var(--accent-coral,#E8A838))] bg-[var(--accent-primary,var(--accent-coral,#E8A838))] shadow-[0_0_12px_rgba(232,168,56,0.35)]'
                          : 'border-[var(--border-hairline,rgba(255,255,255,0.2))] bg-transparent'
                    }`}
                  />
                );
              })}
            </motion.div>

            {/* Error message slot */}
            <div className="mb-6 flex h-5 items-center justify-center">
              <AnimatePresence mode="wait">
                {errorMessage && (
                  <motion.p
                    key={errorMessage}
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    className="text-xs font-medium text-red-400"
                    role="alert"
                  >
                    {errorMessage}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>

            {/* 10 Machined Circular Physical Buttons (0–9) */}
            <div className="grid w-full max-w-[264px] grid-cols-3 place-items-center gap-4">
              {KEYPAD_DIGITS.map((digit) => (
                <motion.button
                  key={digit}
                  type="button"
                  whileTap={{ scale: 0.91, y: 1 }}
                  transition={TACTILE_SPRING}
                  onClick={() => handleDigit(digit)}
                  disabled={isVerifying}
                  className="flex h-[72px] w-[72px] items-center justify-center rounded-full border border-[var(--border-hairline,rgba(255,255,255,0.1))] border-t-white/25 bg-[var(--bg-surface,var(--bg-card,#18181D))] font-mono text-2xl font-medium tracking-tight text-[var(--text-primary)] tabular-nums shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_8px_18px_-8px_rgba(0,0,0,0.65)] transition-colors hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary,var(--accent-coral,#E8A838))] cursor-pointer"
                >
                  {digit}
                </motion.button>
              ))}

              <motion.button
                type="button"
                whileTap={{ scale: 0.91, y: 1 }}
                transition={TACTILE_SPRING}
                onClick={handleClear}
                disabled={isVerifying || digits.length === 0}
                aria-label="Clear passcode"
                className="flex h-[72px] w-[72px] flex-col items-center justify-center gap-0.5 rounded-full border border-[var(--border-hairline,rgba(255,255,255,0.08))] text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-35 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary,var(--accent-coral,#E8A838))] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Clear</span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.91, y: 1 }}
                transition={TACTILE_SPRING}
                onClick={() => handleDigit('0')}
                disabled={isVerifying}
                className="flex h-[72px] w-[72px] items-center justify-center rounded-full border border-[var(--border-hairline,rgba(255,255,255,0.1))] border-t-white/25 bg-[var(--bg-surface,var(--bg-card,#18181D))] font-mono text-2xl font-medium tracking-tight text-[var(--text-primary)] tabular-nums shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_8px_18px_-8px_rgba(0,0,0,0.65)] transition-colors hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary,var(--accent-coral,#E8A838))] cursor-pointer"
              >
                0
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.91, y: 1 }}
                transition={TACTILE_SPRING}
                onClick={handleBackspace}
                disabled={isVerifying || digits.length === 0}
                aria-label="Delete last digit"
                className="flex h-[72px] w-[72px] items-center justify-center rounded-full border border-[var(--border-hairline,rgba(255,255,255,0.08))] text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-35 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary,var(--accent-coral,#E8A838))] cursor-pointer"
              >
                <Delete className="h-5 w-5" />
              </motion.button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
