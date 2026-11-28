import { describe, expect, it } from 'vitest';
import type { IdeaBlock, IdeaCard, SearchFilterState } from '../types/idea';
import { formatDateGroup } from './geo';
import {
  extractFacetCounts,
  groupIdeaResults,
  searchAndFilterIdeas,
} from './search';

const baseFilter: SearchFilterState = {
  query: '',
  mediaFilter: 'all',
  selectedTags: [],
  selectedLocations: [],
  groupBy: 'timeline',
};

function makeCard(
  id: string,
  overrides: Partial<IdeaCard> & { blocks?: IdeaBlock[] } = {}
): IdeaCard {
  const createdAt = overrides.createdAt ?? Date.now();
  return {
    id,
    title: overrides.title,
    createdAt,
    updatedAt: overrides.updatedAt ?? createdAt,
    locationLabel: overrides.locationLabel,
    coords: overrides.coords,
    dateGroup: overrides.dateGroup ?? formatDateGroup(createdAt),
    tags: overrides.tags ?? [],
    blocks: overrides.blocks ?? [],
  };
}

function textBlock(id: string, content: string, createdAt = 1000): IdeaBlock {
  return { id, type: 'text', content, createdAt };
}

function audioBlock(
  id: string,
  transcript: string,
  createdAt = 1000
): IdeaBlock {
  return {
    id,
    type: 'audio',
    audioBlob: new Blob(['audio'], { type: 'audio/webm' }),
    mimeType: 'audio/webm',
    duration: 12,
    transcript,
    createdAt,
  };
}

function imageBlock(id: string, createdAt = 1000): IdeaBlock {
  return {
    id,
    type: 'image',
    imageBlob: new Blob(['img'], { type: 'image/jpeg' }),
    mimeType: 'image/jpeg',
    aspectRatio: 1.33,
    createdAt,
  };
}

describe('searchAndFilterIdeas', () => {
  const cards: IdeaCard[] = [
    makeCard('card-1', {
      title: 'Midnight Tram',
      createdAt: 1000,
      locationLabel: 'Essendon',
      tags: ['chorus', 'melody'],
      blocks: [
        textBlock(
          'b1',
          'Waiting by the station light watching every silhouette drift past the midnight tram.'
        ),
      ],
    }),
    makeCard('card-2', {
      title: 'Open D Riff',
      createdAt: 3000,
      locationLabel: 'Brunswick',
      tags: ['riff', 'acoustic'],
      blocks: [
        audioBlock(
          'b2',
          'Acoustic fingerpicking bridge idea in open D tuning with Capo 2'
        ),
      ],
    }),
    makeCard('card-3', {
      title: 'Studio Whiteboard',
      createdAt: 2000,
      locationLabel: 'Essendon',
      tags: ['chorus'],
      blocks: [textBlock('b3', '   '), imageBlock('b4')],
    }),
  ];

  it('preserves chronological descending order when query is empty', () => {
    const results = searchAndFilterIdeas(cards, baseFilter);
    expect(results.map((r) => r.card.id)).toEqual([
      'card-2',
      'card-3',
      'card-1',
    ]);
  });

  it('matches misspelled lyrics anywhere in long text (ignoreLocation: true, threshold: 0.4)', () => {
    const results = searchAndFilterIdeas(cards, {
      ...baseFilter,
      query: 'silhoutte',
    });
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0].card.id).toBe('card-1');
    expect(results[0].matches).toBeDefined();
    expect(results[0].score).toBeTypeOf('number');
  });

  it('matches misspelled words inside audio voice-note transcripts', () => {
    const results = searchAndFilterIdeas(cards, {
      ...baseFilter,
      query: 'fingerpiking',
    });
    expect(results).toHaveLength(1);
    expect(results[0].card.id).toBe('card-2');
  });

  it('filters cleanly by mediaFilter', () => {
    expect(
      searchAndFilterIdeas(cards, { ...baseFilter, mediaFilter: 'audio' }).map(
        (r) => r.card.id
      )
    ).toEqual(['card-2']);

    expect(
      searchAndFilterIdeas(cards, { ...baseFilter, mediaFilter: 'photos' }).map(
        (r) => r.card.id
      )
    ).toEqual(['card-3']);

    // Whitespace-only text block on card-3 should not match 'text' filter
    expect(
      searchAndFilterIdeas(cards, { ...baseFilter, mediaFilter: 'text' }).map(
        (r) => r.card.id
      )
    ).toEqual(['card-1']);
  });

  it('filters by selectedTags and selectedLocations together', () => {
    expect(
      searchAndFilterIdeas(cards, {
        ...baseFilter,
        selectedTags: ['chorus', 'melody'],
      }).map((r) => r.card.id)
    ).toEqual(['card-1']);

    expect(
      searchAndFilterIdeas(cards, {
        ...baseFilter,
        selectedTags: ['chorus'],
        selectedLocations: ['Essendon'],
      }).map((r) => r.card.id)
    ).toEqual(['card-3', 'card-1']);
  });

  it('searches 200 cards in under 50ms', () => {
    const bulkCards: IdeaCard[] = Array.from({ length: 200 }, (_, i) =>
      makeCard(`bulk-${i}`, {
        title: `Song Sketch ${i}`,
        createdAt: 1_700_000_000_000 + i * 1000,
        locationLabel: i % 2 === 0 ? 'Essendon' : 'Fitzroy',
        tags: i % 3 === 0 ? ['chorus', 'synth'] : ['verse'],
        blocks: [
          textBlock(
            `tb-${i}`,
            `Line ${i} drifting through neon streetlights and broken chords in late November.`
          ),
          audioBlock(
            `ab-${i}`,
            `Hummed melody take ${i} with warm tape saturation and harmonies.`
          ),
        ],
      })
    );

    const start = performance.now();
    const results = searchAndFilterIdeas(bulkCards, {
      ...baseFilter,
      query: 'strretlights',
    });
    const elapsedMs = performance.now() - start;

    expect(results.length).toBeGreaterThan(0);
    expect(elapsedMs).toBeLessThan(50);
  });
});

describe('groupIdeaResults & extractFacetCounts', () => {
  const now = Date.now();
  const todayGroup = formatDateGroup(now);
  const yesterdayGroup = formatDateGroup(now - 24 * 60 * 60 * 1000);

  const sampleCards: IdeaCard[] = [
    makeCard('a', {
      createdAt: now,
      dateGroup: todayGroup,
      locationLabel: 'Essendon',
      tags: ['chorus', 'guitar'],
    }),
    makeCard('b', {
      createdAt: now - 1000,
      dateGroup: todayGroup,
      locationLabel: undefined,
      tags: [],
    }),
    makeCard('c', {
      createdAt: now - 24 * 60 * 60 * 1000,
      dateGroup: yesterdayGroup,
      locationLabel: 'Essendon',
      tags: ['chorus', 'chorus'], // duplicate to verify dedupe
    }),
    makeCard('d', {
      createdAt: now - 24 * 60 * 60 * 1000 - 1000,
      dateGroup: yesterdayGroup,
      locationLabel: 'Soho',
      tags: ['verse'],
    }),
  ];

  it('groups by timeline newest first with human labels', () => {
    const results = searchAndFilterIdeas(sampleCards, baseFilter);
    const groups = groupIdeaResults(results, 'timeline');
    expect(groups.map((g) => g.label)).toEqual(['Today', 'Yesterday']);
    expect(groups[0].items.map((i) => i.card.id)).toEqual(['a', 'b']);
  });

  it('groups by places with No Location last', () => {
    const results = searchAndFilterIdeas(sampleCards, baseFilter);
    const groups = groupIdeaResults(results, 'places');
    expect(groups.map((g) => g.key)).toEqual([
      'Essendon',
      'Soho',
      'No Location',
    ]);
    expect(groups[0].items).toHaveLength(2);
  });

  it('groups by tags with Untagged last', () => {
    const results = searchAndFilterIdeas(sampleCards, baseFilter);
    const groups = groupIdeaResults(results, 'tags');
    expect(groups[groups.length - 1].key).toBe('Untagged');
    const chorusGroup = groups.find((g) => g.key === 'chorus');
    expect(chorusGroup?.items.map((i) => i.card.id)).toEqual(['a', 'c']);
  });

  it('extracts sorted facet counts without double-counting tags on one card', () => {
    const facets = extractFacetCounts(sampleCards);
    expect(facets.tags).toEqual([
      { tag: 'chorus', count: 2 },
      { tag: 'guitar', count: 1 },
      { tag: 'verse', count: 1 },
    ]);
    expect(facets.locations).toEqual([
      { location: 'Essendon', count: 2 },
      { location: 'Soho', count: 1 },
    ]);
  });
});
