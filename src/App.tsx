import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { AudioWaveform, Camera, Lock, Mic, Plus, Settings, WifiOff } from 'lucide-react';
import type { IdeaCard, ImageBlock, SearchFilterState } from './types/idea';
import { useIdeas } from './db/useIdeas';
import {
  extractFacetCounts,
  groupIdeaResults,
  searchAndFilterIdeas,
} from './utils/search';
import { isPinEnabled } from './utils/pin';
import { FilterBar } from './components/FilterBar';
import { ScrapbookFeed } from './components/ScrapbookFeed';
import { ImageLightbox } from './components/ImageLightbox';
import { CaptureSheet } from './components/CaptureSheet';
import { SettingsDrawer } from './components/SettingsDrawer';
import { PinLockOverlay } from './components/PinLockOverlay';

const INITIAL_FILTER: SearchFilterState = {
  query: '',
  mediaFilter: 'all',
  selectedTags: [],
  selectedLocations: [],
  groupBy: 'timeline',
};

const SPRING = { type: 'spring' as const, stiffness: 400, damping: 32 };

export function App() {
  const { ideas, isLoading } = useIdeas();

  const [filter, setFilter] = useState<SearchFilterState>(INITIAL_FILTER);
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

  return (
    <div className="min-h-dvh bg-canvas text-ink pt-safe px-safe flex flex-col">
      {/* Top Header */}
      <header className="w-full max-w-2xl mx-auto px-4 pt-3 pb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-coral-soft)] border border-coral/25 flex items-center justify-center text-coral shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] shrink-0">
            <AudioWaveform className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-[17px] font-semibold tracking-tight text-ink truncate">
                Scrapbook
              </h1>
              {ideas.length > 0 && (
                <span className="font-mono tabular-nums text-[11px] text-ink-subtle px-1.5 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.06]">
                  {ideas.length}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Local-first status badge */}
          <div
            title={
              isOnline
                ? 'Local-first: all notes, audio, and photos are stored only on this device'
                : 'Offline mode: local storage active'
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#18181D] border border-white/[0.08] text-[11px] text-ink-muted"
          >
            {isOnline ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span className="hidden sm:inline">Local-only</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3 h-3 text-amber" />
                <span className="text-amber font-medium">Offline</span>
              </>
            )}
          </div>

          {pinEnabled && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={SPRING}
              onClick={() => setIsLocked(true)}
              aria-label="Lock scrapbook"
              title="Lock now"
              className="w-9 h-9 rounded-full bg-[#18181D] hover:bg-[#22222A] border border-white/[0.08] flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
            >
              <Lock className="w-4 h-4" />
            </motion.button>
          )}

          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            transition={SPRING}
            onClick={() => setSettingsOpen(true)}
            aria-label="Open settings"
            className="w-9 h-9 rounded-full bg-[#18181D] hover:bg-[#22222A] border border-white/[0.08] flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </motion.button>
        </div>
      </header>

      {/* Main Feed Shell */}
      <main className="flex-1 w-full max-w-2xl mx-auto px-4 pt-2 space-y-4">
        <FilterBar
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

      {/* Persistent Thumb-Reachable Capture Dock & + FAB */}
      <div className="fixed bottom-5 right-4 left-4 z-30 pb-safe pointer-events-none flex justify-end sm:justify-center">
        <div className="pointer-events-auto inline-flex items-center gap-2 p-1.5 rounded-full bg-[#18181D]/92 backdrop-blur-xl border border-white/[0.12] shadow-[0_14px_34px_-10px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)]">
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            transition={SPRING}
            onClick={() => openNewCapture('audio')}
            aria-label="Record voice memo"
            title="Record voice memo"
            className="w-11 h-11 rounded-full bg-[#22222A] hover:bg-[#2B2B35] border border-white/[0.08] flex items-center justify-center text-ink-muted hover:text-coral cursor-pointer transition-colors"
          >
            <Mic className="w-4.5 h-4.5" />
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            transition={SPRING}
            onClick={() => openNewCapture('camera')}
            aria-label="Snap or add photo"
            title="Snap or add photo"
            className="w-11 h-11 rounded-full bg-[#22222A] hover:bg-[#2B2B35] border border-white/[0.08] flex items-center justify-center text-ink-muted hover:text-amber cursor-pointer transition-colors"
          >
            <Camera className="w-4.5 h-4.5" />
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            transition={SPRING}
            onClick={() => openNewCapture('text')}
            aria-label="Capture new idea"
            className="h-12 px-5 rounded-full bg-coral hover:bg-[#ff6947] text-white font-medium text-sm flex items-center gap-1.5 shadow-[var(--shadow-button)] cursor-pointer transition-colors"
          >
            <Plus className="w-5 h-5 stroke-[2.5]" />
            <span>Idea</span>
          </motion.button>
        </div>
      </div>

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
