export type GlbCharacterOptionId = 'auto' | 'muscle_hero' | 'shirt_shorts_hero';

export interface GlbCharacterOption {
  id: GlbCharacterOptionId;
  label: string;
  glbUrl?: string;
}

export const GLB_CHARACTER_OPTIONS: GlbCharacterOption[] = [
  {
    id: 'auto',
    label: 'Auto GLB',
    glbUrl: undefined,
  },
  {
    id: 'muscle_hero',
    label: 'Muscle Mesh',
    glbUrl: '/models/muscle.glb',
  },
  {
    id: 'shirt_shorts_hero',
    label: 'Shirt & Shorts',
    glbUrl: '/models/mesh.glb',
  },
];

export function resolveGlbUrlForOption(
  optionId: GlbCharacterOptionId,
  explicitGlbUrl?: string
): string | undefined {
  const match = GLB_CHARACTER_OPTIONS.find((item) => item.id === optionId);
  if (match && match.glbUrl) {
    return match.glbUrl;
  }
  if (explicitGlbUrl && explicitGlbUrl.trim().length > 0) {
    return explicitGlbUrl.trim();
  }
  return undefined;
}
