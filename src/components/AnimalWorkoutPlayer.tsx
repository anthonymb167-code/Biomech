import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Square,
} from 'lucide-react';
import {
  ANIMAL_GROUP_LABELS,
  COOLDOWN_DECOMPRESSION_STEPS,
  CircuitStep,
  DailyWorkoutCircuit,
  EquipmentMode,
  FeedbackRating,
  TrainingMode,
  WARMUP_PREP_STEPS,
  formatDuration,
} from '../engine/biomechanics';
import { audioCue } from '../utils/audioCue';
import {
  getBigCatMaxJawAngle,
  getRepCycleState,
  isBigCatMovement,
} from '../engine/pose3d';
import { PostureViewer3D } from './PostureViewer3D';
import { ArCameraCoachModal } from './ArCameraCoachModal';

interface ProgressionDelta {
  movementId: string;
  name: string;
  previousWorkSeconds: number;
  workSeconds: number;
  previousPhase: string;
  phase: string;
  cleanSessionsCompleted: number;
  feedback: FeedbackRating;
}

interface AnimalWorkoutPlayerProps {
  userId: string;
  audioEnabled: boolean;
  equipmentMode: EquipmentMode;
  onEquipmentModeChange: (mode: EquipmentMode) => void;
  autoStart?: boolean;
  catalogVersion: number;
  onAdaptationSaved: () => void;
}

const FEEDBACK_OPTIONS: Array<{ value: FeedbackRating; label: string; hint: string }> = [
  { value: 'easy', label: 'Easy', hint: 'Counts toward duration step-up' },
  { value: 'solid', label: 'Solid', hint: 'Maintains clean streak' },
  { value: 'fatigued', label: 'Fatigued', hint: 'Holds duration steady' },
  { value: 'joint_strain', label: 'Joint Strain', hint: 'Scales back -10s for recovery' },
];

type PlayerPhase = 'WARMUP' | 'WORK' | 'REST' | 'COOLDOWN';

export const AnimalWorkoutPlayer: React.FC<AnimalWorkoutPlayerProps> = ({
  userId,
  audioEnabled,
  equipmentMode,
  onEquipmentModeChange,
  autoStart = false,
  catalogVersion,
  onAdaptationSaved,
}) => {
  // Setup & Safety Gate State
  const [mode, setMode] = useState<TrainingMode>('PlanB_Adapted');
  const [rounds, setRounds] = useState<number>(3);
  const [warningAccepted, setWarningAccepted] = useState<boolean>(false);
  const [safetyWarning, setSafetyWarning] = useState<string | null>(null);
  const [includeWarmUp, setIncludeWarmUp] = useState<boolean>(false);
  const [includeCoolDown, setIncludeCoolDown] = useState<boolean>(false);

  // Preview Circuit State (shown before starting)
  const [previewCircuit, setPreviewCircuit] = useState<DailyWorkoutCircuit | null>(null);
  const [previewLoading, setPreviewLoading] = useState<boolean>(true);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Active Workout Session State
  const [activeCircuit, setActiveCircuit] = useState<DailyWorkoutCircuit | null>(null);
  const [currentStepIdx, setCurrentStepIdx] = useState<number>(0);
  const [prepStepIdx, setPrepStepIdx] = useState<number>(0);
  const [phaseType, setPhaseType] = useState<PlayerPhase>('WORK');
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isCompleted, setIsCompleted] = useState<boolean>(false);
  const [autoStartedOnce, setAutoStartedOnce] = useState<boolean>(false);
  const [workEpochMs, setWorkEpochMs] = useState<number>(() => Date.now());
  const [repTickMs, setRepTickMs] = useState<number>(() => Date.now());

  // Post-Workout Feedback State
  const [feedbackMap, setFeedbackMap] = useState<Record<string, FeedbackRating>>({});
  const [submittingFeedback, setSubmittingFeedback] = useState<boolean>(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [adaptationSummary, setAdaptationSummary] = useState<string | null>(null);
  const [adaptationDeltas, setAdaptationDeltas] = useState<ProgressionDelta[]>([]);
  const [isArCoachOpen, setIsArCoachOpen] = useState<boolean>(false);

  const fetchCircuitPreview = useCallback(async () => {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const res = await fetch(
        `/api/workout/generate?userId=${encodeURIComponent(
          userId
        )}&mode=${mode}&rounds=${rounds}&equipmentMode=${equipmentMode}`
      );
      if (!res.ok) throw new Error('Unable to load workout preview.');
      const data = await res.json();
      setSafetyWarning(data.safetyWarning || null);
      setPreviewCircuit(data.circuit || null);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Could not fetch circuit.');
    } finally {
      setPreviewLoading(false);
    }
  }, [userId, mode, rounds, equipmentMode, catalogVersion]);

  useEffect(() => {
    void fetchCircuitPreview();
  }, [fetchCircuitPreview]);

  const beginSessionFromCircuit = useCallback(
    (circuit: DailyWorkoutCircuit) => {
      if (!circuit.steps.length) return;
      setActiveCircuit(circuit);
      setCurrentStepIdx(0);
      setPrepStepIdx(0);
      if (includeWarmUp) {
        setPhaseType('WARMUP');
        setSecondsLeft(WARMUP_PREP_STEPS[0].durationSeconds);
      } else {
        setPhaseType('WORK');
        setSecondsLeft(circuit.steps[0].workSeconds);
      }
      setIsCompleted(false);
      setIsRunning(true);
      setAdaptationSummary(null);
      setAdaptationDeltas([]);
      setFeedbackError(null);

      const initialRatings: Record<string, FeedbackRating> = {};
      circuit.steps.forEach((step) => {
        initialRatings[step.movementId] = 'solid';
      });
      setFeedbackMap(initialRatings);
    },
    [includeWarmUp]
  );

  useEffect(() => {
    if (autoStart && !autoStartedOnce && previewCircuit && !activeCircuit) {
      setAutoStartedOnce(true);
      beginSessionFromCircuit(previewCircuit);
    }
  }, [autoStart, autoStartedOnce, previewCircuit, activeCircuit, beginSessionFromCircuit]);

  const handleStartSession = () => {
    if (!previewCircuit || (mode === 'PlanA_Strict' && !warningAccepted)) return;
    audioCue.play('work_start', audioEnabled);
    beginSessionFromCircuit(previewCircuit);
  };

  // Interval Countdown Timer (Warm-Up -> Circuit Work/Rest -> Cool-Down)
  useEffect(() => {
    if (!isRunning || !activeCircuit || isCompleted) return;

    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev === 4 || prev === 3 || prev === 2) {
          audioCue.play('tick', audioEnabled);
        }

        if (prev > 1) return prev - 1;

        if (phaseType === 'WARMUP') {
          if (prepStepIdx + 1 < WARMUP_PREP_STEPS.length) {
            const nextPrep = prepStepIdx + 1;
            setPrepStepIdx(nextPrep);
            audioCue.play('work_start', audioEnabled);
            return WARMUP_PREP_STEPS[nextPrep].durationSeconds;
          }
          setPhaseType('WORK');
          setCurrentStepIdx(0);
          audioCue.play('work_start', audioEnabled);
          return activeCircuit.steps[0].workSeconds;
        }

        const currentStep = activeCircuit.steps[currentStepIdx];
        if (phaseType === 'WORK') {
          setPhaseType('REST');
          audioCue.play('rest_start', audioEnabled);
          return currentStep.restSeconds;
        }

        if (phaseType === 'REST') {
          if (currentStepIdx + 1 < activeCircuit.steps.length) {
            const nextIdx = currentStepIdx + 1;
            setCurrentStepIdx(nextIdx);
            setPhaseType('WORK');
            audioCue.play('work_start', audioEnabled);
            return activeCircuit.steps[nextIdx].workSeconds;
          }
          if (includeCoolDown) {
            setPhaseType('COOLDOWN');
            setPrepStepIdx(0);
            audioCue.play('rest_start', audioEnabled);
            return COOLDOWN_DECOMPRESSION_STEPS[0].durationSeconds;
          }
          setIsRunning(false);
          setIsCompleted(true);
          audioCue.play('complete', audioEnabled);
          return 0;
        }

        // COOLDOWN phase transition
        if (prepStepIdx + 1 < COOLDOWN_DECOMPRESSION_STEPS.length) {
          const nextCool = prepStepIdx + 1;
          setPrepStepIdx(nextCool);
          audioCue.play('rest_start', audioEnabled);
          return COOLDOWN_DECOMPRESSION_STEPS[nextCool].durationSeconds;
        }

        setIsRunning(false);
        setIsCompleted(true);
        audioCue.play('complete', audioEnabled);
        return 0;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [
    isRunning,
    activeCircuit,
    currentStepIdx,
    prepStepIdx,
    phaseType,
    isCompleted,
    includeCoolDown,
    audioEnabled,
  ]);

  // Sync live breathing cue with the 3D rep animation clock
  useEffect(() => {
    if (!activeCircuit || isCompleted || !isRunning || phaseType === 'REST') return;
    const now = Date.now();
    setWorkEpochMs(now);
    setRepTickMs(now);
    const id = window.setInterval(() => {
      setRepTickMs(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, [activeCircuit, currentStepIdx, prepStepIdx, phaseType, isRunning, isCompleted]);

  const handleSkipWarmUp = () => {
    if (!activeCircuit) return;
    setPhaseType('WORK');
    setCurrentStepIdx(0);
    setSecondsLeft(activeCircuit.steps[0].workSeconds);
    audioCue.play('work_start', audioEnabled);
  };

  const handleSkipCoolDown = () => {
    setIsRunning(false);
    setIsCompleted(true);
    audioCue.play('complete', audioEnabled);
  };

  const handleSkipStep = () => {
    if (!activeCircuit) return;

    if (phaseType === 'WARMUP') {
      if (prepStepIdx + 1 < WARMUP_PREP_STEPS.length) {
        const nextPrep = prepStepIdx + 1;
        setPrepStepIdx(nextPrep);
        setSecondsLeft(WARMUP_PREP_STEPS[nextPrep].durationSeconds);
        audioCue.play('work_start', audioEnabled);
      } else {
        handleSkipWarmUp();
      }
      return;
    }

    if (phaseType === 'COOLDOWN') {
      if (prepStepIdx + 1 < COOLDOWN_DECOMPRESSION_STEPS.length) {
        const nextCool = prepStepIdx + 1;
        setPrepStepIdx(nextCool);
        setSecondsLeft(COOLDOWN_DECOMPRESSION_STEPS[nextCool].durationSeconds);
        audioCue.play('rest_start', audioEnabled);
      } else {
        handleSkipCoolDown();
      }
      return;
    }

    const currentStep = activeCircuit.steps[currentStepIdx];
    if (phaseType === 'WORK') {
      setPhaseType('REST');
      setSecondsLeft(currentStep.restSeconds);
      audioCue.play('rest_start', audioEnabled);
      return;
    }
    if (currentStepIdx + 1 < activeCircuit.steps.length) {
      const nextIdx = currentStepIdx + 1;
      setCurrentStepIdx(nextIdx);
      setPhaseType('WORK');
      setSecondsLeft(activeCircuit.steps[nextIdx].workSeconds);
      audioCue.play('work_start', audioEnabled);
    } else if (includeCoolDown) {
      setPhaseType('COOLDOWN');
      setPrepStepIdx(0);
      setSecondsLeft(COOLDOWN_DECOMPRESSION_STEPS[0].durationSeconds);
      audioCue.play('rest_start', audioEnabled);
    } else {
      setIsRunning(false);
      setIsCompleted(true);
      audioCue.play('complete', audioEnabled);
    }
  };

  const handleJointStrainStop = () => {
    if (!activeCircuit) return;
    const currentStep = activeCircuit.steps[currentStepIdx];
    setIsRunning(false);
    audioCue.play('rest_start', audioEnabled);
    setFeedbackMap((prev) => ({
      ...prev,
      [currentStep.movementId]: 'joint_strain',
    }));
    setIsCompleted(true);
  };

  const handleSubmitFeedback = async () => {
    if (!activeCircuit) return;
    setSubmittingFeedback(true);
    setFeedbackError(null);
    try {
      const results = Object.entries(feedbackMap).map(([movementId, feedback]) => ({
        movementId,
        feedback,
      }));
      const res = await fetch('/api/workout/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          mode: activeCircuit.mode,
          roundsCompleted: activeCircuit.rounds,
          totalDurationSeconds: activeCircuit.totalEstimatedSeconds,
          results,
        }),
      });
      if (!res.ok) throw new Error('Failed to save adaptation feedback.');
      const data = await res.json();
      setAdaptationDeltas(data.updatedProgressions || []);
      setAdaptationSummary(
        data.jointDiscomfortFlagged
          ? 'Session logged. Affected postures were scaled back by 10s with added rest for tendon recovery.'
          : 'Session logged. Clean streaks and adaptive interval durations have been updated.'
      );
      onAdaptationSaved();
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const uniqueCompletedMovements = useMemo(() => {
    if (!activeCircuit) return [] as CircuitStep[];
    return Array.from(
      new Map(activeCircuit.steps.map((step) => [step.movementId, step])).values()
    );
  }, [activeCircuit]);

  // --- VIEW 1: SETUP & BALANCED CIRCUIT PREVIEW ---
  if (!activeCircuit) {
    const startDisabled =
      previewLoading || !previewCircuit || (mode === 'PlanA_Strict' && !warningAccepted);

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Protocol Configuration */}
        <section
          aria-labelledby="protocol-config-heading"
          className="lg:col-span-5 bg-[#121824] border border-slate-800/90 rounded-2xl p-6 space-y-6"
        >
          <div>
            <h1
              id="protocol-config-heading"
              className="text-2xl font-bold tracking-tight text-slate-50 text-balance"
            >
              Adaptive Circuit Studio
            </h1>
            <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
              Sequences high-tension quadrupedal holds directly into unloaded primate and megafauna
              recovery postures to protect human wrists.
            </p>
          </div>

          {/* Protocol Selector */}
          <div className="space-y-2.5">
            <span className="block text-xs font-semibold text-slate-300">
              Training Protocol
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMode('PlanB_Adapted')}
                aria-pressed={mode === 'PlanB_Adapted'}
                className={`p-3.5 rounded-xl border text-left transition min-h-[44px] ${
                  mode === 'PlanB_Adapted'
                    ? 'bg-emerald-950/35 border-emerald-500/70 text-emerald-50'
                    : 'bg-[#0D121B] border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold whitespace-nowrap">Plan B: Adapted</span>
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Neutral-wrist parallettes &amp; joint-friendly regressions.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('PlanA_Strict');
                  setWarningAccepted(false);
                  setIncludeWarmUp(true);
                }}
                aria-pressed={mode === 'PlanA_Strict'}
                className={`p-3.5 rounded-xl border text-left transition min-h-[44px] ${
                  mode === 'PlanA_Strict'
                    ? 'bg-rose-950/35 border-rose-500/70 text-rose-50'
                    : 'bg-[#0D121B] border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold whitespace-nowrap">Plan A: Strict</span>
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Unmodified floor holds. Capped durations &amp; extra rest.
                </p>
              </button>
            </div>
          </div>

          {/* Equipment Mode Toggle */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-300">
              Equipment Mode (Locked Animal Frame)
            </span>
            <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Equipment mode">
              <button
                type="button"
                onClick={() => onEquipmentModeChange('Bodyweight')}
                aria-pressed={equipmentMode === 'Bodyweight'}
                data-testid="equipment-bodyweight-btn"
                className={`py-2.5 px-3 rounded-xl border text-xs font-semibold transition min-h-[44px] whitespace-nowrap ${
                  equipmentMode === 'Bodyweight'
                    ? 'bg-sky-500 border-sky-400 text-slate-950'
                    : 'bg-[#0D121B] border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                Bodyweight Only
              </button>
              <button
                type="button"
                onClick={() => onEquipmentModeChange('GymWeights')}
                aria-pressed={equipmentMode === 'GymWeights'}
                data-testid="equipment-gym-btn"
                className={`py-2.5 px-3 rounded-xl border text-xs font-semibold transition min-h-[44px] whitespace-nowrap ${
                  equipmentMode === 'GymWeights'
                    ? 'bg-amber-400 border-amber-300 text-slate-950'
                    : 'bg-[#0D121B] border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                Gym Weights / Bar
              </button>
            </div>
          </div>

          {/* Mandatory Plan A Safety Gate */}
          {mode === 'PlanA_Strict' && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/20 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" aria-hidden="true" />
                <p className="text-xs text-rose-100 leading-relaxed">
                  {safetyWarning ||
                    'Strict quadrupedal stances place heavy compressive force on human wrists, fingers, and shoulders. Stop immediately if you feel sharp pain, numbness, tingling, or joint weakness.'}
                </p>
              </div>
              <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer min-h-[44px]">
                <input
                  type="checkbox"
                  checked={warningAccepted}
                  onChange={(e) => setWarningAccepted(e.target.checked)}
                  className="w-4 h-4 accent-rose-500 rounded"
                />
                <span>I understand the wrist load notice and will stop if any joint discomfort occurs</span>
              </label>
            </div>
          )}

          {/* Rounds Selector */}
          <div className="flex items-center justify-between gap-3 bg-[#0D121B] rounded-xl px-4 py-3">
            <div>
              <div className="text-sm font-semibold text-slate-200">Circuit Rounds</div>
              <div className="text-xs text-slate-400">4 rotating animal groups per round</div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Decrease rounds"
                onClick={() => setRounds((r) => Math.max(1, r - 1))}
                className="w-11 h-11 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-base transition flex items-center justify-center"
              >
                -
              </button>
              <span
                className="w-6 text-center font-mono tabular-nums text-base font-bold text-slate-100"
                data-testid="rounds-value"
              >
                {rounds}
              </span>
              <button
                type="button"
                aria-label="Increase rounds"
                onClick={() => setRounds((r) => Math.min(6, r + 1))}
                className="w-11 h-11 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-base transition flex items-center justify-center"
              >
                +
              </button>
            </div>
          </div>

          {/* Light Joint Warm-Up & Decompression Cool-Down Toggles */}
          <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
            <label className="flex items-center justify-between gap-3 bg-[#0D121B] rounded-xl px-4 py-3 cursor-pointer min-h-[48px]">
              <div>
                <div className="text-xs font-semibold text-slate-200">
                  Include 3-Min Joint Warm-Up
                </div>
                <div className="text-[11px] text-slate-400">
                  Wrist circles, spinal waves &amp; scapular shrugs (3 × 60s)
                </div>
              </div>
              <input
                type="checkbox"
                data-testid="warmup-toggle"
                checked={includeWarmUp}
                onChange={(e) => setIncludeWarmUp(e.target.checked)}
                className="w-4 h-4 accent-sky-500 rounded shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-3 bg-[#0D121B] rounded-xl px-4 py-3 cursor-pointer min-h-[48px]">
              <div>
                <div className="text-xs font-semibold text-slate-200">
                  Include 2-Min Cool-Down
                </div>
                <div className="text-[11px] text-slate-400">
                  Thoracic spinal twist &amp; hip-flexor decompression (2 × 60s)
                </div>
              </div>
              <input
                type="checkbox"
                data-testid="cooldown-toggle"
                checked={includeCoolDown}
                onChange={(e) => setIncludeCoolDown(e.target.checked)}
                className="w-4 h-4 accent-emerald-500 rounded shrink-0"
              />
            </label>
          </div>

          {/* Primary Action */}
          <button
            type="button"
            disabled={startDisabled}
            onClick={handleStartSession}
            className="w-full py-3.5 px-5 rounded-xl font-semibold text-sm bg-sky-500 hover:bg-sky-400 text-slate-950 disabled:opacity-40 disabled:cursor-not-allowed transition min-h-[48px] flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            <span>Generate &amp; Start Session</span>
          </button>
        </section>

        {/* Right Column: Live Circuit Preview */}
        <section
          aria-labelledby="circuit-preview-heading"
          className="lg:col-span-7 bg-[#121824] border border-slate-800/90 rounded-2xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-800/80 pb-4">
            <div>
              <h2 id="circuit-preview-heading" className="text-lg font-bold text-slate-50">
                Balanced Circuit Sequence
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {equipmentMode === 'GymWeights' ? 'Gym Weights / Bar' : 'Bodyweight Only'} · Big Cats · Great Apes · Reptiles &amp; Avian · Megafauna
              </p>
            </div>

            {previewCircuit && (
              <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-xs text-slate-300">
                <span>
                  Total{' '}
                  <strong className="text-slate-50">
                    {formatDuration(
                      previewCircuit.totalEstimatedSeconds +
                        (includeWarmUp ? 180 : 0) +
                        (includeCoolDown ? 120 : 0)
                    )}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">/</span>
                <span>
                  Work <strong className="text-rose-400">{formatDuration(previewCircuit.totalWorkSeconds)}</strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">/</span>
                <span>
                  Recovery <strong className="text-emerald-400">{formatDuration(previewCircuit.totalRestSeconds)}</strong>
                </span>
              </div>
            )}
          </div>

          {previewLoading && (
            <div className="py-12 text-center text-sm text-slate-400">
              Sequencing balanced biomechanics circuit...
            </div>
          )}

          {previewError && (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-rose-400">{previewError}</p>
              <button
                type="button"
                onClick={() => void fetchCircuitPreview()}
                className="px-4 py-2 rounded-lg bg-slate-800 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                Retry
              </button>
            </div>
          )}

          {!previewLoading && !previewError && previewCircuit && (
            <div className="space-y-3">
              {includeWarmUp && (
                <div
                  className="rounded-xl bg-[#0D121B] border border-sky-500/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  data-testid="warmup-preview-banner"
                >
                  <span className="font-semibold text-sky-300">
                    Pre-Circuit Warm-Up (3m 00s)
                  </span>
                  <span className="text-slate-400">
                    Wrist Circles · Spinal Waves · Scapular Shrugs
                  </span>
                </div>
              )}

              <ol className="divide-y divide-slate-800/70 max-h-[540px] overflow-y-auto pr-1" data-testid="circuit-preview-list">
                {previewCircuit.steps.map((step, idx) => (
                  <li
                    key={`${step.round}-${step.movementId}-${idx}`}
                    className="flex items-center gap-3.5 py-3 first:pt-1 last:pb-1"
                  >
                    <PostureViewer3D
                      movementId={step.movementId}
                      group={step.group}
                      wristLoadScore={step.wristLoadScore}
                      customJoints={step.customJoints}
                      phase="work"
                      compact
                      label={step.name}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-0.5 sm:gap-2">
                        <span className="text-sm font-semibold text-slate-100 line-clamp-2 leading-snug">
                          {step.name}
                        </span>
                        <span className="font-mono tabular-nums text-xs text-slate-300 whitespace-nowrap shrink-0 sm:pt-0.5">
                          {step.workSeconds}s work · {step.restSeconds}s rest
                        </span>
                      </div>
                      <div
                        className="text-xs font-medium text-sky-300/90 mt-0.5 line-clamp-1"
                        data-testid="queue-gym-equivalent"
                      >
                        Gym: {step.gymEquivalent}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-0.5">
                        <span>Round {step.round}</span>
                        <span aria-hidden="true">·</span>
                        <span>{ANIMAL_GROUP_LABELS[step.group]}</span>
                        <span aria-hidden="true">·</span>
                        <span className={step.wristSafetyFlag ? 'text-rose-400 font-medium' : 'text-emerald-400 font-medium'}>
                          {step.wristSafetyFlag
                            ? `Wrist Load ${step.wristLoadScore}/5`
                            : `Wrists Unloaded (${step.wristLoadScore}/5)`}
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>

              {includeCoolDown && (
                <div
                  className="rounded-xl bg-[#0D121B] border border-emerald-500/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  data-testid="cooldown-preview-banner"
                >
                  <span className="font-semibold text-emerald-300">
                    Post-Circuit Cool-Down (2m 00s)
                  </span>
                  <span className="text-slate-400">
                    Thoracic Spinal Twist · Hip-Flexor Decompression
                  </span>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    );
  }

  // --- VIEW 2: POST-WORKOUT BIOLOGICAL ADAPTATION FEEDBACK ---
  if (isCompleted) {
    return (
      <section
        aria-labelledby="feedback-heading"
        className="max-w-4xl mx-auto bg-[#121824] border border-slate-800/90 rounded-2xl p-6 space-y-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 id="feedback-heading" className="text-2xl font-bold text-slate-50">
              Session Complete — Biological Feedback
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Rate how each posture felt so the tendon-safe adaptation engine can tune your next intervals.
            </p>
          </div>
          <div className="font-mono tabular-nums text-xs text-slate-300">
            {activeCircuit.rounds} rounds · {formatDuration(activeCircuit.totalEstimatedSeconds)} planned
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {uniqueCompletedMovements.map((mov) => (
            <div
              key={mov.movementId}
              className="p-4 rounded-xl bg-[#0D121B] border border-slate-800 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-100">{mov.name}</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {ANIMAL_GROUP_LABELS[mov.group]} · {mov.workSeconds}s hold
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {FEEDBACK_OPTIONS.map((opt) => {
                  const selected = feedbackMap[mov.movementId] === opt.value;
                  const isStrain = opt.value === 'joint_strain';
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        setFeedbackMap((prev) => ({ ...prev, [mov.movementId]: opt.value }))
                      }
                      aria-pressed={selected}
                      title={opt.hint}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold border transition min-h-[44px] whitespace-nowrap ${
                        selected
                          ? isStrain
                            ? 'bg-rose-600 border-rose-400 text-white'
                            : 'bg-sky-500 border-sky-400 text-slate-950'
                          : 'bg-[#121824] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {feedbackError && (
          <div className="p-3.5 rounded-xl bg-rose-950/30 border border-rose-500/40 text-xs text-rose-200">
            {feedbackError}
          </div>
        )}

        {adaptationSummary && (
          <div className="p-4 rounded-xl bg-emerald-950/25 border border-emerald-500/40 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{adaptationSummary}</span>
            </div>
            {adaptationDeltas.length > 0 && (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-300 font-mono tabular-nums">
                {adaptationDeltas.map((delta) => (
                  <li key={delta.movementId} className="bg-[#0D121B] px-3 py-2 rounded-lg border border-slate-800">
                    {delta.name}: {delta.previousWorkSeconds}s → {delta.workSeconds}s ({delta.phase})
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => setActiveCircuit(null)}
            className="px-5 py-3 rounded-xl font-semibold text-sm bg-slate-800 hover:bg-slate-700 text-slate-200 transition min-h-[44px]"
          >
            Back to Setup
          </button>
          <button
            type="button"
            disabled={submittingFeedback || Boolean(adaptationSummary)}
            onClick={() => void handleSubmitFeedback()}
            className="px-6 py-3 rounded-xl font-semibold text-sm bg-sky-500 hover:bg-sky-400 text-slate-950 disabled:opacity-50 transition min-h-[44px]"
          >
            {submittingFeedback
              ? 'Saving Progress...'
              : adaptationSummary
              ? 'Progress Saved'
              : 'Save Adaptation Progress'}
          </button>
        </div>
      </section>
    );
  }

  // --- VIEW 3: ACTIVE LIVE INTERVAL PLAYER (WARM-UP / WORK / REST / COOL-DOWN) ---
  if (phaseType === 'WARMUP' || phaseType === 'COOLDOWN') {
    const isWarmUp = phaseType === 'WARMUP';
    const prepList = isWarmUp ? WARMUP_PREP_STEPS : COOLDOWN_DECOMPRESSION_STEPS;
    const prepStep = prepList[prepStepIdx] || prepList[0];
    const nextPrep = prepList[prepStepIdx + 1] || null;
    const progressPct = Math.max(
      0,
      Math.min(100, Math.round(((prepStep.durationSeconds - secondsLeft) / prepStep.durationSeconds) * 100))
    );

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch" data-testid="active-workout-player">
        <section className="lg:col-span-7 bg-[#121824] border border-slate-800/90 rounded-2xl p-6 flex flex-col justify-between space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono tabular-nums">
            <span>{prepStep.subtitle}</span>
            <span>
              {isWarmUp ? 'Joint & Tendon Prep' : 'Post-Circuit Decompression'}
            </span>
          </div>

          <div className="h-64 sm:h-80 w-full">
            <PostureViewer3D
              movementId={prepStep.movementId}
              group={prepStep.group}
              wristLoadScore={1}
              phase={isWarmUp ? 'work' : 'rest'}
              animate={isRunning && isWarmUp}
              animationEpochMs={workEpochMs}
              label={prepStep.name}
            />
          </div>

          <div
            className={`rounded-xl border px-4 py-3 ${
              isWarmUp
                ? 'bg-sky-950/25 border-sky-500/40'
                : 'bg-emerald-950/25 border-emerald-500/40'
            }`}
          >
            <span
              data-testid="live-breathing-cue"
              className={`font-mono text-xs sm:text-sm font-bold ${
                isWarmUp ? 'text-sky-300' : 'text-emerald-300'
              }`}
            >
              {isWarmUp
                ? 'PREP: Smooth Nasal Breathing · Controlled Range'
                : 'COOL-DOWN: Slow Exhale Unwind'}
            </span>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-400">
              {prepStep.focusMuscles}
            </div>
            <h1 className="text-2xl font-bold text-slate-50">{prepStep.name}</h1>
            <p className="text-sm text-slate-300 leading-relaxed bg-[#0D121B] border border-slate-800 rounded-xl p-4">
              {prepStep.activeCue}
            </p>
          </div>
        </section>

        <section className="lg:col-span-5 bg-[#121824] border border-slate-800/90 rounded-2xl p-6 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span
                className={`text-sm font-bold tracking-tight ${
                  isWarmUp ? 'text-sky-400' : 'text-emerald-400'
                }`}
                data-testid="interval-phase-label"
              >
                {isWarmUp ? 'Warm-Up Prep' : 'Cool-Down Decompression'}
              </span>
              <span className="font-mono tabular-nums text-xs text-slate-400">
                Wrists Unloaded
              </span>
            </div>

            <div
              className={`text-6xl sm:text-7xl font-extrabold font-mono tabular-nums tracking-tight ${
                isWarmUp ? 'text-sky-400' : 'text-emerald-400'
              }`}
              data-testid="interval-countdown"
            >
              {secondsLeft}s
            </div>

            <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  isWarmUp ? 'bg-sky-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="bg-[#0D121B] border border-slate-800 rounded-xl p-4 space-y-1.5">
            <div className="text-xs font-semibold text-slate-400">Up Next</div>
            {nextPrep ? (
              <div className="text-sm font-medium text-slate-200">
                {nextPrep.name} ({nextPrep.durationSeconds}s)
              </div>
            ) : isWarmUp ? (
              <div className="text-sm font-medium text-rose-300">
                Round 1 · {activeCircuit.steps[0].name} ({activeCircuit.steps[0].workSeconds}s)
              </div>
            ) : (
              <div className="text-sm font-medium text-sky-300">
                Session Complete — Biological Feedback Next
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setIsRunning((r) => !r)}
                className="py-3.5 px-4 rounded-xl font-semibold text-sm bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition min-h-[48px] flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {isRunning ? (
                  <>
                    <Pause className="w-4 h-4" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    <span>Resume</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleSkipStep}
                className="py-3.5 px-4 rounded-xl font-semibold text-sm bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition min-h-[48px] flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <SkipForward className="w-4 h-4" aria-hidden="true" />
                <span>Next Prep</span>
              </button>
            </div>

            {isWarmUp ? (
              <button
                type="button"
                data-testid="skip-warmup-btn"
                onClick={handleSkipWarmUp}
                className="w-full py-3.5 px-4 rounded-xl font-semibold text-sm bg-sky-500 hover:bg-sky-400 text-slate-950 transition min-h-[48px] flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <SkipForward className="w-4 h-4" aria-hidden="true" />
                <span>Skip Warm-Up (Start Round 1)</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="skip-cooldown-btn"
                onClick={handleSkipCoolDown}
                className="w-full py-3.5 px-4 rounded-xl font-semibold text-sm bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition min-h-[48px] flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <SkipForward className="w-4 h-4" aria-hidden="true" />
                <span>Skip Cool-Down (Finish)</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setIsRunning(false);
                setActiveCircuit(null);
              }}
              className="w-full py-2.5 px-4 rounded-xl font-medium text-xs text-slate-400 hover:text-slate-200 transition flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset &amp; Exit Circuit</span>
            </button>
          </div>
        </section>
      </div>
    );
  }

  // --- VIEW 4: ACTIVE CIRCUIT WORK / REST ---
  const currentStep = activeCircuit.steps[currentStepIdx];
  const nextStep = activeCircuit.steps[currentStepIdx + 1] || null;
  const isWorkPhase = phaseType === 'WORK';
  const totalPhaseDuration = isWorkPhase ? currentStep.workSeconds : currentStep.restSeconds;
  const progressPct = Math.max(
    0,
    Math.min(100, Math.round(((totalPhaseDuration - secondsLeft) / Math.max(1, totalPhaseDuration)) * 100))
  );
  const elapsedWorkSec =
    isWorkPhase && isRunning ? Math.max(0, (repTickMs - workEpochMs) / 1000) : 0;
  const repCycle = getRepCycleState(
    currentStep.movementId,
    currentStep.group,
    isWorkPhase ? 'work' : 'rest',
    elapsedWorkSec
  );
  const isBigCat = isBigCatMovement(currentStep.movementId, currentStep.group);
  const maxJawAngle = getBigCatMaxJawAngle(currentStep.movementId);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch" data-testid="active-workout-player">
      {/* Left/Main Visual Stage */}
      <section className="lg:col-span-7 bg-[#121824] border border-slate-800/90 rounded-2xl p-6 flex flex-col justify-between space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono tabular-nums">
          <span>
            Round {currentStep.round} of {activeCircuit.rounds} · Step {currentStepIdx + 1} /{' '}
            {activeCircuit.steps.length}
          </span>
          <span>
            {ANIMAL_GROUP_LABELS[currentStep.group]} ·{' '}
            {activeCircuit.mode === 'PlanA_Strict' ? 'Plan A Strict' : 'Plan B Adapted'} ·{' '}
            {activeCircuit.equipmentMode === 'GymWeights' ? 'Gym Weights / Bar' : 'Bodyweight Only'}
          </span>
        </div>

        <div className="h-64 sm:h-80 w-full">
          <PostureViewer3D
            movementId={currentStep.movementId}
            group={currentStep.group}
            wristLoadScore={currentStep.wristLoadScore}
            customJoints={currentStep.customJoints}
            phase={isWorkPhase ? 'work' : 'rest'}
            animate={isRunning && isWorkPhase}
            animationEpochMs={workEpochMs}
            label={currentStep.name}
          />
        </div>

        {/* Synced Breathing & Jaw Exertion Readout */}
        <div
          className={`rounded-xl border px-4 py-3 space-y-1 transition-colors ${
            !isWorkPhase
              ? 'bg-emerald-950/25 border-emerald-500/40'
              : !isRunning
              ? 'bg-[#0D121B] border-slate-800'
              : repCycle.isExhaling
              ? 'bg-rose-950/35 border-rose-500/50'
              : 'bg-sky-950/25 border-sky-500/40'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              data-testid="live-breathing-cue"
              className={`font-mono text-xs sm:text-sm font-bold tracking-wide ${
                !isWorkPhase
                  ? 'text-emerald-300'
                  : !isRunning
                  ? 'text-slate-300'
                  : repCycle.isExhaling
                  ? 'text-rose-300'
                  : 'text-sky-300'
              }`}
            >
              {!isWorkPhase
                ? 'RECOVERY: Nasal Breath'
                : !isRunning
                ? 'PAUSED: Maintain nasal breath'
                : repCycle.breathCue}
            </span>

            {isBigCat && maxJawAngle > 0 && (
              <span className="font-mono tabular-nums text-xs text-slate-300">
                {isWorkPhase && isRunning
                  ? `Jaw Gape ${Math.round(repCycle.jawAngleDeg)}° / ~${maxJawAngle}°`
                  : `Silent Roar Max ~${maxJawAngle}°`}
              </span>
            )}
          </div>

          {isBigCat && (
            <p className="text-xs text-slate-400" data-testid="tmj-safety-note">
              Keep jaw relaxed—never force the TMJ or hold breath.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-400">
            {currentStep.focusMuscles}
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-50">{currentStep.name}</h1>
            <p className="text-xs font-medium text-sky-300 mt-1" data-testid="player-gym-equivalent">
              Gym Equivalent: {currentStep.gymEquivalent}
            </p>
          </div>
          <p className="text-sm text-slate-300 leading-relaxed bg-[#0D121B] border border-slate-800 rounded-xl p-4">
            {isWorkPhase
              ? currentStep.activeCue
              : 'Shake out your hands gently, rotate your wrists through full circles, and keep breathing steadily through the nose.'}
          </p>
        </div>
      </section>

      {/* Right Control & Timer Column */}
      <section className="lg:col-span-5 bg-[#121824] border border-slate-800/90 rounded-2xl p-6 flex flex-col justify-between space-y-6">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span
              className={`text-sm font-bold tracking-tight ${
                isWorkPhase ? 'text-rose-400' : 'text-emerald-400'
              }`}
              data-testid="interval-phase-label"
            >
              {isWorkPhase ? 'Hold / Move (Active Load)' : 'Rest & Decompress'}
            </span>
            <span className="font-mono tabular-nums text-xs text-slate-400">
              {currentStep.wristSafetyFlag
                ? `Wrist Load ${currentStep.wristLoadScore}/5`
                : 'Wrists Unloaded'}
            </span>
          </div>

          <div
            className={`text-6xl sm:text-7xl font-extrabold font-mono tabular-nums tracking-tight ${
              isWorkPhase ? 'text-rose-400' : 'text-emerald-400'
            }`}
            data-testid="interval-countdown"
          >
            {secondsLeft}s
          </div>

          {/* Progress Bar */}
          <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                isWorkPhase ? 'bg-rose-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Next Up Preview */}
        <div className="bg-[#0D121B] border border-slate-800 rounded-xl p-4 space-y-1.5">
          <div className="text-xs font-semibold text-slate-400">Up Next</div>
          {isWorkPhase ? (
            <div className="text-sm font-medium text-emerald-300">
              Recovery &amp; Wrist Decompression ({currentStep.restSeconds}s)
            </div>
          ) : nextStep ? (
            <div className="text-sm font-medium text-slate-200">
              {nextStep.name} ({nextStep.workSeconds}s)
            </div>
          ) : includeCoolDown ? (
            <div className="text-sm font-medium text-emerald-300">
              2-Min Thoracic &amp; Hip Cool-Down Next
            </div>
          ) : (
            <div className="text-sm font-medium text-sky-300">
              Final Step — Session Complete Next
            </div>
          )}
        </div>

        {/* Action Controls */}
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setIsRunning((r) => !r)}
              className="py-3.5 px-4 rounded-xl font-semibold text-sm bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition min-h-[48px] flex items-center justify-center gap-2 whitespace-nowrap"
            >
              {isRunning ? (
                <>
                  <Pause className="w-4 h-4" aria-hidden="true" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>Resume</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSkipStep}
              className="py-3.5 px-4 rounded-xl font-semibold text-sm bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition min-h-[48px] flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <SkipForward className="w-4 h-4" aria-hidden="true" />
              <span>Skip Step</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsArCoachOpen(true)}
            className="w-full py-3.5 px-4 rounded-xl font-semibold text-sm bg-sky-600 hover:bg-sky-500 text-white transition min-h-[48px] flex items-center justify-center gap-2 whitespace-nowrap shadow-lg shadow-sky-950/40"
          >
            <Camera className="w-4 h-4" />
            <span>AR Coach Mode</span>
          </button>

          <button
            type="button"
            onClick={handleJointStrainStop}
            className="w-full py-3.5 px-4 rounded-xl font-semibold text-sm bg-rose-950/50 hover:bg-rose-900/60 text-rose-200 border border-rose-500/40 transition min-h-[48px] flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Square className="w-4 h-4 fill-current" aria-hidden="true" />
            <span>Stop (Feels Off)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsRunning(false);
              setActiveCircuit(null);
            }}
            className="w-full py-2.5 px-4 rounded-xl font-medium text-xs text-slate-400 hover:text-slate-200 transition flex items-center justify-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset &amp; Exit Circuit</span>
          </button>
        </div>
      </section>
      <ArCameraCoachModal
        isOpen={isArCoachOpen}
        onClose={() => setIsArCoachOpen(false)}
        currentStep={currentStep}
        phase={isWorkPhase ? 'work' : 'rest'}
      />
    </div>
  );
};
