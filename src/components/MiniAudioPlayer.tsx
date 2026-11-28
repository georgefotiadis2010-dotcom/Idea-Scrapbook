import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { motion } from 'framer-motion';
import { Pause, Play, Volume2 } from 'lucide-react';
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
        className="rounded-sm bg-[var(--accent-amber-soft)] px-0.5 text-amber font-medium"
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
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [resolvedDuration, setResolvedDuration] = useState<number>(block.duration || 0);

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

  const handleWaveformSeek = (e: MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio || !audioUrl || effectiveDuration <= 0) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const targetTime = ratio * effectiveDuration;
    audio.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  const handleSliderKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !audioUrl || effectiveDuration <= 0) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      const delta = e.key === 'ArrowRight' ? 5 : -5;
      const targetTime = Math.min(effectiveDuration, Math.max(0, audio.currentTime + delta));
      audio.currentTime = targetTime;
      setCurrentTime(targetTime);
    }
  };

  const transcript = block.transcript.trim();

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="rounded-2xl bg-[#131318] border border-white/[0.07] px-3 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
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
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
      />

      <div className="flex items-center gap-3">
        <motion.button
          type="button"
          onClick={togglePlay}
          disabled={!audioUrl}
          whileTap={{ scale: 0.9 }}
          transition={{ type: 'spring', stiffness: 400, damping: 32 }}
          aria-label={isPlaying ? 'Pause voice memo' : 'Play voice memo'}
          className={`shrink-0 w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            isPlaying
              ? 'bg-coral text-white shadow-[var(--shadow-button)]'
              : 'bg-[#22222A] text-ink hover:bg-[#2A2A34] border border-white/10'
          } disabled:opacity-40`}
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current translate-x-[1px]" />
          )}
        </motion.button>

        <div
          role="slider"
          aria-label="Audio playback progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(effectiveDuration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={handleWaveformSeek}
          onKeyDown={handleSliderKeyDown}
          className="flex-1 h-8 flex items-center gap-[2.5px] cursor-pointer select-none py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-coral rounded-md"
        >
          {bars.map((amp, idx) => {
            const barPos = (idx + 0.5) / bars.length;
            const isFilled = barPos <= progress;
            const isPlayhead =
              isPlaying && Math.abs(barPos - progress) < 1 / bars.length;

            return (
              <div
                key={idx}
                className={`flex-1 rounded-full transition-colors duration-150 ${
                  isPlayhead
                    ? 'bg-amber'
                    : isFilled
                      ? 'bg-coral'
                      : 'bg-white/15'
                }`}
                style={{
                  height: `${Math.round(amp * 100)}%`,
                  minHeight: '4px',
                }}
              />
            );
          })}
        </div>

        <div className="shrink-0 flex flex-col items-end font-mono tabular-nums text-[11px] leading-tight">
          <span className={isPlaying ? 'text-coral font-medium' : 'text-ink-muted'}>
            {isPlaying || currentTime > 0
              ? formatAudioTime(currentTime)
              : formatAudioTime(effectiveDuration)}
          </span>
          {(isPlaying || currentTime > 0) && effectiveDuration > 0 && (
            <span className="text-[10px] text-ink-subtle">
              {formatAudioTime(effectiveDuration)}
            </span>
          )}
        </div>
      </div>

      {transcript && (
        <div className="mt-2 pt-2 border-t border-white/[0.06] flex items-start gap-1.5">
          <Volume2 className="w-3.5 h-3.5 text-ink-subtle shrink-0 mt-0.5" />
          <p className="text-xs text-ink-muted leading-relaxed line-clamp-2">
            {renderHighlightedText(transcript, query, highlightRanges)}
          </p>
        </div>
      )}
    </div>
  );
}

export default MiniAudioPlayer;
