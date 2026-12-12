import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MASTER_MOVEMENTS } from './biomechanics';
import {
  applyPose3DToHeroRig,
  applyPose3DToMixamoRig,
  getActiveMuscleAnchors,
  normalizeMixamoBoneName,
  resolveHeroRig,
  resolveMixamoBones,
} from './mixamoPose';
import { buildPoseFromCustomJoints, getAnimatedPose3D } from './pose3d';

function buildMockXbotHierarchy(): THREE.Group {
  const armature = new THREE.Group();
  armature.name = 'Armature';
  armature.scale.setScalar(0.01);

  const mkBone = (name: string, x: number, y: number, z: number, parent: THREE.Object3D) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    parent.add(b);
    return b;
  };

  const hips = mkBone('mixamorig:Hips', 0, 103.99, 2.08, armature);
  const spine = mkBone('mixamorig:Spine', 0, 10.18, 0.13, hips);
  const spine1 = mkBone('mixamorig:Spine1', 0, 10.08, -1.0, spine);
  const spine2 = mkBone('mixamorig:Spine2', 0, 9.1, -1.37, spine1);
  const neck = mkBone('mixamorig:Neck', 0, 16.67, -2.52, spine2);
  mkBone('mixamorig:Head', 0, 9.62, 1.69, neck);

  const lSh = mkBone('mixamorig:LeftShoulder', 4.57, 10.95, -2.63, spine2);
  const lArm = mkBone('mixamorig:LeftArm', 10.59, -0.53, -2.23, lSh);
  const lFore = mkBone('mixamorig:LeftForeArm', 27.84, 0, 0, lArm);
  mkBone('mixamorig:LeftHand', 28.33, 0, 0, lFore);

  const rSh = mkBone('mixamorig:RightShoulder', -4.57, 10.95, -2.63, spine2);
  const rArm = mkBone('mixamorig:RightArm', -10.59, -0.53, -2.23, rSh);
  const rFore = mkBone('mixamorig:RightForeArm', -27.84, 0, 0, rArm);
  mkBone('mixamorig:RightHand', -28.33, 0, 0, rFore);

  const lUp = mkBone('mixamorig:LeftUpLeg', 8.21, -6.75, -1.6, hips);
  const lLeg = mkBone('mixamorig:LeftLeg', 0, -44.37, 0.29, lUp);
  const lFoot = mkBone('mixamorig:LeftFoot', 0, -44.43, -2.98, lLeg);
  mkBone('mixamorig:LeftToeBase', 0, -8.73, 10.71, lFoot);

  const rUp = mkBone('mixamorig:RightUpLeg', -8.21, -6.75, -1.6, hips);
  const rLeg = mkBone('mixamorig:RightLeg', 0, -44.37, 0.29, rUp);
  const rFoot = mkBone('mixamorig:RightFoot', 0, -44.43, -2.98, rLeg);
  mkBone('mixamorig:RightToeBase', 0, -8.73, 10.71, rFoot);

  return armature;
}

function assertFiniteQuat(q: THREE.Quaternion, label: string) {
  assert.ok(Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.z) && Number.isFinite(q.w), label);
  assert.ok(Math.abs(q.length() - 1) < 1e-3, `${label} must be normalized`);
}

test('normalizeMixamoBoneName and resolveMixamoBones handle mixamorig and mixamorig: prefixes', () => {
  assert.equal(normalizeMixamoBoneName('mixamorigHips'), 'Hips');
  assert.equal(normalizeMixamoBoneName('mixamorig:LeftUpLeg'), 'LeftUpLeg');
  assert.equal(normalizeMixamoBoneName('mixamorigRightForeArm'), 'RightForeArm');

  const root = buildMockXbotHierarchy();
  const bones = resolveMixamoBones(root);
  for (const key of [
    'Hips',
    'Spine',
    'LeftArm',
    'LeftForeArm',
    'RightArm',
    'RightForeArm',
    'LeftUpLeg',
    'LeftLeg',
    'RightUpLeg',
    'RightLeg',
  ] as const) {
    assert.ok(bones[key], `Expected bone ${key} to resolve`);
  }
});

test('applyPose3DToMixamoRig solves finite, grounded bone poses for all 20 species + warm-up/cool-down', () => {
  const root = buildMockXbotHierarchy();
  const bones = resolveMixamoBones(root);

  const extraIds = [
    'warmup_wrist_circles',
    'warmup_spinal_waves',
    'warmup_scapular_shrugs',
    'cooldown_thoracic_twist',
    'cooldown_hip_flexor',
  ];

  for (const m of MASTER_MOVEMENTS) {
    const pose0 = getAnimatedPose3D(m.movementId, m.group, m.wristLoadScore, 'work', 0.0, null, true);
    applyPose3DToMixamoRig(bones, root, pose0, m.movementId, m.group, 'work', 0.0);

    assertFiniteQuat(bones.Hips!.quaternion, `${m.movementId} Hips`);
    assertFiniteQuat(bones.LeftArm!.quaternion, `${m.movementId} LeftArm`);
    assertFiniteQuat(bones.LeftForeArm!.quaternion, `${m.movementId} LeftForeArm`);
    assertFiniteQuat(bones.LeftUpLeg!.quaternion, `${m.movementId} LeftUpLeg`);
    assertFiniteQuat(bones.LeftLeg!.quaternion, `${m.movementId} LeftLeg`);

    const footPos = new THREE.Vector3();
    bones.LeftToeBase!.getWorldPosition(footPos);
    assert.ok(Number.isFinite(footPos.y), `${m.movementId} world pos finite`);

    if (typeof pose0.overheadBarY === 'number') {
      const handPos = new THREE.Vector3();
      bones.LeftHand!.getWorldPosition(handPos);
      assert.ok(Math.abs(handPos.y - (pose0.overheadBarY - 0.04)) < 0.15, `${m.movementId} hangs near bar`);
    } else {
      assert.ok(footPos.y >= -0.05, `${m.movementId} feet stay above floor (got ${footPos.y})`);
    }

    const anchors = getActiveMuscleAnchors(pose0, bones);
    assert.ok(anchors.length >= 1, `${m.movementId} produces active muscle glow anchors`);
  }

  for (const id of extraIds) {
    const pose = getAnimatedPose3D(id, 'BigCats', 1, 'work', 0.9, null, true);
    applyPose3DToMixamoRig(bones, root, pose, id, 'BigCats', 'work', 0.9);
    assertFiniteQuat(bones.Hips!.quaternion, `${id} Hips`);
  }
});

test('Work rep animation moves Mixamo limb bones cleanly between rep phases and responds to custom joints', () => {
  const root = buildMockXbotHierarchy();
  const bones = resolveMixamoBones(root);

  const poseStart = getAnimatedPose3D('cat_smilodon', 'BigCats', 5, 'work', 0.0, null, true);
  applyPose3DToMixamoRig(bones, root, poseStart, 'cat_smilodon', 'BigCats', 'work', 0.0);
  const armStart = bones.LeftArm!.quaternion.clone();

  const poseBottom = getAnimatedPose3D('cat_smilodon', 'BigCats', 5, 'work', 1.8, null, true);
  applyPose3DToMixamoRig(bones, root, poseBottom, 'cat_smilodon', 'BigCats', 'work', 1.8);
  const armBottom = bones.LeftArm!.quaternion.clone();

  assert.ok(armStart.angleTo(armBottom) > 0.05, 'Smilodon push-up rep animation rotates arm bones');

  const customPose = buildPoseFromCustomJoints({ shoulderY: 70, hipY: 75, kneeBend: 25, activeMuscle: 'core' }, 3);
  applyPose3DToMixamoRig(bones, root, customPose, 'custom_preview', 'BigCats', 'work', 0);
  assertFiniteQuat(bones.Hips!.quaternion, 'custom_preview Hips');
  const anchors = getActiveMuscleAnchors(customPose, bones);
  assert.equal(anchors[0].part, 'core');
});

test('Quadruped postures plant hands cleanly on Y=0 with elbows back and horizontal shins above floor', () => {
  const root = buildMockXbotHierarchy();
  const bones = resolveMixamoBones(root);

  const hoverQuadrupedIds: Array<{ id: string; group: 'BigCats' | 'ReptilesAvian' }> = [
    { id: 'cat_smilodon', group: 'BigCats' },
    { id: 'cat_lion', group: 'BigCats' },
    { id: 'cat_tiger', group: 'BigCats' },
    { id: 'cat_jaguar', group: 'BigCats' },
    { id: 'cat_leopard', group: 'BigCats' },
    { id: 'cat_cheetah', group: 'BigCats' },
    { id: 'cat_cougar', group: 'BigCats' },
    { id: 'reptile_crocodile', group: 'ReptilesAvian' },
    { id: 'reptile_chameleon', group: 'ReptilesAvian' },
    { id: 'warmup_spinal_waves', group: 'BigCats' },
    { id: 'warmup_scapular_shrugs', group: 'BigCats' },
  ];

  const handL = new THREE.Vector3();
  const handR = new THREE.Vector3();
  const elbowL = new THREE.Vector3();
  const shoulderL = new THREE.Vector3();
  const hipL = new THREE.Vector3();
  const kneeL = new THREE.Vector3();
  const footL = new THREE.Vector3();

  for (const item of hoverQuadrupedIds) {
    const phase = item.id === 'reptile_chameleon' ? 'rest' : 'work';
    const pose = getAnimatedPose3D(item.id, item.group, 4, phase, 0.0, null, false);
    applyPose3DToMixamoRig(bones, root, pose, item.id, item.group, phase, 0.0);

    bones.LeftHand!.getWorldPosition(handL);
    bones.RightHand!.getWorldPosition(handR);
    bones.LeftForeArm!.getWorldPosition(elbowL);
    bones.LeftArm!.getWorldPosition(shoulderL);
    bones.LeftUpLeg!.getWorldPosition(hipL);
    bones.LeftLeg!.getWorldPosition(kneeL);
    bones.LeftFoot!.getWorldPosition(footL);

    assert.ok(Math.abs(handL.y - 0.036) < 0.015, `${item.id} LeftHand must plant at Y=0.036 (got ${handL.y})`);
    assert.ok(Math.abs(handR.y - 0.036) < 0.015, `${item.id} RightHand must plant at Y=0.036 (got ${handR.y})`);
    assert.ok(elbowL.x > handL.x && elbowL.x > shoulderL.x - 0.02, `${item.id} elbow points backward (+X)`);
    assert.ok(kneeL.x < hipL.x, `${item.id} thigh flexes forward (${kneeL.x} < ${hipL.x})`);
    assert.ok(kneeL.y >= 0.065, `${item.id} knee hovers cleanly above Y=0 (got ${kneeL.y})`);
    assert.ok(footL.y >= 0.07 && Math.abs(footL.y - kneeL.y) < 0.065, `${item.id} shin stays horizontal above floor (knee=${kneeL.y}, foot=${footL.y})`);
    assert.ok(footL.x > kneeL.x + 0.35, `${item.id} shin extends backward parallel to floor`);
  }

  // Elephant A-frame pike: hands planted on Y=0 with elbows pointing back
  const elephantPose = getAnimatedPose3D('mega_elephant', 'Megafauna', 5, 'work', 0.0, null, false);
  applyPose3DToMixamoRig(bones, root, elephantPose, 'mega_elephant', 'Megafauna', 'work', 0.0);
  bones.LeftHand!.getWorldPosition(handL);
  bones.LeftForeArm!.getWorldPosition(elbowL);
  assert.ok(Math.abs(handL.y - 0.036) < 0.015, `mega_elephant LeftHand plants on Y=0 (got ${handL.y})`);
  assert.ok(elbowL.x > handL.x, 'mega_elephant elbows point backward');

  // Grounded Custom Builder quadruped
  const customQuad = buildPoseFromCustomJoints({ shoulderY: 42, hipY: 44, kneeBend: 85, activeMuscle: 'shoulders' }, 4);
  applyPose3DToMixamoRig(bones, root, customQuad, 'custom_preview', 'BigCats', 'work', 0.0);
  bones.LeftHand!.getWorldPosition(handL);
  bones.LeftLeg!.getWorldPosition(kneeL);
  bones.LeftFoot!.getWorldPosition(footL);
  assert.ok(Math.abs(handL.y - 0.036) < 0.015, 'custom quadruped LeftHand plants on Y=0');
  assert.ok(footL.y >= 0.07 && Math.abs(footL.y - kneeL.y) < 0.065, 'custom quadruped shin stays horizontal');
});

function buildMockHeroHierarchy(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'CyberMuscleHeroRoot';

  const mkGroup = (name: string, x: number, y: number, z: number, parent: THREE.Object3D) => {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  const hips = mkGroup('Hips', 0, 0.95, 0, root);
  const spine = mkGroup('Spine', 0, 0.1, 0, hips);
  mkGroup('Head', 0, 0.52, 0, spine);

  const uL = mkGroup('UpperArm_L', 0.25, 0.42, 0, spine);
  mkGroup('Forearm_L', 0, -0.28, 0, uL);

  const uR = mkGroup('UpperArm_R', -0.25, 0.42, 0, spine);
  mkGroup('Forearm_R', 0, -0.28, 0, uR);

  const tL = mkGroup('Thigh_L', 0.11, -0.06, 0, hips);
  const sL = mkGroup('Shin_L', 0, -0.4, 0, tL);
  mkGroup('Boot_L', 0, -0.4, 0, sL);

  const tR = mkGroup('Thigh_R', -0.11, -0.06, 0, hips);
  const sR = mkGroup('Shin_R', 0, -0.4, 0, tR);
  mkGroup('Boot_R', 0, -0.4, 0, sR);

  return root;
}

test('resolveHeroRig and applyPose3DToHeroRig pose CyberMuscleHeroRoot cleanly for all 20 species + quadrupeds', () => {
  const root = buildMockHeroHierarchy();
  const hero = resolveHeroRig(root);

  assert.ok(hero.Hips && hero.Spine && hero.UpperArm_L && hero.Boot_R, 'Expected all 13 hero joints');

  const bootPos = new THREE.Vector3();
  const elbowPos = new THREE.Vector3();
  const kneePos = new THREE.Vector3();
  const shinEnd = new THREE.Vector3();

  for (const m of MASTER_MOVEMENTS) {
    const pose = getAnimatedPose3D(m.movementId, m.group, m.wristLoadScore, 'work', 0.4, null, true);
    applyPose3DToHeroRig(hero, root, pose, m.movementId, m.group, 'work', 0.4);

    assertFiniteQuat(hero.Hips!.quaternion, `${m.movementId} hero Hips`);
    assertFiniteQuat(hero.UpperArm_L!.quaternion, `${m.movementId} hero UpperArm_L`);
    assertFiniteQuat(hero.Thigh_L!.quaternion, `${m.movementId} hero Thigh_L`);

    const anchors = getActiveMuscleAnchors(pose, null, hero);
    assert.ok(anchors.length >= 1, `${m.movementId} produces hero muscle anchors`);

    if (m.movementId === 'cat_jaguar' || m.movementId === 'cat_cheetah') {
      hero.Forearm_L!.getWorldPosition(elbowPos);
      hero.Shin_L!.getWorldPosition(kneePos);
      hero.Boot_L!.getWorldPosition(shinEnd);
      assert.ok(kneePos.y >= 0.065, `${m.movementId} hero knee hovers above floor`);
      assert.ok(Math.abs(shinEnd.y - kneePos.y) < 0.065, `${m.movementId} hero shin stays horizontal`);
    } else if (typeof pose.overheadBarY !== 'number' && m.movementId !== 'mega_elephant') {
      hero.Boot_L!.getWorldPosition(bootPos);
      assert.ok(bootPos.y - 0.08 >= -0.05, `${m.movementId} hero boots stay grounded above floor`);
    }
  }
});


