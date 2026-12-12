import test from 'node:test';
import assert from 'node:assert/strict';
import { MASTER_MOVEMENTS } from './biomechanics';
import {
  REP_CYCLE_SECONDS,
  buildPoseFromCustomJoints,
  getAnimatedPose3D,
  getBigCatMaxJawAngle,
  getPose3D,
  getRepCycleState,
} from './pose3d';

test('getPose3D returns distinct grounded 3D poses for all 20 master movements', () => {
  for (const mov of MASTER_MOVEMENTS) {
    const pose = getPose3D(mov.movementId, mov.group, mov.wristLoadScore, mov.customJoints);
    assert.ok(pose.activeParts.length > 0, `${mov.movementId} should highlight active parts`);
    const allJoints = [
      pose.head,
      pose.neck,
      pose.chest,
      pose.pelvis,
      pose.shoulderL,
      pose.shoulderR,
      pose.elbowL,
      pose.elbowR,
      pose.wristL,
      pose.wristR,
      pose.hipL,
      pose.hipR,
      pose.kneeL,
      pose.kneeR,
      pose.ankleL,
      pose.ankleR,
    ];
    for (const j of allJoints) {
      assert.ok(Number.isFinite(j.x) && Number.isFinite(j.y) && Number.isFinite(j.z));
      assert.ok(j.y >= 0.05, `${mov.movementId} joint clipped below floor: ${j.y}`);
    }
  }
});

test('Big Cat anatomical standings and jaw gape angles match species specs', () => {
  assert.equal(getBigCatMaxJawAngle('cat_smilodon'), 85);
  assert.equal(getBigCatMaxJawAngle('cat_lion'), 65);
  assert.equal(getBigCatMaxJawAngle('cat_tiger'), 65);
  assert.equal(getBigCatMaxJawAngle('cat_jaguar'), 55);
  assert.equal(getBigCatMaxJawAngle('cat_leopard'), 55);
  assert.equal(getBigCatMaxJawAngle('cat_cougar'), 35);
  assert.equal(getBigCatMaxJawAngle('cat_cheetah'), 35);

  const smilodon = getPose3D('cat_smilodon', 'BigCats', 5);
  const lion = getPose3D('cat_lion', 'BigCats', 4);
  const tiger = getPose3D('cat_tiger', 'BigCats', 5);
  const jaguar = getPose3D('cat_jaguar', 'BigCats', 5);
  const leopard = getPose3D('cat_leopard', 'BigCats', 4);
  const cheetah = getPose3D('cat_cheetah', 'BigCats', 4);
  const cougar = getPose3D('cat_cougar', 'BigCats', 3);

  assert.equal(smilodon.speciesVariant, 'smilodon');
  assert.ok(smilodon.chest.y > smilodon.pelvis.y, 'Smilodon has front-loaded high shoulders');
  assert.ok(lion.chest.y >= 0.55, 'Lion has tall proud chest');
  assert.equal(lion.throatGlow, true);
  assert.equal(tiger.throatGlow, true);
  assert.ok(jaguar.chest.y < 0.35, 'Jaguar has ultra-low compact center of gravity');
  assert.ok(leopard.wristL.z < 0.15, 'Leopard uses narrow midline hand alignment');
  assert.ok(cheetah.wristL.x < cheetah.chest.x - 0.15, 'Cheetah sets hands forward of shoulders');
  assert.ok(cougar.pelvis.y > cougar.chest.y + 0.1, 'Cougar has hips higher than shoulders');
});

test('getAnimatedPose3D keeps all animated joints above floor and opens jaw only on upward exertion', () => {
  const sampleTimes = [0, 0.9, 1.8, 2.7]; // top, lowering, bottom, upward exhale
  for (const mov of MASTER_MOVEMENTS) {
    for (const t of sampleTimes) {
      const anim = getAnimatedPose3D(mov.movementId, mov.group, mov.wristLoadScore, 'work', t, null, true);
      const joints = [
        anim.head,
        anim.neck,
        anim.chest,
        anim.pelvis,
        anim.elbowL,
        anim.elbowR,
        anim.wristL,
        anim.wristR,
        anim.kneeL,
        anim.kneeR,
        anim.ankleL,
        anim.ankleR,
      ];
      for (const j of joints) {
        assert.ok(j.y >= 0.05, `${mov.movementId} clipped at t=${t}: y=${j.y}`);
      }
    }
  }

  // Smilodon breath & jaw sync check
  const lowering = getRepCycleState('cat_smilodon', 'BigCats', 'work', REP_CYCLE_SECONDS * 0.25);
  const pressing = getRepCycleState('cat_smilodon', 'BigCats', 'work', REP_CYCLE_SECONDS * 0.75);
  assert.equal(lowering.isExhaling, false);
  assert.equal(lowering.jawAngleDeg, 0);
  assert.equal(lowering.breathCue, 'INHALE: Lower');
  assert.equal(pressing.isExhaling, true);
  assert.ok(pressing.jawAngleDeg > 80);
  assert.equal(pressing.breathCue, 'EXHALE: Silent Roar');
});

test('buildPoseFromCustomJoints responds to shoulder, hip, knee sliders and wrist load', () => {
  const lowHover = buildPoseFromCustomJoints(
    { shoulderY: 130, hipY: 130, kneeBend: 35, activeMuscle: 'core' },
    4
  );
  const highPike = buildPoseFromCustomJoints(
    { shoulderY: 110, hipY: 50, kneeBend: -10, activeMuscle: 'hamstrings' },
    1
  );

  assert.ok(highPike.pelvis.y > lowHover.pelvis.y);
  assert.equal(lowHover.wristL.y, 0.06);
  assert.ok(highPike.wristL.y > 0.06);
  assert.deepEqual(lowHover.activeParts, ['core']);
  assert.deepEqual(highPike.activeParts, ['hamstrings', 'calves']);
});

test('warm-up and cool-down 3D animations keep all joints grounded above floor', () => {
  const prepIds = [
    { id: 'warmup_wrist_circles', group: 'Primates' as const },
    { id: 'warmup_spinal_waves', group: 'BigCats' as const },
    { id: 'warmup_scapular_shrugs', group: 'BigCats' as const },
    { id: 'cooldown_thoracic_twist', group: 'Primates' as const },
    { id: 'cooldown_hip_flexor', group: 'Megafauna' as const },
  ];
  for (const item of prepIds) {
    for (const t of [0, 0.9, 1.8, 2.7]) {
      const anim = getAnimatedPose3D(item.id, item.group, 1, 'work', t, null, true);
      assert.ok(anim.wristL.y >= 0.05 && anim.wristR.y >= 0.05);
      assert.ok(anim.ankleL.y >= 0.05 && anim.ankleR.y >= 0.05);
      assert.ok(anim.chest.y >= 0.25);
    }
  }
});
