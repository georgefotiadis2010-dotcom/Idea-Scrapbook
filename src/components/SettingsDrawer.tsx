import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Database,
  Delete,
  Download,
  HardDrive,
  KeyRound,
  Lock,
  LockOpen,
  Palette,
  RotateCcw,
  ShieldCheck,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getStorageStats } from '../db/database';
import { exportBackupZip, restoreBackupZip } from '../utils/backup';
import {
  disablePinCode,
  isPinEnabled,
  setPinCode,
  verifyPinCode,
} from '../utils/pin';
import { SKINS, type SkinId, useSkin } from '../hooks/useSkin';
import { TACTILE_SPRING, useTactileFeedback } from '../hooks/useTactileFeedback';

export interface SettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onPinStatusChange?: (enabled: boolean) => void;
  onBackupRestored?: () => void;
}

interface StorageStats {
  persisted: boolean;
  usageBytes: number | null;
  quotaBytes: number | null;
  count: number;
}

type PinFlow =
  | null
  | {
      purpose: 'enable' | 'change' | 'disable';
      step: 'verify-current' | 'create' | 'confirm';
      pendingPin?: string;
    };

const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

const SKIN_SWATCHES: Record<
  SkinId,
  { bg: string; accent: string; ink: string; grid?: boolean }
> = {
  obsidian: { bg: '#0B0B0C', accent: '#E8A838', ink: '#F4F4F0' },
  paper: { bg: '#F3EFE6', accent: '#D9381E', ink: '#141413' },
  wireframe: { bg: '#111317', accent: '#22D3EE', ink: '#E2E8F0', grid: true },
};

function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) {
    return 'Unavailable';
  }
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );
  const value = bytes / 1024 ** idx;
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

interface InlinePinPadProps {
  title: string;
  subtitle: string;
  error: string | null;
  isBusy: boolean;
  shakeTrigger: number;
  onComplete: (pin: string) => void;
  onCancel: () => void;
}

function InlinePinPad({
  title,
  subtitle,
  error,
  isBusy,
  shakeTrigger,
  onComplete,
  onCancel,
}: InlinePinPadProps) {
  const [digits, setDigits] = useState('');
  const [isShaking, setIsShaking] = useState(false);
  const { playClick, playThud } = useTactileFeedback();

  useEffect(() => {
    setDigits('');
  }, [title, subtitle]);

  useEffect(() => {
    if (shakeTrigger === 0) return;
    playThud();
    setIsShaking(true);
    const timer = window.setTimeout(() => {
      setIsShaking(false);
      setDigits('');
    }, 380);
    return () => window.clearTimeout(timer);
  }, [shakeTrigger, playThud]);

  const handleDigit = useCallback(
    (digit: string) => {
      if (isBusy || isShaking || digits.length >= 4) return;
      playClick();
      const next = digits + digit;
      setDigits(next);
      if (next.length === 4) {
        onComplete(next);
      }
    },
    [digits, isBusy, isShaking, onComplete, playClick]
  );

  const handleBackspace = useCallback(() => {
    if (isBusy || isShaking) return;
    playClick();
    setDigits((prev) => prev.slice(0, -1));
  }, [isBusy, isShaking, playClick]);

  const handleClear = useCallback(() => {
    if (isBusy || isShaking) return;
    playClick();
    setDigits('');
  }, [isBusy, isShaking, playClick]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (/^\d$/.test(event.key)) {
        event.preventDefault();
        handleDigit(event.key);
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        handleBackspace();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBackspace, handleDigit]);

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.2 }}
      className="overflow-hidden"
    >
      <div className="mt-3 rounded-2xl border border-[var(--border-hairline,rgba(255,255,255,0.1))] bg-[var(--bg-canvas,#0B0B0C)]/70 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              {title}
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              playClick();
              onCancel();
            }}
            className="rounded-lg px-2 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] cursor-pointer"
          >
            Cancel
          </button>
        </div>

        {/* 4-dot progress */}
        <motion.div
          animate={
            isShaking ? { x: [0, -9, 9, -7, 7, -3, 3, 0] } : { x: 0 }
          }
          transition={{ duration: 0.35 }}
          className="my-4 flex items-center justify-center gap-3.5"
        >
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < digits.length;
            return (
              <motion.div
                key={idx}
                animate={{
                  scale: filled ? 1.15 : 1,
                }}
                transition={TACTILE_SPRING}
                className={`h-3.5 w-3.5 rounded-full border transition-colors ${
                  isShaking
                    ? 'border-red-500 bg-red-500'
                    : filled
                      ? 'border-[var(--accent-primary,var(--accent-coral,#E8A838))] bg-[var(--accent-primary,var(--accent-coral,#E8A838))]'
                      : 'border-[var(--border-hairline,rgba(255,255,255,0.2))] bg-transparent'
                }`}
              />
            );
          })}
        </motion.div>

        {error && (
          <p className="mb-3 text-center text-xs font-medium text-red-400">
            {error}
          </p>
        )}

        <div className="grid grid-cols-3 gap-2">
          {KEYPAD_DIGITS.map((digit) => (
            <motion.button
              key={digit}
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={TACTILE_SPRING}
              onClick={() => handleDigit(digit)}
              disabled={isBusy}
              className="flex h-11 items-center justify-center rounded-xl border border-[var(--border-hairline,rgba(255,255,255,0.1))] bg-[var(--bg-surface,var(--bg-card,#18181D))] font-mono text-base font-semibold text-[var(--text-primary)] tabular-nums transition-colors hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary,var(--accent-coral,#E8A838))] cursor-pointer"
            >
              {digit}
            </motion.button>
          ))}

          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            transition={TACTILE_SPRING}
            onClick={handleClear}
            disabled={isBusy || digits.length === 0}
            aria-label="Clear PIN digits"
            className="flex h-11 items-center justify-center gap-1 rounded-xl border border-[var(--border-hairline,rgba(255,255,255,0.08))] text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Clear
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            transition={TACTILE_SPRING}
            onClick={() => handleDigit('0')}
            disabled={isBusy}
            className="flex h-11 items-center justify-center rounded-xl border border-[var(--border-hairline,rgba(255,255,255,0.1))] bg-[var(--bg-surface,var(--bg-card,#18181D))] font-mono text-base font-semibold text-[var(--text-primary)] tabular-nums transition-colors hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary,var(--accent-coral,#E8A838))] cursor-pointer"
          >
            0
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            transition={TACTILE_SPRING}
            onClick={handleBackspace}
            disabled={isBusy || digits.length === 0}
            aria-label="Backspace PIN digit"
            className="flex h-11 items-center justify-center rounded-xl border border-[var(--border-hairline,rgba(255,255,255,0.08))] text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
          >
            <Delete className="h-4 w-4" />
          </motion.button>
        </div>
      </div>
    </motion.div>
  );
}

export function SettingsDrawer({
  isOpen,
  onClose,
  onPinStatusChange,
  onBackupRestored,
}: SettingsDrawerProps) {
  const { skin, setSkin, skins } = useSkin();
  const { isMuted, toggleMute, playClick, playThud } = useTactileFeedback();

  const [pinEnabled, setPinEnabled] = useState<boolean>(() => isPinEnabled());
  const [pinFlow, setPinFlow] = useState<PinFlow>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSuccess, setPinSuccess] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinShakeCount, setPinShakeCount] = useState(0);

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatus, setExportStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [stats, setStats] = useState<StorageStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      const nextStats = await getStorageStats();
      setStats(nextStats);
    } catch {
      setStats(null);
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setPinFlow(null);
      setPinError(null);
      return;
    }
    setPinEnabled(isPinEnabled());
    setPinSuccess(null);
    setExportStatus(null);
    setRestoreStatus(null);
    void refreshStats();
  }, [isOpen, refreshStats]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (pinFlow) {
          setPinFlow(null);
          setPinError(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, pinFlow]);

  const handleSelectSkin = (nextSkin: SkinId) => {
    playClick();
    setSkin(nextSkin);
  };

  const handleToggleMute = () => {
    const willUnmute = isMuted;
    toggleMute();
    if (willUnmute) {
      // Small delay so the unmute event propagates before playing confirmation click
      window.setTimeout(() => playClick(), 15);
    }
  };

  const handleTogglePin = () => {
    playClick();
    setPinError(null);
    setPinSuccess(null);

    if (pinEnabled) {
      setPinFlow({ purpose: 'disable', step: 'verify-current' });
    } else {
      setPinFlow({ purpose: 'enable', step: 'create' });
    }
  };

  const handleStartChangePin = () => {
    playClick();
    setPinError(null);
    setPinSuccess(null);
    setPinFlow({ purpose: 'change', step: 'verify-current' });
  };

  const handlePinPadComplete = async (enteredPin: string) => {
    if (!pinFlow) return;
    setPinError(null);

    if (pinFlow.step === 'verify-current') {
      setPinBusy(true);
      try {
        const valid = await verifyPinCode(enteredPin);
        if (!valid) {
          setPinError('Incorrect current PIN.');
          setPinShakeCount((c) => c + 1);
          return;
        }
        if (pinFlow.purpose === 'disable') {
          disablePinCode();
          setPinEnabled(false);
          setPinFlow(null);
          setPinSuccess('PIN lock turned off.');
          playThud();
          onPinStatusChange?.(false);
        } else {
          setPinFlow({ purpose: 'change', step: 'create' });
        }
      } finally {
        setPinBusy(false);
      }
      return;
    }

    if (pinFlow.step === 'create') {
      setPinFlow({
        ...pinFlow,
        step: 'confirm',
        pendingPin: enteredPin,
      });
      return;
    }

    if (pinFlow.step === 'confirm') {
      if (enteredPin !== pinFlow.pendingPin) {
        setPinError('PINs did not match. Try confirming again.');
        setPinShakeCount((c) => c + 1);
        return;
      }

      setPinBusy(true);
      try {
        await setPinCode(enteredPin);
        setPinEnabled(true);
        setPinFlow(null);
        setPinSuccess(
          pinFlow.purpose === 'change'
            ? 'Passcode updated.'
            : '4-digit PIN lock enabled.'
        );
        playThud();
        onPinStatusChange?.(true);
      } catch (err) {
        setPinError(
          err instanceof Error ? err.message : 'Unable to save PIN.'
        );
        setPinShakeCount((c) => c + 1);
      } finally {
        setPinBusy(false);
      }
    }
  };

  const handleExport = async () => {
    if (isExporting) return;
    playClick();
    setIsExporting(true);
    setExportProgress(0);
    setExportStatus(null);

    try {
      const { blob, filename, cardCount } = await exportBackupZip((pct) => {
        setExportProgress(pct);
      });

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      playThud();
      setExportStatus({
        type: 'success',
        message: `Exported ${cardCount} ${cardCount === 1 ? 'idea' : 'ideas'} to ${filename}.`,
      });
    } catch (err) {
      setExportStatus({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Backup export failed.',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleRestoreFileChange = async (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setIsRestoring(true);
    setRestoreStatus(null);

    try {
      const { restoredCount } = await restoreBackupZip(file, restoreMode);
      playThud();
      setRestoreStatus({
        type: 'success',
        message: `Restored ${restoredCount} ${restoredCount === 1 ? 'idea' : 'ideas'} (${restoreMode === 'merge' ? 'Merged' : 'Replaced'}).`,
      });
      onBackupRestored?.();
      await refreshStats();
    } catch (err) {
      setRestoreStatus({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Could not restore backup archive.',
      });
    } finally {
      setIsRestoring(false);
    }
  };

  const pinPadMeta = (() => {
    if (!pinFlow) return null;
    if (pinFlow.step === 'verify-current') {
      return {
        title:
          pinFlow.purpose === 'disable'
            ? 'Enter current PIN to disable'
            : 'Enter current PIN',
        subtitle: 'Verify your existing 4-digit passcode first.',
      };
    }
    if (pinFlow.step === 'create') {
      return {
        title:
          pinFlow.purpose === 'change'
            ? 'Choose new 4-digit PIN'
            : 'Set a 4-digit PIN',
        subtitle: 'You will enter this code whenever you open Scrapbook.',
      };
    }
    return {
      title: 'Confirm 4-digit PIN',
      subtitle: 'Re-enter the same 4 digits to confirm.',
    };
  })();

  const usagePercent =
    stats &&
    stats.usageBytes !== null &&
    stats.quotaBytes !== null &&
    stats.quotaBytes > 0
      ? Math.min(100, Math.max(2, (stats.usageBytes / stats.quotaBytes) * 100))
      : null;

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-drawer-title"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => {
              playClick();
              onClose();
            }}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            aria-hidden="true"
          />

          {/* Tactile drawer */}
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={TACTILE_SPRING}
            className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[var(--border-hairline,rgba(255,255,255,0.1))] bg-[var(--bg-canvas,#0B0B0C)] text-[var(--text-primary,#F4F4F0)] shadow-2xl pt-safe pb-safe"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[var(--border-hairline,rgba(255,255,255,0.08))] px-5 py-4">
              <div>
                <h2
                  id="settings-drawer-title"
                  className="font-serif text-xl tracking-tight text-[var(--text-primary)]"
                >
                  Vault &amp; Settings
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Tactile skins, audio feedback, privacy &amp; backups
                </p>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                transition={TACTILE_SPRING}
                onClick={() => {
                  playClick();
                  onClose();
                }}
                aria-label="Close settings"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-hairline,rgba(255,255,255,0.1))] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </motion.button>
            </div>

            {/* Scrollable sections */}
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
              {/* 1. Tactile Skins & Sound Feedback */}
              <section className="rounded-2xl border border-[var(--border-hairline,rgba(255,255,255,0.1))] bg-[var(--bg-surface,var(--bg-card,#18181D))]/60 p-4 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary,var(--accent-coral,#E8A838))]/15 text-[var(--accent-primary,var(--accent-coral,#E8A838))]">
                    <Palette className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Tactile Surface
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Switch physical canvas material and ink palette.
                    </p>
                  </div>
                </div>

                {/* 3 Tactile Skin Cards */}
                <div
                  role="radiogroup"
                  aria-label="Tactile skin"
                  className="grid grid-cols-1 gap-2"
                >
                  {(skins ?? SKINS).map((option) => {
                    const active = skin === option.id;
                    const swatch = SKIN_SWATCHES[option.id];
                    return (
                      <motion.button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        whileTap={{ scale: 0.98 }}
                        transition={TACTILE_SPRING}
                        onClick={() => handleSelectSkin(option.id)}
                        className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[var(--accent-primary,var(--accent-coral,#E8A838))] bg-[var(--accent-primary,var(--accent-coral,#E8A838))]/10'
                            : 'border-[var(--border-hairline,rgba(255,255,255,0.08))] hover:border-[var(--border-hairline,rgba(255,255,255,0.2))]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {/* Mini material swatch */}
                          <span
                            aria-hidden="true"
                            className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-black/20 shadow-inner overflow-hidden"
                            style={{ backgroundColor: swatch.bg }}
                          >
                            {swatch.grid && (
                              <span
                                className="absolute inset-0 opacity-30"
                                style={{
                                  backgroundImage:
                                    'linear-gradient(to right, rgba(34,211,238,0.4) 1px, transparent 1px), linear-gradient(to bottom, rgba(34,211,238,0.4) 1px, transparent 1px)',
                                  backgroundSize: '8px 8px',
                                }}
                              />
                            )}
                            <span
                              className="relative h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: swatch.accent }}
                            />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                              {option.label}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)] truncate">
                              {option.description}
                            </p>
                          </div>
                        </div>

                        {active && (
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary,var(--accent-coral,#E8A838))] text-[var(--bg-canvas,#0B0B0C)]">
                            <Check className="h-3 w-3" strokeWidth={2.5} />
                          </span>
                        )}
                      </motion.button>
                    );
                  })}
                </div>

                {/* Discreet Tactile Sound & Haptics Mute Toggle */}
                <div className="flex items-center justify-between gap-3 border-t border-[var(--border-hairline,rgba(255,255,255,0.08))] pt-3.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline,rgba(255,255,255,0.1))] text-[var(--text-secondary)]">
                      {isMuted ? (
                        <VolumeX className="h-3.5 w-3.5" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--text-primary)]">
                        Tactile Sound &amp; Haptics
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                        {isMuted
                          ? 'Muted — silent visual feedback'
                          : 'Mechanical clicks, thuds & vibration'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={!isMuted}
                    aria-label="Toggle tactile sound and haptics"
                    onClick={handleToggleMute}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                      !isMuted
                        ? 'border-[var(--accent-primary,var(--accent-coral,#E8A838))] bg-[var(--accent-primary,var(--accent-coral,#E8A838))]'
                        : 'border-[var(--border-hairline,rgba(255,255,255,0.16))] bg-transparent'
                    }`}
                  >
                    <motion.span
                      layout
                      transition={TACTILE_SPRING}
                      className={`inline-block h-4 w-4 rounded-full shadow ${
                        !isMuted
                          ? 'translate-x-5 bg-[var(--bg-canvas,#0B0B0C)]'
                          : 'translate-x-1 bg-[var(--text-secondary)]'
                      }`}
                    />
                  </button>
                </div>
              </section>

              {/* 2. Privacy / App Lock */}
              <section className="rounded-2xl border border-[var(--border-hairline,rgba(255,255,255,0.1))] bg-[var(--bg-surface,var(--bg-card,#18181D))]/60 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary,var(--accent-coral,#E8A838))]/15 text-[var(--accent-primary,var(--accent-coral,#E8A838))]">
                      {pinEnabled ? (
                        <Lock className="h-4 w-4" />
                      ) : (
                        <LockOpen className="h-4 w-4" />
                      )}
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        Privacy &amp; App Lock
                      </h3>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                        {pinEnabled
                          ? 'Protected with a 4-digit local PIN.'
                          : 'Off by default for instant zero-friction capture.'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={pinEnabled}
                    aria-label="Toggle 4-digit PIN lock"
                    onClick={handleTogglePin}
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                      pinEnabled
                        ? 'border-[var(--accent-primary,var(--accent-coral,#E8A838))] bg-[var(--accent-primary,var(--accent-coral,#E8A838))]'
                        : 'border-[var(--border-hairline,rgba(255,255,255,0.16))] bg-transparent'
                    }`}
                  >
                    <motion.span
                      layout
                      transition={TACTILE_SPRING}
                      className={`inline-block h-5 w-5 rounded-full shadow ${
                        pinEnabled
                          ? 'translate-x-6 bg-[var(--bg-canvas,#0B0B0C)]'
                          : 'translate-x-1 bg-[var(--text-secondary)]'
                      }`}
                    />
                  </button>
                </div>

                {pinEnabled && !pinFlow && (
                  <div className="mt-3 flex items-center justify-between border-t border-[var(--border-hairline,rgba(255,255,255,0.08))] pt-3">
                    <span className="text-xs text-[var(--text-secondary)]">
                      Stored as a salted SHA-256 hash on this device.
                    </span>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      transition={TACTILE_SPRING}
                      onClick={handleStartChangePin}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline,rgba(255,255,255,0.12))] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:brightness-110 cursor-pointer"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-[var(--accent-primary,var(--accent-amber,#FFB84D))]" />
                      Change PIN
                    </motion.button>
                  </div>
                )}

                {pinSuccess && !pinFlow && (
                  <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-emerald-500">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    {pinSuccess}
                  </p>
                )}

                <AnimatePresence>
                  {pinFlow && pinPadMeta && (
                    <InlinePinPad
                      title={pinPadMeta.title}
                      subtitle={pinPadMeta.subtitle}
                      error={pinError}
                      isBusy={pinBusy}
                      shakeTrigger={pinShakeCount}
                      onComplete={handlePinPadComplete}
                      onCancel={() => {
                        setPinFlow(null);
                        setPinError(null);
                      }}
                    />
                  )}
                </AnimatePresence>
              </section>

              {/* 3. Local Backup & Safety Net */}
              <section className="rounded-2xl border border-[var(--border-hairline,rgba(255,255,255,0.1))] bg-[var(--bg-surface,var(--bg-card,#18181D))]/60 p-4 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary,var(--accent-amber,#FFB84D))]/15 text-[var(--accent-primary,var(--accent-amber,#FFB84D))]">
                    <ShieldCheck className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Local Backup &amp; Safety Net
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Export all lyrics, voice notes, transcripts, and photos to
                      a portable .zip archive.
                    </p>
                  </div>
                </div>

                {/* Export button */}
                <div>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    transition={TACTILE_SPRING}
                    onClick={handleExport}
                    disabled={isExporting}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary,var(--accent-coral,#E8A838))] px-4 py-2.5 text-sm font-semibold text-[var(--bg-canvas,#0B0B0C)] transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    {isExporting
                      ? `Packaging Archive (${exportProgress}%)...`
                      : 'Export Backup (.zip)'}
                  </motion.button>

                  {isExporting && (
                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <motion.div
                        className="h-full rounded-full bg-[var(--accent-primary,var(--accent-amber,#FFB84D))]"
                        initial={{ width: 0 }}
                        animate={{ width: `${exportProgress}%` }}
                        transition={{ duration: 0.15 }}
                      />
                    </div>
                  )}

                  {exportStatus && (
                    <p
                      className={`mt-2 flex items-start gap-1.5 text-xs ${
                        exportStatus.type === 'success'
                          ? 'text-emerald-500'
                          : 'text-red-400'
                      }`}
                    >
                      {exportStatus.type === 'success' ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>{exportStatus.message}</span>
                    </p>
                  )}
                </div>

                <div className="border-t border-[var(--border-hairline,rgba(255,255,255,0.08))] pt-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--text-primary)]">
                      Restore Mode
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Backup restore mode"
                      className="inline-flex rounded-xl border border-[var(--border-hairline,rgba(255,255,255,0.1))] p-0.5"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={restoreMode === 'merge'}
                        onClick={() => {
                          playClick();
                          setRestoreMode('merge');
                        }}
                        className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                          restoreMode === 'merge'
                            ? 'bg-[var(--bg-surface,var(--bg-card-elevated,#25252E))] text-[var(--text-primary)]'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        Merge
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={restoreMode === 'replace'}
                        onClick={() => {
                          playClick();
                          setRestoreMode('replace');
                        }}
                        className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                          restoreMode === 'replace'
                            ? 'bg-red-500/20 text-red-400'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        Replace
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-[var(--text-muted)]">
                    {restoreMode === 'merge'
                      ? 'Merge keeps existing ideas and imports or updates cards from the backup.'
                      : 'Replace clears your current library before restoring from the backup.'}
                  </p>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".zip,application/zip"
                    onChange={handleRestoreFileChange}
                    className="hidden"
                    aria-label="Select backup zip file"
                  />

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    transition={TACTILE_SPRING}
                    onClick={() => {
                      playClick();
                      fileInputRef.current?.click();
                    }}
                    disabled={isRestoring}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-hairline,rgba(255,255,255,0.14))] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:brightness-110 disabled:opacity-60 cursor-pointer"
                  >
                    <Upload className="h-4 w-4 text-[var(--accent-primary,var(--accent-amber,#FFB84D))]" />
                    {isRestoring
                      ? 'Restoring Archive...'
                      : 'Restore from Backup (.zip)'}
                  </motion.button>

                  {restoreStatus && (
                    <p
                      className={`flex items-start gap-1.5 text-xs ${
                        restoreStatus.type === 'success'
                          ? 'text-emerald-500'
                          : 'text-red-400'
                      }`}
                    >
                      {restoreStatus.type === 'success' ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>{restoreStatus.message}</span>
                    </p>
                  )}
                </div>
              </section>

              {/* 4. Local Storage Status */}
              <section className="rounded-2xl border border-[var(--border-hairline,rgba(255,255,255,0.1))] bg-[var(--bg-surface,var(--bg-card,#18181D))]/60 p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-hairline,rgba(255,255,255,0.1))] text-[var(--text-primary)]">
                    <HardDrive className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Local Storage Status
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      All recordings and photos live in your browser IndexedDB.
                    </p>
                  </div>
                </div>

                {statsLoading && !stats ? (
                  <p className="text-xs text-[var(--text-secondary)]">
                    Checking device storage...
                  </p>
                ) : (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between rounded-xl border border-[var(--border-hairline,rgba(255,255,255,0.06))] px-3 py-2.5">
                      <span className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                        <Database className="h-3.5 w-3.5 text-[var(--accent-primary,var(--accent-coral,#E8A838))]" />
                        Saved Ideas
                      </span>
                      <span className="font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                        {stats ? stats.count : '—'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between rounded-xl border border-[var(--border-hairline,rgba(255,255,255,0.06))] px-3 py-2.5">
                      <span className="text-xs text-[var(--text-secondary)]">
                        Persistence
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          stats?.persisted
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : 'bg-amber-500/15 text-amber-400'
                        }`}
                      >
                        {stats
                          ? stats.persisted
                            ? 'Persistent'
                            : 'Best-effort'
                          : 'Unknown'}
                      </span>
                    </div>

                    <div className="rounded-xl border border-[var(--border-hairline,rgba(255,255,255,0.06))] px-3 py-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-[var(--text-secondary)]">
                          Estimated Disk Usage
                        </span>
                        <span className="font-mono text-xs font-medium text-[var(--text-primary)] tabular-nums">
                          {stats
                            ? stats.quotaBytes !== null
                              ? `${formatBytes(stats.usageBytes)} / ${formatBytes(stats.quotaBytes)}`
                              : formatBytes(stats.usageBytes)
                            : 'Unavailable'}
                        </span>
                      </div>
                      {usagePercent !== null && (
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full bg-[var(--accent-primary,var(--accent-coral,#E8A838))]"
                            style={{ width: `${usagePercent}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </section>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
