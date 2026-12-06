import type { DifficultyMode, ThemeId, WeaponType } from './types';

/**
 * Centralized StrikeForce configuration for debugging, balancing, and tuning.
 * Edit values here without hunting across scenes or entity classes.
 */
export const GAME_CONFIG = {
  timing: {
    /** Company logo splash screen total duration in milliseconds (default: 5000 = 5s). */
    splashDurationMs: 5000,
    /** Fade-out duration at the end of the company splash screen in milliseconds. */
    splashFadeOutMs: 650,
    /** Stage completion / next-stage transition screen duration in milliseconds (default: 3500 = 3.5s). */
    stageTransitionDurationMs: 3500,
    /** Boss warning siren alert duration in seconds before boss spawns. */
    bossWarningDurationSec: 2.7,
  },

  progression: {
    /** Total number of campaign stages. */
    totalStages: 25,
    /**
     * When true, forward stages remain locked until prior stages are cleared.
     * Set to false to unlock all stages immediately for debugging/testing.
     */
    lockForwardStages: true,
    /** Default stage launched on a fresh campaign start. */
    defaultStartStage: 1,
    /** Default difficulty mode for fresh profiles. */
    defaultDifficulty: 'normal' as DifficultyMode,
    /** Default visual theme for fresh profiles. */
    defaultTheme: 'neon_cyber' as ThemeId,
  },

  player: {
    /** Starting primary weapon type ('pulse' | 'rapid' | 'spread' | 'laser' | 'homing'). */
    defaultWeapon: 'pulse' as WeaponType,
    /** Starting weapon power level (1, 2, or 3). */
    defaultWeaponLevel: 1 as 1 | 2 | 3,
    /** Starting bomb count for standard campaign runs. */
    defaultBombs: 1,
    /** Starting bomb count for Boss Rush mode. */
    bossRushStartingBombs: 2,
    /** Maximum bombs the player can carry. */
    maxBombs: 5,
    /** Whether the player starts with an energy barrier shield. */
    defaultShield: false,
    /** Invulnerability duration right after spawning into a stage (ms). */
    spawnInvulnMs: 1500,
    /** Post-hit blinking invulnerability duration after taking damage (default: 5000 = 5s). */
    postHitInvulnMs: 5000,
    /** Invulnerability duration after respawning from a pitfall (ms). */
    pitfallRespawnInvulnMs: 5000,
    /** Whether taking damage resets upgraded weapons back to default pulse LV.1. */
    loseWeaponUpgradeOnHit: true,
  },

  movement: {
    /** Horizontal on-foot run speed (px/s). */
    runSpeed: 220,
    /** Jump vertical velocity magnitude (px/s). */
    jumpVelocity: 465,
    /** Jump vertical velocity magnitude while riding the hoverbike (px/s). */
    hoverbikeJumpVelocity: 515,
    /** Default forward cruise speed on hoverbike (px/s). */
    hoverbikeCruiseSpeed: 285,
    /** Slide maneuver active duration (ms). */
    slideDurationMs: 420,
    /** Slide cooldown between slides (ms). */
    slideCooldownMs: 680,
    /** Minimum cooldown between bomb throws (ms). */
    bombCooldownMs: 360,
    /** Mega-bomb explosion radius (px). */
    bombBlastRadius: 195,
    /** Mega-bomb explosion damage. */
    bombBlastDamage: 14,
  },

  difficulty: {
    /** Starting lives per difficulty mode. */
    livesByMode: {
      easy: 30,
      normal: 10,
      hard: 3,
    } as Record<DifficultyMode, number>,
  },

  scoring: {
    /** Score interval required to earn each 1-UP extra life. */
    extraLifeScoreStep: 1000,
    /** Maximum total lives cap. */
    maxLives: 99,
    /** Base score bonus awarded on stage clear (plus stageId * perStageBonus). */
    stageClearBaseBonus: 1000,
    /** Additional clear bonus multiplied by stage number. */
    stageClearPerStageBonus: 500,
    /** Score awarded for picking up a power-up capsule. */
    powerUpBonus: 200,
    /** Bonus score awarded when picking up a maxed weapon/bomb/shield. */
    maxedPickupBonus: 350,
  },

  weaponCooldownMs: {
    pulse: 175,
    rapid: 85,
    spread: 220,
    laser: 230,
    homing: 195,
  } as Record<WeaponType, number>,

  mobile: {
    /** Bottom viewport reserve ratio for custom RetroController touch controls. */
    customPadBottomReserveRatio: 0.33,
    /** Max bottom reserve in px for custom RetroController touch controls. */
    customPadMaxBottomReservePx: 126,
    /** Bottom viewport reserve ratio for platform touch-gamepad overlay. */
    platformPadBottomReserveRatio: 0.38,
    /** Max bottom reserve in px for platform touch-gamepad overlay. */
    platformPadMaxBottomReservePx: 144,
  },
};
