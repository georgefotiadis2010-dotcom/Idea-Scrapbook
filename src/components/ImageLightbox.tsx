import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { TACTILE_SPRING, useTactileFeedback } from '../hooks/useTactileFeedback';
import type { ImageBlock } from '../types/idea';

interface ImageLightboxProps {
  images: ImageBlock[];
  initialIndex: number;
  isOpen: boolean;
  onClose: () => void;
}

export function ImageLightbox({
  images,
  initialIndex,
  isOpen,
  onClose,
}: ImageLightboxProps) {
  const { playClick, playTick } = useTactileFeedback();
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [objectUrls, setObjectUrls] = useState<string[]>([]);

  useEffect(() => {
    setActiveIndex(
      Math.max(0, Math.min(initialIndex, Math.max(0, images.length - 1)))
    );
  }, [initialIndex, images.length, isOpen]);

  useEffect(() => {
    if (!isOpen || images.length === 0) {
      setObjectUrls([]);
      return;
    }

    const urls = images.map((img) => URL.createObjectURL(img.imageBlob));
    setObjectUrls(urls);

    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [isOpen, images]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        playClick();
        onClose();
      } else if (e.key === 'ArrowLeft' && images.length > 1) {
        playClick();
        setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
      } else if (e.key === 'ArrowRight' && images.length > 1) {
        playClick();
        setActiveIndex((prev) => (prev + 1) % images.length);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, images.length, onClose, playClick]);

  const currentUrl = objectUrls[activeIndex];
  const hasMultiple = images.length > 1;

  const handleClose = () => {
    playClick();
    onClose();
  };

  const handlePrev = () => {
    playClick();
    setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const handleNext = () => {
    playClick();
    setActiveIndex((prev) => (prev + 1) % images.length);
  };

  return (
    <AnimatePresence>
      {isOpen && images.length > 0 && (
        <motion.div
          key="image-lightbox"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={handleClose}
          role="dialog"
          aria-modal="true"
          aria-label="Photo preview"
          className="fixed inset-0 z-50 bg-black/95 backdrop-blur-xl flex flex-col justify-between p-safe"
        >
          {/* Minimal Editorial Top Bar */}
          <div className="flex items-center justify-between px-4 pt-3 pb-2 z-10">
            <div className="min-w-[56px]">
              {hasMultiple && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white/[0.08] border border-white/10 text-[11px] font-mono tabular-nums text-white/85">
                  {activeIndex + 1} / {images.length}
                </span>
              )}
            </div>

            <motion.button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleClose();
              }}
              whileTap={{ scale: 0.9 }}
              transition={TACTILE_SPRING}
              aria-label="Close photo preview"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </motion.button>
          </div>

          {/* Full-Bleed Editorial Center Image */}
          <div className="relative flex-1 flex items-center justify-center px-2 sm:px-6 py-2 overflow-hidden">
            {hasMultiple && (
              <motion.button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handlePrev();
                }}
                whileTap={{ scale: 0.9 }}
                transition={TACTILE_SPRING}
                aria-label="Previous photo"
                className="absolute left-3 z-10 w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 border border-white/15 flex items-center justify-center text-white cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </motion.button>
            )}

            {currentUrl && (
              <motion.img
                key={images[activeIndex]?.id ?? activeIndex}
                src={currentUrl}
                alt="Idea photo attachment"
                initial={{ scale: 0.93, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.93, opacity: 0 }}
                transition={TACTILE_SPRING}
                drag="y"
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={0.35}
                onDragEnd={(_, info) => {
                  if (Math.abs(info.offset.y) > 90 || Math.abs(info.velocity.y) > 450) {
                    handleClose();
                  }
                }}
                onClick={(e) => e.stopPropagation()}
                className="max-h-[84dvh] max-w-full w-auto h-auto object-contain rounded-xl select-none cursor-grab active:cursor-grabbing"
              />
            )}

            {hasMultiple && (
              <motion.button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleNext();
                }}
                whileTap={{ scale: 0.9 }}
                transition={TACTILE_SPRING}
                aria-label="Next photo"
                className="absolute right-3 z-10 w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 border border-white/15 flex items-center justify-center text-white cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </motion.button>
            )}
          </div>

          {/* Bottom Dots Indicator */}
          <div className="h-10 flex items-center justify-center gap-2 pb-2">
            {hasMultiple &&
              images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    playTick();
                    setActiveIndex(idx);
                  }}
                  aria-label={`View photo ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === activeIndex ? 'w-6' : 'w-1.5 bg-white/30'
                  }`}
                  style={
                    idx === activeIndex
                      ? { backgroundColor: 'var(--accent-primary, var(--accent-coral, #E8A838))' }
                      : undefined
                  }
                />
              ))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default ImageLightbox;
