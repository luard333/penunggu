import type { GhostSpeciesId, ProgressionData } from './types';

const STORAGE_KEY = 'penunggu_progression_v1';

export const DEFAULT_PROGRESSION: ProgressionData = {
  moneyRM: 250,
  xp: 0,
  completedCases: 0,
  correctIdentifications: 0,
  unlockedDossiers: [],
  caseHistory: [],
};

export function loadProgression(): ProgressionData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESSION, unlockedDossiers: [], caseHistory: [] };
    const parsed = JSON.parse(raw) as Partial<ProgressionData>;
    return {
      moneyRM: typeof parsed.moneyRM === 'number' ? parsed.moneyRM : 250,
      xp: typeof parsed.xp === 'number' ? parsed.xp : 0,
      completedCases: typeof parsed.completedCases === 'number' ? parsed.completedCases : 0,
      correctIdentifications: typeof parsed.correctIdentifications === 'number' ? parsed.correctIdentifications : 0,
      unlockedDossiers: Array.isArray(parsed.unlockedDossiers) ? parsed.unlockedDossiers : [],
      caseHistory: Array.isArray(parsed.caseHistory) ? parsed.caseHistory.slice(0, 20) : [],
    };
  } catch {
    return { ...DEFAULT_PROGRESSION, unlockedDossiers: [], caseHistory: [] };
  }
}

export function recordCaseResult(
  data: ProgressionData,
  entry: {
    caseNumber: string;
    ghostId: GhostSpeciesId;
    difficultyId: ProgressionData['caseHistory'][number]['difficultyId'];
    correct: boolean;
    survived: boolean;
    rewardRM: number;
    rewardXP: number;
  },
): ProgressionData {
  const nextDossiers = new Set<GhostSpeciesId>(data.unlockedDossiers);
  nextDossiers.add(entry.ghostId);

  const updated: ProgressionData = {
    moneyRM: data.moneyRM + entry.rewardRM,
    xp: data.xp + entry.rewardXP,
    completedCases: data.completedCases + 1,
    correctIdentifications: data.correctIdentifications + (entry.correct ? 1 : 0),
    unlockedDossiers: [...nextDossiers],
    caseHistory: [
      {
        caseNumber: entry.caseNumber,
        ghostId: entry.ghostId,
        difficultyId: entry.difficultyId,
        correct: entry.correct,
        survived: entry.survived,
        rewardRM: entry.rewardRM,
        timestamp: Date.now(),
      },
      ...data.caseHistory,
    ].slice(0, 20),
  };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage errors
  }

  return updated;
}
