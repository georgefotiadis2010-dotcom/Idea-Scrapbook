import { useEffect, useMemo, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { motion } from 'framer-motion';
import { MapPin } from 'lucide-react';
import type { FuseResultMatch } from 'fuse.js';
import type { AudioBlock, IdeaBlock, IdeaCard, ImageBlock, TextBlock } from '../types/idea';
import type { SearchResultItem } from '../utils/search';
import { formatRelativeTime } from '../utils/geo';
import {
  MiniAudioPlayer,
  renderHighlightedText,
  type HighlightRange,
} from './MiniAudioPlayer';

interface IdeaCardViewProps {
  item: SearchResultItem;
  query?: string;
  onSelectCard: (card: IdeaCard) => void;
  onOpenImage?: (images: ImageBlock[], index: number) => void;
  onSelectTag?: (tag: string) => void;
  onSelectLocation?: (location: string) => void;
}

type DisplaySegment =
  | { kind: 'text'; block: TextBlock }
  | { kind: 'audio'; block: AudioBlock }
  | { kind: 'images'; blocks: ImageBlock[]; startImageIndex: number };

function groupBlocksForDisplay(blocks: IdeaBlock[]): {
  segments: DisplaySegment[];
  allImages: ImageBlock[];
} {
  const segments: DisplaySegment[] = [];
  const allImages: ImageBlock[] = [];

  for (const block of blocks) {
    if (block.type === 'image') {
      const last = segments[segments.length - 1];
      if (last && last.kind === 'images') {
        last.blocks.push(block);
      } else {
        segments.push({
          kind: 'images',
          blocks: [block],
          startImageIndex: allImages.length,
        });
      }
      allImages.push(block);
    } else if (block.type === 'text') {
      segments.push({ kind: 'text', block });
    } else if (block.type === 'audio') {
      segments.push({ kind: 'audio', block });
    }
  }

  return { segments, allImages };
}

/**
 * Maps Fuse.js `indices` on a `'\n'`-joined searchable field (such as
 * `textContent` or `transcripts`) back to each non-empty block's trimmed text.
 */
function mapJoinedMatchIndices<T extends { id: string }>(
  blocks: T[],
  getRawText: (block: T) => string,
  indices?: readonly [number, number][]
): Map<string, HighlightRange[]> {
  const map = new Map<string, HighlightRange[]>();
  if (!indices || indices.length === 0) return map;

  let cursor = 0;
  for (const block of blocks) {
    const raw = getRawText(block);
    if (raw.trim().length === 0) continue;

    const blockStart = cursor;
    const blockEnd = cursor + raw.length - 1;
    const leadingTrim = raw.length - raw.trimStart().length;
    const trimmedLen = raw.trim().length;

    const localRanges: HighlightRange[] = [];
    for (const [s, e] of indices) {
      if (e < blockStart || s > blockEnd) continue;
      const localStart = Math.max(0, Math.max(s, blockStart) - blockStart - leadingTrim);
      const localEnd = Math.min(
        trimmedLen - 1,
        Math.min(e, blockEnd) - blockStart - leadingTrim
      );
      if (localStart <= localEnd) {
        localRanges.push([localStart, localEnd]);
      }
    }

    if (localRanges.length > 0) {
      map.set(block.id, localRanges);
    }

    cursor += raw.length + 1; // +1 for '\n' joiner in toSearchableDocument
  }

  return map;
}

function shiftRangesForTrimmed(
  raw: string,
  indices?: readonly [number, number][]
): HighlightRange[] | undefined {
  if (!indices || indices.length === 0) return undefined;
  const leadingTrim = raw.length - raw.trimStart().length;
  const trimmedLen = raw.trim().length;
  const out: HighlightRange[] = [];

  for (const [s, e] of indices) {
    const start = Math.max(0, s - leadingTrim);
    const end = Math.min(trimmedLen - 1, e - leadingTrim);
    if (start <= end) {
      out.push([start, end]);
    }
  }

  return out.length > 0 ? out : undefined;
}

function collectCardMatchHighlights(
  card: IdeaCard,
  matches?: readonly FuseResultMatch[]
) {
  if (!matches || matches.length === 0) {
    return {
      titleRanges: undefined as HighlightRange[] | undefined,
      locationRanges: undefined as HighlightRange[] | undefined,
      textRangesByBlockId: new Map<string, HighlightRange[]>(),
      audioRangesByBlockId: new Map<string, HighlightRange[]>(),
      tagRangesByIndex: new Map<number, HighlightRange[]>(),
    };
  }

  const titleMatch = matches.find((m) => m.key === 'title');
  const locationMatch = matches.find((m) => m.key === 'locationLabel');
  const textMatch = matches.find((m) => m.key === 'textContent');
  const transcriptMatch = matches.find((m) => m.key === 'transcripts');

  const textBlocks = card.blocks.filter((b): b is TextBlock => b.type === 'text');
  const audioBlocks = card.blocks.filter((b): b is AudioBlock => b.type === 'audio');

  const tagRangesByIndex = new Map<number, HighlightRange[]>();
  for (const m of matches) {
    if (m.key === 'tags' && typeof m.refIndex === 'number' && m.indices.length > 0) {
      const existing = tagRangesByIndex.get(m.refIndex) ?? [];
      tagRangesByIndex.set(m.refIndex, [
        ...existing,
        ...m.indices.map(([s, e]): HighlightRange => [s, e]),
      ]);
    }
  }

  return {
    titleRanges: card.title
      ? shiftRangesForTrimmed(card.title, titleMatch?.indices)
      : undefined,
    locationRanges: locationMatch?.indices.map(([s, e]): HighlightRange => [s, e]),
    textRangesByBlockId: mapJoinedMatchIndices(
      textBlocks,
      (b) => b.content,
      textMatch?.indices
    ),
    audioRangesByBlockId: mapJoinedMatchIndices(
      audioBlocks,
      (b) => b.transcript,
      transcriptMatch?.indices
    ),
    tagRangesByIndex,
  };
}

interface ImageThumbnailProps {
  block: ImageBlock;
  single: boolean;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
}

function ImageThumbnail({ block, single, onClick }: ImageThumbnailProps) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!block.imageBlob || block.imageBlob.size === 0) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(block.imageBlob);
    setUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [block.imageBlob]);

  const clampedRatio = Math.max(
    0.72,
    Math.min(
      2.1,
      Number.isFinite(block.aspectRatio) && block.aspectRatio > 0
        ? block.aspectRatio
        : 1.33
    )
  );

  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileTap={{ scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
      aria-label="Inspect photo"
      style={single ? { aspectRatio: String(clampedRatio) } : undefined}
      className={`group relative w-full overflow-hidden rounded-xl border border-white/[0.08] bg-[#121216] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-coral ${
        single ? 'max-h-72' : 'aspect-square'
      }`}
    >
      {url ? (
        <img
          src={url}
          alt="Attached idea sketch or photo"
          loading="lazy"
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
      ) : (
        <div className="w-full h-full min-h-[96px] bg-white/[0.04]" />
      )}
    </motion.button>
  );
}

export function IdeaCardView({
  item,
  query,
  onSelectCard,
  onOpenImage,
  onSelectTag,
  onSelectLocation,
}: IdeaCardViewProps) {
  const { card, matches } = item;

  const { segments, allImages } = useMemo(
    () => groupBlocksForDisplay(card.blocks),
    [card.blocks]
  );

  const matchHighlights = useMemo(
    () => collectCardMatchHighlights(card, matches),
    [card, matches]
  );

  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectCard(card);
    }
  };

  return (
    <motion.article
      layout="position"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      whileTap={{ scale: 0.985 }}
      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
      role="button"
      tabIndex={0}
      onClick={() => onSelectCard(card)}
      onKeyDown={handleKeyDown}
      className="rounded-[20px] bg-[#18181D] hover:bg-[#1E1E24] border border-white/[0.08] shadow-[0_1px_0_0_rgba(255,255,255,0.06)_inset,0_12px_28px_-14px_rgba(0,0,0,0.75)] p-4 space-y-3 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-coral"
    >
      {card.title?.trim() && (
        <h3 className="text-[15px] font-semibold tracking-tight text-ink leading-snug">
          {renderHighlightedText(
            card.title.trim(),
            query,
            matchHighlights.titleRanges
          )}
        </h3>
      )}

      {segments.length > 0 && (
        <div className="space-y-2.5">
          {segments.map((segment, segIdx) => {
            if (segment.kind === 'text') {
              const content = segment.block.content.trim();
              if (!content) return null;
              return (
                <p
                  key={segment.block.id}
                  className="text-[15px] leading-[1.55] text-ink/95 whitespace-pre-wrap break-words font-normal"
                >
                  {renderHighlightedText(
                    content,
                    query,
                    matchHighlights.textRangesByBlockId.get(segment.block.id)
                  )}
                </p>
              );
            }

            if (segment.kind === 'audio') {
              return (
                <MiniAudioPlayer
                  key={segment.block.id}
                  block={segment.block}
                  query={query}
                  highlightRanges={matchHighlights.audioRangesByBlockId.get(
                    segment.block.id
                  )}
                />
              );
            }

            const imgs = segment.blocks;
            const isSingle = imgs.length === 1;
            const gridCols = isSingle ? 'grid-cols-1' : 'grid-cols-2';

            return (
              <div key={`imgs-${segIdx}`} className={`grid ${gridCols} gap-2`}>
                {imgs.map((img, localIdx) => {
                  const globalIdx = segment.startImageIndex + localIdx;
                  const spanTwo = imgs.length === 3 && localIdx === 0;
                  return (
                    <div key={img.id} className={spanTwo ? 'col-span-2' : undefined}>
                      <ImageThumbnail
                        block={img}
                        single={isSingle || spanTwo}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onOpenImage) {
                            onOpenImage(allImages, globalIdx);
                          } else {
                            onSelectCard(card);
                          }
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {/* Minimal metadata footer */}
      <footer className="pt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
        <time
          dateTime={new Date(card.createdAt).toISOString()}
          className="font-mono tabular-nums text-ink-subtle mr-1"
        >
          {formatRelativeTime(card.createdAt)}
        </time>

        {card.locationLabel && (
          <button
            type="button"
            onClick={(e) => {
              if (onSelectLocation) {
                e.stopPropagation();
                onSelectLocation(card.locationLabel!);
              }
            }}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.07] text-ink-muted ${
              onSelectLocation ? 'hover:border-amber/40 hover:text-amber cursor-pointer' : ''
            } transition-colors`}
          >
            <MapPin className="w-2.5 h-2.5 text-amber shrink-0" />
            <span className="truncate max-w-[140px]">
              {renderHighlightedText(
                card.locationLabel,
                query,
                matchHighlights.locationRanges
              )}
            </span>
          </button>
        )}

        {card.tags.map((tag, tagIdx) => {
          const hasHash = tag.startsWith('#');
          const cleanTag = hasHash ? tag.slice(1) : tag;
          const rawTagRanges = matchHighlights.tagRangesByIndex.get(tagIdx);
          const tagRanges =
            rawTagRanges && hasHash
              ? rawTagRanges
                  .map(([s, e]): HighlightRange => [Math.max(0, s - 1), e - 1])
                  .filter(([s, e]) => s <= e)
              : rawTagRanges;
          return (
            <button
              key={tag}
              type="button"
              onClick={(e) => {
                if (onSelectTag) {
                  e.stopPropagation();
                  onSelectTag(tag);
                }
              }}
              className={`inline-flex items-center px-2 py-0.5 rounded-full bg-[var(--accent-coral-soft)] border border-coral/20 text-coral font-medium ${
                onSelectTag ? 'hover:bg-coral/25 cursor-pointer' : ''
              } transition-colors`}
            >
              #{renderHighlightedText(cleanTag, query, tagRanges)}
            </button>
          );
        })}
      </footer>
    </motion.article>
  );
}

export default IdeaCardView;
