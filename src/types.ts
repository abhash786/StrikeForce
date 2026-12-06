import { GAME_CONFIG } from './gameConfig';

export type WeaponType = 'pulse' | 'rapid' | 'spread' | 'laser' | 'homing';

export type PowerUpCode = 'R' | 'S' | 'L' | 'H' | 'B' | 'M';

export type MiniBossKind = 'juggernaut' | 'interceptor' | 'valkyrie';

export type GameScreen = 'splash' | 'title' | 'playing' | 'paused' | 'transition' | 'gameover' | 'victory';

export type DifficultyMode = 'easy' | 'normal' | 'hard';

export interface DifficultyMeta {
  id: DifficultyMode;
  label: string;
  shortLabel: string;
  lives: number;
  color: number;
  hex: string;
}

export const DIFFICULTY_MODES: Record<DifficultyMode, DifficultyMeta> = {
  easy: {
    id: 'easy',
    label: 'EASY',
    shortLabel: 'EASY',
    lives: GAME_CONFIG.difficulty.livesByMode.easy,
    color: 0x22c55e,
    hex: '#4ade80',
  },
  normal: {
    id: 'normal',
    label: 'NORMAL',
    shortLabel: 'NORM',
    lives: GAME_CONFIG.difficulty.livesByMode.normal,
    color: 0x38bdf8,
    hex: '#38bdf8',
  },
  hard: {
    id: 'hard',
    label: 'HARD',
    shortLabel: 'HARD',
    lives: GAME_CONFIG.difficulty.livesByMode.hard,
    color: 0xef4444,
    hex: '#f87171',
  },
};

export interface WeaponMeta {
  type: WeaponType;
  code: string;
  label: string;
  color: number;
  hex: string;
  fireCooldownMs: number;
}

export const WEAPONS: Record<WeaponType, WeaponMeta> = {
  pulse: {
    type: 'pulse',
    code: 'P',
    label: 'PULSE',
    color: 0x38bdf8,
    hex: '#38bdf8',
    fireCooldownMs: GAME_CONFIG.weaponCooldownMs.pulse,
  },
  rapid: {
    type: 'rapid',
    code: 'R',
    label: 'RAPID',
    color: 0x22d3ee,
    hex: '#22d3ee',
    fireCooldownMs: GAME_CONFIG.weaponCooldownMs.rapid,
  },
  spread: {
    type: 'spread',
    code: 'S',
    label: 'SPREAD',
    color: 0xf97316,
    hex: '#f97316',
    fireCooldownMs: GAME_CONFIG.weaponCooldownMs.spread,
  },
  laser: {
    type: 'laser',
    code: 'L',
    label: 'LASER',
    color: 0xe879f9,
    hex: '#e879f9',
    fireCooldownMs: GAME_CONFIG.weaponCooldownMs.laser,
  },
  homing: {
    type: 'homing',
    code: 'H',
    label: 'HOMING',
    color: 0xa3e635,
    hex: '#a3e635',
    fireCooldownMs: GAME_CONFIG.weaponCooldownMs.homing,
  },
};

export type HazardKind = 'steam' | 'acid' | 'magma' | 'wind' | 'laser_gate';

export type EnemyKind =
  | 'trooper'
  | 'turret'
  | 'drone'
  | 'shield_trooper'
  | 'jetpack'
  | 'acid_mutant'
  | 'elite_mech'
  | 'bio_pod'
  | 'mini_tank'
  | 'sniper';

export type StageMotif =
  | 'elevator'
  | 'foundry'
  | 'cryo'
  | 'towers'
  | 'storm'
  | 'skytrain'
  | 'quantum'
  | 'citadel'
  | 'jungle'
  | 'waterfall'
  | 'highlands'
  | 'fortress'
  | 'compound';

export type StageBgmTrack = 'stage' | 'jungle' | 'ascent' | 'fortress';

export interface PlatformDef {
  x: number;
  y: number;
  w: number; // width in px (multiple of 32)
  oneWay?: boolean;
  icy?: boolean;
  crumbling?: boolean;
  moving?: { dx: number; dy: number; speed: number };
}

export interface BarrelDef {
  x: number;
  y: number;
}

export interface HazardDef {
  kind: HazardKind;
  x: number;
  y: number;
  w: number;
  h: number;
  periodMs?: number;
}

export interface LandmineDef {
  x: number;
  y: number;
}

export interface BridgeDef {
  x: number;
  y: number;
  segments: number;
  segmentWidth?: number;
}

export interface EnemySpawnDef {
  kind: EnemyKind;
  x: number;
  y: number;
  patrolWidth?: number;
}

export interface StagePalette {
  skyTop: number;
  skyBottom: number;
  farColor: number;
  midColor: number;
  accent: number;
  accentHex: string;
  groundTop: number;
  groundFill: number;
  platformColor: number;
  hazardColor: number;
}

export type ThemeId = 'neon_cyber' | 'solaris_desert' | 'cryo_void' | 'crimson_foundry';

export interface ScriptedSupplyPodDef {
  x: number;
  y: number;
  code: PowerUpCode;
}

export interface AmbushDef {
  triggerX: number;
  triggerY?: number;
  title: string;
  subtitle: string;
  spawns: EnemySpawnDef[];
}

export interface MiniBossDef {
  triggerX: number;
  triggerY?: number;
  name: string;
  subtitle: string;
  kind: MiniBossKind;
  hp: number;
}

export interface HoverbikeZoneDef {
  startX: number;
  endX: number;
}

export interface StageConfig {
  id: number; // 1..25
  name: string;
  subtitle: string;
  bossName: string;
  bossSubtitle: string;
  direction: 'horizontal' | 'vertical';
  length: number; // world width
  worldHeight: number; // 450 for horizontal, 2800..4000 for vertical climbs
  arenaX: number;
  arenaY: number; // 0 for horizontal, top boss arena floor Y (396) for vertical
  spawnX?: number;
  spawnY?: number;
  bgKey: string;
  bgmTrack: StageBgmTrack;
  musicRate: number;
  palette: StagePalette;
  motif: StageMotif;
  frictionMultiplier: number; // < 1 for icy stages
  windForceX: number; // periodic wind push
  groundSegments: Array<{ x: number; w: number; y: number }>;
  bridges?: BridgeDef[];
  landmines?: LandmineDef[];
  barrels?: BarrelDef[];
  platforms: PlatformDef[];
  hazards: HazardDef[];
  enemies: EnemySpawnDef[];
  supplyPods?: ScriptedSupplyPodDef[];
  bombPickup?: { x: number; y: number };
  bombPickups?: Array<{ x: number; y: number }>;
  ambush?: AmbushDef;
  miniBoss?: MiniBossDef;
  hoverbikeZone?: HoverbikeZoneDef;
  arenaPlatforms: PlatformDef[];
}

export interface PlayerSnapshot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  crouching: boolean;
  sliding: boolean;
  facing: 1 | -1;
  aimAngleDeg: number;
}

export interface GameStateSnapshot {
  screen: GameScreen;
  difficulty: DifficultyMode;
  theme: ThemeId;
  stage: number;
  stageName: string;
  score: number;
  highScore: number;
  lives: number;
  weapon: WeaponType;
  weaponLevel: number;
  bombs: number;
  maxBombs: number;
  onHoverbike: boolean;
  bossRush: boolean;
  miniBossActive: boolean;
  shield: boolean;
  bossWarningActive?: boolean;
  bossActive: boolean;
  bossName: string;
  bossHp: number;
  bossMaxHp: number;
  gamepadConnected: boolean;
  player: PlayerSnapshot;
}

export interface GameHandle {
  state: GameStateSnapshot;
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  startStage?(stageNum: number, difficulty?: DifficultyMode): void;
  startBossRush?(difficulty?: DifficultyMode): void;
  toggleRetroPad?(): boolean;
  setTheme?(theme: ThemeId): void;
  phaser?: unknown;
}

export interface SaveProgress {
  highScore: number;
  unlockedStage: number;
  highestUnlockedStage: number;
  clearedStages: number[];
  muted: boolean;
  difficulty?: DifficultyMode;
  theme?: ThemeId;
  campaignV2?: boolean;
}

declare global {
  interface Window {
    game?: GameHandle;
    pillowfort?: {
      storage?: {
        get<T = unknown>(key: string, defaultValue?: T): Promise<T | null>;
        set<T>(key: string, value: T): Promise<T>;
        delete(key: string): Promise<void>;
        clear(): Promise<void>;
        keys(): Promise<string[]>;
        onAutoSave?(
          callback: (reason: string) => Record<string, unknown> | unknown | void | Promise<Record<string, unknown> | unknown | void>,
          options?: { intervalMs?: number; key?: string },
        ): () => void;
      };
      gamepad?: {
        setControls(controls: unknown): void;
      };
      multiplayer?: unknown;
    };
  }
}
