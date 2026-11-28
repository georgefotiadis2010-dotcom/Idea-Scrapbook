import { useCallback, useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import { motion } from 'framer-motion';
import { Lock, Palette, Search, WifiOff } from 'lucide-react';
import type { IdeaCard, ImageBlock, SearchFilterState } from './types/idea';
import { useIdeas } from './db/useIdeas';
import {
  extractFacetCounts,
  groupIdeaResults,
  searchAndFilterIdeas,
} from './utils/search';
import { isPinEnabled } from './utils/pin';
import { useSkin } from './hooks/useSkin';
import { TACTILE_SPRING, useTactileFeedback } from './hooks/useTactileFeedback';
import { FilterBar } from './components/FilterBar';
import { ScrapbookFeed } from './components/ScrapbookFeed';
import { ImageLightbox } from './components/ImageLightbox';
import { CaptureSheet } from './components/CaptureSheet';
import { CaptureOrb } from './components/CaptureOrb';
import { SettingsDrawer } from './components/SettingsDrawer';
import { PinLockOverlay } from './components/PinLockOverlay';

const INITIAL_FILTER: SearchFilterState = {
  query: '',
  mediaFilter: 'all',
  selectedTags: [],
  selectedLocations: [],
  groupBy: 'timeline',
};

export function App() {
  useSkin();
  const { playClick, playTick } = useTactileFeedback();
  const { ideas, isLoading } = useIdeas();

  const [filter, setFilter] = useState<SearchFilterState>(INITIAL_FILTER);
  const [searchOpen, setSearchOpen] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pinEnabled, setPinEnabled] = useState<boolean>(() => isPinEnabled());
  const [isLocked, setIsLocked] = useState<boolean>(() => isPinEnabled());

  const [captureOpen, setCaptureOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<IdeaCard | null>(null);
  const [captureAction, setCaptureAction] = useState<
    'text' | 'audio' | 'camera' | null
  >(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lightbox, setLightbox] = useState<{
    images: ImageBlock[];
    index: number;
  } | null>(null);

  const pullStartYRef = useRef<number | null>(null);
  const pullTriggeredRef = useRef(false);

  // Cmd/Ctrl+K shortcut to summon editorial search overlay
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        playClick();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [playClick]);

  const handleStreamTouchStart = useCallback((e: TouchEvent<HTMLElement>) => {
    if (window.scrollY <= 2 && e.touches.length === 1) {
      pullStartYRef.current = e.touches[0].clientY;
      pullTriggeredRef.current = false;
    } else {
      pullStartYRef.current = null;
    }
  }, []);

  const handleStreamTouchMove = useCallback(
    (e: TouchEvent<HTMLElement>) => {
      if (
        pullStartYRef.current === null ||
        pullTriggeredRef.current ||
        searchOpen ||
        window.scrollY > 2
      ) {
        return;
      }
      const deltaY = e.touches[0].clientY - pullStartYRef.current;
      if (deltaY > 56) {
        pullTriggeredRef.current = true;
        pullStartYRef.current = null;
        playTick();
        setSearchOpen(true);
      }
    },
    [playTick, searchOpen]
  );

  const handleStreamTouchEnd = useCallback(() => {
    pullStartYRef.current = null;
    pullTriggeredRef.current = false;
  }, []);

  // Sync online/offline indicator
  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Lock on return from background ONLY when PIN lock is explicitly enabled
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && isPinEnabled()) {
        setIsLocked(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const facets = useMemo(() => extractFacetCounts(ideas), [ideas]);

  const filteredResults = useMemo(
    () => searchAndFilterIdeas(ideas, filter),
    [ideas, filter]
  );

  const groups = useMemo(
    () => groupIdeaResults(filteredResults, filter.groupBy),
    [filteredResults, filter.groupBy]
  );

  const openNewCapture = useCallback(
    (action: 'text' | 'audio' | 'camera' = 'text') => {
      setEditingCard(null);
      setCaptureAction(action);
      setCaptureOpen(true);
    },
    []
  );

  const openEditCapture = useCallback((card: IdeaCard) => {
    setEditingCard(card);
    setCaptureAction(null);
    setCaptureOpen(true);
  }, []);

  const handleCloseCapture = useCallback(() => {
    setCaptureOpen(false);
    setEditingCard(null);
    setCaptureAction(null);
  }, []);

  const handleSaved = useCallback((_card: IdeaCard) => {
    // useLiveQuery automatically updates the feed from IndexedDB
  }, []);

  const handleDeleted = useCallback((_id: string) => {
    // useLiveQuery automatically updates the feed from IndexedDB
  }, []);

  const handleToggleTagFromCard = useCallback((tag: string) => {
    setFilter((prev) => {
      const exists = prev.selectedTags.includes(tag);
      return {
        ...prev,
        selectedTags: exists
          ? prev.selectedTags.filter((t) => t !== tag)
          : [...prev.selectedTags, tag],
      };
    });
  }, []);

  const handleToggleLocationFromCard = useCallback((location: string) => {
    setFilter((prev) => {
      const exists = prev.selectedLocations.includes(location);
      return {
        ...prev,
        selectedLocations: exists
          ? prev.selectedLocations.filter((l) => l !== location)
          : [...prev.selectedLocations, location],
      };
    });
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilter((prev) => ({
      ...INITIAL_FILTER,
      groupBy: prev.groupBy,
    }));
  }, []);

  const handleOpenImage = useCallback((images: ImageBlock[], index: number) => {
    setLightbox({ images, index });
  }, []);

  const handlePinStatusChange = useCallback((enabled: boolean) => {
    setPinEnabled(enabled);
    if (!enabled) {
      setIsLocked(false);
    }
  }, []);

  const handleBackupRestored = useCallback(() => {
    // Dexie live query automatically reflects restored cards
  }, []);

  const hasActiveFilters =
    filter.query.trim().length > 0 ||
    filter.mediaFilter !== 'all' ||
    filter.selectedTags.length > 0 ||
    filter.selectedLocations.length > 0;

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] px-safe flex flex-col">
      {/* Sticky Editorial Header (Minimal Chrome) */}
      <header className="sticky top-0 z-30 pt-safe backdrop-blur-md bg-[var(--bg-canvas)]/75">
        <div className="w-full max-w-2xl mx-auto px-5 pt-4 pb-3 flex items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h1 className="font-serif text-[28px] sm:text-[32px] leading-none tracking-tight text-[var(--text-primary)] truncate">
              IDEA BANK
            </h1>
            {ideas.length > 0 && (
              <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)]">
                {ideas.length}
              </span>
            )}
            {!isOnline && (
              <span
                title="Offline mode: local storage active"
                className="inline-flex items-center gap-1 text-[11px] text-[var(--accent-primary)] font-mono"
              >
                <WifiOff className="w-3 h-3" />
                <span className="hidden sm:inline">Offline</span>
              </span>
            )}
          </div>

          {/* Minimal Pill Trigger for Search / Skins / PIN */}
          <div
            className="inline-flex items-center gap-0.5 p-1 rounded-full border border-[var(--border-hairline,rgba(255,255,255,0.12))] bg-[var(--bg-elevated,var(--bg-card))]/80 backdrop-blur-md shrink-0"
            style={{
              boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.08)',
            }}
          >
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              transition={TACTILE_SPRING}
              onClick={() => {
                playClick();
                setSearchOpen((prev) => !prev);
              }}
              aria-label="Search and filter ideas"
              title="Search & filter (or pull down)"
              className="relative w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              <Search className="w-4 h-4" />
              {hasActiveFilters && (
                <span
                  className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent-primary, #E8A838)' }}
                />
              )}
            </motion.button>

            {pinEnabled && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                transition={TACTILE_SPRING}
                onClick={() => {
                  playClick();
                  setIsLocked(true);
                }}
                aria-label="Lock scrapbook"
                title="Lock now"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                <Lock className="w-4 h-4" />
              </motion.button>
            )}

            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              transition={TACTILE_SPRING}
              onClick={() => {
                playClick();
                setSettingsOpen(true);
              }}
              aria-label="Open skins and settings"
              title="Skins, sound & PIN settings"
              className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              <Palette className="w-4 h-4" />
            </motion.button>
          </div>
        </div>
      </header>

      {/* Main Feed Shell (with Pull-Down Search Gesture) */}
      <main
        onTouchStart={handleStreamTouchStart}
        onTouchMove={handleStreamTouchMove}
        onTouchEnd={handleStreamTouchEnd}
        className="flex-1 w-full max-w-2xl mx-auto px-5 pt-2 pb-28 space-y-4"
      >
        <FilterBar
          isOpen={searchOpen}
          onClose={() => setSearchOpen(false)}
          filter={filter}
          onChange={setFilter}
          tags={facets.tags}
          locations={facets.locations}
          totalCount={ideas.length}
          filteredCount={filteredResults.length}
        />

        <ScrapbookFeed
          groups={groups}
          isLoading={isLoading}
          hasAnyIdeas={ideas.length > 0}
          filter={filter}
          onSelectCard={openEditCapture}
          onOpenImage={handleOpenImage}
          onSelectTag={handleToggleTagFromCard}
          onSelectLocation={handleToggleLocationFromCard}
          onResetFilters={handleResetFilters}
          onQuickCapture={openNewCapture}
        />
      </main>

      {/* Shazam-Inspired "One-Tap Gravity" Capture Orb */}
      {!captureOpen && (
        <CaptureOrb
          onOpenCapture={() => openNewCapture('text')}
          onQuickRecord={() => openNewCapture('audio')}
          onQuickCamera={() => openNewCapture('camera')}
        />
      )}

      {/* Multimodal Capture / Edit Sheet */}
      <CaptureSheet
        isOpen={captureOpen}
        editingCard={editingCard}
        initialAction={captureAction}
        onClose={handleCloseCapture}
        onSaved={handleSaved}
        onDeleted={handleDeleted}
      />

      {/* Settings Drawer (PIN Lock & Local ZIP Backup) */}
      <SettingsDrawer
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onPinStatusChange={handlePinStatusChange}
        onBackupRestored={handleBackupRestored}
      />

      {/* Full-Res Photo Lightbox */}
      <ImageLightbox
        isOpen={lightbox !== null}
        images={lightbox?.images ?? []}
        initialIndex={lightbox?.index ?? 0}
        onClose={() => setLightbox(null)}
      />

      {/* Optional Zero-Friction PIN Lock Overlay */}
      <PinLockOverlay isLocked={isLocked} onUnlock={() => setIsLocked(false)} />
    </div>
  );
}

export default App;
