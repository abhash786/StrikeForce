import { DifficultyMode, SaveProgress } from './types';
import { normalizeThemeId } from './data/themes';
import { retroController } from './ui/RetroController';

const STORAGE_KEY = 'neon_vanguard_progress_v1';

const DEFAULT_PROGRESS: SaveProgress = {
  highScore: 0,
  unlockedStage: 8,
  clearedStages: [],
  muted: false,
  difficulty: 'normal',
  theme: 'neon_cyber',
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

export async function loadProgress(): Promise<SaveProgress> {
  try {
    const storage = window.pillowfort?.storage;
    const raw = storage
      ? await Promise.race([
          storage.get<Partial<SaveProgress> | null>(STORAGE_KEY, null),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 600)),
        ])
      : (readLocalFallback(STORAGE_KEY) as Partial<SaveProgress> | null);

    if (!raw || typeof raw !== 'object') {
      return { ...DEFAULT_PROGRESS, clearedStages: [] };
    }
    return {
      highScore: Number.isFinite(raw.highScore) ? Math.max(0, Number(raw.highScore)) : 0,
      unlockedStage: Number.isFinite(raw.unlockedStage)
        ? Math.min(8, Math.max(1, Number(raw.unlockedStage)))
        : 8,
      clearedStages: Array.isArray(raw.clearedStages)
        ? raw.clearedStages.filter((n) => Number.isInteger(n) && n >= 1 && n <= 8)
        : [],
      muted: Boolean(raw.muted),
      difficulty: normalizeDifficulty(raw.difficulty),
      theme: normalizeThemeId(raw.theme),
    };
  } catch {
    return { ...DEFAULT_PROGRESS, clearedStages: [] };
  }
}

export async function saveProgress(progress: SaveProgress): Promise<void> {
  const payload: SaveProgress = {
    highScore: Math.max(0, Math.floor(progress.highScore)),
    unlockedStage: Math.min(8, Math.max(1, progress.unlockedStage)),
    clearedStages: Array.from(new Set(progress.clearedStages)).sort((a, b) => a - b),
    muted: Boolean(progress.muted),
    difficulty: normalizeDifficulty(progress.difficulty),
    theme: normalizeThemeId(progress.theme),
  };
  try {
    const storage = window.pillowfort?.storage;
    if (storage) {
      await storage.set(STORAGE_KEY, payload);
    } else {
      writeLocalFallback(STORAGE_KEY, payload);
    }
  } catch {
    writeLocalFallback(STORAGE_KEY, payload);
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
