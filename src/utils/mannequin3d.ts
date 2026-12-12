import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AnatomicalPart, Pose3D, Vec3 } from '../engine/pose3d';

const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _quat = new THREE.Quaternion();

let cachedSoftwareGl: boolean | null = null;

export function detectSoftwareGl(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  if (typeof document === 'undefined') {
    cachedSoftwareGl = true;
    return true;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

interface LimbSpec {
  mesh: THREE.Mesh;
  part: AnatomicalPart;
}

interface JointSpec {
  mesh: THREE.Mesh;
  part: AnatomicalPart | null;
}

export class MannequinRig {
  public readonly root = new THREE.Group();
  private readonly limbs: Record<string, LimbSpec> = {};
  private readonly joints: Record<string, JointSpec> = {};
  private readonly overheadGroup = new THREE.Group();
  private readonly shadowDisc: THREE.Mesh;

  private readonly headGroup = new THREE.Group();
  private readonly jawPivot = new THREE.Group();
  private readonly fangsGroup = new THREE.Group();

  private readonly matNeutral: THREE.MeshStandardMaterial;
  private readonly matJoint: THREE.MeshStandardMaterial;
  private readonly matWork: THREE.MeshStandardMaterial;
  private readonly matRest: THREE.MeshStandardMaterial;
  private readonly matHead: THREE.MeshStandardMaterial;
  private readonly matJaw: THREE.MeshStandardMaterial;
  private readonly matFang: THREE.MeshStandardMaterial;
  private readonly matBar: THREE.MeshStandardMaterial;

  private readonly unitCylGeo: THREE.CylinderGeometry;
  private readonly jointSphereGeo: THREE.SphereGeometry;
  private readonly craniumGeo: THREE.SphereGeometry;
  private readonly snoutGeo: THREE.CylinderGeometry;
  private readonly mandibleGeo: THREE.BoxGeometry;
  private readonly fangGeo: THREE.ConeGeometry;
  private readonly shadowGeo: THREE.CircleGeometry;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly barGeo: THREE.CylinderGeometry;
  private readonly postGeo: THREE.CylinderGeometry;

  constructor(castShadows: boolean) {
    this.matNeutral = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.72,
      metalness: 0.14,
    });
    this.matJoint = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.28,
      metalness: 0.65,
    });
    this.matHead = new THREE.MeshStandardMaterial({
      color: 0x7a8a9e,
      roughness: 0.52,
      metalness: 0.22,
    });
    this.matJaw = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.44,
      metalness: 0.26,
    });
    this.matFang = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.24,
      metalness: 0.12,
    });
    this.matWork = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.74,
      roughness: 0.36,
      metalness: 0.18,
    });
    this.matRest = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x10b981,
      emissiveIntensity: 0.62,
      roughness: 0.4,
      metalness: 0.18,
    });
    this.matBar = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.25,
      metalness: 0.85,
    });

    this.unitCylGeo = new THREE.CylinderGeometry(1, 1, 1, 16);
    this.jointSphereGeo = new THREE.SphereGeometry(1, 16, 12);
    this.craniumGeo = new THREE.SphereGeometry(0.088, 20, 14);
    this.snoutGeo = new THREE.CylinderGeometry(0.04, 0.056, 0.105, 14);
    this.mandibleGeo = new THREE.BoxGeometry(0.112, 0.025, 0.072);
    this.fangGeo = new THREE.ConeGeometry(0.011, 0.068, 10);
    this.shadowGeo = new THREE.CircleGeometry(0.75, 32);
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: 0x020408,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    this.shadowDisc = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = 0.012;
    this.root.add(this.shadowDisc);

    // Composite Articulated Head (Upper Cranium + Maxilla Snout + Hinged Lower Mandible + Saber Canines)
    const craniumMesh = new THREE.Mesh(this.craniumGeo, this.matHead);
    craniumMesh.scale.set(1.14, 0.86, 0.94);
    craniumMesh.position.set(0.01, 0.026, 0);
    craniumMesh.castShadow = castShadows;
    craniumMesh.receiveShadow = castShadows;

    const snoutMesh = new THREE.Mesh(this.snoutGeo, this.matHead);
    snoutMesh.rotation.z = Math.PI / 2;
    snoutMesh.position.set(-0.082, 0.012, 0);
    snoutMesh.castShadow = castShadows;
    snoutMesh.receiveShadow = castShadows;

    const fangL = new THREE.Mesh(this.fangGeo, this.matFang);
    fangL.rotation.x = Math.PI;
    fangL.position.set(-0.116, -0.026, 0.024);
    const fangR = new THREE.Mesh(this.fangGeo, this.matFang);
    fangR.rotation.x = Math.PI;
    fangR.position.set(-0.116, -0.026, -0.024);
    this.fangsGroup.add(fangL, fangR);
    this.fangsGroup.visible = false;

    const tmjHinge = new THREE.Mesh(this.jointSphereGeo, this.matJoint);
    tmjHinge.scale.setScalar(0.028);

    const mandibleMesh = new THREE.Mesh(this.mandibleGeo, this.matJaw);
    mandibleMesh.position.set(-0.056, -0.011, 0);
    mandibleMesh.castShadow = castShadows;
    mandibleMesh.receiveShadow = castShadows;

    this.jawPivot.position.set(-0.014, -0.02, 0);
    this.jawPivot.add(tmjHinge, mandibleMesh);

    this.headGroup.add(craniumMesh, snoutMesh, this.fangsGroup, this.jawPivot);
    this.root.add(this.headGroup);

    // Overhead pull-up bar rig for Orangutan / Gibbon
    this.barGeo = new THREE.CylinderGeometry(0.022, 0.022, 1.3, 14);
    this.postGeo = new THREE.CylinderGeometry(0.024, 0.028, 2.1, 12);
    const barMesh = new THREE.Mesh(this.barGeo, this.matBar);
    barMesh.rotation.x = Math.PI / 2;
    barMesh.position.set(0, 2.06, 0);
    const postL = new THREE.Mesh(this.postGeo, this.matBar);
    postL.position.set(0, 1.05, 0.65);
    const postR = new THREE.Mesh(this.postGeo, this.matBar);
    postR.position.set(0, 1.05, -0.65);
    this.overheadGroup.add(barMesh, postL, postR);
    this.overheadGroup.visible = false;
    this.root.add(this.overheadGroup);

    const addLimb = (key: string, part: AnatomicalPart, radius: number) => {
      const mesh = new THREE.Mesh(this.unitCylGeo, this.matNeutral);
      mesh.userData.radius = radius;
      mesh.castShadow = castShadows;
      mesh.receiveShadow = castShadows;
      this.limbs[key] = { mesh, part };
      this.root.add(mesh);
    };

    const addJoint = (key: string, part: AnatomicalPart | null, radius: number) => {
      const mesh = new THREE.Mesh(this.jointSphereGeo, this.matJoint);
      mesh.scale.setScalar(radius);
      mesh.castShadow = castShadows;
      mesh.receiveShadow = castShadows;
      this.joints[key] = { mesh, part };
      this.root.add(mesh);
    };

    // Torso & Spine segments
    addLimb('neckSegment', 'back', 0.044);
    addLimb('upperTorso', 'core', 0.095);
    addLimb('shoulderBar', 'chest', 0.068);
    addLimb('pelvisBar', 'glutes', 0.064);

    // Arms
    addLimb('upperArmL', 'shoulders', 0.048);
    addLimb('upperArmR', 'shoulders', 0.048);
    addLimb('forearmL', 'arms', 0.038);
    addLimb('forearmR', 'arms', 0.038);

    // Legs
    addLimb('thighL', 'quads', 0.062);
    addLimb('thighR', 'quads', 0.062);
    addLimb('shinL', 'calves', 0.045);
    addLimb('shinR', 'calves', 0.045);

    // Articulated Spherical Joints
    addJoint('neck', null, 0.052);
    addJoint('chest', 'chest', 0.088);
    addJoint('pelvis', 'glutes', 0.082);
    addJoint('shoulderL', 'shoulders', 0.058);
    addJoint('shoulderR', 'shoulders', 0.058);
    addJoint('elbowL', 'arms', 0.046);
    addJoint('elbowR', 'arms', 0.046);
    addJoint('wristL', null, 0.044);
    addJoint('wristR', null, 0.044);
    addJoint('hipL', 'glutes', 0.064);
    addJoint('hipR', 'glutes', 0.064);
    addJoint('kneeL', 'quads', 0.054);
    addJoint('kneeR', 'quads', 0.054);
    addJoint('ankleL', 'calves', 0.046);
    addJoint('ankleR', 'calves', 0.046);
  }

  private placeLimb(key: string, a: Vec3, b: Vec3): void {
    const spec = this.limbs[key];
    if (!spec) return;
    _a.set(a.x, a.y, a.z);
    _b.set(b.x, b.y, b.z);
    _dir.subVectors(_b, _a);
    const len = Math.max(0.001, _dir.length());
    _mid.addVectors(_a, _b).multiplyScalar(0.5);
    _dir.normalize();
    _quat.setFromUnitVectors(_up, _dir);

    const r = Number(spec.mesh.userData.radius) || 0.05;
    spec.mesh.position.copy(_mid);
    spec.mesh.quaternion.copy(_quat);
    spec.mesh.scale.set(r, len, r);
  }

  private placeJoint(key: string, v: Vec3): void {
    const spec = this.joints[key];
    if (!spec) return;
    spec.mesh.position.set(v.x, v.y, v.z);
  }

  public applyPose(pose: Pose3D, phase: 'work' | 'rest'): void {
    const activeSet = new Set<AnatomicalPart>(pose.activeParts);
    const activeMat = phase === 'work' ? this.matWork : this.matRest;

    // Position limbs
    this.placeLimb('neckSegment', pose.chest, pose.head);
    this.placeLimb('upperTorso', pose.pelvis, pose.chest);
    this.placeLimb('shoulderBar', pose.shoulderL, pose.shoulderR);
    this.placeLimb('pelvisBar', pose.hipL, pose.hipR);

    this.placeLimb('upperArmL', pose.shoulderL, pose.elbowL);
    this.placeLimb('upperArmR', pose.shoulderR, pose.elbowR);
    this.placeLimb('forearmL', pose.elbowL, pose.wristL);
    this.placeLimb('forearmR', pose.elbowR, pose.wristR);

    this.placeLimb('thighL', pose.hipL, pose.kneeL);
    this.placeLimb('thighR', pose.hipR, pose.kneeR);
    this.placeLimb('shinL', pose.kneeL, pose.ankleL);
    this.placeLimb('shinR', pose.kneeR, pose.ankleR);

    // Position joints
    this.placeJoint('neck', pose.neck);
    this.placeJoint('chest', pose.chest);
    this.placeJoint('pelvis', pose.pelvis);
    this.placeJoint('shoulderL', pose.shoulderL);
    this.placeJoint('shoulderR', pose.shoulderR);
    this.placeJoint('elbowL', pose.elbowL);
    this.placeJoint('elbowR', pose.elbowR);
    this.placeJoint('wristL', pose.wristL);
    this.placeJoint('wristR', pose.wristR);
    this.placeJoint('hipL', pose.hipL);
    this.placeJoint('hipR', pose.hipR);
    this.placeJoint('kneeL', pose.kneeL);
    this.placeJoint('kneeR', pose.kneeR);
    this.placeJoint('ankleL', pose.ankleL);
    this.placeJoint('ankleR', pose.ankleR);

    // Position and orient articulated head + hinged lower jaw
    this.headGroup.position.set(pose.head.x, pose.head.y, pose.head.z);
    const neckDx = pose.head.x - pose.neck.x;
    const neckDy = pose.head.y - pose.neck.y;
    const rawPitch = neckDx < -0.02 ? Math.atan2(neckDy, -neckDx) * 0.25 : 0;
    this.headGroup.rotation.set(0, 0, -Math.max(-0.22, Math.min(0.22, rawPitch)));

    const jawDeg = Math.max(0, Math.min(90, pose.jawAngleDeg ?? 0));
    this.jawPivot.rotation.z = THREE.MathUtils.degToRad(jawDeg);
    this.fangsGroup.visible = pose.speciesVariant === 'smilodon';

    // Highlight active anatomical parts
    Object.entries(this.limbs).forEach(([key, spec]) => {
      let highlighted = activeSet.has(spec.part);
      if ((key === 'thighL' || key === 'thighR') && activeSet.has('hamstrings')) {
        highlighted = true;
      }
      if (key === 'upperTorso' && activeSet.has('back')) {
        highlighted = true;
      }
      if (key === 'shoulderBar' && activeSet.has('back')) {
        highlighted = true;
      }
      if ((key === 'upperArmL' || key === 'upperArmR') && activeSet.has('arms')) {
        highlighted = true;
      }
      if (key === 'neckSegment' && pose.throatGlow && phase === 'work') {
        highlighted = true;
      }
      spec.mesh.material = highlighted ? activeMat : this.matNeutral;
    });

    Object.entries(this.joints).forEach(([key, spec]) => {
      if (key === 'neck' && pose.throatGlow && phase === 'work') {
        spec.mesh.material = activeMat;
        return;
      }
      if (spec.part === null) return;
      spec.mesh.material = activeSet.has(spec.part) ? activeMat : this.matJoint;
    });

    this.overheadGroup.visible = typeof pose.overheadBarY === 'number';
    this.shadowDisc.position.x = (pose.chest.x + pose.pelvis.x) * 0.5;
  }

  public setWireframeMode(enabled: boolean): void {
    this.matNeutral.wireframe = enabled;
    this.matWork.wireframe = enabled;
    this.matRest.wireframe = enabled;
    this.matHead.wireframe = enabled;
    this.matJaw.wireframe = enabled;
    this.matNeutral.needsUpdate = true;
    this.matWork.needsUpdate = true;
    this.matRest.needsUpdate = true;
    this.matHead.needsUpdate = true;
    this.matJaw.needsUpdate = true;
  }

  public dispose(): void {
    this.unitCylGeo.dispose();
    this.jointSphereGeo.dispose();
    this.craniumGeo.dispose();
    this.snoutGeo.dispose();
    this.mandibleGeo.dispose();
    this.fangGeo.dispose();
    this.shadowGeo.dispose();
    this.shadowMat.dispose();
    this.barGeo.dispose();
    this.postGeo.dispose();
    this.matNeutral.dispose();
    this.matJoint.dispose();
    this.matWork.dispose();
    this.matRest.dispose();
    this.matHead.dispose();
    this.matJaw.dispose();
    this.matFang.dispose();
    this.matBar.dispose();
  }
}

export function createStudioEnvironmentAndLights(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean
): { dispose: () => void } {
  scene.background = new THREE.Color(0x080c14);
  scene.fog = new THREE.Fog(0x080c14, 6.5, 14);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  roomEnv.dispose();
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.95);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.2);
  keyLight.position.set(3.2, 5.2, 3.0);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.camera.left = -2.2;
    keyLight.shadow.camera.right = 2.2;
    keyLight.shadow.camera.top = 2.5;
    keyLight.shadow.camera.bottom = -2.2;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.05);
  rimLight.position.set(-3.2, 2.8, -3.2);
  scene.add(rimLight);

  // Ground studio plane + grid
  const floorGeo = new THREE.PlaneGeometry(18, 18);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x0a0f1a,
    roughness: 0.92,
    metalness: 0.08,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.receiveShadow = !isSoftwareGl;
  scene.add(floor);

  const grid = new THREE.GridHelper(8, 16, 0x26354d, 0x162032);
  grid.position.y = 0.006;
  const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
  gridMats.forEach((m) => {
    m.polygonOffset = true;
    m.polygonOffsetFactor = -1;
    m.polygonOffsetUnits = -1;
  });
  scene.add(grid);

  return {
    dispose: () => {
      envTarget.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      grid.geometry.dispose();
      gridMats.forEach((m) => m.dispose());
    },
  };
}

// --- Shared Offscreen Thumbnail Renderer (1 WebGL context for all Circuit Queue thumbnails) ---
interface ThumbnailContext {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  rig: MannequinRig;
}

let thumbCtx: ThumbnailContext | null = null;
const thumbnailCache = new Map<string, string>();

export function renderMannequinThumbnail(
  cacheKey: string,
  pose: Pose3D,
  phase: 'work' | 'rest'
): string | null {
  if (thumbnailCache.has(cacheKey)) {
    return thumbnailCache.get(cacheKey)!;
  }
  if (typeof document === 'undefined') return null;

  try {
    if (!thumbCtx) {
      const renderer = new THREE.WebGLRenderer({
        antialias: false,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'default',
      });
      renderer.setSize(240, 150, false);
      renderer.setPixelRatio(1);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;

      const scene = new THREE.Scene();
      createStudioEnvironmentAndLights(scene, renderer, true);

      const rig = new MannequinRig(false);
      scene.add(rig.root);

      const camera = new THREE.PerspectiveCamera(36, 240 / 150, 0.1, 30);
      thumbCtx = { renderer, scene, camera, rig };
    }

    const { renderer, scene, camera, rig } = thumbCtx;
    rig.applyPose(pose, phase);

    const centerY = typeof pose.overheadBarY === 'number' ? 1.08 : Math.max(0.45, (pose.chest.y + pose.pelvis.y) * 0.48);
    camera.position.set(-1.35, centerY + 0.55, 2.35);
    camera.lookAt(0, centerY * 0.9, 0);

    renderer.render(scene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');

    if (thumbnailCache.size > 80) {
      const oldestKey = thumbnailCache.keys().next().value;
      if (oldestKey) thumbnailCache.delete(oldestKey);
    }
    thumbnailCache.set(cacheKey, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
}
