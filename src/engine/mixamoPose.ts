import * as THREE from 'three';
import { AnimalGroup } from './biomechanics';
import { AnatomicalPart, Pose3D, Vec3 } from './pose3d';

export type CanonicalMixamoBoneName =
  | 'Hips'
  | 'Spine'
  | 'Spine1'
  | 'Spine2'
  | 'Neck'
  | 'Head'
  | 'LeftShoulder'
  | 'LeftArm'
  | 'LeftForeArm'
  | 'LeftHand'
  | 'RightShoulder'
  | 'RightArm'
  | 'RightForeArm'
  | 'RightHand'
  | 'LeftUpLeg'
  | 'LeftLeg'
  | 'LeftFoot'
  | 'LeftToeBase'
  | 'RightUpLeg'
  | 'RightLeg'
  | 'RightFoot'
  | 'RightToeBase';

export type MixamoBoneMap = Partial<Record<CanonicalMixamoBoneName, THREE.Bone>>;

export type HeroJointName =
  | 'Hips'
  | 'Spine'
  | 'Head'
  | 'UpperArm_L'
  | 'Forearm_L'
  | 'UpperArm_R'
  | 'Forearm_R'
  | 'Thigh_L'
  | 'Shin_L'
  | 'Boot_L'
  | 'Thigh_R'
  | 'Shin_R'
  | 'Boot_R';

export type HeroRigMap = Partial<Record<HeroJointName, THREE.Object3D>>;

export interface MuscleAnchor {
  part: AnatomicalPart;
  position: THREE.Vector3;
}

const CANONICAL_NAMES: CanonicalMixamoBoneName[] = [
  'Hips',
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  'LeftShoulder',
  'LeftArm',
  'LeftForeArm',
  'LeftHand',
  'RightShoulder',
  'RightArm',
  'RightForeArm',
  'RightHand',
  'LeftUpLeg',
  'LeftLeg',
  'LeftFoot',
  'LeftToeBase',
  'RightUpLeg',
  'RightLeg',
  'RightFoot',
  'RightToeBase',
];

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vE = new THREE.Vector3();
const _spineDir = new THREE.Vector3();
const _leftDir = new THREE.Vector3();
const _forwardDir = new THREE.Vector3();
const _trueLeft = new THREE.Vector3();
const _upperDir = new THREE.Vector3();
const _lowerDir = new THREE.Vector3();
const _bendCross = new THREE.Vector3();
const _fallbackCross = new THREE.Vector3();
const _poleVec = new THREE.Vector3();
const _axisX = new THREE.Vector3();
const _axisY = new THREE.Vector3();
const _axisZ = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _qWorld = new THREE.Quaternion();
const _qParent = new THREE.Quaternion();
const _qLocal = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _restLeftArm = new THREE.Vector3(1, 0, 0);
const _restRightArm = new THREE.Vector3(-1, 0, 0);
const _restDown = new THREE.Vector3(0, -1, 0);
const _restUp = new THREE.Vector3(0, 1, 0);
const _worldUp = new THREE.Vector3(0, 1, 0);
const _worldForward = new THREE.Vector3(-1, 0, 0);
const _targetVec = new THREE.Vector3();

function setVec(out: THREE.Vector3, v: Vec3): THREE.Vector3 {
  return out.set(v.x, v.y, v.z);
}

const BONE_ALIASES: Record<string, CanonicalMixamoBoneName> = {
  Chest: 'Spine2',
  UpperChest: 'Spine2',
  LeftUpperArm: 'LeftArm',
  LeftLowerArm: 'LeftForeArm',
  RightUpperArm: 'RightArm',
  RightLowerArm: 'RightForeArm',
  LeftUpperLeg: 'LeftUpLeg',
  LeftLowerLeg: 'LeftLeg',
  RightUpperLeg: 'RightUpLeg',
  RightLowerLeg: 'RightLeg',
};

export function normalizeMixamoBoneName(rawName: string): CanonicalMixamoBoneName | null {
  const cleaned = rawName.replace(/^mixamorig:?/i, '').trim();
  for (const name of CANONICAL_NAMES) {
    if (cleaned === name) return name;
  }
  return BONE_ALIASES[cleaned] ?? null;
}

export function resolveMixamoBones(root: THREE.Object3D): MixamoBoneMap {
  const bones: MixamoBoneMap = {};

  const registerBone = (obj: THREE.Object3D) => {
    const isBone = (obj as THREE.Bone).isBone || obj.type === 'Bone';
    if (!isBone) return;
    const canonical = normalizeMixamoBoneName(obj.name);
    if (canonical && !bones[canonical]) {
      bones[canonical] = obj as THREE.Bone;
    }
  };

  root.traverse((obj) => {
    registerBone(obj);
    const skinned = obj as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton) {
      skinned.skeleton.bones.forEach(registerBone);
    }
  });

  return bones;
}

const HERO_JOINT_NAMES: HeroJointName[] = [
  'Hips',
  'Spine',
  'Head',
  'UpperArm_L',
  'Forearm_L',
  'UpperArm_R',
  'Forearm_R',
  'Thigh_L',
  'Shin_L',
  'Boot_L',
  'Thigh_R',
  'Shin_R',
  'Boot_R',
];

export function resolveHeroRig(root: THREE.Object3D): HeroRigMap {
  const rig: HeroRigMap = {};
  for (const name of HERO_JOINT_NAMES) {
    const found = root.getObjectByName(name);
    if (found) rig[name] = found;
  }
  return rig;
}

function measureObjDist(
  a: THREE.Object3D | undefined,
  b: THREE.Object3D | undefined,
  fallback: number
): number {
  if (!a || !b) return fallback;
  a.getWorldPosition(_vA);
  b.getWorldPosition(_vB);
  const d = _vA.distanceTo(_vB);
  return d > 0.05 && d < 2.0 ? d : fallback;
}

function measureBoneDist(
  a: THREE.Bone | undefined,
  b: THREE.Bone | undefined,
  fallback: number
): number {
  return measureObjDist(a, b, fallback);
}

function setBoneWorldQuaternion(bone: THREE.Object3D, worldQuat: THREE.Quaternion): void {
  if (bone.parent) {
    bone.parent.getWorldQuaternion(_qParent);
    _qLocal.copy(_qParent).invert().multiply(worldQuat);
    bone.quaternion.copy(_qLocal);
  } else {
    bone.quaternion.copy(worldQuat);
  }
  bone.quaternion.normalize();
  bone.updateMatrixWorld(true);
}

/**
 * Closed-form 2-bone analytical IK returning the exact 3D elbow joint position
 * so the wrist lands strictly at wristTarget while the elbow tracks poleDir.
 */
function solveElbowTargetIK(
  outElbow: THREE.Vector3,
  shoulder: THREE.Vector3,
  wristTarget: THREE.Vector3,
  upperLen: number,
  foreLen: number,
  poleDir: THREE.Vector3
): void {
  _vD.subVectors(wristTarget, shoulder);
  const rawDist = _vD.length();
  const minDist = Math.abs(upperLen - foreLen) + 0.025;
  const maxDist = upperLen + foreLen - 0.004;
  const dist = THREE.MathUtils.clamp(rawDist, minDist, maxDist);

  if (rawDist < 1e-5) {
    _upperDir.set(0, -1, 0);
  } else {
    _upperDir.copy(_vD).divideScalar(rawDist);
  }

  const cosA = THREE.MathUtils.clamp(
    (upperLen * upperLen + dist * dist - foreLen * foreLen) / (2 * upperLen * dist),
    -1,
    1
  );
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  _poleVec.copy(poleDir).addScaledVector(_upperDir, -poleDir.dot(_upperDir));
  if (_poleVec.lengthSq() < 1e-5) {
    _poleVec.set(1, 0, 0).addScaledVector(_upperDir, -_upperDir.x);
  }
  if (_poleVec.lengthSq() < 1e-5) {
    _poleVec.set(0, 1, 0).addScaledVector(_upperDir, -_upperDir.y);
  }
  _poleVec.normalize();

  outElbow
    .copy(shoulder)
    .addScaledVector(_upperDir, upperLen * cosA)
    .addScaledVector(_poleVec, upperLen * sinA);
}

function solveTwoBoneArmVec(
  armBone: THREE.Bone | undefined,
  foreArmBone: THREE.Bone | undefined,
  handBone: THREE.Bone | undefined,
  shoulder: THREE.Vector3,
  elbow: THREE.Vector3,
  wrist: THREE.Vector3,
  isLeft: boolean,
  forwardDir: THREE.Vector3,
  plantedFloorHands: boolean,
  overheadHang: boolean
): void {
  if (!armBone) return;

  _upperDir.subVectors(elbow, shoulder);
  if (_upperDir.lengthSq() < 1e-6) {
    _upperDir.copy(isLeft ? _trueLeft : _vE.copy(_trueLeft).negate());
  } else {
    _upperDir.normalize();
  }

  _lowerDir.subVectors(wrist, elbow);
  if (_lowerDir.lengthSq() < 1e-6) {
    _lowerDir.copy(_upperDir);
  } else {
    _lowerDir.normalize();
  }

  _bendCross.crossVectors(_upperDir, _lowerDir);
  const crossLen = _bendCross.length();

  _fallbackCross.crossVectors(_upperDir, forwardDir);
  if (_fallbackCross.lengthSq() < 1e-5) {
    _fallbackCross.crossVectors(_upperDir, _worldUp);
  }
  if (_fallbackCross.lengthSq() < 1e-5) {
    _fallbackCross.copy(_trueLeft);
  } else {
    _fallbackCross.normalize();
  }

  if (crossLen < 0.14) {
    const t = crossLen / 0.14;
    if (crossLen > 1e-5) {
      _bendCross.divideScalar(crossLen);
      if (_bendCross.dot(_fallbackCross) < 0) {
        _fallbackCross.negate();
      }
      _bendCross.lerp(_fallbackCross, 1 - t).normalize();
    } else {
      _bendCross.copy(_fallbackCross);
    }
  } else {
    _bendCross.divideScalar(crossLen);
  }

  if (isLeft) {
    _axisX.copy(_upperDir);
    _axisY.copy(_bendCross).negate();
  } else {
    _axisX.copy(_upperDir).negate();
    _axisY.copy(_bendCross);
  }

  _axisY.addScaledVector(_axisX, -_axisY.dot(_axisX));
  if (_axisY.lengthSq() < 1e-6) {
    _axisY.copy(_worldUp);
    _axisY.addScaledVector(_axisX, -_axisY.dot(_axisX));
  }
  _axisY.normalize();
  _axisZ.crossVectors(_axisX, _axisY).normalize();

  _mat4.makeBasis(_axisX, _axisY, _axisZ);
  _qWorld.setFromRotationMatrix(_mat4);
  setBoneWorldQuaternion(armBone, _qWorld);

  if (foreArmBone) {
    armBone.getWorldQuaternion(_qParent);
    _targetVec.copy(_lowerDir).applyQuaternion(_qParent.invert()).normalize();
    const restAxis = isLeft ? _restLeftArm : _restRightArm;
    foreArmBone.quaternion.setFromUnitVectors(restAxis, _targetVec).normalize();
    foreArmBone.updateMatrixWorld(true);
  }

  if (handBone) {
    if (plantedFloorHands) {
      // Palm flat on Y = 0 floor, fingers pointing forward (-X world)
      if (isLeft) {
        _axisX.set(-1, 0, 0);
        _axisY.set(0, 1, 0);
      } else {
        _axisX.set(1, 0, 0);
        _axisY.set(0, 1, 0);
      }
      _axisZ.crossVectors(_axisX, _axisY).normalize();
      _mat4.makeBasis(_axisX, _axisY, _axisZ);
      _qWorld.setFromRotationMatrix(_mat4);
      setBoneWorldQuaternion(handBone, _qWorld);
    } else if (overheadHang) {
      handBone.quaternion.setFromEuler(_euler.set(0, 0, isLeft ? 0.35 : -0.35));
      handBone.updateMatrixWorld(true);
    } else {
      handBone.quaternion.identity();
      handBone.updateMatrixWorld(true);
    }
  }
}

function solveHeroDownwardArmVec(
  armObj: THREE.Object3D | undefined,
  foreObj: THREE.Object3D | undefined,
  shoulder: THREE.Vector3,
  elbow: THREE.Vector3,
  wrist: THREE.Vector3,
  forwardDir: THREE.Vector3
): void {
  if (!armObj) return;

  _upperDir.subVectors(elbow, shoulder);
  if (_upperDir.lengthSq() < 1e-6) {
    _upperDir.copy(_restDown);
  } else {
    _upperDir.normalize();
  }

  _lowerDir.subVectors(wrist, elbow);
  if (_lowerDir.lengthSq() < 1e-6) {
    _lowerDir.copy(_upperDir);
  } else {
    _lowerDir.normalize();
  }

  _bendCross.crossVectors(_upperDir, _lowerDir);
  const crossLen = _bendCross.length();

  _fallbackCross.copy(_trueLeft);
  _fallbackCross.addScaledVector(_upperDir, -_fallbackCross.dot(_upperDir));
  if (_fallbackCross.lengthSq() < 1e-5) {
    _fallbackCross.crossVectors(_upperDir, forwardDir);
  }
  if (_fallbackCross.lengthSq() < 1e-5) {
    _fallbackCross.set(0, 0, 1);
  } else {
    _fallbackCross.normalize();
  }

  if (crossLen < 0.14) {
    const t = crossLen / 0.14;
    if (crossLen > 1e-5) {
      _bendCross.divideScalar(crossLen);
      if (_bendCross.dot(_fallbackCross) < 0) {
        _bendCross.lerp(_fallbackCross, 1 - t * 0.4).normalize();
      } else {
        _bendCross.lerp(_fallbackCross, 1 - t).normalize();
      }
    } else {
      _bendCross.copy(_fallbackCross);
    }
  } else {
    _bendCross.divideScalar(crossLen);
  }

  _axisY.copy(_upperDir).negate();
  _axisX.copy(_bendCross);
  _axisX.addScaledVector(_axisY, -_axisX.dot(_axisY));
  if (_axisX.lengthSq() < 1e-6) {
    _axisX.copy(_fallbackCross);
  }
  _axisX.normalize();
  _axisZ.crossVectors(_axisX, _axisY).normalize();

  _mat4.makeBasis(_axisX, _axisY, _axisZ);
  _qWorld.setFromRotationMatrix(_mat4);
  setBoneWorldQuaternion(armObj, _qWorld);

  if (foreObj) {
    armObj.getWorldQuaternion(_qParent);
    _targetVec.copy(_lowerDir).applyQuaternion(_qParent.invert()).normalize();
    foreObj.quaternion.setFromUnitVectors(_restDown, _targetVec).normalize();
    foreObj.updateMatrixWorld(true);
  }
}

function solveTwoBoneLegVec(
  upLegBone: THREE.Object3D | undefined,
  legBone: THREE.Object3D | undefined,
  footBone: THREE.Object3D | undefined,
  hip: THREE.Vector3,
  knee: THREE.Vector3,
  ankle: THREE.Vector3,
  trueLeft: THREE.Vector3,
  footMode: 'flat' | 'quadruped_hover' | 'tiptoe' | 'kickback'
): void {
  if (!upLegBone) return;

  _upperDir.subVectors(knee, hip);
  if (_upperDir.lengthSq() < 1e-6) {
    _upperDir.copy(_restDown);
  } else {
    _upperDir.normalize();
  }

  _lowerDir.subVectors(ankle, knee);
  if (_lowerDir.lengthSq() < 1e-6) {
    _lowerDir.copy(_restDown);
  } else {
    _lowerDir.normalize();
  }

  _bendCross.crossVectors(_upperDir, _lowerDir);
  const crossLen = _bendCross.length();

  _fallbackCross.copy(trueLeft);
  _fallbackCross.addScaledVector(_upperDir, -_fallbackCross.dot(_upperDir));
  if (_fallbackCross.lengthSq() < 1e-5) {
    _fallbackCross.set(0, 0, 1);
  } else {
    _fallbackCross.normalize();
  }

  if (crossLen < 0.14) {
    const t = crossLen / 0.14;
    if (crossLen > 1e-5) {
      _bendCross.divideScalar(crossLen);
      if (_bendCross.dot(_fallbackCross) < 0) {
        _bendCross.lerp(_fallbackCross, 1 - t * 0.4).normalize();
      } else {
        _bendCross.lerp(_fallbackCross, 1 - t).normalize();
      }
    } else {
      _bendCross.copy(_fallbackCross);
    }
  } else {
    _bendCross.divideScalar(crossLen);
    if (_bendCross.dot(_fallbackCross) < -0.35) {
      _bendCross.copy(_fallbackCross);
    }
  }

  _axisY.copy(_upperDir).negate();
  _axisX.copy(_bendCross);
  _axisX.addScaledVector(_axisY, -_axisX.dot(_axisY));
  if (_axisX.lengthSq() < 1e-6) {
    _axisX.copy(_fallbackCross);
  }
  _axisX.normalize();
  _axisZ.crossVectors(_axisX, _axisY).normalize();

  _mat4.makeBasis(_axisX, _axisY, _axisZ);
  _qWorld.setFromRotationMatrix(_mat4);
  setBoneWorldQuaternion(upLegBone, _qWorld);

  if (legBone) {
    upLegBone.getWorldQuaternion(_qParent);
    _targetVec.copy(_lowerDir).applyQuaternion(_qParent.invert()).normalize();
    legBone.quaternion.setFromUnitVectors(_restDown, _targetVec).normalize();
    legBone.updateMatrixWorld(true);
  }

  if (footBone) {
    if (footMode === 'flat') {
      _axisX.copy(trueLeft).setY(0);
      if (_axisX.lengthSq() < 1e-5) _axisX.set(0, 0, 1);
      _axisX.normalize();
      _axisY.set(0, 1, 0);
      _axisZ.crossVectors(_axisX, _axisY).normalize();
      _axisX.crossVectors(_axisY, _axisZ).normalize();
      _mat4.makeBasis(_axisX, _axisY, _axisZ);
      _qWorld.setFromRotationMatrix(_mat4);
      setBoneWorldQuaternion(footBone, _qWorld);
    } else if (footMode === 'tiptoe') {
      _axisX.set(0, 0, 1);
      _axisY.set(-0.42, 0.91, 0).normalize();
      _axisZ.crossVectors(_axisX, _axisY).normalize();
      _mat4.makeBasis(_axisX, _axisY, _axisZ);
      _qWorld.setFromRotationMatrix(_mat4);
      setBoneWorldQuaternion(footBone, _qWorld);
    } else if (footMode === 'kickback') {
      footBone.quaternion.setFromEuler(_euler.set(0.65, 0, 0));
      footBone.updateMatrixWorld(true);
    } else {
      // Quadruped hover: align foot backward & parallel above floor (point toes neatly behind shin)
      _axisX.set(0, 0, 1);
      _axisY.set(-0.88, 0.47, 0).normalize();
      _axisZ.crossVectors(_axisX, _axisY).normalize();
      _mat4.makeBasis(_axisX, _axisY, _axisZ);
      _qWorld.setFromRotationMatrix(_mat4);
      setBoneWorldQuaternion(footBone, _qWorld);
    }
  }
}

export function isQuadrupedHoverMovement(movementId: string, pose: Pose3D): boolean {
  if (typeof pose.overheadBarY === 'number') return false;
  if (movementId === 'mega_elephant') return false;
  if (movementId.startsWith('cat_')) return true;
  if (
    movementId === 'reptile_crocodile' ||
    movementId === 'reptile_chameleon' ||
    movementId === 'warmup_spinal_waves' ||
    movementId === 'warmup_scapular_shrugs'
  ) {
    return true;
  }
  return movementId === 'custom_preview' && pose.wristL.y <= 0.12 && pose.wristR.y <= 0.12;
}

export function applyPose3DToMixamoRig(
  bones: MixamoBoneMap,
  modelRoot: THREE.Object3D,
  pose: Pose3D,
  movementId: string,
  group: AnimalGroup,
  phase: 'work' | 'rest',
  timeSec: number
): void {
  const hips = bones.Hips;
  if (!hips) return;

  // 1. Reset all bone rotations cleanly so previous species leaves zero residual twist
  for (const name of CANONICAL_NAMES) {
    const bone = bones[name];
    if (bone) bone.quaternion.identity();
  }
  modelRoot.position.set(0, 0, 0);
  modelRoot.rotation.set(0, 0, 0);
  modelRoot.updateMatrixWorld(true);

  // Measure actual skeleton segment lengths in bind pose
  const upperArmLen = measureBoneDist(bones.LeftArm, bones.LeftForeArm, 0.278);
  const foreArmLen = measureBoneDist(bones.LeftForeArm, bones.LeftHand, 0.283);
  const thighLen = measureBoneDist(bones.LeftUpLeg, bones.LeftLeg, 0.444);
  const shinLen = measureBoneDist(bones.LeftLeg, bones.LeftFoot, 0.444);

  const overheadHang = typeof pose.overheadBarY === 'number';
  const isHoverQuadruped = isQuadrupedHoverMovement(movementId, pose);
  const isPikeQuadruped = movementId === 'mega_elephant';

  // 2. Orient Hips from pelvis -> chest & hipR -> hipL
  setVec(_vA, pose.pelvis);
  setVec(_vB, pose.chest);
  _spineDir.subVectors(_vB, _vA);
  if (_spineDir.lengthSq() < 1e-6) {
    _spineDir.copy(_restUp);
  } else {
    _spineDir.normalize();
  }

  // Clamp quadruped spine pitch so shoulders stay comfortably within arm IK reach of Y = 0
  if (isHoverQuadruped) {
    _spineDir.y = THREE.MathUtils.clamp(_spineDir.y, -0.32, 0.22);
    _spineDir.normalize();
  }

  setVec(_vA, pose.hipR);
  setVec(_vB, pose.hipL);
  _leftDir.subVectors(_vB, _vA);
  if (_leftDir.lengthSq() < 1e-6) {
    _leftDir.set(0, 0, 1);
  } else {
    _leftDir.normalize();
  }

  _forwardDir.crossVectors(_leftDir, _spineDir);
  if (_forwardDir.lengthSq() < 1e-6) {
    _forwardDir.copy(_worldForward);
  } else {
    _forwardDir.normalize();
  }
  _trueLeft.crossVectors(_spineDir, _forwardDir).normalize();

  _mat4.makeBasis(_trueLeft, _spineDir, _forwardDir);
  _qWorld.setFromRotationMatrix(_mat4);
  setBoneWorldQuaternion(hips, _qWorld);

  // 3. Spine subtle anatomical curvature + mobility waves
  const waveAngle =
    movementId === 'warmup_spinal_waves'
      ? Math.sin((timeSec / 3.6) * Math.PI * 2) * 0.22
      : 0;
  const twistAngle =
    movementId === 'cooldown_thoracic_twist'
      ? Math.sin((timeSec / 3.6) * Math.PI * 2) * 0.28
      : movementId === 'primate_chimp' && phase === 'work'
      ? Math.sin((timeSec / 3.6) * Math.PI * 2) * 0.16
      : 0;
  const sideBendAngle =
    movementId === 'primate_gibbon' && phase === 'work'
      ? Math.sin((timeSec / 3.6) * Math.PI * 2) * 0.14
      : 0;
  const quadrupedExtension = isHoverQuadruped ? -0.08 : 0;

  if (bones.Spine) {
    bones.Spine.quaternion.setFromEuler(
      _euler.set(waveAngle * 0.65, twistAngle * 0.4, sideBendAngle * 0.4)
    );
    bones.Spine.updateMatrixWorld(true);
  }
  if (bones.Spine1) {
    bones.Spine1.quaternion.setFromEuler(
      _euler.set(waveAngle * 0.85, twistAngle * 0.7, sideBendAngle * 0.7)
    );
    bones.Spine1.updateMatrixWorld(true);
  }
  if (bones.Spine2) {
    bones.Spine2.quaternion.setFromEuler(
      _euler.set(quadrupedExtension + waveAngle * 0.5, twistAngle * 0.6, sideBendAngle * 0.6)
    );
    bones.Spine2.updateMatrixWorld(true);
  }

  // 4. Neck & Head gaze alignment
  if (bones.Neck) {
    setVec(_vA, pose.chest);
    setVec(_vB, pose.head);
    _targetVec.subVectors(_vB, _vA);
    if (_targetVec.lengthSq() > 1e-6) {
      _targetVec.normalize();
      if (bones.Neck.parent) {
        bones.Neck.parent.getWorldQuaternion(_qParent);
        _vC.copy(_targetVec).applyQuaternion(_qParent.invert()).normalize();
        bones.Neck.quaternion.setFromUnitVectors(_restUp, _vC);
        _euler.setFromQuaternion(bones.Neck.quaternion, 'YXZ');
        _euler.x = THREE.MathUtils.clamp(_euler.x, -0.65, 0.45);
        _euler.y = THREE.MathUtils.clamp(_euler.y, -0.35, 0.35);
        _euler.z = THREE.MathUtils.clamp(_euler.z, -0.25, 0.25);
        bones.Neck.quaternion.setFromEuler(_euler);
        bones.Neck.updateMatrixWorld(true);
      }
    }
  }
  if (bones.Head) {
    const gazeLift = isHoverQuadruped ? -0.36 : 0;
    const jawBreath =
      (group === 'BigCats' || movementId.startsWith('cat_')) && phase === 'work'
        ? -Math.min(0.18, ((pose.jawAngleDeg ?? 0) / 85) * 0.16)
        : 0;
    bones.Head.quaternion.setFromEuler(_euler.set(gazeLift + jawBreath, 0, 0));
    bones.Head.updateMatrixWorld(true);
  }

  // 5. Clavicle elevation for overhead / pike arms
  const armElevLeft =
    pose.elbowL.y > pose.chest.y + 0.12 || overheadHang ? 0.22 : 0;
  const armElevRight =
    pose.elbowR.y > pose.chest.y + 0.12 || overheadHang ? 0.22 : 0;
  if (bones.LeftShoulder) {
    bones.LeftShoulder.quaternion.setFromEuler(_euler.set(0, 0, armElevLeft));
    bones.LeftShoulder.updateMatrixWorld(true);
  }
  if (bones.RightShoulder) {
    bones.RightShoulder.quaternion.setFromEuler(_euler.set(0, 0, -armElevRight));
    bones.RightShoulder.updateMatrixWorld(true);
  }

  // 6. Position Hips cleanly BEFORE solving 2-bone IK so all world coordinates match Y = 0 floor
  if (isHoverQuadruped) {
    // Target hip height keeps thighs flexed ~95° forward with knees hovering 0.08-0.12m above floor
    const maxArmSpan = upperArmLen + foreArmLen - 0.045; // ~0.516m
    const desiredKneeY =
      movementId === 'cat_jaguar' || movementId === 'reptile_crocodile'
        ? 0.078
        : movementId === 'cat_cougar' || movementId === 'cat_lion'
        ? 0.105
        : 0.092;

    // 95° hip flexion places knee ~0.996 * thighLen below hip, or lower for Jaguar/Crocodile crouch
    const nominalHipY =
      movementId === 'cat_jaguar'
        ? 0.40
        : movementId === 'reptile_crocodile'
        ? 0.34
        : movementId === 'cat_cougar'
        ? 0.52
        : desiredKneeY + thighLen * 0.96;

    // Incorporate push-up dip from pose.chest.y relative to standing chest height
    const dipDrop = THREE.MathUtils.clamp(0.50 - pose.chest.y, -0.06, 0.26);
    const targetHipsY = THREE.MathUtils.clamp(
      nominalHipY - dipDrop * 0.28,
      0.30,
      maxArmSpan
    );

    hips.getWorldPosition(_vA);
    modelRoot.position.set(pose.pelvis.x - _vA.x, targetHipsY - _vA.y, 0);
    modelRoot.updateMatrixWorld(true);

    // Check shoulder height stays within arm reach so hands ALWAYS touch Y = 0
    if (bones.LeftArm) {
      bones.LeftArm.getWorldPosition(_vB);
      const maxAllowedShoulderY = 0.036 + maxArmSpan;
      if (_vB.y > maxAllowedShoulderY) {
        modelRoot.position.y -= _vB.y - maxAllowedShoulderY;
        modelRoot.updateMatrixWorld(true);
      }
    }
  } else if (isPikeQuadruped) {
    // Elephant high A-frame pike: keep hips high enough for straight legs + arms touching Y = 0
    const legClearance = thighLen + shinLen; // ~0.888m
    const pikeDip = THREE.MathUtils.clamp(0.62 - pose.chest.y, 0, 0.26);
    const targetHipsY = THREE.MathUtils.clamp(legClearance * 0.90 - pikeDip * 0.25, 0.68, 0.88);
    hips.getWorldPosition(_vA);
    modelRoot.position.set(pose.pelvis.x - _vA.x, targetHipsY - _vA.y, 0);
    modelRoot.updateMatrixWorld(true);
  }

  // 7. Solve Legs & Arms
  const palmFloorY = 0.036;

  if (isHoverQuadruped) {
    const isChameleonReach = movementId === 'reptile_chameleon' && pose.wristL.y > 0.14;

    // 7a. Quadruped Arms: Exact 2-bone IK planting hands cleanly on Y = 0 with elbows pointing BACK
    const elbowPoleFlare =
      movementId === 'reptile_crocodile'
        ? 0.42
        : movementId === 'cat_leopard'
        ? 0.06
        : 0.18;

    const solveQuadArm = (
      armBone: THREE.Bone | undefined,
      foreBone: THREE.Bone | undefined,
      handBone: THREE.Bone | undefined,
      wristPose: Vec3,
      elbowPose: Vec3,
      isLeft: boolean,
      reaching: boolean
    ) => {
      if (!armBone) return;
      const shoulderPos = new THREE.Vector3();
      armBone.getWorldPosition(shoulderPos);

      if (reaching) {
        setVec(_vB, elbowPose);
        setVec(_vC, wristPose);
        solveTwoBoneArmVec(armBone, foreBone, handBone, shoulderPos, _vB, _vC, isLeft, _forwardDir, false, false);
        return;
      }

      const handX =
        movementId === 'cat_cheetah'
          ? shoulderPos.x - 0.16
          : movementId === 'cat_leopard'
          ? shoulderPos.x
          : shoulderPos.x - 0.03;
      const handZ =
        movementId === 'cat_leopard'
          ? (isLeft ? 0.09 : -0.09)
          : movementId === 'reptile_crocodile'
          ? (isLeft ? 0.34 : -0.34)
          : isLeft
          ? Math.max(0.16, Math.abs(wristPose.z))
          : -Math.max(0.16, Math.abs(wristPose.z));

      const wristTarget = new THREE.Vector3(handX, palmFloorY, handZ);
      const pole = new THREE.Vector3(1.0, 0.24, isLeft ? elbowPoleFlare : -elbowPoleFlare).normalize();
      const elbowPos = new THREE.Vector3();
      solveElbowTargetIK(elbowPos, shoulderPos, wristTarget, upperArmLen, foreArmLen, pole);
      solveTwoBoneArmVec(armBone, foreBone, handBone, shoulderPos, elbowPos, wristTarget, isLeft, _forwardDir, true, false);
    };

    solveQuadArm(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, pose.wristL, pose.elbowL, true, isChameleonReach);
    solveQuadArm(bones.RightArm, bones.RightForeArm, bones.RightHand, pose.wristR, pose.elbowR, false, false);

    // 7b. Quadruped Legs: Hips flexed ~95° forward, knees bent ~100°, shins horizontal & parallel above Y = 0
    const solveQuadLeg = (
      upLegBone: THREE.Bone | undefined,
      legBone: THREE.Bone | undefined,
      footBone: THREE.Bone | undefined,
      kneePose: Vec3,
      anklePose: Vec3,
      isLeft: boolean,
      reaching: boolean
    ) => {
      if (!upLegBone) return;
      const hipPos = new THREE.Vector3();
      upLegBone.getWorldPosition(hipPos);

      if (reaching) {
        setVec(_vB, kneePose);
        setVec(_vC, anklePose);
        solveTwoBoneLegVec(upLegBone, legBone, footBone, hipPos, _vB, _vC, _trueLeft, 'quadruped_hover');
        return;
      }

      const kneeHoverY =
        movementId === 'cat_jaguar' || movementId === 'reptile_crocodile'
          ? 0.082
          : movementId === 'cat_cougar' || movementId === 'cat_lion'
          ? 0.105
          : 0.092;

      const splayZ =
        movementId === 'reptile_crocodile'
          ? (isLeft ? 0.10 : -0.10)
          : movementId === 'cat_jaguar'
          ? (isLeft ? 0.05 : -0.05)
          : movementId === 'cat_leopard'
          ? (isLeft ? -0.02 : 0.02)
          : 0;

      // Exact ~95° hip flexion (or deeper forward flexion on low crocodile/jaguar sprawls)
      const dy = THREE.MathUtils.clamp(hipPos.y - kneeHoverY, thighLen * 0.42, thighLen * 0.996);
      const horizSq = Math.max(0, thighLen * thighLen - dy * dy);
      const dz = THREE.MathUtils.clamp(splayZ, -Math.sqrt(horizSq) * 0.7, Math.sqrt(horizSq) * 0.7);
      const dxForward = -Math.sqrt(Math.max(0, horizSq - dz * dz));

      // Keep minimum forward knee bias (~95° hip flexion) unless crouch requires deeper flexion
      const kneePos = new THREE.Vector3(
        hipPos.x + Math.min(-0.035, dxForward),
        hipPos.y - dy,
        hipPos.z + dz
      );

      // Re-project to exact thighLen
      _vD.subVectors(kneePos, hipPos).normalize().multiplyScalar(thighLen);
      kneePos.copy(hipPos).add(_vD);

      // ~100° knee bend: shin extends horizontally backward (+X) and parallel above the floor
      const shinRise = 0.018; // keeps shin horizontal (~2.3° slight ankle clearance)
      const shinBackX = Math.sqrt(Math.max(0, shinLen * shinLen - shinRise * shinRise));
      const anklePos = new THREE.Vector3(
        kneePos.x + shinBackX,
        kneePos.y + shinRise,
        kneePos.z
      );

      solveTwoBoneLegVec(upLegBone, legBone, footBone, hipPos, kneePos, anklePos, _trueLeft, 'quadruped_hover');
    };

    solveQuadLeg(bones.LeftUpLeg, bones.LeftLeg, bones.LeftFoot, pose.kneeL, pose.ankleL, true, false);
    solveQuadLeg(bones.RightUpLeg, bones.RightLeg, bones.RightFoot, pose.kneeR, pose.ankleR, false, isChameleonReach);
  } else if (isPikeQuadruped) {
    // ELEPHANT A-FRAME PIKE: straight legs planted on Y = 0 + 2-bone arm IK planting hands on Y = 0 with elbows back
    setVec(_vA, pose.hipL); setVec(_vB, pose.kneeL); setVec(_vC, pose.ankleL);
    solveTwoBoneLegVec(bones.LeftUpLeg, bones.LeftLeg, bones.LeftFoot, _vA, _vB, _vC, _trueLeft, 'flat');

    setVec(_vA, pose.hipR); setVec(_vB, pose.kneeR); setVec(_vC, pose.ankleR);
    solveTwoBoneLegVec(bones.RightUpLeg, bones.RightLeg, bones.RightFoot, _vA, _vB, _vC, _trueLeft, 'flat');

    // Ground feet cleanly first, then solve exact arm IK to Y = 0!
    modelRoot.updateMatrixWorld(true);
    let minFootY = Infinity;
    for (const entry of [
      { b: bones.LeftToeBase, pad: 0.032 },
      { b: bones.RightToeBase, pad: 0.032 },
      { b: bones.LeftFoot, pad: 0.068 },
      { b: bones.RightFoot, pad: 0.068 },
    ]) {
      if (!entry.b) continue;
      entry.b.getWorldPosition(_vB);
      if (_vB.y - entry.pad < minFootY) minFootY = _vB.y - entry.pad;
    }
    if (Number.isFinite(minFootY)) {
      modelRoot.position.y += 0.012 - minFootY;
      modelRoot.updateMatrixWorld(true);
    }

    const solvePikeArm = (
      armBone: THREE.Bone | undefined,
      foreBone: THREE.Bone | undefined,
      handBone: THREE.Bone | undefined,
      wristPose: Vec3,
      isLeft: boolean
    ) => {
      if (!armBone) return;
      const shoulderPos = new THREE.Vector3();
      armBone.getWorldPosition(shoulderPos);

      // Keep shoulder within arm reach of Y = 0
      const maxReach = upperArmLen + foreArmLen - 0.02;
      if (shoulderPos.y - palmFloorY > maxReach) {
        modelRoot.position.y -= shoulderPos.y - palmFloorY - maxReach;
        modelRoot.updateMatrixWorld(true);
        armBone.getWorldPosition(shoulderPos);
      }

      const wristTarget = new THREE.Vector3(
        shoulderPos.x - 0.10,
        palmFloorY,
        isLeft ? Math.abs(wristPose.z) : -Math.abs(wristPose.z)
      );
      const pole = new THREE.Vector3(1.0, 0.25, isLeft ? 0.22 : -0.22).normalize();
      const elbowPos = new THREE.Vector3();
      solveElbowTargetIK(elbowPos, shoulderPos, wristTarget, upperArmLen, foreArmLen, pole);
      solveTwoBoneArmVec(armBone, foreBone, handBone, shoulderPos, elbowPos, wristTarget, isLeft, _forwardDir, true, false);
    };

    solvePikeArm(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, pose.wristL, true);
    solvePikeArm(bones.RightArm, bones.RightForeArm, bones.RightHand, pose.wristR, false);
  } else {
    // UPRIGHT / SQUAT / HANGING / SINGLE-LEG POSTURES (Primates, Rhino, Hippo, Horse, Frog, Crane, Cool-Down, Wrist Circles)
    setVec(_vA, pose.shoulderL); setVec(_vB, pose.elbowL); setVec(_vC, pose.wristL);
    solveTwoBoneArmVec(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, _vA, _vB, _vC, true, _forwardDir, false, overheadHang);

    setVec(_vA, pose.shoulderR); setVec(_vB, pose.elbowR); setVec(_vC, pose.wristR);
    solveTwoBoneArmVec(bones.RightArm, bones.RightForeArm, bones.RightHand, _vA, _vB, _vC, false, _forwardDir, false, overheadHang);

    const leftFootMode = movementId === 'equine_horse' ? 'tiptoe' : 'flat';
    const rightFootMode = movementId === 'equine_horse' ? 'kickback' : 'flat';

    setVec(_vA, pose.hipL); setVec(_vB, pose.kneeL); setVec(_vC, pose.ankleL);
    solveTwoBoneLegVec(bones.LeftUpLeg, bones.LeftLeg, bones.LeftFoot, _vA, _vB, _vC, _trueLeft, leftFootMode);

    setVec(_vA, pose.hipR); setVec(_vB, pose.kneeR); setVec(_vC, pose.ankleR);
    solveTwoBoneLegVec(bones.RightUpLeg, bones.RightLeg, bones.RightFoot, _vA, _vB, _vC, _trueLeft, rightFootMode);

    modelRoot.updateMatrixWorld(true);
    hips.getWorldPosition(_vA);
    const deltaX = pose.pelvis.x - _vA.x;

    if (overheadHang && typeof pose.overheadBarY === 'number') {
      const lh = bones.LeftHand;
      const rh = bones.RightHand;
      if (lh && rh && movementId !== 'primate_gibbon') {
        lh.getWorldPosition(_vB);
        rh.getWorldPosition(_vC);
        const handAvgY = (_vB.y + _vC.y) * 0.5;
        const handAvgX = (_vB.x + _vC.x) * 0.5;
        modelRoot.position.set(-handAvgX, pose.overheadBarY - 0.04 - handAvgY, 0);
      } else if (lh) {
        lh.getWorldPosition(_vB);
        modelRoot.position.set(-_vB.x, pose.overheadBarY - 0.04 - _vB.y, 0);
      }
    } else {
      let minContactY = Infinity;
      for (const entry of [
        { bone: bones.LeftToeBase, pad: 0.032 },
        { bone: bones.RightToeBase, pad: 0.032 },
        { bone: bones.LeftFoot, pad: 0.068 },
        { bone: bones.RightFoot, pad: 0.068 },
      ]) {
        if (!entry.bone) continue;
        entry.bone.getWorldPosition(_vB);
        const bottomY = _vB.y - entry.pad;
        if (bottomY < minContactY) minContactY = bottomY;
      }
      const offsetY = Number.isFinite(minContactY) ? 0.012 - minContactY : 0;
      modelRoot.position.set(deltaX, offsetY, 0);
    }
  }

  modelRoot.updateMatrixWorld(true);
}

export function applyPose3DToHeroRig(
  hero: HeroRigMap,
  modelRoot: THREE.Object3D,
  pose: Pose3D,
  movementId: string,
  group: AnimalGroup,
  phase: 'work' | 'rest',
  timeSec: number
): void {
  const hips = hero.Hips;
  if (!hips) return;

  for (const name of HERO_JOINT_NAMES) {
    const node = hero[name];
    if (node) node.quaternion.identity();
  }
  hips.position.set(0, 0.95, 0);
  modelRoot.position.set(0, 0, 0);
  modelRoot.rotation.set(0, 0, 0);
  modelRoot.updateMatrixWorld(true);

  const upperArmLen = measureObjDist(hero.UpperArm_L, hero.Forearm_L, 0.28);
  const foreArmLen = 0.27;
  const thighLen = measureObjDist(hero.Thigh_L, hero.Shin_L, 0.40);
  const shinLen = measureObjDist(hero.Shin_L, hero.Boot_L, 0.40);

  const overheadHang = typeof pose.overheadBarY === 'number';
  const isHoverQuadruped = isQuadrupedHoverMovement(movementId, pose);
  const isPikeQuadruped = movementId === 'mega_elephant';

  setVec(_vA, pose.pelvis);
  setVec(_vB, pose.chest);
  _spineDir.subVectors(_vB, _vA);
  if (_spineDir.lengthSq() < 1e-6) {
    _spineDir.copy(_restUp);
  } else {
    _spineDir.normalize();
  }

  if (isHoverQuadruped) {
    _spineDir.y = THREE.MathUtils.clamp(_spineDir.y, -0.32, 0.22);
    _spineDir.normalize();
  }

  setVec(_vA, pose.hipR);
  setVec(_vB, pose.hipL);
  _leftDir.subVectors(_vB, _vA);
  if (_leftDir.lengthSq() < 1e-6) {
    _leftDir.set(0, 0, 1);
  } else {
    _leftDir.normalize();
  }

  _forwardDir.crossVectors(_leftDir, _spineDir);
  if (_forwardDir.lengthSq() < 1e-6) {
    _forwardDir.copy(_worldForward);
  } else {
    _forwardDir.normalize();
  }
  _trueLeft.crossVectors(_spineDir, _forwardDir).normalize();

  _mat4.makeBasis(_trueLeft, _spineDir, _forwardDir);
  _qWorld.setFromRotationMatrix(_mat4);
  setBoneWorldQuaternion(hips, _qWorld);

  const waveAngle =
    movementId === 'warmup_spinal_waves'
      ? Math.sin((timeSec / 3.6) * Math.PI * 2) * 0.22
      : 0;
  const twistAngle =
    movementId === 'cooldown_thoracic_twist'
      ? Math.sin((timeSec / 3.6) * Math.PI * 2) * 0.28
      : movementId === 'primate_chimp' && phase === 'work'
      ? Math.sin((timeSec / 3.6) * Math.PI * 2) * 0.16
      : 0;
  const sideBendAngle =
    movementId === 'primate_gibbon' && phase === 'work'
      ? Math.sin((timeSec / 3.6) * Math.PI * 2) * 0.14
      : 0;
  const quadrupedExtension = isHoverQuadruped ? -0.08 : 0;

  if (hero.Spine) {
    hero.Spine.quaternion.setFromEuler(
      _euler.set(quadrupedExtension + waveAngle, twistAngle, sideBendAngle)
    );
    hero.Spine.updateMatrixWorld(true);
  }
  if (hero.Head) {
    const gazeLift = isHoverQuadruped ? -0.92 : isPikeQuadruped ? -0.45 : 0;
    const jawBreath =
      (group === 'BigCats' || movementId.startsWith('cat_')) && phase === 'work'
        ? -Math.min(0.18, ((pose.jawAngleDeg ?? 0) / 85) * 0.16)
        : 0;
    hero.Head.quaternion.setFromEuler(_euler.set(gazeLift + jawBreath, 0, 0));
    hero.Head.updateMatrixWorld(true);
  }

  const palmFloorY = 0.055;

  if (isHoverQuadruped) {
    const maxArmSpan = upperArmLen + foreArmLen - 0.045;
    const desiredKneeY =
      movementId === 'cat_jaguar' || movementId === 'reptile_crocodile'
        ? 0.078
        : movementId === 'cat_cougar' || movementId === 'cat_lion'
        ? 0.105
        : 0.092;

    const nominalHipY =
      movementId === 'cat_jaguar'
        ? 0.40
        : movementId === 'reptile_crocodile'
        ? 0.34
        : movementId === 'cat_cougar'
        ? 0.50
        : desiredKneeY + thighLen * 0.96;

    const dipDrop = THREE.MathUtils.clamp(0.50 - pose.chest.y, -0.06, 0.26);
    const targetHipsY = THREE.MathUtils.clamp(
      nominalHipY - dipDrop * 0.28,
      0.28,
      maxArmSpan
    );

    hips.getWorldPosition(_vA);
    modelRoot.position.set(pose.pelvis.x - _vA.x, targetHipsY - _vA.y, 0);
    modelRoot.updateMatrixWorld(true);

    if (hero.UpperArm_L) {
      hero.UpperArm_L.getWorldPosition(_vB);
      const maxAllowedShoulderY = palmFloorY + maxArmSpan;
      if (_vB.y > maxAllowedShoulderY) {
        modelRoot.position.y -= _vB.y - maxAllowedShoulderY;
        modelRoot.updateMatrixWorld(true);
      }
    }
  } else if (isPikeQuadruped) {
    const legClearance = thighLen + shinLen;
    const pikeDip = THREE.MathUtils.clamp(0.62 - pose.chest.y, 0, 0.26);
    const targetHipsY = THREE.MathUtils.clamp(legClearance * 0.90 - pikeDip * 0.25, 0.62, 0.84);
    hips.getWorldPosition(_vA);
    modelRoot.position.set(pose.pelvis.x - _vA.x, targetHipsY - _vA.y, 0);
    modelRoot.updateMatrixWorld(true);
  }

  if (isHoverQuadruped) {
    const isChameleonReach = movementId === 'reptile_chameleon' && pose.wristL.y > 0.14;
    const elbowPoleFlare =
      movementId === 'reptile_crocodile'
        ? 0.42
        : movementId === 'cat_leopard'
        ? 0.06
        : 0.18;

    const solveQuadArm = (
      armObj: THREE.Object3D | undefined,
      foreObj: THREE.Object3D | undefined,
      wristPose: Vec3,
      elbowPose: Vec3,
      isLeft: boolean,
      reaching: boolean
    ) => {
      if (!armObj) return;
      const shoulderPos = new THREE.Vector3();
      armObj.getWorldPosition(shoulderPos);

      if (reaching) {
        setVec(_vB, elbowPose);
        setVec(_vC, wristPose);
        solveHeroDownwardArmVec(armObj, foreObj, shoulderPos, _vB, _vC, _forwardDir);
        return;
      }

      const handX =
        movementId === 'cat_cheetah'
          ? shoulderPos.x - 0.16
          : movementId === 'cat_leopard'
          ? shoulderPos.x
          : shoulderPos.x - 0.03;
      const handZ =
        movementId === 'cat_leopard'
          ? (isLeft ? 0.09 : -0.09)
          : movementId === 'reptile_crocodile'
          ? (isLeft ? 0.34 : -0.34)
          : isLeft
          ? Math.max(0.16, Math.abs(wristPose.z))
          : -Math.max(0.16, Math.abs(wristPose.z));

      const wristTarget = new THREE.Vector3(handX, palmFloorY, handZ);
      const pole = new THREE.Vector3(1.0, 0.24, isLeft ? elbowPoleFlare : -elbowPoleFlare).normalize();
      const elbowPos = new THREE.Vector3();
      solveElbowTargetIK(elbowPos, shoulderPos, wristTarget, upperArmLen, foreArmLen, pole);
      solveHeroDownwardArmVec(armObj, foreObj, shoulderPos, elbowPos, wristTarget, _forwardDir);
    };

    solveQuadArm(hero.UpperArm_L, hero.Forearm_L, pose.wristL, pose.elbowL, true, isChameleonReach);
    solveQuadArm(hero.UpperArm_R, hero.Forearm_R, pose.wristR, pose.elbowR, false, false);

    const solveQuadLeg = (
      upLegObj: THREE.Object3D | undefined,
      legObj: THREE.Object3D | undefined,
      bootObj: THREE.Object3D | undefined,
      kneePose: Vec3,
      anklePose: Vec3,
      isLeft: boolean,
      reaching: boolean
    ) => {
      if (!upLegObj) return;
      const hipPos = new THREE.Vector3();
      upLegObj.getWorldPosition(hipPos);

      if (reaching) {
        setVec(_vB, kneePose);
        setVec(_vC, anklePose);
        solveTwoBoneLegVec(upLegObj, legObj, bootObj, hipPos, _vB, _vC, _trueLeft, 'quadruped_hover');
        return;
      }

      const kneeHoverY =
        movementId === 'cat_jaguar' || movementId === 'reptile_crocodile'
          ? 0.082
          : movementId === 'cat_cougar' || movementId === 'cat_lion'
          ? 0.105
          : 0.092;

      const splayZ =
        movementId === 'reptile_crocodile'
          ? (isLeft ? 0.10 : -0.10)
          : movementId === 'cat_jaguar'
          ? (isLeft ? 0.05 : -0.05)
          : movementId === 'cat_leopard'
          ? (isLeft ? -0.02 : 0.02)
          : 0;

      const dy = THREE.MathUtils.clamp(hipPos.y - kneeHoverY, thighLen * 0.42, thighLen * 0.996);
      const horizSq = Math.max(0, thighLen * thighLen - dy * dy);
      const dz = THREE.MathUtils.clamp(splayZ, -Math.sqrt(horizSq) * 0.7, Math.sqrt(horizSq) * 0.7);
      const dxForward = -Math.sqrt(Math.max(0, horizSq - dz * dz));

      const kneePos = new THREE.Vector3(
        hipPos.x + Math.min(-0.035, dxForward),
        hipPos.y - dy,
        hipPos.z + dz
      );

      _vD.subVectors(kneePos, hipPos).normalize().multiplyScalar(thighLen);
      kneePos.copy(hipPos).add(_vD);

      const shinRise = 0.018;
      const shinBackX = Math.sqrt(Math.max(0, shinLen * shinLen - shinRise * shinRise));
      const anklePos = new THREE.Vector3(
        kneePos.x + shinBackX,
        kneePos.y + shinRise,
        kneePos.z
      );

      solveTwoBoneLegVec(upLegObj, legObj, bootObj, hipPos, kneePos, anklePos, _trueLeft, 'quadruped_hover');
    };

    solveQuadLeg(hero.Thigh_L, hero.Shin_L, hero.Boot_L, pose.kneeL, pose.ankleL, true, false);
    solveQuadLeg(hero.Thigh_R, hero.Shin_R, hero.Boot_R, pose.kneeR, pose.ankleR, false, isChameleonReach);
  } else if (isPikeQuadruped) {
    setVec(_vA, pose.hipL); setVec(_vB, pose.kneeL); setVec(_vC, pose.ankleL);
    solveTwoBoneLegVec(hero.Thigh_L, hero.Shin_L, hero.Boot_L, _vA, _vB, _vC, _trueLeft, 'flat');

    setVec(_vA, pose.hipR); setVec(_vB, pose.kneeR); setVec(_vC, pose.ankleR);
    solveTwoBoneLegVec(hero.Thigh_R, hero.Shin_R, hero.Boot_R, _vA, _vB, _vC, _trueLeft, 'flat');

    modelRoot.updateMatrixWorld(true);
    let minBootY = Infinity;
    for (const b of [hero.Boot_L, hero.Boot_R]) {
      if (!b) continue;
      b.getWorldPosition(_vB);
      if (_vB.y - 0.08 < minBootY) minBootY = _vB.y - 0.08;
    }
    if (Number.isFinite(minBootY)) {
      modelRoot.position.y += 0.006 - minBootY;
      modelRoot.updateMatrixWorld(true);
    }

    const solvePikeArm = (
      armObj: THREE.Object3D | undefined,
      foreObj: THREE.Object3D | undefined,
      wristPose: Vec3,
      isLeft: boolean
    ) => {
      if (!armObj) return;
      const shoulderPos = new THREE.Vector3();
      armObj.getWorldPosition(shoulderPos);

      const maxReach = upperArmLen + foreArmLen - 0.02;
      if (shoulderPos.y - palmFloorY > maxReach) {
        modelRoot.position.y -= shoulderPos.y - palmFloorY - maxReach;
        modelRoot.updateMatrixWorld(true);
        armObj.getWorldPosition(shoulderPos);
      }

      const wristTarget = new THREE.Vector3(
        shoulderPos.x - 0.10,
        palmFloorY,
        isLeft ? Math.abs(wristPose.z) : -Math.abs(wristPose.z)
      );
      const pole = new THREE.Vector3(1.0, 0.25, isLeft ? 0.22 : -0.22).normalize();
      const elbowPos = new THREE.Vector3();
      solveElbowTargetIK(elbowPos, shoulderPos, wristTarget, upperArmLen, foreArmLen, pole);
      solveHeroDownwardArmVec(armObj, foreObj, shoulderPos, elbowPos, wristTarget, _forwardDir);
    };

    solvePikeArm(hero.UpperArm_L, hero.Forearm_L, pose.wristL, true);
    solvePikeArm(hero.UpperArm_R, hero.Forearm_R, pose.wristR, false);
  } else {
    setVec(_vA, pose.shoulderL); setVec(_vB, pose.elbowL); setVec(_vC, pose.wristL);
    solveHeroDownwardArmVec(hero.UpperArm_L, hero.Forearm_L, _vA, _vB, _vC, _forwardDir);

    setVec(_vA, pose.shoulderR); setVec(_vB, pose.elbowR); setVec(_vC, pose.wristR);
    solveHeroDownwardArmVec(hero.UpperArm_R, hero.Forearm_R, _vA, _vB, _vC, _forwardDir);

    const leftFootMode = movementId === 'equine_horse' ? 'tiptoe' : 'flat';
    const rightFootMode = movementId === 'equine_horse' ? 'kickback' : 'flat';

    setVec(_vA, pose.hipL); setVec(_vB, pose.kneeL); setVec(_vC, pose.ankleL);
    solveTwoBoneLegVec(hero.Thigh_L, hero.Shin_L, hero.Boot_L, _vA, _vB, _vC, _trueLeft, leftFootMode);

    setVec(_vA, pose.hipR); setVec(_vB, pose.kneeR); setVec(_vC, pose.ankleR);
    solveTwoBoneLegVec(hero.Thigh_R, hero.Shin_R, hero.Boot_R, _vA, _vB, _vC, _trueLeft, rightFootMode);

    modelRoot.updateMatrixWorld(true);
    hips.getWorldPosition(_vA);
    const deltaX = pose.pelvis.x - _vA.x;

    if (overheadHang && typeof pose.overheadBarY === 'number') {
      const getHandTip = (foreObj: THREE.Object3D | undefined, out: THREE.Vector3) => {
        if (!foreObj) return false;
        foreObj.getWorldPosition(out);
        foreObj.getWorldQuaternion(_qWorld);
        _vE.set(0, -foreArmLen, 0).applyQuaternion(_qWorld);
        out.add(_vE);
        return true;
      };
      const hasL = getHandTip(hero.Forearm_L, _vB);
      const hasR = getHandTip(hero.Forearm_R, _vC);
      if (hasL && hasR && movementId !== 'primate_gibbon') {
        const handAvgY = (_vB.y + _vC.y) * 0.5;
        const handAvgX = (_vB.x + _vC.x) * 0.5;
        modelRoot.position.set(-handAvgX, pose.overheadBarY - 0.02 - handAvgY, 0);
      } else if (hasL) {
        modelRoot.position.set(-_vB.x, pose.overheadBarY - 0.02 - _vB.y, 0);
      }
    } else {
      let minContactY = Infinity;
      for (const boot of [hero.Boot_L, hero.Boot_R]) {
        if (!boot) continue;
        boot.getWorldPosition(_vB);
        const bottomY = _vB.y - 0.08;
        if (bottomY < minContactY) minContactY = bottomY;
      }
      const offsetY = Number.isFinite(minContactY) ? 0.006 - minContactY : 0;
      modelRoot.position.set(deltaX, offsetY, 0);
    }
  }

  modelRoot.updateMatrixWorld(true);
}

export function getActiveMuscleAnchors(
  pose: Pose3D,
  bones?: MixamoBoneMap | null,
  hero?: HeroRigMap | null
): MuscleAnchor[] {
  const anchors: MuscleAnchor[] = [];
  const seen = new Set<string>();

  const pushPoint = (part: AnatomicalPart, pos: THREE.Vector3) => {
    const key = `${Math.round(pos.x * 20)}:${Math.round(pos.y * 20)}:${Math.round(pos.z * 20)}`;
    if (seen.has(key)) return;
    seen.add(key);
    anchors.push({ part, position: pos });
  };

  const midObj = (
    a: THREE.Object3D | undefined,
    b: THREE.Object3D | undefined,
    fallbackA: Vec3,
    fallbackB: Vec3
  ) => {
    const out = new THREE.Vector3();
    if (a && b) {
      a.getWorldPosition(_vA);
      b.getWorldPosition(_vB);
      return out.addVectors(_vA, _vB).multiplyScalar(0.5);
    }
    return out.set(
      (fallbackA.x + fallbackB.x) * 0.5,
      (fallbackA.y + fallbackB.y) * 0.5,
      (fallbackA.z + fallbackB.z) * 0.5
    );
  };

  const singleObj = (a: THREE.Object3D | undefined, fallback: Vec3) => {
    const out = new THREE.Vector3();
    if (a) {
      return a.getWorldPosition(out);
    }
    return out.set(fallback.x, fallback.y, fallback.z);
  };

  for (const part of pose.activeParts) {
    if (anchors.length >= 6) break;
    switch (part) {
      case 'core':
        pushPoint(part, midObj(bones?.Hips ?? hero?.Hips, bones?.Spine1 ?? bones?.Spine ?? hero?.Spine, pose.pelvis, pose.chest));
        break;
      case 'chest':
        pushPoint(part, singleObj(bones?.Spine2 ?? hero?.Spine, pose.chest));
        break;
      case 'back':
        pushPoint(part, midObj(bones?.Spine1 ?? bones?.Spine ?? hero?.Hips, bones?.Spine2 ?? hero?.Spine, pose.pelvis, pose.chest));
        break;
      case 'glutes':
        pushPoint(part, singleObj(bones?.Hips ?? hero?.Hips, pose.pelvis));
        break;
      case 'shoulders':
        pushPoint(part, singleObj(bones?.LeftArm ?? hero?.UpperArm_L, pose.shoulderL));
        pushPoint(part, singleObj(bones?.RightArm ?? hero?.UpperArm_R, pose.shoulderR));
        break;
      case 'arms':
        pushPoint(part, midObj(bones?.LeftArm ?? hero?.UpperArm_L, bones?.LeftForeArm ?? hero?.Forearm_L, pose.shoulderL, pose.elbowL));
        pushPoint(part, midObj(bones?.RightArm ?? hero?.UpperArm_R, bones?.RightForeArm ?? hero?.Forearm_R, pose.shoulderR, pose.elbowR));
        break;
      case 'quads':
      case 'hamstrings':
        pushPoint(part, midObj(bones?.LeftUpLeg ?? hero?.Thigh_L, bones?.LeftLeg ?? hero?.Shin_L, pose.hipL, pose.kneeL));
        pushPoint(part, midObj(bones?.RightUpLeg ?? hero?.Thigh_R, bones?.RightLeg ?? hero?.Shin_R, pose.hipR, pose.kneeR));
        break;
      case 'calves':
        pushPoint(part, midObj(bones?.LeftLeg ?? hero?.Shin_L, bones?.LeftFoot ?? hero?.Boot_L, pose.kneeL, pose.ankleL));
        pushPoint(part, midObj(bones?.RightLeg ?? hero?.Shin_R, bones?.RightFoot ?? hero?.Boot_R, pose.kneeR, pose.ankleR));
        break;
    }
  }

  return anchors;
}
