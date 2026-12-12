import React, { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
  ANIMAL_GROUP_LABELS,
  AnimalGroup,
  MovementProgression,
  MuscleFocus,
} from '../engine/biomechanics';
import { PostureViewer3D } from './PostureViewer3D';

interface CustomPostureBuilderProps {
  userId: string;
  movements: MovementProgression[];
  onPostureChanged: () => void;
}

export const CustomPostureBuilder: React.FC<CustomPostureBuilderProps> = ({
  userId,
  movements,
  onPostureChanged,
}) => {
  const [name, setName] = useState('');
  const [species, setSpecies] = useState('');
  const [animalGroup, setAnimalGroup] = useState<AnimalGroup>('BigCats');
  const [wristLoadScore, setWristLoadScore] = useState<number>(3);
  const [activeMuscle, setActiveMuscle] = useState<MuscleFocus>('core');

  const [shoulderY, setShoulderY] = useState<number>(115);
  const [hipY, setHipY] = useState<number>(115);
  const [kneeBend, setKneeBend] = useState<number>(25);
  const [previewPhase, setPreviewPhase] = useState<'work' | 'rest'>('work');

  const [strictCue, setStrictCue] = useState('');
  const [adaptedCue, setAdaptedCue] = useState('');

  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const customPostures = useMemo(
    () => movements.filter((m) => m.createdByUserId === userId),
    [movements, userId]
  );

  const handleSavePosture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setSaving(true);
    setStatusMessage(null);

    try {
      const res = await fetch('/api/workout/custom-posture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          name: name.trim(),
          species: species.trim() || 'Custom Stance',
          animalGroup,
          wristLoadScore,
          strictCue: strictCue.trim(),
          adaptedCue: adaptedCue.trim(),
          customJoints: {
            shoulderY,
            hipY,
            kneeBend,
            activeMuscle,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save posture.');
      }

      setStatusMessage({
        type: 'success',
        text: `"${name.trim()}" saved to ${ANIMAL_GROUP_LABELS[animalGroup]} and queued for future circuits.`,
      });
      setName('');
      setSpecies('');
      setStrictCue('');
      setAdaptedCue('');
      onPostureChanged();
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not save custom posture.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePosture = async (movementId: string, postureName: string) => {
    setDeletingId(movementId);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/workout/custom-posture/${encodeURIComponent(movementId)}?userId=${encodeURIComponent(
          userId
        )}`,
        { method: 'DELETE' }
      );
      if (!res.ok) throw new Error('Failed to delete custom posture.');
      setStatusMessage({
        type: 'success',
        text: `Removed "${postureName}" from your atlas.`,
      });
      onPostureChanged();
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not delete custom posture.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Live Wireframe Canvas & Sliders */}
        <section
          aria-labelledby="wireframe-preview-heading"
          className="lg:col-span-6 bg-[#121824] border border-slate-800/90 rounded-2xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 id="wireframe-preview-heading" className="text-2xl font-bold text-slate-50">
                Custom Posture Builder
              </h1>
              <p className="text-sm text-slate-400 mt-1">
                Adjust shoulder, hip, and knee geometry to inspect 3D joint alignment before saving.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPreviewPhase((p) => (p === 'work' ? 'rest' : 'work'))}
              className={`px-3 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap min-h-[40px] ${
                previewPhase === 'work'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              }`}
            >
              {previewPhase === 'work' ? 'Preview: Active Load' : 'Preview: Recovery'}
            </button>
          </div>

          <div className="h-64 sm:h-72 w-full">
            <PostureViewer3D
              movementId="custom_preview"
              group={animalGroup}
              wristLoadScore={wristLoadScore}
              customJoints={{
                shoulderY,
                hipY,
                kneeBend,
                activeMuscle,
              }}
              phase={previewPhase}
              label="Custom posture 3D preview"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#0D121B] border border-slate-800 rounded-xl p-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="slider-shoulder" className="font-medium text-slate-300">
                  Shoulders
                </label>
                <span className="font-mono tabular-nums text-slate-400">{shoulderY}px</span>
              </div>
              <input
                id="slider-shoulder"
                type="range"
                min={50}
                max={135}
                value={shoulderY}
                onChange={(e) => setShoulderY(Number(e.target.value))}
                className="w-full accent-sky-500 h-6"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="slider-hip" className="font-medium text-slate-300">
                  Hip Height
                </label>
                <span className="font-mono tabular-nums text-slate-400">{hipY}px</span>
              </div>
              <input
                id="slider-hip"
                type="range"
                min={45}
                max={135}
                value={hipY}
                onChange={(e) => setHipY(Number(e.target.value))}
                className="w-full accent-sky-500 h-6"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="slider-knee" className="font-medium text-slate-300">
                  Knee Flex
                </label>
                <span className="font-mono tabular-nums text-slate-400">{kneeBend}px</span>
              </div>
              <input
                id="slider-knee"
                type="range"
                min={-15}
                max={45}
                value={kneeBend}
                onChange={(e) => setKneeBend(Number(e.target.value))}
                className="w-full accent-sky-500 h-6"
              />
            </div>
          </div>
        </section>

        {/* Right: Posture Metadata & Save Form */}
        <form
          onSubmit={handleSavePosture}
          className="lg:col-span-6 bg-[#121824] border border-slate-800/90 rounded-2xl p-6 space-y-4"
        >
          <h2 className="text-lg font-bold text-slate-50">Posture Parameters</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="posture-name" className="block text-xs font-semibold text-slate-300 mb-1.5">
                Posture Name
              </label>
              <input
                id="posture-name"
                type="text"
                required
                placeholder="e.g. Panther Ridge Hold"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D121B] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500 min-h-[44px]"
              />
            </div>

            <div>
              <label htmlFor="posture-species" className="block text-xs font-semibold text-slate-300 mb-1.5">
                Animal Inspiration
              </label>
              <input
                id="posture-species"
                type="text"
                placeholder="e.g. Black Panther"
                value={species}
                onChange={(e) => setSpecies(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D121B] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500 min-h-[44px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="posture-group" className="block text-xs font-semibold text-slate-300 mb-1.5">
                Rotation Group
              </label>
              <select
                id="posture-group"
                value={animalGroup}
                onChange={(e) => setAnimalGroup(e.target.value as AnimalGroup)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D121B] border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-sky-500 min-h-[44px]"
              >
                <option value="BigCats">Big Cats</option>
                <option value="Primates">Great Apes &amp; Primates</option>
                <option value="Megafauna">Megafauna &amp; Equine</option>
                <option value="ReptilesAvian">Reptiles, Amphibians &amp; Avian</option>
              </select>
            </div>

            <div>
              <label htmlFor="posture-muscle" className="block text-xs font-semibold text-slate-300 mb-1.5">
                Primary Muscle Focus
              </label>
              <select
                id="posture-muscle"
                value={activeMuscle}
                onChange={(e) => setActiveMuscle(e.target.value as MuscleFocus)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D121B] border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-sky-500 min-h-[44px]"
              >
                <option value="core">Core &amp; Abdominals</option>
                <option value="shoulders">Shoulders &amp; Delts</option>
                <option value="glutes">Glutes &amp; Hips</option>
                <option value="hamstrings">Hamstrings &amp; Back</option>
              </select>
            </div>
          </div>

          <div className="bg-[#0D121B] border border-slate-800 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="slider-wrist-load" className="font-semibold text-slate-300">
                Wrist Load Score
              </label>
              <span
                className={`font-mono tabular-nums font-bold ${
                  wristLoadScore >= 4 ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {wristLoadScore} / 5 {wristLoadScore >= 4 ? '(Tendon Safety Buffer Active)' : '(Low / Unloaded)'}
              </span>
            </div>
            <input
              id="slider-wrist-load"
              type="range"
              min={1}
              max={5}
              value={wristLoadScore}
              onChange={(e) => setWristLoadScore(Number(e.target.value))}
              className="w-full accent-rose-500 h-6"
            />
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="strict-cue" className="block text-xs font-semibold text-slate-300 mb-1.5">
                Plan A (Strict) Form Cue
              </label>
              <input
                id="strict-cue"
                type="text"
                placeholder="Palms flat, low spine brace, steady breathing..."
                value={strictCue}
                onChange={(e) => setStrictCue(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D121B] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500 min-h-[44px]"
              />
            </div>

            <div>
              <label htmlFor="adapted-cue" className="block text-xs font-semibold text-slate-300 mb-1.5">
                Plan B (Joint-Adapted) Modification Cue
              </label>
              <input
                id="adapted-cue"
                type="text"
                placeholder="Use parallettes or elevate hands on blocks..."
                value={adaptedCue}
                onChange={(e) => setAdaptedCue(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D121B] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500 min-h-[44px]"
              />
            </div>
          </div>

          {statusMessage && (
            <div
              role="status"
              className={`p-3.5 rounded-xl border text-xs ${
                statusMessage.type === 'success'
                  ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-950/30 border-rose-500/40 text-rose-200'
              }`}
            >
              {statusMessage.text}
            </div>
          )}

          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="w-full py-3.5 px-5 rounded-xl font-semibold text-sm bg-sky-500 hover:bg-sky-400 text-slate-950 disabled:opacity-40 transition min-h-[48px]"
          >
            {saving ? 'Saving Posture...' : 'Save to My Atlas'}
          </button>
        </form>
      </div>

      {/* Saved Custom Postures List */}
      <section className="bg-[#121824] border border-slate-800/90 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-50">Your Saved Custom Postures</h2>
          <span className="font-mono tabular-nums text-xs text-slate-400">
            {customPostures.length} saved
          </span>
        </div>

        {customPostures.length === 0 ? (
          <p className="text-sm text-slate-400">
            No custom postures created yet. Build one above to slot it automatically into your circuit rotation.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" data-testid="custom-postures-list">
            {customPostures.map((item) => (
              <div
                key={item.movementId}
                className="p-4 rounded-xl bg-[#0D121B] border border-slate-800 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <PostureViewer3D
                    movementId={item.movementId}
                    group={item.group}
                    wristLoadScore={item.wristLoadScore}
                    customJoints={item.customJoints}
                    phase="work"
                    compact
                    label={item.name}
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-100 line-clamp-2 leading-snug">{item.name}</div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {ANIMAL_GROUP_LABELS[item.group]} · Wrist Load {item.wristLoadScore}/5
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={deletingId === item.movementId}
                  onClick={() => void handleDeletePosture(item.movementId, item.name)}
                  aria-label={`Delete ${item.name}`}
                  className="p-2.5 rounded-lg bg-slate-800/80 hover:bg-rose-950/60 text-slate-300 hover:text-rose-300 transition shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
