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
  CheckCircle2,
  Database,
  Delete,
  Download,
  HardDrive,
  KeyRound,
  Lock,
  LockOpen,
  RotateCcw,
  ShieldCheck,
  Upload,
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

  useEffect(() => {
    setDigits('');
  }, [title, subtitle]);

  useEffect(() => {
    if (shakeTrigger === 0) return;
    setIsShaking(true);
    const timer = window.setTimeout(() => {
      setIsShaking(false);
      setDigits('');
    }, 380);
    return () => window.clearTimeout(timer);
  }, [shakeTrigger]);

  const handleDigit = useCallback(
    (digit: string) => {
      if (isBusy || isShaking || digits.length >= 4) return;
      const next = digits + digit;
      setDigits(next);
      if (next.length === 4) {
        onComplete(next);
      }
    },
    [digits, isBusy, isShaking, onComplete]
  );

  const handleBackspace = useCallback(() => {
    if (isBusy || isShaking) return;
    setDigits((prev) => prev.slice(0, -1));
  }, [isBusy, isShaking]);

  const handleClear = useCallback(() => {
    if (isBusy || isShaking) return;
    setDigits('');
  }, [isBusy, isShaking]);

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
      <div className="mt-3 rounded-2xl border border-white/10 bg-[#131317] p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-[#F5F5F7]">{title}</p>
            <p className="mt-0.5 text-xs text-[#9E9EA9]">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg px-2 py-1 text-xs font-medium text-[#9E9EA9] transition-colors hover:bg-white/5 hover:text-[#F5F5F7]"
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
                  backgroundColor: isShaking
                    ? '#FF5A36'
                    : filled
                      ? '#FF5A36'
                      : 'rgba(255, 255, 255, 0.08)',
                  borderColor: filled
                    ? 'rgba(255, 184, 77, 0.7)'
                    : 'rgba(255, 255, 255, 0.16)',
                }}
                transition={{ type: 'spring', stiffness: 520, damping: 28 }}
                className="h-3.5 w-3.5 rounded-full border"
              />
            );
          })}
        </motion.div>

        {error && (
          <p className="mb-3 text-center text-xs font-medium text-[#FF5A36]">
            {error}
          </p>
        )}

        <div className="grid grid-cols-3 gap-2">
          {KEYPAD_DIGITS.map((digit) => (
            <motion.button
              key={digit}
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => handleDigit(digit)}
              disabled={isBusy}
              className="flex h-11 items-center justify-center rounded-xl border border-white/8 bg-[#1E1E25] text-base font-semibold text-[#F5F5F7] tabular-nums transition-colors hover:bg-[#26262F] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A36]"
            >
              {digit}
            </motion.button>
          ))}

          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={handleClear}
            disabled={isBusy || digits.length === 0}
            aria-label="Clear PIN digits"
            className="flex h-11 items-center justify-center gap-1 rounded-xl border border-white/6 bg-[#18181D] text-[11px] font-medium uppercase tracking-wider text-[#9E9EA9] transition-colors hover:text-[#F5F5F7] disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" />
            Clear
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={() => handleDigit('0')}
            disabled={isBusy}
            className="flex h-11 items-center justify-center rounded-xl border border-white/8 bg-[#1E1E25] text-base font-semibold text-[#F5F5F7] tabular-nums transition-colors hover:bg-[#26262F] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A36]"
          >
            0
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={handleBackspace}
            disabled={isBusy || digits.length === 0}
            aria-label="Backspace PIN digit"
            className="flex h-11 items-center justify-center rounded-xl border border-white/6 bg-[#18181D] text-[#9E9EA9] transition-colors hover:text-[#F5F5F7] disabled:opacity-40"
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

  const handleTogglePin = () => {
    setPinError(null);
    setPinSuccess(null);

    if (pinEnabled) {
      setPinFlow({ purpose: 'disable', step: 'verify-current' });
    } else {
      setPinFlow({ purpose: 'enable', step: 'create' });
    }
  };

  const handleStartChangePin = () => {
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
            onClick={onClose}
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            aria-hidden="true"
          />

          {/* Tactile drawer */}
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 400, damping: 36 }}
            className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#0E0E11] shadow-2xl pt-safe pb-safe"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
              <div>
                <h2
                  id="settings-drawer-title"
                  className="text-lg font-semibold tracking-tight text-[#F5F5F7]"
                >
                  Vault &amp; Settings
                </h2>
                <p className="text-xs text-[#9E9EA9]">
                  Local-first privacy, backups, and device storage
                </p>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={onClose}
                aria-label="Close settings"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#18181D] text-[#9E9EA9] transition-colors hover:border-white/20 hover:text-[#F5F5F7]"
              >
                <X className="h-4 w-4" />
              </motion.button>
            </div>

            {/* Scrollable sections */}
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
              {/* 1. Privacy / App Lock */}
              <section className="rounded-2xl surface-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FF5A36]/15 text-[#FF5A36]">
                      {pinEnabled ? (
                        <Lock className="h-4 w-4" />
                      ) : (
                        <LockOpen className="h-4 w-4" />
                      )}
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-[#F5F5F7]">
                        Privacy &amp; App Lock
                      </h3>
                      <p className="mt-0.5 text-xs text-[#9E9EA9]">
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
                        ? 'border-[#FF5A36] bg-[#FF5A36]'
                        : 'border-white/14 bg-[#25252E]'
                    }`}
                  >
                    <motion.span
                      layout
                      transition={{
                        type: 'spring',
                        stiffness: 500,
                        damping: 30,
                      }}
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow ${
                        pinEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {pinEnabled && !pinFlow && (
                  <div className="mt-3 flex items-center justify-between border-t border-white/6 pt-3">
                    <span className="text-xs text-[#9E9EA9]">
                      Stored as a salted SHA-256 hash on this device.
                    </span>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      onClick={handleStartChangePin}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#202027] px-2.5 py-1.5 text-xs font-medium text-[#F5F5F7] transition-colors hover:border-white/20"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-[#FFB84D]" />
                      Change PIN
                    </motion.button>
                  </div>
                )}

                {pinSuccess && !pinFlow && (
                  <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-emerald-400">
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

              {/* 2. Local Backup & Safety Net */}
              <section className="rounded-2xl surface-card p-4 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFB84D]/15 text-[#FFB84D]">
                    <ShieldCheck className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[#F5F5F7]">
                      Local Backup &amp; Safety Net
                    </h3>
                    <p className="mt-0.5 text-xs text-[#9E9EA9]">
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
                    onClick={handleExport}
                    disabled={isExporting}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF5A36] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_6px_18px_-6px_rgba(255,90,54,0.45)] transition-opacity hover:opacity-95 disabled:opacity-60"
                  >
                    <Download className="h-4 w-4" />
                    {isExporting
                      ? `Packaging Archive (${exportProgress}%)...`
                      : 'Export Backup (.zip)'}
                  </motion.button>

                  {isExporting && (
                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <motion.div
                        className="h-full rounded-full bg-[#FFB84D]"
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
                          ? 'text-emerald-400'
                          : 'text-[#FF5A36]'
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

                <div className="border-t border-white/6 pt-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#F5F5F7]">
                      Restore Mode
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Backup restore mode"
                      className="inline-flex rounded-xl border border-white/10 bg-[#121216] p-0.5"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={restoreMode === 'merge'}
                        onClick={() => setRestoreMode('merge')}
                        className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                          restoreMode === 'merge'
                            ? 'bg-[#25252E] text-[#F5F5F7]'
                            : 'text-[#9E9EA9] hover:text-[#F5F5F7]'
                        }`}
                      >
                        Merge
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={restoreMode === 'replace'}
                        onClick={() => setRestoreMode('replace')}
                        className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                          restoreMode === 'replace'
                            ? 'bg-[#FF5A36]/20 text-[#FF5A36]'
                            : 'text-[#9E9EA9] hover:text-[#F5F5F7]'
                        }`}
                      >
                        Replace
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-[#9E9EA9]">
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
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isRestoring}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#202027] px-4 py-2.5 text-sm font-medium text-[#F5F5F7] transition-colors hover:border-white/22 hover:bg-[#26262F] disabled:opacity-60"
                  >
                    <Upload className="h-4 w-4 text-[#FFB84D]" />
                    {isRestoring
                      ? 'Restoring Archive...'
                      : 'Restore from Backup (.zip)'}
                  </motion.button>

                  {restoreStatus && (
                    <p
                      className={`flex items-start gap-1.5 text-xs ${
                        restoreStatus.type === 'success'
                          ? 'text-emerald-400'
                          : 'text-[#FF5A36]'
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

              {/* 3. Local Storage Status */}
              <section className="rounded-2xl surface-card p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/8 text-[#F5F5F7]">
                    <HardDrive className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[#F5F5F7]">
                      Local Storage Status
                    </h3>
                    <p className="mt-0.5 text-xs text-[#9E9EA9]">
                      All recordings and photos live in your browser IndexedDB.
                    </p>
                  </div>
                </div>

                {statsLoading && !stats ? (
                  <p className="text-xs text-[#9E9EA9]">
                    Checking device storage...
                  </p>
                ) : (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between rounded-xl bg-[#131317] px-3 py-2.5">
                      <span className="flex items-center gap-2 text-xs text-[#9E9EA9]">
                        <Database className="h-3.5 w-3.5 text-[#FF5A36]" />
                        Saved Ideas
                      </span>
                      <span className="text-sm font-semibold text-[#F5F5F7] tabular-nums">
                        {stats ? stats.count : '—'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between rounded-xl bg-[#131317] px-3 py-2.5">
                      <span className="text-xs text-[#9E9EA9]">
                        Persistence
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          stats?.persisted
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-amber-500/15 text-[#FFB84D]'
                        }`}
                      >
                        {stats
                          ? stats.persisted
                            ? 'Persistent'
                            : 'Best-effort'
                          : 'Unknown'}
                      </span>
                    </div>

                    <div className="rounded-xl bg-[#131317] px-3 py-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-[#9E9EA9]">
                          Estimated Disk Usage
                        </span>
                        <span className="text-xs font-medium text-[#F5F5F7] tabular-nums">
                          {stats
                            ? stats.quotaBytes !== null
                              ? `${formatBytes(stats.usageBytes)} / ${formatBytes(stats.quotaBytes)}`
                              : formatBytes(stats.usageBytes)
                            : 'Unavailable'}
                        </span>
                      </div>
                      {usagePercent !== null && (
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/8">
                          <div
                            className="h-full rounded-full bg-[#FF5A36]"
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
