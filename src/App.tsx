import React, { useCallback, useEffect, useState } from 'react';
import { Activity, BookOpen, Compass, Sliders, Volume2, VolumeX } from 'lucide-react';
import { EquipmentMode, MovementProgression, SessionLogEntry } from './engine/biomechanics';
import { AnimalWorkoutPlayer } from './components/AnimalWorkoutPlayer';
import { AtlasExplorer3D } from './components/AtlasExplorer3D';
import { CustomPostureBuilder } from './components/CustomPostureBuilder';
import { WorkoutHistoryLog } from './components/WorkoutHistoryLog';
import { BodyCalibrationModal } from './components/BodyCalibrationModal';

type ActiveTab = 'player' | 'atlas' | 'builder' | 'progress';

const DEFAULT_USER_ID = 'athlete_local_01';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('player');
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);
  const [equipmentMode, setEquipmentMode] = useState<EquipmentMode>('Bodyweight');
  const [autoStart, setAutoStart] = useState<boolean>(false);
  const [isCalibrationOpen, setIsCalibrationOpen] = useState<boolean>(false);

  const [movements, setMovements] = useState<MovementProgression[]>([]);
  const [sessionLogs, setSessionLogs] = useState<SessionLogEntry[]>([]);
  const [catalogLoading, setCatalogLoading] = useState<boolean>(true);
  const [catalogVersion, setCatalogVersion] = useState<number>(0);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      setAutoStart(true);
      setActiveTab('player');
    }
    const tabParam = params.get('tab');
    if (tabParam === 'atlas' || tabParam === 'builder' || tabParam === 'progress') {
      setActiveTab(tabParam);
    }
  }, []);

  const fetchCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const res = await fetch(`/api/workout/catalog?userId=${encodeURIComponent(DEFAULT_USER_ID)}`);
      if (!res.ok) throw new Error('Failed to load catalog');
      const data = await res.json();
      setMovements(Array.isArray(data.movements) ? data.movements : []);
      setSessionLogs(Array.isArray(data.sessionLogs) ? data.sessionLogs : []);
    } catch (err) {
      console.error('Error loading catalog:', err);
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog, catalogVersion]);

  const handleCatalogMutation = () => {
    setCatalogVersion((v) => v + 1);
  };

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'player', label: 'Circuit Player', shortLabel: 'Circuit', icon: Activity },
    { id: 'atlas', label: 'Movement Atlas', shortLabel: 'Atlas', icon: Compass },
    { id: 'builder', label: 'Custom Builder', shortLabel: 'Builder', icon: Sliders },
    { id: 'progress', label: 'Adaptation Log', shortLabel: 'Log', icon: BookOpen },
  ];

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col pb-20 md:pb-8">
      {/* Three-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-14 bg-[#0B0F17]/95 backdrop-blur border-b border-slate-800/80">
        <div className="max-w-6xl mx-auto h-full px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sm:gap-8">
          {/* Zone 1: Single-element wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('player');
            }}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0"
          >
            Biomech Atlas
          </a>

          {/* Zone 2: Desktop Single-line Navigation Links */}
          <nav className="hidden md:flex items-center gap-6" aria-label="Primary navigation">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                    isActive
                      ? 'text-sky-400 border-sky-400'
                      : 'text-slate-400 border-transparent hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Utility Actions */}
          <div className="flex items-center shrink-0 gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setIsCalibrationOpen(true)}
              aria-label="Open body calibration"
              data-testid="body-calibration-btn"
              className="px-2.5 sm:px-3 py-2 rounded-lg bg-[#121824] border border-slate-800 hover:border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Sliders className="w-4 h-4 text-sky-400" aria-hidden="true" />
              <span className="hidden sm:inline">Body Calibration</span>
            </button>

            <button
              type="button"
              onClick={() => setAudioEnabled((prev) => !prev)}
              aria-pressed={audioEnabled}
              aria-label={audioEnabled ? 'Mute interval audio cues' : 'Enable interval audio cues'}
              className="px-3.5 py-2 rounded-lg bg-[#121824] border border-slate-800 hover:border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-2 whitespace-nowrap shrink-0 min-h-[40px]"
            >
              {audioEnabled ? (
                <Volume2 className="w-4 h-4 text-sky-400" aria-hidden="true" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-500" aria-hidden="true" />
              )}
              <span>{audioEnabled ? 'Audio On' : 'Audio Off'}</span>
            </button>
          </div>
        </div>
      </header>

      <BodyCalibrationModal isOpen={isCalibrationOpen} onClose={() => setIsCalibrationOpen(false)} />

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
        {activeTab === 'player' && (
          <AnimalWorkoutPlayer
            userId={DEFAULT_USER_ID}
            audioEnabled={audioEnabled}
            equipmentMode={equipmentMode}
            onEquipmentModeChange={setEquipmentMode}
            autoStart={autoStart}
            catalogVersion={catalogVersion}
            onAdaptationSaved={handleCatalogMutation}
          />
        )}

        {activeTab === 'atlas' && (
          <AtlasExplorer3D
            movements={movements}
            loading={catalogLoading}
            equipmentMode={equipmentMode}
            onEquipmentModeChange={setEquipmentMode}
          />
        )}

        {activeTab === 'builder' && (
          <CustomPostureBuilder
            userId={DEFAULT_USER_ID}
            movements={movements}
            onPostureChanged={handleCatalogMutation}
          />
        )}

        {activeTab === 'progress' && (
          <WorkoutHistoryLog
            movements={movements}
            sessionLogs={sessionLogs}
            loading={catalogLoading}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Thumb Navigation (< 15% total sticky height) */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-15 bg-[#0B0F17]/95 backdrop-blur border-t border-slate-800 grid grid-cols-4 items-center"
        aria-label="Mobile navigation"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                isActive ? 'text-sky-400' : 'text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="truncate max-w-[78px]">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default App;
