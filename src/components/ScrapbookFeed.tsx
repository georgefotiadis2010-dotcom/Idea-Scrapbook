import { AnimatePresence, motion } from 'framer-motion';
import { AudioWaveform, Camera, FileText, Mic, Plus, SearchX } from 'lucide-react';
import type { IdeaCard, ImageBlock, SearchFilterState } from '../types/idea';
import type { IdeaGroup } from '../utils/search';
import { IdeaCardView } from './IdeaCardView';

interface ScrapbookFeedProps {
  groups: IdeaGroup[];
  isLoading: boolean;
  hasAnyIdeas: boolean;
  filter: SearchFilterState;
  onSelectCard: (card: IdeaCard) => void;
  onOpenImage: (images: ImageBlock[], index: number) => void;
  onSelectTag: (tag: string) => void;
  onSelectLocation: (location: string) => void;
  onResetFilters: () => void;
  onQuickCapture: (action?: 'text' | 'audio' | 'camera') => void;
}

const SPRING = { type: 'spring' as const, stiffness: 400, damping: 32 };

export function ScrapbookFeed({
  groups,
  isLoading,
  hasAnyIdeas,
  filter,
  onSelectCard,
  onOpenImage,
  onSelectTag,
  onSelectLocation,
  onResetFilters,
  onQuickCapture,
}: ScrapbookFeedProps) {
  if (isLoading) {
    return (
      <div className="space-y-3 pt-2" aria-busy="true" aria-label="Loading ideas">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="rounded-[20px] bg-[#18181D] border border-white/[0.06] p-4 space-y-3 animate-pulse"
          >
            <div className="h-4 w-3/4 rounded-md bg-white/[0.06]" />
            <div className="h-10 w-full rounded-xl bg-white/[0.04]" />
            <div className="h-3 w-24 rounded-md bg-white/[0.05]" />
          </div>
        ))}
      </div>
    );
  }

  if (!hasAnyIdeas) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING}
        className="pt-4"
      >
        <div className="surface-card rounded-[24px] p-6 text-center space-y-5">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-[var(--accent-coral-soft)] border border-coral/25 flex items-center justify-center text-coral shadow-[0_8px_24px_-8px_rgba(255,90,54,0.4)]">
            <AudioWaveform className="w-7 h-7" />
          </div>

          <div className="space-y-1.5 max-w-xs mx-auto">
            <h2 className="text-lg font-semibold tracking-tight text-ink">
              Your local-first song scrapbook
            </h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              Tap <span className="text-coral font-semibold">+</span> anytime to catch a lyric, hum a melody, or snap chord notes. Everything stays offline on your device.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING}
              onClick={() => onQuickCapture('text')}
              className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-[#202027] hover:bg-[#272730] border border-white/[0.08] cursor-pointer transition-colors"
            >
              <FileText className="w-4 h-4 text-ink" />
              <span className="text-xs font-medium text-ink">Lyric</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING}
              onClick={() => onQuickCapture('audio')}
              className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-[var(--accent-coral-soft)] hover:bg-coral/25 border border-coral/25 cursor-pointer transition-colors"
            >
              <Mic className="w-4 h-4 text-coral" />
              <span className="text-xs font-medium text-coral">Voice</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING}
              onClick={() => onQuickCapture('camera')}
              className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-[#202027] hover:bg-[#272730] border border-white/[0.08] cursor-pointer transition-colors"
            >
              <Camera className="w-4 h-4 text-amber" />
              <span className="text-xs font-medium text-ink">Photo</span>
            </motion.button>
          </div>

          <div className="pt-1">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              transition={SPRING}
              onClick={() => onQuickCapture('text')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-coral text-white text-sm font-medium shadow-[var(--shadow-button)] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Capture first idea</span>
            </motion.button>
          </div>
        </div>
      </motion.div>
    );
  }

  if (groups.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING}
        className="pt-6"
      >
        <div className="surface-card rounded-[20px] p-6 text-center space-y-3">
          <div className="mx-auto w-11 h-11 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-ink-muted">
            <SearchX className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium text-ink">No matching ideas</p>
            <p className="text-xs text-ink-subtle">
              Try a looser phrase or clear active filters.
            </p>
          </div>
          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            transition={SPRING}
            onClick={onResetFilters}
            className="inline-flex items-center px-4 py-2 rounded-full bg-[#22222A] hover:bg-[#2A2A34] border border-white/10 text-xs font-medium text-ink cursor-pointer"
          >
            Clear filters
          </motion.button>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="space-y-6 pb-32">
      <AnimatePresence mode="popLayout" initial={false}>
        {groups.map((group) => (
          <motion.section
            key={`${filter.groupBy}-${group.key}`}
            layout="position"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={SPRING}
            className="space-y-2.5"
          >
            <div className="sticky top-0 z-10 -mx-1 px-1 py-1.5 bg-canvas/90 backdrop-blur-md flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted">
                {group.label}
              </h2>
              <span className="font-mono tabular-nums text-[11px] text-ink-subtle px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.06]">
                {group.items.length}
              </span>
            </div>

            <div className="space-y-3">
              <AnimatePresence mode="popLayout" initial={false}>
                {group.items.map((item) => (
                  <IdeaCardView
                    key={item.card.id}
                    item={item}
                    query={filter.query}
                    onSelectCard={onSelectCard}
                    onOpenImage={onOpenImage}
                    onSelectTag={onSelectTag}
                    onSelectLocation={onSelectLocation}
                  />
                ))}
              </AnimatePresence>
            </div>
          </motion.section>
        ))}
      </AnimatePresence>
    </div>
  );
}

export default ScrapbookFeed;
