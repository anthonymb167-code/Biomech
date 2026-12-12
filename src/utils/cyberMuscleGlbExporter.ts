import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

function createMuscleCyanTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Base dark cyber-suit & muscle tone
  ctx.fillStyle = '#1b2230';
  ctx.fillRect(0, 0, 512, 512);

  // Striated muscle bundle bands
  for (let y = 0; y < 512; y += 16) {
    ctx.fillStyle = y % 32 === 0 ? '#9e2a2b' : '#b83b3a';
    ctx.fillRect(0, y, 512, 12);
  }

  // Cyan tendon / energy channels
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 6;
  for (let x = 64; x < 512; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}

export function buildCyberMuscleHeroGroup(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'CyberMuscleHeroRoot';

  const muscleTex = createMuscleCyanTexture();
  const muscleMat = new THREE.MeshStandardMaterial({
    map: muscleTex,
    roughness: 0.42,
    metalness: 0.15,
    emissive: new THREE.Color('#0284c7'),
    emissiveIntensity: 0.18,
  });

  const jointMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.5,
    metalness: 0.3,
  });

  const hips = new THREE.Group();
  hips.name = 'Hips';
  hips.position.set(0, 0.95, 0);
  root.add(hips);

  const pelvisMesh = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.22), jointMat);
  pelvisMesh.name = 'PelvisMesh';
  hips.add(pelvisMesh);

  const spine = new THREE.Group();
  spine.name = 'Spine';
  spine.position.set(0, 0.1, 0);
  hips.add(spine);

  const torsoMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.36, 6, 12), muscleMat);
  torsoMesh.name = 'TorsoMesh';
  torsoMesh.position.set(0, 0.24, 0);
  spine.add(torsoMesh);

  const head = new THREE.Group();
  head.name = 'Head';
  head.position.set(0, 0.52, 0);
  spine.add(head);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 16), muscleMat);
  headMesh.name = 'HeadMesh';
  headMesh.position.set(0, 0.12, 0.02);
  head.add(headMesh);

  const buildArm = (side: 'L' | 'R') => {
    const sign = side === 'L' ? 1 : -1;
    const upper = new THREE.Group();
    upper.name = `UpperArm_${side}`;
    upper.position.set(sign * 0.25, 0.42, 0);
    spine.add(upper);

    const upperMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.24, 4, 10), muscleMat);
    upperMesh.name = `UpperArmMesh_${side}`;
    upperMesh.position.set(0, -0.14, 0);
    upper.add(upperMesh);

    const fore = new THREE.Group();
    fore.name = `Forearm_${side}`;
    fore.position.set(0, -0.28, 0);
    upper.add(fore);

    const foreMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.22, 4, 10), muscleMat);
    foreMesh.name = `ForearmMesh_${side}`;
    foreMesh.position.set(0, -0.13, 0);
    fore.add(foreMesh);
  };

  const buildLeg = (side: 'L' | 'R') => {
    const sign = side === 'L' ? 1 : -1;
    const thigh = new THREE.Group();
    thigh.name = `Thigh_${side}`;
    thigh.position.set(sign * 0.11, -0.06, 0);
    hips.add(thigh);

    const thighMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.34, 4, 10), muscleMat);
    thighMesh.name = `ThighMesh_${side}`;
    thighMesh.position.set(0, -0.2, 0);
    thigh.add(thighMesh);

    const shin = new THREE.Group();
    shin.name = `Shin_${side}`;
    shin.position.set(0, -0.4, 0);
    thigh.add(shin);

    const shinMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.34, 4, 10), muscleMat);
    shinMesh.name = `ShinMesh_${side}`;
    shinMesh.position.set(0, -0.2, 0);
    shin.add(shinMesh);

    const boot = new THREE.Group();
    boot.name = `Boot_${side}`;
    boot.position.set(0, -0.4, 0);
    shin.add(boot);

    const bootMesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.24), jointMat);
    bootMesh.name = `BootMesh_${side}`;
    bootMesh.position.set(0, -0.04, 0.05);
    boot.add(bootMesh);
  };

  buildArm('L');
  buildArm('R');
  buildLeg('L');
  buildLeg('R');

  return root;
}

export async function exportCyberMuscleGlbBuffer(): Promise<ArrayBuffer> {
  const hero = buildCyberMuscleHeroGroup();
  const exporter = new GLTFExporter();

  return new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      hero,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          reject(new Error('Expected binary ArrayBuffer from GLTFExporter'));
        }
      },
      (err) => reject(err),
      { binary: true }
    );
  });
}

export async function downloadCyberMuscleGlb(filename = 'cyber_muscle_hero.glb'): Promise<void> {
  const glbBuffer = await exportCyberMuscleGlbBuffer();
  const blob = new Blob([glbBuffer], { type: 'model/gltf-binary' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
