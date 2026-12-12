import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COOLDOWN_DECOMPRESSION_STEPS,
  MASTER_MOVEMENTS,
  MovementProgression,
  WARMUP_PREP_STEPS,
  generateBalancedCircuit,
  progressBiologicalAdaptation,
} from './biomechanics';

function makeSeedCatalog(): MovementProgression[] {
  return MASTER_MOVEMENTS.map((m) => ({
    ...m,
    phase: 'Foundation',
    workSeconds: 15,
    restSeconds: 25,
    cleanSessionsCompleted: 0,
  }));
}

test('MASTER_MOVEMENTS covers all 20 postures across 4 animal groups', () => {
  assert.equal(MASTER_MOVEMENTS.length, 20);
  const counts = MASTER_MOVEMENTS.reduce<Record<string, number>>((acc, item) => {
    acc[item.group] = (acc[item.group] || 0) + 1;
    return acc;
  }, {});
  assert.equal(counts.BigCats, 7);
  assert.equal(counts.Primates, 5);
  assert.equal(counts.Megafauna, 4);
  assert.equal(counts.ReptilesAvian, 4);
});

test('progressBiologicalAdaptation deloads immediately on joint_strain', () => {
  const highLoad: MovementProgression = {
    ...MASTER_MOVEMENTS[0], // Jaguar wristLoad 5
    phase: 'Conditioning',
    workSeconds: 30,
    restSeconds: 20,
    cleanSessionsCompleted: 3,
  };

  const result = progressBiologicalAdaptation(highLoad, 'joint_strain');
  assert.equal(result.workSeconds, 20);
  assert.equal(result.restSeconds, 30);
  assert.equal(result.cleanSessionsCompleted, 0);
  assert.equal(result.lastFeedback, 'joint_strain');
});

test('progressBiologicalAdaptation enforces +2 tendon safety buffer for high wrist load poses', () => {
  // Foundation requires 3 + 2 = 5 clean sessions when wristLoadScore >= 4
  let state: MovementProgression = {
    ...MASTER_MOVEMENTS[0], // wristLoadScore: 5
    phase: 'Foundation',
    workSeconds: 15,
    restSeconds: 25,
    cleanSessionsCompleted: 3,
  };

  // 4th clean easy session should NOT level up yet because threshold is 5
  state = progressBiologicalAdaptation(state, 'easy');
  assert.equal(state.workSeconds, 15);
  assert.equal(state.cleanSessionsCompleted, 4);

  // 5th clean easy session triggers +5s increase and resets streak
  state = progressBiologicalAdaptation(state, 'easy');
  assert.equal(state.workSeconds, 20);
  assert.equal(state.cleanSessionsCompleted, 0);
});

test('progressBiologicalAdaptation promotes phase when exceeding phase maxWorkSec', () => {
  const unloaded: MovementProgression = {
    ...MASTER_MOVEMENTS.find((m) => m.movementId === 'primate_gorilla')!,
    phase: 'Foundation',
    workSeconds: 25, // maxWorkSec for Foundation is 25
    restSeconds: 25,
    cleanSessionsCompleted: 2, // threshold for wristLoadScore 1 is 3
  };

  const promoted = progressBiologicalAdaptation(unloaded, 'easy');
  assert.equal(promoted.phase, 'Conditioning');
  assert.equal(promoted.workSeconds, 30);
  assert.equal(promoted.restSeconds, 20);
  assert.equal(promoted.cleanSessionsCompleted, 0);
});

test('generateBalancedCircuit prevents back-to-back high wrist load movements and applies Plan A safeguards', () => {
  const catalog = makeSeedCatalog().map((m) =>
    m.movementId === 'cat_jaguar' ? { ...m, workSeconds: 35, cleanSessionsCompleted: 4 } : m
  );

  const strictCircuit = generateBalancedCircuit(catalog, 'PlanA_Strict', 3);
  assert.equal(strictCircuit.rounds, 3);
  assert.equal(strictCircuit.steps.length, 12);
  assert.equal(strictCircuit.equipmentMode, 'Bodyweight');

  // Check rotation order & ensure no two wristSafetyFlag steps occur back-to-back
  for (let i = 1; i < strictCircuit.steps.length; i++) {
    const prev = strictCircuit.steps[i - 1];
    const curr = strictCircuit.steps[i];
    assert.equal(
      prev.wristSafetyFlag && curr.wristSafetyFlag,
      false,
      `Found back-to-back high wrist load: ${prev.name} -> ${curr.name}`
    );
  }

  // First step should be BigCats (Jaguar) capped at 25s in Foundation strict mode with +5s rest
  const firstStep = strictCircuit.steps[0];
  assert.equal(firstStep.group, 'BigCats');
  assert.equal(firstStep.workSeconds, 25);
  assert.equal(firstStep.restSeconds, 30);
  assert.match(firstStep.activeCue, /palms flat/i);
});

test('all species include classic Gym Equivalents, GymWeights cues, and 3-min Warm-Up steps', () => {
  for (const mov of MASTER_MOVEMENTS) {
    assert.ok(mov.gymEquivalent.length > 5, `${mov.movementId} missing gymEquivalent`);
    assert.ok(mov.gymCue.length > 15, `${mov.movementId} missing gymCue`);
  }

  const byId = new Map(MASTER_MOVEMENTS.map((m) => [m.movementId, m]));
  assert.match(byId.get('primate_gorilla')!.gymEquivalent, /Sumo.*Squat|Goblet Squat/i);
  assert.match(byId.get('primate_orangutan')!.gymEquivalent, /Pull-Ups/i);
  assert.match(byId.get('cat_smilodon')!.gymEquivalent, /Renegade Rows/i);
  assert.match(byId.get('mega_rhino')!.gymEquivalent, /Romanian Deadlifts/i);
  assert.match(byId.get('equine_horse')!.gymEquivalent, /Calf Raises/i);
  assert.match(byId.get('reptile_crocodile')!.gymEquivalent, /Push-Ups/i);

  const gymCircuit = generateBalancedCircuit(makeSeedCatalog(), 'PlanB_Adapted', 1, 'GymWeights');
  assert.equal(gymCircuit.equipmentMode, 'GymWeights');
  assert.equal(gymCircuit.steps[0].activeCue, gymCircuit.steps[0].gymCue);

  assert.equal(WARMUP_PREP_STEPS.length, 3);
  assert.equal(
    WARMUP_PREP_STEPS.reduce((s, step) => s + step.durationSeconds, 0),
    180
  );
  assert.equal(WARMUP_PREP_STEPS[0].name, 'Wrist Circles & Finger Extensions');
  assert.equal(WARMUP_PREP_STEPS[1].name, 'Quadruped Spinal Waves');
  assert.equal(WARMUP_PREP_STEPS[2].name, 'Scapular Shoulder Shrugs');
  assert.equal(COOLDOWN_DECOMPRESSION_STEPS.length, 2);
});
