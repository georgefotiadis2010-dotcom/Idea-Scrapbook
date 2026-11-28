import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Delete, Lock, RotateCcw } from 'lucide-react';
import { verifyPinCode } from '../utils/pin';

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

  const triggerShake = useCallback((message: string) => {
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
  }, []);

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

      setErrorMessage(null);
      const next = digits + digit;
      setDigits(next);

      if (next.length === 4) {
        void submitPin(next);
      }
    },
    [digits, isLocked, isShaking, isVerifying, submitPin]
  );

  const handleBackspace = useCallback(() => {
    if (!isLocked || isVerifying || isShaking) return;
    setErrorMessage(null);
    setDigits((prev) => prev.slice(0, -1));
  }, [isLocked, isShaking, isVerifying]);

  const handleClear = useCallback(() => {
    if (!isLocked || isVerifying || isShaking) return;
    setErrorMessage(null);
    setDigits('');
  }, [isLocked, isShaking, isVerifying]);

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
          exit={{ opacity: 0, scale: 0.98 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          role="dialog"
          aria-modal="true"
          aria-label="Passcode Lock"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0E0E11] px-6 p-safe select-none overflow-hidden"
        >
          {/* Ambient warm glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 h-72 w-72 rounded-full bg-[#FF5A36]/12 blur-3xl"
          />

          <div className="relative z-10 flex w-full max-w-[320px] flex-col items-center">
            {/* Tactile badge */}
            <motion.div
              initial={{ scale: 0.86, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl surface-card-elevated text-[#FF5A36]"
            >
              <Lock className="h-6 w-6" strokeWidth={2.1} />
            </motion.div>

            <h1 className="text-xl font-semibold tracking-tight text-[#F5F5F7]">
              Scrapbook Locked
            </h1>
            <p className="mt-1.5 text-sm text-[#9E9EA9]">
              Enter your 4-digit passcode
            </p>

            {/* 4-dot spring indicator */}
            <motion.div
              animate={
                isShaking
                  ? { x: [0, -12, 12, -9, 9, -4, 4, 0] }
                  : { x: 0 }
              }
              transition={{ duration: 0.38, ease: 'easeInOut' }}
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
                      scale: isFilled ? 1.18 : 1,
                      backgroundColor: isShaking
                        ? '#FF5A36'
                        : isFilled
                          ? '#FF5A36'
                          : 'rgba(255, 255, 255, 0.08)',
                      borderColor: isShaking
                        ? 'rgba(255, 90, 54, 0.9)'
                        : isFilled
                          ? 'rgba(255, 184, 77, 0.7)'
                          : 'rgba(255, 255, 255, 0.16)',
                    }}
                    transition={{
                      type: 'spring',
                      stiffness: 560,
                      damping: 26,
                    }}
                    className="h-4 w-4 rounded-full border shadow-sm"
                    style={{
                      boxShadow: isFilled
                        ? '0 0 14px rgba(255, 90, 54, 0.5)'
                        : 'none',
                    }}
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
                    className="text-xs font-medium text-[#FF5A36]"
                    role="alert"
                  >
                    {errorMessage}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>

            {/* Tactile numeric keypad */}
            <div className="grid w-full grid-cols-3 gap-3.5">
              {KEYPAD_DIGITS.map((digit) => (
                <motion.button
                  key={digit}
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  transition={{ type: 'spring', stiffness: 600, damping: 28 }}
                  onClick={() => handleDigit(digit)}
                  disabled={isVerifying}
                  className="flex h-[68px] items-center justify-center rounded-2xl surface-card-elevated text-2xl font-semibold tracking-tight text-[#F5F5F7] tabular-nums transition-colors hover:border-white/20 hover:bg-[#262630] active:bg-[#2B2B36] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A36]"
                >
                  {digit}
                </motion.button>
              ))}

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                transition={{ type: 'spring', stiffness: 600, damping: 28 }}
                onClick={handleClear}
                disabled={isVerifying || digits.length === 0}
                aria-label="Clear passcode"
                className="flex h-[68px] items-center justify-center gap-1.5 rounded-2xl border border-white/8 bg-[#141418] text-xs font-medium uppercase tracking-wider text-[#9E9EA9] transition-colors hover:border-white/15 hover:text-[#F5F5F7] disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A36]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Clear
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                transition={{ type: 'spring', stiffness: 600, damping: 28 }}
                onClick={() => handleDigit('0')}
                disabled={isVerifying}
                className="flex h-[68px] items-center justify-center rounded-2xl surface-card-elevated text-2xl font-semibold tracking-tight text-[#F5F5F7] tabular-nums transition-colors hover:border-white/20 hover:bg-[#262630] active:bg-[#2B2B36] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A36]"
              >
                0
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                transition={{ type: 'spring', stiffness: 600, damping: 28 }}
                onClick={handleBackspace}
                disabled={isVerifying || digits.length === 0}
                aria-label="Delete last digit"
                className="flex h-[68px] items-center justify-center rounded-2xl border border-white/8 bg-[#141418] text-[#9E9EA9] transition-colors hover:border-white/15 hover:text-[#F5F5F7] disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A36]"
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
