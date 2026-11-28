import JSZip from 'jszip';
import { bulkImportIdeas, getAllIdeas } from '../db/database';
import type {
  AudioBlock,
  GeoCoords,
  IdeaBlock,
  IdeaCard,
  ImageBlock,
  TextBlock,
} from '../types/idea';

interface SerializedTextBlock {
  id: string;
  type: 'text';
  content: string;
  createdAt: number;
}

interface SerializedAudioBlock {
  id: string;
  type: 'audio';
  mediaPath: string;
  mimeType: string;
  duration: number;
  transcript: string;
  waveform?: number[];
  createdAt: number;
}

interface SerializedImageBlock {
  id: string;
  type: 'image';
  mediaPath: string;
  mimeType: string;
  aspectRatio: number;
  createdAt: number;
}

type SerializedIdeaBlock =
  | SerializedTextBlock
  | SerializedAudioBlock
  | SerializedImageBlock;

interface SerializedIdeaCard {
  id: string;
  title?: string;
  createdAt: number;
  updatedAt: number;
  locationLabel?: string;
  coords?: GeoCoords;
  dateGroup: string;
  tags: string[];
  blocks: SerializedIdeaBlock[];
}

interface BackupMetadata {
  version: number;
  exportedAt: string;
  cards: SerializedIdeaCard[];
}

const MIME_TO_EXT: Record<string, string> = {
  'audio/mp4': 'm4a',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

function getExtensionForMime(mimeType: string, fallback: string): string {
  const baseMime = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (MIME_TO_EXT[baseMime]) {
    return MIME_TO_EXT[baseMime];
  }
  const subtype = baseMime.split('/')[1]?.replace(/[^a-z0-9]/g, '');
  return subtype || fallback;
}

function getLocalDateStamp(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidCoords(value: unknown): value is GeoCoords {
  return (
    isRecord(value) &&
    typeof value.lat === 'number' &&
    Number.isFinite(value.lat) &&
    typeof value.lng === 'number' &&
    Number.isFinite(value.lng)
  );
}

/**
 * Exports all IdeaCards and their attached audio/image Blobs into a compressed .zip archive.
 */
export async function exportBackupZip(
  onProgress?: (pct: number) => void
): Promise<{ blob: Blob; filename: string; cardCount: number }> {
  onProgress?.(0);

  const cards = await getAllIdeas();
  const zip = new JSZip();
  const mediaFolder = zip.folder('media');
  if (!mediaFolder) {
    throw new Error('Unable to create media folder inside backup archive.');
  }

  const totalCards = Math.max(cards.length, 1);
  const serializedCards: SerializedIdeaCard[] = [];

  for (let i = 0; i < cards.length; i += 1) {
    const card = cards[i];
    const serializedBlocks: SerializedIdeaBlock[] = [];

    for (const block of card.blocks) {
      if (block.type === 'text') {
        serializedBlocks.push({
          id: block.id,
          type: 'text',
          content: block.content,
          createdAt: block.createdAt,
        });
      } else if (block.type === 'audio') {
        const ext = getExtensionForMime(block.mimeType || 'audio/webm', 'webm');
        const mediaFilename = `${block.id}.${ext}`;
        const mediaPath = `media/${mediaFilename}`;
        mediaFolder.file(mediaFilename, block.audioBlob);

        serializedBlocks.push({
          id: block.id,
          type: 'audio',
          mediaPath,
          mimeType: block.mimeType,
          duration: block.duration,
          transcript: block.transcript,
          ...(block.waveform ? { waveform: block.waveform } : {}),
          createdAt: block.createdAt,
        });
      } else if (block.type === 'image') {
        const ext = getExtensionForMime(block.mimeType || 'image/jpeg', 'jpg');
        const mediaFilename = `${block.id}.${ext}`;
        const mediaPath = `media/${mediaFilename}`;
        mediaFolder.file(mediaFilename, block.imageBlob);

        serializedBlocks.push({
          id: block.id,
          type: 'image',
          mediaPath,
          mimeType: block.mimeType,
          aspectRatio: block.aspectRatio,
          createdAt: block.createdAt,
        });
      }
    }

    serializedCards.push({
      id: card.id,
      ...(card.title !== undefined ? { title: card.title } : {}),
      createdAt: card.createdAt,
      updatedAt: card.updatedAt,
      ...(card.locationLabel !== undefined
        ? { locationLabel: card.locationLabel }
        : {}),
      ...(card.coords !== undefined ? { coords: card.coords } : {}),
      dateGroup: card.dateGroup,
      tags: card.tags,
      blocks: serializedBlocks,
    });

    onProgress?.(Math.round(((i + 1) / totalCards) * 25));
  }

  const metadata: BackupMetadata = {
    version: 1,
    exportedAt: new Date().toISOString(),
    cards: serializedCards,
  };

  zip.file('metadata.json', JSON.stringify(metadata, null, 2));
  onProgress?.(30);

  const blob = await zip.generateAsync(
    { type: 'blob', compression: 'DEFLATE' },
    (meta) => {
      const scaled = Math.min(100, Math.round(30 + meta.percent * 0.7));
      onProgress?.(scaled);
    }
  );

  onProgress?.(100);

  return {
    blob,
    filename: `song-ideas-backup-${getLocalDateStamp()}.zip`,
    cardCount: cards.length,
  };
}

/**
 * Restores IdeaCards and media Blobs from a previously exported .zip archive.
 */
export async function restoreBackupZip(
  file: File,
  mode: 'merge' | 'replace' = 'merge'
): Promise<{ restoredCount: number }> {
  const zip = await JSZip.loadAsync(file);
  const metadataEntry = zip.file('metadata.json');
  if (!metadataEntry) {
    throw new Error('Invalid backup archive: missing metadata.json.');
  }

  let parsed: unknown;
  try {
    const rawJson = await metadataEntry.async('string');
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid backup archive: malformed metadata.json.');
  }

  if (
    !isRecord(parsed) ||
    parsed.version !== 1 ||
    !Array.isArray(parsed.cards)
  ) {
    throw new Error('Unsupported or corrupted backup metadata format.');
  }

  const rehydratedCards: IdeaCard[] = [];

  for (const rawCard of parsed.cards) {
    if (!isRecord(rawCard)) {
      throw new Error('Invalid card entry in backup metadata.');
    }
    if (
      typeof rawCard.id !== 'string' ||
      rawCard.id.length === 0 ||
      typeof rawCard.createdAt !== 'number' ||
      !Number.isFinite(rawCard.createdAt) ||
      typeof rawCard.updatedAt !== 'number' ||
      !Number.isFinite(rawCard.updatedAt) ||
      typeof rawCard.dateGroup !== 'string' ||
      !Array.isArray(rawCard.tags) ||
      !Array.isArray(rawCard.blocks)
    ) {
      throw new Error('Invalid card structure in backup metadata.');
    }

    const tags = rawCard.tags.filter(
      (tag): tag is string => typeof tag === 'string'
    );

    const blocks: IdeaBlock[] = [];
    for (const rawBlock of rawCard.blocks) {
      if (
        !isRecord(rawBlock) ||
        typeof rawBlock.id !== 'string' ||
        rawBlock.id.length === 0 ||
        typeof rawBlock.type !== 'string' ||
        typeof rawBlock.createdAt !== 'number' ||
        !Number.isFinite(rawBlock.createdAt)
      ) {
        throw new Error(`Invalid block structure on card ${rawCard.id}.`);
      }

      if (rawBlock.type === 'text') {
        if (typeof rawBlock.content !== 'string') {
          throw new Error(`Invalid text block on card ${rawCard.id}.`);
        }
        const textBlock: TextBlock = {
          id: rawBlock.id,
          type: 'text',
          content: rawBlock.content,
          createdAt: rawBlock.createdAt,
        };
        blocks.push(textBlock);
      } else if (rawBlock.type === 'audio') {
        if (
          typeof rawBlock.mediaPath !== 'string' ||
          typeof rawBlock.mimeType !== 'string' ||
          typeof rawBlock.duration !== 'number' ||
          typeof rawBlock.transcript !== 'string'
        ) {
          throw new Error(`Invalid audio block metadata on card ${rawCard.id}.`);
        }
        const cleanPath = rawBlock.mediaPath.replace(/^\.\//, '');
        const mediaEntry = zip.file(cleanPath);
        if (!mediaEntry) {
          throw new Error(`Missing audio media file: ${rawBlock.mediaPath}`);
        }
        const arrayBuffer = await mediaEntry.async('arraybuffer');
        const audioBlob = new Blob([arrayBuffer], { type: rawBlock.mimeType });

        const waveform = Array.isArray(rawBlock.waveform)
          ? rawBlock.waveform.filter(
              (n): n is number => typeof n === 'number' && Number.isFinite(n)
            )
          : undefined;

        const audioBlock: AudioBlock = {
          id: rawBlock.id,
          type: 'audio',
          audioBlob,
          mimeType: rawBlock.mimeType,
          duration: rawBlock.duration,
          transcript: rawBlock.transcript,
          ...(waveform ? { waveform } : {}),
          createdAt: rawBlock.createdAt,
        };
        blocks.push(audioBlock);
      } else if (rawBlock.type === 'image') {
        if (
          typeof rawBlock.mediaPath !== 'string' ||
          typeof rawBlock.mimeType !== 'string' ||
          typeof rawBlock.aspectRatio !== 'number'
        ) {
          throw new Error(`Invalid image block metadata on card ${rawCard.id}.`);
        }
        const cleanPath = rawBlock.mediaPath.replace(/^\.\//, '');
        const mediaEntry = zip.file(cleanPath);
        if (!mediaEntry) {
          throw new Error(`Missing image media file: ${rawBlock.mediaPath}`);
        }
        const arrayBuffer = await mediaEntry.async('arraybuffer');
        const imageBlob = new Blob([arrayBuffer], { type: rawBlock.mimeType });

        const imageBlock: ImageBlock = {
          id: rawBlock.id,
          type: 'image',
          imageBlob,
          mimeType: rawBlock.mimeType,
          aspectRatio: rawBlock.aspectRatio,
          createdAt: rawBlock.createdAt,
        };
        blocks.push(imageBlock);
      } else {
        throw new Error(`Unsupported block type "${rawBlock.type}" in backup.`);
      }
    }

    const card: IdeaCard = {
      id: rawCard.id,
      ...(typeof rawCard.title === 'string' ? { title: rawCard.title } : {}),
      createdAt: rawCard.createdAt,
      updatedAt: rawCard.updatedAt,
      ...(typeof rawCard.locationLabel === 'string'
        ? { locationLabel: rawCard.locationLabel }
        : {}),
      ...(isValidCoords(rawCard.coords) ? { coords: rawCard.coords } : {}),
      dateGroup: rawCard.dateGroup,
      tags,
      blocks,
    };

    rehydratedCards.push(card);
  }

  const restoredCount = await bulkImportIdeas(rehydratedCards, mode);
  return { restoredCount };
}
