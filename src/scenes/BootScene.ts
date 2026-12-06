import Phaser from 'phaser';
import { buildAllProceduralTextures } from '../graphics/PixelAtlas';
import { loadProgress } from '../platform';
import { soundManager } from '../audio/SoundManager';
import { SaveProgress, ThemeId } from '../types';
import { THEME_ORDER } from '../data/themes';
import { GAME_CONFIG } from '../gameConfig';

export let sharedProgress: SaveProgress = {
  highScore: 0,
  unlockedStage: GAME_CONFIG.progression.defaultStartStage,
  highestUnlockedStage: GAME_CONFIG.progression.defaultStartStage,
  clearedStages: [],
  muted: false,
  difficulty: GAME_CONFIG.progression.defaultDifficulty,
  theme: GAME_CONFIG.progression.defaultTheme,
  campaignV2: true,
};

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  public preload(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const barW = Math.min(w - 64, 340);
    const barH = 14;
    const title = this.add
      .text(w / 2, h / 2 - 22, 'INITIALIZING STRIKEFORCE...', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '15px',
        color: '#22d3ee',
      })
      .setOrigin(0.5);
    const frame = this.add.rectangle(w / 2, h / 2 + 8, barW + 6, barH + 6, 0x0b1324).setStrokeStyle(2, 0x22d3ee);
    const fill = this.add.rectangle(w / 2 - barW / 2, h / 2 + 8, 4, barH, 0x38bdf8).setOrigin(0, 0.5);

    this.load.on('progress', (p: number) => {
      fill.width = Math.max(4, barW * p);
    });
    this.load.once('complete', () => {
      title.destroy();
      frame.destroy();
      fill.destroy();
    });

    // Company splash logo & StrikeForce S/F emblem
    this.load.image('company_logo', 'assets/ui/company-logo.png');
    this.load.image('strikeforce_emblem', 'assets/ui/strikeforce-emblem.png');

    // Stage backgrounds (original 8 + 5 new biome backdrops)
    for (let i = 1; i <= 8; i++) {
      this.load.image(`bg_stage_${i}`, `assets/backgrounds/stage_${i}_bg.png`);
    }
    this.load.image('bg_jungle', 'assets/backgrounds/bg_jungle.png');
    this.load.image('bg_waterfall', 'assets/backgrounds/bg_waterfall.png');
    this.load.image('bg_highlands', 'assets/backgrounds/bg_highlands.png');
    this.load.image('bg_fortress', 'assets/backgrounds/bg_fortress.png');
    this.load.image('bg_compound', 'assets/backgrounds/bg_compound.png');

    // Theme-specific horizontal parallax silhouette layers
    THEME_ORDER.forEach((tid: ThemeId) => {
      this.load.image(`theme_parallax_${tid}`, `assets/backgrounds/theme_parallax_${tid}.png`);
    });

    // Default (Neon Cyber) Hero sprites & running spritesheet
    this.load.image('hero_base', 'assets/sprites/hero_base.png');
    this.load.image('hero_jump', 'assets/sprites/hero_jump.png');
    this.load.image('hero_crouch', 'assets/sprites/hero_crouch.png');
    this.load.image('hero_slide', 'assets/sprites/hero_slide.png');
    this.load.image('hero_rifle', 'assets/sprites/hero_rifle.png');
    this.load.spritesheet('hero_run', 'assets/sprites/hero_run_8x4.png', {
      frameWidth: 512,
      frameHeight: 512,
    });

    // Alternate Theme Hero Outfits & Weapons
    const altThemes: Array<Exclude<ThemeId, 'neon_cyber'>> = ['solaris_desert', 'cryo_void', 'crimson_foundry'];
    altThemes.forEach((tid) => {
      this.load.image(`hero_base_${tid}`, `assets/sprites/hero_base_${tid}.png`);
      this.load.image(`hero_jump_${tid}`, `assets/sprites/hero_jump_${tid}.png`);
      this.load.image(`hero_crouch_${tid}`, `assets/sprites/hero_crouch_${tid}.png`);
      this.load.image(`hero_slide_${tid}`, `assets/sprites/hero_slide_${tid}.png`);
      this.load.image(`hero_rifle_${tid}`, `assets/sprites/hero_rifle_${tid}.png`);
      this.load.spritesheet(`hero_run_${tid}`, `assets/sprites/hero_run_${tid}_8x4.png`, {
        frameWidth: 256,
        frameHeight: 256,
      });
    });

    // Rogue faction enemies & supply pod
    this.load.image('enemy_trooper', 'assets/sprites/enemy_trooper.png');
    this.load.spritesheet('enemy_trooper_run', 'assets/sprites/enemy_trooper_run_8x4.png', {
      frameWidth: 512,
      frameHeight: 512,
    });
    this.load.image('enemy_shield_trooper', 'assets/sprites/enemy_shield_trooper.png');
    this.load.image('enemy_turret', 'assets/sprites/enemy_turret.png');
    this.load.image('enemy_mini_tank', 'assets/sprites/enemy_mini_tank.png');
    this.load.image('enemy_drone', 'assets/sprites/enemy_drone.png');
    this.load.image('enemy_jetpack', 'assets/sprites/enemy_jetpack.png');
    this.load.image('enemy_elite_mech', 'assets/sprites/enemy_elite_mech.png');
    this.load.image('enemy_acid_mutant', 'assets/sprites/enemy_acid_mutant.png');
    this.load.image('enemy_bio_pod', 'assets/sprites/enemy_bio_pod.png');
    this.load.image('enemy_sniper', 'assets/sprites/enemy_sniper.png');
    this.load.image('supply_pod', 'assets/sprites/supply_pod.png');

    // Distinct Boss Rigs (including custom Stage 3 Hydro-Guardian + Weak-Point Pods)
    this.load.image('boss_1_body', 'assets/sprites/boss_1_body.png');
    this.load.image('boss_2_dragon', 'assets/sprites/boss_2_dragon.png');
    this.load.spritesheet('boss_2_dragon_fly', 'assets/sprites/boss_2_dragon_fly_8x4.png', {
      frameWidth: 512,
      frameHeight: 512,
    });
    this.load.image('boss_3_body', 'assets/sprites/boss_3_body.png');
    this.load.image('boss_3_hydro_body', 'assets/sprites/boss_3_hydro_body.png');
    this.load.image('boss_3_hydro_pod', 'assets/sprites/boss_3_hydro_pod.png');
    this.load.image('boss_4_body', 'assets/sprites/boss_4_body.png');
    this.load.image('boss_5_body', 'assets/sprites/boss_5_body.png');
    this.load.image('boss_5_shield', 'assets/sprites/boss_5_shield.png');
    this.load.image('boss_6_body', 'assets/sprites/boss_6_body.png');
    this.load.image('boss_7_body', 'assets/sprites/boss_7_body.png');
    this.load.image('boss_8_titan', 'assets/sprites/boss_8_titan.png');
    this.load.image('boss_8_voidcore', 'assets/sprites/boss_8_voidcore.png');
  }

  public create(): void {
    buildAllProceduralTextures(this);

    if (!this.anims.exists('hero_sprint')) {
      this.anims.create({
        key: 'hero_sprint',
        frames: this.anims.generateFrameNumbers('hero_run', { start: 8, end: 15 }),
        frameRate: 14,
        repeat: -1,
      });
    }
    const altThemes: Array<Exclude<ThemeId, 'neon_cyber'>> = ['solaris_desert', 'cryo_void', 'crimson_foundry'];
    altThemes.forEach((tid) => {
      const animKey = `hero_sprint_${tid}`;
      if (!this.anims.exists(animKey)) {
        this.anims.create({
          key: animKey,
          frames: this.anims.generateFrameNumbers(`hero_run_${tid}`, { start: 8, end: 15 }),
          frameRate: 14,
          repeat: -1,
        });
      }
    });

    if (!this.anims.exists('trooper_sprint')) {
      this.anims.create({
        key: 'trooper_sprint',
        frames: this.anims.generateFrameNumbers('enemy_trooper_run', { start: 8, end: 15 }),
        frameRate: 11,
        repeat: -1,
      });
    }
    if (!this.anims.exists('dragon_flap')) {
      this.anims.create({
        key: 'dragon_flap',
        frames: this.anims.generateFrameNumbers('boss_2_dragon_fly', { start: 4, end: 19 }),
        frameRate: 12,
        repeat: -1,
      });
    }

    loadProgress()
      .then((prog) => {
        sharedProgress = prog;
        soundManager.setMuted(prog.muted);
        const ts = this.scene.get('TitleScene') as
          | { sys?: { isActive?: () => boolean }; applyTheme?: (t: any, persist?: boolean) => void; refreshProgressUI?: () => void }
          | undefined;
        if (ts?.sys?.isActive?.()) {
          if (prog.theme) ts.applyTheme?.(prog.theme, false);
          ts.refreshProgressUI?.();
        }
      })
      .catch(() => {});
    this.scene.start('SplashScene');
  }
}
