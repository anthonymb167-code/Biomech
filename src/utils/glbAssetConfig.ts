export const DEFAULT_CYBER_MUSCLE_GLB_PATHS: string[] = [
  './models/muscle_athlete.glb',
  '/models/muscle_athlete.glb',
  './models/athlete.glb',
  '/models/athlete.glb',
];

/**
 * Builds an ordered list of candidate GLB URLs to try.
 * If a custom path/URL is provided, it is tried first; otherwise falls back
 * to the default cyber-muscle athlete paths.
 */
export function buildGlbCandidateUrls(customGlbPath?: string | null): string[] {
  const candidates: string[] = [];

  if (customGlbPath && customGlbPath.trim().length > 0) {
    const trimmed = customGlbPath.trim();
    candidates.push(trimmed);

    // If user passes "muscle_athlete.glb" or "models/hero.glb" without leading slash/dot,
    // also include normalized relative & root paths so it resolves cleanly.
    if (
      !trimmed.startsWith('http') &&
      !trimmed.startsWith('blob:') &&
      !trimmed.startsWith('data:')
    ) {
      const clean = trimmed.replace(/^\/+/, '').replace(/^\.\//, '');
      if (clean.length > 0) {
        if (!candidates.includes(`./${clean}`)) candidates.push(`./${clean}`);
        if (!candidates.includes(`/${clean}`)) candidates.push(`/${clean}`);
      }
    }
  }

  for (const fallback of DEFAULT_CYBER_MUSCLE_GLB_PATHS) {
    if (!candidates.includes(fallback)) {
      candidates.push(fallback);
    }
  }

  return candidates;
}

export const resolveGlbCandidateUrls = buildGlbCandidateUrls;
