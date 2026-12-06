import { DifficultyMode, SaveProgress } from './types';
import { normalizeThemeId } from './data/themes';
import { retroController } from './ui/RetroController';
import { GAME_CONFIG } from './gameConfig';

const STORAGE_KEY = 'strikeforce_progress_v2';
const LEGACY_STORAGE_KEY = 'strikeforce_progress_v1';
export const TOTAL_STAGES = GAME_CONFIG.progression.totalStages;

const DEFAULT_PROGRESS: SaveProgress = {
  highScore: 0,
  unlockedStage: GAME_CONFIG.progression.defaultStartStage,
  highestUnlockedStage: GAME_CONFIG.progression.defaultStartStage,
  clearedStages: [],
  muted: false,
  difficulty: GAME_CONFIG.progression.defaultDifficulty,
  theme: GAME_CONFIG.progression.defaultTheme,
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

export function isTouchViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

export function isAnyTouchPadActive(): boolean {
  if (retroController.isCustomActive()) return true;
  return Boolean(window.pillowfort?.gamepad) && isTouchViewport();
}

export function getSafeAreaInsets(): { top: number; right: number; bottom: number; left: number } {
  if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  try {
    const cs = getComputedStyle(document.documentElement);
    const parse = (prop: string): number => {
      const val = parseFloat(cs.getPropertyValue(prop));
      return Number.isFinite(val) && val > 0 ? val : 0;
    };
    return {
      top: parse('--sat'),
      right: parse('--sar'),
      bottom: parse('--sab'),
      left: parse('--sal'),
    };
  } catch {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
}

export function requestImmersiveFullscreen(): void {
  if (typeof window === 'undefined' || !isTouchViewport()) return;
  try {
    if (window.self !== window.top) return;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
    };
    if (doc.fullscreenElement || doc.webkitFullscreenElement) return;
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (typeof el.requestFullscreen === 'function') {
      const p = el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } else if (typeof el.webkitRequestFullscreen === 'function') {
      el.webkitRequestFullscreen();
    }
    const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    if (orient && typeof orient.lock === 'function') {
      orient.lock('landscape').catch(() => {});
    }
  } catch {
    // Ignore when fullscreen or orientation lock is unsupported
  }
}
