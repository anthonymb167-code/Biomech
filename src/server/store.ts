import fs from 'fs';
import path from 'path';
import {
  MASTER_MOVEMENTS,
  MovementDefinition,
  MovementProgression,
  SessionLogEntry,
} from '../engine/biomechanics';

export interface StoredProgressionState {
  phase: MovementProgression['phase'];
  workSeconds: number;
  restSeconds: number;
  cleanSessionsCompleted: number;
  lastFeedback: MovementProgression['lastFeedback'];
  updatedAt: string;
}

export interface BiomechDatabase {
  customMovements: MovementDefinition[];
  progressions: Record<string, Record<string, StoredProgressionState>>;
  sessionLogs: SessionLogEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'biomech_store.json');

function createInitialDb(): BiomechDatabase {
  return {
    customMovements: [],
    progressions: {},
    sessionLogs: [],
  };
}

export function loadDb(): BiomechDatabase {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      const initial = createInitialDb();
      saveDb(initial);
      return initial;
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<BiomechDatabase>;
    return {
      customMovements: Array.isArray(parsed.customMovements) ? parsed.customMovements : [],
      progressions: parsed.progressions && typeof parsed.progressions === 'object' ? parsed.progressions : {},
      sessionLogs: Array.isArray(parsed.sessionLogs) ? parsed.sessionLogs : [],
    };
  } catch {
    return createInitialDb();
  }
}

export function saveDb(db: BiomechDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);
}

export function getUserCatalog(db: BiomechDatabase, userId: string): MovementProgression[] {
  const availableDefinitions = [
    ...MASTER_MOVEMENTS,
    ...db.customMovements.filter((m) => m.createdByUserId === userId),
  ];

  if (!db.progressions[userId]) {
    db.progressions[userId] = {};
  }

  const userProgressMap = db.progressions[userId];
  let mutated = false;

  const result: MovementProgression[] = availableDefinitions.map((def) => {
    let prog = userProgressMap[def.movementId];
    if (!prog) {
      prog = {
        phase: 'Foundation',
        workSeconds: def.wristLoadScore >= 4 ? 15 : 20,
        restSeconds: def.wristLoadScore >= 4 ? 25 : 20,
        cleanSessionsCompleted: 0,
        lastFeedback: null,
        updatedAt: new Date().toISOString(),
      };
      userProgressMap[def.movementId] = prog;
      mutated = true;
    }
    return {
      ...def,
      ...prog,
    };
  });

  if (mutated) {
    saveDb(db);
  }

  return result;
}
