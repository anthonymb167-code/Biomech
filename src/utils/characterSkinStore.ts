import { useSyncExternalStore } from 'react';

export type CharacterSkinMode = 'cyber_muscle' | 'game_mannequin' | 'wireframe';

const STORAGE_KEY = 'biomech_character_skin_v1';

let currentSkin: CharacterSkinMode = (() => {
  if (typeof window === 'undefined') return 'cyber_muscle';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'cyber_muscle' || saved === 'game_mannequin' || saved === 'wireframe') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'cyber_muscle';
})();

const listeners = new Set<() => void>();

export function getCharacterSkin(): CharacterSkinMode {
  return currentSkin;
}

export function setCharacterSkin(next: CharacterSkinMode): void {
  if (currentSkin === next) return;
  currentSkin = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }
  listeners.forEach((cb) => cb());
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useCharacterSkin(): [CharacterSkinMode, (next: CharacterSkinMode) => void] {
  const skin = useSyncExternalStore(subscribe, getCharacterSkin, (): CharacterSkinMode => 'cyber_muscle');
  return [skin, setCharacterSkin];
}
