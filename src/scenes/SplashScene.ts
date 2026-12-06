import Phaser from 'phaser';
import { setTouchControls } from '../platform';
import { gamepadManager } from '../input/GamepadManager';
import { GAME_CONFIG } from '../gameConfig';

interface SparkParticle {
  rect: Phaser.GameObjects.Rectangle;
  vx: number;
  vy: number;
  baseAlpha: number;
  phase: number;
}

export class SplashScene extends Phaser.Scene {
  private static readonly DURATION_MS = GAME_CONFIG.timing.splashDurationMs;
  private static readonly FADE_OUT_START_MS = Math.max(
    0,
    GAME_CONFIG.timing.splashDurationMs - GAME_CONFIG.timing.splashFadeOutMs,
  );

  private elapsedMs = 0;
  private exiting = false;
  private resizeHandler?: () => void;

  private bgRect!: Phaser.GameObjects.Rectangle;
  private gridGraphics!: Phaser.GameObjects.Graphics;
  private vignetteTop!: Phaser.GameObjects.Rectangle;
  private vignetteBottom!: Phaser.GameObjects.Rectangle;
  private haloOuter!: Phaser.GameObjects.Arc;
  private haloInner!: Phaser.GameObjects.Arc;
  private ringOuter!: Phaser.GameObjects.Arc;
  private ringInner!: Phaser.GameObjects.Arc;
  private flareBar!: Phaser.GameObjects.Rectangle;
  private flareCore!: Phaser.GameObjects.Rectangle;
  private logo!: Phaser.GameObjects.Image;
  private sheenBand!: Phaser.GameObjects.Rectangle;
  private sheenBandThin!: Phaser.GameObjects.Rectangle;
  private presentsText!: Phaser.GameObjects.Text;
  private progressTrack!: Phaser.GameObjects.Rectangle;
  private progressFill!: Phaser.GameObjects.Rectangle;
  private skipText!: Phaser.GameObjects.Text;
  private fadeOverlay!: Phaser.GameObjects.Rectangle;
  private sparks: SparkParticle[] = [];

  private logoBaseScale = 0.5;
  private logoBaseY = 0;

  constructor() {
    super('SplashScene');
  }

  public init(): void {
    this.elapsedMs = 0;
    this.exiting = false;
    this.sparks = [];
  }

  public create(): void {
    setTouchControls(false);

    if (window.game) {
      window.game.state.screen = 'splash';
    }

    const w = this.scale.width;
    const h = this.scale.height;

    this.bgRect = this.add.rectangle(w / 2, h / 2, w * 2, h * 2, 0x04070f, 1).setDepth(0);
    this.gridGraphics = this.add.graphics().setDepth(1);

    this.vignetteTop = this.add.rectangle(w / 2, 0, w * 2, Math.max(80, h * 0.16), 0x02040a, 0.72).setOrigin(0.5, 0).setDepth(2);
    this.vignetteBottom = this.add.rectangle(w / 2, h, w * 2, Math.max(80, h * 0.16), 0x02040a, 0.78).setOrigin(0.5, 1).setDepth(2);

    this.haloOuter = this.add
      .circle(w / 2, h * 0.45, 220, 0x1e3a5f, 0.0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3);
    this.haloInner = this.add
      .circle(w / 2, h * 0.45, 130, 0x38bdf8, 0.0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(4);

    this.ringOuter = this.add
      .circle(w / 2, h * 0.45, 145, 0x000000, 0)
      .setStrokeStyle(1.5, 0x64748b, 0.25)
      .setDepth(5);
    this.ringInner = this.add
      .circle(w / 2, h * 0.45, 110, 0x000000, 0)
      .setStrokeStyle(1.5, 0x38bdf8, 0.35)
      .setDepth(5);

    this.flareBar = this.add
      .rectangle(w / 2, h * 0.45, 10, 3, 0x38bdf8, 0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(6);
    this.flareCore = this.add
      .rectangle(w / 2, h * 0.45, 10, 1.5, 0xe0f2fe, 0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(7);

    // Drifting metallic studio dust/sparks
    for (let i = 0; i < 26; i++) {
      const sz = i % 3 === 0 ? 3 : 2;
      const col = i % 4 === 0 ? 0x38bdf8 : 0xcbd5e1;
      const baseAlpha = 0.18 + (i % 5) * 0.08;
      const rect = this.add
        .rectangle(Math.random() * w, Math.random() * h, sz, sz, col, baseAlpha)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(8);
      this.sparks.push({
        rect,
        vx: (Math.random() - 0.5) * 14,
        vy: -12 - Math.random() * 24,
        baseAlpha,
        phase: Math.random() * Math.PI * 2,
      });
    }

    this.logo = this.add
      .image(w / 2, h * 0.45, 'company_logo')
      .setOrigin(0.5)
      .setAlpha(0)
      .setDepth(10);

    // Metallic diagonal light sweep bands across the logo
    this.sheenBand = this.add
      .rectangle(w / 2 - 260, h * 0.45, 36, 280, 0xe0f2fe, 0)
      .setAngle(24)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(11);
    this.sheenBandThin = this.add
      .rectangle(w / 2 - 238, h * 0.45, 10, 280, 0x38bdf8, 0)
      .setAngle(24)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(11);

    this.presentsText = this.add
      .text(w / 2, h * 0.72, 'SG AI  //  INTERACTIVE ENTERTAINMENT', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#cbd5e1',
        letterSpacing: 3,
      })
      .setOrigin(0.5)
      .setAlpha(0)
      .setDepth(12);

    this.progressTrack = this.add
      .rectangle(w / 2, h - 52, 220, 3, 0x1e293b, 0.9)
      .setDepth(12);
    this.progressFill = this.add
      .rectangle(w / 2 - 110, h - 52, 2, 3, 0x38bdf8, 0.95)
      .setOrigin(0, 0.5)
      .setDepth(13);

    this.skipText = this.add
      .text(w / 2, h - 28, 'TAP OR PRESS ANY KEY TO SKIP', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '10px',
        color: '#64748b',
      })
      .setOrigin(0.5)
      .setAlpha(0)
      .setDepth(12);

    this.fadeOverlay = this.add
      .rectangle(w / 2, h / 2, w * 2, h * 2, 0x02040a, 1)
      .setDepth(30);

    this.layout();

    // Fade in from black immediately
    this.tweens.add({
      targets: this.fadeOverlay,
      alpha: 0,
      duration: 550,
      ease: 'Cubic.easeOut',
    });

    // Skip on click/tap or key press
    this.input.once('pointerdown', () => this.skipToTitle());
    this.input.keyboard?.once('keydown', () => this.skipToTitle());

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
    const minDim = Math.min(w, h);
    const compact = w < 640 || h < 480;

    this.bgRect.setPosition(w / 2, h / 2).setSize(w * 2, h * 2);
    this.vignetteTop.setPosition(w / 2, 0).setSize(w * 2, Math.max(60, h * 0.14));
    this.vignetteBottom.setPosition(w / 2, h).setSize(w * 2, Math.max(60, h * 0.15));

    // Redraw subtle dark brushed-metal geometric grid
    this.gridGraphics.clear();
    this.gridGraphics.lineStyle(1, 0x1e293b, 0.24);
    const step = compact ? 36 : 48;
    for (let x = 0; x <= w; x += step) {
      this.gridGraphics.lineBetween(x, 0, x, h);
    }
    for (let y = 0; y <= h; y += step) {
      this.gridGraphics.lineBetween(0, y, w, y);
    }
    // Subtle horizontal accent rule through center
    this.gridGraphics.lineStyle(1, 0x38bdf8, 0.12);
    this.gridGraphics.lineBetween(w * 0.08, h * 0.45, w * 0.92, h * 0.45);

    this.logoBaseY = h * 0.44;
    const targetLogoSize = Phaser.Math.Clamp(minDim * (compact ? 0.44 : 0.42), 140, 290);
    this.logoBaseScale = targetLogoSize / 512;

    this.haloOuter.setPosition(w / 2, this.logoBaseY).setRadius(targetLogoSize * 0.78);
    this.haloInner.setPosition(w / 2, this.logoBaseY).setRadius(targetLogoSize * 0.46);
    this.ringOuter.setPosition(w / 2, this.logoBaseY).setRadius(targetLogoSize * 0.56);
    this.ringInner.setPosition(w / 2, this.logoBaseY).setRadius(targetLogoSize * 0.44);
    this.flareBar.setPosition(w / 2, this.logoBaseY);
    this.flareCore.setPosition(w / 2, this.logoBaseY);

    this.logo.setPosition(w / 2, this.logoBaseY);
    this.sheenBand.setSize(Math.max(22, targetLogoSize * 0.14), targetLogoSize * 1.15);
    this.sheenBandThin.setSize(Math.max(7, targetLogoSize * 0.04), targetLogoSize * 1.15);

    this.presentsText
      .setPosition(w / 2, this.logoBaseY + targetLogoSize * 0.56 + (compact ? 14 : 22))
      .setFontSize(compact ? '11px' : '14px');

    const trackW = Math.min(w - 64, 240);
    const trackY = h - (compact ? 42 : 52);
    this.progressTrack.setPosition(w / 2, trackY).setSize(trackW, 3);
    this.progressFill.setPosition(w / 2 - trackW / 2, trackY);

    this.skipText
      .setPosition(w / 2, h - (compact ? 22 : 28))
      .setFontSize(compact ? '9px' : '10px');

    this.fadeOverlay.setPosition(w / 2, h / 2).setSize(w * 2, h * 2);
  }

  public update(_time: number, delta: number): void {
    const dt = Math.min(delta, 50) / 1000;
    const w = this.scale.width;
    const h = this.scale.height;

    // Drift subtle sparks
    for (const sp of this.sparks) {
      sp.rect.x += sp.vx * dt;
      sp.rect.y += sp.vy * dt;
      if (sp.rect.y < -10) {
        sp.rect.y = h + 10;
        sp.rect.x = Math.random() * w;
      }
      if (sp.rect.x < -10) sp.rect.x = w + 10;
      if (sp.rect.x > w + 10) sp.rect.x = -10;
      sp.rect.alpha = sp.baseAlpha * (0.65 + 0.35 * Math.sin(_time * 0.004 + sp.phase));
    }

    if (this.exiting) return;

    gamepadManager.update();
    const gpMenu = gamepadManager.getMenu();
    if (gpMenu.connected && (gpMenu.confirmJustPressed || gpMenu.backJustPressed)) {
      this.skipToTitle();
      return;
    }

    this.elapsedMs += delta;
    const progress = Phaser.Math.Clamp(this.elapsedMs / SplashScene.DURATION_MS, 0, 1);

    // 1. Logo entrance (0..1100ms) -> subtle breathing float
    const introT = Phaser.Math.Clamp(this.elapsedMs / 1100, 0, 1);
    const introEase = 1 - Math.pow(1 - introT, 3);
    const breathe = Math.sin(this.elapsedMs * 0.0024) * 0.015;
    const floatY = Math.sin(this.elapsedMs * 0.002) * 3.5;

    this.logo.setAlpha(introEase);
    this.logo.setScale(this.logoBaseScale * (0.84 + 0.16 * introEase + breathe * introEase));
    this.logo.setY(this.logoBaseY + floatY);

    // 2. Concentric halo & metallic rings pulse
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsedMs * 0.0032);
    this.haloOuter.setAlpha(introEase * (0.24 + pulse * 0.12)).setScale(0.95 + pulse * 0.14);
    this.haloInner.setAlpha(introEase * (0.18 + pulse * 0.11)).setScale(0.94 + pulse * 0.1);
    this.ringOuter.setScale(0.85 + 0.25 * progress).setAlpha(introEase * (0.42 - progress * 0.14));
    this.ringInner.setScale(0.9 + 0.18 * progress).setAlpha(introEase * (0.52 - progress * 0.14));

    // 3. Cinematic horizontal lens flare burst on entrance
    const flareIn = Phaser.Math.Clamp((this.elapsedMs - 220) / 600, 0, 1);
    const flarePeak = Math.sin(flareIn * Math.PI);
    const flareW = Math.min(w * 0.88, 680) * (0.2 + 0.8 * flareIn);
    this.flareBar.setSize(flareW, 4).setAlpha(flarePeak * 0.72 + introEase * 0.18);
    this.flareCore.setSize(flareW * 0.68, 2).setAlpha(flarePeak * 0.9 + introEase * 0.2);

    // 4. Two metallic diagonal light sweeps across the logo (at ~1.15s and ~2.95s)
    const sweepWidth = Math.max(240, this.logo.displayWidth * 1.5);
    let sweepAlpha = 0;
    let sweepPos = -0.5;
    if (this.elapsedMs >= 1150 && this.elapsedMs <= 2150) {
      const st = (this.elapsedMs - 1150) / 1000;
      sweepPos = -0.5 + st;
      sweepAlpha = Math.sin(st * Math.PI) * 0.42;
    } else if (this.elapsedMs >= 2950 && this.elapsedMs <= 3950) {
      const st = (this.elapsedMs - 2950) / 1000;
      sweepPos = -0.5 + st;
      sweepAlpha = Math.sin(st * Math.PI) * 0.34;
    }
    this.sheenBand
      .setPosition(w / 2 + sweepPos * sweepWidth, this.logo.y)
      .setAlpha(sweepAlpha);
    this.sheenBandThin
      .setPosition(w / 2 + sweepPos * sweepWidth + 24, this.logo.y)
      .setAlpha(sweepAlpha * 0.85);

    // 5. Subtitle & skip hint fade-in
    const subT = Phaser.Math.Clamp((this.elapsedMs - 700) / 700, 0, 1);
    this.presentsText.setAlpha(subT);

    const skipT = Phaser.Math.Clamp((this.elapsedMs - 1200) / 600, 0, 1);
    this.skipText.setAlpha(skipT * (0.65 + 0.35 * Math.sin(this.elapsedMs * 0.005)));

    // 6. Sleek 5-second progress bar
    const trackW = this.progressTrack.width;
    this.progressFill.width = Math.max(2, trackW * progress);

    // 7. Smooth fade-out at end of 5 seconds
    if (this.elapsedMs >= SplashScene.FADE_OUT_START_MS) {
      const fadeT = Phaser.Math.Clamp(
        (this.elapsedMs - SplashScene.FADE_OUT_START_MS) /
          (SplashScene.DURATION_MS - SplashScene.FADE_OUT_START_MS),
        0,
        1,
      );
      this.fadeOverlay.setAlpha(fadeT);
    }

    if (this.elapsedMs >= SplashScene.DURATION_MS) {
      this.exiting = true;
      this.scene.start('TitleScene');
    }
  }

  private skipToTitle(): void {
    if (this.exiting) return;
    this.exiting = true;
    this.tweens.killTweensOf(this.fadeOverlay);
    this.tweens.add({
      targets: this.fadeOverlay,
      alpha: 1,
      duration: 220,
      ease: 'Quad.easeIn',
      onComplete: () => {
        this.scene.start('TitleScene');
      },
    });
  }
}
