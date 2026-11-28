import { AnimatePresence, motion } from 'framer-motion';
import { AudioWaveform, Camera, FileText, Mic, Plus, SearchX } from 'lucide-react';
import { TACTILE_SPRING, useTactileFeedback } from '../hooks/useTactileFeedback';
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
  onDeleteCard?: (id: string) => void;
}

function formatEditorialGroupHeader(group: IdeaGroup, groupBy: SearchFilterState['groupBy']): string {
  if (groupBy !== 'timeline') {
    return group.label;
  }

  const firstWithLocation = group.items.find((item) => item.card.locationLabel?.trim());
  if (firstWithLocation?.card.locationLabel) {
    return `${group.label} — ${firstWithLocation.card.locationLabel.trim()}`;
  }
  return group.label;
}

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
  onDeleteCard,
}: ScrapbookFeedProps) {
  const { playClick, playTick } = useTactileFeedback();

  if (isLoading) {
    return (
      <div className="pt-4 space-y-8" aria-busy="true" aria-label="Loading ideas">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="pb-6 border-b space-y-3 animate-pulse"
            style={{
              borderColor: 'var(--border-hairline, rgba(128,128,128,0.16))',
            }}
          >
            <div
              className="h-6 w-2/5 rounded"
              style={{ backgroundColor: 'var(--text-muted)', opacity: 0.16 }}
            />
            <div
              className="h-4 w-4/5 rounded"
              style={{ backgroundColor: 'var(--text-muted)', opacity: 0.12 }}
            />
            <div
              className="h-4 w-3/5 rounded"
              style={{ backgroundColor: 'var(--text-muted)', opacity: 0.1 }}
            />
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
        transition={TACTILE_SPRING}
        className="pt-10 pb-24 text-center space-y-7"
      >
        <div
          className="mx-auto w-14 h-14 rounded-full border flex items-center justify-center"
          style={{
            borderColor: 'var(--border-hairline, rgba(128,128,128,0.22))',
            color: 'var(--accent-primary, var(--accent-coral, #E8A838))',
          }}
        >
          <AudioWaveform className="w-6 h-6" />
        </div>

        <div className="space-y-2 max-w-sm mx-auto">
          <h2
            className="font-serif text-3xl tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            Your local-first song scrapbook
          </h2>
          <p
            className="text-sm leading-relaxed"
            style={{ color: 'var(--text-secondary)' }}
          >
            Catch a lyric, hum a melody, or snap chord notes. Everything stays offline on your device.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={TACTILE_SPRING}
            onClick={() => {
              playClick();
              onQuickCapture('text');
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border text-xs font-mono uppercase tracking-wider cursor-pointer transition-colors"
            style={{
              borderColor: 'var(--border-hairline, rgba(128,128,128,0.22))',
              color: 'var(--text-primary)',
            }}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Lyric</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={TACTILE_SPRING}
            onClick={() => {
              playClick();
              onQuickCapture('audio');
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border text-xs font-mono uppercase tracking-wider cursor-pointer transition-colors"
            style={{
              borderColor: 'var(--accent-primary, var(--accent-coral, #E8A838))',
              color: 'var(--accent-primary, var(--accent-coral, #E8A838))',
            }}
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Voice</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={TACTILE_SPRING}
            onClick={() => {
              playClick();
              onQuickCapture('camera');
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border text-xs font-mono uppercase tracking-wider cursor-pointer transition-colors"
            style={{
              borderColor: 'var(--border-hairline, rgba(128,128,128,0.22))',
              color: 'var(--text-primary)',
            }}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Photo</span>
          </motion.button>
        </div>

        <div>
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={TACTILE_SPRING}
            onClick={() => {
              playClick();
              onQuickCapture('text');
            }}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-medium cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary, var(--accent-coral, #E8A838))',
              color: 'var(--bg-canvas, #0B0B0C)',
            }}
          >
            <Plus className="w-4 h-4" />
            <span>Capture first idea</span>
          </motion.button>
        </div>
      </motion.div>
    );
  }

  if (groups.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={TACTILE_SPRING}
        className="pt-12 pb-24 text-center space-y-4 border-t"
        style={{
          borderColor: 'var(--border-hairline, rgba(128,128,128,0.16))',
        }}
      >
        <div
          className="mx-auto w-11 h-11 rounded-full border flex items-center justify-center"
          style={{
            borderColor: 'var(--border-hairline, rgba(128,128,128,0.2))',
            color: 'var(--text-muted)',
          }}
        >
          <SearchX className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <p
            className="font-serif text-xl"
            style={{ color: 'var(--text-primary)' }}
          >
            No matching ideas
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Try a looser phrase or clear active filters.
          </p>
        </div>
        <motion.button
          type="button"
          whileTap={{ scale: 0.95 }}
          transition={TACTILE_SPRING}
          onClick={() => {
            playClick();
            onResetFilters();
          }}
          className="inline-flex items-center px-4 py-2 rounded-full border text-xs font-mono uppercase tracking-wider cursor-pointer"
          style={{
            borderColor: 'var(--border-hairline, rgba(128,128,128,0.22))',
            color: 'var(--text-primary)',
          }}
        >
          Clear filters
        </motion.button>
      </motion.div>
    );
  }

  return (
    <div className="space-y-8 pb-36">
      <AnimatePresence mode="popLayout" initial={false}>
        {groups.map((group) => {
          const headerText = formatEditorialGroupHeader(group, filter.groupBy);

          return (
            <motion.section
              key={`${filter.groupBy}-${group.key}`}
              layout="position"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={TACTILE_SPRING}
            >
              {/* Edge-to-Edge Editorial Section Divider */}
              <div
                onClick={() => playTick()}
                className="sticky top-0 z-20 -mx-4 px-4 pt-3 pb-2.5 backdrop-blur-md border-b flex items-baseline justify-between gap-3 cursor-default select-none"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--bg-canvas, #0B0B0C) 88%, transparent)',
                  borderColor: 'var(--border-hairline, rgba(128,128,128,0.18))',
                }}
              >
                <h2
                  className="font-serif text-2xl sm:text-[28px] tracking-tight leading-none truncate"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {headerText}
                </h2>
                <span
                  className="shrink-0 font-mono tabular-nums text-[11px] tracking-[0.06em]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {String(group.items.length).padStart(2, '0')}
                </span>
              </div>

              <div>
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
                      onDeleteCard={onDeleteCard}
                    />
                  ))}
                </AnimatePresence>
              </div>
            </motion.section>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

export default ScrapbookFeed;
