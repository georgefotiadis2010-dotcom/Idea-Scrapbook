export interface TextBlock {
  id: string;
  type: 'text';
  content: string;
  createdAt: number;
}

export interface AudioBlock {
  id: string;
  type: 'audio';
  audioBlob: Blob;
  mimeType: string;
  duration: number;
  transcript: string;
  waveform?: number[];
  createdAt: number;
}

export interface ImageBlock {
  id: string;
  type: 'image';
  imageBlob: Blob;
  mimeType: string;
  aspectRatio: number;
  createdAt: number;
}

export type IdeaBlock = TextBlock | AudioBlock | ImageBlock;

export interface GeoCoords {
  lat: number;
  lng: number;
}

export interface IdeaCard {
  id: string;
  title?: string;
  createdAt: number;
  updatedAt: number;
  locationLabel?: string;
  coords?: GeoCoords;
  dateGroup: string;
  tags: string[];
  blocks: IdeaBlock[];
}

export type GroupByMode = 'timeline' | 'places' | 'tags';

export type MediaFilter = 'all' | 'audio' | 'photos' | 'text';

export interface SearchFilterState {
  query: string;
  mediaFilter: MediaFilter;
  selectedTags: string[];
  selectedLocations: string[];
  groupBy: GroupByMode;
}
