import { useLiveQuery } from 'dexie-react-hooks';
import type { IdeaCard } from '../types/idea';
import { getAllIdeas } from './database';

export function useIdeas(): { ideas: IdeaCard[]; isLoading: boolean } {
  const result = useLiveQuery(() => getAllIdeas(), []);

  return {
    ideas: result ?? [],
    isLoading: result === undefined,
  };
}
