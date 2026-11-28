import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Pause, Play, Volume2 } from 'lucide-react';
import { TACTILE_SPRING, useTactileFeedback } from '../hooks/useTactileFeedback';
import type { AudioBlock } from '../types/idea';

export type HighlightRange = [number, number];

interface MiniAudioPlayerProps {
  block: AudioBlock;
  query?: string;
  highlightRanges?: readonly HighlightRange[];
}

const BAR_COUNT = 34;
const AUDIO_PLAY_EVENT = 'scrapbook:audio-play';

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function buildWaveformBars(id: string, raw?: number[]): number[] {
  if (raw && raw.length > 0) {
    const bars: number[] = [];
    for (let i = 0; i < BAR_COUNT; i++) {
      const idx = Math.min(raw.length - 1, Math.floor((i / BAR_COUNT) * raw.length));
      const val = raw[idx] ?? 0.25;
      bars.push(Math.max(0.16, Math.min(1, val)));
    }
    return bars;
  }

  // Deterministic organic fallback waveform seeded by block id
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const bars: number[] = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    const norm = ((hash >>> 0) % 100) / 100;
    const envelope = Math.sin((i / (BAR_COUNT - 1)) * Math.PI) * 0.35 + 0.65;
    bars.push(Math.max(0.18, Math.min(1, (0.24 + norm * 0.72) * envelope)));
  }
  return bars;
}

/**
 * Highlights both Fuse.js fuzzy match ranges (inclusive [start, end] indices)
 * and exact query token substrings within `text`.
 */
export function renderHighlightedText(
  text: string,
  query?: string,
  fuseRanges?: readonly HighlightRange[]
): ReactNode {
  if (!text) return text;

  const intervals: HighlightRange[] = [];

  if (fuseRanges && fuseRanges.length > 0) {
    for (const [rawStart, rawEnd] of fuseRanges) {
      const start = Math.max(0, rawStart);
      const end = Math.min(text.length - 1, rawEnd);
      if (start <= end) {
        intervals.push([start, end]);
      }
    }
  }

  const trimmedQuery = query?.trim();
  if (trimmedQuery) {
    const lowerText = text.toLowerCase();
    const tokens = trimmedQuery
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 2);

    for (const token of tokens) {
      let fromIndex = 0;
      while (fromIndex < lowerText.length) {
        const foundAt = lowerText.indexOf(token, fromIndex);
        if (foundAt === -1) break;
        intervals.push([foundAt, foundAt + token.length - 1]);
        fromIndex = foundAt + token.length;
      }
    }
  }

  if (intervals.length === 0) {
    return text;
  }

  intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: HighlightRange[] = [];
  for (const [start, end] of intervals) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1] + 1) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }

  const nodes: ReactNode[] = [];
  let cursor = 0;

  merged.forEach(([start, end], idx) => {
    if (start > cursor) {
      nodes.push(text.slice(cursor, start));
    }
    nodes.push(
      <mark
        key={`hl-${idx}-${start}`}
        className="rounded-sm bg-[var(--accent-primary,var(--accent-amber,#E8A838))]/20 px-0.5 text-[var(--accent-primary,var(--accent-amber,#E8A838))] font-medium"
      >
        {text.slice(start, end + 1)}
      </mark>
    );
    cursor = end + 1;
  });

  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }

  return nodes;
}

export function MiniAudioPlayer({
  block,
  query,
  highlightRanges,
}: MiniAudioPlayerProps) {
  const { playClick, playTick } = useTactileFeedback();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const scrubbingRef = useRef(false);
  const lastTickBarRef = useRef<number>(-1);

  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [resolvedDuration, setResolvedDuration] = useState<number>(block.duration || 0);
  const [transcriptOpen, setTranscriptOpen] = useState(false);

  const bars = useMemo(
    () => buildWaveformBars(block.id, block.waveform),
    [block.id, block.waveform]
  );

  useEffect(() => {
    setResolvedDuration(block.duration || 0);
  }, [block.duration]);

  useEffect(() => {
    if (!block.audioBlob || block.audioBlob.size === 0) {
      setAudioUrl(null);
      return;
    }
    const url = URL.createObjectURL(block.audioBlob);
    setAudioUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [block.audioBlob]);

  useEffect(() => {
    const handleOtherPlay = (event: Event) => {
      const custom = event as CustomEvent<string>;
      if (custom.detail !== block.id && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    };
    window.addEventListener(AUDIO_PLAY_EVENT, handleOtherPlay);
    return () => window.removeEventListener(AUDIO_PLAY_EVENT, handleOtherPlay);
  }, [block.id]);

  const effectiveDuration =
    resolvedDuration > 0 && Number.isFinite(resolvedDuration)
      ? resolvedDuration
      : block.duration > 0
        ? block.duration
        : 0;

  const progress =
    effectiveDuration > 0 ? Math.min(1, Math.max(0, currentTime / effectiveDuration)) : 0;

  const togglePlay = async (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    playClick();
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    window.dispatchEvent(new CustomEvent(AUDIO_PLAY_EVENT, { detail: block.id }));
    try {
      await audio.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  };

  const seekAtClientX = (clientX: number, rect: DOMRect, emitTick: boolean) => {
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    const barIndex = Math.min(bars.length - 1, Math.floor(ratio * bars.length));

    if (emitTick && barIndex !== lastTickBarRef.current) {
      lastTickBarRef.current = barIndex;
      playTick();
    }

    const audio = audioRef.current;
    if (!audio || !audioUrl || effectiveDuration <= 0) return;

    const targetTime = ratio * effectiveDuration;
    audio.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!audioUrl || effectiveDuration <= 0) return;
    scrubbingRef.current = true;
    setIsScrubbing(true);
    lastTickBarRef.current = -1;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    seekAtClientX(e.clientX, e.currentTarget.getBoundingClientRect(), true);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    e.stopPropagation();
    seekAtClientX(e.clientX, e.currentTarget.getBoundingClientRect(), true);
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    e.stopPropagation();
    scrubbingRef.current = false;
    setIsScrubbing(false);
    lastTickBarRef.current = -1;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  const handleSliderKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !audioUrl || effectiveDuration <= 0) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      playTick();
      const delta = e.key === 'ArrowRight' ? 5 : -5;
      const targetTime = Math.min(effectiveDuration, Math.max(0, audio.currentTime + delta));
      audio.currentTime = targetTime;
      setCurrentTime(targetTime);
    }
  };

  const transcript = block.transcript.trim();
  const hasSearchHitInTranscript = Boolean(
    (highlightRanges && highlightRanges.length > 0) ||
      (query && query.trim().length >= 2 && transcript.toLowerCase().includes(query.trim().toLowerCase()))
  );
  const isTranscriptExpanded = transcriptOpen || hasSearchHitInTranscript;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="space-y-2"
    >
      <audio
        ref={audioRef}
        src={audioUrl ?? undefined}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setResolvedDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          if (!scrubbingRef.current) {
            setCurrentTime(e.currentTarget.currentTime);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
      />

      {/* Machined Tactile Pill Player */}
      <div
        className="flex items-center gap-3 rounded-full px-2.5 py-2 border transition-colors"
        style={{
          backgroundColor: 'var(--bg-elevated, var(--bg-card, rgba(128,128,128,0.08)))',
          borderColor: 'var(--border-hairline, var(--border-elevated, rgba(128,128,128,0.18)))',
        }}
      >
        <motion.button
          type="button"
          onClick={togglePlay}
          disabled={!audioUrl}
          whileTap={{ scale: 0.9 }}
          transition={TACTILE_SPRING}
          aria-label={isPlaying ? 'Pause voice memo' : 'Play voice memo'}
          className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 border"
          style={
            isPlaying
              ? {
                  backgroundColor: 'var(--accent-primary, var(--accent-coral, #E8A838))',
                  borderColor: 'transparent',
                  color: 'var(--bg-canvas, #0B0B0C)',
                }
              : {
                  backgroundColor: 'var(--bg-canvas, #0B0B0C)',
                  borderColor: 'var(--border-hairline, var(--border-elevated, rgba(128,128,128,0.2)))',
                  color: 'var(--text-primary)',
                }
          }
        >
          {isPlaying ? (
            <Pause className="w-3.5 h-3.5 fill-current" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-current translate-x-[1px]" />
          )}
        </motion.button>

        {/* Scrubbable Bar-Waveform */}
        <div
          role="slider"
          aria-label="Audio playback progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(effectiveDuration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={handleSliderKeyDown}
          className={`flex-1 h-8 flex items-center gap-[2.5px] cursor-ew-resize select-none touch-none py-1 focus:outline-none focus-visible:ring-2 rounded-md ${
            isScrubbing ? 'opacity-100' : 'opacity-95'
          }`}
        >
          {bars.map((amp, idx) => {
            const barPos = (idx + 0.5) / bars.length;
            const isFilled = barPos <= progress;
            const isPlayhead =
              (isPlaying || isScrubbing) && Math.abs(barPos - progress) < 1 / bars.length;

            return (
              <div
                key={idx}
                className="flex-1 rounded-full transition-colors duration-100"
                style={{
                  height: `${Math.round(amp * 100)}%`,
                  minHeight: '4px',
                  backgroundColor: isPlayhead
                    ? 'var(--text-primary)'
                    : isFilled
                      ? 'var(--accent-primary, var(--accent-coral, #E8A838))'
                      : 'var(--text-muted)',
                  opacity: isPlayhead ? 1 : isFilled ? 0.95 : 0.28,
                }}
              />
            );
          })}
        </div>

        {/* Live Elapsed Time in Monospace */}
        <div className="shrink-0 pr-2 flex flex-col items-end font-mono tabular-nums text-[11px] leading-tight">
          <span
            style={{
              color: isPlaying || isScrubbing
                ? 'var(--accent-primary, var(--accent-coral, #E8A838))'
                : 'var(--text-secondary)',
            }}
            className="font-medium"
          >
            {isPlaying || currentTime > 0
              ? formatAudioTime(currentTime)
              : formatAudioTime(effectiveDuration)}
          </span>
          {(isPlaying || currentTime > 0) && effectiveDuration > 0 && (
            <span
              className="text-[10px]"
              style={{ color: 'var(--text-muted)' }}
            >
              {formatAudioTime(effectiveDuration)}
            </span>
          )}
        </div>
      </div>

      {/* Expandable / Collapsible Speech-to-Text Transcript */}
      {transcript && (
        <div className="pl-3">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              playClick();
              setTranscriptOpen((prev) => !prev);
            }}
            aria-expanded={isTranscriptExpanded}
            className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.06em] cursor-pointer transition-opacity hover:opacity-100 opacity-75"
            style={{ color: 'var(--text-muted)' }}
          >
            <Volume2 className="w-3 h-3 shrink-0" />
            <span>Transcript</span>
            <motion.span
              animate={{ rotate: isTranscriptExpanded ? 180 : 0 }}
              transition={TACTILE_SPRING}
              className="inline-flex"
            >
              <ChevronDown className="w-3 h-3" />
            </motion.span>
          </button>

          <AnimatePresence initial={false}>
            {isTranscriptExpanded && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={TACTILE_SPRING}
                className="overflow-hidden"
              >
                <p
                  className="pt-1.5 text-[13px] leading-relaxed whitespace-pre-wrap break-words"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {renderHighlightedText(transcript, query, highlightRanges)}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

export default MiniAudioPlayer;
