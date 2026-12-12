import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, Sliders, X } from 'lucide-react';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { useBodyCalibration } from '../utils/bodyCalibrationStore';

interface BodyCalibrationModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const BodyCalibrationModal: React.FC<BodyCalibrationModalProps> = ({ isOpen, onClose }) => {
  const [calibration, setCalibration] = useBodyCalibration();
  const [heightCm, setHeightCm] = useState(calibration.heightCm);
  const [buildType, setBuildType] = useState(calibration.buildType);
  const [limbRatio, setLimbRatio] = useState(calibration.limbRatio);

  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const scanTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setHeightCm(calibration.heightCm);
    setBuildType(calibration.buildType);
    setLimbRatio(calibration.limbRatio);
  }, [calibration, isOpen]);

  const handleSave = () => {
    setCalibration({ heightCm, buildType, limbRatio });
    onClose();
  };

  const stopScanning = () => {
    if (scanTimerRef.current) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((t) => t.stop());
      videoRef.current.srcObject = null;
    }
    landmarkerRef.current?.close();
    landmarkerRef.current = null;
    setScanning(false);
    setScanStatus(null);
  };

  const startAutoScan = async () => {
    setScanning(true);
    setScanStatus('Initializing MediaPipe Pose Landmarker...');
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
      landmarkerRef.current = landmarker;

      setScanStatus('Requesting webcam access...');
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setScanStatus('Stand back so full body is visible. Analyzing proportions...');
      let framesAnalyzed = 0;

      scanTimerRef.current = window.setInterval(() => {
        if (!videoRef.current || !landmarkerRef.current) return;
        const video = videoRef.current;
        if (video.readyState < 2) return;

        const results = landmarkerRef.current.detectForVideo(video, performance.now());
        if (results && results.landmarks && results.landmarks.length > 0) {
          const lms = results.landmarks[0];
          const lShoulder = lms[11];
          const rShoulder = lms[12];
          const lHip = lms[23];
          const rHip = lms[24];
          const lKnee = lms[25];
          const rKnee = lms[26];

          if (lShoulder && rShoulder && lHip && rHip && lKnee && rKnee) {
            const shoulderY = (lShoulder.y + rShoulder.y) * 0.5;
            const hipY = (lHip.y + rHip.y) * 0.5;
            const kneeY = (lKnee.y + rKnee.y) * 0.5;

            const torsoLen = Math.abs(hipY - shoulderY);
            const legLen = Math.abs(kneeY - hipY);
            if (torsoLen > 0.05) {
              const ratio = Number((legLen / torsoLen).toFixed(2));
              setLimbRatio(Math.max(0.8, Math.min(1.2, ratio)));
              framesAnalyzed++;
              setScanStatus(`Analyzing frame ${framesAnalyzed}/10 (Detected ratio: ${ratio})`);

              if (framesAnalyzed >= 10) {
                stopScanning();
                setScanStatus('Auto-scan completed successfully!');
              }
            }
          }
        }
      }, 300);
    } catch (err) {
      setScanStatus(err instanceof Error ? err.message : 'Webcam or MediaPipe failed to initialize.');
      setScanning(false);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopScanning();
    }
    return () => {
      stopScanning();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Biometric Body Calibration"
      data-testid="body-calibration-modal"
    >
      <div className="w-full max-w-lg bg-[#121824] border border-slate-800 rounded-2xl p-6 space-y-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5 text-sky-400" aria-hidden="true" />
            <h2 className="text-lg font-bold text-slate-50">Biometric Body Calibration</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close calibration modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Height Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
              <label htmlFor="calibration-height-range">Standing Height</label>
              <span className="font-mono text-sky-400">{heightCm} cm</span>
            </div>
            <input
              id="calibration-height-range"
              type="range"
              min="140"
              max="210"
              value={heightCm}
              onChange={(e) => setHeightCm(Number(e.target.value))}
              className="w-full accent-sky-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-500 font-mono">
              <span>140 cm</span>
              <span>175 cm</span>
              <span>210 cm</span>
            </div>
          </div>

          {/* Build Type Buttons */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-slate-300">Build Type</span>
            <div className="grid grid-cols-3 gap-2">
              {(['slim', 'athletic', 'broad'] as const).map((bt) => (
                <button
                  key={bt}
                  type="button"
                  onClick={() => setBuildType(bt)}
                  aria-pressed={buildType === bt}
                  className={`py-2 px-3 rounded-xl border text-xs font-semibold capitalize transition ${
                    buildType === bt
                      ? 'bg-sky-500 border-sky-400 text-slate-950'
                      : 'bg-[#0D121B] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {bt}
                </button>
              ))}
            </div>
          </div>

          {/* Limb Ratio Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
              <span>Leg-to-Torso Ratio</span>
              <span className="font-mono text-sky-400">{limbRatio}x</span>
            </div>
            <input
              type="range"
              min="0.8"
              max="1.2"
              step="0.05"
              value={limbRatio}
              onChange={(e) => setLimbRatio(Number(e.target.value))}
              className="w-full accent-sky-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-500 font-mono">
              <span>0.8 (Shorter legs)</span>
              <span>1.0 (Balanced)</span>
              <span>1.2 (Long levers)</span>
            </div>
          </div>

          {/* Auto-Scan via Camera Section */}
          <div className="rounded-xl border border-slate-800 bg-[#0D121B] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-slate-200">Auto-Scan via Camera</div>
                <div className="text-[11px] text-slate-400">
                  Detect shoulder and limb proportions automatically via MediaPipe AI
                </div>
              </div>
              {!scanning ? (
                <button
                  type="button"
                  onClick={() => void startAutoScan()}
                  className="px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  <Camera className="w-4 h-4" />
                  <span>Start Scan</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopScanning}
                  className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition"
                >
                  Stop Scan
                </button>
              )}
            </div>

            {scanning && (
              <div className="space-y-2 pt-2">
                <div className="relative w-full h-40 bg-slate-950 rounded-lg overflow-hidden flex items-center justify-center border border-slate-800">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="w-full h-full object-cover transform -scale-x-100"
                  />
                  <div className="absolute inset-0 border-2 border-dashed border-sky-400/60 rounded-lg pointer-events-none flex items-center justify-center">
                    <span className="text-[11px] font-mono bg-slate-950/80 px-2 py-1 rounded text-sky-300">
                      Align Full Body in Frame
                    </span>
                  </div>
                </div>
                {scanStatus && (
                  <p className="text-xs font-mono text-sky-300 text-center">{scanStatus}</p>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-300 hover:bg-slate-800 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            data-testid="apply-calibration-btn"
            className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Check className="w-4 h-4" />
            <span>Apply Calibration</span>
          </button>
        </div>
      </div>
    </div>
  );
};
