import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { AnimatePresence, motion, useMotionValue, animate, type PanInfo } from 'framer-motion';
import { MapPin, Plus, Tag, Trash2, X } from 'lucide-react';
import type { FuseResultMatch } from 'fuse.js';
import { deleteIdea, updateIdea } from '../db/database';
import { TACTILE_SPRING, useTactileFeedback } from '../hooks/useTactileFeedback';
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
  onDeleteCard?: (id: string) => void;
}

type DisplaySegment =
  | { kind: 'text'; block: TextBlock }
  | { kind: 'audio'; block: AudioBlock }
  | { kind: 'images'; blocks: ImageBlock[]; startImageIndex: number };

const SWIPE_OPEN_X = -132;
const QUICK_TAGS = ['chorus', 'verse', 'riff', 'hook'];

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
  timestampLabel?: string;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
}

function ImageThumbnail({
  block,
  single,
  timestampLabel,
  onClick,
}: ImageThumbnailProps) {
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
      whileTap={{ scale: 0.98 }}
      transition={TACTILE_SPRING}
      aria-label="Inspect photo"
      style={single ? { aspectRatio: String(clampedRatio) } : undefined}
      className={`group relative w-full overflow-hidden rounded-xl cursor-pointer focus:outline-none focus-visible:ring-2 ${
        single ? 'max-h-80' : 'aspect-[4/5]'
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
        <div
          className="w-full h-full min-h-[112px]"
          style={{ backgroundColor: 'var(--bg-elevated, rgba(128,128,128,0.1))' }}
        />
      )}

      {timestampLabel && (
        <span className="pointer-events-none absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-sm font-mono tabular-nums text-[10px] tracking-[0.04em] text-white/90">
          {timestampLabel}
        </span>
      )}
    </motion.button>
  );
}

function EditorialTextBlock({
  content,
  query,
  ranges,
}: {
  content: string;
  query?: string;
  ranges?: readonly HighlightRange[];
}) {
  const lines = content.split('\n');
  const leadLine = lines[0] ?? '';
  const restText = lines.slice(1).join('\n');
  const isLong = lines.length > 6 || content.length > 300;

  // Offset highlight ranges for lead line vs rest
  const leadRanges = ranges
    ?.filter(([s]) => s < leadLine.length)
    .map(([s, e]): HighlightRange => [s, Math.min(e, leadLine.length - 1)]);

  const restOffset = leadLine.length + 1;
  const restRanges = ranges
    ?.filter(([, e]) => e >= restOffset)
    .map(([s, e]): HighlightRange => [Math.max(0, s - restOffset), e - restOffset]);

  return (
    <div className={`relative ${isLong ? 'max-h-[11.5rem] overflow-hidden' : ''}`}>
      <div className="space-y-1.5">
        {leadLine && (
          <p
            className="text-[17px] font-semibold tracking-tight leading-[1.4] whitespace-pre-wrap break-words"
            style={{ color: 'var(--text-primary)' }}
          >
            {renderHighlightedText(leadLine, query, leadRanges)}
          </p>
        )}
        {restText && (
          <p
            className="text-[15px] leading-[1.65] whitespace-pre-wrap break-words font-normal"
            style={{ color: 'var(--text-secondary)' }}
          >
            {renderHighlightedText(restText, query, restRanges)}
          </p>
        )}
      </div>

      {isLong && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-12"
          style={{
            background:
              'linear-gradient(to bottom, transparent, var(--bg-canvas, #0B0B0C))',
          }}
        />
      )}
    </div>
  );
}

export function IdeaCardView({
  item,
  query,
  onSelectCard,
  onOpenImage,
  onSelectTag,
  onSelectLocation,
  onDeleteCard,
}: IdeaCardViewProps) {
  const { card, matches } = item;
  const { playClick, playThud, playTick } = useTactileFeedback();

  const x = useMotionValue(0);
  const isDraggingRef = useRef(false);
  const [isSwipedOpen, setIsSwipedOpen] = useState(false);
  const [quickTagOpen, setQuickTagOpen] = useState(false);
  const [customTag, setCustomTag] = useState('');

  const { segments, allImages } = useMemo(
    () => groupBlocksForDisplay(card.blocks),
    [card.blocks]
  );

  const matchHighlights = useMemo(
    () => collectCardMatchHighlights(card, matches),
    [card, matches]
  );

  const closeSwipe = () => {
    setIsSwipedOpen(false);
    animate(x, 0, TACTILE_SPRING);
  };

  const handleDragStart = () => {
    isDraggingRef.current = true;
  };

  const handleDragEnd = (_: globalThis.MouseEvent | globalThis.TouchEvent | globalThis.PointerEvent, info: PanInfo) => {
    const shouldOpen = info.offset.x < -56 || info.velocity.x < -300;
    if (shouldOpen) {
      if (!isSwipedOpen) playTick();
      setIsSwipedOpen(true);
      animate(x, SWIPE_OPEN_X, TACTILE_SPRING);
    } else {
      setIsSwipedOpen(false);
      animate(x, 0, TACTILE_SPRING);
    }
    setTimeout(() => {
      isDraggingRef.current = false;
    }, 60);
  };

  const handleEntryClick = () => {
    if (isDraggingRef.current) return;
    if (isSwipedOpen) {
      playClick();
      closeSwipe();
      return;
    }
    playClick();
    onSelectCard(card);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      playClick();
      onSelectCard(card);
    }
  };

  const handleToggleQuickTag = async (tagName: string) => {
    playClick();
    const normalized = tagName.replace(/^#/, '').trim().toLowerCase();
    if (!normalized) return;

    const hasTag = card.tags.some(
      (t) => t.replace(/^#/, '').toLowerCase() === normalized
    );
    const nextTags = hasTag
      ? card.tags.filter((t) => t.replace(/^#/, '').toLowerCase() !== normalized)
      : [...card.tags, normalized];

    await updateIdea(card.id, { tags: nextTags });
  };

  const handleCustomTagSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = customTag.replace(/^#/, '').trim().toLowerCase();
    if (!cleaned) return;
    await handleToggleQuickTag(cleaned);
    setCustomTag('');
  };

  const handleDelete = async (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    playThud();
    await deleteIdea(card.id);
    onDeleteCard?.(card.id);
  };

  const relativeTime = formatRelativeTime(card.createdAt);

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginBottom: 0 }}
      transition={TACTILE_SPRING}
      className="relative overflow-hidden border-b"
      style={{
        borderColor: 'var(--border-hairline, var(--border-elevated, rgba(128,128,128,0.16)))',
      }}
    >
      {/* Swipe-Left Revealed Actions */}
      <div
        aria-hidden={!isSwipedOpen}
        className="absolute inset-y-0 right-0 flex items-center gap-2 pr-1"
      >
        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          transition={TACTILE_SPRING}
          onClick={(e) => {
            e.stopPropagation();
            playClick();
            setQuickTagOpen((prev) => !prev);
            closeSwipe();
          }}
          aria-label="Quick tag idea"
          className="h-12 w-14 rounded-xl flex flex-col items-center justify-center gap-1 border cursor-pointer transition-colors"
          style={{
            backgroundColor: 'var(--bg-elevated, rgba(128,128,128,0.12))',
            borderColor: 'var(--border-hairline, rgba(128,128,128,0.2))',
            color: 'var(--text-primary)',
          }}
        >
          <Tag className="w-4 h-4" />
          <span className="text-[10px] font-mono uppercase tracking-wider">Tag</span>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          transition={TACTILE_SPRING}
          onClick={handleDelete}
          aria-label="Delete idea"
          className="h-12 w-14 rounded-xl flex flex-col items-center justify-center gap-1 bg-red-500/15 border border-red-500/30 text-red-400 hover:bg-red-500/25 cursor-pointer transition-colors"
        >
          <Trash2 className="w-4 h-4" />
          <span className="text-[10px] font-mono uppercase tracking-wider">Del</span>
        </motion.button>
      </div>

      {/* Zero-Box Foreground Editorial Entry */}
      <motion.article
        style={{
          x,
          backgroundColor: 'var(--bg-canvas, #0B0B0C)',
        }}
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: SWIPE_OPEN_X, right: 0 }}
        dragElastic={0.14}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        role="button"
        tabIndex={0}
        onClick={handleEntryClick}
        onKeyDown={handleKeyDown}
        className="relative z-10 py-6 space-y-4 cursor-pointer focus:outline-none focus-visible:ring-2 touch-pan-y"
      >
        {card.title?.trim() && (
          <h3
            className="font-serif text-[22px] sm:text-[24px] tracking-tight leading-snug"
            style={{ color: 'var(--text-primary)' }}
          >
            {renderHighlightedText(
              card.title.trim(),
              query,
              matchHighlights.titleRanges
            )}
          </h3>
        )}

        {segments.length > 0 && (
          <div className="space-y-4">
            {segments.map((segment, segIdx) => {
              if (segment.kind === 'text') {
                const content = segment.block.content.trim();
                if (!content) return null;
                return (
                  <EditorialTextBlock
                    key={segment.block.id}
                    content={content}
                    query={query}
                    ranges={matchHighlights.textRangesByBlockId.get(segment.block.id)}
                  />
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
                <div key={`imgs-${segIdx}`} className={`grid ${gridCols} gap-2.5`}>
                  {imgs.map((img, localIdx) => {
                    const globalIdx = segment.startImageIndex + localIdx;
                    const spanTwo = imgs.length === 3 && localIdx === 0;
                    return (
                      <div key={img.id} className={spanTwo ? 'col-span-2' : undefined}>
                        <ImageThumbnail
                          block={img}
                          single={isSingle || spanTwo}
                          timestampLabel={localIdx === 0 ? relativeTime : undefined}
                          onClick={(e) => {
                            e.stopPropagation();
                            playClick();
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

        {/* Inline Quick-Tag Drawer (from swipe action) */}
        <AnimatePresence initial={false}>
          {quickTagOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={TACTILE_SPRING}
              onClick={(e) => e.stopPropagation()}
              className="overflow-hidden"
            >
              <div
                className="flex flex-wrap items-center gap-1.5 pt-2 pb-1 border-t"
                style={{
                  borderColor: 'var(--border-hairline, rgba(128,128,128,0.16))',
                }}
              >
                {QUICK_TAGS.map((qt) => {
                  const active = card.tags.some(
                    (t) => t.replace(/^#/, '').toLowerCase() === qt
                  );
                  return (
                    <button
                      key={qt}
                      type="button"
                      onClick={() => handleToggleQuickTag(qt)}
                      className="px-2.5 py-1 rounded-full text-[11px] font-mono border cursor-pointer transition-colors"
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--accent-primary, #E8A838)',
                              borderColor: 'transparent',
                              color: 'var(--bg-canvas, #0B0B0C)',
                            }
                          : {
                              borderColor: 'var(--border-hairline, rgba(128,128,128,0.2))',
                              color: 'var(--text-secondary)',
                            }
                      }
                    >
                      #{qt}
                    </button>
                  );
                })}

                <form onSubmit={handleCustomTagSubmit} className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    value={customTag}
                    onChange={(e) => setCustomTag(e.target.value)}
                    placeholder="+ tag"
                    className="w-20 px-2 py-1 rounded-full text-[11px] font-mono bg-transparent border focus:outline-none"
                    style={{
                      borderColor: 'var(--border-hairline, rgba(128,128,128,0.2))',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="submit"
                    aria-label="Add custom tag"
                    className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer"
                    style={{ color: 'var(--accent-primary, #E8A838)' }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>

                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setQuickTagOpen(false);
                  }}
                  aria-label="Close quick tags"
                  className="ml-auto p-1 cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Minimal Editorial Metadata Line */}
        <footer className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px]">
          <time
            dateTime={new Date(card.createdAt).toISOString()}
            className="font-mono tabular-nums uppercase tracking-[0.04em]"
            style={{ color: 'var(--text-muted)' }}
          >
            {relativeTime}
          </time>

          {card.locationLabel && (
            <button
              type="button"
              onClick={(e) => {
                if (onSelectLocation) {
                  e.stopPropagation();
                  playTick();
                  onSelectLocation(card.locationLabel!);
                }
              }}
              className={`inline-flex items-center gap-1 font-mono uppercase tracking-[0.04em] ${
                onSelectLocation ? 'hover:opacity-100 cursor-pointer' : ''
              } opacity-80 transition-opacity`}
              style={{ color: 'var(--text-secondary)' }}
            >
              <MapPin
                className="w-2.5 h-2.5 shrink-0"
                style={{ color: 'var(--accent-primary, #E8A838)' }}
              />
              <span className="truncate max-w-[150px]">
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
                    playTick();
                    onSelectTag(tag);
                  }
                }}
                className={`inline-flex items-center font-mono text-[11px] font-medium ${
                  onSelectTag ? 'hover:underline cursor-pointer' : ''
                } transition-opacity`}
                style={{ color: 'var(--accent-primary, var(--accent-coral, #E8A838))' }}
              >
                #{renderHighlightedText(cleanTag, query, tagRanges)}
              </button>
            );
          })}
        </footer>
      </motion.article>
    </motion.div>
  );
}

export default IdeaCardView;
