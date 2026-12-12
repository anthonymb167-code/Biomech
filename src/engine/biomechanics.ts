export type AnimalGroup = 'BigCats' | 'Primates' | 'Megafauna' | 'ReptilesAvian';
export type TrainingMode = 'PlanA_Strict' | 'PlanB_Adapted';
export type EquipmentMode = 'Bodyweight' | 'GymWeights';
export type AdaptationPhase = 'Foundation' | 'Conditioning' | 'Endurance' | 'Mastery';
export type FeedbackRating = 'easy' | 'solid' | 'fatigued' | 'joint_strain';
export type MuscleFocus = 'core' | 'shoulders' | 'glutes' | 'hamstrings';

export interface CustomJoints {
  shoulderY: number;
  hipY: number;
  kneeBend: number;
  activeMuscle: MuscleFocus;
}

export interface MovementDefinition {
  movementId: string;
  species: string;
  name: string;
  group: AnimalGroup;
  wristLoadScore: number; // 1 (Unloaded) to 5 (Maximum Wrist Load)
  focusMuscles: string;
  gymEquivalent: string;
  biomechanicalNote: string;
  strictCue: string;
  adaptedCue: string;
  gymCue: string;
  createdByUserId?: string | null;
  customJoints?: CustomJoints | null;
}

export interface MovementProgression extends MovementDefinition {
  phase: AdaptationPhase;
  workSeconds: number;
  restSeconds: number;
  cleanSessionsCompleted: number;
  lastFeedback?: FeedbackRating | null;
  updatedAt?: string;
}

export interface CircuitStep {
  round: number;
  stepOrder: number;
  movementId: string;
  species: string;
  name: string;
  group: AnimalGroup;
  wristLoadScore: number;
  focusMuscles: string;
  gymEquivalent: string;
  phase: AdaptationPhase;
  workSeconds: number;
  restSeconds: number;
  activeCue: string;
  gymCue: string;
  wristSafetyFlag: boolean;
  customJoints?: CustomJoints | null;
}

export interface DailyWorkoutCircuit {
  mode: TrainingMode;
  equipmentMode: EquipmentMode;
  totalEstimatedSeconds: number;
  totalWorkSeconds: number;
  totalRestSeconds: number;
  rounds: number;
  steps: CircuitStep[];
}

export interface SessionLogEntry {
  sessionId: string;
  userId: string;
  mode: TrainingMode;
  roundsCompleted: number;
  totalDurationSeconds: number;
  jointDiscomfortFlagged: boolean;
  movementsRated: number;
  completedAt: string;
}

export interface PrepPhaseStep {
  stepId: string;
  movementId: string;
  name: string;
  subtitle: string;
  group: AnimalGroup;
  durationSeconds: number;
  focusMuscles: string;
  activeCue: string;
  phaseKind: 'warmup' | 'cooldown';
}

export const WARMUP_PREP_STEPS: PrepPhaseStep[] = [
  {
    stepId: 'prep_wrist_circles',
    movementId: 'warmup_wrist_circles',
    name: 'Wrist Circles & Finger Extensions',
    subtitle: 'Warm-Up 1 of 3 · Unloaded Upright Tendon Prep',
    group: 'Primates',
    durationSeconds: 60,
    focusMuscles: 'Wrist Flexors · Forearm Extensors · Finger Tendons',
    activeCue:
      'Stand upright with wrists unloaded. Roll both wrists slowly through full 360° circles for 30s, then alternate crisp open-palm finger extensions and light fist squeezes for 30s.',
    phaseKind: 'warmup',
  },
  {
    stepId: 'prep_spinal_waves',
    movementId: 'warmup_spinal_waves',
    name: 'Quadruped Spinal Waves',
    subtitle: 'Warm-Up 2 of 3 · Gentle Cat-Cow Spinal Mobility',
    group: 'BigCats',
    durationSeconds: 60,
    focusMuscles: 'Thoracic Spine · Segmental Core Control · Lumbar Mobility',
    activeCue:
      'Kneel comfortably with soft elbows under shoulders. Articulate vertebra-by-vertebra from gentle cat arch (exhale) into smooth cow extension (inhale) without forcing neck range.',
    phaseKind: 'warmup',
  },
  {
    stepId: 'prep_scapular_shrugs',
    movementId: 'warmup_scapular_shrugs',
    name: 'Scapular Shoulder Shrugs',
    subtitle: 'Warm-Up 3 of 3 · Straight-Arm Serratus Activation',
    group: 'BigCats',
    durationSeconds: 60,
    focusMuscles: 'Serratus Anterior · Lower Traps · Shoulder Capsule',
    activeCue:
      'Keep elbows locked straight on padded knees or elevated blocks; sink chest between shoulder blades (inhale), then push the floor away to protract scapulae cleanly (exhale).',
    phaseKind: 'warmup',
  },
];

export const COOLDOWN_DECOMPRESSION_STEPS: PrepPhaseStep[] = [
  {
    stepId: 'cool_thoracic_twist',
    movementId: 'cooldown_thoracic_twist',
    name: 'Thoracic Spinal Twist',
    subtitle: 'Cool-Down 1 of 2 · Ribcage & Mid-Back Unwind',
    group: 'Primates',
    durationSeconds: 60,
    focusMuscles: 'Thoracic Rotators · Obliques · Intercostals',
    activeCue:
      'Sit tall or kneel upright; rotate smoothly through the upper ribcage toward each side on a slow nasal exhale—never crank the lower back.',
    phaseKind: 'cooldown',
  },
  {
    stepId: 'cool_hip_flexor',
    movementId: 'cooldown_hip_flexor',
    name: 'Hip-Flexor & Quad Decompression',
    subtitle: 'Cool-Down 2 of 2 · Anterior Hip Release',
    group: 'Megafauna',
    durationSeconds: 60,
    focusMuscles: 'Iliopsoas · Rectus Femoris · Pelvic Alignment',
    activeCue:
      'Step into a gentle half-kneeling lunge with pelvis tucked upright; breathe calmly into the front of the trailing hip for 30s per side.',
    phaseKind: 'cooldown',
  },
];

export const ANIMAL_GROUP_LABELS: Record<AnimalGroup, string> = {
  BigCats: 'Big Cats',
  Primates: 'Great Apes & Primates',
  Megafauna: 'Megafauna & Equine',
  ReptilesAvian: 'Reptiles, Amphibians & Avian',
};

export const GROUP_ROTATION_ORDER: AnimalGroup[] = [
  'BigCats',       // 1. High Core & Upper-Body Load
  'Primates',      // 2. Lower-Body Squat / Overhead Traction (Wrist Recovery)
  'ReptilesAvian', // 3. Rotational Stability / Single-Leg Balance
  'Megafauna',     // 4. Posterior Chain Stretch / Hip Hinge
];

export const PHASE_CONFIG: Record<
  AdaptationPhase,
  {
    baseWorkSec: number;
    maxWorkSec: number;
    stepIncreaseSec: number;
    requiredCleanSessions: number;
  }
> = {
  Foundation: { baseWorkSec: 15, maxWorkSec: 25, stepIncreaseSec: 5, requiredCleanSessions: 3 },
  Conditioning: { baseWorkSec: 25, maxWorkSec: 45, stepIncreaseSec: 5, requiredCleanSessions: 4 },
  Endurance: { baseWorkSec: 45, maxWorkSec: 75, stepIncreaseSec: 10, requiredCleanSessions: 5 },
  Mastery: { baseWorkSec: 75, maxWorkSec: 120, stepIncreaseSec: 15, requiredCleanSessions: 6 },
};

export function getPhaseThreshold(phase: AdaptationPhase, wristLoadScore: number): number {
  const config = PHASE_CONFIG[phase];
  const tendonSafetyBuffer = wristLoadScore >= 4 ? 2 : 0;
  return config.requiredCleanSessions + tendonSafetyBuffer;
}

export function progressBiologicalAdaptation(
  state: MovementProgression,
  feedback: FeedbackRating
): MovementProgression {
  const config = PHASE_CONFIG[state.phase];

  if (feedback === 'joint_strain') {
    return {
      ...state,
      workSeconds: Math.max(15, state.workSeconds - 10),
      restSeconds: Math.min(45, state.restSeconds + 10),
      cleanSessionsCompleted: 0,
      lastFeedback: feedback,
      updatedAt: new Date().toISOString(),
    };
  }

  if (feedback === 'fatigued') {
    return {
      ...state,
      cleanSessionsCompleted: 0,
      lastFeedback: feedback,
      updatedAt: new Date().toISOString(),
    };
  }

  const nextStreak = state.cleanSessionsCompleted + 1;
  const threshold = getPhaseThreshold(state.phase, state.wristLoadScore);

  if (nextStreak >= threshold && feedback === 'easy') {
    const nextWork = state.workSeconds + config.stepIncreaseSec;

    if (nextWork > config.maxWorkSec) {
      const nextPhaseMap: Record<AdaptationPhase, AdaptationPhase> = {
        Foundation: 'Conditioning',
        Conditioning: 'Endurance',
        Endurance: 'Mastery',
        Mastery: 'Mastery',
      };
      const nextPhase = nextPhaseMap[state.phase];
      return {
        ...state,
        phase: nextPhase,
        workSeconds: Math.min(120, nextWork),
        restSeconds: Math.max(10, state.restSeconds - 5),
        cleanSessionsCompleted: 0,
        lastFeedback: feedback,
        updatedAt: new Date().toISOString(),
      };
    }

    return {
      ...state,
      workSeconds: nextWork,
      cleanSessionsCompleted: 0,
      lastFeedback: feedback,
      updatedAt: new Date().toISOString(),
    };
  }

  return {
    ...state,
    cleanSessionsCompleted: nextStreak,
    lastFeedback: feedback,
    updatedAt: new Date().toISOString(),
  };
}

export function generateBalancedCircuit(
  userMovements: MovementProgression[],
  mode: TrainingMode = 'PlanB_Adapted',
  targetRounds: number = 3,
  equipmentMode: EquipmentMode = 'Bodyweight'
): DailyWorkoutCircuit {
  const safeRounds = Math.min(Math.max(Math.floor(targetRounds) || 1, 1), 6);

  const groupedPool: Record<AnimalGroup, MovementProgression[]> = {
    BigCats: [],
    Primates: [],
    Megafauna: [],
    ReptilesAvian: [],
  };

  for (const item of userMovements) {
    groupedPool[item.group].push(item);
  }

  for (const group of GROUP_ROTATION_ORDER) {
    groupedPool[group].sort((a, b) => {
      const aCustom = a.createdByUserId ? 1 : 0;
      const bCustom = b.createdByUserId ? 1 : 0;
      if (bCustom !== aCustom) return bCustom - aCustom;
      return b.cleanSessionsCompleted - a.cleanSessionsCompleted;
    });
  }

  const steps: CircuitStep[] = [];
  let totalWorkSeconds = 0;
  let totalRestSeconds = 0;

  for (let round = 1; round <= safeRounds; round++) {
    GROUP_ROTATION_ORDER.forEach((group, index) => {
      const pool = groupedPool[group];
      if (pool.length === 0) return;

      const selected = pool[(round - 1) % pool.length];

      const adjustedWorkSec =
        mode === 'PlanA_Strict' && selected.wristLoadScore >= 4 && selected.phase === 'Foundation'
          ? Math.min(selected.workSeconds, 25)
          : selected.workSeconds;

      const adjustedRestSec =
        mode === 'PlanA_Strict' && selected.wristLoadScore >= 4
          ? selected.restSeconds + 5
          : selected.restSeconds;

      const bodyweightCue = mode === 'PlanA_Strict' ? selected.strictCue : selected.adaptedCue;
      const gymFallbackCue = selected.gymCue || bodyweightCue;
      const activeCue = equipmentMode === 'GymWeights' ? gymFallbackCue : bodyweightCue;

      steps.push({
        round,
        stepOrder: index + 1,
        movementId: selected.movementId,
        species: selected.species,
        name: selected.name,
        group: selected.group,
        wristLoadScore: selected.wristLoadScore,
        focusMuscles: selected.focusMuscles,
        gymEquivalent: selected.gymEquivalent || 'Custom Isometric Stance',
        phase: selected.phase,
        workSeconds: adjustedWorkSec,
        restSeconds: adjustedRestSec,
        activeCue,
        gymCue: gymFallbackCue,
        wristSafetyFlag: selected.wristLoadScore >= 4,
        customJoints: selected.customJoints ?? null,
      });

      totalWorkSeconds += adjustedWorkSec;
      totalRestSeconds += adjustedRestSec;
    });
  }

  return {
    mode,
    equipmentMode,
    totalEstimatedSeconds: totalWorkSeconds + totalRestSeconds,
    totalWorkSeconds,
    totalRestSeconds,
    rounds: safeRounds,
    steps,
  };
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs.toString().padStart(2, '0')}s`;
}

export const MASTER_MOVEMENTS: MovementDefinition[] = [
  // 1. BIG CATS COLLECTION (7 SPECIES)
  {
    movementId: 'cat_jaguar',
    species: 'Jaguar',
    name: 'Jaguar Ultra-Low Grounded Hover',
    group: 'BigCats',
    wristLoadScore: 5,
    focusMuscles: 'Isometric Quads · Lower Abs · Scapular Press',
    gymEquivalent: 'Locked Horizontal Ab-Rollouts & Oblique Push-Ups',
    biomechanicalNote:
      'Models the jaguar’s compact, ultra-low center of gravity with a deep hind-leg Z-bend. Lock into the grounded frame first, then execute controlled fixed-stance push-ups or horizontal ab-rollouts with a ~55° focused silent roar on press-up.',
    strictCue:
      'Lock into compact low frame with deep hind-leg Z-bend and palms flat; lower with control (inhale), press up smoothly with a relaxed ~55° silent roar exhale—never force the TMJ or hold breath.',
    adaptedCue:
      'Grip parallettes or push-up bars for neutral wrists; keep knees hovering 2 inches off mat in the deep Z-bend while performing fixed-stance push-ups with relaxed jaw exhale.',
    gymCue:
      'Lock into the low Z-bent jaguar stance gripping an ab-wheel or neutral hex dumbbells; roll slightly forward (inhale) and crunch/press back to start with a relaxed ~55° exhale.',
  },
  {
    movementId: 'cat_tiger',
    species: 'Tiger',
    name: 'Tiger Deep Bent-Arm Stalk',
    group: 'BigCats',
    wristLoadScore: 5,
    focusMuscles: 'Lats · Mid-Pectorals · Throat & Core Bracing',
    gymEquivalent: 'Locked Deep Bent-Arm Push-Ups & Dumbbell Rows',
    biomechanicalNote:
      'Captures the tiger’s long, deep muscular torso and slightly lower shoulder height. Lock the extended horizontal frame first, then perform fixed-stance push-ups or rows with a ~65° deep roar exhale.',
    strictCue:
      'Set long muscular torso with shoulders slightly lower than spine; tuck elbows 45° to lower (inhale) and press up smoothly into a ~65° wide silent roar exhale—keep jaw and throat relaxed.',
    adaptedCue:
      'Elevate hands on sturdy parallettes or a low bench in the long tiger frame to offload wrist extension while maintaining lat tension and relaxed ~65° exhale.',
    gymCue:
      'Anchor the long horizontal tiger torso over hex dumbbells or low barbell; alternate deep 45°-tucked push-ups with tight lat rows on a ~65° relaxed roar exhale.',
  },
  {
    movementId: 'cat_smilodon',
    species: 'Smilodon Populator',
    name: 'Smilodon Heavy Isometric Brace',
    group: 'BigCats',
    wristLoadScore: 5,
    focusMuscles: 'Anterior Delts · Triceps · Upper Abs',
    gymEquivalent: 'Locked Quadruped Heavy Renegade Rows',
    biomechanicalNote:
      'Models the saber-tooth’s high, heavy front-loaded shoulders stacked directly over wrists and shorter compact Z-bent hind legs—ideal for locked quadruped renegade rows or heavy front-loaded push-ups with an ~85° wide jaw hinge.',
    strictCue:
      'Lock high shoulders stacked vertically over palms with compact Z-bent hind legs; bend elbows rearward to lower (inhale), press through anterior delts & triceps with an ~85° wide relaxed silent roar exhale.',
    adaptedCue:
      'Perform on neutral-grip push-up handles or elevated blocks in the front-loaded frame for 15-second sets; open jaw softly on exhale without straining the TMJ.',
    gymCue:
      'Stack front-loaded shoulders vertically over a pair of heavy hex dumbbells in the compact Z-bent frame; pull alternating renegade rows tight to ribs with an ~85° relaxed silent roar exhale.',
  },
  {
    movementId: 'cat_lion',
    species: 'Lion',
    name: 'Lion Elevated Chest & Core Hold',
    group: 'BigCats',
    wristLoadScore: 4,
    focusMuscles: 'Upper Chest · Serratus Anterior · Throat & Core',
    gymEquivalent: 'Locked Quadruped Heavy Renegade Rows & Chest Press',
    biomechanicalNote:
      'Reflects the lion’s tall, proud chest stance with a level spine and wide shoulder base, mapping cleanly to locked quadruped renegade rows or upper-chest push-ups with a ~65° deep roar exhale.',
    strictCue:
      'Set tall proud chest, wide shoulder base, and level spine first; lower chest toward floor (inhale), press tall through upper chest & serratus with a ~65° relaxed silent roar exhale.',
    adaptedCue:
      'Elevate hands on blocks or dumbbells for straight wrist alignment in the proud chest frame; keep neck neutral and jaw unforced during exhale.',
    gymCue:
      'Grip dumbbells in the tall proud-chest lion base with level spine; drive alternating heavy renegade rows and wide chest presses while keeping wrists neutral and exhaling ~65°.',
  },
  {
    movementId: 'cat_leopard',
    species: 'Leopard',
    name: 'Leopard Coiled Oblique Reach',
    group: 'BigCats',
    wristLoadScore: 4,
    focusMuscles: 'Anti-Rotation Core · Obliques · Serratus',
    gymEquivalent: 'Locked Narrow-Grip Push-Ups & Plank Pull-Throughs',
    biomechanicalNote:
      'Models the leopard’s narrow midline hand-and-foot alignment requiring crisp anti-rotation core control during fixed-stance push-ups or weighted plank pull-throughs and a ~55° focused exhale.',
    strictCue:
      'Align hands and feet close to the centerline; resist hip sway as you lower (inhale) and press back up with a relaxed ~55° silent roar exhale—never clench jaw or hold breath.',
    adaptedCue:
      'Grip parallettes slightly wider than midline or drop knees lightly to a pad while keeping anti-rotation core stiffness and relaxed ~55° jaw exhale.',
    gymCue:
      'Place hands narrow on a kettlebell/dumbbell centerline; press narrow-grip push-ups or drag a light weight plate across the midline without hip rotation (~55° exhale).',
  },
  {
    movementId: 'cat_cheetah',
    species: 'Cheetah',
    name: 'Cheetah Long-Lever Sprint Plank',
    group: 'BigCats',
    wristLoadScore: 4,
    focusMuscles: 'Deep Abdominals · Anterior Chain · Shoulders',
    gymEquivalent: 'Locked Horizontal Ab-Rollouts & Long-Lever Crunches',
    biomechanicalNote:
      'Models the cheetah’s long-lever extended spine with hands set ahead of the shoulders for high abdominal tension during push-ups or horizontal ab-rollouts, paired with a ~35° narrow hiss/snarl exhale.',
    strictCue:
      'Lock extended spine with palms set forward of shoulders; brace hard on descent (inhale) and press through long levers with a controlled ~35° hiss exhale—keep TMJ soft.',
    adaptedCue:
      'Perform long-lever push-ups from elevated handles or transition to extended forearm-to-palm pulses to spare wrists while holding abdominal tension.',
    gymCue:
      'Grip an ab-wheel or barbell set forward of shoulders in the long-lever cheetah frame; roll forward under braced control (inhale) and crunch back via deep abs (~35° exhale).',
  },
  {
    movementId: 'cat_cougar',
    species: 'Cougar',
    name: 'Cougar Loaded Hind-Quarter Crouch',
    group: 'BigCats',
    wristLoadScore: 3,
    focusMuscles: 'Anterior Delts · Glutes · Quads',
    gymEquivalent: 'Locked Pike Dumbbell Push-Ups & Shoulder Presses',
    biomechanicalNote:
      'Models the cougar’s hind-quarter dominant stance with hips set higher than shoulders, pitching load forward into shoulder-biased push-ups with a ~35° narrow snarl exhale.',
    strictCue:
      'Set hips slightly higher than shoulders to pitch weight forward; lower into the shoulder-biased push-up (inhale) and drive up with a relaxed ~35° hiss exhale without holding breath.',
    adaptedCue:
      'Elevate hands on parallettes or a low step in the hips-high cougar frame to reduce wrist angle while keeping forward shoulder loading.',
    gymCue:
      'Set neutral-grip dumbbell handles under shoulders with hips elevated higher than the torso; press shoulder-biased pike push-ups cleanly on each ~35° exhale.',
  },

  // 2. GREAT APES & PRIMATES COLLECTION (5 SPECIES)
  {
    movementId: 'primate_gorilla',
    species: 'Gorilla',
    name: 'Gorilla Wide Lateral Squat',
    group: 'Primates',
    wristLoadScore: 1,
    focusMuscles: 'Glutes · Hip Adductors · Quads (Wrists Free)',
    gymEquivalent: 'Locked Forward-Hinged Sumo Squat / Dumbbell Goblet Squat',
    biomechanicalNote:
      'Models the gorilla’s wide deep sumo squat with a 45-degree sloped torso and vertically hanging arms, transforming directly into a locked forward-hinged sumo or dumbbell goblet squat.',
    strictCue:
      'Wide deep sumo squat, torso sloped 45 degrees forward, arms hanging vertically; pulse into a light fingertip floor touch without bearing weight on knuckles, then drive back up.',
    adaptedCue:
      'Pulse within a comfortable squat depth and touch hands lightly onto yoga blocks or shin height instead of the floor.',
    gymCue:
      'Hold a dumbbell or kettlebell vertically in the wide 45°-sloped gorilla sumo frame; lower smoothly toward the mat without rounding spine and drive through hips (Goblet Squat).',
  },
  {
    movementId: 'primate_chimp',
    species: 'Chimpanzee',
    name: 'Chimpanzee Diagonal Swing Reach',
    group: 'Primates',
    wristLoadScore: 2,
    focusMuscles: 'Rotational Core · Quads · Hip Mobility',
    gymEquivalent: 'Locked Staggered Dumbbell Lunges & Diagonal Chops',
    biomechanicalNote:
      'Staggered low crouch performing dynamic diagonal rotational lunges that unwind thoracic and hip stiffness—pairs with light dumbbell chops in gym mode.',
    strictCue:
      'Sink into a staggered low crouch and drive diagonal rotational lunges, sweeping the opposite arm across the torso cleanly on each rep.',
    adaptedCue:
      'Shorten lunge depth and sweep across chest height with smooth controlled breathing and zero floor hand load.',
    gymCue:
      'Hold a single dumbbell or weight plate in the staggered low chimp crouch; drive rotational diagonal lunges and cross-body sweeps under control.',
  },
  {
    movementId: 'primate_bonobo',
    species: 'Bonobo',
    name: 'Bonobo Upright Hip-Hinge Stride',
    group: 'Primates',
    wristLoadScore: 1,
    focusMuscles: 'Glute Medius · Hip Flexors · Upright Balance',
    gymEquivalent: 'Locked Single-Leg Dumbbell Knee Drives & Hip Hinges',
    biomechanicalNote:
      'Upright single-leg balance with dynamic hip-hinge knee drives to train pelvic stability while wrists remain unloaded.',
    strictCue:
      'Stand tall on one leg, hinge slightly at the hip, then drive the opposite knee smoothly upward to hip height with contralateral arm swing.',
    adaptedCue:
      'Tap the free toe lightly on the floor between knee drives or keep fingertips near a wall for balance support.',
    gymCue:
      'Hold a light dumbbell in the opposite hand in upright single-leg bonobo balance; hinge subtly at the hip and drive the knee cleanly to hip height.',
  },
  {
    movementId: 'primate_orangutan',
    species: 'Orangutan',
    name: 'Orangutan Overhead Hang Traction',
    group: 'Primates',
    wristLoadScore: 1,
    focusMuscles: 'Grip Strength · Lower Traps · Spine Decompression',
    gymEquivalent: 'Locked Overhead Bar Pull-Ups & Hanging Knee-to-Chest Sit-Ups',
    biomechanicalNote:
      'Overhead suspension frame animating rhythmic scapular pull-ups and hanging knee-to-chest sit-ups on a pull-up bar to decompress the spine and build vertical pulling & core power.',
    strictCue:
      'Hang from pull-up bar with straight arms, inhale in full dead-hang traction, then exhale to depress shoulder blades in smooth scapular pull-ups.',
    adaptedCue:
      'Keep toes lightly touching floor or use band assistance for scapular pull-ups, or perform overhead doorway lat pulls.',
    gymCue:
      'Grip the overhead pull-up bar shoulder-width; combine strict vertical bar pull-ups with controlled hanging sit-ups (knee-to-chest raises) while maintaining full suspension alignment.',
  },
  {
    movementId: 'primate_gibbon',
    species: 'Gibbon',
    name: 'Gibbon Lateral Rib Swing & Reach',
    group: 'Primates',
    wristLoadScore: 1,
    focusMuscles: 'Serratus · Lats · Lateral Obliques',
    gymEquivalent: 'Locked Overhead Bar Pull-Ups & Hanging Oblique Raises',
    biomechanicalNote:
      'Overhead suspension frame animating lateral pull-ups and hanging oblique sit-up swings modeled after arboreal brachiation.',
    strictCue:
      'From overhead bar or tall reach, glide the ribcage smoothly side to side with slow scapular engagement and controlled arm reaches.',
    adaptedCue:
      'Keep feet planted in a shoulder-width stance while reaching overhead and sweeping ribs laterally against a doorframe.',
    gymCue:
      'Hang wide on the overhead pull-up bar; perform alternating side-to-side bar pull-ups or hanging oblique knee-to-elbow raises with zero swing momentum.',
  },

  // 3. MEGAFAUNA & EQUINE COLLECTION (4 SPECIES)
  {
    movementId: 'mega_elephant',
    species: 'Elephant',
    name: 'Elephant Straight-Leg Pike Walk',
    group: 'Megafauna',
    wristLoadScore: 2,
    focusMuscles: 'Anterior Delts · Hamstrings · Upper Back',
    gymEquivalent: 'Locked Stiff-Legged Barbell RDLs & Pike Push-Ups',
    biomechanicalNote:
      'Graviportal columnar stance with straight legs and straight arms in a high A-frame pike, performing controlled pike shoulder push-ups or locked stiff-legged hinges.',
    strictCue:
      'Lock straight knees and straight arms into a high A-frame pike; lower crown of head toward hands (inhale) and press shoulders tall (exhale).',
    adaptedCue:
      'Soften knees slightly and elevate hands on a sturdy bench or blocks to reduce shoulder and hamstring load during pike push-ups.',
    gymCue:
      'Hold a barbell or pair of dumbbells with locked knees for stiff-legged RDL hinges, or place hands on elevated dumbbells in the straight-leg A-frame for pike shoulder presses.',
  },
  {
    movementId: 'mega_rhino',
    species: 'Rhinoceros',
    name: 'Rhino Loaded Hip-Hinge & Brace',
    group: 'Megafauna',
    wristLoadScore: 1,
    focusMuscles: 'Spinal Erectors · Glutes · Hamstrings',
    gymEquivalent: 'Locked Flat-Back Romanian Deadlifts (RDL)',
    biomechanicalNote:
      'Low horizontal flat-back hip hinge performing slow-tempo good-morning or Romanian deadlift reps to build posterior-chain power.',
    strictCue:
      'Hinge hips back into a low horizontal flat-back table with neutral neck (inhale), then drive glutes forward to stand tall (exhale).',
    adaptedCue:
      'Limit hinge depth to 45 degrees with hands resting lightly along thighs while maintaining a flat lower back.',
    gymCue:
      'Hold a barbell or dumbbells tight against thighs in the flat-back rhino hinge; push hips horizontally back (inhale) and lock glutes forward cleanly (Romanian Deadlift).',
  },
  {
    movementId: 'mega_hippo',
    species: 'Hippopotamus',
    name: 'Hippo Wide Sumo Isometric Hold',
    group: 'Megafauna',
    wristLoadScore: 1,
    focusMuscles: 'Hip Adductors · Glutes · Pelvic Stability',
    gymEquivalent: 'Locked Wide-Stance Dumbbell Goblet / Sumo Squat',
    biomechanicalNote:
      'Grounded wide-sumo stance strengthening the inner thighs and pelvic floor with controlled depth pulses—pairs naturally with heavy sumo/goblet squats.',
    strictCue:
      'Feet wide, toes angled 45 degrees out, sink hips parallel and pulse gently with an upright chest.',
    adaptedCue:
      'Hold a higher quarter-sumo stance with back lightly braced near a wall.',
    gymCue:
      'Hold a heavy dumbbell or kettlebell centered at chest/hips in the wide hippo sumo stance; sink parallel with upright torso and drive through heels (Sumo Goblet Squat).',
  },
  {
    movementId: 'equine_horse',
    species: 'Horse',
    name: 'Horse Single-Leg Glute Extension',
    group: 'Megafauna',
    wristLoadScore: 1,
    focusMuscles: 'Glute Maximus · Calves · Single-Leg Balance',
    gymEquivalent: 'Locked Tip-Toe Single-Leg Kickbacks & Standing Calf Raises',
    biomechanicalNote:
      'Elevated-heel (tip-toe) single-leg stance performing rhythmic posterior glute kickback reps and standing calf raises with zero hand weight.',
    strictCue:
      'Rise onto the ball of the standing foot with slight forward hinge, then sweep the free leg smoothly into full posterior glute kickback without lumbar arch.',
    adaptedCue:
      'Keep standing heel lightly hovering or flat and rest fingertips on a chair back during controlled kickback reps.',
    gymCue:
      'Hold dumbbells or use a light ankle cable cuff in the elevated-heel horse stance; combine controlled tip-toe standing calf raises with posterior glute kickbacks.',
  },

  // 4. REPTILES, AMPHIBIANS & AVIAN COLLECTION (4 SPECIES)
  {
    movementId: 'reptile_crocodile',
    species: 'Crocodile',
    name: 'Crocodile Low Wide Crawl',
    group: 'ReptilesAvian',
    wristLoadScore: 5,
    focusMuscles: 'Pectorals · Anterior Delts · Core Endurance',
    gymEquivalent: 'Locked Horizontal Oblique Crunches & Wide Stance Push-Ups',
    biomechanicalNote:
      'Sprawling wide-arm posture with elbows flared out and chest low to the floor, performing low sprawling push-ups and horizontal oblique crunches.',
    strictCue:
      'Flare elbows wide with chest hovering inches above the floor; lower smoothly into the wide sprawl (inhale) and press back to low hover (exhale).',
    adaptedCue:
      'Perform wide sprawling push-ups on forearms/parallettes or with knees resting lightly on a padded mat.',
    gymCue:
      'Grip wide dumbbell handles or parallettes in the low flared crocodile sprawl; perform wide stance push-ups alternating with spider-knee oblique crunches toward the elbow.',
  },
  {
    movementId: 'reptile_chameleon',
    species: 'Chameleon',
    name: 'Chameleon Slow Contralateral Reach',
    group: 'ReptilesAvian',
    wristLoadScore: 3,
    focusMuscles: 'Deep Spinal Stabilizers · Anti-Rotation Core',
    gymEquivalent: 'Locked Bird-Dog Dumbbell Reaches & Core Braces',
    biomechanicalNote:
      'Deliberate slow-motion opposite arm/leg extension reps training anti-rotation control.',
    strictCue:
      'From quadruped hover, reach opposite arm and leg smoothly for a slow count without hip tilt, then return cleanly.',
    adaptedCue:
      'Keep supporting knee resting on a padded mat (bird-dog) while extending opposite arm and leg.',
    gymCue:
      'Hold a light 2–5 lb dumbbell in the reaching hand inside the locked quadruped chameleon stance; extend opposite arm and leg slowly with zero hip tilt.',
  },
  {
    movementId: 'amphibian_frog',
    species: 'Frog',
    name: 'Frog Deep Squat & Ankle Mobility',
    group: 'ReptilesAvian',
    wristLoadScore: 1,
    focusMuscles: 'Quads · Glutes · Ankle Dorsiflexion',
    gymEquivalent: 'Locked Deep Counterweight Goblet Squats & Calf Stretches',
    biomechanicalNote:
      'Deep squat bounce and ankle-flexion opener that restores lower-body spring.',
    strictCue:
      'Heels grounded in a deep squat, elbows pressing knees gently outward, smooth vertical pulses.',
    adaptedCue:
      'Place a rolled towel under heels or hold onto a doorway frame to sit comfortably into the squat.',
    gymCue:
      'Hold a light kettlebell or weight plate close to chest as a counterbalance in the deep frog squat to open ankles and hips smoothly.',
  },
  {
    movementId: 'avian_crane',
    species: 'Crane / Heron',
    name: 'Crane Single-Leg Balance & Wing Span',
    group: 'ReptilesAvian',
    wristLoadScore: 1,
    focusMuscles: 'Rear Delts · Rhomboids · Ankle Stability',
    gymEquivalent: 'Locked Single-Leg Standing Dumbbell Reverse Flyes',
    biomechanicalNote:
      'Single-leg balance with wide horizontal arm span performing reverse-fly upper-back pulses to strengthen posture and rest wrists.',
    strictCue:
      'Balance tall on one leg with opposite knee at hip height and arms wide at shoulder level; squeeze shoulder blades back in crisp reverse-fly pulses.',
    adaptedCue:
      'Stand near a wall for light support and perform smaller reverse-fly pulses with soft elbows.',
    gymCue:
      'Hold light 3–8 lb dumbbells at shoulder span while balancing on one leg in the crane posture; squeeze scapulae together in controlled standing reverse flyes.',
  },
];
