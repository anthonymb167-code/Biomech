import { Router, Request, Response } from 'express';
import {
  AnimalGroup,
  CustomJoints,
  EquipmentMode,
  FeedbackRating,
  MovementDefinition,
  MovementProgression,
  MuscleFocus,
  TrainingMode,
  generateBalancedCircuit,
  progressBiologicalAdaptation,
} from '../engine/biomechanics';
import { getUserCatalog, loadDb, saveDb } from './store';

const VALID_GROUPS: AnimalGroup[] = ['BigCats', 'Primates', 'Megafauna', 'ReptilesAvian'];
const VALID_RATINGS: FeedbackRating[] = ['easy', 'solid', 'fatigued', 'joint_strain'];
const VALID_MUSCLES: MuscleFocus[] = ['core', 'shoulders', 'glutes', 'hamstrings'];

export function createWorkoutRouter(): Router {
  const router = Router();

  /**
   * GET /api/workout/catalog?userId=...
   * Returns all available movements + user progression states + session history
   */
  router.get('/catalog', (req: Request, res: Response) => {
    const userId = String(req.query.userId || '').trim();
    if (!userId) {
      return res.status(400).json({ error: 'userId is required' });
    }

    const db = loadDb();
    const movements = getUserCatalog(db, userId);
    const logs = db.sessionLogs
      .filter((log) => log.userId === userId)
      .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime())
      .slice(0, 25);

    return res.json({
      movements,
      sessionLogs: logs,
    });
  });

  /**
   * GET /api/workout/generate
   * Query params: userId, mode ('PlanA_Strict' | 'PlanB_Adapted'), rounds (1..6)
   */
  router.get('/generate', (req: Request, res: Response) => {
    const userId = String(req.query.userId || '').trim();
    const modeParam = String(req.query.mode || 'PlanB_Adapted');
    const mode: TrainingMode =
      modeParam === 'PlanA_Strict' ? 'PlanA_Strict' : 'PlanB_Adapted';
    const eqParam = String(req.query.equipmentMode || 'Bodyweight');
    const equipmentMode: EquipmentMode =
      eqParam === 'GymWeights' ? 'GymWeights' : 'Bodyweight';
    const rounds = Math.min(Math.max(Number(req.query.rounds) || 3, 1), 6);

    if (!userId) {
      return res.status(400).json({ error: 'userId is required' });
    }

    const db = loadDb();
    const userCatalog = getUserCatalog(db, userId);
    const circuit = generateBalancedCircuit(userCatalog, mode, rounds, equipmentMode);

    const safetyWarning =
      mode === 'PlanA_Strict'
        ? 'Strict quadrupedal stances place heavy compressive force on human wrists, fingers, and shoulders. Stop immediately if you feel sharp pain, numbness, tingling, or joint weakness.'
        : null;

    return res.json({
      safetyWarning,
      circuit,
    });
  });

  /**
   * POST /api/workout/feedback
   * Adapts each rated movement and appends a workout session log entry
   */
  router.post('/feedback', (req: Request, res: Response) => {
    const { userId, mode, roundsCompleted, totalDurationSeconds, results } = req.body ?? {};

    if (!userId || typeof userId !== 'string' || !Array.isArray(results)) {
      return res.status(400).json({ error: 'userId and results array are required' });
    }

    const db = loadDb();
    const userCatalog = getUserCatalog(db, userId);
    const catalogMap = new Map<string, MovementProgression>(
      userCatalog.map((m) => [m.movementId, m])
    );

    let jointDiscomfortFlagged = false;
    const updatedProgressions: Array<{
      movementId: string;
      name: string;
      previousWorkSeconds: number;
      workSeconds: number;
      previousPhase: string;
      phase: string;
      cleanSessionsCompleted: number;
      feedback: FeedbackRating;
    }> = [];

    for (const item of results) {
      if (!item || typeof item.movementId !== 'string') continue;
      if (!VALID_RATINGS.includes(item.feedback)) continue;

      const current = catalogMap.get(item.movementId);
      if (!current) continue;

      if (item.feedback === 'joint_strain') {
        jointDiscomfortFlagged = true;
      }

      const nextState = progressBiologicalAdaptation(current, item.feedback);
      db.progressions[userId][item.movementId] = {
        phase: nextState.phase,
        workSeconds: nextState.workSeconds,
        restSeconds: nextState.restSeconds,
        cleanSessionsCompleted: nextState.cleanSessionsCompleted,
        lastFeedback: nextState.lastFeedback ?? item.feedback,
        updatedAt: nextState.updatedAt || new Date().toISOString(),
      };

      updatedProgressions.push({
        movementId: nextState.movementId,
        name: nextState.name,
        previousWorkSeconds: current.workSeconds,
        workSeconds: nextState.workSeconds,
        previousPhase: current.phase,
        phase: nextState.phase,
        cleanSessionsCompleted: nextState.cleanSessionsCompleted,
        feedback: item.feedback,
      });
    }

    const sessionMode: TrainingMode =
      mode === 'PlanA_Strict' ? 'PlanA_Strict' : 'PlanB_Adapted';

    const logEntry = {
      sessionId: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId,
      mode: sessionMode,
      roundsCompleted: Math.max(1, Number(roundsCompleted) || 1),
      totalDurationSeconds: Math.max(0, Number(totalDurationSeconds) || 0),
      jointDiscomfortFlagged,
      movementsRated: updatedProgressions.length,
      completedAt: new Date().toISOString(),
    };

    db.sessionLogs.push(logEntry);
    saveDb(db);

    return res.json({
      status: 'adapted',
      jointDiscomfortFlagged,
      updatedProgressions,
      sessionLog: logEntry,
    });
  });

  /**
   * POST /api/workout/custom-posture
   * Creates a user custom posture with joint coordinates and initializes Foundation progression
   */
  router.post('/custom-posture', (req: Request, res: Response) => {
    const {
      userId,
      name,
      species,
      animalGroup,
      wristLoadScore,
      strictCue,
      adaptedCue,
      customJoints,
    } = req.body ?? {};

    if (!userId || typeof userId !== 'string' || !name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'userId and a valid posture name are required' });
    }

    if (!VALID_GROUPS.includes(animalGroup)) {
      return res.status(400).json({ error: 'Valid animalGroup is required' });
    }

    const clampedWristLoad = Math.min(Math.max(Number(wristLoadScore) || 3, 1), 5);
    const activeMuscle: MuscleFocus = VALID_MUSCLES.includes(customJoints?.activeMuscle)
      ? customJoints.activeMuscle
      : 'core';

    const sanitizedJoints: CustomJoints = {
      shoulderY: Math.min(Math.max(Number(customJoints?.shoulderY) || 115, 50), 135),
      hipY: Math.min(Math.max(Number(customJoints?.hipY) || 115, 45), 135),
      kneeBend: Math.min(Math.max(Number(customJoints?.kneeBend) || 25, -15), 45),
      activeMuscle,
    };

    const muscleLabelMap: Record<MuscleFocus, string> = {
      core: 'Core & Abdominals',
      shoulders: 'Anterior Delts & Shoulders',
      glutes: 'Glutes & Hip Complex',
      hamstrings: 'Hamstrings & Posterior Chain',
    };

    const movementId = `custom_${userId.slice(0, 10)}_${Date.now()}`;
    const trimmedName = name.trim();
    const trimmedSpecies =
      typeof species === 'string' && species.trim() ? species.trim() : 'Custom Stance';

    const newDef: MovementDefinition = {
      movementId,
      species: trimmedSpecies,
      name: trimmedName,
      group: animalGroup,
      wristLoadScore: clampedWristLoad,
      focusMuscles: `${muscleLabelMap[activeMuscle]} · Custom Geometry`,
      gymEquivalent: 'Custom Locked Isometric / Weighted Hold',
      biomechanicalNote:
        'User-configured posture with custom shoulder/hip/knee geometry and tendon-safe progression.',
      strictCue:
        typeof strictCue === 'string' && strictCue.trim()
          ? strictCue.trim()
          : 'Maintain controlled isometric tension and steady breathing.',
      adaptedCue:
        typeof adaptedCue === 'string' && adaptedCue.trim()
          ? adaptedCue.trim()
          : 'Use elevated hand support or parallettes to keep wrists neutral.',
      gymCue:
        typeof adaptedCue === 'string' && adaptedCue.trim()
          ? adaptedCue.trim()
          : 'Hold light dumbbells or use neutral-grip handles within your custom posture geometry.',
      createdByUserId: userId,
      customJoints: sanitizedJoints,
    };

    const db = loadDb();
    db.customMovements.push(newDef);
    if (!db.progressions[userId]) {
      db.progressions[userId] = {};
    }
    db.progressions[userId][movementId] = {
      phase: 'Foundation',
      workSeconds: 15,
      restSeconds: 25,
      cleanSessionsCompleted: 0,
      lastFeedback: null,
      updatedAt: new Date().toISOString(),
    };
    saveDb(db);

    return res.status(201).json({
      status: 'created',
      movement: {
        ...newDef,
        ...db.progressions[userId][movementId],
      },
    });
  });

  /**
   * DELETE /api/workout/custom-posture/:movementId?userId=...
   */
  router.delete('/custom-posture/:movementId', (req: Request, res: Response) => {
    const { movementId } = req.params;
    const userId = String(req.query.userId || '').trim();

    if (!userId || !movementId) {
      return res.status(400).json({ error: 'userId and movementId are required' });
    }

    const db = loadDb();
    const idx = db.customMovements.findIndex(
      (m) => m.movementId === movementId && m.createdByUserId === userId
    );
    if (idx === -1) {
      return res.status(404).json({ error: 'Custom posture not found' });
    }

    db.customMovements.splice(idx, 1);
    if (db.progressions[userId]) {
      delete db.progressions[userId][movementId];
    }
    saveDb(db);

    return res.json({ status: 'deleted', movementId });
  });

  return router;
}
