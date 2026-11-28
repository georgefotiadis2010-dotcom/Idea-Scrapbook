import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Camera,
  ChevronDown,
  FileText,
  Hash,
  MapPin,
  Mic,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { GroupByMode, MediaFilter, SearchFilterState } from '../types/idea';
import { TACTILE_SPRING, useTactileFeedback } from '../hooks/useTactileFeedback';

export interface FilterBarProps {
  filter: SearchFilterState;
  onChange: (next: SearchFilterState) => void;
  tags: Array<{ tag: string; count: number }>;
  locations: Array<{ location: string; count: number }>;
  totalCount: number;
  filteredCount: number;
  isOpen?: boolean;
  onClose?: () => void;
}

const MEDIA_OPTIONS: Array<{
  value: MediaFilter;
  label: string;
  icon: typeof Sparkles;
}> = [
  { value: 'all', label: 'All', icon: Sparkles },
  { value: 'audio', label: 'Voice', icon: Mic },
  { value: 'photos', label: 'Photos', icon: Camera },
  { value: 'text', label: 'Lyrics', icon: FileText },
];

const GROUP_OPTIONS: Array<{ value: GroupByMode; label: string }> = [
  { value: 'timeline', label: 'Timeline' },
  { value: 'places', label: 'Places' },
  { value: 'tags', label: 'Tags' },
];

export function FilterBar({
  filter,
  onChange,
  tags,
  locations,
  totalCount,
  filteredCount,
  isOpen,
  onClose,
}: FilterBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [internalOpen, setInternalOpen] = useState(false);
  const [facetsExpanded, setFacetsExpanded] = useState(false);
  const { playClick, playTick } = useTactileFeedback();

  const isControlled = isOpen !== undefined;
  const open = isControlled ? isOpen : internalOpen;

  const hasFacets = tags.length > 0 || locations.length > 0;
  const activeFacetCount =
    filter.selectedTags.length + filter.selectedLocations.length;
  const hasAnyActiveFilter =
    filter.query.trim().length > 0 ||
    filter.mediaFilter !== 'all' ||
    activeFacetCount > 0;

  const closeOverlay = () => {
    playClick();
    if (isControlled) {
      onClose?.();
    } else {
      setInternalOpen(false);
    }
  };

  useEffect(() => {
    if (open) {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        playClick();
        if (!isControlled) {
          setInternalOpen((prev) => !prev);
        } else {
          inputRef.current?.focus();
        }
      } else if (e.key === 'Escape' && open) {
        e.preventDefault();
        if (isControlled) {
          onClose?.();
        } else {
          setInternalOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isControlled, onClose, open, playClick]);

  const toggleTag = (tag: string) => {
    playTick();
    const exists = filter.selectedTags.includes(tag);
    const selectedTags = exists
      ? filter.selectedTags.filter((t) => t !== tag)
      : [...filter.selectedTags, tag];
    onChange({ ...filter, selectedTags });
  };

  const toggleLocation = (location: string) => {
    playTick();
    const exists = filter.selectedLocations.includes(location);
    const selectedLocations = exists
      ? filter.selectedLocations.filter((l) => l !== location)
      : [...filter.selectedLocations, location];
    onChange({ ...filter, selectedLocations });
  };

  const clearAllFilters = () => {
    playClick();
    onChange({
      ...filter,
      query: '',
      mediaFilter: 'all',
      selectedTags: [],
      selectedLocations: [],
    });
  };

  return (
    <>
      {/* Uncontrolled compact indicator only when filters are active and overlay is closed */}
      {!isControlled && !open && hasAnyActiveFilter && (
        <div className="flex items-center justify-between py-1">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={TACTILE_SPRING}
            onClick={() => {
              playClick();
              setInternalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-full border border-[var(--border-hairline,rgba(255,255,255,0.1))] bg-[var(--bg-surface,var(--bg-card,#18181D))] px-3 py-1.5 text-xs text-[var(--text-primary)] cursor-pointer"
          >
            <Search className="h-3.5 w-3.5 text-[var(--accent-primary,var(--accent-coral,#E8A838))]" />
            <span className="font-mono tabular-nums">
              {filteredCount}/{totalCount} matching
            </span>
          </motion.button>
          <button
            type="button"
            onClick={clearAllFilters}
            className="text-xs font-mono text-[var(--accent-primary,var(--accent-coral,#E8A838))] hover:underline cursor-pointer"
          >
            Reset
          </button>
        </div>
      )}

      <AnimatePresence>
        {open && (
          <div
            className="fixed inset-0 z-40 flex flex-col"
            role="dialog"
            aria-modal="true"
            aria-label="Search and filter ideas"
          >
            {/* Scrim */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={closeOverlay}
              className="fixed inset-0 bg-black/55 backdrop-blur-md"
              aria-hidden="true"
            />

            {/* Summoned Editorial Search & Filter Overlay */}
            <motion.section
              initial={{ opacity: 0, y: -28 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -24 }}
              transition={TACTILE_SPRING}
              className="relative z-10 w-full border-b border-[var(--border-hairline,rgba(255,255,255,0.1))] bg-[var(--bg-canvas,#0B0B0C)]/95 backdrop-blur-xl pt-safe shadow-2xl"
            >
              <div className="mx-auto w-full max-w-2xl px-4 pt-3 pb-4 space-y-3.5">
                {/* Editorial Search Input Row */}
                <div className="flex items-center gap-3 border-b border-[var(--border-hairline,rgba(255,255,255,0.12))] pb-2.5">
                  <Search className="h-5 w-5 shrink-0 text-[var(--accent-primary,var(--accent-coral,#E8A838))]" />
                  <input
                    ref={inputRef}
                    type="search"
                    value={filter.query}
                    onChange={(e) =>
                      onChange({ ...filter, query: e.target.value })
                    }
                    placeholder="Search lyrics, transcripts, tags, places…"
                    aria-label="Search ideas"
                    className="w-full bg-transparent text-lg sm:text-xl font-serif tracking-tight text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                  />

                  <div className="flex items-center gap-1.5 shrink-0">
                    {filter.query && (
                      <motion.button
                        type="button"
                        initial={{ scale: 0.8, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.8, opacity: 0 }}
                        whileTap={{ scale: 0.9 }}
                        transition={TACTILE_SPRING}
                        onClick={() => {
                          playClick();
                          onChange({ ...filter, query: '' });
                          inputRef.current?.focus();
                        }}
                        aria-label="Clear search"
                        className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-hairline,rgba(255,255,255,0.12))] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </motion.button>
                    )}

                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      transition={TACTILE_SPRING}
                      onClick={closeOverlay}
                      aria-label="Close search"
                      className="rounded-full border border-[var(--border-hairline,rgba(255,255,255,0.12))] px-3 py-1 text-xs font-mono uppercase tracking-wider text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Done
                    </motion.button>
                  </div>
                </div>

                {/* Tactile Spring-Loaded Media Filter Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pb-0.5">
                  {MEDIA_OPTIONS.map((opt) => {
                    const active = filter.mediaFilter === opt.value;
                    const Icon = opt.icon;
                    return (
                      <motion.button
                        key={opt.value}
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        transition={TACTILE_SPRING}
                        onClick={() => {
                          playClick();
                          onChange({ ...filter, mediaFilter: opt.value });
                        }}
                        className={`relative shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                          active
                            ? 'text-[var(--bg-canvas,#0B0B0C)] font-semibold'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-hairline,rgba(255,255,255,0.1))]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="media-filter-pill"
                            transition={TACTILE_SPRING}
                            className="absolute inset-0 rounded-full bg-[var(--accent-primary,var(--accent-coral,#E8A838))]"
                          />
                        )}
                        <Icon className="w-3.5 h-3.5 relative z-10" />
                        <span className="relative z-10">{opt.label}</span>
                      </motion.button>
                    );
                  })}
                </div>

                {/* Group-By + Live Count + Facets Toggle */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div
                    role="group"
                    aria-label="Group ideas by"
                    className="inline-flex items-center p-0.5 rounded-full border border-[var(--border-hairline,rgba(255,255,255,0.1))]"
                  >
                    {GROUP_OPTIONS.map((opt) => {
                      const active = filter.groupBy === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            playTick();
                            onChange({ ...filter, groupBy: opt.value });
                          }}
                          className={`relative px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                            active
                              ? 'text-[var(--text-primary)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="groupby-pill"
                              transition={TACTILE_SPRING}
                              className="absolute inset-0 rounded-full bg-[var(--bg-surface,var(--bg-card-elevated,#202027))] border border-[var(--border-hairline,rgba(255,255,255,0.12))]"
                            />
                          )}
                          <span className="relative z-10">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                      {filteredCount} / {totalCount}
                    </span>

                    {hasAnyActiveFilter && (
                      <button
                        type="button"
                        onClick={clearAllFilters}
                        className="text-[11px] font-mono text-[var(--accent-primary,var(--accent-coral,#E8A838))] hover:underline cursor-pointer"
                      >
                        Reset
                      </button>
                    )}

                    {hasFacets && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.95 }}
                        transition={TACTILE_SPRING}
                        onClick={() => {
                          playTick();
                          setFacetsExpanded((prev) => !prev);
                        }}
                        aria-expanded={facetsExpanded}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                          facetsExpanded || activeFacetCount > 0
                            ? 'border-[var(--accent-primary,var(--accent-coral,#E8A838))] text-[var(--text-primary)]'
                            : 'border-[var(--border-hairline,rgba(255,255,255,0.1))] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span>Tags &amp; Places</span>
                        {activeFacetCount > 0 && (
                          <span className="inline-flex items-center justify-center min-w-[16px] h-[16px] px-1 rounded-full bg-[var(--accent-primary,var(--accent-coral,#E8A838))] text-[var(--bg-canvas,#0B0B0C)] font-mono tabular-nums text-[10px] font-semibold">
                            {activeFacetCount}
                          </span>
                        )}
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform duration-200 ${
                            facetsExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      </motion.button>
                    )}
                  </div>
                </div>

                {/* Tags & Locations Pills */}
                <AnimatePresence initial={false}>
                  {hasFacets && (facetsExpanded || activeFacetCount > 0) && (
                    <motion.div
                      key="facet-chips"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={TACTILE_SPRING}
                      className="overflow-hidden"
                    >
                      <div className="pt-1 pb-0.5 flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                        {tags.map(({ tag, count }) => {
                          const selected = filter.selectedTags.includes(tag);
                          const label = tag.startsWith('#') ? tag : `#${tag}`;
                          return (
                            <motion.button
                              key={`tag-${tag}`}
                              type="button"
                              whileTap={{ scale: 0.94 }}
                              transition={TACTILE_SPRING}
                              onClick={() => toggleTag(tag)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border cursor-pointer transition-colors ${
                                selected
                                  ? 'bg-[var(--accent-primary,var(--accent-coral,#E8A838))] text-[var(--bg-canvas,#0B0B0C)] font-medium border-transparent'
                                  : 'text-[var(--text-secondary)] border-[var(--border-hairline,rgba(255,255,255,0.1))] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <Hash className="w-3 h-3 opacity-75" />
                              <span>{label.replace(/^#/, '')}</span>
                              <span className="font-mono tabular-nums text-[10px] opacity-70">
                                {count}
                              </span>
                            </motion.button>
                          );
                        })}

                        {locations.map(({ location, count }) => {
                          const selected =
                            filter.selectedLocations.includes(location);
                          return (
                            <motion.button
                              key={`loc-${location}`}
                              type="button"
                              whileTap={{ scale: 0.94 }}
                              transition={TACTILE_SPRING}
                              onClick={() => toggleLocation(location)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border cursor-pointer transition-colors ${
                                selected
                                  ? 'bg-[var(--accent-primary,var(--accent-amber,#FFB84D))] text-[var(--bg-canvas,#0B0B0C)] font-medium border-transparent'
                                  : 'text-[var(--text-secondary)] border-[var(--border-hairline,rgba(255,255,255,0.1))] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <MapPin className="w-3 h-3 opacity-80" />
                              <span>{location}</span>
                              <span className="font-mono tabular-nums text-[10px] opacity-70">
                                {count}
                              </span>
                            </motion.button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.section>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

export default FilterBar;
