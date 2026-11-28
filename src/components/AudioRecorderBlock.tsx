import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import type { AudioBlock } from '../types/idea';
import { useSpeechTranscription } from '../hooks/useSpeechTranscription';
import { TACTILE_SPRING, useTactileFeedback } from '../hooks/useTactileFeedback';
import { WaveformVisualizer } from './WaveformVisualizer';

export interface AudioRecorderHandle {
  isRecording: () => boolean;
  stopRecording: () => Promise<AudioBlock | null>;
}

export interface AudioRecorderBlockProps {
  /** Present when rendering an already-recorded AudioBlock in playback/edit mode */
  block?: AudioBlock;
  /** Start recording immediately on mount (when no block is provided) */
  autoStart?: boolean;
  /** Called when a new recording finishes and produces an AudioBlock */
  onRecordingComplete?: (block: AudioBlock) => void;
  /** Called if user cancels recording before saving (or mic fails and user dismisses) */
  onRecordingCancel?: () => void;
  /** Called when the user edits the transcript on a saved AudioBlock */
  onTranscriptChange?: (blockId: string, transcript: string) => void;
  /** Block ordering & deletion controls */
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onDelete?: () => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
}

const WAVEFORM_BAR_COUNT = 36;
const FALLBACK_WAVEFORM = Array.from({ length: WAVEFORM_BAR_COUNT }, (_, idx) => {
  const wave = Math.sin((idx / WAVEFORM_BAR_COUNT) * Math.PI * 2.4) * 0.25;
  const envelope = Math.sin((idx / (WAVEFORM_BAR_COUNT - 1)) * Math.PI) * 0.45;
  return Math.max(0.14, Math.min(0.95, 0.24 + envelope + wave * 0.5));
});

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `audio-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function formatDuration(seconds: number): string {
  const safeSeconds = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function isSafariOrIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isAppleDevice = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/.test(ua) && !/Chrome|CriOS|FxiOS|EdgiOS|Android/.test(ua);
  return isAppleDevice || isSafari;
}

export function negotiateAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = isSafariOrIOS()
    ? ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg']
    : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];

  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // Ignore browser quirks when probing MIME types.
    }
  }
  return '';
}

function resampleWaveform(rawSamples: number[], targetCount = WAVEFORM_BAR_COUNT): number[] {
  if (rawSamples.length === 0) {
    return [...FALLBACK_WAVEFORM];
  }
  if (rawSamples.length === targetCount) {
    return rawSamples.map((v) => Number(Math.max(0.08, Math.min(1, v)).toFixed(3)));
  }

  const out: number[] = [];
  for (let i = 0; i < targetCount; i += 1) {
    const start = Math.floor((i * rawSamples.length) / targetCount);
    const end = Math.max(start + 1, Math.floor(((i + 1) * rawSamples.length) / targetCount));
    let peak = 0;
    let sum = 0;
    let count = 0;
    for (let j = start; j < end && j < rawSamples.length; j += 1) {
      const val = rawSamples[j];
      if (val > peak) peak = val;
      sum += val;
      count += 1;
    }
    const blended = count > 0 ? peak * 0.65 + (sum / count) * 0.35 : 0.12;
    out.push(Number(Math.max(0.08, Math.min(1, blended)).toFixed(3)));
  }
  return out;
}

export const AudioRecorderBlock = forwardRef<AudioRecorderHandle, AudioRecorderBlockProps>(
  function AudioRecorderBlock(
    {
      block,
      autoStart = false,
      onRecordingComplete,
      onRecordingCancel,
      onTranscriptChange,
      onMoveUp,
      onMoveDown,
      onDelete,
      canMoveUp = false,
      canMoveDown = false,
    },
    ref
  ) {
    // --- Recording state ---
    const [recordingStatus, setRecordingStatus] = useState<'idle' | 'requesting' | 'recording' | 'stopping' | 'error'>('idle');
    const [recordingError, setRecordingError] = useState<string | null>(null);
    const [elapsedSeconds, setElapsedSeconds] = useState(0);
    const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);

    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const mediaStreamRef = useRef<MediaStream | null>(null);
    const audioCtxRef = useRef<AudioContext | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const samplesRef = useRef<number[]>([]);
    const recordingStartMsRef = useRef<number>(0);
    const timerIntervalRef = useRef<number | null>(null);
    const samplerIntervalRef = useRef<number | null>(null);
    const stopPromiseResolverRef = useRef<((result: AudioBlock | null) => void) | null>(null);
    const pendingStopPromiseRef = useRef<Promise<AudioBlock | null> | null>(null);
    const isCancelledRef = useRef(false);
    const isUnmountedRef = useRef(false);
    const statusRef = useRef(recordingStatus);
    statusRef.current = recordingStatus;

    const { playClick, playTick } = useTactileFeedback();
    const speech = useSpeechTranscription();
    const transcriptRef = useRef('');
    const interimRef = useRef('');
    const liveTranscriptScrollRef = useRef<HTMLDivElement | null>(null);
    transcriptRef.current = speech.transcript;
    interimRef.current = speech.interimTranscript;

    useEffect(() => {
      const el = liveTranscriptScrollRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }, [speech.transcript, speech.interimTranscript]);

    // --- Playback state ---
    const [audioUrl, setAudioUrl] = useState<string | null>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [mediaDuration, setMediaDuration] = useState<number>(block?.duration ?? 0);
    const audioElRef = useRef<HTMLAudioElement | null>(null);
    const blockDurationRef = useRef<number>(block?.duration ?? 0);
    blockDurationRef.current = block?.duration ?? 0;

    const audioBlob = block?.audioBlob;

    useEffect(() => {
      if (!audioBlob) {
        setAudioUrl(null);
        return;
      }
      const nextUrl = URL.createObjectURL(audioBlob);
      setAudioUrl(nextUrl);
      setCurrentTime(0);
      setIsPlaying(false);
      setMediaDuration(blockDurationRef.current);

      return () => {
        URL.revokeObjectURL(nextUrl);
      };
    }, [audioBlob]);

    const cleanupMediaResources = useCallback(() => {
      if (timerIntervalRef.current !== null) {
        window.clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      if (samplerIntervalRef.current !== null) {
        window.clearInterval(samplerIntervalRef.current);
        samplerIntervalRef.current = null;
      }
      if (mediaStreamRef.current) {
        for (const track of mediaStreamRef.current.getTracks()) {
          track.stop();
        }
        mediaStreamRef.current = null;
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => undefined);
        audioCtxRef.current = null;
      }
      setAnalyserNode(null);
    }, []);

    const startRecording = useCallback(async () => {
      if (block || statusRef.current === 'recording' || statusRef.current === 'requesting') {
        return;
      }
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function' ||
        typeof MediaRecorder === 'undefined'
      ) {
        setRecordingStatus('error');
        setRecordingError('Audio recording is not supported in this browser.');
        return;
      }

      isCancelledRef.current = false;
      setRecordingError(null);
      setRecordingStatus('requesting');
      setElapsedSeconds(0);
      chunksRef.current = [];
      samplesRef.current = [];
      speech.reset('');

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });

        if (isUnmountedRef.current || isCancelledRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        mediaStreamRef.current = stream;

        // Web Audio analyser for live waveform + stored amplitude samples
        let localAnalyser: AnalyserNode | null = null;
        const AudioCtx =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          try {
            const ctx = new AudioCtx();
            if (ctx.state === 'suspended') {
              await ctx.resume();
            }
            const source = ctx.createMediaStreamSource(stream);
            localAnalyser = ctx.createAnalyser();
            localAnalyser.fftSize = 128;
            localAnalyser.smoothingTimeConstant = 0.72;
            source.connect(localAnalyser);
            audioCtxRef.current = ctx;
            setAnalyserNode(localAnalyser);
          } catch {
            localAnalyser = null;
          }
        }

        const preferredMime = negotiateAudioMimeType();
        const recorder = preferredMime
          ? new MediaRecorder(stream, { mimeType: preferredMime })
          : new MediaRecorder(stream);

        mediaRecorderRef.current = recorder;

        recorder.ondataavailable = (event: BlobEvent) => {
          if (event.data && event.data.size > 0) {
            chunksRef.current.push(event.data);
          }
        };

        recorder.onerror = () => {
          if (isUnmountedRef.current) return;
          setRecordingStatus('error');
          setRecordingError('Recording stopped unexpectedly.');
          cleanupMediaResources();
          speech.stop();
          const resolver = stopPromiseResolverRef.current;
          stopPromiseResolverRef.current = null;
          pendingStopPromiseRef.current = null;
          resolver?.(null);
        };

        recorder.onstop = () => {
          speech.stop();
          cleanupMediaResources();

          const elapsedSec = Math.max(
            0.2,
            Number(((Date.now() - recordingStartMsRef.current) / 1000).toFixed(2))
          );
          const resolvedMime =
            recorder.mimeType ||
            preferredMime ||
            chunksRef.current[0]?.type ||
            'audio/webm';
          const audioBlob = new Blob(chunksRef.current, { type: resolvedMime });

          const combinedTranscript = [transcriptRef.current.trim(), interimRef.current.trim()]
            .filter(Boolean)
            .join(' ')
            .trim();

          const builtBlock: AudioBlock | null =
            isCancelledRef.current || audioBlob.size === 0
              ? null
              : {
                  id: generateId(),
                  type: 'audio',
                  audioBlob,
                  mimeType: resolvedMime,
                  duration: elapsedSec,
                  transcript: combinedTranscript,
                  waveform: resampleWaveform(samplesRef.current, WAVEFORM_BAR_COUNT),
                  createdAt: Date.now(),
                };

          mediaRecorderRef.current = null;
          if (!isUnmountedRef.current) {
            setRecordingStatus('idle');
          }

          const resolver = stopPromiseResolverRef.current;
          stopPromiseResolverRef.current = null;
          pendingStopPromiseRef.current = null;
          if (resolver) {
            resolver(builtBlock);
          } else if (builtBlock && !isUnmountedRef.current) {
            onRecordingComplete?.(builtBlock);
          }
        };

        recordingStartMsRef.current = Date.now();
        recorder.start(250);
        setRecordingStatus('recording');

        if (speech.isSupported) {
          speech.start();
        }

        timerIntervalRef.current = window.setInterval(() => {
          const secs = Math.floor((Date.now() - recordingStartMsRef.current) / 1000);
          setElapsedSeconds(secs);
        }, 250);

        if (localAnalyser) {
          const timeBuffer = new Uint8Array(localAnalyser.fftSize);
          samplerIntervalRef.current = window.setInterval(() => {
            if (!localAnalyser) return;
            localAnalyser.getByteTimeDomainData(timeBuffer);
            let sumSquares = 0;
            for (let i = 0; i < timeBuffer.length; i += 1) {
              const norm = (timeBuffer[i] - 128) / 128;
              sumSquares += norm * norm;
            }
            const rms = Math.sqrt(sumSquares / Math.max(1, timeBuffer.length));
            const scaled = Math.min(1, Math.max(0.08, rms * 3.2));
            samplesRef.current.push(scaled);
          }, 90);
        }
      } catch (err) {
        cleanupMediaResources();
        speech.stop();
        if (isUnmountedRef.current) return;
        const message =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Microphone permission denied. Allow mic access in browser settings to record.'
            : err instanceof DOMException && err.name === 'NotFoundError'
              ? 'No microphone was found on this device.'
              : 'Could not access the microphone.';
        setRecordingStatus('error');
        setRecordingError(message);
      }
    }, [block, cleanupMediaResources, onRecordingComplete, speech]);

    const stopRecording = useCallback((): Promise<AudioBlock | null> => {
      if (pendingStopPromiseRef.current) {
        return pendingStopPromiseRef.current;
      }

      const recorder = mediaRecorderRef.current;
      if (!recorder || recorder.state === 'inactive') {
        if (statusRef.current === 'requesting') {
          isCancelledRef.current = true;
          cleanupMediaResources();
          setRecordingStatus('idle');
        }
        return Promise.resolve(null);
      }

      setRecordingStatus('stopping');
      const promise = new Promise<AudioBlock | null>((resolve) => {
        stopPromiseResolverRef.current = resolve;
        try {
          recorder.stop();
        } catch {
          stopPromiseResolverRef.current = null;
          pendingStopPromiseRef.current = null;
          cleanupMediaResources();
          speech.stop();
          setRecordingStatus('idle');
          resolve(null);
        }
      });
      pendingStopPromiseRef.current = promise;
      return promise;
    }, [cleanupMediaResources, speech]);

    const handleStopClick = useCallback(async () => {
      playClick();
      const recorded = await stopRecording();
      if (recorded && !isUnmountedRef.current) {
        onRecordingComplete?.(recorded);
      }
    }, [onRecordingComplete, playClick, stopRecording]);

    const handleCancelRecording = useCallback(() => {
      playClick();
      isCancelledRef.current = true;
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          cleanupMediaResources();
        }
      } else {
        cleanupMediaResources();
      }
      speech.stop();
      setRecordingStatus('idle');
      onRecordingCancel?.();
    }, [cleanupMediaResources, onRecordingCancel, playClick, speech]);

    useImperativeHandle(
      ref,
      () => ({
        isRecording: () =>
          statusRef.current === 'recording' ||
          statusRef.current === 'requesting' ||
          statusRef.current === 'stopping',
        stopRecording,
      }),
      [stopRecording]
    );

    useEffect(() => {
      isUnmountedRef.current = false;
      if (!block && autoStart) {
        void startRecording();
      }
      return () => {
        isUnmountedRef.current = true;
        isCancelledRef.current = true;
        const recorder = mediaRecorderRef.current;
        if (recorder && recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            // Ignore errors on unmount teardown.
          }
        }
        cleanupMediaResources();
      };
      // Only run autoStart once on mount for a recording-mode instance.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // --- Playback handlers ---
    const togglePlay = useCallback(() => {
      const audio = audioElRef.current;
      if (!audio) return;
      playClick();
      if (audio.paused) {
        void audio.play().catch(() => {
          setIsPlaying(false);
        });
      } else {
        audio.pause();
      }
    }, [playClick]);

    const effectiveDuration = useMemo(() => {
      if (Number.isFinite(mediaDuration) && mediaDuration > 0) {
        return mediaDuration;
      }
      return block?.duration ?? 0;
    }, [block?.duration, mediaDuration]);

    const handleSeekWaveform = useCallback(
      (barIndex: number, totalBars: number) => {
        const audio = audioElRef.current;
        if (!audio || effectiveDuration <= 0) return;
        playTick();
        const ratio = (barIndex + 0.5) / totalBars;
        const target = Math.max(0, Math.min(effectiveDuration, ratio * effectiveDuration));
        audio.currentTime = target;
        setCurrentTime(target);
      },
      [effectiveDuration, playTick]
    );

    // Render Playback Mode if `block` is provided
    if (block) {
      const bars =
        block.waveform && block.waveform.length > 0 ? block.waveform : FALLBACK_WAVEFORM;
      const progressRatio =
        effectiveDuration > 0 ? Math.min(1, Math.max(0, currentTime / effectiveDuration)) : 0;

      return (
        <div className="surface-card-elevated rounded-2xl p-3.5 space-y-3">
          {audioUrl && (
            <audio
              ref={audioElRef}
              src={audioUrl}
              preload="metadata"
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (Number.isFinite(d) && d > 0) {
                  setMediaDuration(d);
                }
              }}
              onTimeUpdate={(e) => {
                setCurrentTime(e.currentTarget.currentTime);
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => {
                setIsPlaying(false);
                setCurrentTime(0);
              }}
            />
          )}

          {/* Header row: badge + reorder/delete controls */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[var(--accent-coral-soft)] text-[var(--accent-coral)]">
                <Mic className="h-3 w-3" />
              </span>
              <span>Voice Note</span>
              <span className="font-mono tabular-nums text-[var(--text-muted)]">
                {isPlaying
                  ? `${formatDuration(currentTime)} / ${formatDuration(effectiveDuration)}`
                  : formatDuration(effectiveDuration)}
              </span>
            </div>

            <div className="flex items-center gap-1">
              {onMoveUp && (
                <button
                  type="button"
                  onClick={onMoveUp}
                  disabled={!canMoveUp}
                  aria-label="Move audio block up"
                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/5 disabled:opacity-30 disabled:pointer-events-none transition"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
              )}
              {onMoveDown && (
                <button
                  type="button"
                  onClick={onMoveDown}
                  disabled={!canMoveDown}
                  aria-label="Move audio block down"
                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/5 disabled:opacity-30 disabled:pointer-events-none transition"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={onDelete}
                  aria-label="Delete audio block"
                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[#FF5A36] hover:bg-[var(--accent-coral-soft)] transition"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Playable waveform bar */}
          <div className="flex items-center gap-3">
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              transition={TACTILE_SPRING}
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause voice note' : 'Play voice note'}
              className="shrink-0 h-10 w-10 rounded-full flex items-center justify-center text-white shadow-[var(--shadow-button)] cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary, #FF5A36)' }}
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" />
              )}
            </motion.button>

            <div
              className="flex-1 flex items-center gap-[3px] h-10 cursor-pointer select-none"
              role="slider"
              aria-label="Audio playback position"
              aria-valuemin={0}
              aria-valuemax={Math.round(effectiveDuration)}
              aria-valuenow={Math.round(currentTime)}
            >
              {bars.map((amp, idx) => {
                const barRatio = (idx + 0.5) / bars.length;
                const isPlayed = barRatio <= progressRatio;
                const heightPct = Math.round(Math.max(16, Math.min(100, amp * 100)));
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSeekWaveform(idx, bars.length)}
                    aria-label={`Seek to ${Math.round(barRatio * 100)}%`}
                    className="flex-1 h-full flex items-center justify-center p-0 bg-transparent border-0 cursor-pointer"
                  >
                    <span
                      className="w-full rounded-full transition-colors duration-100"
                      style={{
                        height: `${heightPct}%`,
                        background: isPlayed
                          ? 'var(--accent-primary, #FF5A36)'
                          : 'var(--border-hairline, rgba(128, 128, 128, 0.25))',
                      }}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Editable transcript */}
          <div>
            <textarea
              value={block.transcript}
              onChange={(e) => onTranscriptChange?.(block.id, e.target.value)}
              rows={2}
              placeholder="Add or edit transcript / vocal notes..."
              className="w-full resize-none rounded-xl bg-transparent border border-[var(--border-hairline,rgba(255,255,255,0.08))] px-3 py-2 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary,#FF5A36)] transition"
            />
          </div>
        </div>
      );
    }

    // Render Active Recording Mode (Physical Red Recording State)
    const isActivelyRecording = recordingStatus === 'recording' || recordingStatus === 'requesting';
    return (
      <div
        className={`rounded-2xl p-4 space-y-3 border transition-colors duration-200 ${
          isActivelyRecording
            ? 'bg-red-500/[0.06] border-red-500/45 shadow-[0_0_28px_-10px_rgba(239,68,68,0.4)]'
            : 'bg-transparent border-[var(--border-hairline,rgba(255,255,255,0.1))]'
        }`}
      >
        {/* Top bar: physical red LED + status + timer */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                recordingStatus === 'recording'
                  ? 'bg-[#EF4444] animate-pulse shadow-[0_0_12px_#EF4444]'
                  : recordingStatus === 'error'
                    ? 'bg-amber-400'
                    : 'bg-[var(--text-muted)]'
              }`}
            />
            <span
              className={`text-xs font-mono font-semibold uppercase tracking-widest ${
                recordingStatus === 'recording'
                  ? 'text-[#EF4444]'
                  : 'text-[var(--text-primary)]'
              }`}
            >
              {recordingStatus === 'requesting'
                ? 'Arming Mic...'
                : recordingStatus === 'recording'
                  ? 'REC'
                  : recordingStatus === 'stopping'
                    ? 'Finishing...'
                    : recordingStatus === 'error'
                      ? 'Mic Unavailable'
                      : 'Ready to Record'}
            </span>
          </div>

          <span
            className={`font-mono tabular-nums text-sm font-semibold ${
              recordingStatus === 'recording' ? 'text-[#EF4444]' : 'text-[var(--text-secondary)]'
            }`}
          >
            {formatDuration(elapsedSeconds)}
          </span>
        </div>

        {recordingStatus === 'error' ? (
          <div className="space-y-3 py-1">
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {recordingError ?? 'Could not start recording.'}
            </p>
            <div className="flex items-center gap-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={TACTILE_SPRING}
                onClick={() => {
                  playClick();
                  void startRecording();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EF4444] text-white text-sm font-semibold cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry Mic
              </motion.button>
              {onRecordingCancel && (
                <button
                  type="button"
                  onClick={handleCancelRecording}
                  className="px-3.5 py-2 rounded-xl border border-[var(--border-hairline,rgba(255,255,255,0.1))] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
                >
                  Dismiss
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Real-time 60fps reactive frequency waveform */}
            <div className="rounded-xl bg-black/20 border border-red-500/20 px-3 py-2">
              <WaveformVisualizer
                analyser={analyserNode}
                isActive={recordingStatus === 'recording'}
                barCount={WAVEFORM_BAR_COUNT}
                height={56}
              />
            </div>

            {/* Live scrolling speech-to-text preview */}
            <div
              ref={liveTranscriptScrollRef}
              className="rounded-xl border border-[var(--border-hairline,rgba(255,255,255,0.08))] px-3 py-2.5 min-h-[56px] max-h-28 overflow-y-auto scroll-smooth"
            >
              {speech.transcript || speech.interimTranscript ? (
                <p className="text-sm leading-relaxed text-[var(--text-primary)]">
                  <span>{speech.transcript}</span>
                  {speech.interimTranscript && (
                    <span className="text-[var(--text-secondary)] italic">
                      {speech.transcript ? ' ' : ''}
                      {speech.interimTranscript}
                    </span>
                  )}
                </p>
              ) : (
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  {!speech.isSupported
                    ? 'Live transcript unavailable in this browser — you can type notes after stopping.'
                    : speech.error
                      ? `${speech.error} You can edit transcript after stopping.`
                      : 'Listening for lyrics or spoken notes...'}
                </p>
              )}
            </div>

            {/* Action buttons */}
            <div className="flex items-center justify-between gap-3 pt-1">
              {onRecordingCancel ? (
                <button
                  type="button"
                  onClick={handleCancelRecording}
                  className="px-3.5 py-2 rounded-xl border border-[var(--border-hairline,rgba(255,255,255,0.1))] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
                >
                  Discard
                </button>
              ) : (
                <span />
              )}

              {recordingStatus === 'idle' ? (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  transition={TACTILE_SPRING}
                  onClick={() => {
                    playClick();
                    void startRecording();
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#EF4444] text-white text-sm font-semibold shadow-[0_6px_18px_-4px_rgba(239,68,68,0.5)] cursor-pointer"
                >
                  <Mic className="h-4 w-4" />
                  Start Recording
                </motion.button>
              ) : (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  transition={TACTILE_SPRING}
                  onClick={() => void handleStopClick()}
                  disabled={recordingStatus === 'stopping'}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#EF4444] text-white text-sm font-semibold shadow-[0_6px_18px_-4px_rgba(239,68,68,0.5)] disabled:opacity-60 cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  {recordingStatus === 'stopping' ? 'Saving...' : 'Stop & Keep'}
                </motion.button>
              )}
            </div>
          </>
        )}
      </div>
    );
  }
);
