import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

export const AUTO_RIG_BONE_NAMES = [
  'Hips',
  'Spine',
  'Chest',
  'Neck',
  'Head',
  'LeftUpperArm',
  'LeftLowerArm',
  'LeftHand',
  'RightUpperArm',
  'RightLowerArm',
  'RightHand',
  'LeftUpperLeg',
  'LeftLowerLeg',
  'LeftFoot',
  'RightUpperLeg',
  'RightLowerLeg',
  'RightFoot',
] as const;

export type AutoRigBoneName = (typeof AUTO_RIG_BONE_NAMES)[number];

export interface HumanoidLandmarks {
  height: number;
  ribHalfWidth: number;
  armThresholdX: number;
  shoulderBlendInnerX: number;
  crotchY: number;
  points: Record<AutoRigBoneName, THREE.Vector3> & {
    headTop: THREE.Vector3;
    leftHandTip: THREE.Vector3;
    rightHandTip: THREE.Vector3;
    leftToeTip: THREE.Vector3;
    rightToeTip: THREE.Vector3;
  };
}

export interface AutoRigResult {
  boneCount: number;
  skinnedMeshCount: number;
  skeleton: THREE.Skeleton;
  rootBone: THREE.Bone;
  bonesByName: Record<AutoRigBoneName, THREE.Bone>;
  bindQuaternions: Map<AutoRigBoneName, THREE.Quaternion>;
  landmarks: HumanoidLandmarks;
  modelHeight: number;
}

const WORLD_X = new THREE.Vector3(1, 0, 0);
const WORLD_Z = new THREE.Vector3(0, 0, 1);

function percentileSorted(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = THREE.MathUtils.clamp(Math.floor((sorted.length - 1) * p), 0, sorted.length - 1);
  return sorted[idx];
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (Math.abs(edge1 - edge0) < 1e-6) return x >= edge1 ? 1 : 0;
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Estimates 17 proportional humanoid joint landmarks + auxiliary limb tips
 * from a grounded, centered vertex buffer (`minY = 0`, `centerX = 0`, `centerZ = 0`, facing `+Z`).
 */
export function estimateHumanoidLandmarksFromVertices(
  positions: ArrayLike<number>
): HumanoidLandmarks {
  const count = Math.floor(positions.length / 3);
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < count; i++) {
    const y = positions[i * 3 + 1];
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const H = Number.isFinite(maxY - minY) && maxY - minY > 0.2 ? maxY - minY : 1.85;
  const offsetY = Number.isFinite(minY) ? -minY : 0;

  // Measure ribcage half-width & detect lateral gap separating torso/thighs from A-pose arms
  const torsoAbsXs: number[] = [];
  const gapPosXs: number[] = [];
  for (let i = 0; i < count; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1] + offsetY;
    const h = y / H;
    if (h >= 0.56 && h <= 0.64 && Math.abs(x) < 0.14 * H) {
      torsoAbsXs.push(Math.abs(x));
    }
    if (h >= 0.45 && h <= 0.58 && x > 0.04 * H) {
      gapPosXs.push(x);
    }
  }
  torsoAbsXs.sort((a, b) => a - b);
  gapPosXs.sort((a, b) => a - b);

  const ribHalfWidth =
    torsoAbsXs.length >= 10 ? percentileSorted(torsoAbsXs, 0.94) : 0.095 * H;

  // Detect largest gap in mid-torso slice to cleanly isolate arm mesh from torso/hips
  let detectedGapMid = 0;
  let largestGap = 0;
  for (let i = 1; i < gapPosXs.length; i++) {
    const prev = gapPosXs[i - 1];
    const curr = gapPosXs[i];
    const gap = curr - prev;
    if (prev >= 0.07 * H && curr <= 0.28 * H && gap > largestGap) {
      largestGap = gap;
      detectedGapMid = (prev + curr) * 0.5;
    }
  }

  const armThresholdX =
    largestGap > 0.025 * H
      ? THREE.MathUtils.clamp(detectedGapMid, 0.112 * H, 0.165 * H)
      : THREE.MathUtils.clamp(ribHalfWidth * 1.24, 0.115 * H, 0.155 * H);

  const shoulderX = THREE.MathUtils.clamp(ribHalfWidth * 1.12, 0.088 * H, 0.122 * H);
  const shoulderBlendInnerX = THREE.MathUtils.clamp(shoulderX * 0.85, 0.072 * H, 0.105 * H);

  const sliceCentroid = (
    hLo: number,
    hHi: number,
    filter: (x: number, y: number, z: number) => boolean
  ): THREE.Vector3 | null => {
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let n = 0;
    for (let i = 0; i < count; i++) {
      const x = positions[i * 3];
      const y = positions[i * 3 + 1] + offsetY;
      const z = positions[i * 3 + 2];
      const h = y / H;
      if (h >= hLo && h <= hHi && filter(x, y, z)) {
        sx += x;
        sy += y;
        sz += z;
        n++;
      }
    }
    return n >= 3 ? new THREE.Vector3(sx / n, sy / n, sz / n) : null;
  };

  // Spine centerline joints
  const hipsC = sliceCentroid(0.47, 0.53, (x) => Math.abs(x) < armThresholdX);
  const spineC = sliceCentroid(0.56, 0.62, (x) => Math.abs(x) < armThresholdX);
  const chestC = sliceCentroid(0.70, 0.76, (x) => Math.abs(x) < armThresholdX * 0.9);
  const neckC = sliceCentroid(0.82, 0.86, (x) => Math.abs(x) < shoulderX * 0.85);
  const headC = sliceCentroid(0.89, 0.94, (x) => Math.abs(x) < shoulderX * 0.85);

  const Hips = new THREE.Vector3(0, 0.50 * H, hipsC ? hipsC.z * 0.35 : 0);
  const Spine = new THREE.Vector3(0, 0.585 * H, spineC ? spineC.z * 0.35 : 0);
  const Chest = new THREE.Vector3(0, 0.72 * H, chestC ? chestC.z * 0.35 : -0.01 * H);
  const Neck = new THREE.Vector3(0, 0.84 * H, neckC ? neckC.z * 0.5 : -0.01 * H);
  const Head = new THREE.Vector3(0, 0.905 * H, headC ? headC.z * 0.5 : 0);
  const headTop = new THREE.Vector3(0, H, Head.z);

  // Arms: inspect distal arm vertices for A-pose vs T-pose auto-detection
  const estimateArmSide = (isLeft: boolean) => {
    const sign = isLeft ? 1 : -1;
    const isSideArm = (x: number) => (isLeft ? x > armThresholdX : x < -armThresholdX);

    const shSlice = sliceCentroid(0.75, 0.81, (x) =>
      isLeft ? x > shoulderX * 0.78 && x < shoulderX * 1.4 : x < -shoulderX * 0.78 && x > -shoulderX * 1.4
    );
    const shoulder = new THREE.Vector3(
      sign * shoulderX,
      0.785 * H,
      shSlice ? shSlice.z : -0.02 * H
    );

    // Collect candidate arm vertices outside torso/thigh threshold above h = 0.40
    const armVerts: THREE.Vector3[] = [];
    let maxDistalX = 0;
    let avgArmY = 0;
    for (let i = 0; i < count; i++) {
      const x = positions[i * 3];
      const y = positions[i * 3 + 1] + offsetY;
      const z = positions[i * 3 + 2];
      const h = y / H;
      if (h >= 0.40 && h <= 0.86 && isSideArm(x)) {
        armVerts.push(new THREE.Vector3(x, y, z));
        if (Math.abs(x) > maxDistalX) maxDistalX = Math.abs(x);
        avgArmY += y;
      }
    }

    if (armVerts.length < 8 || maxDistalX < shoulderX + 0.08 * H) {
      // Safe fallback A-pose proportions
      const elbow = new THREE.Vector3(sign * (shoulderX + 0.095 * H), 0.625 * H, shoulder.z - 0.01 * H);
      const wrist = new THREE.Vector3(sign * (shoulderX + 0.175 * H), 0.48 * H, shoulder.z + 0.03 * H);
      const tip = wrist.clone().addScaledVector(wrist.clone().sub(elbow).normalize(), 0.09 * H);
      return { shoulder, elbow, wrist, tip };
    }

    avgArmY /= armVerts.length;
    const isTPose = avgArmY > 0.72 * H;

    if (isTPose) {
      const span = Math.max(0.24 * H, maxDistalX - shoulderX);
      const elbow = new THREE.Vector3(
        sign * (shoulderX + span * 0.44),
        shoulder.y - 0.015 * H,
        shoulder.z
      );
      const wrist = new THREE.Vector3(
        sign * (shoulderX + span * 0.86),
        shoulder.y - 0.02 * H,
        shoulder.z + 0.015 * H
      );
      const tip = new THREE.Vector3(sign * maxDistalX, wrist.y, wrist.z);
      return { shoulder, elbow, wrist, tip };
    }

    // Measure elbow (~0.60..0.65 H) and wrist (~0.47..0.52 H) from actual arm vertices
    const elbowSlice = sliceCentroid(0.60, 0.65, (x) => isSideArm(x));
    const wristSlice = sliceCentroid(0.47, 0.52, (x) => isSideArm(x));

    // Find farthest hand tip along arm vector
    let farthest = new THREE.Vector3(sign * maxDistalX, 0.44 * H, 0.03 * H);
    let maxDistSq = -1;
    for (const v of armVerts) {
      const dSq = v.distanceToSquared(shoulder);
      if (dSq > maxDistSq) {
        maxDistSq = dSq;
        farthest = v;
      }
    }

    const totalArmLen = Math.max(0.28 * H, farthest.distanceTo(shoulder));
    const armDir = farthest.clone().sub(shoulder).normalize();

    const elbow = elbowSlice
      ? elbowSlice
      : shoulder.clone().addScaledVector(armDir, totalArmLen * 0.42);
    const wrist = wristSlice
      ? wristSlice
      : shoulder.clone().addScaledVector(armDir, totalArmLen * 0.82);

    // Stabilize elbow/wrist ordering along arm ray so segments never collapse
    if (wrist.distanceTo(shoulder) <= elbow.distanceTo(shoulder) + 0.05 * H) {
      wrist.copy(shoulder).addScaledVector(armDir, totalArmLen * 0.82);
    }

    const lowerDir = wrist.clone().sub(elbow).normalize();
    const tip =
      farthest.distanceTo(wrist) > 0.04 * H
        ? farthest
        : wrist.clone().addScaledVector(lowerDir, 0.095 * H);

    return { shoulder, elbow, wrist, tip };
  };

  const armL = estimateArmSide(true);
  const armR = estimateArmSide(false);

  // Legs: estimate symmetric thigh, knee, ankle centers using leg vertices inside armThresholdX
  const estimateLegSide = (isLeft: boolean) => {
    const sign = isLeft ? 1 : -1;
    const isLegSide = (x: number) =>
      isLeft ? x > 0.008 * H && x < armThresholdX : x < -0.008 * H && x > -armThresholdX;

    const thighC = sliceCentroid(0.41, 0.46, isLegSide);
    const kneeC = sliceCentroid(0.25, 0.30, isLegSide);
    const ankleC = sliceCentroid(0.038, 0.068, isLegSide);

    const hip = new THREE.Vector3(
      thighC ? thighC.x : sign * 0.052 * H,
      0.47 * H,
      thighC ? thighC.z * 0.5 : 0
    );
    const knee = new THREE.Vector3(
      kneeC ? kneeC.x : sign * 0.064 * H,
      0.275 * H,
      kneeC ? kneeC.z : -0.015 * H
    );
    const ankle = new THREE.Vector3(
      ankleC ? ankleC.x : sign * 0.072 * H,
      0.042 * H,
      ankleC ? ankleC.z : -0.025 * H
    );

    const toeSlice = sliceCentroid(0.0, 0.035, (x, _y, z) => isLegSide(x) && z > ankle.z + 0.02 * H);
    const toe = new THREE.Vector3(
      toeSlice ? toeSlice.x : ankle.x,
      0.015 * H,
      toeSlice ? toeSlice.z : ankle.z + 0.08 * H
    );

    return { hip, knee, ankle, toe };
  };

  const legL = estimateLegSide(true);
  const legR = estimateLegSide(false);

  return {
    height: H,
    ribHalfWidth,
    armThresholdX,
    shoulderBlendInnerX,
    crotchY: 0.45 * H,
    points: {
      Hips,
      Spine,
      Chest,
      Neck,
      Head,
      LeftUpperArm: armL.shoulder,
      LeftLowerArm: armL.elbow,
      LeftHand: armL.wrist,
      RightUpperArm: armR.shoulder,
      RightLowerArm: armR.elbow,
      RightHand: armR.wrist,
      LeftUpperLeg: legL.hip,
      LeftLowerLeg: legL.knee,
      LeftFoot: legL.ankle,
      RightUpperLeg: legR.hip,
      RightLowerLeg: legR.knee,
      RightFoot: legR.ankle,
      headTop,
      leftHandTip: armL.tip,
      rightHandTip: armR.tip,
      leftToeTip: legL.toe,
      rightToeTip: legR.toe,
    },
  };
}

function buildAxisAlignedWorldQuatFromX(axisXDir: THREE.Vector3): THREE.Quaternion {
  const ax = axisXDir.clone().normalize();
  const az = WORLD_Z.clone().addScaledVector(ax, -WORLD_Z.dot(ax));
  if (az.lengthSq() < 1e-5) {
    az.set(0, 1, 0).addScaledVector(ax, -ax.y);
  }
  az.normalize();
  const ay = new THREE.Vector3().crossVectors(az, ax).normalize();
  const mat = new THREE.Matrix4().makeBasis(ax, ay, az);
  return new THREE.Quaternion().setFromRotationMatrix(mat).normalize();
}

function buildAxisAlignedWorldQuatFromY(axisYDir: THREE.Vector3): THREE.Quaternion {
  const ay = axisYDir.clone().normalize();
  const ax = WORLD_X.clone().addScaledVector(ay, -WORLD_X.dot(ay));
  if (ax.lengthSq() < 1e-5) {
    ax.set(0, 0, 1).addScaledVector(ay, -ay.z);
  }
  ax.normalize();
  const az = new THREE.Vector3().crossVectors(ax, ay).normalize();
  const mat = new THREE.Matrix4().makeBasis(ax, ay, az);
  return new THREE.Quaternion().setFromRotationMatrix(mat).normalize();
}

/**
 * Creates a parented 17-bone THREE.Skeleton aligned to Mixamo-compatible bone axes:
 * - Left arm local +X points distally (Right arm local -X points distally)
 * - Legs local -Y point distally
 * - Spine/Neck/Head/Feet world bind orientation matches standing +Z-facing posture
 */
export function buildHumanoidSkeleton(landmarks: HumanoidLandmarks): {
  skeleton: THREE.Skeleton;
  rootBone: THREE.Bone;
  bonesByName: Record<AutoRigBoneName, THREE.Bone>;
  bindQuaternions: Map<AutoRigBoneName, THREE.Quaternion>;
} {
  const p = landmarks.points;
  const worldPos: Record<AutoRigBoneName, THREE.Vector3> = {
    Hips: p.Hips,
    Spine: p.Spine,
    Chest: p.Chest,
    Neck: p.Neck,
    Head: p.Head,
    LeftUpperArm: p.LeftUpperArm,
    LeftLowerArm: p.LeftLowerArm,
    LeftHand: p.LeftHand,
    RightUpperArm: p.RightUpperArm,
    RightLowerArm: p.RightLowerArm,
    RightHand: p.RightHand,
    LeftUpperLeg: p.LeftUpperLeg,
    LeftLowerLeg: p.LeftLowerLeg,
    LeftFoot: p.LeftFoot,
    RightUpperLeg: p.RightUpperLeg,
    RightLowerLeg: p.RightLowerLeg,
    RightFoot: p.RightFoot,
  };

  const ident = new THREE.Quaternion();
  const dir = (from: THREE.Vector3, to: THREE.Vector3) => to.clone().sub(from).normalize();

  const worldQuat: Record<AutoRigBoneName, THREE.Quaternion> = {
    Hips: ident.clone(),
    Spine: ident.clone(),
    Chest: ident.clone(),
    Neck: ident.clone(),
    Head: ident.clone(),
    LeftUpperArm: buildAxisAlignedWorldQuatFromX(dir(p.LeftUpperArm, p.LeftLowerArm)),
    LeftLowerArm: buildAxisAlignedWorldQuatFromX(dir(p.LeftLowerArm, p.LeftHand)),
    LeftHand: buildAxisAlignedWorldQuatFromX(dir(p.LeftHand, p.leftHandTip)),
    RightUpperArm: buildAxisAlignedWorldQuatFromX(dir(p.RightLowerArm, p.RightUpperArm)),
    RightLowerArm: buildAxisAlignedWorldQuatFromX(dir(p.RightHand, p.RightLowerArm)),
    RightHand: buildAxisAlignedWorldQuatFromX(dir(p.rightHandTip, p.RightHand)),
    LeftUpperLeg: buildAxisAlignedWorldQuatFromY(dir(p.LeftLowerLeg, p.LeftUpperLeg)),
    LeftLowerLeg: buildAxisAlignedWorldQuatFromY(dir(p.LeftFoot, p.LeftLowerLeg)),
    LeftFoot: ident.clone(),
    RightUpperLeg: buildAxisAlignedWorldQuatFromY(dir(p.RightLowerLeg, p.RightUpperLeg)),
    RightLowerLeg: buildAxisAlignedWorldQuatFromY(dir(p.RightFoot, p.RightLowerLeg)),
    RightFoot: ident.clone(),
  };

  const parentMap: Record<AutoRigBoneName, AutoRigBoneName | null> = {
    Hips: null,
    Spine: 'Hips',
    Chest: 'Spine',
    Neck: 'Chest',
    Head: 'Neck',
    LeftUpperArm: 'Chest',
    LeftLowerArm: 'LeftUpperArm',
    LeftHand: 'LeftLowerArm',
    RightUpperArm: 'Chest',
    RightLowerArm: 'RightUpperArm',
    RightHand: 'RightLowerArm',
    LeftUpperLeg: 'Hips',
    LeftLowerLeg: 'LeftUpperLeg',
    LeftFoot: 'LeftLowerLeg',
    RightUpperLeg: 'Hips',
    RightLowerLeg: 'RightUpperLeg',
    RightFoot: 'RightLowerLeg',
  };

  const bonesByName = {} as Record<AutoRigBoneName, THREE.Bone>;
  const bindQuaternions = new Map<AutoRigBoneName, THREE.Quaternion>();
  const bonesList: THREE.Bone[] = [];

  for (const name of AUTO_RIG_BONE_NAMES) {
    const bone = new THREE.Bone();
    bone.name = name;
    const parentName = parentMap[name];
    if (!parentName) {
      bone.position.copy(worldPos[name]);
      bone.quaternion.copy(worldQuat[name]);
    } else {
      const parentBone = bonesByName[parentName];
      const pInv = worldQuat[parentName].clone().invert();
      const localPos = worldPos[name].clone().sub(worldPos[parentName]).applyQuaternion(pInv);
      const localQuat = pInv.multiply(worldQuat[name]).normalize();
      bone.position.copy(localPos);
      bone.quaternion.copy(localQuat);
      parentBone.add(bone);
    }
    bonesByName[name] = bone;
    bindQuaternions.set(name, bone.quaternion.clone());
    bonesList.push(bone);
  }

  bonesByName.Hips.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bonesList);
  skeleton.calculateInverses();

  return {
    skeleton,
    rootBone: bonesByName.Hips,
    bonesByName,
    bindQuaternions,
  };
}

interface WeightAccumulator {
  idx: [number, number, number, number];
  w: [number, number, number, number];
}

function finalizeFourInfluences(raw: Array<[number, number]>): WeightAccumulator {
  const merged = new Map<number, number>();
  for (const [bIdx, weight] of raw) {
    if (weight <= 1e-5) continue;
    merged.set(bIdx, (merged.get(bIdx) ?? 0) + weight);
  }
  const sorted = Array.from(merged.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  if (sorted.length === 0) {
    return { idx: [0, 0, 0, 0], w: [1, 0, 0, 0] };
  }

  let total = 0;
  for (const [, weight] of sorted) total += weight;
  if (total <= 1e-6) {
    return { idx: [sorted[0][0], 0, 0, 0], w: [1, 0, 0, 0] };
  }

  const idx: [number, number, number, number] = [0, 0, 0, 0];
  const w: [number, number, number, number] = [0, 0, 0, 0];
  for (let i = 0; i < sorted.length; i++) {
    idx[i] = sorted[i][0];
    w[i] = sorted[i][1] / total;
  }
  return { idx, w };
}

/**
 * Computes smooth, normalized 4-influence skinIndex & skinWeight attributes
 * for a grounded geometry using anatomical region partitioning + axial smoothstep bands
 * so arms, legs, spine, knees, elbows, and shoulders bend without tearing or cross-limb bleed.
 */
export function computeHumanoidSkinAttributes(
  geometry: THREE.BufferGeometry,
  landmarks: HumanoidLandmarks
): { skinIndex: THREE.Uint16BufferAttribute; skinWeight: THREE.Float32BufferAttribute } {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const vertCount = posAttr.count;
  const skinIndices = new Uint16Array(vertCount * 4);
  const skinWeights = new Float32Array(vertCount * 4);

  const boneIndex = Object.fromEntries(
    AUTO_RIG_BONE_NAMES.map((name, index) => [name, index])
  ) as Record<AutoRigBoneName, number>;

  const H = landmarks.height;
  const p = landmarks.points;
  const jointBand = 0.042 * H;

  const armBlendChain = (
    vx: number,
    vy: number,
    vz: number,
    isLeft: boolean
  ): Array<[number, number]> => {
    const sh = isLeft ? p.LeftUpperArm : p.RightUpperArm;
    const el = isLeft ? p.LeftLowerArm : p.RightLowerArm;
    const wr = isLeft ? p.LeftHand : p.RightHand;

    const lowerDirX = wr.x - el.x;
    const lowerDirY = wr.y - el.y;
    const lowerDirZ = wr.z - el.z;
    const lowerLen = Math.hypot(lowerDirX, lowerDirY, lowerDirZ) || 1;
    const lx = lowerDirX / lowerLen;
    const ly = lowerDirY / lowerLen;
    const lz = lowerDirZ / lowerLen;

    const sEl = (vx - el.x) * lx + (vy - el.y) * ly + (vz - el.z) * lz;
    const sWr = (vx - wr.x) * lx + (vy - wr.y) * ly + (vz - wr.z) * lz;

    const armpitX = Math.min(Math.abs(sh.x), landmarks.ribHalfWidth * 1.02, 0.104 * H);
    const clavicleX = armpitX * 0.74;
    const armpitY = 0.715 * H;
    const shoulderTopY = 0.835 * H;
    const sideAbsX = vx * (isLeft ? 1 : -1);

    const verticalFrac = THREE.MathUtils.clamp(
      (vy - armpitY) / (shoulderTopY - armpitY),
      0,
      1
    );
    const creaseX = THREE.MathUtils.lerp(armpitX, clavicleX, verticalFrac);
    const creaseBand = 0.032 * H;
    let armEnter = smoothstep(creaseX - creaseBand, creaseX + creaseBand, sideAbsX);
    if (vy < armpitY && sideAbsX < armpitX) {
      // Below the armpit crease and inside ribcage wall -> firmly torso
      armEnter *= smoothstep(armpitY - 0.05 * H, armpitY, vy);
    }
    const chestShare = 1 - armEnter;

    const elbowTransition = smoothstep(-jointBand, jointBand, sEl);
    const wristTransition = smoothstep(-jointBand * 0.72, jointBand * 0.72, sWr);

    const upperArmShare = Math.max(0, (1 - chestShare) * (1 - elbowTransition));
    const lowerArmShare = Math.max(
      0,
      (1 - chestShare) * elbowTransition * (1 - wristTransition)
    );
    const handShare = Math.max(0, (1 - chestShare) * elbowTransition * wristTransition);

    const bChest = boneIndex.Chest;
    const bUp = isLeft ? boneIndex.LeftUpperArm : boneIndex.RightUpperArm;
    const bLow = isLeft ? boneIndex.LeftLowerArm : boneIndex.RightLowerArm;
    const bHand = isLeft ? boneIndex.LeftHand : boneIndex.RightHand;

    return [
      [bChest, chestShare],
      [bUp, upperArmShare],
      [bLow, lowerArmShare],
      [bHand, handShare],
    ];
  };

  for (let i = 0; i < vertCount; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const h = y / H;
    const absX = Math.abs(x);

    let rawWeights: Array<[number, number]>;

    // Height-adaptive inner boundary separating torso/hips from A-pose arm:
    // Tight near ribcage/armpit (h=0.66), wider near hips/hands (h=0.48)
    const torsoWallX = Math.min(landmarks.ribHalfWidth * 1.02, 0.104 * H);
    const armGapAtH = THREE.MathUtils.lerp(
      landmarks.armThresholdX,
      torsoWallX,
      smoothstep(0.48, 0.66, h)
    );

    // 1. Pure Arm Zone (strictly outside torso/legs gap & above leg level)
    if (h >= 0.38 && absX >= armGapAtH) {
      rawWeights = armBlendChain(x, y, z, x >= 0);
    }
    // 2. Shoulder Deltoid Blend Zone (Chest <-> UpperArm)
    else if (h >= 0.66 && h <= 0.85 && absX >= landmarks.shoulderBlendInnerX * 0.88) {
      rawWeights = armBlendChain(x, y, z, x >= 0);
    }
    // 3. Neck & Head Zone
    else if (h >= 0.80) {
      const toNeck = smoothstep(0.79 * H, 0.85 * H, y);
      const toHead = smoothstep(0.855 * H, 0.905 * H, y);
      const chestW = 1 - toNeck;
      const neckW = toNeck * (1 - toHead);
      const headW = toNeck * toHead;
      rawWeights = [
        [boneIndex.Chest, chestW],
        [boneIndex.Neck, neckW],
        [boneIndex.Head, headW],
      ];
    }
    // 4. Mid/Upper Torso (Spine & Chest, above hip crease)
    else if (h >= 0.51) {
      const toSpine = smoothstep(0.49 * H, 0.56 * H, y);
      const toChest = smoothstep(0.61 * H, 0.69 * H, y);
      const hipsW = 1 - toSpine;
      const spineW = toSpine * (1 - toChest);
      const chestW = toSpine * toChest;
      rawWeights = [
        [boneIndex.Hips, hipsW],
        [boneIndex.Spine, spineW],
        [boneIndex.Chest, chestW],
      ];
    }
    // 5. Pelvis / Hip Socket Transition + Legs (strictly split Left vs Right below crotch)
    else {
      const isLeft = x >= 0;
      const bUpLeg = isLeft ? boneIndex.LeftUpperLeg : boneIndex.RightUpperLeg;
      const bLowLeg = isLeft ? boneIndex.LeftLowerLeg : boneIndex.RightLowerLeg;
      const bFoot = isLeft ? boneIndex.LeftFoot : boneIndex.RightFoot;

      const hipPt = isLeft ? p.LeftUpperLeg : p.RightUpperLeg;
      const kneePt = isLeft ? p.LeftLowerLeg : p.RightLowerLeg;
      const anklePt = isLeft ? p.LeftFoot : p.RightFoot;

      // Pelvis vs UpperLeg vertical transition near hip crease
      const legFraction = 1 - smoothstep(0.43 * H, 0.505 * H, y);
      const hipsW = 1 - legFraction;

      // Slight midline feather ONLY near upper pelvis (never below h = 0.44)
      const crossFeather =
        h > 0.44 && absX < 0.022 * H ? 0.5 * (1 - absX / (0.022 * H)) : 0;

      // Project onto knee crease & ankle crease along limb segments
      const thighDirX = kneePt.x - hipPt.x;
      const thighDirY = kneePt.y - hipPt.y;
      const thighDirZ = kneePt.z - hipPt.z;
      const thighLen = Math.hypot(thighDirX, thighDirY, thighDirZ) || 1;

      const sKnee =
        ((x - kneePt.x) * thighDirX +
          (y - kneePt.y) * thighDirY +
          (z - kneePt.z) * thighDirZ) /
        thighLen;

      const shinDirX = anklePt.x - kneePt.x;
      const shinDirY = anklePt.y - kneePt.y;
      const shinDirZ = anklePt.z - kneePt.z;
      const shinLen = Math.hypot(shinDirX, shinDirY, shinDirZ) || 1;

      const sAnkle =
        ((x - anklePt.x) * shinDirX +
          (y - anklePt.y) * shinDirY +
          (z - anklePt.z) * shinDirZ) /
        shinLen;

      // Ensure whole shoe/sole below ankleY blends smoothly to Foot
      const kneeToShin = smoothstep(-jointBand, jointBand, sKnee);
      const shinToFoot = Math.max(
        smoothstep(-jointBand * 0.65, jointBand * 0.65, sAnkle),
        1 - smoothstep(0.02 * H, 0.065 * H, y)
      );

      const upLegW = legFraction * (1 - kneeToShin);
      const lowLegW = legFraction * kneeToShin * (1 - shinToFoot);
      const footW = legFraction * kneeToShin * shinToFoot;

      rawWeights = [
        [boneIndex.Hips, hipsW],
        [bUpLeg, upLegW * (1 - crossFeather)],
        [
          isLeft ? boneIndex.RightUpperLeg : boneIndex.LeftUpperLeg,
          upLegW * crossFeather,
        ],
        [bLowLeg, lowLegW],
        [bFoot, footW],
      ];
    }

    const acc = finalizeFourInfluences(rawWeights);
    const o = i * 4;
    skinIndices[o] = acc.idx[0];
    skinIndices[o + 1] = acc.idx[1];
    skinIndices[o + 2] = acc.idx[2];
    skinIndices[o + 3] = acc.idx[3];

    skinWeights[o] = acc.w[0];
    skinWeights[o + 1] = acc.w[1];
    skinWeights[o + 2] = acc.w[2];
    skinWeights[o + 3] = acc.w[3];
  }

  return {
    skinIndex: new THREE.Uint16BufferAttribute(skinIndices, 4),
    skinWeight: new THREE.Float32BufferAttribute(skinWeights, 4),
  };
}

/**
 * Automatically rigs any static 0-bone humanoid scene in place by:
 * 1. Grounding & centering mesh geometry cleanly at (0, 0, 0) (`minY = 0`).
 * 2. Generating a proportional 17-bone humanoid THREE.Skeleton matching Mixamo axes.
 * 3. Computing normalized 4-influence skin weights preserving all original PBR materials/UVs/textures.
 * 4. Converting each static THREE.Mesh to a bound THREE.SkinnedMesh.
 */
export function autoRigHumanoidScene(sceneRoot: THREE.Object3D): AutoRigResult | null {
  sceneRoot.updateMatrixWorld(true);

  const staticMeshes: THREE.Mesh[] = [];
  sceneRoot.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      staticMeshes.push(mesh);
    }
  });
  if (staticMeshes.length === 0) return null;

  // Measure combined world bounding box across all meshes
  const combinedBox = new THREE.Box3();
  for (const mesh of staticMeshes) {
    mesh.geometry.computeBoundingBox();
    if (mesh.geometry.boundingBox) {
      const box = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
      combinedBox.union(box);
    }
  }
  if (combinedBox.isEmpty()) return null;

  const center = new THREE.Vector3();
  combinedBox.getCenter(center);
  const groundMat = new THREE.Matrix4().makeTranslation(
    -center.x,
    -combinedBox.min.y,
    -center.z
  );

  // Transform geometries into grounded, centered coordinates & collect combined vertex positions
  const transformedGeometries: THREE.BufferGeometry[] = [];
  let totalPosFloats = 0;

  for (const mesh of staticMeshes) {
    const geo = mesh.geometry.clone();
    const m = groundMat.clone().multiply(mesh.matrixWorld);
    geo.applyMatrix4(m);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    transformedGeometries.push(geo);
    const pos = geo.getAttribute('position');
    if (pos) totalPosFloats += pos.count * 3;
  }

  const allPositions = new Float32Array(totalPosFloats);
  let cursor = 0;
  for (const geo of transformedGeometries) {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      allPositions[cursor++] = pos.getX(i);
      allPositions[cursor++] = pos.getY(i);
      allPositions[cursor++] = pos.getZ(i);
    }
  }

  const landmarks = estimateHumanoidLandmarksFromVertices(allPositions);
  const { skeleton, rootBone, bonesByName, bindQuaternions } = buildHumanoidSkeleton(landmarks);

  // Replace static children of sceneRoot cleanly with Armature(Hips) + SkinnedMeshes
  while (sceneRoot.children.length > 0) {
    sceneRoot.remove(sceneRoot.children[0]);
  }
  sceneRoot.position.set(0, 0, 0);
  sceneRoot.rotation.set(0, 0, 0);
  sceneRoot.scale.set(1, 1, 1);

  const armatureGroup = new THREE.Group();
  armatureGroup.name = 'AutoRigArmature';
  armatureGroup.add(rootBone);
  sceneRoot.add(armatureGroup);
  sceneRoot.updateMatrixWorld(true);

  let skinnedMeshCount = 0;
  for (let i = 0; i < staticMeshes.length; i++) {
    const orig = staticMeshes[i];
    const geo = transformedGeometries[i];
    const { skinIndex, skinWeight } = computeHumanoidSkinAttributes(geo, landmarks);
    geo.setAttribute('skinIndex', skinIndex);
    geo.setAttribute('skinWeight', skinWeight);

    const skinnedMesh = new THREE.SkinnedMesh(geo, orig.material);
    skinnedMesh.name = orig.name || `AutoRiggedMesh_${i}`;
    skinnedMesh.castShadow = orig.castShadow;
    skinnedMesh.receiveShadow = orig.receiveShadow;
    skinnedMesh.frustumCulled = false;

    sceneRoot.add(skinnedMesh);
    skinnedMesh.updateMatrixWorld(true);
    skinnedMesh.bind(skeleton, new THREE.Matrix4());
    skinnedMeshCount++;

    // Dispose original unrigged geometry clone source if detached
    orig.geometry.dispose();
  }

  sceneRoot.updateMatrixWorld(true);

  return {
    boneCount: skeleton.bones.length,
    skinnedMeshCount,
    skeleton,
    rootBone,
    bonesByName,
    bindQuaternions,
    landmarks,
    modelHeight: landmarks.height,
  };
}

/**
 * Exports an auto-rigged model scene (temporarily restored to clean A/T bind pose)
 * as a binary .glb download via Three.js GLTFExporter.
 */
export async function exportAutoRiggedGlb(
  modelScene: THREE.Object3D,
  autoRig: AutoRigResult | null,
  filename = 'auto_rigged_humanoid.glb'
): Promise<ArrayBuffer> {
  // Temporarily snapshot current posed transforms and restore bind pose for clean export
  const prevRootPos = modelScene.position.clone();
  const prevRootQuat = modelScene.quaternion.clone();
  const savedBonePose = new Map<THREE.Bone, { pos: THREE.Vector3; quat: THREE.Quaternion }>();

  if (autoRig) {
    for (const name of AUTO_RIG_BONE_NAMES) {
      const bone = autoRig.bonesByName[name];
      savedBonePose.set(bone, {
        pos: bone.position.clone(),
        quat: bone.quaternion.clone(),
      });
      const bindQ = autoRig.bindQuaternions.get(name);
      if (bindQ) bone.quaternion.copy(bindQ);
    }
    autoRig.rootBone.position.copy(autoRig.landmarks.points.Hips);
    modelScene.position.set(0, 0, 0);
    modelScene.quaternion.identity();
    modelScene.updateMatrixWorld(true);
  }

  try {
    const exporter = new GLTFExporter();
    const arrayBuffer = (await exporter.parseAsync(modelScene, {
      binary: true,
    })) as ArrayBuffer;

    if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
      const blob = new Blob([arrayBuffer], { type: 'model/gltf-binary' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    return arrayBuffer;
  } finally {
    if (autoRig) {
      for (const [bone, saved] of savedBonePose.entries()) {
        bone.position.copy(saved.pos);
        bone.quaternion.copy(saved.quat);
      }
      modelScene.position.copy(prevRootPos);
      modelScene.quaternion.copy(prevRootQuat);
      modelScene.updateMatrixWorld(true);
    }
  }
}
