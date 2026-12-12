import test from 'node:test';
import assert from 'node:assert/strict';
import { MASTER_MOVEMENTS } from './biomechanics';
import {
  computeAngleDeg,
  evaluatePostureAlignment,
  resolveAtlasPreset,
} from './biomechAtlasBundle';

test('resolveAtlasPreset matches all 20 master movements', () => {
  for (const mov of MASTER_MOVEMENTS) {
    const preset = resolveAtlasPreset(mov.movementId);
    assert.ok(preset, `Expected atlas preset for ${mov.movementId}`);
    const { tension } = preset.evaluateRep(0.5);
    assert.ok(tension.shoulders >= 0 && tension.shoulders <= 1);
    assert.ok(tension.chestCore >= 0 && tension.chestCore <= 1);
    assert.ok(tension.hipsLegs >= 0 && tension.hipsLegs <= 1);
  }
});

test('computeAngleDeg computes right-angle and straight-line angles accurately', () => {
  const rightAngle = computeAngleDeg(0, 1, 0, 0, 1, 0);
  assert.ok(Math.abs(rightAngle - 90) < 0.01);
  const straightAngle = computeAngleDeg(-1, 0, 0, 0, 1, 0);
  assert.ok(Math.abs(straightAngle - 180) < 0.01);
});

test('evaluatePostureAlignment flags out-of-range joints and confirms aligned stances', () => {
  const jaguarAligned = evaluatePostureAlignment('cat_jaguar', 'BigCats', {
    hipAngleDeg: 105,
    kneeAngleDeg: 90,
    elbowAngleDeg: 135,
    torsoSlopeY: 0.1,
  });
  assert.equal(jaguarAligned.isFormCorrect, true);

  const jaguarHighHip = evaluatePostureAlignment('cat_jaguar', 'BigCats', {
    hipAngleDeg: 170,
    kneeAngleDeg: 90,
    elbowAngleDeg: 135,
    torsoSlopeY: 0.1,
  });
  assert.equal(jaguarHighHip.isFormCorrect, false);
  assert.match(jaguarHighHip.coachingTip, /hips/i);

  const gorillaAligned = evaluatePostureAlignment('primate_gorilla', 'Primates', {
    hipAngleDeg: 85,
    kneeAngleDeg: 95,
    elbowAngleDeg: 160,
    torsoSlopeY: 0.25,
  });
  assert.equal(gorillaAligned.isFormCorrect, true);
});
