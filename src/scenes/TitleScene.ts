import Phaser from 'phaser';
import { STAGES } from '../data/stages';
import { soundManager } from '../audio/SoundManager';
import { getSafeAreaInsets, requestImmersiveFullscreen, setTouchControls, saveProgress, TOTAL_STAGES } from '../platform';
import { sharedProgress } from './BootScene';
import { DIFFICULTY_MODES, DifficultyMode, ThemeId } from '../types';
import { normalizeThemeId, VISUAL_THEMES } from '../data/themes';
import { ensureThemeStageTextures } from '../graphics/PixelAtlas';
import { ThemeModal } from '../ui/ThemeModal';
import { gamepadManager } from '../input/GamepadManager';
import { GAME_CONFIG } from '../gameConfig';

export class TitleScene extends Phaser.Scene {
  private farBg!: Phaser.GameObjects.TileSprite;
  private themeMidBg!: Phaser.GameObjects.TileSprite;
  private skyGlow!: Phaser.GameObjects.Rectangle;
  private skyOrbPrimary!: Phaser.GameObjects.Arc;
  private skyOrbSecondary!: Phaser.GameObjects.Arc;
  private bgDimmer!: Phaser.GameObjects.Rectangle;
  private groundStrip!: Phaser.GameObjects.TileSprite;
  private hero!: Phaser.GameObjects.Image;
  private heroGun!: Phaser.GameObjects.Image;
  private weatherParticles: Array<{ rect: Phaser.GameObjects.Rectangle; vx: number; vy: number }> = [];
  private uiLayer!: Phaser.GameObjects.Container;
  private stageModal: Phaser.GameObjects.Container | null = null;
  private stageModalAct = 0; // 0..4 for compact paged view
  private themeModal: ThemeModal | null = null;
  private muteLabel!: Phaser.GameObjects.Text;
  private selectedMode: DifficultyMode = GAME_CONFIG.progression.defaultDifficulty;
  private activeTheme: ThemeId = GAME_CONFIG.progression.defaultTheme;
  private starting = false;
  private resizeHandler?: () => void;

  constructor() {
    super('TitleScene');
  }

  public init(): void {
    this.starting = false;
    this.stageModal = null;
    this.themeModal = null;
    this.weatherParticles = [];
    this.selectedMode = sharedProgress.difficulty ?? GAME_CONFIG.progression.defaultDifficulty;
    this.activeTheme = normalizeThemeId(sharedProgress.theme);
    const progStage = this.getProgressionStage();
    this.stageModalAct = Math.floor((progStage - 1) / 5);
  }

  private getProgressionStage(): number {
    return Math.min(
      TOTAL_STAGES,
      Math.max(
        GAME_CONFIG.progression.defaultStartStage,
        sharedProgress.highestUnlockedStage ?? sharedProgress.unlockedStage ?? GAME_CONFIG.progression.defaultStartStage,
      ),
    );
  }

  private getHighestUnlockedStage(): number {
    return GAME_CONFIG.progression.lockForwardStages ? this.getProgressionStage() : TOTAL_STAGES;
  }

  public refreshProgressUI(): void {
    if (!this.sys.isActive()) return;
    this.buildTitleUI();
    if (this.stageModal) {
      this.stageModal.destroy();
      this.stageModal = null;
      this.openStageSelect();
    }
    this.syncWindowState();
  }

  public create(): void {
    setTouchControls(false);
    ensureThemeStageTextures(this, this.activeTheme);

    const w = this.scale.width;
    const h = this.scale.height;
    const bgScale = h / 1024;
    const theme = VISUAL_THEMES[this.activeTheme];
    const suf = theme.heroSuffix;

    this.farBg = this.add
      .tileSprite(0, 0, Math.ceil(w / bgScale) + 4, 1024, 'bg_stage_1')
      .setOrigin(0, 0)
      .setScale(bgScale)
      .setTint(theme.bgTint);

    this.skyGlow = this.add
      .rectangle(w / 2, h * 0.25, w * 1.4, h * 0.55, theme.skyGlowColor, 0.14)
      .setDepth(1);
    this.skyOrbPrimary = this.add
      .circle(w * 0.78, h * 0.22, 46, theme.skyOrbColor, 0.35)
      .setDepth(1);
    this.skyOrbSecondary = this.add
      .circle(w * 0.68, h * 0.28, 22, theme.accent, 0.28)
      .setDepth(1);

    this.themeMidBg = this.add
      .tileSprite(0, 0, Math.ceil(w / bgScale) + 4, 1024, theme.parallaxKey)
      .setOrigin(0, 0)
      .setScale(bgScale)
      .setDepth(2);

    this.bgDimmer = this.add
      .rectangle(w / 2, h / 2, w * 2, h * 2, theme.atmosColor, theme.atmosAlpha + 0.04)
      .setDepth(3);

    this.rebuildWeatherParticles();

    const groundH = h < 480 ? 40 : 54;
    const groundTex = `tile_ground_1${suf}`;
    this.groundStrip = this.add
      .tileSprite(0, h - groundH, w, groundH, groundTex)
      .setOrigin(0, 0)
      .setDepth(5);

    const insets = getSafeAreaInsets();
    this.hero = this.add
      .image(Math.max(76 + insets.left, w * 0.14), h - groundH, `hero_base${suf}`)
      .setOrigin(0.5, 1)
      .setScale(h < 480 ? 0.28 : 0.32)
      .setDepth(6);
    this.heroGun = this.add
      .image(this.hero.x + 6, this.hero.y - (h < 480 ? 44 : 50), `hero_rifle${suf}`)
      .setOrigin(0.28, 0.5)
      .setScale(h < 480 ? 0.19 : 0.22)
      .setDepth(7);

    this.uiLayer = this.add.container(0, 0).setDepth(20);
    this.syncSkyOrbs();
    this.buildTitleUI();

    const unlockTitleAudio = () => {
      soundManager.unlock();
      soundManager.playBgm('title');
    };
    this.input.once('pointerdown', unlockTitleAudio);
    this.input.keyboard?.once('keydown', unlockTitleAudio);

    const startKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER);
    startKey?.on('down', () => {
      if (!this.stageModal && !this.themeModal) {
        this.launchStage(this.getHighestUnlockedStage());
      }
    });
    const spaceKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    spaceKey?.on('down', () => {
      if (!this.stageModal && !this.themeModal) {
        this.launchStage(this.getHighestUnlockedStage());
      }
    });
    const muteKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.M);
    muteKey?.on('down', () => this.toggleMute());

    this.resizeHandler = () => this.relayout();
    this.scale.on('resize', this.resizeHandler);
    this.events.once('shutdown', () => {
      if (this.resizeHandler) this.scale.off('resize', this.resizeHandler);
      if (this.themeModal) {
        this.themeModal.destroy();
        this.themeModal = null;
      }
    });

    this.syncWindowState();
  }

  private syncSkyOrbs(): void {
    const theme = VISUAL_THEMES[this.activeTheme];
    this.skyGlow?.setFillStyle(theme.skyGlowColor, this.activeTheme === 'neon_cyber' ? 0.08 : 0.18);
    if (this.activeTheme === 'solaris_desert') {
      this.skyOrbPrimary?.setVisible(true).setFillStyle(0xfef08a, 0.52).setRadius(44);
      this.skyOrbSecondary?.setVisible(true).setFillStyle(0xf97316, 0.36).setRadius(22);
    } else if (this.activeTheme === 'cryo_void') {
      this.skyOrbPrimary?.setVisible(true).setFillStyle(0x67e8f9, 0.24).setRadius(64);
      this.skyOrbSecondary?.setVisible(true).setFillStyle(0xa5f3fc, 0.2).setRadius(36);
    } else if (this.activeTheme === 'crimson_foundry') {
      this.skyOrbPrimary?.setVisible(true).setFillStyle(0xef4444, 0.26).setRadius(56);
      this.skyOrbSecondary?.setVisible(false);
    } else {
      this.skyOrbPrimary?.setVisible(false);
      this.skyOrbSecondary?.setVisible(false);
    }
  }

  private rebuildWeatherParticles(): void {
    this.weatherParticles.forEach((wp) => wp.rect.destroy());
    this.weatherParticles = [];
    const w = this.scale.width;
    const h = this.scale.height;
    const theme = VISUAL_THEMES[this.activeTheme];
    const kind = theme.weatherKind;
    const count = kind === 'sandstorm' || kind === 'blizzard' ? 28 : 20;

    for (let i = 0; i < count; i++) {
      const pw = kind === 'sandstorm' ? 16 + (i % 3) * 8 : kind === 'blizzard' ? 4 : 3;
      const ph = kind === 'sandstorm' ? 2 : kind === 'blizzard' ? 4 : 3;
      const rect = this.add
        .rectangle(Math.random() * w, Math.random() * h, pw, ph, theme.particleColor, kind === 'sandstorm' ? 0.42 : 0.6)
        .setDepth(4);
      const vx =
        kind === 'sandstorm'
          ? -220 - Math.random() * 120
          : kind === 'blizzard'
            ? -65 - Math.random() * 40
            : (Math.random() - 0.5) * 26;
      const vy =
        kind === 'blizzard'
          ? 52 + Math.random() * 44
          : kind === 'embers'
            ? -44 - Math.random() * 34
            : kind === 'sandstorm'
              ? 10 + Math.random() * 14
              : -18 - Math.random() * 18;
      this.weatherParticles.push({ rect, vx, vy });
    }
  }

  public applyTheme(themeId: ThemeId, persist = true): void {
    this.activeTheme = normalizeThemeId(themeId);
    ensureThemeStageTextures(this, this.activeTheme);
    if (persist) {
      sharedProgress.theme = this.activeTheme;
      saveProgress(sharedProgress).catch(() => {});
    }
    const theme = VISUAL_THEMES[this.activeTheme];
    const suf = theme.heroSuffix;

    if (this.farBg) this.farBg.setTint(theme.bgTint);
    if (this.themeMidBg) this.themeMidBg.setTexture(theme.parallaxKey);
    if (this.bgDimmer) this.bgDimmer.setFillStyle(theme.atmosColor, theme.atmosAlpha + 0.04);
    if (this.groundStrip) this.groundStrip.setTexture(`tile_ground_1${suf}`);
    if (this.hero) this.hero.setTexture(`hero_base${suf}`);
    if (this.heroGun) this.heroGun.setTexture(`hero_rifle${suf}`);
    this.syncSkyOrbs();
    this.rebuildWeatherParticles();

    this.buildTitleUI();
    this.syncWindowState();
  }

  private syncWindowState(): void {
    if (!window.game) return;
    const highest = this.getHighestUnlockedStage();
    window.game.state = {
      screen: 'title',
      difficulty: this.selectedMode,
      theme: this.activeTheme,
      stage: highest,
      stageName: STAGES[highest - 1].name,
      score: 0,
      highScore: sharedProgress.highScore,
      lives: DIFFICULTY_MODES[this.selectedMode].lives,
      weapon: 'pulse',
      weaponLevel: 1,
      bombs: 1,
      maxBombs: 5,
      onHoverbike: false,
      bossRush: false,
      miniBossActive: false,
      shield: false,
      bossActive: false,
      bossName: '',
      bossHp: 0,
      bossMaxHp: 1,
      gamepadConnected: gamepadManager.isConnected(),
      player: {
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        grounded: true,
        crouching: false,
        sliding: false,
        facing: 1,
        aimAngleDeg: 0,
      },
    };
  }

  public update(_time: number, delta: number): void {
    const dt = delta / 1000;
    const w = this.scale.width;
    const h = this.scale.height;

    this.farBg.tilePositionX += 24 * dt;
    this.themeMidBg.tilePositionX += 52 * dt;
    this.groundStrip.tilePositionX += 84 * dt;

    this.weatherParticles.forEach((wp) => {
      wp.rect.x += wp.vx * dt;
      wp.rect.y += wp.vy * dt;
      if (wp.rect.x < -20) wp.rect.x += w + 30;
      if (wp.rect.x > w + 20) wp.rect.x -= w + 30;
      if (wp.rect.y < -10) wp.rect.y += h + 20;
      if (wp.rect.y > h + 10) wp.rect.y -= h + 20;
    });

    const bob = Math.sin(_time * 0.004) * 2;
    const gunOffY = this.scale.height < 480 ? 44 : 50;
    this.heroGun.y = this.hero.y - gunOffY + bob;

    gamepadManager.update();
    const gpMenu = gamepadManager.getMenu();
    if (gpMenu.connected) {
      if (this.themeModal) {
        if (gpMenu.backJustPressed) {
          this.applyTheme(sharedProgress.theme ?? 'neon_cyber', false);
          this.themeModal.destroy();
          this.themeModal = null;
        }
      } else if (this.stageModal) {
        if (gpMenu.backJustPressed) {
          this.stageModal.destroy();
          this.stageModal = null;
        }
      } else {
        if (gpMenu.leftJustPressed || gpMenu.rightJustPressed) {
          const modes: DifficultyMode[] = ['easy', 'normal', 'hard'];
          const idx = modes.indexOf(this.selectedMode);
          const next = (idx + (gpMenu.rightJustPressed ? 1 : -1) + modes.length) % modes.length;
          this.selectMode(modes[next]);
        }
        if (gpMenu.confirmJustPressed) {
          this.launchStage(this.getHighestUnlockedStage());
        }
      }
    }
    if (window.game) {
      window.game.state.gamepadConnected = gpMenu.connected;
    }
  }

  private relayout(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const bgScale = h / 1024;
    const groundH = h < 480 ? 40 : 54;
    const insets = getSafeAreaInsets();
    this.farBg.setSize(Math.ceil(w / bgScale) + 4, 1024).setScale(bgScale);
    this.themeMidBg.setSize(Math.ceil(w / bgScale) + 4, 1024).setScale(bgScale);
    this.skyGlow.setPosition(w / 2, h * 0.25).setSize(w * 1.4, h * 0.55);
    this.skyOrbPrimary.setPosition(w * 0.78, h * 0.22);
    this.skyOrbSecondary.setPosition(w * 0.68, h * 0.28);
    this.bgDimmer.setPosition(w / 2, h / 2).setSize(w * 2, h * 2);
    this.groundStrip.setPosition(0, h - groundH).setSize(w, groundH);
    this.hero.setPosition(Math.max(76 + insets.left, w * 0.14), h - groundH).setScale(h < 480 ? 0.28 : 0.32);
    this.heroGun
      .setPosition(this.hero.x + 6, this.hero.y - (h < 480 ? 44 : 50))
      .setScale(h < 480 ? 0.19 : 0.22);
    this.buildTitleUI();
    if (this.stageModal) {
      this.stageModal.destroy();
      this.stageModal = null;
      this.openStageSelect();
    }
    if (this.themeModal) {
      const sel = this.themeModal.getSelectedTheme();
      this.themeModal.destroy();
      this.themeModal = null;
      this.openThemesModal(sel);
    }
  }

  private selectMode(mode: DifficultyMode): void {
    soundManager.unlock();
    soundManager.uiClick();
    this.selectedMode = mode;
    sharedProgress.difficulty = mode;
    saveProgress(sharedProgress).catch(() => {});
    this.syncWindowState();
    this.buildTitleUI();
    if (this.stageModal) {
      this.stageModal.destroy();
      this.stageModal = null;
      this.openStageSelect();
    }
  }

  private buildTitleUI(): void {
    this.uiLayer.removeAll(true);
    const w = this.scale.width;
    const h = this.scale.height;
    const compact = w < 640 || h < 500;
    const shortMobile = h < 480;
    const theme = VISUAL_THEMES[this.activeTheme];
    const highestUnlocked = this.getHighestUnlockedStage();
    const insets = getSafeAreaInsets();
    const padTop = Math.max(shortMobile ? 8 : 16, Math.round(insets.top) + 4);
    const padLeft = Math.max(compact ? 12 : 20, Math.round(insets.left) + 8);
    const padRight = Math.max(compact ? 12 : 20, Math.round(insets.right) + 8);

    const hiText = this.add
      .text(padLeft, padTop, `HIGH SCORE ${String(sharedProgress.highScore).padStart(6, '0')}`, {
        fontFamily: 'Silkscreen, monospace',
        fontSize: compact ? '11px' : '15px',
        fontStyle: 'bold',
        color: '#facc15',
        backgroundColor: '#09111ecc',
        padding: { x: 8, y: shortMobile ? 4 : 6 },
      })
      .setDepth(21);
    this.uiLayer.add(hiText);

    const muteBtnH = shortMobile ? 28 : 34;
    const muteBtn = this.makeButton(
      w - padRight - 56,
      padTop + muteBtnH / 2,
      112,
      muteBtnH,
      soundManager.isMuted() ? 'AUDIO: OFF' : 'AUDIO: ON',
      0x1e293b,
      '#e2e8f0',
      () => this.toggleMute(),
      shortMobile ? '11px' : '12px',
    );
    this.muteLabel = muteBtn.label;
    this.uiLayer.add(muteBtn.container);

    const topBarBottom = padTop + Math.max(hiText.height, muteBtnH);
    const panelW = Math.min(w - padLeft - padRight, 650);
    const panelH = shortMobile ? 70 : compact ? 102 : 132;
    const centerY = shortMobile
      ? Math.max(topBarBottom + panelH / 2 + 8, h * 0.275)
      : Math.max(topBarBottom + panelH / 2 + 10, h * 0.265);

    const frame = this.add
      .rectangle(w / 2, centerY, panelW, panelH, theme.hudBg, 0.9)
      .setStrokeStyle(3, theme.accent);
    this.uiLayer.add(frame);

    const emblemScale = shortMobile ? 0.22 : compact ? 0.3 : 0.42;
    const titleFontSize = shortMobile ? '22px' : compact ? '26px' : '44px';
    const titleY = centerY - (shortMobile ? 10 : compact ? 15 : 20);

    const emblemImg = this.add
      .image(0, titleY, 'strikeforce_emblem')
      .setOrigin(0.5)
      .setScale(emblemScale);

    const titleTxt = this.add
      .text(0, titleY, 'STRIKEFORCE', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: titleFontSize,
        fontStyle: 'bold',
        color: '#e0f2fe',
        stroke: theme.accentHex,
        strokeThickness: shortMobile || compact ? 4 : 5,
      })
      .setOrigin(0.5);

    const gap = shortMobile || compact ? 8 : 14;
    const totalRowW = emblemImg.displayWidth + gap + titleTxt.width;
    const rowLeft = w / 2 - totalRowW / 2;
    emblemImg.setX(rowLeft + emblemImg.displayWidth / 2);
    titleTxt.setX(rowLeft + emblemImg.displayWidth + gap + titleTxt.width / 2);

    this.uiLayer.add([emblemImg, titleTxt]);

    const subTxt = this.add
      .text(w / 2, centerY + (shortMobile ? 17 : compact ? 23 : 32), '25-SECTOR ASSAULT // DEFEAT THE IRON SYNDICATE', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: shortMobile ? '9px' : compact ? '10px' : '13px',
        color: theme.accentHex,
        align: 'center',
        wordWrap: { width: panelW - 24 },
      })
      .setOrigin(0.5);
    this.uiLayer.add(subTxt);

    const modeBtnH = shortMobile ? 28 : compact ? 36 : 42;
    const modeY = shortMobile
      ? Math.max(centerY + panelH / 2 + modeBtnH / 2 + 10, h * 0.46)
      : h * 0.455;
    const modes: DifficultyMode[] = ['easy', 'normal', 'hard'];
    const modeGap = compact ? 8 : 12;
    const modeBtnW = Math.min(168, Math.floor((panelW - modeGap * 2) / 3));
    const modeStartX = w / 2 - (modeBtnW * 3 + modeGap * 2) / 2 + modeBtnW / 2;

    modes.forEach((m, idx) => {
      const meta = DIFFICULTY_MODES[m];
      const active = this.selectedMode === m;
      const bx = modeStartX + idx * (modeBtnW + modeGap);
      const labelStr = shortMobile || compact ? `${meta.label} (${meta.lives})` : `${meta.label} · ${meta.lives} LIVES`;
      const btn = this.makeButton(
        bx,
        modeY,
        modeBtnW,
        modeBtnH,
        labelStr,
        active ? 0x0f172a : 0x09111e,
        active ? meta.hex : '#94a3b8',
        () => this.selectMode(m),
        shortMobile || compact ? '10px' : '12px',
      );
      if (active) {
        btn.bg.setFillStyle(meta.color, 0.25).setStrokeStyle(3, meta.color);
      } else {
        btn.bg.setFillStyle(0x09111e, 0.85).setStrokeStyle(1, 0x334155);
      }
      this.uiLayer.add(btn.container);
    });

    const progStage = this.getProgressionStage();
    const primaryLabel = progStage > 1 ? `RESUME (STAGE ${progStage})` : 'START MISSION';
    const primaryTarget = progStage;

    if (shortMobile && w >= 520) {
      const btnY = Math.max(modeY + modeBtnH / 2 + 26, h * 0.64);
      const rowW = Math.min(w - padLeft - padRight, 600);
      const bGap = 8;
      const startW = Math.round(rowW * 0.30);
      const rushW = Math.round(rowW * 0.22);
      const selW = Math.round(rowW * 0.26);
      const thmW = Math.max(88, rowW - startW - rushW - selW - bGap * 3);
      let bx = w / 2 - (startW + rushW + selW + thmW + bGap * 3) / 2;

      const startBtn = this.makeButton(
        bx + startW / 2,
        btnY,
        startW,
        34,
        progStage > 1 ? `RESUME STG ${progStage}` : 'START',
        0x0284c7,
        '#ffffff',
        () => this.launchStage(primaryTarget),
        '11px',
      );
      startBtn.bg.setStrokeStyle(2, theme.accent);
      this.uiLayer.add(startBtn.container);
      bx += startW + bGap;

      const rushBtn = this.makeButton(
        bx + rushW / 2,
        btnY,
        rushW,
        34,
        'BOSS RUSH',
        0x991b1b,
        '#fef08a',
        () => this.launchBossRush(),
        '11px',
      );
      rushBtn.bg.setStrokeStyle(2, 0xf97316);
      this.uiLayer.add(rushBtn.container);
      bx += rushW + bGap;

      const selectBtn = this.makeButton(
        bx + selW / 2,
        btnY,
        selW,
        34,
        'STAGES (1-25)',
        0x1e293b,
        '#a5f3fc',
        () => this.openStageSelect(),
        '10px',
      );
      selectBtn.bg.setStrokeStyle(2, 0x38bdf8);
      this.uiLayer.add(selectBtn.container);
      bx += selW + bGap;

      const themeBtn = this.makeButton(
        bx + thmW / 2,
        btnY,
        thmW,
        34,
        'THEMES',
        theme.hudBg,
        theme.accentHex,
        () => this.openThemesModal(),
        '11px',
      );
      themeBtn.bg.setStrokeStyle(2, theme.accent);
      this.uiLayer.add(themeBtn.container);
    } else {
      const btnY = compact ? h * 0.565 : h * 0.575;
      const startBtn = this.makeButton(
        w / 2,
        btnY,
        320,
        44,
        primaryLabel,
        highestUnlocked > 1 ? 0x059669 : 0x0284c7,
        '#ffffff',
        () => this.launchStage(primaryTarget),
        compact ? '15px' : '17px',
      );
      startBtn.bg.setStrokeStyle(2, highestUnlocked > 1 ? 0x4ade80 : theme.accent);
      this.uiLayer.add(startBtn.container);

      const subGap = 8;
      const subBtnW = Math.min(168, Math.floor((panelW - subGap * 2) / 3));
      const subRowY = btnY + 50;

      const rushBtn = this.makeButton(
        w / 2 - subBtnW - subGap,
        subRowY,
        subBtnW,
        38,
        'BOSS RUSH',
        0x991b1b,
        '#fef08a',
        () => this.launchBossRush(),
        compact ? '11px' : '12px',
      );
      rushBtn.bg.setStrokeStyle(2, 0xf97316);
      this.uiLayer.add(rushBtn.container);

      const selectBtn = this.makeButton(
        w / 2,
        subRowY,
        subBtnW,
        38,
        'STAGES (1-25)',
        0x1e293b,
        '#a5f3fc',
        () => this.openStageSelect(),
        compact ? '10px' : '12px',
      );
      selectBtn.bg.setStrokeStyle(2, 0x38bdf8);
      this.uiLayer.add(selectBtn.container);

      const themeBtn = this.makeButton(
        w / 2 + subBtnW + subGap,
        subRowY,
        subBtnW,
        38,
        'THEMES',
        theme.hudBg,
        theme.accentHex,
        () => this.openThemesModal(),
        compact ? '11px' : '12px',
      );
      themeBtn.bg.setStrokeStyle(2, theme.accent);
      this.uiLayer.add(themeBtn.container);

      const progressInfo =
        highestUnlocked > 1
          ? `UNLOCKED: STAGE 1-${highestUnlocked}/25  •  THEME: ${theme.name}`
          : `ACTIVE THEME: ${theme.name} // ${theme.gearSummary}`;
      const themeHint = this.add
        .text(w / 2, subRowY + 42, progressInfo, {
          fontFamily: 'Silkscreen, monospace',
          fontSize: compact ? '9px' : '10px',
          color: theme.accentHex,
          backgroundColor: '#060d18eb',
          padding: { x: 10, y: 4 },
        })
        .setOrigin(0.5);
      this.uiLayer.add(themeHint);
    }

    const groundH = shortMobile ? 40 : 54;
    const controlsTxt = this.add
      .text(
        w / 2,
        h - groundH - (shortMobile ? 16 : 18),
        compact || shortMobile
          ? 'ARROWS: AIM • SPACE: JUMP • C/K: SLIDE • B/Q: BOMB • J/X: FIRE'
          : 'WASD/ARROWS: MOVE & AIM • SPACE/A: JUMP • C/K/Y: SLIDE • B/Q/L1: BOMB • J/X/CLICK: FIRE',
        {
          fontFamily: 'Silkscreen, monospace',
          fontSize: shortMobile ? '9px' : compact ? '10px' : '11px',
          color: '#cbd5e1',
          backgroundColor: '#060d18d8',
          padding: { x: 10, y: 4 },
          align: 'center',
          wordWrap: { width: w - padLeft - padRight },
        },
      )
      .setOrigin(0.5);
    this.uiLayer.add(controlsTxt);
  }

  private openThemesModal(initialOverride?: ThemeId): void {
    soundManager.unlock();
    soundManager.playBgm('title');
    soundManager.uiClick();
    if (this.themeModal) return;

    const savedBefore = normalizeThemeId(sharedProgress.theme);
    this.themeModal = new ThemeModal(this, {
      initialTheme: initialOverride ?? savedBefore,
      onPreview: (tid) => {
        this.applyTheme(tid, false);
      },
      onApply: (tid) => {
        this.applyTheme(tid, true);
        this.themeModal?.destroy();
        this.themeModal = null;
      },
      onClose: () => {
        this.applyTheme(savedBefore, false);
        this.themeModal?.destroy();
        this.themeModal = null;
      },
    });
  }

  private openStageSelect(): void {
    soundManager.unlock();
    soundManager.playBgm('title');
    soundManager.uiClick();
    if (this.stageModal) return;

    const w = this.scale.width;
    const h = this.scale.height;
    const highestUnlocked = this.getHighestUnlockedStage();
    const compact = w < 660 || h < 500;

    const modal = this.add.container(0, 0).setDepth(40);
    this.stageModal = modal;

    const backdrop = this.add.rectangle(w / 2, h / 2, w, h, 0x020617, 0.88).setInteractive();
    modal.add(backdrop);

    const boxW = Math.min(w - 24, 780);
    const boxH = Math.min(h - 20, compact ? 420 : 540);
    const box = this.add.rectangle(w / 2, h / 2, boxW, boxH, 0x0b1324, 0.98).setStrokeStyle(3, 0x22d3ee);
    modal.add(box);

    const topY = h / 2 - boxH / 2;
    const header = this.add
      .text(w / 2, topY + 22, `SELECT SECTOR (${highestUnlocked}/25 UNLOCKED)`, {
        fontFamily: 'Silkscreen, monospace',
        fontSize: w < 520 ? '13px' : '18px',
        fontStyle: 'bold',
        color: '#67e8f9',
      })
      .setOrigin(0.5);
    modal.add(header);

    const modes: DifficultyMode[] = ['easy', 'normal', 'hard'];
    const mGap = 8;
    const mBtnW = Math.min(180, Math.floor((boxW - 36 - mGap * 2) / 3));
    const mStartX = w / 2 - (mBtnW * 3 + mGap * 2) / 2 + mBtnW / 2;
    const mY = topY + 50;

    modes.forEach((m, idx) => {
      const meta = DIFFICULTY_MODES[m];
      const active = this.selectedMode === m;
      const btn = this.makeButton(
        mStartX + idx * (mBtnW + mGap),
        mY,
        mBtnW,
        26,
        `${meta.label}: ${meta.lives} LIVES`,
        active ? 0x0f172a : 0x09111e,
        active ? meta.hex : '#94a3b8',
        () => this.selectMode(m),
        w < 520 ? '9px' : '11px',
      );
      if (active) {
        btn.bg.setFillStyle(meta.color, 0.25).setStrokeStyle(2, meta.color);
      } else {
        btn.bg.setFillStyle(0x09111e, 0.85).setStrokeStyle(1, 0x334155);
      }
      modal.add(btn.container);
    });

    const lockHint = this.add
      .text(w / 2, h / 2 + boxH / 2 - 52, 'CLEAR PREVIOUS SECTORS TO UNLOCK HIGHER STAGES', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: w < 520 ? '8px' : '10px',
        color: '#94a3b8',
      })
      .setOrigin(0.5);
    modal.add(lockHint);

    if (!compact) {
      // Desktop: full 5x5 grid showing all 25 stages clearly with locks
      const cols = 5;
      const rows = 5;
      const padX = 16;
      const gap = 8;
      const cardW = Math.floor((boxW - padX * 2 - gap * (cols - 1)) / cols);
      const cardH = Math.floor((boxH - 148 - gap * (rows - 1)) / rows);
      const startX = w / 2 - boxW / 2 + padX + cardW / 2;
      const startY = topY + 78 + cardH / 2;

      STAGES.forEach((st, idx) => {
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        const cx = startX + c * (cardW + gap);
        const cy = startY + r * (cardH + gap);
        const unlocked = st.id <= highestUnlocked;
        const cleared = sharedProgress.clearedStages.includes(st.id);

        const fillCol = unlocked ? st.palette.skyBottom : 0x0f172a;
        const strokeCol = unlocked ? st.palette.accent : 0x334155;
        const card = this.add
          .rectangle(cx, cy, cardW, cardH, fillCol, unlocked ? 1 : 0.72)
          .setStrokeStyle(2, strokeCol)
          .setInteractive({ useHandCursor: unlocked });

        const stripe = this.add.rectangle(
          cx,
          cy - cardH / 2 + 5,
          cardW - 4,
          6,
          unlocked ? st.palette.accent : 0x334155,
        );

        const dirTag = st.direction === 'vertical' ? '↑' : '';
        const statusIcon = !unlocked ? '🔒' : cleared ? '★' : dirTag;
        const numLbl = this.add
          .text(cx - cardW / 2 + 6, cy - cardH / 2 + 12, `STG ${String(st.id).padStart(2, '0')}`, {
            fontFamily: 'Silkscreen, monospace',
            fontSize: '9px',
            fontStyle: 'bold',
            color: !unlocked ? '#64748b' : cleared ? '#facc15' : st.palette.accentHex,
          })
          .setOrigin(0, 0);

        const badgeLbl = this.add
          .text(cx + cardW / 2 - 6, cy - cardH / 2 + 12, statusIcon, {
            fontFamily: 'Silkscreen, monospace',
            fontSize: '9px',
            fontStyle: 'bold',
            color: !unlocked ? '#f87171' : cleared ? '#facc15' : '#67e8f9',
          })
          .setOrigin(1, 0);

        const nameLbl = this.add
          .text(cx, cy + 5, st.name, {
            fontFamily: 'Silkscreen, monospace',
            fontSize: cardW < 130 ? '8px' : '9px',
            fontStyle: 'bold',
            color: unlocked ? '#f8fafc' : '#64748b',
            align: 'center',
            wordWrap: { width: cardW - 10 },
          })
          .setOrigin(0.5);

        const footLbl = this.add
          .text(cx, cy + cardH / 2 - 10, !unlocked ? 'LOCKED' : st.direction === 'vertical' ? 'CLIMB' : 'ASSAULT', {
            fontFamily: 'Silkscreen, monospace',
            fontSize: '8px',
            color: !unlocked ? '#ef4444' : '#94a3b8',
          })
          .setOrigin(0.5);

        if (unlocked) {
          card.on('pointerover', () => card.setStrokeStyle(3, 0xffffff));
          card.on('pointerout', () => card.setStrokeStyle(2, st.palette.accent));
          card.on('pointerdown', () => this.launchStage(st.id));
        } else {
          card.on('pointerdown', () => {
            soundManager.uiClick();
            lockHint.setText(`STAGE ${st.id} IS LOCKED — COMPLETE STAGE ${st.id - 1} FIRST`).setColor('#f87171');
          });
        }

        modal.add([card, stripe, numLbl, badgeLbl, nameLbl, footLbl]);
      });
    } else {
      // Compact/Mobile: 5 Act tabs (5 stages per Act) so cards never clip or overlap
      const actCount = 5;
      const tabGap = 6;
      const tabW = Math.floor((boxW - 32 - tabGap * (actCount - 1)) / actCount);
      const tabStartX = w / 2 - boxW / 2 + 16 + tabW / 2;
      const tabY = topY + 84;

      for (let a = 0; a < actCount; a++) {
        const sStart = a * 5 + 1;
        const sEnd = sStart + 4;
        const active = this.stageModalAct === a;
        const tabBtn = this.makeButton(
          tabStartX + a * (tabW + tabGap),
          tabY,
          tabW,
          26,
          `${sStart}-${sEnd}`,
          active ? 0x0284c7 : 0x1e293b,
          active ? '#ffffff' : '#94a3b8',
          () => {
            soundManager.uiClick();
            this.stageModalAct = a;
            modal.destroy();
            this.stageModal = null;
            this.openStageSelect();
          },
          '10px',
        );
        if (active) tabBtn.bg.setStrokeStyle(2, 0x67e8f9);
        modal.add(tabBtn.container);
      }

      const slice = STAGES.slice(this.stageModalAct * 5, this.stageModalAct * 5 + 5);
      const cols = w < 480 ? 2 : 3;
      const rows = Math.ceil(slice.length / cols);
      const padX = 16;
      const gap = 8;
      const cardW = Math.floor((boxW - padX * 2 - gap * (cols - 1)) / cols);
      const cardH = Math.floor((boxH - 180 - gap * (rows - 1)) / rows);
      const startX = w / 2 - boxW / 2 + padX + cardW / 2;
      const startY = topY + 112 + cardH / 2;

      slice.forEach((st, idx) => {
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        const cx = startX + c * (cardW + gap);
        const cy = startY + r * (cardH + gap);
        const unlocked = st.id <= highestUnlocked;
        const cleared = sharedProgress.clearedStages.includes(st.id);

        const card = this.add
          .rectangle(cx, cy, cardW, cardH, unlocked ? st.palette.skyBottom : 0x0f172a, unlocked ? 1 : 0.72)
          .setStrokeStyle(2, unlocked ? st.palette.accent : 0x334155)
          .setInteractive({ useHandCursor: unlocked });

        const stripe = this.add.rectangle(
          cx,
          cy - cardH / 2 + 5,
          cardW - 4,
          7,
          unlocked ? st.palette.accent : 0x334155,
        );
        const numLbl = this.add
          .text(cx - cardW / 2 + 8, cy - cardH / 2 + 14, `STAGE ${st.id}${cleared ? ' ★' : ''}`, {
            fontFamily: 'Silkscreen, monospace',
            fontSize: '9px',
            fontStyle: 'bold',
            color: !unlocked ? '#64748b' : cleared ? '#facc15' : st.palette.accentHex,
          })
          .setOrigin(0, 0);

        const nameLbl = this.add
          .text(cx, cy + 2, st.name, {
            fontFamily: 'Silkscreen, monospace',
            fontSize: '10px',
            fontStyle: 'bold',
            color: unlocked ? '#f8fafc' : '#64748b',
            align: 'center',
            wordWrap: { width: cardW - 12 },
          })
          .setOrigin(0.5);

        const footLbl = this.add
          .text(cx, cy + cardH / 2 - 12, !unlocked ? '🔒 LOCKED' : st.direction === 'vertical' ? '↑ CLIMB' : 'ASSAULT', {
            fontFamily: 'Silkscreen, monospace',
            fontSize: '8px',
            color: !unlocked ? '#f87171' : '#cbd5e1',
          })
          .setOrigin(0.5);

        if (unlocked) {
          card.on('pointerdown', () => this.launchStage(st.id));
        } else {
          card.on('pointerdown', () => {
            soundManager.uiClick();
            lockHint.setText(`STAGE ${st.id} LOCKED — COMPLETE STAGE ${st.id - 1} FIRST`).setColor('#f87171');
          });
        }

        modal.add([card, stripe, numLbl, nameLbl, footLbl]);
      });
    }

    const closeBtn = this.makeButton(
      w / 2,
      h / 2 + boxH / 2 - 24,
      140,
      30,
      'BACK',
      0x334155,
      '#ffffff',
      () => {
        soundManager.uiClick();
        modal.destroy();
        this.stageModal = null;
      },
      '13px',
    );
    modal.add(closeBtn.container);
  }

  private toggleMute(): void {
    soundManager.unlock();
    const muted = soundManager.toggleMute();
    if (!muted) {
      soundManager.playBgm('title');
    }
    sharedProgress.muted = muted;
    saveProgress(sharedProgress).catch(() => {});
    if (this.muteLabel) {
      this.muteLabel.setText(muted ? 'AUDIO: OFF' : 'AUDIO: ON');
    }
    soundManager.uiClick();
  }

  public launchStage(stageNum: number): void {
    if (this.starting) return;
    const highest = this.getHighestUnlockedStage();
    const clamped = Math.min(highest, Math.max(1, stageNum));
    this.starting = true;
    requestImmersiveFullscreen();
    soundManager.unlock();
    soundManager.uiClick();
    const mode = this.selectedMode;
    this.scene.start('GameScene', {
      stageId: clamped,
      difficulty: mode,
      score: 0,
      lives: DIFFICULTY_MODES[mode].lives,
      weapon: GAME_CONFIG.player.defaultWeapon,
      weaponLevel: GAME_CONFIG.player.defaultWeaponLevel,
      bombs: GAME_CONFIG.player.defaultBombs,
      shield: GAME_CONFIG.player.defaultShield,
      bossRush: false,
    });
  }

  public launchBossRush(): void {
    if (this.starting) return;
    this.starting = true;
    requestImmersiveFullscreen();
    soundManager.unlock();
    soundManager.uiClick();
    const mode = this.selectedMode;
    this.scene.start('GameScene', {
      stageId: 1,
      difficulty: mode,
      score: 0,
      lives: DIFFICULTY_MODES[mode].lives,
      weapon: GAME_CONFIG.player.defaultWeapon,
      weaponLevel: GAME_CONFIG.player.defaultWeaponLevel,
      bombs: GAME_CONFIG.player.bossRushStartingBombs,
      shield: GAME_CONFIG.player.defaultShield,
      bossRush: true,
    });
  }

  private makeButton(
    x: number,
    y: number,
    w: number,
    h: number,
    text: string,
    fill: number,
    color: string,
    onClick: () => void,
    fontSize = '16px',
  ): { container: Phaser.GameObjects.Container; bg: Phaser.GameObjects.Rectangle; label: Phaser.GameObjects.Text } {
    const container = this.add.container(x, y);
    const bg = this.add.rectangle(0, 0, w, h, fill).setStrokeStyle(2, 0x94a3b8).setInteractive({ useHandCursor: true });
    const label = this.add
      .text(0, 0, text, {
        fontFamily: 'Silkscreen, monospace',
        fontSize,
        fontStyle: 'bold',
        color,
      })
      .setOrigin(0.5);

    bg.on('pointerover', () => bg.setFillStyle(fill, 0.85).setScale(1.03));
    bg.on('pointerout', () => bg.setFillStyle(fill, 1).setScale(1));
    bg.on('pointerdown', onClick);
    container.add([bg, label]);
    return { container, bg, label };
  }
}
