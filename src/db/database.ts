import Dexie, { type Table } from 'dexie';
import type { GeoCoords, IdeaBlock, IdeaCard } from '../types/idea';

export class SongScrapbookDB extends Dexie {
  ideas!: Table<IdeaCard, string>;

  constructor() {
    super('SongScrapbookDB');
    this.version(1).stores({
      ideas: 'id, createdAt, updatedAt, dateGroup, locationLabel, *tags',
    });
  }
}

export const db = new SongScrapbookDB();

export interface CreateIdeaInput {
  title?: string;
  locationLabel?: string;
  coords?: GeoCoords;
  tags?: string[];
  blocks: IdeaBlock[];
  createdAt?: number;
}

export interface StorageStats {
  persisted: boolean;
  usageBytes: number | null;
  quotaBytes: number | null;
  count: number;
}

let persistenceRequested = false;

/**
 * Resets the internal persistence-request guard (intended for unit tests).
 */
export function resetPersistenceRequestState(): void {
  persistenceRequested = false;
}

/**
 * Formats a epoch timestamp (ms) into a local `YYYY-MM-DD` date group key.
 */
export function toDateGroup(ts: number): string {
  const date = new Date(ts);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Trims, drops empty entries, and deduplicates tags while preserving order.
 */
export function normalizeTags(tags?: string[]): string[] {
  if (!tags || tags.length === 0) {
    return [];
  }

  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const rawTag of tags) {
    const trimmed = rawTag.trim();
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      normalized.push(trimmed);
    }
  }

  return normalized;
}

function generateIdeaId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Builds a normalized IdeaCard from creation input without touching IndexedDB.
 */
export function buildIdeaCard(
  input: CreateIdeaInput,
  now = Date.now(),
  id = generateIdeaId(),
): IdeaCard {
  const createdAt = input.createdAt ?? now;
  const title = input.title?.trim() || undefined;
  const locationLabel = input.locationLabel?.trim() || undefined;

  return {
    id,
    title,
    createdAt,
    updatedAt: createdAt,
    locationLabel,
    coords: input.coords,
    dateGroup: toDateGroup(createdAt),
    tags: normalizeTags(input.tags),
    blocks: Array.isArray(input.blocks) ? input.blocks : [],
  };
}

/**
 * Normalizes an imported IdeaCard before bulk storage, preserving IDs, timestamps, and raw Blobs.
 */
export function normalizeImportedCard(card: IdeaCard): IdeaCard {
  const createdAt = typeof card.createdAt === 'number' ? card.createdAt : Date.now();
  const updatedAt = typeof card.updatedAt === 'number' ? card.updatedAt : createdAt;

  return {
    ...card,
    id: card.id || generateIdeaId(),
    title: card.title?.trim() || undefined,
    locationLabel: card.locationLabel?.trim() || undefined,
    createdAt,
    updatedAt,
    dateGroup: card.dateGroup || toDateGroup(createdAt),
    tags: normalizeTags(card.tags),
    blocks: Array.isArray(card.blocks) ? card.blocks : [],
  };
}

/**
 * Requests persistent browser storage once so iOS/mobile browsers do not evict IndexedDB data.
 */
export async function ensurePersistentStorage(): Promise<boolean> {
  if (persistenceRequested) {
    try {
      if (typeof navigator !== 'undefined' && navigator.storage?.persisted) {
        return await navigator.storage.persisted();
      }
    } catch {
      return false;
    }
    return false;
  }

  persistenceRequested = true;

  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
      return false;
    }
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function createIdea(input: CreateIdeaInput): Promise<IdeaCard> {
  const card = buildIdeaCard(input);
  await db.ideas.put(card);
  await ensurePersistentStorage();
  return card;
}

export async function updateIdea(
  id: string,
  patch: Partial<Omit<IdeaCard, 'id' | 'createdAt'>>,
): Promise<IdeaCard | undefined> {
  const existing = await db.ideas.get(id);
  if (!existing) {
    return undefined;
  }

  const updatedAt = patch.updatedAt ?? Date.now();
  const updated: IdeaCard = {
    ...existing,
    ...patch,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt,
    title:
      patch.title !== undefined ? patch.title.trim() || undefined : existing.title,
    locationLabel:
      patch.locationLabel !== undefined
        ? patch.locationLabel.trim() || undefined
        : existing.locationLabel,
    tags: patch.tags !== undefined ? normalizeTags(patch.tags) : existing.tags,
    dateGroup: patch.dateGroup ?? toDateGroup(existing.createdAt),
  };

  await db.ideas.put(updated);
  await ensurePersistentStorage();
  return updated;
}

export async function deleteIdea(id: string): Promise<void> {
  await db.ideas.delete(id);
}

export async function getAllIdeas(): Promise<IdeaCard[]> {
  return db.ideas.orderBy('createdAt').reverse().toArray();
}

export async function getIdeaById(id: string): Promise<IdeaCard | undefined> {
  return db.ideas.get(id);
}

export async function bulkImportIdeas(
  cards: IdeaCard[],
  mode: 'merge' | 'replace' = 'merge',
): Promise<number> {
  const normalized = cards.map(normalizeImportedCard);

  if (mode === 'replace') {
    await db.transaction('rw', db.ideas, async () => {
      await db.ideas.clear();
      if (normalized.length > 0) {
        await db.ideas.bulkPut(normalized);
      }
    });
  } else if (normalized.length > 0) {
    await db.ideas.bulkPut(normalized);
  }

  if (normalized.length > 0) {
    await ensurePersistentStorage();
  }

  return normalized.length;
}

export async function getStorageStats(): Promise<StorageStats> {
  const count = await db.ideas.count();
  let persisted = false;
  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (navigator.storage.persisted) {
        persisted = await navigator.storage.persisted();
      }
    } catch {
      persisted = false;
    }

    try {
      if (navigator.storage.estimate) {
        const estimate = await navigator.storage.estimate();
        usageBytes = typeof estimate.usage === 'number' ? estimate.usage : null;
        quotaBytes = typeof estimate.quota === 'number' ? estimate.quota : null;
      }
    } catch {
      usageBytes = null;
      quotaBytes = null;
    }
  }

  return {
    persisted,
    usageBytes,
    quotaBytes,
    count,
  };
}
