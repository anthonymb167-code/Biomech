import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Download, RotateCcw } from 'lucide-react';
import { AnimalGroup, CustomJoints } from '../engine/biomechanics';
import { getActiveMuscleAnchors } from '../engine/mixamoPose';
import { getAnimatedPose3D, getPose3D } from '../engine/pose3d';
import { CharacterSkinMode, useCharacterSkin } from '../utils/characterSkinStore';
import { useBodyCalibration } from '../utils/bodyCalibrationStore';
import {
  AtlasMovePreset,
  TensionState,
  resolveAtlasPreset,
} from '../engine/biomechAtlasBundle';
import {
  LoadedGlbCharacter,
  ModelSourceKind,
  MuscleGlowMarkerPool,
  createRiggedGlbCharacter,
} from '../utils/glbCharacter3d';
import { buildGlbCandidateUrls } from '../utils/glbAssetConfig';
import {
  MannequinRig,
  createStudioEnvironmentAndLights,
  detectSoftwareGl,
  renderMannequinThumbnail,
} from '../utils/mannequin3d';
import {
  GLB_CHARACTER_OPTIONS,
  GlbCharacterOptionId,
  resolveGlbUrlForOption,
} from '../utils/glbModelOptions';

interface PostureViewer3DProps {
  movementId: string;
  group: AnimalGroup;
  wristLoadScore: number;
  customJoints?: CustomJoints | null;
  phase?: 'work' | 'rest';
  compact?: boolean;
  label?: string;
  autoRotate?: boolean;
  allowZoom?: boolean;
  animate?: boolean;
  animationEpochMs?: number;
  lockPostureOnly?: boolean;
  onTensionUpdate?: (tension: TensionState) => void;
  glbUrl?: string;
  glbModelId?: GlbCharacterOptionId;
}

export type GlbLoadState = 'idle' | 'loading' | 'loaded' | 'error';

export interface GlbModelStats {
  loadState: GlbLoadState;
  activeUrl: string;
  sourceKind: ModelSourceKind;
  meshCount: number | null;
  boneCount: number | null;
  autoRigged: boolean;
  errorMessage: string | null;
}

export const PostureViewer3D: React.FC<PostureViewer3DProps> = ({
  movementId,
  group,
  wristLoadScore,
  customJoints,
  phase = 'work',
  compact = false,
  label,
  autoRotate = false,
  allowZoom = true,
  animate,
  animationEpochMs,
  lockPostureOnly = false,
  onTensionUpdate,
  glbUrl,
  glbModelId = 'auto',
}) => {
  const shouldAnimate =
    typeof animate === 'boolean'
      ? animate
      : phase === 'work' && !compact && movementId !== 'custom_preview';

  const atlasPreset = useMemo(() => resolveAtlasPreset(movementId), [movementId]);

  const basePose = useMemo(
    () => getPose3D(movementId, group, wristLoadScore, customJoints),
    [movementId, group, wristLoadScore, customJoints]
  );

  // Compact thumbnail path: uses 1 shared WebGL context so queue thumbnails stay fast and within context limits
  const thumbDataUrl = useMemo(() => {
    if (!compact) return null;
    const customSig = customJoints
      ? `${customJoints.shoulderY}_${customJoints.hipY}_${customJoints.kneeBend}_${customJoints.activeMuscle}`
      : 'std';
    const key = `v2:${movementId}:${group}:${wristLoadScore}:${phase}:${customSig}`;
    return renderMannequinThumbnail(key, basePose, phase);
  }, [compact, movementId, group, wristLoadScore, phase, customJoints, basePose]);

  const [rigMode, setRigMode] = useCharacterSkin();
  const [calibration] = useBodyCalibration();
  const [selectedModelId, setSelectedModelId] = useState<GlbCharacterOptionId>(glbModelId);
  const [modelSource, setModelSource] = useState<ModelSourceKind | 'loading'>('loading');
  const [modelStats, setModelStats] = useState<GlbModelStats>(() => {
    const initialUrl = resolveGlbUrlForOption(glbModelId, glbUrl) || 'Auto GLB';
    return {
      loadState: 'loading',
      activeUrl: initialUrl,
      sourceKind: 'loading' as ModelSourceKind,
      meshCount: null,
      boneCount: null,
      autoRigged: false,
      errorMessage: null,
    };
  });
  const [isExportingGlb, setIsExportingGlb] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const movementIdRef = useRef<string>(movementId);
  const groupRef = useRef<AnimalGroup>(group);
  const wristLoadRef = useRef<number>(wristLoadScore);
  const customJointsRef = useRef<CustomJoints | null | undefined>(customJoints);
  const basePoseRef = useRef(basePose);
  const atlasPresetRef = useRef<AtlasMovePreset | null>(atlasPreset);
  const phaseRef = useRef<'work' | 'rest'>(phase);
  const autoRotateRef = useRef<boolean>(autoRotate);
  const animateRef = useRef<boolean>(shouldAnimate);
  const lockPostureOnlyRef = useRef<boolean>(lockPostureOnly);
  const onTensionUpdateRef = useRef(onTensionUpdate);
  const epochMsRef = useRef<number>(animationEpochMs ?? Date.now());
  const rigModeRef = useRef<CharacterSkinMode>(rigMode);
  const calibrationRef = useRef(calibration);
  const selectedModelIdRef = useRef<GlbCharacterOptionId>(selectedModelId);
  selectedModelIdRef.current = selectedModelId;

  useEffect(() => {
    if (glbModelId) {
      setSelectedModelId(glbModelId);
    }
  }, [glbModelId]);

  const resolvedGlbUrl = useMemo(
    () => resolveGlbUrlForOption(selectedModelId, glbUrl),
    [selectedModelId, glbUrl]
  );
  const glbUrlRef = useRef<string | undefined>(resolvedGlbUrl);

  const notifyPropsChangedRef = useRef<(() => void) | null>(null);
  const resetCameraRef = useRef<(() => void) | null>(null);
  const syncCalibrationRef = useRef<(() => void) | null>(null);
  const reloadGlbRef = useRef<(() => void) | null>(null);
  const exportGlbRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    const movementChanged = movementIdRef.current !== movementId;
    const animateTurnedOn = !animateRef.current && shouldAnimate;
    const rigModeChanged = rigModeRef.current !== rigMode;
    movementIdRef.current = movementId;
    groupRef.current = group;
    wristLoadRef.current = wristLoadScore;
    customJointsRef.current = customJoints;
    basePoseRef.current = basePose;
    atlasPresetRef.current = atlasPreset;
    phaseRef.current = phase;
    autoRotateRef.current = autoRotate;
    animateRef.current = shouldAnimate;
    lockPostureOnlyRef.current = lockPostureOnly;
    onTensionUpdateRef.current = onTensionUpdate;
    rigModeRef.current = rigMode;
    calibrationRef.current = calibration;
    const nextResolvedUrl = resolveGlbUrlForOption(selectedModelId, glbUrl);
    const glbChanged = glbUrlRef.current !== nextResolvedUrl;
    glbUrlRef.current = nextResolvedUrl;

    if (typeof animationEpochMs === 'number') {
      epochMsRef.current = animationEpochMs;
    } else if (movementChanged || animateTurnedOn) {
      epochMsRef.current = Date.now();
    }

    syncCalibrationRef.current?.();

    if (glbChanged) {
      reloadGlbRef.current?.();
    }

    if (
      ((movementChanged && movementId !== 'custom_preview') || rigModeChanged) &&
      resetCameraRef.current
    ) {
      resetCameraRef.current();
    } else if (notifyPropsChangedRef.current) {
      notifyPropsChangedRef.current();
    }
  }, [
    movementId,
    group,
    wristLoadScore,
    customJoints,
    basePose,
    atlasPreset,
    phase,
    autoRotate,
    shouldAnimate,
    lockPostureOnly,
    onTensionUpdate,
    animationEpochMs,
    rigMode,
    calibration,
    glbUrl,
    glbModelId,
    selectedModelId,
  ]);

  useEffect(() => {
    if (compact) return;
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: isSoftwareGl ? 'default' : 'high-performance',
      });
    } catch {
      setContextLost(true);
      return;
    }

    renderer.setClearColor(0x080c14, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(180, container.clientWidth || 400);
    const height = Math.max(140, container.clientHeight || 260);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const envCleanup = createStudioEnvironmentAndLights(scene, renderer, isSoftwareGl);

    const rig = new MannequinRig(!isSoftwareGl);
    scene.add(rig.root);

    const markerPool = new MuscleGlowMarkerPool(6);
    scene.add(markerPool.root);

    let glbCharacter: LoadedGlbCharacter | null = null;

    const applyCalibrationScales = () => {
      const cal = calibrationRef.current;
      const buildFactor =
        cal.buildType === 'broad' ? 1.08 : cal.buildType === 'slim' ? 0.94 : 1.0;
      const scaleXz = (cal.heightCm / 175) * buildFactor;
      const scaleY = (cal.heightCm / 175) * cal.limbRatio;
      rig.root.scale.set(scaleXz, scaleY, scaleXz);
      if (glbCharacter) {
        glbCharacter.root.scale.set(scaleXz, scaleY, scaleXz);
      }
    };

    syncCalibrationRef.current = applyCalibrationScales;
    applyCalibrationScales();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 40);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableZoom = allowZoom;
    controls.minDistance = 1.6;
    controls.maxDistance = 5.4;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.autoRotate = !isSoftwareGl && autoRotateRef.current;
    controls.autoRotateSpeed = 1.6;

    const setDefaultCamera = () => {
      const showingStaticMesh =
        rigModeRef.current !== 'wireframe' &&
        glbCharacter !== null &&
        !glbCharacter.hasSkeletalRig;

      if (showingStaticMesh && glbCharacter) {
        const h = glbCharacter.modelHeight || 1.9;
        const centerY = h * 0.5;
        camera.position.set(-1.45, centerY + 0.38, 3.75);
        controls.target.set(0, centerY - 0.06, 0);
        controls.update();
        return;
      }

      const p = basePoseRef.current;
      const targetY =
        typeof p.overheadBarY === 'number'
          ? 1.05
          : Math.max(0.45, (p.chest.y + p.pelvis.y) * 0.45);
      camera.position.set(-1.55, targetY + 0.65, 2.6);
      controls.target.set(0, targetY * 0.85, 0);
      controls.update();
    };

    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let pendingOnDemandRaf = false;
    let loopActive = false;
    let glbLoadToken = 0;
    let activeSync: WebGLSync | null = null;
    let lastWidth = width;
    let lastHeight = height;

    const isContinuousNeeded = () =>
      !disposed &&
      ((animateRef.current && phaseRef.current === 'work') ||
        (!isSoftwareGl && autoRotateRef.current));

    const renderNow = () => {
      if (disposed) return;

      const animOn =
        animateRef.current && phaseRef.current === 'work' && !lockPostureOnlyRef.current;
      const elapsedSec = animOn ? Math.max(0, (Date.now() - epochMsRef.current) / 1000) : 0;
      const currentPose = getAnimatedPose3D(
        movementIdRef.current,
        groupRef.current,
        wristLoadRef.current,
        phaseRef.current,
        elapsedSec,
        customJointsRef.current,
        animOn
      );

      applyCalibrationScales();

      controls.autoRotate = !isSoftwareGl && autoRotateRef.current;
      controls.update();

      const useGlb = rigModeRef.current !== 'wireframe' && glbCharacter !== null;
      rig.root.visible = !useGlb;
      if (glbCharacter) {
        glbCharacter.root.visible = useGlb;
      }

      if (atlasPresetRef.current && onTensionUpdateRef.current) {
        const preset = atlasPresetRef.current;
        const t = animOn ? (elapsedSec % preset.cycleDurationSec) / preset.cycleDurationSec : 0;
        onTensionUpdateRef.current(preset.evaluateRep(t).tension);
      }

      if (useGlb && glbCharacter) {
        glbCharacter.setSkinMode(
          rigModeRef.current === 'game_mannequin' ? 'game_mannequin' : 'cyber_muscle'
        );
        glbCharacter.applyPose(
          currentPose,
          movementIdRef.current,
          groupRef.current,
          phaseRef.current,
          elapsedSec
        );
        const anchors = glbCharacter.getActiveMuscleAnchors(currentPose);
        markerPool.update(anchors, phaseRef.current, camera.position, elapsedSec, animOn);
      } else {
        rig.setWireframeMode(rigModeRef.current === 'wireframe');
        rig.applyPose(currentPose, phaseRef.current);
        const anchors = getActiveMuscleAnchors(currentPose, null);
        markerPool.update(anchors, phaseRef.current, camera.position, elapsedSec, animOn);
      }

      renderer.render(scene, camera);
    };

    setDefaultCamera();
    renderNow();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Async load configured GLB candidate -> Xbot.glb -> procedural fallback
    const loadGlbCharacter = async () => {
      const token = ++glbLoadToken;
      if (disposed) return;

      const targetUrl =
        resolveGlbUrlForOption(selectedModelIdRef.current, glbUrlRef.current) ||
        glbUrlRef.current ||
        'Auto GLB';

      setModelSource('loading');
      exportGlbRef.current = null;
      setModelStats({
        loadState: 'loading',
        activeUrl: targetUrl,
        sourceKind: 'loading' as ModelSourceKind,
        meshCount: null,
        boneCount: null,
        autoRigged: false,
        errorMessage: null,
      });

      if (glbCharacter) {
        scene.remove(glbCharacter.root);
        glbCharacter.dispose();
        glbCharacter = null;
      }

      const candidateUrls = buildGlbCandidateUrls(glbUrlRef.current);
      if (typeof window !== 'undefined') {
        (
          window as unknown as { __biomechGlbCandidates?: string[] }
        ).__biomechGlbCandidates = candidateUrls;
      }

      try {
        const loaded = await createRiggedGlbCharacter(
          !isSoftwareGl,
          renderer.capabilities.getMaxAnisotropy(),
          candidateUrls
        );
        if (disposed || token !== glbLoadToken) {
          loaded?.dispose();
          return;
        }
        if (loaded) {
          glbCharacter = loaded;
          exportGlbRef.current = async () => {
            await loaded.exportRiggedGlb();
          };
          applyCalibrationScales();
          scene.add(loaded.root);
          setModelSource(loaded.source);
          setModelStats({
            loadState: 'loaded',
            activeUrl: loaded.resolvedUrl,
            sourceKind: loaded.source,
            meshCount: loaded.meshCount,
            boneCount: loaded.boneCount,
            autoRigged: loaded.autoRigged,
            errorMessage:
              glbUrlRef.current && loaded.source === 'xbot'
                ? `Fallback from ${glbUrlRef.current}`
                : null,
          });
          setDefaultCamera();
          renderNow();
          ensureLoop();
        } else {
          setModelSource('procedural');
          setModelStats({
            loadState: 'error',
            activeUrl: targetUrl,
            sourceKind: 'procedural',
            meshCount: null,
            boneCount: null,
            autoRigged: false,
            errorMessage: 'Failed to parse model buffer',
          });
          renderNow();
        }
      } catch (err) {
        if (!disposed && token === glbLoadToken) {
          const msg = err instanceof Error ? err.message : 'Unknown load error';
          setModelSource('procedural');
          setModelStats({
            loadState: 'error',
            activeUrl: targetUrl,
            sourceKind: 'procedural',
            meshCount: null,
            boneCount: null,
            autoRigged: false,
            errorMessage: msg,
          });
          renderNow();
        }
      }
    };

    reloadGlbRef.current = () => {
      void loadGlbCharacter();
    };
    void loadGlbCharacter();

    // Software-WebGL draw completion wait + 80ms breathing pause (per threejs/SKILL.md)
    const afterDraw = (cb: () => void) => {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        timerId = window.setTimeout(() => {
          if (!disposed) cb();
        }, 80);
        return;
      }
      if (activeSync) {
        try {
          gl.deleteSync(activeSync);
        } catch {
          // ignore
        }
        activeSync = null;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        timerId = window.setTimeout(() => {
          if (!disposed) cb();
        }, 80);
        return;
      }
      activeSync = sync;
      gl.flush();
      let polls = 0;
      const poll = () => {
        if (disposed) return;
        polls += 1;
        const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED && polls < 20) {
          timerId = window.setTimeout(poll, 5);
        } else {
          try {
            gl.deleteSync(sync);
          } catch {
            // ignore
          }
          if (activeSync === sync) activeSync = null;
          timerId = window.setTimeout(() => {
            if (!disposed) cb();
          }, 80);
        }
      };
      timerId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (!isContinuousNeeded()) {
        loopActive = false;
        return;
      }
      renderNow();
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const ensureLoop = () => {
      if (loopActive || !isContinuousNeeded()) return;
      loopActive = true;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const requestOnDemandRender = () => {
      if (disposed || loopActive || pendingOnDemandRaf) return;
      pendingOnDemandRaf = true;
      rafId = window.requestAnimationFrame(() => {
        pendingOnDemandRaf = false;
        if (disposed) return;
        renderNow();
        ensureLoop();
      });
    };

    notifyPropsChangedRef.current = () => {
      renderNow();
      ensureLoop();
    };

    resetCameraRef.current = () => {
      setDefaultCamera();
      renderNow();
      ensureLoop();
    };

    const handleControlChange = () => {
      if (!loopActive) {
        requestOnDemandRender();
      }
    };
    controls.addEventListener('change', handleControlChange);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      loopActive = false;
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
      renderNow();
      ensureLoop();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const resizeObserver = new ResizeObserver((entries) => {
      if (disposed) return;
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(180, Math.floor(entry.contentRect.width));
      const h = Math.max(140, Math.floor(entry.contentRect.height));
      if (w === lastWidth && h === lastHeight) return;
      lastWidth = w;
      lastHeight = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderNow();
    });
    resizeObserver.observe(container);

    // Start paced animation loop if active at mount
    ensureLoop();

    return () => {
      disposed = true;
      loopActive = false;
      notifyPropsChangedRef.current = null;
      resetCameraRef.current = null;
      syncCalibrationRef.current = null;
      reloadGlbRef.current = null;
      exportGlbRef.current = null;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      if (activeSync) {
        try {
          const gl = renderer.getContext() as WebGL2RenderingContext;
          gl?.deleteSync(activeSync);
        } catch {
          // ignore
        }
        activeSync = null;
      }
      resizeObserver.disconnect();
      controls.removeEventListener('change', handleControlChange);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      glbCharacter?.dispose();
      markerPool.dispose();
      rig.dispose();
      envCleanup.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [compact, allowZoom]);

  if (compact) {
    return (
      <div
        className="w-24 h-14 rounded-lg bg-[#080C14] border border-slate-800/80 overflow-hidden shrink-0 flex items-center justify-center"
        data-testid={`thumb-3d-${movementId}`}
      >
        {thumbDataUrl ? (
          <img
            src={thumbDataUrl}
            alt={label || `${movementId} 3D posture thumbnail`}
            className="w-full h-full object-cover"
          />
        ) : (
          <span className="text-[10px] font-mono text-slate-500">3D</span>
        )}
      </div>
    );
  }

  const calScaleXz =
    (calibration.heightCm / 175) *
    (calibration.buildType === 'broad' ? 1.08 : calibration.buildType === 'slim' ? 0.94 : 1.0);
  const calScaleY = (calibration.heightCm / 175) * calibration.limbRatio;

  return (
    <div
      className="relative w-full h-full rounded-xl bg-[#080C14] border border-slate-800/90 overflow-hidden select-none"
      data-testid="posture-viewer-3d"
      data-phase={phase}
      data-movement={movementId}
      data-animate={shouldAnimate ? 'true' : 'false'}
      data-rig-mode={rigMode}
      data-model-source={modelSource}
      data-cal-height={calibration.heightCm}
      data-cal-build={calibration.buildType}
      data-cal-scale-xz={calScaleXz.toFixed(3)}
      data-cal-scale-y={calScaleY.toFixed(3)}
    >
      {contextLost ? (
        <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center space-y-2">
          <p className="text-xs text-slate-400">
            3D WebGL viewport unavailable in this browser context.
          </p>
        </div>
      ) : (
        <div
          ref={mountRef}
          className="w-full h-full cursor-grab active:cursor-grabbing"
          role="img"
          aria-label={label ? `${label} interactive 3D posture` : 'Interactive 3D mannequin'}
        />
      )}

      {/* Top HUD Bar: Left phase/GLB status + Right Export/Reset buttons (flex layout prevents overlap on narrow screens) */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 sm:top-3 sm:left-3 sm:right-3 flex items-start justify-between gap-2 z-10 font-mono text-[11px]">
        <div className="min-w-0 flex-1 flex flex-col gap-1">
          <div className="inline-flex items-center gap-1.5 sm:gap-2 font-semibold text-slate-300 bg-[#080C14]/95 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md border border-slate-800/80 self-start whitespace-nowrap">
            <span className={phase === 'work' ? 'text-rose-400' : 'text-emerald-400'}>
              {phase === 'work' ? 'ACTIVE TENSION' : 'RECOVERY ZONE'}
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-slate-600">·</span>
            <span className="hidden sm:inline text-slate-400">Drag 360°</span>
          </div>

          <div
            data-testid="glb-load-status-badge"
            data-load-state={modelStats.loadState}
            data-active-url={modelStats.activeUrl}
            data-mesh-count={modelStats.meshCount ?? ''}
            data-bone-count={modelStats.boneCount ?? ''}
            data-auto-rigged={modelStats.autoRigged ? 'true' : 'false'}
            data-load-error={modelStats.errorMessage ?? ''}
            className={`inline-flex items-center flex-wrap gap-1 sm:gap-1.5 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md border self-start max-w-full text-[10px] font-medium shadow-md ${
              modelStats.loadState === 'loading'
                ? 'bg-amber-950/95 text-amber-300 border-amber-800/80'
                : modelStats.loadState === 'loaded'
                ? modelStats.errorMessage
                  ? 'bg-amber-950/95 text-amber-300 border-amber-800/80'
                  : modelStats.sourceKind === 'custom_glb'
                  ? 'bg-emerald-950/95 text-emerald-300 border-emerald-800/80'
                  : 'bg-sky-950/95 text-sky-300 border-sky-800/80'
                : modelStats.loadState === 'error'
                ? 'bg-rose-950/95 text-rose-300 border-rose-800/80'
                : 'bg-slate-900/95 text-slate-400 border-slate-800/80'
            }`}
            title={`Load State: ${modelStats.loadState} | URL: ${modelStats.activeUrl} | Meshes: ${modelStats.meshCount ?? 0} | Bones: ${modelStats.boneCount ?? 0}${modelStats.autoRigged ? ' | AUTO-RIGGED' : ''}${modelStats.errorMessage ? ` | Note: ${modelStats.errorMessage}` : ''}`}
          >
            <span className="uppercase font-bold text-[9px] px-1.5 py-0.5 rounded bg-black/50 text-white tracking-wider whitespace-nowrap">
              {modelStats.loadState === 'loaded' && modelStats.autoRigged ? (
                <>
                  <span className="sm:hidden">AUTO-RIG ({modelStats.boneCount ?? 0}B)</span>
                  <span className="hidden sm:inline">AUTO-RIGGED ({modelStats.boneCount ?? 0} bones)</span>
                </>
              ) : (
                modelStats.loadState
              )}
            </span>
            <span className="text-slate-200 font-semibold truncate max-w-[130px] sm:max-w-[230px]">
              {modelStats.activeUrl}
            </span>
            {modelStats.loadState === 'loaded' && (
              <span className="text-slate-300 whitespace-nowrap">
                · {modelStats.meshCount ?? 0} mesh{modelStats.meshCount === 1 ? '' : 'es'}
                {!modelStats.autoRigged &&
                  `, ${modelStats.boneCount ?? 0} bone${modelStats.boneCount === 1 ? '' : 's'}`}
                {modelStats.errorMessage ? ` (${modelStats.errorMessage})` : ''}
              </span>
            )}
            {modelStats.loadState === 'error' && (
              <span className="text-rose-200">
                · Error: {modelStats.errorMessage || 'Failed to load'}
              </span>
            )}
          </div>
        </div>

        {!contextLost && (
          <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 shrink-0 font-sans">
            {modelStats.loadState === 'loaded' && modelStats.autoRigged && (
              <button
                type="button"
                data-testid="export-rigged-glb-btn"
                disabled={isExportingGlb}
                onClick={async () => {
                  if (!exportGlbRef.current || isExportingGlb) return;
                  setIsExportingGlb(true);
                  try {
                    await exportGlbRef.current();
                  } finally {
                    setIsExportingGlb(false);
                  }
                }}
                aria-label="Export auto-rigged 17-bone .glb"
                className="px-2 sm:px-2.5 py-1.5 rounded-lg bg-emerald-950/95 hover:bg-emerald-900 border border-emerald-700/80 text-[10px] sm:text-[11px] font-semibold text-emerald-200 flex items-center gap-1 sm:gap-1.5 transition min-h-[32px] sm:min-h-[34px] disabled:opacity-60 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {isExportingGlb ? 'Exporting...' : 'Export Rigged .glb'}
                </span>
                <span className="sm:hidden">
                  {isExportingGlb ? '...' : 'Export'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => resetCameraRef.current?.()}
              aria-label="Reset 3D camera angle"
              className="px-2 sm:px-2.5 py-1.5 rounded-lg bg-[#0D121B]/95 hover:bg-slate-800 border border-slate-800 text-[10px] sm:text-[11px] font-medium text-slate-300 flex items-center gap-1 sm:gap-1.5 transition min-h-[32px] sm:min-h-[34px] whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Reset View</span>
              <span className="sm:hidden">Reset</span>
            </button>
          </div>
        )}
      </div>

      {/* Bottom-left GLB character asset selector */}
      {!contextLost && (
        <div
          className="absolute bottom-12 left-2 right-2 sm:right-auto sm:left-3 flex sm:inline-flex items-center p-0.5 rounded-lg bg-[#0D121B]/95 border border-slate-800"
          role="group"
          aria-label="GLB character asset selector"
        >
          {GLB_CHARACTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSelectedModelId(opt.id)}
              aria-pressed={selectedModelId === opt.id}
              className={`flex-1 sm:flex-none px-1.5 sm:px-2.5 py-1 rounded-md text-[10px] sm:text-[11px] font-semibold transition whitespace-nowrap min-h-[28px] text-center ${
                selectedModelId === opt.id
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {/* Bottom-left Cyber-Muscle vs Game Mannequin vs 3D Wireframe Rig toggle */}
      {!contextLost && (
        <div
          className="absolute bottom-2.5 left-2 right-2 sm:right-auto sm:left-3 flex sm:inline-flex items-center p-0.5 rounded-lg bg-[#0D121B]/95 border border-slate-800"
          role="group"
          aria-label="3D character model mode"
        >
          <button
            type="button"
            data-testid="rig-mode-cyber-btn"
            onClick={() => setRigMode('cyber_muscle')}
            aria-pressed={rigMode === 'cyber_muscle'}
            className={`flex-1 sm:flex-none px-1.5 sm:px-2.5 py-1 rounded-md text-[9.5px] sm:text-[11px] font-semibold transition whitespace-nowrap min-h-[30px] text-center ${
              rigMode === 'cyber_muscle'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            Cyber-Muscle
          </button>
          <button
            type="button"
            data-testid="rig-mode-mannequin-btn"
            onClick={() => setRigMode('game_mannequin')}
            aria-pressed={rigMode === 'game_mannequin'}
            className={`flex-1 sm:flex-none px-1.5 sm:px-2.5 py-1 rounded-md text-[9.5px] sm:text-[11px] font-semibold transition whitespace-nowrap min-h-[30px] text-center ${
              rigMode === 'game_mannequin'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            Game Mannequin
          </button>
          <button
            type="button"
            data-testid="rig-mode-rig-btn"
            onClick={() => setRigMode('wireframe')}
            aria-pressed={rigMode === 'wireframe'}
            className={`flex-1 sm:flex-none px-1.5 sm:px-2.5 py-1 rounded-md text-[9.5px] sm:text-[11px] font-semibold transition whitespace-nowrap min-h-[30px] text-center ${
              rigMode === 'wireframe'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            3D Wireframe Rig
          </button>
        </div>
      )}
    </div>
  );
};
