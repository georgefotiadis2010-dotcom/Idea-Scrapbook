import { useCallback, useEffect, useState } from 'react';

export type SkinId = 'obsidian' | 'paper' | 'wireframe';

export interface SkinOption {
  id: SkinId;
  label: string;
  description: string;
}

export const SKINS: SkinOption[] = [
  {
    id: 'obsidian',
    label: 'Matte Obsidian',
    description: 'Deep matte charcoal with warm amber accents and subtle film grain.',
  },
  {
    id: 'paper',
    label: 'Archival Paper',
    description: 'Warm cotton-paper stock with deep ink and vermilion accents.',
  },
  {
    id: 'wireframe',
    label: 'Studio Wireframe',
    description: 'Blueprint charcoal with 1px structural grid and electric cyan.',
  },
];

const STORAGE_KEY = 'scrapbook_skin';
const SKIN_CHANGE_EVENT = 'scrapbook:skin-change';
const DEFAULT_SKIN: SkinId = 'obsidian';

const SKIN_THEME_COLORS: Record<SkinId, string> = {
  obsidian: '#0B0B0C',
  paper: '#F3EFE6',
  wireframe: '#111317',
};

function isValidSkin(value: unknown): value is SkinId {
  return value === 'obsidian' || value === 'paper' || value === 'wireframe';
}

function readStoredSkin(): SkinId {
  if (typeof window === 'undefined') return DEFAULT_SKIN;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return isValidSkin(raw) ? raw : DEFAULT_SKIN;
  } catch {
    return DEFAULT_SKIN;
  }
}

function applySkinToDocument(skin: SkinId): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-skin', skin);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', SKIN_THEME_COLORS[skin]);
  }
}

export function useSkin(): {
  skin: SkinId;
  setSkin: (skin: SkinId) => void;
  skins: SkinOption[];
} {
  const [skin, setSkinState] = useState<SkinId>(() => {
    const initial = readStoredSkin();
    applySkinToDocument(initial);
    return initial;
  });

  useEffect(() => {
    applySkinToDocument(skin);
  }, [skin]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleSkinEvent = (event: Event) => {
      const customEvent = event as CustomEvent<SkinId>;
      if (isValidSkin(customEvent.detail)) {
        setSkinState(customEvent.detail);
      }
    };

    const handleStorageEvent = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY && isValidSkin(event.newValue)) {
        setSkinState(event.newValue);
      }
    };

    window.addEventListener(SKIN_CHANGE_EVENT, handleSkinEvent);
    window.addEventListener('storage', handleStorageEvent);
    return () => {
      window.removeEventListener(SKIN_CHANGE_EVENT, handleSkinEvent);
      window.removeEventListener('storage', handleStorageEvent);
    };
  }, []);

  const setSkin = useCallback((nextSkin: SkinId) => {
    if (!isValidSkin(nextSkin)) return;

    setSkinState(nextSkin);
    applySkinToDocument(nextSkin);

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, nextSkin);
      } catch {
        // Ignore storage quota or privacy-mode errors
      }
      window.dispatchEvent(new CustomEvent<SkinId>(SKIN_CHANGE_EVENT, { detail: nextSkin }));
    }
  }, []);

  return {
    skin,
    setSkin,
    skins: SKINS,
  };
}
