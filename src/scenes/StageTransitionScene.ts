import Phaser from 'phaser';
import { STAGES } from '../data/stages';
import { setTouchControls } from '../platform';
import { soundManager } from '../audio/SoundManager';
import { DifficultyMode, ThemeId, WeaponType } from '../types';
import { VISUAL_THEMES, normalizeThemeId } from '../data/themes';
import { sharedProgress } from './BootScene';
import { GAME_CONFIG } from '../gameConfig';

export interface StageTransitionData {
  completedStageId: number;
  nextStageId: number;
  stageBonus: number;
  difficulty: DifficultyMode;
  score: number;
  lives: number;
  weapon: WeaponType;
  weaponLevel: 1 | 2 | 3;
  bombs: number;
  shield: boolean;
  bossRush: boolean;
}

export class StageTransitionScene extends Phaser.Scene {
  private static readonly DURATION_MS = GAME_CONFIG.timing.stageTransitionDurationMs;

  private dataPayload!: StageTransitionData;
  private elapsedMs = 0;
  private launching = false;
  private resizeHandler?: () => void;

  private bgRect!: Phaser.GameObjects.Rectangle;
  private gridGraphics!: Phaser.GameObjects.Graphics;
  private cardBg!: Phaser.GameObjects.Rectangle;
  private companyLogo!: Phaser.GameObjects.Image;
  private companyLabel!: Phaser.GameObjects.Text;
  private gameLogo!: Phaser.GameObjects.Image;
  private gameLabel!: Phaser.GameObjects.Text;
  private badgeText!: Phaser.GameObjects.Text;
  private completedText!: Phaser.GameObjects.Text;
  private bonusText!: Phaser.GameObjects.Text;
  private dividerLine!: Phaser.GameObjects.Rectangle;
  private startingText!: Phaser.GameObjects.Text;
  private nextMetaText!: Phaser.GameObjects.Text;
  private progressTrack!: Phaser.GameObjects.Rectangle;
  private progressFill!: Phaser.GameObjects.Rectangle;
  private countdownText!: Phaser.GameObjects.Text;
  private fadeOverlay!: Phaser.GameObjects.Rectangle;

  constructor() {
    super('StageTransitionScene');
  }

  public init(data: StageTransitionData): void {
    const defDiff = GAME_CONFIG.progression.defaultDifficulty;
    this.dataPayload = {
      completedStageId: data?.completedStageId ?? 1,
      nextStageId: data?.nextStageId ?? 2,
      stageBonus: data?.stageBonus ?? GAME_CONFIG.scoring.stageClearBaseBonus + GAME_CONFIG.scoring.stageClearPerStageBonus,
      difficulty: data?.difficulty ?? defDiff,
      score: data?.score ?? 0,
      lives: data?.lives ?? GAME_CONFIG.difficulty.livesByMode[defDiff],
      weapon: data?.weapon ?? GAME_CONFIG.player.defaultWeapon,
      weaponLevel: data?.weaponLevel ?? GAME_CONFIG.player.defaultWeaponLevel,
      bombs: data?.bombs ?? GAME_CONFIG.player.defaultBombs,
      shield: Boolean(data?.shield ?? GAME_CONFIG.player.defaultShield),
      bossRush: Boolean(data?.bossRush),
    };
    this.elapsedMs = 0;
    this.launching = false;
  }

  public create(): void {
    setTouchControls(false);
    soundManager.playBgm('none');

    if (window.game) {
      window.game.state.screen = 'transition';
      window.game.state.stage = this.dataPayload.nextStageId;
      window.game.state.score = this.dataPayload.score;
      window.game.state.lives = this.dataPayload.lives;
    }

    const themeId: ThemeId = normalizeThemeId(sharedProgress.theme);
    const theme = VISUAL_THEMES[themeId];
    const nextStage = STAGES[Math.min(STAGES.length - 1, Math.max(0, this.dataPayload.nextStageId - 1))];
    const accentColor = nextStage.palette.accent;
    const accentHex = nextStage.palette.accentHex;

    const w = this.scale.width;
    const h = this.scale.height;

    this.bgRect = this.add.rectangle(w / 2, h / 2, w * 2, h * 2, 0x050914, 1).setDepth(0);
    this.gridGraphics = this.add.graphics().setDepth(1);

    this.cardBg = this.add
      .rectangle(w / 2, h / 2, 680, 380, theme.hudBg, 0.94)
      .setStrokeStyle(3, accentColor)
      .setDepth(5);

    // Company logo (SG AI) + Game logo (StrikeForce S/F)
    this.companyLogo = this.add.image(0, 0, 'company_logo').setOrigin(0.5).setDepth(10);
    this.companyLabel = this.add
      .text(0, 0, 'SG AI', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#cbd5e1',
      })
      .setOrigin(0.5)
      .setDepth(10);

    this.gameLogo = this.add.image(0, 0, 'strikeforce_emblem').setOrigin(0.5).setDepth(10);
    this.gameLabel = this.add
      .text(0, 0, 'STRIKEFORCE', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: theme.accentHex,
      })
      .setOrigin(0.5)
      .setDepth(10);

    this.badgeText = this.add
      .text(w / 2, 0, this.dataPayload.bossRush ? 'BOSS RUSH // TARGET ELIMINATED' : 'SECTOR BRIEFING // MISSION TRANSITION', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#94a3b8',
      })
      .setOrigin(0.5)
      .setDepth(10);

    this.completedText = this.add
      .text(w / 2, 0, `STAGE ${this.dataPayload.completedStageId} COMPLETED`, {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#4ade80',
        stroke: '#020617',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(10);

    this.bonusText = this.add
      .text(
        w / 2,
        0,
        `CLEAR BONUS +${this.dataPayload.stageBonus}  •  SCORE ${String(this.dataPayload.score).padStart(6, '0')}  •  LIVES ${this.dataPayload.lives}`,
        {
          fontFamily: 'Silkscreen, monospace',
          fontSize: '12px',
          color: '#facc15',
        },
      )
      .setOrigin(0.5)
      .setDepth(10);

    this.dividerLine = this.add.rectangle(w / 2, 0, 420, 2, accentColor, 0.7).setDepth(9);

    this.startingText = this.add
      .text(w / 2, 0, `STARTING STAGE ${this.dataPayload.nextStageId}`, {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#f8fafc',
        stroke: accentHex,
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(10);

    const dirLabel = nextStage.direction === 'vertical' ? 'VERTICAL ASCENT' : 'HORIZONTAL ASSAULT';
    this.nextMetaText = this.add
      .text(w / 2, 0, `${nextStage.name}  //  ${dirLabel}`, {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: accentHex,
      })
      .setOrigin(0.5)
      .setDepth(10);

    this.progressTrack = this.add.rectangle(w / 2, 0, 320, 6, 0x1e293b, 0.95).setDepth(10);
    this.progressFill = this.add.rectangle(w / 2 - 160, 0, 4, 6, accentColor, 1).setOrigin(0, 0.5).setDepth(11);

    this.countdownText = this.add
      .text(w / 2, 0, 'DEPLOYING IN 3.5s...', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '11px',
        color: '#cbd5e1',
      })
      .setOrigin(0.5)
      .setDepth(10);

    this.fadeOverlay = this.add.rectangle(w / 2, h / 2, w * 2, h * 2, 0x02040a, 1).setDepth(30);
    this.tweens.add({
      targets: this.fadeOverlay,
      alpha: 0,
      duration: 280,
      ease: 'Cubic.easeOut',
    });

    this.layout();

    this.resizeHandler = () => this.layout();
    this.scale.on('resize', this.resizeHandler);
    this.events.once('shutdown', () => {
      if (this.resizeHandler) {
        this.scale.off('resize', this.resizeHandler);
      }
    });
  }

  private layout(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const compact = w < 640 || h < 480;

    this.bgRect.setPosition(w / 2, h / 2).setSize(w * 2, h * 2);
    this.fadeOverlay.setPosition(w / 2, h / 2).setSize(w * 2, h * 2);

    this.gridGraphics.clear();
    this.gridGraphics.lineStyle(1, 0x1e293b, 0.28);
    const step = compact ? 34 : 48;
    for (let x = 0; x <= w; x += step) this.gridGraphics.lineBetween(x, 0, x, h);
    for (let y = 0; y <= h; y += step) this.gridGraphics.lineBetween(0, y, w, y);

    const cardW = Math.min(w - 28, 700);
    const cardH = Math.min(h - 24, compact ? 336 : 410);
    this.cardBg.setPosition(w / 2, h / 2).setSize(cardW, cardH);

    const topY = h / 2 - cardH / 2;

    // Top Dual Branding Row: SG AI Logo (Left) + StrikeForce Emblem (Right)
    const logoY = topY + (compact ? 38 : 50);
    const logoOffset = Math.min(cardW * 0.24, 155);
    const compScale = compact ? 0.1 : 0.14;
    const gameScale = compact ? 0.25 : 0.34;

    this.companyLogo.setPosition(w / 2 - logoOffset, logoY - 4).setScale(compScale);
    this.companyLabel.setPosition(w / 2 - logoOffset, logoY + (compact ? 25 : 34)).setFontSize(compact ? '9px' : '11px');

    this.gameLogo.setPosition(w / 2 + logoOffset, logoY - 4).setScale(gameScale);
    this.gameLabel.setPosition(w / 2 + logoOffset, logoY + (compact ? 25 : 34)).setFontSize(compact ? '9px' : '11px');

    this.badgeText
      .setPosition(w / 2, topY + (compact ? 84 : 108))
      .setFontSize(compact ? '9px' : '11px')
      .setWordWrapWidth(cardW - 32);

    this.completedText
      .setPosition(w / 2, topY + (compact ? 118 : 150))
      .setFontSize(compact ? '18px' : '28px')
      .setWordWrapWidth(cardW - 28);

    this.bonusText
      .setPosition(w / 2, topY + (compact ? 148 : 186))
      .setFontSize(compact ? '9px' : '12px')
      .setWordWrapWidth(cardW - 28);

    this.dividerLine.setPosition(w / 2, topY + (compact ? 170 : 214)).setSize(Math.min(cardW - 60, 480), 2);

    this.startingText
      .setPosition(w / 2, topY + (compact ? 202 : 252))
      .setFontSize(compact ? '17px' : '25px')
      .setWordWrapWidth(cardW - 28);

    this.nextMetaText
      .setPosition(w / 2, topY + (compact ? 234 : 288))
      .setFontSize(compact ? '10px' : '13px')
      .setWordWrapWidth(cardW - 32);

    const trackW = Math.min(cardW - 64, 340);
    const barY = h / 2 + cardH / 2 - (compact ? 42 : 52);
    this.progressTrack.setPosition(w / 2, barY).setSize(trackW, 6);
    this.progressFill.setPosition(w / 2 - trackW / 2, barY);

    this.countdownText
      .setPosition(w / 2, barY + (compact ? 18 : 22))
      .setFontSize(compact ? '9px' : '11px');
  }

  public update(_time: number, delta: number): void {
    if (this.launching) return;
    this.elapsedMs += delta;
    const progress = Phaser.Math.Clamp(this.elapsedMs / StageTransitionScene.DURATION_MS, 0, 1);

    const trackW = this.progressTrack.width;
    this.progressFill.width = Math.max(4, trackW * progress);

    const remaining = Math.max(0, (StageTransitionScene.DURATION_MS - this.elapsedMs) / 1000);
    this.countdownText.setText(`DEPLOYING IN ${remaining.toFixed(1)}s...`);

    if (this.elapsedMs >= StageTransitionScene.DURATION_MS - 260) {
      const fadeT = Phaser.Math.Clamp(
        (this.elapsedMs - (StageTransitionScene.DURATION_MS - 260)) / 260,
        0,
        1,
      );
      this.fadeOverlay.setAlpha(fadeT);
    }

    if (this.elapsedMs >= StageTransitionScene.DURATION_MS) {
      this.launching = true;
      this.scene.start('GameScene', {
        stageId: this.dataPayload.nextStageId,
        difficulty: this.dataPayload.difficulty,
        score: this.dataPayload.score,
        lives: this.dataPayload.lives,
        weapon: this.dataPayload.weapon,
        weaponLevel: this.dataPayload.weaponLevel,
        bombs: this.dataPayload.bombs,
        shield: this.dataPayload.shield,
        bossRush: this.dataPayload.bossRush,
      });
    }
  }
}
