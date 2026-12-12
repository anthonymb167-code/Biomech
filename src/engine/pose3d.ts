import { AnimalGroup, CustomJoints, MuscleFocus } from './biomechanics';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type AnatomicalPart =
  | 'core'
  | 'shoulders'
  | 'chest'
  | 'arms'
  | 'glutes'
  | 'quads'
  | 'hamstrings'
  | 'calves'
  | 'back';

export interface Pose3D {
  head: Vec3;
  neck: Vec3;
  chest: Vec3;
  pelvis: Vec3;
  shoulderL: Vec3;
  shoulderR: Vec3;
  elbowL: Vec3;
  elbowR: Vec3;
  wristL: Vec3;
  wristR: Vec3;
  hipL: Vec3;
  hipR: Vec3;
  kneeL: Vec3;
  kneeR: Vec3;
  ankleL: Vec3;
  ankleR: Vec3;
  overheadBarY?: number | null;
  activeParts: AnatomicalPart[];
  jawAngleDeg?: number;
  throatGlow?: boolean;
  speciesVariant?: 'smilodon' | 'standard';
}

export const REP_CYCLE_SECONDS = 3.6;

export interface RepCycleState {
  cycle: number;
  depth: number; // 0 = top/start, 1 = bottom/peak eccentric
  exhaleFactor: number; // 0..1..0 during upward exertion (0.5..1.0)
  isExhaling: boolean;
  jawAngleDeg: number;
  breathCue: string;
}

export function getBigCatMaxJawAngle(movementId: string): number {
  switch (movementId) {
    case 'cat_smilodon':
      return 85;
    case 'cat_lion':
    case 'cat_tiger':
      return 65;
    case 'cat_jaguar':
    case 'cat_leopard':
      return 55;
    case 'cat_cougar':
    case 'cat_cheetah':
      return 35;
    default:
      return 0;
  }
}

export function isBigCatMovement(movementId: string, group?: AnimalGroup): boolean {
  return group === 'BigCats' || movementId.startsWith('cat_');
}

export function getRepCycleState(
  movementId: string,
  group: AnimalGroup,
  phase: 'work' | 'rest',
  timeSec: number
): RepCycleState {
  if (phase === 'rest') {
    return {
      cycle: 0,
      depth: 0,
      exhaleFactor: 0,
      isExhaling: false,
      jawAngleDeg: 0,
      breathCue: 'RECOVERY: Nasal Breath',
    };
  }

  const safeTime = Number.isFinite(timeSec) ? Math.max(0, timeSec) : 0;
  const cycle = (safeTime % REP_CYCLE_SECONDS) / REP_CYCLE_SECONDS;
  const depth = 0.5 - 0.5 * Math.cos(cycle * Math.PI * 2);
  const isExhaling = cycle >= 0.5;
  const exhaleFactor = isExhaling ? Math.sin((cycle - 0.5) * Math.PI * 2) : 0;
  const maxJaw = getBigCatMaxJawAngle(movementId);
  const jawAngleDeg = Number((maxJaw * exhaleFactor).toFixed(2));
  const isBigCat = isBigCatMovement(movementId, group);

  const breathCue = isBigCat
    ? isExhaling
      ? 'EXHALE: Silent Roar'
      : 'INHALE: Lower'
    : isExhaling
    ? 'EXHALE: Drive Up'
    : 'INHALE: Lower';

  return {
    cycle,
    depth,
    exhaleFactor,
    isExhaling,
    jawAngleDeg,
    breathCue,
  };
}

function makePose(
  chest: Vec3,
  pelvis: Vec3,
  opts: {
    headOffset?: Vec3;
    shoulderWidth?: number;
    hipWidth?: number;
    elbowL: Vec3;
    elbowR: Vec3;
    wristL: Vec3;
    wristR: Vec3;
    kneeL: Vec3;
    kneeR: Vec3;
    ankleL: Vec3;
    ankleR: Vec3;
    overheadBarY?: number | null;
    activeParts: AnatomicalPart[];
    jawAngleDeg?: number;
    throatGlow?: boolean;
    speciesVariant?: 'smilodon' | 'standard';
  }
): Pose3D {
  const sw = opts.shoulderWidth ?? 0.21;
  const hw = opts.hipWidth ?? 0.14;
  const dirX = chest.x <= pelvis.x ? -1 : 1;
  const hOff = opts.headOffset ?? { x: dirX * 0.22, y: 0.14, z: 0 };

  const neck: Vec3 = {
    x: chest.x + hOff.x * 0.45,
    y: chest.y + hOff.y * 0.45,
    z: chest.z + hOff.z * 0.45,
  };
  const head: Vec3 = {
    x: chest.x + hOff.x,
    y: chest.y + hOff.y,
    z: chest.z + hOff.z,
  };

  return {
    head,
    neck,
    chest,
    pelvis,
    shoulderL: { x: chest.x, y: chest.y, z: chest.z + sw },
    shoulderR: { x: chest.x, y: chest.y, z: chest.z - sw },
    elbowL: opts.elbowL,
    elbowR: opts.elbowR,
    wristL: opts.wristL,
    wristR: opts.wristR,
    hipL: { x: pelvis.x, y: pelvis.y, z: pelvis.z + hw },
    hipR: { x: pelvis.x, y: pelvis.y, z: pelvis.z - hw },
    kneeL: opts.kneeL,
    kneeR: opts.kneeR,
    ankleL: opts.ankleL,
    ankleR: opts.ankleR,
    overheadBarY: opts.overheadBarY ?? null,
    activeParts: opts.activeParts,
    jawAngleDeg: opts.jawAngleDeg ?? 0,
    throatGlow: opts.throatGlow ?? false,
    speciesVariant: opts.speciesVariant ?? 'standard',
  };
}

export function buildPoseFromCustomJoints(
  joints: CustomJoints,
  wristLoadScore: number
): Pose3D {
  const mapY = (svgY: number, minSvg = 45, maxSvg = 135) => {
    const t = Math.max(0, Math.min(1, (svgY - minSvg) / (maxSvg - minSvg)));
    return Number((1.35 - t * 1.09).toFixed(3));
  };

  const chestY = mapY(joints.shoulderY, 50, 135);
  const pelvisY = mapY(joints.hipY, 45, 135);

  const chestX = -0.34;
  const pelvisX = 0.34;

  const bendT = Math.max(0, Math.min(1, (joints.kneeBend + 15) / 60));
  const kneeX = Number((pelvisX - 0.08 - bendT * 0.28).toFixed(3));
  const kneeY = Number(Math.max(0.14, pelvisY * 0.52).toFixed(3));
  const ankleX = Number((pelvisX + 0.16 - bendT * 0.08).toFixed(3));

  const groundedWrists = wristLoadScore >= 2;
  const wristY = groundedWrists ? 0.06 : Math.max(0.16, chestY - 0.34);
  const elbowY = groundedWrists
    ? Number(((chestY + 0.06) * 0.56).toFixed(3))
    : Math.max(0.14, chestY - 0.18);
  const elbowBackX = groundedWrists ? chestX + 0.10 : chestX - 0.04;
  const hoverKneeY = groundedWrists ? Number(Math.max(0.09, Math.min(0.15, pelvisY * 0.25)).toFixed(3)) : kneeY;
  const hoverAnkleY = groundedWrists ? Number((hoverKneeY + 0.02).toFixed(3)) : 0.06;
  const hoverKneeX = groundedWrists ? Number((pelvisX - 0.08 - bendT * 0.12).toFixed(3)) : kneeX;
  const hoverAnkleX = groundedWrists ? Number((hoverKneeX + 0.34).toFixed(3)) : ankleX;

  const muscleMap: Record<MuscleFocus, AnatomicalPart[]> = {
    core: ['core'],
    shoulders: ['shoulders', 'arms'],
    glutes: ['glutes', 'quads'],
    hamstrings: ['hamstrings', 'calves'],
  };

  return makePose(
    { x: chestX, y: chestY, z: 0 },
    { x: pelvisX, y: pelvisY, z: 0 },
    {
      headOffset: { x: -0.22, y: 0.12, z: 0 },
      elbowL: { x: elbowBackX, y: elbowY, z: 0.24 },
      elbowR: { x: elbowBackX, y: elbowY, z: -0.24 },
      wristL: { x: chestX - 0.02, y: wristY, z: 0.22 },
      wristR: { x: chestX - 0.02, y: wristY, z: -0.22 },
      kneeL: { x: hoverKneeX, y: hoverKneeY, z: 0.16 },
      kneeR: { x: hoverKneeX, y: hoverKneeY, z: -0.16 },
      ankleL: { x: hoverAnkleX, y: hoverAnkleY, z: 0.16 },
      ankleR: { x: hoverAnkleX, y: hoverAnkleY, z: -0.16 },
      activeParts: muscleMap[joints.activeMuscle] || ['core'],
    }
  );
}

export function getPose3D(
  movementId: string,
  group: AnimalGroup,
  wristLoadScore: number,
  customJoints?: CustomJoints | null
): Pose3D {
  return getAnimatedPose3D(movementId, group, wristLoadScore, 'work', 0, customJoints, false);
}

export function getAnimatedPose3D(
  movementId: string,
  group: AnimalGroup,
  wristLoadScore: number,
  phase: 'work' | 'rest',
  timeSec: number,
  customJoints?: CustomJoints | null,
  animate = true
): Pose3D {
  if (
    customJoints &&
    typeof customJoints.shoulderY === 'number' &&
    typeof customJoints.hipY === 'number' &&
    typeof customJoints.kneeBend === 'number'
  ) {
    return buildPoseFromCustomJoints(customJoints, wristLoadScore);
  }

  const rep = animate
    ? getRepCycleState(movementId, group, phase, timeSec)
    : getRepCycleState(movementId, group, 'rest', 0);
  const d = rep.depth; // 0 = standing frame, 1 = bottom/peak rep depth
  const jawAngleDeg = animate && phase === 'work' ? rep.jawAngleDeg : 0;

  switch (movementId) {
    // 1. SMILODON POPULATOR: High front-loaded shoulders over wrists, hips ~95° forward, shins horizontal above floor, ~85° gape
    case 'cat_smilodon': {
      const dip = 0.19 * d;
      const chestY = 0.52 - dip;
      const pelvisY = 0.44 - 0.03 * d;
      const elbowY = Math.max(0.11, (chestY + 0.06) * 0.56 - 0.02 * d);
      return makePose(
        { x: -0.34, y: chestY, z: 0 },
        { x: 0.28, y: pelvisY, z: 0 },
        {
          headOffset: { x: -0.22, y: 0.14, z: 0 },
          shoulderWidth: 0.23,
          hipWidth: 0.14,
          elbowL: { x: -0.20 + 0.11 * d, y: elbowY, z: 0.25 + 0.04 * d },
          elbowR: { x: -0.20 + 0.11 * d, y: elbowY, z: -(0.25 + 0.04 * d) },
          wristL: { x: -0.34, y: 0.06, z: 0.22 },
          wristR: { x: -0.34, y: 0.06, z: -0.22 },
          kneeL: { x: 0.20, y: 0.10, z: 0.15 },
          kneeR: { x: 0.20, y: 0.10, z: -0.15 },
          ankleL: { x: 0.56, y: 0.12, z: 0.15 },
          ankleR: { x: 0.56, y: 0.12, z: -0.15 },
          activeParts: ['shoulders', 'arms', 'core'],
          jawAngleDeg,
          speciesVariant: 'smilodon',
        }
      );
    }

    // 2. LION: Tall proud chest, level spine, hips ~95° forward, horizontal shins above floor, ~65° roar + throat highlight
    case 'cat_lion': {
      const dip = 0.18 * d;
      const chestY = 0.57 - dip;
      const pelvisY = 0.52 - 0.05 * d;
      const elbowY = Math.max(0.12, (chestY + 0.06) * 0.56);
      return makePose(
        { x: -0.34, y: chestY, z: 0 },
        { x: 0.34, y: pelvisY, z: 0 },
        {
          headOffset: { x: -0.20, y: 0.19, z: 0 },
          shoulderWidth: 0.25,
          hipWidth: 0.15,
          elbowL: { x: -0.21 + 0.11 * d, y: elbowY, z: 0.28 + 0.05 * d },
          elbowR: { x: -0.21 + 0.11 * d, y: elbowY, z: -(0.28 + 0.05 * d) },
          wristL: { x: -0.34, y: 0.06, z: 0.25 },
          wristR: { x: -0.34, y: 0.06, z: -0.25 },
          kneeL: { x: 0.28, y: 0.11, z: 0.15 },
          kneeR: { x: 0.28, y: 0.11, z: -0.15 },
          ankleL: { x: 0.64, y: 0.13, z: 0.15 },
          ankleR: { x: 0.64, y: 0.13, z: -0.15 },
          activeParts: ['chest', 'shoulders', 'core'],
          jawAngleDeg,
          throatGlow: true,
        }
      );
    }

    // 3. TIGER: Long deep muscular torso, slightly lower shoulder height, horizontal shins above floor, ~65° roar
    case 'cat_tiger': {
      const dip = 0.16 * d;
      const chestY = 0.44 - dip;
      const pelvisY = 0.46 - 0.04 * d;
      const elbowY = Math.max(0.11, (chestY + 0.06) * 0.56);
      return makePose(
        { x: -0.40, y: chestY, z: 0 },
        { x: 0.40, y: pelvisY, z: 0 },
        {
          headOffset: { x: -0.23, y: 0.10, z: 0 },
          shoulderWidth: 0.23,
          hipWidth: 0.15,
          elbowL: { x: -0.24 + 0.12 * d, y: elbowY, z: 0.25 + 0.04 * d },
          elbowR: { x: -0.24 + 0.12 * d, y: elbowY, z: -(0.25 + 0.04 * d) },
          wristL: { x: -0.40, y: 0.06, z: 0.23 },
          wristR: { x: -0.40, y: 0.06, z: -0.23 },
          kneeL: { x: 0.34, y: 0.10, z: 0.16 },
          kneeR: { x: 0.34, y: 0.10, z: -0.16 },
          ankleL: { x: 0.70, y: 0.12, z: 0.16 },
          ankleR: { x: 0.70, y: 0.12, z: -0.16 },
          activeParts: ['back', 'chest', 'core'],
          jawAngleDeg,
          throatGlow: true,
        }
      );
    }

    // 4. JAGUAR: Compact ultra-low COG, ~100° knee bend with shins horizontal & parallel above floor, ~55° gape
    case 'cat_jaguar': {
      const dip = 0.11 * d;
      const chestY = 0.32 - dip;
      const pelvisY = 0.36 - 0.03 * d;
      const elbowY = Math.max(0.10, (chestY + 0.06) * 0.58);
      return makePose(
        { x: -0.32, y: chestY, z: 0 },
        { x: 0.30, y: pelvisY, z: 0 },
        {
          headOffset: { x: -0.22, y: 0.09, z: 0 },
          shoulderWidth: 0.22,
          hipWidth: 0.15,
          elbowL: { x: -0.18 + 0.11 * d, y: elbowY, z: 0.25 + 0.04 * d },
          elbowR: { x: -0.18 + 0.11 * d, y: elbowY, z: -(0.25 + 0.04 * d) },
          wristL: { x: -0.34, y: 0.06, z: 0.22 },
          wristR: { x: -0.34, y: 0.06, z: -0.22 },
          kneeL: { x: 0.16, y: 0.09, z: 0.17 },
          kneeR: { x: 0.16, y: 0.09, z: -0.17 },
          ankleL: { x: 0.52, y: 0.11, z: 0.17 },
          ankleR: { x: 0.52, y: 0.11, z: -0.17 },
          activeParts: ['quads', 'core', 'shoulders'],
          jawAngleDeg,
        }
      );
    }

    // 5. LEOPARD: Narrow midline hand-and-knee alignment, horizontal parallel shins, ~55° gape
    case 'cat_leopard': {
      const dip = 0.15 * d;
      const chestY = 0.46 - dip;
      const pelvisY = 0.46 - 0.04 * d;
      const elbowY = Math.max(0.11, (chestY + 0.06) * 0.56);
      return makePose(
        { x: -0.36, y: chestY, z: 0 },
        { x: 0.34, y: pelvisY, z: 0 },
        {
          headOffset: { x: -0.22, y: 0.11, z: 0 },
          shoulderWidth: 0.19,
          hipWidth: 0.13,
          elbowL: { x: -0.22 + 0.10 * d, y: elbowY, z: 0.16 + 0.03 * d },
          elbowR: { x: -0.22 + 0.10 * d, y: elbowY, z: -(0.16 + 0.03 * d) },
          wristL: { x: -0.36, y: 0.06, z: 0.11 },
          wristR: { x: -0.36, y: 0.06, z: -0.11 },
          kneeL: { x: 0.28, y: 0.10, z: 0.11 },
          kneeR: { x: 0.28, y: 0.10, z: -0.11 },
          ankleL: { x: 0.64, y: 0.12, z: 0.11 },
          ankleR: { x: 0.64, y: 0.12, z: -0.11 },
          activeParts: ['core', 'back', 'chest'],
          jawAngleDeg,
        }
      );
    }

    // 6. CHEETAH: Long-lever extended spine, hands set forward of shoulders, elbows back, horizontal shins, ~35° snarl
    case 'cat_cheetah': {
      const dip = 0.15 * d;
      const chestY = 0.44 - dip;
      const pelvisY = 0.46 - 0.04 * d;
      const elbowY = Math.max(0.11, (chestY + 0.06) * 0.56);
      return makePose(
        { x: -0.34, y: chestY, z: 0 },
        { x: 0.40, y: pelvisY, z: 0 },
        {
          headOffset: { x: -0.23, y: 0.10, z: 0 },
          shoulderWidth: 0.20,
          hipWidth: 0.13,
          elbowL: { x: -0.40 + 0.09 * d, y: elbowY, z: 0.22 + 0.03 * d },
          elbowR: { x: -0.40 + 0.09 * d, y: elbowY, z: -(0.22 + 0.03 * d) },
          wristL: { x: -0.56, y: 0.06, z: 0.20 },
          wristR: { x: -0.56, y: 0.06, z: -0.20 },
          kneeL: { x: 0.34, y: 0.10, z: 0.14 },
          kneeR: { x: 0.34, y: 0.10, z: -0.14 },
          ankleL: { x: 0.70, y: 0.12, z: 0.14 },
          ankleR: { x: 0.70, y: 0.12, z: -0.14 },
          activeParts: ['core', 'shoulders'],
          jawAngleDeg,
        }
      );
    }

    // 7. COUGAR: Hind-quarter dominant stance, hips higher than shoulders, horizontal shins above floor, ~35° hiss
    case 'cat_cougar': {
      const dip = 0.15 * d;
      const chestY = 0.40 - dip;
      const pelvisY = 0.56 - 0.03 * d;
      const elbowY = Math.max(0.11, (chestY + 0.06) * 0.56);
      return makePose(
        { x: -0.32, y: chestY, z: 0 },
        { x: 0.34, y: pelvisY, z: 0 },
        {
          headOffset: { x: -0.22, y: 0.11, z: 0 },
          shoulderWidth: 0.21,
          hipWidth: 0.14,
          elbowL: { x: -0.26 + 0.10 * d, y: elbowY, z: 0.24 + 0.04 * d },
          elbowR: { x: -0.26 + 0.10 * d, y: elbowY, z: -(0.24 + 0.04 * d) },
          wristL: { x: -0.42, y: 0.06, z: 0.21 },
          wristR: { x: -0.42, y: 0.06, z: -0.21 },
          kneeL: { x: 0.26, y: 0.12, z: 0.15 },
          kneeR: { x: 0.26, y: 0.12, z: -0.15 },
          ankleL: { x: 0.62, y: 0.14, z: 0.15 },
          ankleR: { x: 0.62, y: 0.14, z: -0.15 },
          activeParts: ['shoulders', 'glutes', 'quads'],
          jawAngleDeg,
        }
      );
    }

    // 2. GREAT APES & PRIMATES
    // GORILLA: Wide deep sumo squat, 45° sloped torso, vertical arms, squat-to-reach pulse
    case 'primate_gorilla': {
      const pulse = 0.12 * d;
      const pelvisY = 0.44 - pulse;
      const chestY = 0.76 - pulse * 1.15;
      const wristY = Math.max(0.08, 0.20 - pulse * 1.0);
      return makePose(
        { x: -0.18 - 0.04 * d, y: chestY, z: 0 },
        { x: 0.14, y: pelvisY, z: 0 },
        {
          headOffset: { x: -0.14, y: 0.20, z: 0 },
          elbowL: { x: -0.20 - 0.02 * d, y: (chestY + wristY) * 0.5, z: 0.24 },
          elbowR: { x: -0.20 - 0.02 * d, y: (chestY + wristY) * 0.5, z: -0.24 },
          wristL: { x: -0.20 - 0.04 * d, y: wristY, z: 0.22 },
          wristR: { x: -0.20 - 0.04 * d, y: wristY, z: -0.22 },
          kneeL: { x: -0.16, y: 0.38 - pulse * 0.5, z: 0.34 },
          kneeR: { x: -0.16, y: 0.38 - pulse * 0.5, z: -0.34 },
          ankleL: { x: 0.02, y: 0.06, z: 0.32 },
          ankleR: { x: 0.02, y: 0.06, z: -0.32 },
          activeParts: ['glutes', 'quads'],
        }
      );
    }

    // CHIMPANZEE: Staggered low crouch with diagonal rotational lunges
    case 'primate_chimp': {
      const swing = animate && phase === 'work' ? Math.sin(rep.cycle * Math.PI * 2) : 0;
      const lungeDrop = 0.08 * Math.abs(swing);
      return makePose(
        { x: -0.14 - 0.06 * Math.abs(swing), y: 0.80 - lungeDrop, z: 0.10 * swing },
        { x: 0.08, y: 0.46 - lungeDrop * 0.6, z: 0 },
        {
          headOffset: { x: -0.10, y: 0.22, z: 0.06 * swing },
          elbowL: { x: -0.28, y: 0.68 - lungeDrop, z: 0.16 - 0.22 * swing },
          elbowR: { x: 0.04, y: 0.60 - lungeDrop, z: -0.28 + 0.18 * swing },
          wristL: { x: -0.44, y: 0.52 - lungeDrop, z: 0.04 - 0.36 * swing },
          wristR: { x: 0.14, y: 0.44 - lungeDrop, z: -0.32 + 0.24 * swing },
          kneeL: { x: -0.22, y: 0.38 - lungeDrop * 0.5, z: 0.24 },
          kneeR: { x: 0.16, y: 0.36 - lungeDrop * 0.5, z: -0.24 },
          ankleL: { x: -0.10, y: 0.06, z: 0.24 },
          ankleR: { x: 0.28, y: 0.06, z: -0.24 },
          activeParts: ['core', 'quads'],
        }
      );
    }

    // BONOBO: Upright single-leg balance with hip-hinge knee drives
    case 'primate_bonobo': {
      const drive = d; // 0 = leg extended back/low, 1 = high knee drive + slight hip hinge
      return makePose(
        { x: -0.06 - 0.08 * drive, y: 1.32 - 0.04 * drive, z: 0 },
        { x: 0.04, y: 0.88, z: 0 },
        {
          headOffset: { x: -0.04, y: 0.24, z: 0 },
          elbowL: { x: 0.04 - 0.16 * drive, y: 1.06, z: 0.25 },
          elbowR: { x: -0.14 + 0.18 * drive, y: 1.06, z: -0.25 },
          wristL: { x: 0.10 - 0.32 * drive, y: 0.86 + 0.18 * drive, z: 0.23 },
          wristR: { x: -0.24 + 0.28 * drive, y: 0.90 - 0.08 * drive, z: -0.23 },
          kneeL: { x: -0.02, y: 0.48, z: 0.14 },
          kneeR: { x: -0.04 - 0.26 * drive, y: 0.50 + 0.36 * drive, z: -0.16 },
          ankleL: { x: -0.02, y: 0.06, z: 0.14 },
          ankleR: { x: 0.14 - 0.42 * drive, y: 0.14 + 0.38 * drive, z: -0.16 },
          activeParts: ['glutes', 'core'],
        }
      );
    }

    // ORANGUTAN: Overhead suspension frame with scapular pull-up animations
    case 'primate_orangutan': {
      const lift = 0.18 * d;
      const chestY = 1.44 + lift;
      const pelvisY = 0.96 + lift;
      return makePose(
        { x: 0, y: chestY, z: 0 },
        { x: 0, y: pelvisY, z: 0 },
        {
          headOffset: { x: -0.05, y: 0.23, z: 0 },
          elbowL: { x: 0.04 * d, y: 1.76 + lift * 0.4, z: 0.24 + 0.08 * d },
          elbowR: { x: 0.04 * d, y: 1.76 + lift * 0.4, z: -(0.24 + 0.08 * d) },
          wristL: { x: 0, y: 2.04, z: 0.22 },
          wristR: { x: 0, y: 2.04, z: -0.22 },
          kneeL: { x: -0.03, y: 0.54 + lift, z: 0.14 },
          kneeR: { x: -0.03, y: 0.54 + lift, z: -0.14 },
          ankleL: { x: 0.02, y: 0.16 + lift, z: 0.14 },
          ankleR: { x: 0.02, y: 0.16 + lift, z: -0.14 },
          overheadBarY: 2.06,
          activeParts: ['back', 'arms'],
        }
      );
    }

    // GIBBON: Overhead suspension frame with lateral rib reach animations
    case 'primate_gibbon': {
      const sway = animate && phase === 'work' ? Math.sin(rep.cycle * Math.PI * 2) : 0.4;
      const ribZ = 0.10 * sway;
      return makePose(
        { x: 0, y: 1.44, z: 0.06 + ribZ },
        { x: 0, y: 0.96, z: -0.04 + ribZ * 1.4 },
        {
          headOffset: { x: -0.04, y: 0.23, z: 0.06 + ribZ },
          elbowL: { x: 0, y: 1.75, z: 0.26 },
          elbowR: { x: 0, y: 1.46 + 0.22 * sway, z: -0.44 - 0.12 * Math.abs(sway) },
          wristL: { x: 0, y: 2.04, z: 0.22 },
          wristR: { x: 0, y: 1.48 + 0.40 * sway, z: -0.68 - 0.14 * Math.abs(sway) },
          kneeL: { x: 0, y: 0.56, z: 0.06 + ribZ * 1.5 },
          kneeR: { x: 0, y: 0.58, z: -0.18 + ribZ * 1.5 },
          ankleL: { x: 0.04, y: 0.20, z: 0.04 + ribZ * 1.6 },
          ankleR: { x: 0.04, y: 0.24, z: -0.22 + ribZ * 1.6 },
          overheadBarY: 2.06,
          activeParts: ['back', 'core', 'arms'],
        }
      );
    }

    // 3. MEGAFAUNA & EQUINE
    // ELEPHANT: Graviportal columnar stance (straight legs & straight arms in high A-frame pike) -> pike shoulder push-ups
    case 'mega_elephant': {
      const pikeDip = 0.24 * d;
      const chestY = 0.62 - pikeDip;
      const pelvisY = 1.08 - 0.08 * d;
      // Columnar straight legs (hip -> knee -> ankle aligned); elbows flare cleanly on pike push-up
      const elbowY = Math.max(0.14, (chestY + 0.06) * 0.55);
      return makePose(
        { x: -0.28 - 0.06 * d, y: chestY, z: 0 },
        { x: 0.06, y: pelvisY, z: 0 },
        {
          headOffset: { x: -0.14, y: -0.16, z: 0 },
          elbowL: { x: -0.37 - 0.04 * d, y: elbowY, z: 0.21 + 0.09 * d },
          elbowR: { x: -0.37 - 0.04 * d, y: elbowY, z: -(0.21 + 0.09 * d) },
          wristL: { x: -0.46, y: 0.06, z: 0.21 },
          wristR: { x: -0.46, y: 0.06, z: -0.21 },
          kneeL: { x: 0.27, y: (pelvisY + 0.06) * 0.5, z: 0.16 },
          kneeR: { x: 0.27, y: (pelvisY + 0.06) * 0.5, z: -0.16 },
          ankleL: { x: 0.48, y: 0.06, z: 0.16 },
          ankleR: { x: 0.48, y: 0.06, z: -0.16 },
          activeParts: ['shoulders', 'hamstrings', 'back'],
        }
      );
    }

    // RHINOCEROS: Low horizontal flat-back hip hinge performing slow-tempo good-morning reps
    case 'mega_rhino': {
      // d = 0 starts in signature flat-back horizontal hinge, pulses up to upright good-morning & back down
      const lift = 0.34 * d;
      const chestX = -0.36 + 0.24 * d;
      const chestY = 0.88 + lift;
      return makePose(
        { x: chestX, y: chestY, z: 0 },
        { x: 0.14 - 0.08 * d, y: 0.88 + 0.04 * d, z: 0 },
        {
          headOffset: { x: -0.22 + 0.10 * d, y: 0.04 + 0.14 * d, z: 0 },
          elbowL: { x: chestX + 0.12, y: chestY - 0.20, z: 0.24 },
          elbowR: { x: chestX + 0.12, y: chestY - 0.20, z: -0.24 },
          wristL: { x: chestX + 0.26, y: chestY - 0.22, z: 0.22 },
          wristR: { x: chestX + 0.26, y: chestY - 0.22, z: -0.22 },
          kneeL: { x: 0.10, y: 0.47, z: 0.16 },
          kneeR: { x: 0.10, y: 0.47, z: -0.16 },
          ankleL: { x: 0.12, y: 0.06, z: 0.16 },
          ankleR: { x: 0.12, y: 0.06, z: -0.16 },
          activeParts: ['back', 'glutes', 'hamstrings'],
        }
      );
    }

    // HIPPOPOTAMUS: Wide sumo isometric hold with gentle pulse
    case 'mega_hippo': {
      const sink = 0.08 * d;
      return makePose(
        { x: -0.02, y: 0.94 - sink, z: 0 },
        { x: 0.04, y: 0.50 - sink, z: 0 },
        {
          headOffset: { x: -0.04, y: 0.24, z: 0 },
          elbowL: { x: -0.08, y: 0.70 - sink, z: 0.28 },
          elbowR: { x: -0.08, y: 0.70 - sink, z: -0.28 },
          wristL: { x: -0.18, y: 0.56 - sink, z: 0.18 },
          wristR: { x: -0.18, y: 0.56 - sink, z: -0.18 },
          kneeL: { x: -0.10, y: 0.42 - sink * 0.5, z: 0.38 },
          kneeR: { x: -0.10, y: 0.42 - sink * 0.5, z: -0.38 },
          ankleL: { x: -0.02, y: 0.06, z: 0.44 },
          ankleR: { x: -0.02, y: 0.06, z: -0.44 },
          activeParts: ['glutes', 'quads'],
        }
      );
    }

    // HORSE: Elevated heel (tip-toe) single-leg stance performing posterior glute kickback reps
    case 'equine_horse': {
      const kick = 0.3 + 0.7 * d; // animates leg sweeping rearward to full glute extension
      return makePose(
        { x: -0.22 - 0.04 * kick, y: 1.12 - 0.04 * kick, z: 0 },
        { x: 0.08, y: 0.92, z: 0 },
        {
          headOffset: { x: -0.16, y: 0.18, z: 0 },
          elbowL: { x: -0.24, y: 0.86, z: 0.24 },
          elbowR: { x: -0.24, y: 0.86, z: -0.24 },
          wristL: { x: -0.30, y: 0.66, z: 0.22 },
          wristR: { x: -0.30, y: 0.66, z: -0.22 },
          kneeL: { x: 0.04, y: 0.52, z: 0.14 },
          kneeR: { x: 0.16 + 0.34 * kick, y: 0.54 + 0.38 * kick, z: -0.14 },
          ankleL: { x: 0.08, y: 0.12, z: 0.14 }, // elevated heel (tip-toe stance)
          ankleR: { x: 0.22 + 0.66 * kick, y: 0.22 + 0.72 * kick, z: -0.14 },
          activeParts: ['glutes', 'hamstrings', 'calves'],
        }
      );
    }

    // 4. REPTILES, AMPHIBIANS & AVIAN
    // CROCODILE: Sprawling wide-arm posture with elbows pointing back & chest low -> horizontal parallel shins above floor
    case 'reptile_crocodile': {
      const dip = 0.10 * d;
      const chestY = 0.27 - dip;
      const pelvisY = 0.29 - 0.03 * d;
      const elbowY = Math.max(0.09, 0.18 - dip * 0.5);
      return makePose(
        { x: -0.38, y: chestY, z: 0 },
        { x: 0.36, y: pelvisY, z: 0 },
        {
          headOffset: { x: -0.24, y: 0.06, z: 0 },
          shoulderWidth: 0.24,
          hipWidth: 0.16,
          elbowL: { x: -0.22, y: elbowY, z: 0.38 + 0.04 * d },
          elbowR: { x: -0.22, y: elbowY, z: -(0.38 + 0.04 * d) },
          wristL: { x: -0.42, y: 0.06, z: 0.34 },
          wristR: { x: -0.42, y: 0.06, z: -0.34 },
          kneeL: { x: 0.20, y: 0.09, z: 0.26 },
          kneeR: { x: 0.20, y: 0.09, z: -0.26 },
          ankleL: { x: 0.54, y: 0.10, z: 0.26 },
          ankleR: { x: 0.54, y: 0.10, z: -0.26 },
          activeParts: ['chest', 'shoulders', 'core'],
        }
      );
    }

    // CHAMELEON: Poised quadruped stance with slow contralateral reach (planted leg keeps horizontal shin)
    case 'reptile_chameleon': {
      const reach = d;
      return makePose(
        { x: -0.28, y: 0.50, z: 0 },
        { x: 0.32, y: 0.48, z: 0 },
        {
          headOffset: { x: -0.22, y: 0.09, z: 0 },
          elbowL: { x: -0.22 - 0.34 * reach, y: 0.28 + 0.24 * reach, z: 0.21 },
          elbowR: { x: -0.20, y: 0.28, z: -0.22 },
          wristL: { x: -0.32 - 0.54 * reach, y: 0.06 + 0.46 * reach, z: 0.18 },
          wristR: { x: -0.32, y: 0.06, z: -0.21 },
          kneeL: { x: 0.24, y: 0.10, z: 0.16 },
          kneeR: { x: 0.28 + 0.32 * reach, y: 0.14 + 0.32 * reach, z: -0.15 },
          ankleL: { x: 0.60, y: 0.12, z: 0.16 },
          ankleR: { x: 0.60 + 0.38 * reach, y: 0.13 + 0.38 * reach, z: -0.15 },
          activeParts: ['core', 'back', 'glutes'],
        }
      );
    }

    // FROG: Deep squat bounce & ankle mobility pulses
    case 'amphibian_frog': {
      const bounce = 0.09 * d;
      return makePose(
        { x: -0.10, y: 0.72 - bounce, z: 0 },
        { x: 0.08, y: 0.30 - bounce, z: 0 },
        {
          headOffset: { x: -0.10, y: 0.22, z: 0 },
          elbowL: { x: -0.20, y: 0.44 - bounce, z: 0.22 },
          elbowR: { x: -0.20, y: 0.44 - bounce, z: -0.22 },
          wristL: { x: -0.24, y: 0.28 - bounce, z: 0.12 },
          wristR: { x: -0.24, y: 0.28 - bounce, z: -0.12 },
          kneeL: { x: -0.20, y: 0.34 - bounce * 0.4, z: 0.32 },
          kneeR: { x: -0.20, y: 0.34 - bounce * 0.4, z: -0.32 },
          ankleL: { x: -0.02, y: 0.06, z: 0.26 },
          ankleR: { x: -0.02, y: 0.06, z: -0.26 },
          activeParts: ['quads', 'glutes', 'calves'],
        }
      );
    }

    // WARM-UP 1: Wrist Circles & Finger Extensions (upright unloaded prep)
    case 'warmup_wrist_circles': {
      const ang = (timeSec % 3.6) * ((Math.PI * 2) / 3.6);
      const circleX = Math.cos(ang) * 0.05;
      const circleY = Math.sin(ang) * 0.05;
      return makePose(
        { x: 0, y: 1.38, z: 0 },
        { x: 0, y: 0.92, z: 0 },
        {
          headOffset: { x: -0.04, y: 0.24, z: 0 },
          elbowL: { x: -0.14, y: 1.12, z: 0.24 },
          elbowR: { x: -0.14, y: 1.12, z: -0.24 },
          wristL: { x: -0.34 + circleX, y: 1.14 + circleY, z: 0.22 },
          wristR: { x: -0.34 - circleX, y: 1.14 + circleY, z: -0.22 },
          kneeL: { x: -0.02, y: 0.48, z: 0.14 },
          kneeR: { x: -0.02, y: 0.48, z: -0.14 },
          ankleL: { x: 0.02, y: 0.06, z: 0.14 },
          ankleR: { x: 0.02, y: 0.06, z: -0.14 },
          activeParts: ['arms', 'shoulders'],
        }
      );
    }

    // WARM-UP 2: Quadruped Spinal Waves (gentle cat-cow spinal mobility)
    case 'warmup_spinal_waves': {
      const wave = 0.09 * Math.sin((timeSec / 3.6) * Math.PI * 2);
      return makePose(
        { x: -0.32, y: 0.52 + wave, z: 0 },
        { x: 0.30, y: 0.50 - wave * 0.65, z: 0 },
        {
          headOffset: { x: -0.20, y: 0.14 - wave * 0.6, z: 0 },
          elbowL: { x: -0.24, y: 0.30, z: 0.21 },
          elbowR: { x: -0.24, y: 0.30, z: -0.21 },
          wristL: { x: -0.32, y: 0.06, z: 0.21 },
          wristR: { x: -0.32, y: 0.06, z: -0.21 },
          kneeL: { x: 0.24, y: 0.10, z: 0.16 },
          kneeR: { x: 0.24, y: 0.10, z: -0.16 },
          ankleL: { x: 0.60, y: 0.11, z: 0.16 },
          ankleR: { x: 0.60, y: 0.11, z: -0.16 },
          activeParts: ['core', 'back'],
        }
      );
    }

    // WARM-UP 3: Scapular Shoulder Shrugs (straight-arm serratus protraction/retraction)
    case 'warmup_scapular_shrugs': {
      const glide = 0.08 * d;
      const chestY = 0.54 - glide;
      return makePose(
        { x: -0.34, y: chestY, z: 0 },
        { x: 0.32, y: 0.52, z: 0 },
        {
          headOffset: { x: -0.21, y: 0.12, z: 0 },
          elbowL: { x: -0.24, y: (chestY + 0.06) * 0.54, z: 0.22 },
          elbowR: { x: -0.24, y: (chestY + 0.06) * 0.54, z: -0.22 },
          wristL: { x: -0.34, y: 0.06, z: 0.22 },
          wristR: { x: -0.34, y: 0.06, z: -0.22 },
          kneeL: { x: 0.26, y: 0.10, z: 0.16 },
          kneeR: { x: 0.26, y: 0.10, z: -0.16 },
          ankleL: { x: 0.62, y: 0.11, z: 0.16 },
          ankleR: { x: 0.62, y: 0.11, z: -0.16 },
          activeParts: ['shoulders', 'back'],
        }
      );
    }

    // COOL-DOWN 1: Thoracic Spinal Twist (gentle upper-back rotation)
    case 'cooldown_thoracic_twist': {
      const twist = Math.sin((timeSec / 3.6) * Math.PI * 2);
      return makePose(
        { x: 0, y: 1.12, z: 0 },
        { x: 0.02, y: 0.68, z: 0 },
        {
          headOffset: { x: -0.05, y: 0.22, z: 0.08 * twist },
          elbowL: { x: -0.18 + 0.18 * twist, y: 1.12, z: 0.30 },
          elbowR: { x: -0.18 - 0.18 * twist, y: 1.12, z: -0.30 },
          wristL: { x: -0.32 + 0.32 * twist, y: 1.14, z: 0.34 },
          wristR: { x: -0.32 - 0.32 * twist, y: 1.14, z: -0.34 },
          kneeL: { x: -0.24, y: 0.16, z: 0.18 },
          kneeR: { x: -0.24, y: 0.16, z: -0.18 },
          ankleL: { x: 0.08, y: 0.06, z: 0.18 },
          ankleR: { x: 0.08, y: 0.06, z: -0.18 },
          activeParts: ['back', 'core'],
        }
      );
    }

    // COOL-DOWN 2: Hip-Flexor & Quad Decompression (gentle half-kneeling stretch)
    case 'cooldown_hip_flexor': {
      const shift = 0.09 * d;
      return makePose(
        { x: -0.06 - shift, y: 1.16, z: 0 },
        { x: -0.02 - shift, y: 0.72, z: 0 },
        {
          headOffset: { x: -0.06, y: 0.22, z: 0 },
          elbowL: { x: -0.06 - shift, y: 0.90, z: 0.24 },
          elbowR: { x: -0.06 - shift, y: 0.90, z: -0.24 },
          wristL: { x: -0.04 - shift, y: 0.70, z: 0.22 },
          wristR: { x: -0.04 - shift, y: 0.70, z: -0.22 },
          kneeL: { x: -0.36 - shift * 0.4, y: 0.48, z: 0.15 },
          kneeR: { x: 0.28, y: 0.10, z: -0.15 },
          ankleL: { x: -0.38, y: 0.06, z: 0.15 },
          ankleR: { x: 0.56, y: 0.06, z: -0.15 },
          activeParts: ['quads', 'glutes'],
        }
      );
    }

    // CRANE / HERON: Single-leg balance with wide horizontal arm span performing reverse-fly upper-back pulses
    case 'avian_crane':
    default: {
      if (group === 'BigCats') {
        return getAnimatedPose3D('cat_jaguar', group, wristLoadScore, phase, timeSec, null, animate);
      }
      if (group === 'Primates') {
        return getAnimatedPose3D('primate_gorilla', group, wristLoadScore, phase, timeSec, null, animate);
      }
      if (group === 'Megafauna') {
        return getAnimatedPose3D('mega_elephant', group, wristLoadScore, phase, timeSec, null, animate);
      }
      // Reverse-fly pulse: arms sweep from slightly forward (-0.22) back into scapular pinch (+0.18)
      const flyBack = -0.18 + 0.36 * d;
      return makePose(
        { x: 0, y: 1.38, z: 0 },
        { x: 0, y: 0.92, z: 0 },
        {
          headOffset: { x: -0.04, y: 0.24, z: 0 },
          elbowL: { x: flyBack * 0.65, y: 1.38, z: 0.48 },
          elbowR: { x: flyBack * 0.65, y: 1.38, z: -0.48 },
          wristL: { x: flyBack, y: 1.40, z: 0.76 },
          wristR: { x: flyBack, y: 1.40, z: -0.76 },
          kneeL: { x: 0, y: 0.48, z: 0.14 },
          kneeR: { x: -0.34, y: 0.90, z: -0.14 },
          ankleL: { x: 0, y: 0.06, z: 0.14 },
          ankleR: { x: -0.32, y: 0.52, z: -0.14 },
          activeParts: ['shoulders', 'back', 'calves'],
        }
      );
    }
  }
}
