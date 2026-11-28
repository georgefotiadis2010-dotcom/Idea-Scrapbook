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

interface FilterBarProps {
  filter: SearchFilterState;
  onChange: (next: SearchFilterState) => void;
  tags: Array<{ tag: string; count: number }>;
  locations: Array<{ location: string; count: number }>;
  totalCount: number;
  filteredCount: number;
}

const MEDIA_OPTIONS: Array<{
  value: MediaFilter;
  label: string;
  icon: typeof Sparkles;
}> = [
  { value: 'all', label: 'All', icon: Sparkles },
  { value: 'audio', label: 'Audio', icon: Mic },
  { value: 'photos', label: 'Photos', icon: Camera },
  { value: 'text', label: 'Lyrics/Text', icon: FileText },
];

const GROUP_OPTIONS: Array<{ value: GroupByMode; label: string }> = [
  { value: 'timeline', label: 'Timeline' },
  { value: 'places', label: 'Places' },
  { value: 'tags', label: 'Tags' },
];

const SPRING = { type: 'spring' as const, stiffness: 400, damping: 32 };

export function FilterBar({
  filter,
  onChange,
  tags,
  locations,
  totalCount,
  filteredCount,
}: FilterBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [facetsExpanded, setFacetsExpanded] = useState(false);

  const hasFacets = tags.length > 0 || locations.length > 0;
  const activeFacetCount =
    filter.selectedTags.length + filter.selectedLocations.length;
  const hasAnyActiveFilter =
    filter.query.trim().length > 0 ||
    filter.mediaFilter !== 'all' ||
    activeFacetCount > 0;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const toggleTag = (tag: string) => {
    const exists = filter.selectedTags.includes(tag);
    const selectedTags = exists
      ? filter.selectedTags.filter((t) => t !== tag)
      : [...filter.selectedTags, tag];
    onChange({ ...filter, selectedTags });
  };

  const toggleLocation = (location: string) => {
    const exists = filter.selectedLocations.includes(location);
    const selectedLocations = exists
      ? filter.selectedLocations.filter((l) => l !== location)
      : [...filter.selectedLocations, location];
    onChange({ ...filter, selectedLocations });
  };

  const clearAllFilters = () => {
    onChange({
      ...filter,
      query: '',
      mediaFilter: 'all',
      selectedTags: [],
      selectedLocations: [],
    });
  };

  return (
    <section aria-label="Search and filter ideas" className="space-y-2.5">
      {/* Fuzzy Search Input */}
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-ink-subtle absolute left-3.5 pointer-events-none" />
        <input
          ref={inputRef}
          type="search"
          value={filter.query}
          onChange={(e) => onChange({ ...filter, query: e.target.value })}
          placeholder="Search lyrics, voice transcripts, tags, places..."
          aria-label="Search ideas"
          className="w-full h-11 pl-10 pr-16 rounded-2xl bg-[#18181D] border border-white/[0.08] text-sm text-ink placeholder:text-ink-subtle shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] focus:outline-none focus:border-coral/60 focus:ring-2 focus:ring-coral/20 transition-all"
        />

        <div className="absolute right-2.5 flex items-center gap-1.5">
          {filter.query ? (
            <motion.button
              type="button"
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              whileTap={{ scale: 0.9 }}
              transition={SPRING}
              onClick={() => {
                onChange({ ...filter, query: '' });
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="w-7 h-7 rounded-full bg-white/[0.08] hover:bg-white/[0.14] flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </motion.button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md bg-white/[0.05] border border-white/[0.08] font-mono text-[10px] text-ink-subtle">
              ⌘K
            </kbd>
          )}
        </div>
      </div>

      {/* Media Quick Filters */}
      <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pb-0.5">
        {MEDIA_OPTIONS.map((opt) => {
          const active = filter.mediaFilter === opt.value;
          const Icon = opt.icon;
          return (
            <motion.button
              key={opt.value}
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING}
              onClick={() => onChange({ ...filter, mediaFilter: opt.value })}
              className={`relative shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                active
                  ? 'text-white'
                  : 'text-ink-muted hover:text-ink bg-[#18181D] border border-white/[0.07]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="media-filter-pill"
                  transition={SPRING}
                  className="absolute inset-0 rounded-full bg-coral shadow-[var(--shadow-button)]"
                />
              )}
              <Icon className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">{opt.label}</span>
            </motion.button>
          );
        })}
      </div>

      {/* Group-By Segmented Control + Facets Drawer Toggle */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div
          role="group"
          aria-label="Group ideas by"
          className="inline-flex items-center p-1 rounded-xl bg-[#15151A] border border-white/[0.07]"
        >
          {GROUP_OPTIONS.map((opt) => {
            const active = filter.groupBy === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChange({ ...filter, groupBy: opt.value })}
                className={`relative px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  active ? 'text-ink' : 'text-ink-subtle hover:text-ink-muted'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="groupby-pill"
                    transition={SPRING}
                    className="absolute inset-0 rounded-lg bg-[#24242D] border border-white/[0.1] shadow-sm"
                  />
                )}
                <span className="relative z-10">{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {hasAnyActiveFilter && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-[11px] font-mono tabular-nums text-coral hover:underline cursor-pointer"
            >
              {filteredCount}/{totalCount} · Reset
            </button>
          )}

          {hasFacets && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              transition={SPRING}
              onClick={() => setFacetsExpanded((prev) => !prev)}
              aria-expanded={facetsExpanded}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer transition-colors ${
                facetsExpanded || activeFacetCount > 0
                  ? 'bg-[#202027] border-white/[0.14] text-ink'
                  : 'bg-[#18181D] border-white/[0.07] text-ink-muted hover:text-ink'
              }`}
            >
              <span>Tags & Places</span>
              {activeFacetCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-coral text-white font-mono tabular-nums text-[10px]">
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

      {/* Expandable / Scrollable Tags & Locations Chips */}
      <AnimatePresence initial={false}>
        {hasFacets && (facetsExpanded || activeFacetCount > 0) && (
          <motion.div
            key="facet-chips"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={SPRING}
            className="overflow-hidden"
          >
            <div className="pt-1 pb-0.5 flex flex-wrap gap-1.5">
              {tags.map(({ tag, count }) => {
                const selected = filter.selectedTags.includes(tag);
                const label = tag.startsWith('#') ? tag : `#${tag}`;
                return (
                  <motion.button
                    key={`tag-${tag}`}
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={SPRING}
                    onClick={() => toggleTag(tag)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border cursor-pointer transition-colors ${
                      selected
                        ? 'bg-coral text-white border-coral shadow-sm'
                        : 'bg-[#18181D] text-ink-muted border-white/[0.08] hover:border-coral/40 hover:text-ink'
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
                const selected = filter.selectedLocations.includes(location);
                return (
                  <motion.button
                    key={`loc-${location}`}
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={SPRING}
                    onClick={() => toggleLocation(location)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border cursor-pointer transition-colors ${
                      selected
                        ? 'bg-amber text-[#0E0E11] font-medium border-amber shadow-sm'
                        : 'bg-[#18181D] text-ink-muted border-white/[0.08] hover:border-amber/40 hover:text-ink'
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
    </section>
  );
}

export default FilterBar;
