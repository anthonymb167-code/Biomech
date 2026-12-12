import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  HeroRigMap,
  MixamoBoneMap,
  MuscleAnchor,
  applyPose3DToHeroRig,
  applyPose3DToMixamoRig,
  getActiveMuscleAnchors,
  resolveHeroRig,
  resolveMixamoBones,
} from '../engine/mixamoPose';
import { AnimalGroup } from '../engine/biomechanics';
import { Pose3D } from '../engine/pose3d';
import {
  AutoRigResult,
  autoRigHumanoidScene,
  exportAutoRiggedGlb,
} from './autoRigHumanoidGlb';
import { buildGlbCandidateUrls } from './glbAssetConfig';
import { CharacterSkinMode } from './characterSkinStore';

export type ModelSourceKind = 'custom_glb' | 'xbot' | 'procedural';
export type GlbSkinVariant = Exclude<CharacterSkinMode, 'wireframe'>;

export const XBOT_GLB_URL = 'https://threejs.org/examples/models/gltf/Xbot.glb';

interface CachedBufferResult {
  buffer: ArrayBuffer;
  source: 'custom_glb' | 'xbot';
  basePath: string;
  matchedUrl: string;
}

const cachedGlbPromises = new Map<string, Promise<CachedBufferResult | null>>();

function hasGlbMagicHeader(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 12) return false;
  const view = new Uint8Array(buf, 0, 4);
  // 'glTF' ASCII magic
  return view[0] === 0x67 && view[1] === 0x6c && view[2] === 0x54 && view[3] === 0x46;
}

async function fetchValidGlb(url: string): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (ctype.includes('text/html')) return null;
    const buffer = await res.arrayBuffer();
    if (!hasGlbMagicHeader(buffer)) return null;
    return buffer;
  } catch {
    return null;
  }
}

export function prefetchRiggedCharacterGlb(
  candidateUrls?: string[]
): Promise<CachedBufferResult | null> {
  const candidates =
    candidateUrls && candidateUrls.length > 0 ? candidateUrls : buildGlbCandidateUrls();
  const cacheKey = candidates.join('|');
  const existing = cachedGlbPromises.get(cacheKey);
  if (existing) return existing;

  const promise = (async () => {
    for (const url of candidates) {
      const buf = await fetchValidGlb(url);
      if (buf) {
        const lastSlash = url.lastIndexOf('/');
        const basePath = lastSlash >= 0 ? url.slice(0, lastSlash + 1) : '';
        return { buffer: buf, source: 'custom_glb' as const, basePath, matchedUrl: url };
      }
    }

    const xbotBuf = await fetchValidGlb(XBOT_GLB_URL);
    if (xbotBuf) {
      return { buffer: xbotBuf, source: 'xbot' as const, basePath: '', matchedUrl: XBOT_GLB_URL };
    }
    return null;
  })();

  cachedGlbPromises.set(cacheKey, promise);
  return promise;
}

interface CyberMuscleTextureSet {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates seamless 512x512 procedural textures for the Cyber-Muscle skin:
 * - Crimson/scarlet striated anatomical muscle bundles separated by dark graphite fascia
 * - Matching height bump map for sculptural muscle fiber relief
 * - Glowing electric-cyan (#38bdf8 / #e0f2fe) tendon & fascia seam emissive map
 */
function createCyberMuscleTextures(maxAnisotropy: number): CyberMuscleTextureSet {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = size;
  emissiveCanvas.height = size;
  const eCtx = emissiveCanvas.getContext('2d')!;

  // 1. Base deep anatomical crimson muscle tone, mid-gray bump, pure black emissive backdrop
  const baseGrad = aCtx.createLinearGradient(0, 0, size, size);
  baseGrad.addColorStop(0, '#6e1419');
  baseGrad.addColorStop(0.5, '#961e24');
  baseGrad.addColorStop(1, '#5e1016');
  aCtx.fillStyle = baseGrad;
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#828282';
  bCtx.fillRect(0, 0, size, size);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  // 2. Sculpted muscle belly pads with dark fascia edges
  const bundles = [
    { cx: 128, cy: 128, rx: 114, ry: 96, rot: -0.22 },
    { cx: 384, cy: 128, rx: 114, ry: 96, rot: 0.22 },
    { cx: 128, cy: 384, rx: 114, ry: 96, rot: 0.2 },
    { cx: 384, cy: 384, rx: 114, ry: 96, rot: -0.2 },
    { cx: 256, cy: 256, rx: 108, ry: 94, rot: 0.08 },
    { cx: 0, cy: 256, rx: 94, ry: 98, rot: -0.1 },
    { cx: 512, cy: 256, rx: 94, ry: 98, rot: -0.1 },
    { cx: 256, cy: 0, rx: 98, ry: 92, rot: 0.12 },
    { cx: 256, cy: 512, rx: 98, ry: 92, rot: 0.12 },
  ];

  for (const b of bundles) {
    // Albedo muscle volume gradient (rich scarlet-crimson avoiding washed-out salmon highlights)
    aCtx.save();
    aCtx.translate(b.cx, b.cy);
    aCtx.rotate(b.rot);
    const ag = aCtx.createRadialGradient(0, -b.ry * 0.15, b.rx * 0.12, 0, 0, Math.max(b.rx, b.ry));
    ag.addColorStop(0, '#c63034');
    ag.addColorStop(0.52, '#a82227');
    ag.addColorStop(0.84, '#6e1419');
    ag.addColorStop(1, '#2a0c12');
    aCtx.fillStyle = ag;
    aCtx.beginPath();
    aCtx.ellipse(0, 0, b.rx, b.ry, 0, 0, Math.PI * 2);
    aCtx.fill();
    aCtx.restore();

    // Bump muscle volume mound
    bCtx.save();
    bCtx.translate(b.cx, b.cy);
    bCtx.rotate(b.rot);
    const bg = bCtx.createRadialGradient(0, 0, b.rx * 0.08, 0, 0, Math.max(b.rx, b.ry));
    bg.addColorStop(0, '#f0f0f0');
    bg.addColorStop(0.65, '#c0c0c0');
    bg.addColorStop(0.9, '#686868');
    bg.addColorStop(1, '#242424');
    bCtx.fillStyle = bg;
    bCtx.beginPath();
    bCtx.ellipse(0, 0, b.rx, b.ry, 0, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.restore();
  }

  // 3. Fine anatomical striated muscle fiber lines
  for (let i = -size; i < size * 2; i += 5) {
    const isMajor = i % 15 === 0;
    const wave = Math.sin(i * 0.045) * 14;

    aCtx.strokeStyle = isMajor ? 'rgba(54, 8, 12, 0.58)' : 'rgba(235, 110, 110, 0.16)';
    aCtx.lineWidth = isMajor ? 1.8 : 0.9;
    aCtx.beginPath();
    aCtx.moveTo(i, 0);
    aCtx.bezierCurveTo(i + 32 + wave, size * 0.33, i - 28 - wave, size * 0.66, i + 18, size);
    aCtx.stroke();

    bCtx.strokeStyle = isMajor ? 'rgba(28, 28, 28, 0.65)' : 'rgba(248, 248, 248, 0.28)';
    bCtx.lineWidth = isMajor ? 2.0 : 0.9;
    bCtx.beginPath();
    bCtx.moveTo(i, 0);
    bCtx.bezierCurveTo(i + 32 + wave, size * 0.33, i - 28 - wave, size * 0.66, i + 18, size);
    bCtx.stroke();
  }

  // 4. Fascia border bands + sharp glowing cyan tendon veins (seamless periodic curves)
  const tendonPaths: Array<[number, number, number, number, number, number, number, number]> = [
    [0, 128, 128, 88, 384, 168, 512, 128],
    [0, 384, 140, 424, 372, 344, 512, 384],
    [128, 0, 90, 132, 166, 380, 128, 512],
    [384, 0, 422, 132, 346, 380, 384, 512],
    [0, 256, 170, 216, 342, 296, 512, 256],
  ];

  for (const [x0, y0, c1x, c1y, c2x, c2y, x1, y1] of tendonPaths) {
    const drawCurve = (ctx: CanvasRenderingContext2D, stroke: string, width: number) => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, x1, y1);
      ctx.stroke();
    };

    // Dark graphite fascia channel on albedo + recessed trench on bump
    drawCurve(aCtx, '#161e2b', 11);
    drawCurve(aCtx, '#273449', 7.5);
    drawCurve(aCtx, '#38bdf8', 3.2);
    drawCurve(aCtx, '#e0f2fe', 1.3);

    drawCurve(bCtx, '#1a1a1a', 10);
    drawCurve(bCtx, '#d4d4d4', 2.0);

    // Emissive cyan glow halo + crisp core filament
    drawCurve(eCtx, 'rgba(14, 165, 233, 0.32)', 9.5);
    drawCurve(eCtx, 'rgba(56, 189, 248, 0.88)', 4.5);
    drawCurve(eCtx, '#e0f2fe', 1.8);
  }

  const configureTex = (canvas: HTMLCanvasElement, isSrgb: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    tex.needsUpdate = true;
    return tex;
  };

  const albedoMap = configureTex(albedoCanvas, true);
  const bumpMap = configureTex(bumpCanvas, false);
  const emissiveMap = configureTex(emissiveCanvas, true);

  return {
    albedoMap,
    bumpMap,
    emissiveMap,
    dispose: () => {
      albedoMap.dispose();
      bumpMap.dispose();
      emissiveMap.dispose();
    },
  };
}

export interface LoadedGlbCharacter {
  root: THREE.Group;
  modelScene: THREE.Group;
  bones: MixamoBoneMap;
  heroRig: HeroRigMap;
  source: 'custom_glb' | 'xbot';
  resolvedUrl: string;
  meshCount: number;
  boneCount: number;
  hasSkeletalRig: boolean;
  autoRigged: boolean;
  modelHeight: number;
  exportRiggedGlb: (filename?: string) => Promise<void>;
  setSkinMode: (mode: GlbSkinVariant) => void;
  applyPose: (
    pose: Pose3D,
    movementId: string,
    group: AnimalGroup,
    phase: 'work' | 'rest',
    timeSec: number
  ) => void;
  setPhaseHighlight: (phase: 'work' | 'rest') => void;
  getActiveMuscleAnchors: (pose: Pose3D) => MuscleAnchor[];
  dispose: () => void;
}

export async function createRiggedGlbCharacter(
  castShadows: boolean,
  maxAnisotropy = 1,
  candidateUrls?: string[]
): Promise<LoadedGlbCharacter | null> {
  THREE.Cache.enabled = true;
  const loader = new GLTFLoader();

  let gltf: GLTF | null = null;
  let source: 'custom_glb' | 'xbot' = 'xbot';
  let resolvedUrl = XBOT_GLB_URL;

  const cached = await prefetchRiggedCharacterGlb(candidateUrls);
  if (cached) {
    source = cached.source;
    resolvedUrl = cached.matchedUrl;
    gltf = await loader.parseAsync(cached.buffer.slice(0), cached.basePath);
  } else {
    try {
      gltf = await loader.loadAsync(XBOT_GLB_URL);
      source = 'xbot';
      resolvedUrl = XBOT_GLB_URL;
    } catch {
      return null;
    }
  }

  if (!gltf || !gltf.scene) return null;

  const root = new THREE.Group();
  const modelScene = gltf.scene;
  root.add(modelScene);

  // Overhead pull-up bar matching Pose3D height (2.06m) for Orangutan & Gibbon
  const overheadGroup = new THREE.Group();
  const barMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.25,
    metalness: 0.85,
  });
  const barGeo = new THREE.CylinderGeometry(0.022, 0.022, 1.3, 14);
  const postGeo = new THREE.CylinderGeometry(0.024, 0.028, 2.1, 12);
  const barMesh = new THREE.Mesh(barGeo, barMat);
  barMesh.rotation.x = Math.PI / 2;
  barMesh.position.set(0, 2.06, 0);
  const postL = new THREE.Mesh(postGeo, barMat);
  postL.position.set(0, 1.05, 0.65);
  const postR = new THREE.Mesh(postGeo, barMat);
  postR.position.set(0, 1.05, -0.65);
  overheadGroup.add(barMesh, postL, postR);
  overheadGroup.visible = false;
  root.add(overheadGroup);

  // Ground contact shadow disc
  const shadowGeo = new THREE.CircleGeometry(0.75, 32);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x020408,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.012;
  root.add(shadowDisc);

  const cyberTextures = createCyberMuscleTextures(maxAnisotropy);
  const disposableGeometries: THREE.BufferGeometry[] = [barGeo, postGeo, shadowGeo];
  const disposableMaterials: THREE.Material[] = [barMat, shadowMat];

  interface MeshMaterialPair {
    mesh: THREE.Mesh;
    isArray: boolean;
    cyber: THREE.Material[];
    mannequin: THREE.Material[];
  }

  const meshPairs: MeshMaterialPair[] = [];
  const mannequinSurfaceMaterials: THREE.MeshStandardMaterial[] = [];
  const mannequinJointMaterials: THREE.MeshStandardMaterial[] = [];

  let bones = resolveMixamoBones(modelScene);
  const heroRig = resolveHeroRig(modelScene);
  let hasMixamo = Boolean(bones.Hips);
  const hasHeroRig = !hasMixamo && Boolean(heroRig.Hips);

  let initialBoneNodeCount = 0;
  modelScene.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) initialBoneNodeCount++;
  });

  // Automatically convert any static 0-bone humanoid mesh into a 17-bone SkinnedMesh rig
  let autoRigResult: AutoRigResult | null = null;
  let autoRigged = false;
  if (!hasMixamo && !hasHeroRig && initialBoneNodeCount === 0) {
    autoRigResult = autoRigHumanoidScene(modelScene);
    if (autoRigResult) {
      autoRigged = true;
      bones = resolveMixamoBones(modelScene);
      hasMixamo = Boolean(bones.Hips);
    }
  }

  const hasSkeletalRig = hasMixamo || hasHeroRig;

  let meshCount = 0;
  let boneNodeCount = 0;
  modelScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) meshCount++;
    if ((obj as THREE.Bone).isBone) boneNodeCount++;
  });
  const boneCount = Math.max(
    boneNodeCount,
    Object.values(bones).filter(Boolean).length,
    Object.values(heroRig).filter(Boolean).length
  );

  let modelHeight = autoRigResult?.modelHeight ?? 1.75;
  let staticOffsetX = 0;
  let staticOffsetZ = 0;
  if (!hasSkeletalRig) {
    const bbox = new THREE.Box3().setFromObject(modelScene);
    const center = new THREE.Vector3();
    bbox.getCenter(center);
    modelHeight = Math.max(0.5, bbox.max.y - bbox.min.y);
    staticOffsetX = -center.x;
    staticOffsetZ = -center.z;
    modelScene.position.set(staticOffsetX, -bbox.min.y, staticOffsetZ);
  }

  modelScene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = castShadows;
    mesh.receiveShadow = castShadows;
    // Prevent skinned mesh bounding sphere from culling extreme quadruped/pike poses
    mesh.frustumCulled = false;

    if (mesh.geometry) {
      disposableGeometries.push(mesh.geometry);
    }

    const isArray = Array.isArray(mesh.material);
    const origMats = isArray ? (mesh.material as THREE.Material[]) : [mesh.material as THREE.Material];

    const cyberMats: THREE.Material[] = [];
    const mannequinMats: THREE.Material[] = [];

    for (const m of origMats) {
      // 1. Game Mannequin variant
      const manMat = m.clone();
      disposableMaterials.push(manMat);
      if (manMat instanceof THREE.MeshStandardMaterial) {
        if (hasHeroRig || source === 'custom_glb') {
          // Sleek studio mannequin when previewing custom GLBs in mannequin mode
          manMat.map = null;
          manMat.color.setHex(m.name?.toLowerCase().includes('joint') ? 0x1e293b : 0x94a3b8);
          manMat.emissive.setHex(0x000000);
          manMat.emissiveIntensity = 0;
          manMat.roughness = 0.42;
          manMat.metalness = 0.25;
          manMat.needsUpdate = true;
          mannequinSurfaceMaterials.push(manMat);
        } else {
          const lowerName = (manMat.name || '').toLowerCase();
          if (lowerName.includes('joint')) {
            mannequinJointMaterials.push(manMat);
          } else {
            mannequinSurfaceMaterials.push(manMat);
          }
        }
      }
      mannequinMats.push(manMat);

      // 2. Cyber-Muscle variant
      const cybMat = m.clone();
      disposableMaterials.push(cybMat);
      if (cybMat instanceof THREE.MeshStandardMaterial) {
        if ((source === 'custom_glb' || hasHeroRig) && cybMat.map) {
          // Preserve baked textures (diffuse/orm/normal) from custom GLB models while keeping studio highlights balanced
          if (!hasSkeletalRig || autoRigged) {
            cybMat.envMapIntensity = 0.35;
            cybMat.roughness = Math.max(cybMat.roughness, 0.58);
          }
          cybMat.needsUpdate = true;
        } else if (!hasHeroRig) {
          const lowerName = (cybMat.name || '').toLowerCase();
          if (lowerName.includes('joint')) {
            cybMat.color.setHex(0x1e293b);
            cybMat.roughness = 0.34;
            cybMat.metalness = 0.56;
            cybMat.emissive.setHex(0x38bdf8);
            cybMat.emissiveMap = cyberTextures.emissiveMap;
            cybMat.emissiveIntensity = 0.72;
          } else {
            // Critical: keep material color 0xffffff so procedural red striated map is not darkened
            cybMat.color.setHex(0xffffff);
            cybMat.map = cyberTextures.albedoMap;
            cybMat.bumpMap = cyberTextures.bumpMap;
            cybMat.bumpScale = 0.024;
            cybMat.emissive.setHex(0x38bdf8);
            cybMat.emissiveMap = cyberTextures.emissiveMap;
            cybMat.emissiveIntensity = 0.95;
            cybMat.roughness = 0.35;
            cybMat.metalness = 0.18;
          }
          cybMat.needsUpdate = true;
        }
      }
      cyberMats.push(cybMat);
    }

    meshPairs.push({
      mesh,
      isArray,
      cyber: cyberMats,
      mannequin: mannequinMats,
    });
  });

  let activeSkinMode: GlbSkinVariant = 'cyber_muscle';

  const setSkinMode = (mode: GlbSkinVariant) => {
    activeSkinMode = mode;
    for (const entry of meshPairs) {
      const target = mode === 'cyber_muscle' ? entry.cyber : entry.mannequin;
      entry.mesh.material = entry.isArray ? target : target[0];
    }
  };

  const setPhaseHighlight = (phase: 'work' | 'rest') => {
    // Keep Cyber-Muscle cyan tendon glow crisp & untouched; give Game Mannequin a subtle Work/Rest tint
    if (activeSkinMode !== 'game_mannequin') return;
    const tint = phase === 'work' ? 0xef4444 : 0x10b981;
    const surfaceIntensity = phase === 'work' ? 0.14 : 0.1;
    const jointIntensity = phase === 'work' ? 0.22 : 0.16;

    for (const mat of mannequinSurfaceMaterials) {
      mat.emissive.setHex(tint);
      mat.emissiveIntensity = surfaceIntensity;
    }
    for (const mat of mannequinJointMaterials) {
      mat.emissive.setHex(tint);
      mat.emissiveIntensity = jointIntensity;
    }
  };

  setSkinMode('cyber_muscle');
  setPhaseHighlight('work');

  return {
    root,
    modelScene,
    bones,
    heroRig,
    source,
    resolvedUrl,
    meshCount,
    boneCount,
    hasSkeletalRig,
    autoRigged,
    modelHeight,
    exportRiggedGlb: async (filename?: string) => {
      const baseName =
        resolvedUrl.split('/').pop()?.replace(/\.glb$/i, '') || 'humanoid';
      await exportAutoRiggedGlb(
        modelScene,
        autoRigResult,
        filename || `${baseName}_rigged_${boneCount}bones.glb`
      );
    },
    setSkinMode,
    applyPose: (pose, movementId, group, phase, timeSec) => {
      if (hasMixamo) {
        applyPose3DToMixamoRig(bones, modelScene, pose, movementId, group, phase, timeSec);
        overheadGroup.visible = typeof pose.overheadBarY === 'number';
        shadowDisc.position.x = (pose.chest.x + pose.pelvis.x) * 0.5;
        shadowDisc.position.z = (pose.chest.z + pose.pelvis.z) * 0.5;
      } else if (hasHeroRig) {
        applyPose3DToHeroRig(heroRig, modelScene, pose, movementId, group, phase, timeSec);
        overheadGroup.visible = typeof pose.overheadBarY === 'number';
        shadowDisc.position.x = (pose.chest.x + pose.pelvis.x) * 0.5;
        shadowDisc.position.z = (pose.chest.z + pose.pelvis.z) * 0.5;
      } else {
        modelScene.position.x = staticOffsetX;
        modelScene.position.z = staticOffsetZ;
        overheadGroup.visible = false;
        shadowDisc.position.x = 0;
        shadowDisc.position.z = 0;
      }
      setPhaseHighlight(phase);
    },
    setPhaseHighlight,
    getActiveMuscleAnchors: (pose) =>
      hasSkeletalRig
        ? getActiveMuscleAnchors(pose, hasMixamo ? bones : null, hasHeroRig ? heroRig : null)
        : [],
    dispose: () => {
      cyberTextures.dispose();
      disposableGeometries.forEach((g) => g.dispose());
      disposableMaterials.forEach((m) => m.dispose());
    },
  };
}

interface MarkerSlot {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  coreSphere: THREE.Mesh;
}

export class MuscleGlowMarkerPool {
  public readonly root = new THREE.Group();
  private readonly slots: MarkerSlot[] = [];

  private readonly outerGeo: THREE.TorusGeometry;
  private readonly innerGeo: THREE.TorusGeometry;
  private readonly coreGeo: THREE.SphereGeometry;

  private readonly matRingWork: THREE.MeshBasicMaterial;
  private readonly matRingRest: THREE.MeshBasicMaterial;
  private readonly matCoreWork: THREE.MeshBasicMaterial;
  private readonly matCoreRest: THREE.MeshBasicMaterial;

  constructor(maxMarkers = 6) {
    this.outerGeo = new THREE.TorusGeometry(0.115, 0.011, 10, 32);
    this.innerGeo = new THREE.TorusGeometry(0.068, 0.006, 8, 28);
    this.coreGeo = new THREE.SphereGeometry(0.024, 12, 10);

    this.matRingWork = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    });
    this.matRingRest = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.88,
      depthTest: false,
    });
    this.matCoreWork = new THREE.MeshBasicMaterial({
      color: 0xfca5a5,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
    });
    this.matCoreRest = new THREE.MeshBasicMaterial({
      color: 0x6ee7b7,
      transparent: true,
      opacity: 0.8,
      depthTest: false,
    });

    for (let i = 0; i < maxMarkers; i++) {
      const group = new THREE.Group();
      const outerRing = new THREE.Mesh(this.outerGeo, this.matRingWork);
      const innerRing = new THREE.Mesh(this.innerGeo, this.matRingWork);
      const coreSphere = new THREE.Mesh(this.coreGeo, this.matCoreWork);

      outerRing.renderOrder = 10;
      innerRing.renderOrder = 11;
      coreSphere.renderOrder = 12;

      group.add(outerRing, innerRing, coreSphere);
      group.visible = false;
      this.root.add(group);
      this.slots.push({ group, outerRing, innerRing, coreSphere });
    }
  }

  public update(
    anchors: MuscleAnchor[],
    phase: 'work' | 'rest',
    cameraPos: THREE.Vector3,
    timeSec: number,
    animatePulse: boolean
  ): void {
    const ringMat = phase === 'work' ? this.matRingWork : this.matRingRest;
    const coreMat = phase === 'work' ? this.matCoreWork : this.matCoreRest;
    const pulse = animatePulse ? 1 + 0.14 * Math.sin(timeSec * 4.2) : 1;

    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const anchor = anchors[i];
      if (!anchor) {
        slot.group.visible = false;
        continue;
      }

      slot.group.visible = true;
      slot.group.position.copy(anchor.position);
      slot.group.lookAt(cameraPos);
      slot.outerRing.material = ringMat;
      slot.innerRing.material = ringMat;
      slot.coreSphere.material = coreMat;

      slot.outerRing.scale.setScalar(pulse);
      slot.innerRing.scale.setScalar(2 - pulse * 0.9);
      slot.coreSphere.scale.setScalar(0.9 + 0.15 * pulse);
    }
  }

  public dispose(): void {
    this.outerGeo.dispose();
    this.innerGeo.dispose();
    this.coreGeo.dispose();
    this.matRingWork.dispose();
    this.matRingRest.dispose();
    this.matCoreWork.dispose();
    this.matCoreRest.dispose();
  }
}
