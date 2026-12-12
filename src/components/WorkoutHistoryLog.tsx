import React from 'react';
import {
  ANIMAL_GROUP_LABELS,
  MovementProgression,
  SessionLogEntry,
  formatDuration,
  getPhaseThreshold,
} from '../engine/biomechanics';

interface WorkoutHistoryLogProps {
  movements: MovementProgression[];
  sessionLogs: SessionLogEntry[];
  loading: boolean;
}

export const WorkoutHistoryLog: React.FC<WorkoutHistoryLogProps> = ({
  movements,
  sessionLogs,
  loading,
}) => {
  const totalTrainedSeconds = sessionLogs.reduce((sum, s) => sum + s.totalDurationSeconds, 0);
  const totalMinutes = Math.round(totalTrainedSeconds / 60);
  const painFreeCount = sessionLogs.filter((s) => !s.jointDiscomfortFlagged).length;
  const conditionedCount = movements.filter((m) => m.phase !== 'Foundation').length;

  return (
    <div className="space-y-6">
      {/* Header & Summary Stats */}
      <section className="bg-[#121824] border border-slate-800/90 rounded-2xl overflow-hidden">
        <div className="p-6 border-b border-slate-800/80">
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">
            Workout History &amp; Tissue Adaptation
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            High-wrist-load postures require +2 extra clean sessions before increasing hold times so tendons adapt safely.
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-800/80 bg-[#0D121B]/60">
          <div className="p-5">
            <div className="text-xs text-slate-400">Total Sessions</div>
            <div
              className="text-2xl font-bold font-mono tabular-nums text-slate-50 mt-1"
              data-testid="total-sessions-count"
            >
              {sessionLogs.length}
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs text-slate-400">Total Minutes</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-50 mt-1">
              {totalMinutes} <span className="text-xs font-normal text-slate-400">min</span>
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs text-slate-400">Pain-Free Sessions</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
              {painFreeCount}
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs text-slate-400">Conditioning+ Poses</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-sky-400 mt-1">
              {conditionedCount} / {movements.length}
            </div>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="py-10 text-center text-sm text-slate-400">Loading workout history...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Tissue Adaptation Progress */}
          <section className="lg:col-span-7 bg-[#121824] border border-slate-800/90 rounded-2xl p-6 space-y-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-50">Tissue Adaptation Progress</h2>
              <span className="text-xs text-slate-400">Clean streak toward next step-up</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 pr-3 font-semibold">Posture</th>
                    <th className="py-2.5 px-3 font-semibold">Phase</th>
                    <th className="py-2.5 px-3 font-semibold">Interval</th>
                    <th className="py-2.5 pl-3 font-semibold text-right">Clean Streak</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {movements.map((mov) => {
                    const threshold = getPhaseThreshold(mov.phase, mov.wristLoadScore);
                    const pct = Math.min(
                      100,
                      Math.round((mov.cleanSessionsCompleted / Math.max(1, threshold)) * 100)
                    );
                    return (
                      <tr key={mov.movementId}>
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-slate-100">{mov.name}</div>
                          <div className="text-slate-500 mt-0.5">
                            {ANIMAL_GROUP_LABELS[mov.group]} · Wrist Load {mov.wristLoadScore}/5
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-300 whitespace-nowrap">{mov.phase}</td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-200 whitespace-nowrap">
                          {mov.workSeconds}s / {mov.restSeconds}s
                        </td>
                        <td className="py-3 pl-3 text-right whitespace-nowrap">
                          <div className="font-mono tabular-nums text-slate-200">
                            {mov.cleanSessionsCompleted} / {threshold}
                          </div>
                          <div className="w-20 h-1.5 bg-slate-800 rounded-full overflow-hidden ml-auto mt-1">
                            <div
                              className="h-full bg-emerald-500 rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Chronological Session History */}
          <section className="lg:col-span-5 bg-[#121824] border border-slate-800/90 rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-50">Chronological Session History</h2>
            {sessionLogs.length === 0 ? (
              <p className="text-sm text-slate-400">
                Complete a circuit and submit feedback to track your workout history here.
              </p>
            ) : (
              <ul className="divide-y divide-slate-800/70" data-testid="session-log-list">
                {sessionLogs.map((log) => (
                  <li key={log.sessionId} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-100">
                        {log.mode === 'PlanA_Strict' ? 'Plan A: Strict' : 'Plan B: Adapted'}
                      </span>
                      <span className="font-mono tabular-nums text-xs text-slate-400">
                        {new Date(log.completedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
                      <span>{log.roundsCompleted} rounds</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDuration(log.totalDurationSeconds)}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          log.jointDiscomfortFlagged
                            ? 'text-rose-400 font-semibold'
                            : 'text-emerald-400 font-medium'
                        }
                      >
                        {log.jointDiscomfortFlagged ? 'Deload Applied' : 'Pain-Free'}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
