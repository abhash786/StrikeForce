import { DifficultyMode, SaveProgress } from './types';
import { normalizeThemeId } from './data/themes';
import { retroController } from './ui/RetroController';

const STORAGE_KEY = 'strikeforce_progress_v2';
const LEGACY_STORAGE_KEY = 'strikeforce_progress_v1';
export const TOTAL_STAGES = 25;

const DEFAULT_PROGRESS: SaveProgress = {
  highScore: 0,
  unlockedStage: 1,
  highestUnlockedStage: 1,
  clearedStages: [],
  muted: false,
  difficulty: 'normal',
  theme: 'neon_cyber',
  campaignV2: true,
};

const memoryFallback = new Map<string, string>();

function readLocalFallback(key: string): unknown | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    const mem = memoryFallback.get(key);
    return mem ? JSON.parse(mem) : null;
  }
}

function writeLocalFallback(key: string, value: unknown): void {
  const serialized = JSON.stringify(value);
  memoryFallback.set(key, serialized);
  try {
    window.localStorage.setItem(key, serialized);
  } catch {
    // Sandboxed iframe fallback uses memoryFallback safely
  }
}

function normalizeDifficulty(val: unknown): DifficultyMode {
  return val === 'easy' || val === 'normal' || val === 'hard' ? val : 'normal';
}

function sanitizeProgress(raw: Partial<SaveProgress> | null): SaveProgress {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PROGRESS, clearedStages: [] };
  }

  const clearedStages = Array.isArray(raw.clearedStages)
    ? Array.from(new Set(raw.clearedStages.filter((n) => Number.isInteger(n) && n >= 1 && n <= TOTAL_STAGES))).sort(
        (a, b) => a - b,
      )
    : [];

  const maxCleared = clearedStages.length > 0 ? clearedStages[clearedStages.length - 1] : 0;
  const rawHighest = Number.isFinite(raw.highestUnlockedStage)
    ? Number(raw.highestUnlockedStage)
    : Number.isFinite(raw.unlockedStage)
      ? Number(raw.unlockedStage)
      : 1;

  // Migrate legacy v1 records (where unlockedStage defaulted to 8 with 0 cleared stages) cleanly to Stage 1
  const unlocked = raw.campaignV2
    ? Math.min(TOTAL_STAGES, Math.max(1, rawHighest, Math.min(TOTAL_STAGES, maxCleared + 1)))
    : Math.min(TOTAL_STAGES, Math.max(1, maxCleared + 1));

  return {
    highScore: Number.isFinite(raw.highScore) ? Math.max(0, Math.floor(Number(raw.highScore))) : 0,
    unlockedStage: unlocked,
    highestUnlockedStage: unlocked,
    clearedStages,
    muted: Boolean(raw.muted),
    difficulty: normalizeDifficulty(raw.difficulty),
    theme: normalizeThemeId(raw.theme),
    campaignV2: true,
  };
}

export async function loadProgress(): Promise<SaveProgress> {
  try {
    const storage = window.pillowfort?.storage;
    let raw: Partial<SaveProgress> | null = null;
    if (storage) {
      raw = await Promise.race([
        storage.get<Partial<SaveProgress> | null>(STORAGE_KEY, null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 600)),
      ]);
      if (!raw) {
        raw = await Promise.race([
          storage.get<Partial<SaveProgress> | null>(LEGACY_STORAGE_KEY, null),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 400)),
        ]);
      }
    }
    if (!raw) {
      raw =
        (readLocalFallback(STORAGE_KEY) as Partial<SaveProgress> | null) ??
        (readLocalFallback(LEGACY_STORAGE_KEY) as Partial<SaveProgress> | null);
    }
    return sanitizeProgress(raw);
  } catch {
    return { ...DEFAULT_PROGRESS, clearedStages: [] };
  }
}

export async function saveProgress(progress: SaveProgress): Promise<void> {
  const unlocked = Math.min(
    TOTAL_STAGES,
    Math.max(1, progress.highestUnlockedStage ?? progress.unlockedStage ?? 1),
  );
  const payload: SaveProgress = {
    highScore: Math.max(0, Math.floor(progress.highScore)),
    unlockedStage: unlocked,
    highestUnlockedStage: unlocked,
    clearedStages: Array.from(new Set(progress.clearedStages))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= TOTAL_STAGES)
      .sort((a, b) => a - b),
    muted: Boolean(progress.muted),
    difficulty: normalizeDifficulty(progress.difficulty),
    theme: normalizeThemeId(progress.theme),
    campaignV2: true,
  };

  // Always mirror to localStorage / in-memory fallback for standalone/APK installs
  writeLocalFallback(STORAGE_KEY, payload);

  try {
    const storage = window.pillowfort?.storage;
    if (storage) {
      await storage.set(STORAGE_KEY, payload);
    }
  } catch {
    // Fallback already written above
  }
}

export function setTouchControls(playing: boolean): void {
  const hasPlatformPad = Boolean(window.pillowfort?.gamepad);
  const customActive = retroController.syncVisibility(playing, hasPlatformPad);

  try {
    if (!playing || customActive) {
      window.pillowfort?.gamepad?.setControls(null);
      return;
    }
    window.pillowfort?.gamepad?.setControls({
      dpad: 'arrows',
      a: { label: 'JUMP', key: 'Space' },
      b: { label: 'FIRE', key: 'KeyJ' },
      x: { label: 'LOCK', key: 'ShiftLeft' },
      y: { label: 'SLIDE', key: 'KeyK' },
    });
  } catch {
    // Ignore when running outside platform runtime
  }
}
