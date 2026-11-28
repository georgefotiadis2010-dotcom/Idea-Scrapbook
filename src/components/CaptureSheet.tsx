import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  FileText,
  Hash,
  ImagePlus,
  Loader2,
  MapPin,
  Mic,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AudioBlock,
  GeoCoords,
  IdeaBlock,
  IdeaCard,
  ImageBlock,
  TextBlock,
} from '../types/idea';
import { createIdea, deleteIdea, updateIdea } from '../db/database';
import { compressImageFile } from '../utils/image';
import { requestOfflineLocation } from '../utils/geo';
import {
  AudioRecorderBlock,
  type AudioRecorderHandle,
} from './AudioRecorderBlock';

export interface CaptureSheetProps {
  isOpen: boolean;
  editingCard?: IdeaCard | null;
  initialAction?: 'text' | 'audio' | 'camera' | null;
  onClose: () => void;
  onSaved?: (card: IdeaCard) => void;
  onDeleted?: (id: string) => void;
}

function generateBlockId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function createTextBlock(content = ''): TextBlock {
  return {
    id: generateBlockId('txt'),
    type: 'text',
    content,
    createdAt: Date.now(),
  };
}

function normalizeTag(raw: string): string {
  return raw.replace(/^#+/, '').trim();
}

function autoSizeElement(el: HTMLTextAreaElement | null): void {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.max(88, el.scrollHeight)}px`;
}

interface ImageBlockEditorProps {
  block: ImageBlock;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
}

function ImageBlockEditor({
  block,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  onDelete,
}: ImageBlockEditorProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(block.imageBlob);
    setPreviewUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [block.imageBlob]);

  return (
    <div className="surface-card-elevated rounded-2xl p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]">
            <ImagePlus className="h-3 w-3" />
          </span>
          <span>Photo</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onMoveUp}
            disabled={!canMoveUp}
            aria-label="Move photo block up"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/5 disabled:opacity-30 disabled:pointer-events-none transition"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={!canMoveDown}
            aria-label="Move photo block down"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/5 disabled:opacity-30 disabled:pointer-events-none transition"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete photo block"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[#FF5A36] hover:bg-[var(--accent-coral-soft)] transition"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {previewUrl && (
        <div className="relative overflow-hidden rounded-xl bg-[#121216] border border-white/[0.06]">
          <img
            src={previewUrl}
            alt="Captured song idea attachment"
            className="w-full max-h-72 object-contain mx-auto block"
            style={{
              aspectRatio:
                Number.isFinite(block.aspectRatio) && block.aspectRatio > 0
                  ? String(block.aspectRatio)
                  : undefined,
            }}
          />
        </div>
      )}
    </div>
  );
}

export function CaptureSheet({
  isOpen,
  editingCard = null,
  initialAction = null,
  onClose,
  onSaved,
  onDeleted,
}: CaptureSheetProps) {
  const [title, setTitle] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [locationLabel, setLocationLabel] = useState<string | undefined>(undefined);
  const [coords, setCoords] = useState<GeoCoords | undefined>(undefined);
  const [isLocating, setIsLocating] = useState(false);

  const [blocks, setBlocks] = useState<IdeaBlock[]>([]);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [focusTextBlockId, setFocusTextBlockId] = useState<string | null>(null);
  const [isCompressingImages, setIsCompressingImages] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showCameraPrompt, setShowCameraPrompt] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeRecorderRef = useRef<AudioRecorderHandle | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const textAreaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const isDirtyRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const locationClearedByUserRef = useRef(false);

  // Latest state refs so async save/dismiss never reads stale closures
  const latestStateRef = useRef({
    title: '',
    tags: [] as string[],
    tagDraft: '',
    locationLabel: undefined as string | undefined,
    coords: undefined as GeoCoords | undefined,
    blocks: [] as IdeaBlock[],
    editingCard: null as IdeaCard | null,
  });

  latestStateRef.current = {
    title,
    tags,
    tagDraft,
    locationLabel,
    coords,
    blocks,
    editingCard: editingCard ?? null,
  };

  // Initialize sheet state whenever it opens or target card changes
  useEffect(() => {
    if (!isOpen) {
      return;
    }

    isSubmittingRef.current = false;
    isDirtyRef.current = false;
    locationClearedByUserRef.current = false;
    setConfirmDelete(false);
    setShowCameraPrompt(false);
    setErrorMessage(null);
    setIsSaving(false);
    setTagDraft('');

    if (editingCard) {
      setTitle(editingCard.title ?? '');
      setTags([...editingCard.tags]);
      setLocationLabel(editingCard.locationLabel);
      setCoords(editingCard.coords);
      setBlocks(editingCard.blocks.map((b) => ({ ...b })));
      setIsRecordingAudio(false);
      setFocusTextBlockId(null);
      setIsLocating(false);
      return;
    }

    // New capture mode
    setTitle('');
    setTags([]);
    setLocationLabel(undefined);
    setCoords(undefined);

    if (initialAction === 'audio') {
      setBlocks([]);
      setIsRecordingAudio(true);
      setFocusTextBlockId(null);
    } else {
      const firstBlock = createTextBlock('');
      setBlocks([firstBlock]);
      setIsRecordingAudio(false);
      setFocusTextBlockId(firstBlock.id);
    }

    // Non-blocking background geolocation for new cards
    let cancelled = false;
    setIsLocating(true);
    void requestOfflineLocation()
      .then((geo) => {
        if (cancelled || locationClearedByUserRef.current) return;
        if (geo) {
          setCoords(geo.coords);
          setLocationLabel(geo.locationLabel);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) {
          setIsLocating(false);
        }
      });

    if (initialAction === 'camera') {
      setShowCameraPrompt(true);
      try {
        cameraInputRef.current?.click();
      } catch {
        // iOS Safari/WebKit may block programmatic file input clicks outside a direct tap; prompt card handles fallback.
      }
    }

    return () => {
      cancelled = true;
    };
  }, [editingCard, initialAction, isOpen]);

  // Focus newly added or initial text block cleanly
  useEffect(() => {
    if (!isOpen || !focusTextBlockId) return;
    const target = textAreaRefs.current[focusTextBlockId];
    if (target) {
      target.focus();
      const len = target.value.length;
      target.setSelectionRange(len, len);
      autoSizeElement(target);
      setFocusTextBlockId(null);
    }
  }, [blocks, focusTextBlockId, isOpen]);

  const markDirty = useCallback(() => {
    isDirtyRef.current = true;
  }, []);

  const commitTag = useCallback(
    (rawValue: string): string[] | null => {
      const normalized = normalizeTag(rawValue);
      if (!normalized) return null;
      let updated: string[] | null = null;
      setTags((prev) => {
        if (prev.some((t) => t.toLowerCase() === normalized.toLowerCase())) {
          updated = prev;
          return prev;
        }
        updated = [...prev, normalized];
        return updated;
      });
      markDirty();
      setTagDraft('');
      return updated;
    },
    [markDirty]
  );

  const handleTagKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter' || e.key === ',' || e.key === ' ') {
        if (tagDraft.trim()) {
          e.preventDefault();
          commitTag(tagDraft);
        }
      } else if (e.key === 'Backspace' && !tagDraft && tags.length > 0) {
        e.preventDefault();
        markDirty();
        setTags((prev) => prev.slice(0, -1));
      }
    },
    [commitTag, markDirty, tagDraft, tags.length]
  );

  const removeTag = useCallback(
    (tagToRemove: string) => {
      markDirty();
      setTags((prev) => prev.filter((t) => t !== tagToRemove));
    },
    [markDirty]
  );

  const handleAddTextBlock = useCallback(() => {
    const existingEmpty = blocks.find(
      (b): b is TextBlock => b.type === 'text' && b.content.trim() === ''
    );
    if (existingEmpty) {
      setFocusTextBlockId(existingEmpty.id);
      return;
    }
    const next = createTextBlock('');
    markDirty();
    setBlocks((prev) => [...prev, next]);
    setFocusTextBlockId(next.id);
  }, [blocks, markDirty]);

  const handleStartVoiceRecording = useCallback(() => {
    if (isRecordingAudio) return;
    markDirty();
    setIsRecordingAudio(true);
    window.setTimeout(() => {
      scrollContainerRef.current?.scrollTo({
        top: scrollContainerRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }, 50);
  }, [isRecordingAudio, markDirty]);

  const handleRecordingComplete = useCallback(
    (audioBlock: AudioBlock) => {
      markDirty();
      setBlocks((prev) => [...prev, audioBlock]);
      setIsRecordingAudio(false);
    },
    [markDirty]
  );

  const handleRecordingCancel = useCallback(() => {
    setIsRecordingAudio(false);
  }, []);

  const handleFilesSelected = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const files = event.target.files ? Array.from(event.target.files) : [];
      event.target.value = '';
      if (files.length === 0) return;

      setErrorMessage(null);
      setIsCompressingImages(true);
      try {
        const newImageBlocks: ImageBlock[] = [];
        for (const file of files) {
          const compressed = await compressImageFile(file);
          newImageBlocks.push({
            id: generateBlockId('img'),
            type: 'image',
            imageBlob: compressed.blob,
            mimeType: compressed.mimeType,
            aspectRatio: compressed.aspectRatio,
            createdAt: Date.now(),
          });
        }
        if (newImageBlocks.length > 0) {
          markDirty();
          setShowCameraPrompt(false);
          setBlocks((prev) => [...prev, ...newImageBlocks]);
        }
      } catch {
        setErrorMessage('Could not process one of the selected images.');
      } finally {
        setIsCompressingImages(false);
      }
    },
    [markDirty]
  );

  const updateTextBlock = useCallback(
    (id: string, content: string) => {
      markDirty();
      setBlocks((prev) =>
        prev.map((block) =>
          block.id === id && block.type === 'text' ? { ...block, content } : block
        )
      );
    },
    [markDirty]
  );

  const updateAudioTranscript = useCallback(
    (id: string, transcript: string) => {
      markDirty();
      setBlocks((prev) =>
        prev.map((block) =>
          block.id === id && block.type === 'audio' ? { ...block, transcript } : block
        )
      );
    },
    [markDirty]
  );

  const moveBlock = useCallback(
    (index: number, direction: -1 | 1) => {
      const targetIndex = index + direction;
      setBlocks((prev) => {
        if (targetIndex < 0 || targetIndex >= prev.length) return prev;
        const copy = [...prev];
        const [item] = copy.splice(index, 1);
        copy.splice(targetIndex, 0, item);
        return copy;
      });
      markDirty();
    },
    [markDirty]
  );

  const deleteBlock = useCallback(
    (id: string) => {
      markDirty();
      setBlocks((prev) => prev.filter((block) => block.id !== id));
    },
    [markDirty]
  );

  const persistAndClose = useCallback(
    async (explicitSave: boolean) => {
      if (isSubmittingRef.current) return;
      isSubmittingRef.current = true;
      setIsSaving(true);
      setErrorMessage(null);

      try {
        // Cleanly stop any active recording first so audio + transcript aren't lost
        let recordedAudio: AudioBlock | null = null;
        if (activeRecorderRef.current?.isRecording()) {
          recordedAudio = await activeRecorderRef.current.stopRecording();
          setIsRecordingAudio(false);
        }

        const snapshot = latestStateRef.current;
        const combinedBlocks = recordedAudio
          ? [...snapshot.blocks, recordedAudio]
          : [...snapshot.blocks];

        // Remove empty trailing/unused text blocks
        const cleanedBlocks = combinedBlocks.filter(
          (b) => b.type !== 'text' || b.content.trim().length > 0
        );

        const cleanTitle = snapshot.title.trim();
        const pendingTag = normalizeTag(snapshot.tagDraft);
        const finalTags = pendingTag &&
          !snapshot.tags.some((t) => t.toLowerCase() === pendingTag.toLowerCase())
            ? [...snapshot.tags, pendingTag]
            : [...snapshot.tags];

        const hasMeaningfulContent =
          cleanTitle.length > 0 || finalTags.length > 0 || cleanedBlocks.length > 0;

        if (snapshot.editingCard) {
          const shouldPersistEdit =
            explicitSave || isDirtyRef.current || recordedAudio !== null;

          if (shouldPersistEdit && hasMeaningfulContent) {
            const updated = await updateIdea(snapshot.editingCard.id, {
              title: cleanTitle,
              locationLabel: snapshot.locationLabel ?? '',
              coords: snapshot.coords,
              tags: finalTags,
              blocks: cleanedBlocks,
            });
            if (updated) {
              onSaved?.(updated);
            }
          }
          onClose();
          return;
        }

        // New card mode: auto-save if non-empty, otherwise discard silently
        if (!hasMeaningfulContent) {
          onClose();
          return;
        }

        const created = await createIdea({
          title: cleanTitle || undefined,
          locationLabel: snapshot.locationLabel,
          coords: snapshot.coords,
          tags: finalTags,
          blocks: cleanedBlocks,
        });
        onSaved?.(created);
        onClose();
      } catch {
        setErrorMessage('Could not save your idea. Please try again.');
        isSubmittingRef.current = false;
        setIsSaving(false);
      }
    },
    [onClose, onSaved]
  );

  const handleDeleteCard = useCallback(async () => {
    if (!editingCard || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSaving(true);
    try {
      if (activeRecorderRef.current?.isRecording()) {
        await activeRecorderRef.current.stopRecording();
      }
      await deleteIdea(editingCard.id);
      onDeleted?.(editingCard.id);
      onClose();
    } catch {
      setErrorMessage('Could not delete this idea.');
      isSubmittingRef.current = false;
      setIsSaving(false);
    }
  }, [editingCard, onClose, onDeleted]);

  // Escape key dismisses (auto-saving non-empty drafts)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void persistAndClose(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, persistAndClose]);

  const hasContentNow =
    title.trim().length > 0 ||
    tags.length > 0 ||
    tagDraft.trim().length > 0 ||
    isRecordingAudio ||
    blocks.some((b) => b.type !== 'text' || b.content.trim().length > 0);

  return (
    <>
      {/* Always-mounted file inputs so camera/photo triggers stay valid across sheet transitions */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handleFilesSelected(e)}
        className="hidden"
      />
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => void handleFilesSelected(e)}
        className="hidden"
      />

      <AnimatePresence>
        {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={editingCard ? 'Edit song idea' : 'Capture song idea'}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => void persistAndClose(false)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />

          {/* Tactile Bottom Sheet */}
          <motion.div
            initial={{ y: '100%', opacity: 0.9 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.9 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34, mass: 0.9 }}
            className="relative z-10 w-full max-w-xl max-h-[92dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] bg-[#16161B] border border-white/[0.1] shadow-[0_-18px_50px_rgba(0,0,0,0.75)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drag handle + Top Bar */}
            <div className="shrink-0 px-4 pt-2.5 pb-3 border-b border-white/[0.07] bg-[#18181D]">
              <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-white/15 sm:hidden" />

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void persistAndClose(false)}
                  disabled={isSaving}
                  aria-label="Close capture sheet"
                  className="inline-flex items-center justify-center h-9 w-9 rounded-full bg-white/[0.06] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.1] transition"
                >
                  <X className="h-4 w-4" />
                </button>

                <div className="flex items-center gap-2 min-w-0">
                  {locationLabel ? (
                    <span className="inline-flex items-center gap-1.5 max-w-[190px] px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/[0.07] text-xs text-[var(--text-secondary)]">
                      <MapPin className="h-3 w-3 shrink-0 text-[#FFB84D]" />
                      <span className="truncate">{locationLabel}</span>
                      <button
                        type="button"
                        onClick={() => {
                          locationClearedByUserRef.current = true;
                          markDirty();
                          setLocationLabel(undefined);
                          setCoords(undefined);
                        }}
                        aria-label="Remove location"
                        className="ml-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ) : isLocating ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] text-xs text-[var(--text-muted)]">
                      <Loader2 className="h-3 w-3 animate-spin text-[#FFB84D]" />
                      <span>Locating...</span>
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-2">
                  {editingCard && !confirmDelete && (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      aria-label="Delete idea card"
                      className="inline-flex items-center justify-center h-9 w-9 rounded-full bg-white/[0.06] text-[var(--text-secondary)] hover:text-[#FF5A36] hover:bg-[var(--accent-coral-soft)] transition"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void persistAndClose(true)}
                    disabled={isSaving || !hasContentNow}
                    className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full bg-[#FF5A36] text-white text-sm font-semibold shadow-[var(--shadow-button)] disabled:opacity-40 disabled:shadow-none active:scale-95 transition-all"
                  >
                    {isSaving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                    )}
                    <span>{editingCard ? 'Update' : 'Save Idea'}</span>
                  </button>
                </div>
              </div>

              {/* Edit mode delete confirmation bar */}
              {editingCard && confirmDelete && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-[var(--accent-coral-soft)] border border-[#FF5A36]/35 px-3.5 py-2">
                  <span className="text-xs font-medium text-[#FF9B85]">
                    Delete this song idea permanently?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-white/5"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCard()}
                      disabled={isSaving}
                      className="px-3 py-1 rounded-lg text-xs font-semibold bg-[#FF5A36] text-white"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Scrollable Body */}
            <div
              ref={scrollContainerRef}
              className="flex-1 overflow-y-auto px-4 py-4 space-y-4"
            >
              {errorMessage && (
                <div className="rounded-xl bg-[var(--accent-coral-soft)] border border-[#FF5A36]/40 px-3.5 py-2.5 text-xs text-[#FFB3A3]">
                  {errorMessage}
                </div>
              )}

              {showCameraPrompt && (
                <div className="surface-card-elevated rounded-2xl p-3 flex items-center justify-between gap-3 border border-[#FFB84D]/30">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-amber-soft)] text-[#FFB84D]">
                      <Camera className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        Snap chords or lyric sheet
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                        Tap to open camera or pick from library
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-xl bg-[#FFB84D] text-[#0E0E11] text-xs font-semibold active:scale-95 transition-transform"
                    >
                      Open Camera
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCameraPrompt(false)}
                      aria-label="Dismiss camera prompt"
                      className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Optional Title */}
              <div>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => {
                    markDirty();
                    setTitle(e.target.value);
                  }}
                  placeholder="Idea title (optional)..."
                  className="w-full bg-transparent text-lg font-semibold tracking-tight text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
              </div>

              {/* Multimodal Blocks */}
              <div className="space-y-3">
                {blocks.map((block, index) => {
                  const canMoveUp = index > 0;
                  const canMoveDown = index < blocks.length - 1;

                  if (block.type === 'text') {
                    return (
                      <div
                        key={block.id}
                        className="surface-card-elevated rounded-2xl p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
                            <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-white/[0.08] text-[var(--text-primary)]">
                              <FileText className="h-3 w-3" />
                            </span>
                            <span>Lyric / Note</span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => moveBlock(index, -1)}
                              disabled={!canMoveUp}
                              aria-label="Move text block up"
                              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/5 disabled:opacity-30 disabled:pointer-events-none transition"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveBlock(index, 1)}
                              disabled={!canMoveDown}
                              aria-label="Move text block down"
                              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/5 disabled:opacity-30 disabled:pointer-events-none transition"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            {(blocks.length > 1 || block.content.trim().length > 0) && (
                              <button
                                type="button"
                                onClick={() => deleteBlock(block.id)}
                                aria-label="Delete text block"
                                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[#FF5A36] hover:bg-[var(--accent-coral-soft)] transition"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <textarea
                          ref={(el) => {
                            textAreaRefs.current[block.id] = el;
                          }}
                          value={block.content}
                          onChange={(e) => {
                            updateTextBlock(block.id, e.target.value);
                            autoSizeElement(e.currentTarget);
                          }}
                          rows={3}
                          placeholder="Jot a lyric, chord progression, BPM, or melody note..."
                          className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                        />
                      </div>
                    );
                  }

                  if (block.type === 'audio') {
                    return (
                      <AudioRecorderBlock
                        key={block.id}
                        block={block}
                        canMoveUp={canMoveUp}
                        canMoveDown={canMoveDown}
                        onMoveUp={() => moveBlock(index, -1)}
                        onMoveDown={() => moveBlock(index, 1)}
                        onDelete={() => deleteBlock(block.id)}
                        onTranscriptChange={updateAudioTranscript}
                      />
                    );
                  }

                  return (
                    <ImageBlockEditor
                      key={block.id}
                      block={block}
                      canMoveUp={canMoveUp}
                      canMoveDown={canMoveDown}
                      onMoveUp={() => moveBlock(index, -1)}
                      onMoveDown={() => moveBlock(index, 1)}
                      onDelete={() => deleteBlock(block.id)}
                    />
                  );
                })}

                {/* Active Voice Recording Block */}
                {isRecordingAudio && (
                  <AudioRecorderBlock
                    ref={activeRecorderRef}
                    autoStart
                    onRecordingComplete={handleRecordingComplete}
                    onRecordingCancel={handleRecordingCancel}
                  />
                )}

                {isCompressingImages && (
                  <div className="flex items-center gap-2 rounded-2xl bg-white/[0.04] border border-white/[0.07] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FFB84D]" />
                    <span>Optimizing image for offline storage...</span>
                  </div>
                )}
              </div>

              {/* Manual Tags Editor */}
              <div className="pt-1 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--accent-coral-soft)] border border-[#FF5A36]/25 text-xs font-medium text-[#FF9B85]"
                    >
                      <span>#{tag}</span>
                      <button
                        type="button"
                        onClick={() => removeTag(tag)}
                        aria-label={`Remove tag ${tag}`}
                        className="hover:text-white transition"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}

                  <div className="inline-flex items-center gap-1 rounded-full bg-white/[0.05] border border-white/[0.08] px-2.5 py-1 focus-within:border-[#FF5A36]/60 transition">
                    <Hash className="h-3 w-3 text-[var(--text-muted)]" />
                    <input
                      type="text"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={handleTagKeyDown}
                      placeholder="Add tag (chorus, riff...)"
                      className="w-36 sm:w-44 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                    />
                    {tagDraft.trim() && (
                      <button
                        type="button"
                        onClick={() => commitTag(tagDraft)}
                        aria-label="Add tag"
                        className="text-[#FFB84D] hover:text-white transition"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Thumb-Reachable Multimodal Action Dock */}
            <div className="shrink-0 border-t border-white/[0.08] bg-[#18181D] px-3 pt-2.5 pb-[calc(env(safe-area-inset-bottom,0px)+12px)]">
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={handleAddTextBlock}
                  className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-2xl bg-white/[0.05] hover:bg-white/[0.09] active:scale-95 text-[var(--text-primary)] transition"
                >
                  <Plus className="h-4 w-4 text-[var(--text-primary)]" />
                  <span className="text-[11px] font-medium leading-none">Lyric / Note</span>
                </button>

                <button
                  type="button"
                  onClick={handleStartVoiceRecording}
                  disabled={isRecordingAudio}
                  className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-2xl active:scale-95 transition ${
                    isRecordingAudio
                      ? 'bg-[#FF5A36]/20 border border-[#FF5A36]/50 text-[#FF8C73]'
                      : 'bg-[var(--accent-coral-soft)] hover:bg-[#FF5A36]/25 text-[#FF8C73]'
                  }`}
                >
                  <Mic className="h-4 w-4 text-[#FF5A36]" />
                  <span className="text-[11px] font-semibold leading-none">
                    {isRecordingAudio ? 'Recording' : 'Record Voice'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-2xl bg-white/[0.05] hover:bg-white/[0.09] active:scale-95 text-[var(--text-primary)] transition"
                >
                  <Camera className="h-4 w-4 text-[#FFB84D]" />
                  <span className="text-[11px] font-medium leading-none">Camera</span>
                </button>

                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-2xl bg-white/[0.05] hover:bg-white/[0.09] active:scale-95 text-[var(--text-primary)] transition"
                >
                  <ImagePlus className="h-4 w-4 text-[#FFB84D]" />
                  <span className="text-[11px] font-medium leading-none">Photos</span>
                </button>
              </div>
            </div>
          </motion.div>
        </div>
        )}
      </AnimatePresence>
    </>
  );
}
