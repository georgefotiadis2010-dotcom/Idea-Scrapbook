import Fuse, { type FuseResultMatch } from 'fuse.js';
import type {
  AudioBlock,
  GroupByMode,
  IdeaCard,
  MediaFilter,
  SearchFilterState,
  TextBlock,
} from '../types/idea';
import { formatDateBucketLabel, formatDateGroup } from './geo';

export interface SearchResultItem {
  card: IdeaCard;
  matches?: readonly FuseResultMatch[];
  score?: number;
}

export interface IdeaGroup {
  key: string;
  label: string;
  items: SearchResultItem[];
}

interface SearchableIdeaDocument {
  card: IdeaCard;
  title: string;
  textContent: string;
  transcripts: string;
  tags: string[];
  locationLabel: string;
}

const FUSE_OPTIONS = {
  threshold: 0.4,
  ignoreLocation: true,
  includeMatches: true,
  includeScore: true,
  minMatchCharLength: 2,
  keys: [
    { name: 'title', weight: 2 },
    { name: 'textContent', weight: 1.5 },
    { name: 'transcripts', weight: 1.5 },
    { name: 'tags', weight: 1.2 },
    { name: 'locationLabel', weight: 1 },
  ],
};

function matchesMediaFilter(card: IdeaCard, mediaFilter: MediaFilter): boolean {
  switch (mediaFilter) {
    case 'all':
      return true;
    case 'audio':
      return card.blocks.some((block) => block.type === 'audio');
    case 'photos':
      return card.blocks.some((block) => block.type === 'image');
    case 'text':
      return card.blocks.some(
        (block) => block.type === 'text' && block.content.trim().length > 0
      );
  }
}

function matchesSelectedTags(card: IdeaCard, selectedTags: string[]): boolean {
  if (selectedTags.length === 0) {
    return true;
  }
  const cardTagsLower = new Set(card.tags.map((tag) => tag.toLowerCase()));
  return selectedTags.every((selected) =>
    cardTagsLower.has(selected.toLowerCase())
  );
}

function matchesSelectedLocations(
  card: IdeaCard,
  selectedLocations: string[]
): boolean {
  if (selectedLocations.length === 0) {
    return true;
  }
  if (!card.locationLabel) {
    return false;
  }
  return selectedLocations.includes(card.locationLabel);
}

function toSearchableDocument(card: IdeaCard): SearchableIdeaDocument {
  const textContent = card.blocks
    .filter((block): block is TextBlock => block.type === 'text')
    .map((block) => block.content)
    .filter((content) => content.trim().length > 0)
    .join('\n');

  const transcripts = card.blocks
    .filter((block): block is AudioBlock => block.type === 'audio')
    .map((block) => block.transcript)
    .filter((transcript) => transcript.trim().length > 0)
    .join('\n');

  return {
    card,
    title: card.title ?? '',
    textContent,
    transcripts,
    tags: card.tags,
    locationLabel: card.locationLabel ?? '',
  };
}

/**
 * Filters ideas by media type, tags, and locations, then applies Fuse.js
 * fuzzy search across titles, lyrics/notes, voice transcripts, tags, and locations.
 */
export function searchAndFilterIdeas(
  ideas: IdeaCard[],
  filter: SearchFilterState
): SearchResultItem[] {
  const filtered = ideas.filter(
    (card) =>
      matchesMediaFilter(card, filter.mediaFilter) &&
      matchesSelectedTags(card, filter.selectedTags) &&
      matchesSelectedLocations(card, filter.selectedLocations)
  );

  const trimmedQuery = filter.query.trim();
  if (trimmedQuery.length === 0) {
    return [...filtered]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((card) => ({ card }));
  }

  const docs = filtered.map(toSearchableDocument);
  const fuse = new Fuse(docs, FUSE_OPTIONS);
  const results = fuse.search(trimmedQuery);

  return results.map((result) => ({
    card: result.item.card,
    matches: result.matches,
    score: result.score,
  }));
}

function maxCreatedAt(items: SearchResultItem[]): number {
  let latest = -Infinity;
  for (const item of items) {
    if (item.card.createdAt > latest) {
      latest = item.card.createdAt;
    }
  }
  return latest;
}

function sortGroupsByCountAndRecency(
  groups: IdeaGroup[],
  sentinelKey: string
): IdeaGroup[] {
  return [...groups].sort((a, b) => {
    if (a.key === sentinelKey && b.key !== sentinelKey) return 1;
    if (b.key === sentinelKey && a.key !== sentinelKey) return -1;

    if (b.items.length !== a.items.length) {
      return b.items.length - a.items.length;
    }

    const recencyDiff = maxCreatedAt(b.items) - maxCreatedAt(a.items);
    if (recencyDiff !== 0) {
      return recencyDiff;
    }

    return a.label.localeCompare(b.label);
  });
}

/**
 * Groups search/filter results by timeline date bucket, place, or tag.
 */
export function groupIdeaResults(
  results: SearchResultItem[],
  groupBy: GroupByMode
): IdeaGroup[] {
  if (results.length === 0) {
    return [];
  }

  const buckets = new Map<string, SearchResultItem[]>();

  const pushToBucket = (key: string, item: SearchResultItem) => {
    const existing = buckets.get(key);
    if (existing) {
      existing.push(item);
    } else {
      buckets.set(key, [item]);
    }
  };

  if (groupBy === 'timeline') {
    for (const item of results) {
      const dateKey =
        item.card.dateGroup || formatDateGroup(item.card.createdAt);
      pushToBucket(dateKey, item);
    }

    return Array.from(buckets.entries())
      .sort(([keyA], [keyB]) => keyB.localeCompare(keyA))
      .map(([key, items]) => ({
        key,
        label: formatDateBucketLabel(key),
        items,
      }));
  }

  if (groupBy === 'places') {
    const NO_LOCATION = 'No Location';
    for (const item of results) {
      const placeKey = item.card.locationLabel?.trim() || NO_LOCATION;
      pushToBucket(placeKey, item);
    }

    const groups: IdeaGroup[] = Array.from(buckets.entries()).map(
      ([key, items]) => ({
        key,
        label: key,
        items,
      })
    );

    return sortGroupsByCountAndRecency(groups, NO_LOCATION);
  }

  // groupBy === 'tags'
  const UNTAGGED = 'Untagged';
  for (const item of results) {
    const uniqueTags = Array.from(
      new Set(
        item.card.tags.map((tag) => tag.trim()).filter((tag) => tag.length > 0)
      )
    );
    if (uniqueTags.length === 0) {
      pushToBucket(UNTAGGED, item);
    } else {
      for (const tag of uniqueTags) {
        pushToBucket(tag, item);
      }
    }
  }

  const groups: IdeaGroup[] = Array.from(buckets.entries()).map(
    ([key, items]) => ({
      key,
      label: key === UNTAGGED ? UNTAGGED : `#${key}`,
      items,
    })
  );

  return sortGroupsByCountAndRecency(groups, UNTAGGED);
}

/**
 * Extracts tag and location facet counts across all ideas,
 * sorted by count descending then alphabetically.
 */
export function extractFacetCounts(ideas: IdeaCard[]): {
  tags: Array<{ tag: string; count: number }>;
  locations: Array<{ location: string; count: number }>;
} {
  const tagCounts = new Map<string, number>();
  const locationCounts = new Map<string, number>();

  for (const card of ideas) {
    const uniqueTags = new Set(
      card.tags.map((tag) => tag.trim()).filter((tag) => tag.length > 0)
    );
    for (const tag of uniqueTags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }

    const location = card.locationLabel?.trim();
    if (location) {
      locationCounts.set(location, (locationCounts.get(location) ?? 0) + 1);
    }
  }

  const tags = Array.from(tagCounts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));

  const locations = Array.from(locationCounts.entries())
    .map(([location, count]) => ({ location, count }))
    .sort((a, b) => b.count - a.count || a.location.localeCompare(b.location));

  return { tags, locations };
}
