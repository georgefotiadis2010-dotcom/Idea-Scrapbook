export interface CompressedImageResult {
  blob: Blob;
  mimeType: string;
  aspectRatio: number;
}

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

function loadImageWithElement(file: Blob): Promise<DecodedImage> {
  return new Promise((resolve, reject) => {
    if (
      typeof Image === 'undefined' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      reject(new Error('Image element fallback unavailable'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      resolve({
        source: img,
        width,
        height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode image via Image element'));
    };

    img.src = objectUrl;
  });
}

async function decodeImage(file: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => {
          if (typeof bitmap.close === 'function') {
            bitmap.close();
          }
        },
      };
    } catch {
      // Fall back to Image + ObjectURL when createImageBitmap rejects.
    }
  }

  return loadImageWithElement(file);
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Compresses and downscales an image Blob/File client-side using Canvas.
 * Falls back gracefully to the original Blob if canvas or image decoding is unavailable.
 */
export async function compressImageFile(
  file: File | Blob,
  maxDimension = 1600,
  quality = 0.82,
): Promise<CompressedImageResult> {
  const fallbackMime = file.type || 'image/jpeg';

  let decoded: DecodedImage;
  try {
    decoded = await decodeImage(file);
  } catch {
    return {
      blob: file,
      mimeType: fallbackMime,
      aspectRatio: 1,
    };
  }

  try {
    const { source, width, height } = decoded;
    if (width <= 0 || height <= 0) {
      return {
        blob: file,
        mimeType: fallbackMime,
        aspectRatio: 1,
      };
    }

    const aspectRatio = width / height;

    if (typeof document === 'undefined') {
      return {
        blob: file,
        mimeType: fallbackMime,
        aspectRatio,
      };
    }

    const longestSide = Math.max(width, height);
    const scale = longestSide > maxDimension ? maxDimension / longestSide : 1;
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        blob: file,
        mimeType: fallbackMime,
        aspectRatio,
      };
    }

    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

    const outputMime = 'image/jpeg';
    const compressed = await canvasToBlob(canvas, outputMime, quality);

    if (!compressed || compressed.size === 0) {
      return {
        blob: file,
        mimeType: fallbackMime,
        aspectRatio,
      };
    }

    if (scale === 1 && fallbackMime === outputMime && compressed.size >= file.size) {
      return {
        blob: file,
        mimeType: fallbackMime,
        aspectRatio,
      };
    }

    return {
      blob: compressed,
      mimeType: compressed.type || outputMime,
      aspectRatio,
    };
  } finally {
    decoded.cleanup();
  }
}
