import { useSyncExternalStore } from 'react';

export interface BodyCalibration {
  heightCm: number; // 140 to 210
  buildType: 'slim' | 'athletic' | 'broad';
  limbRatio: number; // 0.8 to 1.2
}

const STORAGE_KEY = 'biomech_body_calibration_v1';

let currentCalibration: BodyCalibration = (() => {
  if (typeof window === 'undefined') return { heightCm: 175, buildType: 'athletic', limbRatio: 1.0 };
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (typeof parsed.heightCm === 'number') return parsed;
    }
  } catch {
    // ignore
  }
  return { heightCm: 175, buildType: 'athletic', limbRatio: 1.0 };
})();

const listeners = new Set<() => void>();

export function getBodyCalibration(): BodyCalibration {
  return currentCalibration;
}

export function setBodyCalibration(next: BodyCalibration): void {
  currentCalibration = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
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

export function useBodyCalibration(): [BodyCalibration, (next: BodyCalibration) => void] {
  const cal = useSyncExternalStore(subscribe, getBodyCalibration, () => ({
    heightCm: 175,
    buildType: 'athletic' as const,
    limbRatio: 1.0,
  }));
  return [cal, setBodyCalibration];
}
