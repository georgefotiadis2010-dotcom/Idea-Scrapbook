import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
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
        onClose();
      } else if (e.key === 'ArrowLeft' && images.length > 1) {
        setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
      } else if (e.key === 'ArrowRight' && images.length > 1) {
        setActiveIndex((prev) => (prev + 1) % images.length);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, images.length, onClose]);

  const currentUrl = objectUrls[activeIndex];
  const hasMultiple = images.length > 1;

  return (
    <AnimatePresence>
      {isOpen && images.length > 0 && (
        <motion.div
          key="image-lightbox"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Photo preview"
          className="fixed inset-0 z-50 bg-black/92 backdrop-blur-md flex flex-col justify-between p-safe"
        >
          {/* Top bar */}
          <div className="flex items-center justify-between px-4 pt-3 pb-2 z-10">
            <div className="min-w-[56px]">
              {hasMultiple && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white/10 border border-white/10 text-xs font-mono tabular-nums text-ink">
                  {activeIndex + 1} / {images.length}
                </span>
              )}
            </div>

            <motion.button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              whileTap={{ scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              aria-label="Close photo preview"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/15 border border-white/12 flex items-center justify-center text-ink cursor-pointer"
            >
              <X className="w-5 h-5" />
            </motion.button>
          </div>

          {/* Center image */}
          <div className="relative flex-1 flex items-center justify-center px-4 py-2 overflow-hidden">
            {hasMultiple && (
              <motion.button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
                }}
                whileTap={{ scale: 0.9 }}
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                aria-label="Previous photo"
                className="absolute left-3 z-10 w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 border border-white/15 flex items-center justify-center text-ink cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </motion.button>
            )}

            {currentUrl && (
              <motion.img
                key={images[activeIndex]?.id ?? activeIndex}
                src={currentUrl}
                alt="Idea photo attachment"
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.94, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                onClick={(e) => e.stopPropagation()}
                className="max-h-[82dvh] max-w-full w-auto h-auto object-contain rounded-2xl shadow-2xl border border-white/10 select-none"
              />
            )}

            {hasMultiple && (
              <motion.button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveIndex((prev) => (prev + 1) % images.length);
                }}
                whileTap={{ scale: 0.9 }}
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                aria-label="Next photo"
                className="absolute right-3 z-10 w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 border border-white/15 flex items-center justify-center text-ink cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </motion.button>
            )}
          </div>

          {/* Bottom dots indicator */}
          <div className="h-10 flex items-center justify-center gap-1.5 pb-2">
            {hasMultiple &&
              images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveIndex(idx);
                  }}
                  aria-label={`View photo ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === activeIndex ? 'w-5 bg-coral' : 'w-1.5 bg-white/30'
                  }`}
                />
              ))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default ImageLightbox;
