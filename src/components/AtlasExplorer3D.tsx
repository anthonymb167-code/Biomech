import React, { useEffect, useMemo, useState } from 'react';
import { RotateCw, Search } from 'lucide-react';
import {
  ANIMAL_GROUP_LABELS,
  AnimalGroup,
  EquipmentMode,
  MovementProgression,
} from '../engine/biomechanics';
import {
  getBigCatMaxJawAngle,
  getRepCycleState,
  isBigCatMovement,
} from '../engine/pose3d';
import { PostureViewer3D } from './PostureViewer3D';

type FilterGroup = 'ALL' | AnimalGroup | 'CUSTOM';

interface AtlasExplorer3DProps {
  movements: MovementProgression[];
  loading: boolean;
  equipmentMode: EquipmentMode;
  onEquipmentModeChange: (mode: EquipmentMode) => void;
}

const FILTER_OPTIONS: Array<{ value: FilterGroup; label: string }> = [
  { value: 'ALL', label: 'All Species' },
  { value: 'BigCats', label: 'Big Cats' },
  { value: 'Primates', label: 'Primates' },
  { value: 'Megafauna', label: 'Megafauna & Equine' },
  { value: 'ReptilesAvian', label: 'Reptiles & Avian' },
  { value: 'CUSTOM', label: 'Custom' },
];

export const AtlasExplorer3D: React.FC<AtlasExplorer3DProps> = ({
  movements,
  loading,
  equipmentMode,
  onEquipmentModeChange,
}) => {
  const [groupFilter, setGroupFilter] = useState<FilterGroup>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [previewPhase, setPreviewPhase] = useState<'work' | 'rest'>('work');
  const [turntableSpin, setTurntableSpin] = useState<boolean>(false);
  const [atlasEpochMs, setAtlasEpochMs] = useState<number>(() => Date.now());
  const [atlasTickMs, setAtlasTickMs] = useState<number>(() => Date.now());

  const filtered = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return movements.filter((item) => {
      if (groupFilter === 'CUSTOM' && !item.createdByUserId) return false;
      if (groupFilter !== 'ALL' && groupFilter !== 'CUSTOM' && item.group !== groupFilter) {
        return false;
      }
      if (!query) return true;
      return (
        item.name.toLowerCase().includes(query) ||
        item.species.toLowerCase().includes(query) ||
        item.focusMuscles.toLowerCase().includes(query) ||
        (item.gymEquivalent || '').toLowerCase().includes(query)
      );
    });
  }, [movements, groupFilter, searchQuery]);

  useEffect(() => {
    if (filtered.length === 0) return;
    if (!filtered.some((m) => m.movementId === selectedId)) {
      setSelectedId(filtered[0].movementId);
    }
  }, [filtered, selectedId]);

  const activeMovement = useMemo(() => {
    return filtered.find((m) => m.movementId === selectedId) || filtered[0] || null;
  }, [filtered, selectedId]);

  useEffect(() => {
    if (previewPhase !== 'work' || !activeMovement) return;
    const now = Date.now();
    setAtlasEpochMs(now);
    setAtlasTickMs(now);
    const id = window.setInterval(() => setAtlasTickMs(Date.now()), 120);
    return () => window.clearInterval(id);
  }, [previewPhase, activeMovement?.movementId]);

  const activeRepState = useMemo(() => {
    if (!activeMovement) return null;
    const elapsedSec =
      previewPhase === 'work' ? Math.max(0, (atlasTickMs - atlasEpochMs) / 1000) : 0;
    return getRepCycleState(
      activeMovement.movementId,
      activeMovement.group,
      previewPhase,
      elapsedSec
    );
  }, [activeMovement, previewPhase, atlasTickMs, atlasEpochMs]);

  const activeMaxJaw = activeMovement ? getBigCatMaxJawAngle(activeMovement.movementId) : 0;
  const activeIsBigCat = activeMovement
    ? isBigCatMovement(activeMovement.movementId, activeMovement.group)
    : false;

  return (
    <div className="space-y-6">
      {/* Header & Category Filter Controls */}
      <section className="bg-[#121824] border border-slate-800/90 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-50">
              3D Biomechanical Movement Atlas
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Inspect every posture on a 360° interactive turntable with wrist load ratings and Plan A / Plan B form cues.
            </p>
          </div>

          <div className="font-mono tabular-nums text-xs text-slate-400" data-testid="atlas-count">
            Showing {filtered.length} {filtered.length === 1 ? 'species' : 'species'}
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-3 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by animal group">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setGroupFilter(opt.value)}
                aria-pressed={groupFilter === opt.value}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap min-h-[40px] ${
                  groupFilter === opt.value
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-[#0D121B] text-slate-300 border border-slate-800 hover:border-slate-700'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <div
              className="inline-flex items-center p-1 rounded-xl bg-[#0D121B] border border-slate-800 shrink-0"
              role="group"
              aria-label="Equipment mode"
            >
              <button
                type="button"
                onClick={() => onEquipmentModeChange('Bodyweight')}
                aria-pressed={equipmentMode === 'Bodyweight'}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap min-h-[36px] ${
                  equipmentMode === 'Bodyweight'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-slate-100'
                }`}
              >
                Bodyweight Only
              </button>
              <button
                type="button"
                onClick={() => onEquipmentModeChange('GymWeights')}
                aria-pressed={equipmentMode === 'GymWeights'}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap min-h-[36px] ${
                  equipmentMode === 'GymWeights'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-slate-100'
                }`}
              >
                Gym Weights / Bar
              </button>
            </div>

            <div className="relative w-full lg:w-64">
              <label htmlFor="atlas-3d-search" className="sr-only">
                Search species, gym lifts, or muscle groups
              </label>
              <Search
                className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="atlas-3d-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search species or gym lift..."
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#0D121B] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500 min-h-[44px]"
              />
            </div>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-400">
          Loading 3D anatomical atlas...
        </div>
      ) : filtered.length === 0 || !activeMovement ? (
        <div className="bg-[#121824] border border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-400">
          No species match the current filter. Try selecting another category or clearing the search box.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Stage: 360-Degree Interactive PostureViewer3D Turntable + Cues */}
          <section
            aria-label="3D Turntable Inspector"
            className="lg:col-span-7 bg-[#121824] border border-slate-800/90 rounded-2xl p-6 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4">
              <div className="min-w-0 sm:flex-1">
                <div className="text-xs text-slate-400">
                  {ANIMAL_GROUP_LABELS[activeMovement.group]} · {activeMovement.species}
                  {activeMovement.createdByUserId ? ' · Custom' : ''}
                </div>
                <h2 className="text-xl font-bold text-slate-50 mt-0.5" data-testid="atlas-selected-title">
                  {activeMovement.name}
                </h2>
                <p className="text-xs font-medium text-sky-300 mt-1" data-testid="atlas-gym-equivalent">
                  Gym Equivalent: {activeMovement.gymEquivalent}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPreviewPhase((p) => (p === 'work' ? 'rest' : 'work'))}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap min-h-[40px] ${
                    previewPhase === 'work'
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  }`}
                >
                  {previewPhase === 'work' ? 'Muscle Load: Active' : 'Muscle Load: Recovery'}
                </button>

                <button
                  type="button"
                  onClick={() => setTurntableSpin((s) => !s)}
                  aria-pressed={turntableSpin}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border transition flex items-center gap-1.5 whitespace-nowrap min-h-[40px] ${
                    turntableSpin
                      ? 'bg-sky-500/20 text-sky-300 border-sky-500/50'
                      : 'bg-[#0D121B] text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Turntable</span>
                </button>
              </div>
            </div>

            <div className="h-72 sm:h-88 w-full">
              <PostureViewer3D
                movementId={activeMovement.movementId}
                group={activeMovement.group}
                wristLoadScore={activeMovement.wristLoadScore}
                customJoints={activeMovement.customJoints}
                phase={previewPhase}
                autoRotate={turntableSpin}
                animate={previewPhase === 'work'}
                animationEpochMs={atlasEpochMs}
                label={activeMovement.name}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums pt-1">
              <span className={activeMovement.wristLoadScore >= 4 ? 'text-rose-400 font-semibold' : 'text-emerald-400 font-semibold'}>
                Wrist Load {activeMovement.wristLoadScore}/5
              </span>
              {activeRepState && (
                <span
                  data-testid="atlas-breathing-cue"
                  className={
                    previewPhase === 'rest'
                      ? 'text-emerald-300 font-semibold'
                      : activeRepState.isExhaling
                      ? 'text-rose-300 font-semibold'
                      : 'text-sky-300 font-semibold'
                  }
                >
                  {activeRepState.breathCue}
                  {activeIsBigCat && activeMaxJaw > 0 ? ` · Jaw ~${activeMaxJaw}°` : ''}
                </span>
              )}
              <span className="text-slate-300">
                {activeMovement.phase} · {activeMovement.workSeconds}s work / {activeMovement.restSeconds}s rest
              </span>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-300">{activeMovement.focusMuscles}</div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {activeMovement.biomechanicalNote}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800/80">
              {equipmentMode === 'GymWeights' ? (
                <div className="bg-[#0D121B] rounded-xl p-4 space-y-1.5 border border-amber-400/30">
                  <div className="text-xs font-semibold text-amber-300">
                    Gym Weights / Bar ({activeMovement.gymEquivalent})
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed" data-testid="atlas-equipment-cue">
                    {activeMovement.gymCue}
                  </p>
                </div>
              ) : (
                <div className="bg-[#0D121B] rounded-xl p-4 space-y-1.5">
                  <div className="text-xs font-semibold text-rose-300">Plan A (Strict Floor)</div>
                  <p className="text-xs text-slate-300 leading-relaxed" data-testid="atlas-equipment-cue">
                    {activeMovement.strictCue}
                  </p>
                </div>
              )}
              <div className="bg-[#0D121B] rounded-xl p-4 space-y-1.5">
                <div className="text-xs font-semibold text-emerald-300">Plan B (Joint-Adapted)</div>
                <p className="text-xs text-slate-300 leading-relaxed">{activeMovement.adaptedCue}</p>
              </div>
            </div>
          </section>

          {/* Right Selector: Browsable Species Roster */}
          <section
            aria-label="Species Selector"
            className="lg:col-span-5 bg-[#121824] border border-slate-800/90 rounded-2xl p-5 space-y-3"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800/80">
              <h2 className="text-sm font-bold text-slate-100">Browse Species</h2>
              <span className="text-xs text-slate-400">Select to inspect in 3D</span>
            </div>

            <ul className="divide-y divide-slate-800/70 max-h-[640px] overflow-y-auto pr-1" data-testid="atlas-grid">
              {filtered.map((mov) => {
                const isSelected = mov.movementId === activeMovement.movementId;
                return (
                  <li key={mov.movementId} className="py-1.5 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => setSelectedId(mov.movementId)}
                      aria-current={isSelected ? 'true' : undefined}
                      className={`w-full text-left flex items-center gap-3 p-2.5 rounded-xl transition min-h-[64px] ${
                        isSelected
                          ? 'bg-sky-500/15 ring-1 ring-sky-500/60'
                          : 'hover:bg-[#0D121B]'
                      }`}
                    >
                      <PostureViewer3D
                        movementId={mov.movementId}
                        group={mov.group}
                        wristLoadScore={mov.wristLoadScore}
                        customJoints={mov.customJoints}
                        phase="work"
                        compact
                        label={mov.name}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-100 line-clamp-2 leading-snug">
                            {mov.name}
                          </span>
                          <span
                            className={`font-mono tabular-nums text-xs shrink-0 pt-0.5 ${
                              mov.wristLoadScore >= 4 ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {mov.wristLoadScore}/5
                          </span>
                        </div>
                        <div className="text-xs text-sky-300/85 mt-0.5 line-clamp-1">
                          {mov.gymEquivalent}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5 truncate">
                          {mov.species} · {ANIMAL_GROUP_LABELS[mov.group]}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
};
