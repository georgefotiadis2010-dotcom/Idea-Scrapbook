import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IdeaBlock, IdeaCard } from '../types/idea';
import {
  SongScrapbookDB,
  buildIdeaCard,
  bulkImportIdeas,
  createIdea,
  db,
  deleteIdea,
  ensurePersistentStorage,
  getAllIdeas,
  getIdeaById,
  getStorageStats,
  normalizeImportedCard,
  normalizeTags,
  resetPersistenceRequestState,
  toDateGroup,
  updateIdea,
} from './database';
import { compressImageFile } from '../utils/image';

describe('toDateGroup', () => {
  it('formats local timestamp as zero-padded YYYY-MM-DD', () => {
    const localDate = new Date(2026, 0, 5, 14, 30, 0); // Jan 5, 2026 local
    expect(toDateGroup(localDate.getTime())).toBe('2026-01-05');
  });

  it('handles end-of-day local timestamps without shifting to next UTC day', () => {
    const lateNight = new Date(2026, 10, 28, 23, 59, 59, 999);
    expect(toDateGroup(lateNight.getTime())).toBe('2026-11-28');
  });
});

describe('SongScrapbookDB schema', () => {
  it('defines ideas table with expected indexes', () => {
    const instance = new SongScrapbookDB();
    expect(instance.name).toBe('SongScrapbookDB');
    expect(instance.ideas).toBeDefined();

    const schema = instance.ideas.schema;
    expect(schema.primKey.name).toBe('id');

    const indexNames = schema.indexes.map((idx) => idx.name);
    expect(indexNames).toEqual(
      expect.arrayContaining([
        'createdAt',
        'updatedAt',
        'dateGroup',
        'locationLabel',
        'tags',
      ]),
    );

    const tagsIndex = schema.indexes.find((idx) => idx.name === 'tags');
    expect(tagsIndex?.multi).toBe(true);
  });
});

describe('normalizeTags & input normalization', () => {
  it('trims, drops blanks, and deduplicates tags preserving order', () => {
    expect(normalizeTags(['  chorus ', '', '  ', 'hook', 'chorus', 'bridge  '])).toEqual([
      'chorus',
      'hook',
      'bridge',
    ]);
    expect(normalizeTags(undefined)).toEqual([]);
  });

  it('buildIdeaCard populates id, timestamps, dateGroup, trimmed fields, and preserves raw Blobs', () => {
    const audioBlob = new Blob(['audio-bytes'], { type: 'audio/mp4' });
    const imageBlob = new Blob(['image-bytes'], { type: 'image/jpeg' });
    const blocks: IdeaBlock[] = [
      { id: 'b1', type: 'text', content: 'capo 3', createdAt: 1000 },
      {
        id: 'b2',
        type: 'audio',
        audioBlob,
        mimeType: 'audio/mp4',
        duration: 12.4,
        transcript: 'midnight train',
        createdAt: 1001,
      },
      {
        id: 'b3',
        type: 'image',
        imageBlob,
        mimeType: 'image/jpeg',
        aspectRatio: 1.5,
        createdAt: 1002,
      },
    ];

    const ts = new Date(2026, 4, 9, 10, 0, 0).getTime();
    const card = buildIdeaCard(
      {
        title: '  Late Night Riff  ',
        locationLabel: '  Essendon  ',
        coords: { lat: -37.75, lng: 144.91 },
        tags: [' acoustic ', 'verse', 'acoustic', '  '],
        blocks,
      },
      ts,
      'fixed-id-1',
    );

    expect(card.id).toBe('fixed-id-1');
    expect(card.title).toBe('Late Night Riff');
    expect(card.locationLabel).toBe('Essendon');
    expect(card.createdAt).toBe(ts);
    expect(card.updatedAt).toBe(ts);
    expect(card.dateGroup).toBe('2026-05-09');
    expect(card.tags).toEqual(['acoustic', 'verse']);
    expect(card.blocks[1].type === 'audio' && card.blocks[1].audioBlob).toBe(audioBlob);
    expect(card.blocks[2].type === 'image' && card.blocks[2].imageBlob).toBe(imageBlob);
  });

  it('normalizeImportedCard preserves existing id/timestamps and fills missing dateGroup', () => {
    const ts = new Date(2026, 2, 15, 8, 0, 0).getTime();
    const raw = {
      id: 'import-1',
      title: '   ',
      createdAt: ts,
      updatedAt: ts + 5000,
      dateGroup: '',
      tags: [' demo ', 'demo'],
      blocks: [],
    } satisfies IdeaCard;

    const normalized = normalizeImportedCard(raw);
    expect(normalized.id).toBe('import-1');
    expect(normalized.title).toBeUndefined();
    expect(normalized.dateGroup).toBe('2026-03-15');
    expect(normalized.tags).toEqual(['demo']);
  });
});

describe('ensurePersistentStorage', () => {
  const originalNavigator = globalThis.navigator;

  beforeEach(() => {
    resetPersistenceRequestState();
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      configurable: true,
      writable: true,
    });
    vi.restoreAllMocks();
  });

  it('calls navigator.storage.persist() once and returns true when granted', async () => {
    const persistMock = vi.fn().mockResolvedValue(true);
    const persistedMock = vi.fn().mockResolvedValue(true);

    Object.defineProperty(globalThis, 'navigator', {
      value: {
        storage: {
          persist: persistMock,
          persisted: persistedMock,
        },
      },
      configurable: true,
      writable: true,
    });

    await expect(ensurePersistentStorage()).resolves.toBe(true);
    await expect(ensurePersistentStorage()).resolves.toBe(true);
    expect(persistMock).toHaveBeenCalledTimes(1);
    expect(persistedMock).toHaveBeenCalledTimes(1);
  });

  it('returns false cleanly when navigator.storage is missing', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: {},
      configurable: true,
      writable: true,
    });

    await expect(ensurePersistentStorage()).resolves.toBe(false);
  });

  it('catches errors from navigator.storage.persist() gracefully', async () => {
    const persistMock = vi.fn().mockRejectedValue(new Error('Storage blocked'));
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        storage: {
          persist: persistMock,
        },
      },
      configurable: true,
      writable: true,
    });

    await expect(ensurePersistentStorage()).resolves.toBe(false);
    expect(persistMock).toHaveBeenCalledTimes(1);
  });
});

describe('CRUD & bulk operations (with mocked Dexie table)', () => {
  const originalNavigator = globalThis.navigator;

  beforeEach(() => {
    resetPersistenceRequestState();
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        storage: {
          persist: vi.fn().mockResolvedValue(true),
          persisted: vi.fn().mockResolvedValue(true),
          estimate: vi.fn().mockResolvedValue({ usage: 2048, quota: 1048576 }),
        },
      },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      configurable: true,
      writable: true,
    });
    vi.restoreAllMocks();
  });

  it('createIdea puts normalized card and requests persistence once', async () => {
    const putSpy = vi.spyOn(db.ideas, 'put').mockResolvedValue('id-1');

    const card = await createIdea({
      title: 'Verse Idea',
      tags: ['folk', ' folk '],
      blocks: [{ id: 't1', type: 'text', content: 'Open D tuning', createdAt: 100 }],
    });

    expect(card.id).toBeTruthy();
    expect(card.tags).toEqual(['folk']);
    expect(putSpy).toHaveBeenCalledWith(card);
  });

  it('updateIdea returns undefined when id does not exist', async () => {
    vi.spyOn(db.ideas, 'get').mockResolvedValue(undefined);
    await expect(updateIdea('missing', { title: 'Updated' })).resolves.toBeUndefined();
  });

  it('updateIdea merges patch, refreshes updatedAt & dateGroup, and normalizes tags', async () => {
    const createdAt = new Date(2026, 6, 4, 12, 0, 0).getTime();
    const existing: IdeaCard = {
      id: 'idea-1',
      title: 'Old',
      createdAt,
      updatedAt: createdAt,
      dateGroup: '2026-07-04',
      tags: ['old'],
      blocks: [],
    };

    vi.spyOn(db.ideas, 'get').mockResolvedValue(existing);
    const putSpy = vi.spyOn(db.ideas, 'put').mockResolvedValue('idea-1');

    const updated = await updateIdea('idea-1', {
      title: '  New Title  ',
      tags: [' indie ', 'indie', 'riff'],
      updatedAt: createdAt + 5000,
    });

    expect(updated).toEqual({
      id: 'idea-1',
      title: 'New Title',
      locationLabel: undefined,
      createdAt,
      updatedAt: createdAt + 5000,
      dateGroup: '2026-07-04',
      tags: ['indie', 'riff'],
      blocks: [],
    });
    expect(putSpy).toHaveBeenCalledWith(updated);
  });

  it('deleteIdea, getIdeaById, and getAllIdeas delegate to Dexie properly', async () => {
    const deleteSpy = vi.spyOn(db.ideas, 'delete').mockResolvedValue(undefined);
    const getSpy = vi.spyOn(db.ideas, 'get').mockResolvedValue(undefined);

    const toArrayMock = vi.fn().mockResolvedValue([]);
    const reverseMock = vi.fn().mockReturnValue({ toArray: toArrayMock });
    const orderBySpy = vi
      .spyOn(db.ideas, 'orderBy')
      .mockReturnValue({ reverse: reverseMock } as unknown as ReturnType<
        typeof db.ideas.orderBy
      >);

    await deleteIdea('id-1');
    await getIdeaById('id-2');
    await getAllIdeas();

    expect(deleteSpy).toHaveBeenCalledWith('id-1');
    expect(getSpy).toHaveBeenCalledWith('id-2');
    expect(orderBySpy).toHaveBeenCalledWith('createdAt');
    expect(reverseMock).toHaveBeenCalledTimes(1);
    expect(toArrayMock).toHaveBeenCalledTimes(1);
  });

  it('bulkImportIdeas handles merge and replace modes', async () => {
    const card: IdeaCard = {
      id: 'c1',
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
      dateGroup: '2023-11-15',
      tags: [' test '],
      blocks: [],
    };

    const bulkPutSpy = vi.spyOn(db.ideas, 'bulkPut').mockResolvedValue('c1');
    const clearSpy = vi.spyOn(db.ideas, 'clear').mockResolvedValue(undefined);
    const txSpy = vi
      .spyOn(db, 'transaction')
      .mockImplementation((async (...args: unknown[]) => {
        const fn = args[args.length - 1] as () => Promise<unknown>;
        return fn();
      }) as typeof db.transaction);

    const merged = await bulkImportIdeas([card], 'merge');
    expect(merged).toBe(1);
    expect(clearSpy).not.toHaveBeenCalled();
    expect(bulkPutSpy).toHaveBeenCalledTimes(1);

    const replaced = await bulkImportIdeas([card], 'replace');
    expect(replaced).toBe(1);
    expect(txSpy).toHaveBeenCalledTimes(1);
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(bulkPutSpy).toHaveBeenCalledTimes(2);
  });

  it('getStorageStats returns count, persisted flag, usageBytes, and quotaBytes', async () => {
    vi.spyOn(db.ideas, 'count').mockResolvedValue(7);

    const stats = await getStorageStats();
    expect(stats).toEqual({
      persisted: true,
      usageBytes: 2048,
      quotaBytes: 1048576,
      count: 7,
    });
  });
});

describe('compressImageFile fallback', () => {
  it('falls back gracefully to original blob when image decoding is unavailable', async () => {
    const rawBlob = new Blob(['not-a-real-image'], { type: 'image/png' });
    const result = await compressImageFile(rawBlob);

    expect(result.blob).toBe(rawBlob);
    expect(result.mimeType).toBe('image/png');
    expect(result.aspectRatio).toBe(1);
  });
});
