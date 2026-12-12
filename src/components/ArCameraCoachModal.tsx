import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Camera, CheckCircle2, AlertTriangle, X } from 'lucide-react';
import { FilesetResolver, NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision';
import { CircuitStep } from '../engine/biomechanics';
import {
  computeAngleDeg,
  evaluatePostureAlignment,
} from '../engine/biomechAtlasBundle';
import { getAnimatedPose3D } from '../engine/pose3d';
import { createRiggedGlbCharacter, LoadedGlbCharacter } from '../utils/glbCharacter3d';
import { buildGlbCandidateUrls } from '../utils/glbAssetConfig';
import { createStudioEnvironmentAndLights, detectSoftwareGl } from '../utils/mannequin3d';
import { useBodyCalibration } from '../utils/bodyCalibrationStore';
import { useCharacterSkin } from '../utils/characterSkinStore';

interface ArCameraCoachModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentStep: CircuitStep;
  phase: 'work' | 'rest';
}

function pickBestSide(
  lms: NormalizedLandmark[]
): {
  shoulder: NormalizedLandmark | undefined;
  elbow: NormalizedLandmark | undefined;
  wrist: NormalizedLandmark | undefined;
  hip: NormalizedLandmark | undefined;
  knee: NormalizedLandmark | undefined;
  ankle: NormalizedLandmark | undefined;
} {
  const leftVis =
    (lms[11]?.visibility ?? 1) + (lms[23]?.visibility ?? 1) + (lms[25]?.visibility ?? 1);
  const rightVis =
    (lms[12]?.visibility ?? 1) + (lms[24]?.visibility ?? 1) + (lms[26]?.visibility ?? 1);

  if (rightVis > leftVis) {
    return {
      shoulder: lms[12],
      elbow: lms[14],
      wrist: lms[16],
      hip: lms[24],
      knee: lms[26],
      ankle: lms[28],
    };
  }
  return {
    shoulder: lms[11],
    elbow: lms[13],
    wrist: lms[15],
    hip: lms[23],
    knee: lms[25],
    ankle: lms[27],
  };
}

export const ArCameraCoachModal: React.FC<ArCameraCoachModalProps> = ({
  isOpen,
  onClose,
  currentStep,
  phase,
}) => {
  const [calibration] = useBodyCalibration();
  const [skinMode] = useCharacterSkin();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [coachingTip, setCoachingTip] = useState<string>('Aligning AR skeleton & posture...');
  const [isFormCorrect, setIsFormCorrect] = useState<boolean>(true);
  const [statusMessage, setStatusMessage] = useState<string>('Initializing AR Coach...');

  const currentStepRef = useRef(currentStep);
  const phaseRef = useRef(phase);
  const calibrationRef = useRef(calibration);
  const skinModeRef = useRef(skinMode);

  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const glbCharRef = useRef<LoadedGlbCharacter | null>(null);

  useEffect(() => {
    currentStepRef.current = currentStep;
    phaseRef.current = phase;
    calibrationRef.current = calibration;
    skinModeRef.current = skinMode;
  }, [currentStep, phase, calibration, skinMode]);

  useEffect(() => {
    if (!isOpen) {
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach((t) => t.stop());
        videoRef.current.srcObject = null;
      }
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
      glbCharRef.current?.dispose();
      glbCharRef.current = null;
      setCameraActive(false);
      return;
    }

    let disposed = false;
    let renderer: THREE.WebGLRenderer | null = null;
    let envCleanup: { dispose: () => void } | null = null;
    let resizeObserver: ResizeObserver | null = null;

    const initAr = async () => {
      setStatusMessage('Loading MediaPipe Pose Landmarker for AR...');
      try {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
        );
        const landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numPoses: 1,
        });
        if (disposed) {
          landmarker.close();
          return;
        }
        landmarkerRef.current = landmarker;

        setStatusMessage('Starting device camera...');
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera access is unavailable in this browser context.');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (disposed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        if (disposed) return;
        setCameraActive(true);

        const container = mountRef.current;
        if (!container) return;

        const isSoftwareGl = detectSoftwareGl();
        const width = Math.max(320, container.clientWidth || 800);
        const height = Math.max(240, container.clientHeight || 600);

        renderer = new THREE.WebGLRenderer({
          alpha: true,
          antialias: !isSoftwareGl,
          powerPreference: isSoftwareGl ? 'default' : 'high-performance',
        });
        renderer.setSize(width, height);
        renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        container.innerHTML = '';
        container.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        envCleanup = createStudioEnvironmentAndLights(scene, renderer, isSoftwareGl);

        const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 40);
        camera.position.set(0, 1.2, 3.2);
        camera.lookAt(0, 0.8, 0);

        resizeObserver = new ResizeObserver((entries) => {
          if (disposed || !renderer) return;
          const entry = entries[0];
          if (!entry) return;
          const w = Math.max(320, Math.floor(entry.contentRect.width));
          const h = Math.max(240, Math.floor(entry.contentRect.height));
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        });
        resizeObserver.observe(container);

        const glb = await createRiggedGlbCharacter(
          !isSoftwareGl,
          renderer.capabilities.getMaxAnisotropy(),
          buildGlbCandidateUrls()
        );
        if (disposed) {
          glb?.dispose();
          return;
        }

        if (glb) {
          glbCharRef.current = glb;
          const cal = calibrationRef.current;
          const buildFactor =
            cal.buildType === 'broad' ? 1.08 : cal.buildType === 'slim' ? 0.94 : 1.0;
          const scaleXz = (cal.heightCm / 175) * buildFactor;
          const scaleY = (cal.heightCm / 175) * cal.limbRatio;
          glb.root.scale.set(scaleXz, scaleY, scaleXz);
          glb.root.position.set(0.65, 0, 0);
          scene.add(glb.root);
        }

        let lastVideoTime = -1;
        let lastFeedbackMs = 0;
        let lastTip = '';
        let lastValid = true;

        const loop = () => {
          if (disposed || !renderer) return;
          animFrameRef.current = requestAnimationFrame(loop);

          const step = currentStepRef.current;
          const activePhase = phaseRef.current;
          const cal = calibrationRef.current;

          const video = videoRef.current;
          const activeLandmarker = landmarkerRef.current;
          if (
            video &&
            activeLandmarker &&
            video.readyState >= 2 &&
            video.currentTime !== lastVideoTime
          ) {
            lastVideoTime = video.currentTime;
            const nowMs = performance.now();
            const results = activeLandmarker.detectForVideo(video, nowMs);
            if (
              results &&
              results.landmarks &&
              results.landmarks.length > 0 &&
              nowMs - lastFeedbackMs >= 250
            ) {
              lastFeedbackMs = nowMs;
              const lms = results.landmarks[0];
              const side = pickBestSide(lms);
              const hipAngleDeg =
                side.shoulder && side.hip && side.knee
                  ? computeAngleDeg(
                      side.shoulder.x,
                      side.shoulder.y,
                      side.hip.x,
                      side.hip.y,
                      side.knee.x,
                      side.knee.y
                    )
                  : null;
              const kneeAngleDeg =
                side.hip && side.knee && side.ankle
                  ? computeAngleDeg(
                      side.hip.x,
                      side.hip.y,
                      side.knee.x,
                      side.knee.y,
                      side.ankle.x,
                      side.ankle.y
                    )
                  : null;
              const elbowAngleDeg =
                side.shoulder && side.elbow && side.wrist
                  ? computeAngleDeg(
                      side.shoulder.x,
                      side.shoulder.y,
                      side.elbow.x,
                      side.elbow.y,
                      side.wrist.x,
                      side.wrist.y
                    )
                  : null;

              const feedback = evaluatePostureAlignment(step.movementId, step.group, {
                hipAngleDeg,
                kneeAngleDeg,
                elbowAngleDeg,
                torsoSlopeY:
                  side.shoulder && side.hip ? Math.abs(side.hip.y - side.shoulder.y) : null,
              });

              if (feedback.isFormCorrect !== lastValid) {
                lastValid = feedback.isFormCorrect;
                setIsFormCorrect(feedback.isFormCorrect);
              }
              if (feedback.coachingTip !== lastTip) {
                lastTip = feedback.coachingTip;
                setCoachingTip(feedback.coachingTip);
              }
            }
          }

          if (glbCharRef.current) {
            const buildFactor =
              cal.buildType === 'broad' ? 1.08 : cal.buildType === 'slim' ? 0.94 : 1.0;
            const scaleXz = (cal.heightCm / 175) * buildFactor;
            const scaleY = (cal.heightCm / 175) * cal.limbRatio;
            glbCharRef.current.root.scale.set(scaleXz, scaleY, scaleXz);
            glbCharRef.current.setSkinMode(
              skinModeRef.current === 'game_mannequin' ? 'game_mannequin' : 'cyber_muscle'
            );

            const elapsed = Date.now() / 1000;
            const pose = getAnimatedPose3D(
              step.movementId,
              step.group,
              step.wristLoadScore,
              activePhase,
              elapsed,
              step.customJoints,
              activePhase === 'work'
            );
            glbCharRef.current.applyPose(
              pose,
              step.movementId,
              step.group,
              activePhase,
              elapsed
            );
          }

          renderer.render(scene, camera);
        };

        loop();
      } catch (err) {
        if (!disposed) {
          setStatusMessage(
            err instanceof Error ? err.message : 'AR Coach initialization failed.'
          );
        }
      }
    };

    void initAr();

    return () => {
      disposed = true;
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      resizeObserver?.disconnect();
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach((t) => t.stop());
        videoRef.current.srcObject = null;
      }
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
      glbCharRef.current?.dispose();
      glbCharRef.current = null;
      envCleanup?.dispose();
      renderer?.dispose();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/95"
      data-testid="ar-camera-coach-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Live AR Camera Coach"
    >
      <header className="min-h-14 bg-[#0B0F17] border-b border-slate-800 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <Camera className="w-5 h-5 text-sky-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-100 truncate">Live AR Camera Coach</h2>
            <p className="text-[11px] text-slate-400 truncate">
              {currentStep.name} ({currentStep.gymEquivalent})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div
            data-testid="ar-form-feedback"
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-2 ${
              isFormCorrect
                ? 'bg-emerald-950/50 border-emerald-500/70 text-emerald-300'
                : 'bg-amber-950/50 border-amber-500/70 text-amber-300'
            }`}
          >
            {isFormCorrect ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            )}
            <span>{coachingTip}</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close AR Coach"
            data-testid="close-ar-coach-btn"
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="relative flex-1 w-full overflow-hidden flex items-center justify-center bg-black">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="absolute inset-0 w-full h-full object-cover transform -scale-x-100 opacity-85"
        />
        <div
          ref={mountRef}
          className="absolute inset-0 w-full h-full pointer-events-none bg-transparent"
        />

        {cameraActive && (
          <div
            className={`pointer-events-none absolute inset-4 rounded-2xl border-2 transition-colors ${
              isFormCorrect ? 'border-emerald-500/70' : 'border-amber-500/70'
            }`}
          />
        )}

        {!cameraActive && (
          <div className="absolute inset-0 bg-slate-950/92 flex flex-col items-center justify-center p-6 text-center space-y-3">
            <div className="w-9 h-9 border-3 border-sky-400 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm font-mono text-sky-300 max-w-md" data-testid="ar-status-message">
              {statusMessage}
            </p>
          </div>
        )}

        <div className="absolute bottom-4 sm:bottom-6 left-4 sm:left-6 right-4 sm:right-6 pointer-events-none flex flex-col sm:flex-row items-center justify-between gap-3 bg-[#0B0F17]/92 border border-slate-800 rounded-2xl p-4">
          <div className="space-y-1 text-center sm:text-left">
            <div className="text-xs font-mono text-sky-400 uppercase tracking-wider">
              Biometric Calibration Active
            </div>
            <div className="text-xs text-slate-300">
              Height: {calibration.heightCm}cm · Build: {calibration.buildType} · Ratio:{' '}
              {calibration.limbRatio}x
            </div>
          </div>
          <div className="text-xs font-medium text-slate-300 text-center sm:text-right max-w-sm">
            Match the 1:1 height-scaled 3D character beside you. Emerald frame = joint angles
            locked; amber = adjust posture.
          </div>
        </div>
      </div>
    </div>
  );
};
