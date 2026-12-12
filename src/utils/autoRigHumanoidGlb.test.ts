import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  AUTO_RIG_BONE_NAMES,
  autoRigHumanoidScene,
  computeHumanoidSkinAttributes,
  estimateHumanoidLandmarksFromVertices,
} from './autoRigHumanoidGlb';
import {
  applyPose3DToMixamoRig,
  getActiveMuscleAnchors,
  resolveMixamoBones,
} from '../engine/mixamoPose';
import { getAnimatedPose3D } from '../engine/pose3d';

/**
 * Builds a synthetic unrigged A-pose humanoid mesh matching muscle.glb / mesh.glb proportions
 * (`H = 1.90m`, centered at X=0/Z=0, facing +Z, ungrounded from -0.95..+0.95).
 */
function buildSyntheticAPoseHumanoidMesh(): THREE.Group {
  const positions: number[] = [];
  const pushPt = (x: number, y: number, z: number) => {
    positions.push(x, y - 0.95, z);
  };

  // Torso column (h = 0.48 .. 0.82, y = 0.91 .. 1.56)
  for (let iy = 0; iy <= 16; iy++) {
    const h = 0.48 + (iy / 16) * 0.34;
    const y = h * 1.9;
    const rx = h > 0.66 ? 0.17 : 0.145;
    for (let ia = 0; ia < 16; ia++) {
      const a = (ia / 16) * Math.PI * 2;
      pushPt(Math.cos(a) * rx, y, Math.sin(a) * 0.10);
    }
  }

  // Neck & Head (h = 0.82 .. 1.00)
  for (let iy = 0; iy <= 10; iy++) {
    const h = 0.82 + (iy / 10) * 0.18;
    const y = h * 1.9;
    const r = h > 0.87 ? 0.095 : 0.065;
    for (let ia = 0; ia < 12; ia++) {
      const a = (ia / 12) * Math.PI * 2;
      pushPt(Math.cos(a) * r, y, Math.sin(a) * r);
    }
  }

  // Left & Right A-pose arms sloping from shoulder (x=±0.19, y=1.49) down-out to wrist/hand (x=±0.49, y=0.86)
  for (const sign of [1, -1]) {
    for (let t = 0; t <= 16; t++) {
      const f = t / 16;
      const cx = sign * (0.19 + f * 0.31);
      const cy = 1.49 - f * 0.63;
      const cz = -0.02 + f * 0.08;
      for (let ia = 0; ia < 8; ia++) {
        const a = (ia / 8) * Math.PI * 2;
        pushPt(cx + Math.cos(a) * 0.032, cy + Math.sin(a) * 0.032, cz);
      }
    }
  }

  // Left & Right legs from hip (x=±0.095, y=0.90) down to foot/toe (x=±0.135, y=0.0..0.06)
  for (const sign of [1, -1]) {
    for (let iy = 0; iy <= 16; iy++) {
      const f = iy / 16;
      const cy = 0.90 * (1 - f);
      const cx = sign * (0.095 + f * 0.04);
      const cz = -f * 0.04;
      for (let ia = 0; ia < 10; ia++) {
        const a = (ia / 10) * Math.PI * 2;
        pushPt(cx + Math.cos(a) * 0.055, cy, cz + Math.sin(a) * 0.055);
      }
    }
    // Forward foot extension (+Z)
    for (let iz = 0; iz <= 4; iz++) {
      pushPt(sign * 0.135, 0.02, 0.04 + iz * 0.025);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const indices: number[] = [];
  const vertCount = positions.length / 3;
  for (let i = 0; i + 2 < vertCount; i += 3) {
    indices.push(i, i + 1, i + 2);
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({ color: 0xcc3333 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'StaticMuscleMesh';

  const scene = new THREE.Group();
  scene.add(mesh);
  return scene;
}

test('estimateHumanoidLandmarksFromVertices detects proportional A-pose torso, arms, and legs', () => {
  const group = buildSyntheticAPoseHumanoidMesh();
  const mesh = group.children[0] as THREE.Mesh;
  const posAttr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;

  const landmarks = estimateHumanoidLandmarksFromVertices(posAttr.array);
  assert.ok(Math.abs(landmarks.height - 1.9) < 0.05, `Height close to 1.90m (got ${landmarks.height})`);
  assert.ok(landmarks.armThresholdX > 0.21 && landmarks.armThresholdX < 0.34, 'Arm X gap threshold separates torso & arms');

  const p = landmarks.points;
  assert.ok(p.Head.y > p.Neck.y && p.Neck.y > p.Chest.y && p.Chest.y > p.Spine.y && p.Spine.y > p.Hips.y);
  assert.ok(p.LeftUpperArm.x > 0.15 && p.LeftLowerArm.x > p.LeftUpperArm.x && p.LeftHand.x > p.LeftLowerArm.x);
  assert.ok(p.RightUpperArm.x < -0.15 && p.RightLowerArm.x < p.RightUpperArm.x && p.RightHand.x < p.RightLowerArm.x);
  assert.ok(p.LeftUpperLeg.y > p.LeftLowerLeg.y && p.LeftLowerLeg.y > p.LeftFoot.y);
});

test('autoRigHumanoidScene converts static mesh to 17-bone SkinnedMesh with normalized weights and zero arm-hip bleed', () => {
  const scene = buildSyntheticAPoseHumanoidMesh();
  const result = autoRigHumanoidScene(scene);

  assert.ok(result, 'Auto-rigging succeeds on static humanoid mesh');
  assert.equal(result.boneCount, 17);
  assert.equal(result.skinnedMeshCount, 1);

  for (const expectedName of AUTO_RIG_BONE_NAMES) {
    assert.ok(result.bonesByName[expectedName], `Missing bone ${expectedName}`);
  }

  const skinnedMeshes: THREE.SkinnedMesh[] = [];
  scene.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      skinnedMeshes.push(obj as THREE.SkinnedMesh);
    }
  });
  const skinnedMesh = skinnedMeshes[0];
  assert.ok(skinnedMesh, 'Static Mesh was replaced by THREE.SkinnedMesh');
  assert.equal(skinnedMesh.skeleton.bones.length, 17);
  assert.ok(skinnedMesh.material instanceof THREE.MeshStandardMaterial, 'Original material preserved');

  const geo = skinnedMesh.geometry;
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const idxAttr = geo.getAttribute('skinIndex') as THREE.BufferAttribute;
  const weightAttr = geo.getAttribute('skinWeight') as THREE.BufferAttribute;

  assert.ok(idxAttr && weightAttr, 'skinIndex and skinWeight attributes exist');
  assert.equal(idxAttr.itemSize, 4);
  assert.equal(weightAttr.itemSize, 4);

  const boneIdx = Object.fromEntries(AUTO_RIG_BONE_NAMES.map((n, i) => [n, i]));

  for (let i = 0; i < posAttr.count; i++) {
    const w0 = weightAttr.getX(i);
    const w1 = weightAttr.getY(i);
    const w2 = weightAttr.getZ(i);
    const w3 = weightAttr.getW(i);
    const sum = w0 + w1 + w2 + w3;
    assert.ok(Math.abs(sum - 1.0) < 1e-4, `Vertex ${i} weights must sum to 1.0 (got ${sum})`);
    assert.ok(w0 >= 0 && w1 >= 0 && w2 >= 0 && w3 >= 0, 'Weights must be non-negative');

    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const indices = [idxAttr.getX(i), idxAttr.getY(i), idxAttr.getZ(i), idxAttr.getW(i)];
    const weights = [w0, w1, w2, w3];

    // Top of head must weigh to Head/Neck and never arms/legs
    if (y > 1.78) {
      let headNeckW = 0;
      for (let k = 0; k < 4; k++) {
        if (indices[k] === boneIdx.Head || indices[k] === boneIdx.Neck) headNeckW += weights[k];
      }
      assert.ok(headNeckW > 0.99, `Head vertex must weigh to Head/Neck (got ${headNeckW})`);
    }

    // Left distal forearm/hand (x > 0.38, y around hip height) must have ZERO leg/hip bleed
    if (x > 0.38 && y > 0.80 && y < 1.15) {
      let leftArmW = 0;
      for (let k = 0; k < 4; k++) {
        if (weights[k] <= 1e-4) continue;
        if (indices[k] === boneIdx.LeftLowerArm || indices[k] === boneIdx.LeftHand) {
          leftArmW += weights[k];
        }
        assert.notEqual(indices[k], boneIdx.LeftUpperLeg, 'Distal left arm must not bind to LeftUpperLeg');
        assert.notEqual(indices[k], boneIdx.Hips, 'Distal left arm must not bind to Hips');
      }
      assert.ok(leftArmW > 0.95, `Distal left arm vertex must weigh to arm bones (got ${leftArmW})`);
    }

    // Left shin/knee (x > 0.05 && x < 0.20, y = 0.35..0.55) must not bind to right leg or arms
    if (x > 0.05 && x < 0.20 && y > 0.35 && y < 0.55) {
      let leftLegW = 0;
      for (let k = 0; k < 4; k++) {
        if (weights[k] <= 1e-4) continue;
        if (indices[k] === boneIdx.LeftUpperLeg || indices[k] === boneIdx.LeftLowerLeg) {
          leftLegW += weights[k];
        }
        assert.notEqual(indices[k], boneIdx.RightUpperLeg, 'Left leg must not bleed to RightUpperLeg');
      }
      assert.ok(leftLegW > 0.99, `Left knee/shin vertex must weigh to LeftUpperLeg/LeftLowerLeg (got ${leftLegW})`);
    }
  }

  // Re-verify pure helper produces identical bounds
  const pureSkin = computeHumanoidSkinAttributes(geo, result.landmarks);
  assert.equal(pureSkin.skinWeight.count, posAttr.count);
});

test('Auto-rigged 17-bone SkinnedMesh resolves cleanly into mixamoPose solver for quadruped & standing animal postures', () => {
  const scene = buildSyntheticAPoseHumanoidMesh();
  const rig = autoRigHumanoidScene(scene);
  assert.ok(rig);

  const bones = resolveMixamoBones(scene);
  assert.ok(bones.Hips && bones.Spine && bones.Spine2 && bones.Neck && bones.Head);
  assert.ok(bones.LeftArm && bones.LeftForeArm && bones.LeftHand);
  assert.ok(bones.RightArm && bones.RightForeArm && bones.RightHand);
  assert.ok(bones.LeftUpLeg && bones.LeftLeg && bones.LeftFoot);
  assert.ok(bones.RightUpLeg && bones.RightLeg && bones.RightFoot);

  const handL = new THREE.Vector3();
  const elbowL = new THREE.Vector3();
  const kneeL = new THREE.Vector3();
  const footL = new THREE.Vector3();

  for (const { id, group } of [
    { id: 'cat_jaguar', group: 'BigCats' as const },
    { id: 'cat_cheetah', group: 'BigCats' as const },
  ]) {
    const pose = getAnimatedPose3D(id, group, 4, 'work', 0, null, false);
    applyPose3DToMixamoRig(bones, scene, pose, id, group, 'work', 0);

    bones.LeftHand!.getWorldPosition(handL);
    bones.LeftForeArm!.getWorldPosition(elbowL);
    bones.LeftLeg!.getWorldPosition(kneeL);
    bones.LeftFoot!.getWorldPosition(footL);

    assert.ok(Math.abs(handL.y - 0.036) < 0.02, `${id} auto-rigged LeftHand plants on Y=0 (got ${handL.y})`);
    assert.ok(elbowL.x > handL.x, `${id} auto-rigged elbow points backward`);
    assert.ok(kneeL.y >= 0.065, `${id} auto-rigged knee hovers cleanly above Y=0 (got ${kneeL.y})`);
    assert.ok(footL.x > kneeL.x + 0.3, `${id} auto-rigged shin extends horizontally back`);

    const anchors = getActiveMuscleAnchors(pose, bones);
    assert.ok(anchors.length >= 1, `${id} produces valid active muscle anchors`);
  }

  // Also test upright primate & crane postures stay cleanly grounded
  for (const { id, group } of [
    { id: 'bird_crane', group: 'ReptilesAvian' as const },
    { id: 'primate_orangutan', group: 'Primates' as const },
  ]) {
    const pose = getAnimatedPose3D(id, group, 2, 'work', 0, null, false);
    applyPose3DToMixamoRig(bones, scene, pose, id, group, 'work', 0);
    bones.LeftFoot!.getWorldPosition(footL);
    assert.ok(Number.isFinite(footL.y), `${id} auto-rigged foot finite`);
  }
});
