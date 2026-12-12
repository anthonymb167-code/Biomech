import { AnimalGroup } from './biomechanics';

export interface TensionState {
  shoulders: number;
  chestCore: number;
  hipsLegs: number;
}

export interface TargetFormAngles {
  hipMinDeg: number;
  hipMaxDeg: number;
  kneeMinDeg: number;
  kneeMaxDeg: number;
  elbowMinDeg: number;
  elbowMaxDeg: number;
  tipLowHip: string;
  tipHighHip: string;
  tipKnee: string;
  tipElbow: string;
  readyCue: string;
}

export interface AtlasMovePreset {
  id: string;
  name: string;
  species: string;
  group: AnimalGroup;
  cycleDurationSec: number;
  targetAngles: TargetFormAngles;
  evaluateRep: (t: number) => {
    tension: TensionState;
  };
}

export interface DetectedJointAngles {
  hipAngleDeg: number | null;
  kneeAngleDeg: number | null;
  elbowAngleDeg: number | null;
  torsoSlopeY: number | null;
}

export interface PostureAlignmentFeedback {
  isFormCorrect: boolean;
  coachingTip: string;
}

type TensionPattern =
  | 'quadruped_pushup'
  | 'quadruped_brace'
  | 'quadruped_wave'
  | 'squat_sumo'
  | 'overhead_pull'
  | 'hinge_rdl'
  | 'single_leg_balance';

function makeTensionEvaluator(pattern: TensionPattern) {
  return (t: number): { tension: TensionState } => {
    const phase = t * Math.PI * 2;
    const wave = 0.5 - 0.5 * Math.cos(phase);
    const sway = Math.abs(Math.sin(phase));
    const arch = Math.sin(t * Math.PI);

    switch (pattern) {
      case 'quadruped_pushup':
        return {
          tension: {
            shoulders: Math.min(1, 0.55 + 0.45 * wave),
            chestCore: Math.min(1, 0.5 + 0.5 * Math.max(wave, sway)),
            hipsLegs: 0.45,
          },
        };
      case 'quadruped_brace':
        return {
          tension: {
            shoulders: Math.min(1, 0.7 + 0.3 * wave),
            chestCore: Math.min(1, 0.65 + 0.35 * arch),
            hipsLegs: 0.4,
          },
        };
      case 'quadruped_wave':
        return {
          tension: {
            shoulders: Math.min(1, 0.45 + 0.55 * arch),
            chestCore: Math.min(1, 0.5 + 0.5 * wave),
            hipsLegs: 0.35,
          },
        };
      case 'squat_sumo':
        return {
          tension: {
            shoulders: 0.25,
            chestCore: Math.min(1, 0.45 + 0.3 * sway),
            hipsLegs: Math.min(1, 0.7 + 0.3 * wave),
          },
        };
      case 'overhead_pull':
        return {
          tension: {
            shoulders: Math.min(1, 0.55 + 0.45 * wave),
            chestCore: Math.min(1, 0.45 + 0.4 * wave),
            hipsLegs: 0.25,
          },
        };
      case 'hinge_rdl':
        return {
          tension: {
            shoulders: 0.25,
            chestCore: Math.min(1, 0.5 + 0.35 * arch),
            hipsLegs: Math.min(1, 0.6 + 0.35 * wave),
          },
        };
      case 'single_leg_balance':
        return {
          tension: {
            shoulders: Math.min(1, 0.3 + 0.3 * arch),
            chestCore: Math.min(1, 0.5 + 0.35 * sway),
            hipsLegs: Math.min(1, 0.65 + 0.35 * arch),
          },
        };
    }
  };
}

const BIG_CAT_ANGLES: TargetFormAngles = {
  hipMinDeg: 80,
  hipMaxDeg: 165,
  kneeMinDeg: 55,
  kneeMaxDeg: 145,
  elbowMinDeg: 70,
  elbowMaxDeg: 175,
  tipLowHip: 'Lift hips slightly to align torso level in the feline frame',
  tipHighHip: 'Lower hips 2 inches into your coiled quadruped stance',
  tipKnee: 'Bend knees deeper into the Z-bent hover above the mat',
  tipElbow: 'Keep wrists neutral and elbows tracking 45° back',
  readyCue: 'Feline stance locked in! Press smoothly on nasal exhale.',
};

const PRIMATE_SQUAT_ANGLES: TargetFormAngles = {
  hipMinDeg: 55,
  hipMaxDeg: 125,
  kneeMinDeg: 60,
  kneeMaxDeg: 135,
  elbowMinDeg: 60,
  elbowMaxDeg: 175,
  tipLowHip: 'Drive chest 45° upright while keeping hips rooted',
  tipHighHip: 'Sink hips deeper into the wide sumo squat base',
  tipKnee: 'Track knees out over toes with heels planted',
  tipElbow: 'Keep arms relaxed and wrists completely unloaded',
  readyCue: 'Primate squat locked cleanly! Drive evenly through heels.',
};

const OVERHEAD_HANG_ANGLES: TargetFormAngles = {
  hipMinDeg: 110,
  hipMaxDeg: 180,
  kneeMinDeg: 85,
  kneeMaxDeg: 180,
  elbowMinDeg: 65,
  elbowMaxDeg: 180,
  tipLowHip: 'Extend torso taller toward the overhead bar',
  tipHighHip: 'Keep ribs stacked under the pull-up bar with braced abs',
  tipKnee: 'Control knee lift smoothly without swinging',
  tipElbow: 'Pull shoulder blades down cleanly before bending elbows',
  readyCue: 'Overhead suspension aligned! Smooth scapular control.',
};

const HINGE_ANGLES: TargetFormAngles = {
  hipMinDeg: 65,
  hipMaxDeg: 145,
  kneeMinDeg: 125,
  kneeMaxDeg: 180,
  elbowMinDeg: 120,
  elbowMaxDeg: 180,
  tipLowHip: 'Hinge hips back cleanly with a flat neutral spine',
  tipHighHip: 'Fold forward from the hip crease without rounding lower back',
  tipKnee: 'Keep legs tall with only a subtle soft-knee unlock',
  tipElbow: 'Keep arms straight like pillars stacked under shoulders',
  readyCue: 'Flat-back hinge locked! Drive cleanly through hamstrings & glutes.',
};

const SINGLE_LEG_ANGLES: TargetFormAngles = {
  hipMinDeg: 115,
  hipMaxDeg: 180,
  kneeMinDeg: 135,
  kneeMaxDeg: 180,
  elbowMinDeg: 110,
  elbowMaxDeg: 180,
  tipLowHip: 'Stand tall over the planted hip without sagging sideways',
  tipHighHip: 'Level pelvis forward while keeping spine tall',
  tipKnee: 'Keep standing knee soft and ankle stacked cleanly',
  tipElbow: 'Hold wide arm span level with shoulder height',
  readyCue: 'Single-leg balance locked! Steady core & nasal breath.',
};

function createPreset(
  id: string,
  name: string,
  species: string,
  group: AnimalGroup,
  cycleDurationSec: number,
  pattern: TensionPattern,
  targetAngles: TargetFormAngles
): AtlasMovePreset {
  return {
    id,
    name,
    species,
    group,
    cycleDurationSec,
    targetAngles,
    evaluateRep: makeTensionEvaluator(pattern),
  };
}

export const BIOMECH_ATLAS_MOVES: Record<string, AtlasMovePreset> = {
  cat_jaguar: createPreset(
    'cat_jaguar',
    'Jaguar Ultra-Low Grounded Hover',
    'Jaguar',
    'BigCats',
    3.0,
    'quadruped_pushup',
    {
      ...BIG_CAT_ANGLES,
      hipMinDeg: 75,
      hipMaxDeg: 145,
      kneeMinDeg: 55,
      kneeMaxDeg: 125,
      tipHighHip: 'Drop hips 2 inches lower into the compact Jaguar hover',
    }
  ),
  cat_tiger: createPreset(
    'cat_tiger',
    'Tiger Deep Bent-Arm Stalk',
    'Tiger',
    'BigCats',
    3.4,
    'quadruped_pushup',
    BIG_CAT_ANGLES
  ),
  cat_smilodon: createPreset(
    'cat_smilodon',
    'Smilodon Heavy Isometric Brace',
    'Smilodon Populator',
    'BigCats',
    3.2,
    'quadruped_brace',
    {
      ...BIG_CAT_ANGLES,
      tipElbow: 'Stack shoulders directly over neutral wrists with elbows tucked back',
    }
  ),
  cat_lion: createPreset(
    'cat_lion',
    'Lion Elevated Chest & Core Hold',
    'Lion',
    'BigCats',
    3.2,
    'quadruped_brace',
    BIG_CAT_ANGLES
  ),
  cat_leopard: createPreset(
    'cat_leopard',
    'Leopard Coiled Oblique Reach',
    'Leopard',
    'BigCats',
    3.6,
    'quadruped_pushup',
    BIG_CAT_ANGLES
  ),
  cat_cheetah: createPreset(
    'cat_cheetah',
    'Cheetah Long-Lever Sprint Plank',
    'Cheetah',
    'BigCats',
    3.6,
    'quadruped_wave',
    {
      ...BIG_CAT_ANGLES,
      hipMinDeg: 110,
      hipMaxDeg: 175,
      kneeMinDeg: 110,
      kneeMaxDeg: 175,
      tipHighHip: 'Lower hips slightly to keep long-lever plank spine straight',
    }
  ),
  cat_cougar: createPreset(
    'cat_cougar',
    'Cougar Loaded Hind-Quarter Crouch',
    'Cougar',
    'BigCats',
    3.0,
    'quadruped_pushup',
    BIG_CAT_ANGLES
  ),
  primate_gorilla: createPreset(
    'primate_gorilla',
    'Gorilla Wide Lateral Squat',
    'Gorilla',
    'Primates',
    3.2,
    'squat_sumo',
    PRIMATE_SQUAT_ANGLES
  ),
  primate_chimp: createPreset(
    'primate_chimp',
    'Chimpanzee Diagonal Swing Reach',
    'Chimpanzee',
    'Primates',
    3.2,
    'squat_sumo',
    PRIMATE_SQUAT_ANGLES
  ),
  primate_bonobo: createPreset(
    'primate_bonobo',
    'Bonobo Upright Hip-Hinge Stride',
    'Bonobo',
    'Primates',
    3.2,
    'single_leg_balance',
    SINGLE_LEG_ANGLES
  ),
  primate_orangutan: createPreset(
    'primate_orangutan',
    'Orangutan Overhead Hang Traction',
    'Orangutan',
    'Primates',
    3.4,
    'overhead_pull',
    OVERHEAD_HANG_ANGLES
  ),
  primate_gibbon: createPreset(
    'primate_gibbon',
    'Gibbon Lateral Rib Swing & Reach',
    'Gibbon',
    'Primates',
    3.4,
    'overhead_pull',
    OVERHEAD_HANG_ANGLES
  ),
  mega_elephant: createPreset(
    'mega_elephant',
    'Elephant Straight-Leg Pike Walk',
    'Elephant',
    'Megafauna',
    3.4,
    'hinge_rdl',
    HINGE_ANGLES
  ),
  mega_rhino: createPreset(
    'mega_rhino',
    'Rhino Loaded Hip-Hinge & Brace',
    'Rhinoceros',
    'Megafauna',
    3.2,
    'hinge_rdl',
    HINGE_ANGLES
  ),
  mega_hippo: createPreset(
    'mega_hippo',
    'Hippo Wide Sumo Isometric Hold',
    'Hippopotamus',
    'Megafauna',
    3.2,
    'squat_sumo',
    PRIMATE_SQUAT_ANGLES
  ),
  equine_horse: createPreset(
    'equine_horse',
    'Horse Single-Leg Glute Extension',
    'Horse',
    'Megafauna',
    3.2,
    'single_leg_balance',
    SINGLE_LEG_ANGLES
  ),
  reptile_crocodile: createPreset(
    'reptile_crocodile',
    'Crocodile Low Wide Crawl',
    'Crocodile',
    'ReptilesAvian',
    3.2,
    'quadruped_pushup',
    {
      ...BIG_CAT_ANGLES,
      tipElbow: 'Keep chest low and wrists neutral under wide-set forearms',
    }
  ),
  reptile_chameleon: createPreset(
    'reptile_chameleon',
    'Chameleon Slow Contralateral Reach',
    'Chameleon',
    'ReptilesAvian',
    4.0,
    'quadruped_brace',
    BIG_CAT_ANGLES
  ),
  amphibian_frog: createPreset(
    'amphibian_frog',
    'Frog Deep Squat & Ankle Mobility',
    'Frog',
    'ReptilesAvian',
    3.2,
    'squat_sumo',
    PRIMATE_SQUAT_ANGLES
  ),
  avian_crane: createPreset(
    'avian_crane',
    'Crane Single-Leg Balance & Wing Span',
    'Crane / Heron',
    'ReptilesAvian',
    3.4,
    'single_leg_balance',
    SINGLE_LEG_ANGLES
  ),
};

export function resolveAtlasPreset(movementId: string): AtlasMovePreset | null {
  if (BIOMECH_ATLAS_MOVES[movementId]) {
    return BIOMECH_ATLAS_MOVES[movementId];
  }
  const normalized = movementId.toLowerCase();
  for (const preset of Object.values(BIOMECH_ATLAS_MOVES)) {
    if (
      normalized.includes(preset.species.toLowerCase().split(' ')[0]) ||
      normalized.includes(preset.id)
    ) {
      return preset;
    }
  }
  return null;
}

export function computeAngleDeg(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number
): number {
  const v1x = ax - bx;
  const v1y = ay - by;
  const v2x = cx - bx;
  const v2y = cy - by;
  const mag1 = Math.hypot(v1x, v1y);
  const mag2 = Math.hypot(v2x, v2y);
  if (mag1 < 1e-5 || mag2 < 1e-5) return 180;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (mag1 * mag2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

export function evaluatePostureAlignment(
  movementId: string,
  group: AnimalGroup,
  angles: DetectedJointAngles
): PostureAlignmentFeedback {
  const preset = resolveAtlasPreset(movementId);
  const targets =
    preset?.targetAngles ??
    (group === 'BigCats'
      ? BIG_CAT_ANGLES
      : group === 'Primates'
      ? PRIMATE_SQUAT_ANGLES
      : group === 'Megafauna'
      ? HINGE_ANGLES
      : SINGLE_LEG_ANGLES);

  if (
    angles.hipAngleDeg === null &&
    angles.kneeAngleDeg === null &&
    angles.elbowAngleDeg === null
  ) {
    return {
      isFormCorrect: false,
      coachingTip: 'Step back so shoulders, hips, and knees are visible in frame',
    };
  }

  if (angles.hipAngleDeg !== null) {
    if (angles.hipAngleDeg < targets.hipMinDeg) {
      return { isFormCorrect: false, coachingTip: targets.tipLowHip };
    }
    if (angles.hipAngleDeg > targets.hipMaxDeg) {
      return { isFormCorrect: false, coachingTip: targets.tipHighHip };
    }
  }

  if (angles.kneeAngleDeg !== null) {
    if (angles.kneeAngleDeg < targets.kneeMinDeg || angles.kneeAngleDeg > targets.kneeMaxDeg) {
      return { isFormCorrect: false, coachingTip: targets.tipKnee };
    }
  }

  if (angles.elbowAngleDeg !== null) {
    if (angles.elbowAngleDeg < targets.elbowMinDeg || angles.elbowAngleDeg > targets.elbowMaxDeg) {
      return { isFormCorrect: false, coachingTip: targets.tipElbow };
    }
  }

  return {
    isFormCorrect: true,
    coachingTip: targets.readyCue,
  };
}
