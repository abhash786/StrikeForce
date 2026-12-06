import Phaser from 'phaser';
import { THEME_ORDER, VISUAL_THEMES } from '../data/themes';
import { ensureThemeStageTextures } from '../graphics/PixelAtlas';
import { ThemeId } from '../types';
import { soundManager } from '../audio/SoundManager';

export interface ThemeModalCallbacks {
  initialTheme: ThemeId;
  onPreview: (themeId: ThemeId) => void;
  onApply: (themeId: ThemeId) => void;
  onClose: () => void;
}

export class ThemeModal {
  private container: Phaser.GameObjects.Container;
  private selectedTheme: ThemeId;
  private initialTheme: ThemeId;
  private previewBg!: Phaser.GameObjects.Image;
  private previewSkyGlow!: Phaser.GameObjects.Rectangle;
  private previewSkyOrb!: Phaser.GameObjects.Arc;
  private previewParallax!: Phaser.GameObjects.Image;
  private previewDimmer!: Phaser.GameObjects.Rectangle;
  private previewGround!: Phaser.GameObjects.TileSprite;
  private previewPlat!: Phaser.GameObjects.TileSprite;
  private miniHero!: Phaser.GameObjects.Image;
  private miniGun!: Phaser.GameObjects.Image;
  private miniHelmet!: Phaser.GameObjects.Image;
  private previewHudPlate!: Phaser.GameObjects.Rectangle;
  private previewTitle!: Phaser.GameObjects.Text;
  private previewSub!: Phaser.GameObjects.Text;
  private previewSwatches: Phaser.GameObjects.Rectangle[] = [];
  private cardBorders = new Map<ThemeId, { bg: Phaser.GameObjects.Rectangle; badge: Phaser.GameObjects.Text }>();

  constructor(
    private scene: Phaser.Scene,
    callbacks: ThemeModalCallbacks,
    scrollFactorZero = false,
    camZoom = 1,
    screenToCam?: (sx: number, sy: number) => { x: number; y: number },
  ) {
    this.selectedTheme = callbacks.initialTheme;
    this.initialTheme = callbacks.initialTheme;
    THEME_ORDER.forEach((tid) => ensureThemeStageTextures(scene, tid));

    const w = scene.scale.width;
    const h = scene.scale.height;
    const invScale = 1 / camZoom;
    const center = screenToCam ? screenToCam(w / 2, h / 2) : { x: w / 2, y: h / 2 };

    this.container = scene.add.container(center.x, center.y).setDepth(82).setScale(invScale);
    if (scrollFactorZero) {
      this.container.setScrollFactor(0);
    }

    const backdrop = scene.add
      .rectangle(0, 0, w * 1.5, h * 1.5, 0x020617, 0.86)
      .setInteractive();
    this.container.add(backdrop);

    const boxW = Math.min(w - 24, 720);
    const boxH = Math.min(h - 24, 460);
    const compact = boxW < 540 || boxH < 400;

    const box = scene.add
      .rectangle(0, 0, boxW, boxH, 0x09111e, 0.98)
      .setStrokeStyle(3, VISUAL_THEMES[this.selectedTheme].accent);
    this.container.add(box);

    const header = scene.add
      .text(0, -boxH / 2 + 24, 'VISUAL THEMES // SCENE, GEAR & WEAPON', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: compact ? '12px' : '16px',
        fontStyle: 'bold',
        color: '#f8fafc',
      })
      .setOrigin(0.5);
    this.container.add(header);

    if (compact) {
      this.buildCompactLayout(boxW, boxH, callbacks, box);
    } else {
      this.buildDesktopLayout(boxW, boxH, callbacks, box);
    }

    // Bottom Action Buttons: APPLY THEME + CANCEL
    const btnY = boxH / 2 - 28;
    const applyBtn = this.makeBtn(-86, btnY, 154, 34, 'APPLY THEME', 0x0284c7, '#ffffff', () => {
      soundManager.uiClick();
      callbacks.onApply(this.selectedTheme);
    });
    applyBtn.bg.setStrokeStyle(2, 0x67e8f9);

    const cancelBtn = this.makeBtn(86, btnY, 134, 34, 'CANCEL', 0x334155, '#e2e8f0', () => {
      soundManager.uiClick();
      callbacks.onPreview(this.initialTheme);
      callbacks.onClose();
    });

    this.container.add([applyBtn.container, cancelBtn.container]);
    if (scrollFactorZero) {
      this.container.setScrollFactor(0, 0, true);
    }

    this.refreshPreview(box);
  }

  private buildDesktopLayout(
    boxW: number,
    boxH: number,
    callbacks: ThemeModalCallbacks,
    mainBox: Phaser.GameObjects.Rectangle,
  ): void {
    const leftW = Math.floor((boxW - 48) * 0.44);
    const rightW = boxW - 48 - leftW - 14;
    const leftX = -boxW / 2 + 18 + leftW / 2;
    const rightX = boxW / 2 - 18 - rightW / 2;
    const listTop = -boxH / 2 + 64;
    const cardH = 66;
    const gap = 10;

    THEME_ORDER.forEach((tid, idx) => {
      const theme = VISUAL_THEMES[tid];
      const cy = listTop + idx * (cardH + gap) + cardH / 2;
      const card = this.scene.add
        .rectangle(leftX, cy, leftW, cardH, 0x0f172a, 0.95)
        .setStrokeStyle(2, 0x334155)
        .setInteractive({ useHandCursor: true });

      const title = this.scene.add
        .text(leftX - leftW / 2 + 12, cy - 14, theme.name, {
          fontFamily: 'Silkscreen, monospace',
          fontSize: '12px',
          fontStyle: 'bold',
          color: theme.accentHex,
        })
        .setOrigin(0, 0.5);

      const sub = this.scene.add
        .text(leftX - leftW / 2 + 12, cy + 9, theme.subtitle, {
          fontFamily: 'Silkscreen, monospace',
          fontSize: '8px',
          color: '#cbd5e1',
          wordWrap: { width: leftW - 72 },
        })
        .setOrigin(0, 0.5);

      const badge = this.scene.add
        .text(leftX + leftW / 2 - 10, cy - 14, '', {
          fontFamily: 'Silkscreen, monospace',
          fontSize: '8px',
          fontStyle: 'bold',
          color: '#facc15',
        })
        .setOrigin(1, 0.5);

      card.on('pointerdown', () => {
        soundManager.uiClick();
        this.selectedTheme = tid;
        callbacks.onPreview(tid);
        this.refreshPreview(mainBox);
      });

      this.cardBorders.set(tid, { bg: card, badge });
      this.container.add([card, title, sub, badge]);

      theme.swatches.forEach((hex, sIdx) => {
        const sw = this.scene.add
          .rectangle(leftX + leftW / 2 - 54 + sIdx * 13, cy + 12, 10, 10, Phaser.Display.Color.HexStringToColor(hex).color)
          .setStrokeStyle(1, 0x020617);
        this.container.add(sw);
      });
    });

    const prevTop = listTop;
    const prevH = 294;
    const prevCenterY = prevTop + prevH / 2;
    this.buildPreviewPanel(rightX, prevCenterY, rightW, prevH);
  }

  private buildCompactLayout(
    boxW: number,
    boxH: number,
    callbacks: ThemeModalCallbacks,
    mainBox: Phaser.GameObjects.Rectangle,
  ): void {
    const innerW = boxW - 28;
    const cardW = Math.floor((innerW - 8) / 2);
    const cardH = 44;
    const startY = -boxH / 2 + 52;

    THEME_ORDER.forEach((tid, idx) => {
      const theme = VISUAL_THEMES[tid];
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = -innerW / 2 + cardW / 2 + col * (cardW + 8);
      const cy = startY + cardH / 2 + row * (cardH + 6);

      const card = this.scene.add
        .rectangle(cx, cy, cardW, cardH, 0x0f172a, 0.95)
        .setStrokeStyle(2, 0x334155)
        .setInteractive({ useHandCursor: true });

      const title = this.scene.add
        .text(cx - cardW / 2 + 8, cy - 7, theme.name, {
          fontFamily: 'Silkscreen, monospace',
          fontSize: '10px',
          fontStyle: 'bold',
          color: theme.accentHex,
        })
        .setOrigin(0, 0.5);

      const badge = this.scene.add
        .text(cx + cardW / 2 - 8, cy + 10, '', {
          fontFamily: 'Silkscreen, monospace',
          fontSize: '8px',
          color: '#facc15',
        })
        .setOrigin(1, 0.5);

      card.on('pointerdown', () => {
        soundManager.uiClick();
        this.selectedTheme = tid;
        callbacks.onPreview(tid);
        this.refreshPreview(mainBox);
      });

      this.cardBorders.set(tid, { bg: card, badge });
      this.container.add([card, title, badge]);

      theme.swatches.forEach((hex, sIdx) => {
        const sw = this.scene.add
          .rectangle(cx - cardW / 2 + 12 + sIdx * 12, cy + 10, 9, 9, Phaser.Display.Color.HexStringToColor(hex).color)
          .setStrokeStyle(1, 0x020617);
        this.container.add(sw);
      });
    });

    const prevH = Math.max(150, boxH - 216);
    const prevY = startY + 2 * (cardH + 6) + prevH / 2 + 6;
    this.buildPreviewPanel(0, prevY, innerW, prevH);
  }

  private buildPreviewPanel(px: number, py: number, pw: number, ph: number): void {
    const frame = this.scene.add.rectangle(px, py, pw, ph, 0x050914, 1).setStrokeStyle(2, 0x475569);
    this.container.add(frame);

    const imgH = Math.max(84, ph - 82);
    const imgY = py - ph / 2 + imgH / 2 + 8;
    const imgW = pw - 16;

    this.previewBg = this.scene.add.image(px, imgY, 'bg_stage_1').setDisplaySize(imgW, imgH);
    this.previewSkyGlow = this.scene.add.rectangle(px, imgY - imgH * 0.25, imgW, imgH * 0.5, 0x22d3ee, 0.14);
    this.previewSkyOrb = this.scene.add.circle(px + imgW * 0.28, imgY - imgH * 0.24, 18, 0xfef08a, 0.4);
    this.previewParallax = this.scene.add.image(px, imgY, 'theme_parallax_neon_cyber').setDisplaySize(imgW, imgH);
    this.previewDimmer = this.scene.add.rectangle(px, imgY, imgW, imgH, 0x040712, 0.22);

    // Mini floor + platform + themed hero + themed rifle + HUD sample inside preview
    const floorY = imgY + imgH / 2 - 12;
    this.previewGround = this.scene.add.tileSprite(px, floorY, imgW, 24, 'tile_ground_1');
    this.previewPlat = this.scene.add.tileSprite(px + imgW * 0.2, floorY - 46, Math.min(112, imgW * 0.34), 16, 'tile_plat_1');

    this.miniHero = this.scene.add
      .image(px - imgW * 0.2, floorY - 12, 'hero_base')
      .setOrigin(0.5, 1)
      .setScale(0.24);
    this.miniGun = this.scene.add
      .image(this.miniHero.x + 8, this.miniHero.y - 38, 'hero_rifle')
      .setOrigin(0.28, 0.5)
      .setScale(0.17);

    this.previewHudPlate = this.scene.add
      .rectangle(px - imgW / 2 + 60, imgY - imgH / 2 + 20, 108, 26, 0x060d18, 0.88)
      .setStrokeStyle(2, 0x22d3ee);
    this.miniHelmet = this.scene.add
      .image(px - imgW / 2 + 18, imgY - imgH / 2 + 20, 'strikeforce_helmet')
      .setScale(0.6);
    const hudSampleTxt = this.scene.add
      .text(px - imgW / 2 + 32, imgY - imgH / 2 + 20, 'LIVES: 10', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '9px',
        fontStyle: 'bold',
        color: '#f8fafc',
      })
      .setOrigin(0, 0.5);

    const infoY = imgY + imgH / 2 + 22;
    this.previewTitle = this.scene.add
      .text(px - pw / 2 + 12, infoY, '', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#22d3ee',
      })
      .setOrigin(0, 0.5);
    this.previewSub = this.scene.add
      .text(px - pw / 2 + 12, infoY + 18, '', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '8px',
        color: '#cbd5e1',
        wordWrap: { width: pw - 96 },
      })
      .setOrigin(0, 0.5);

    this.previewSwatches = [];
    for (let i = 0; i < 4; i++) {
      const sw = this.scene.add.rectangle(px + pw / 2 - 72 + i * 18, infoY + 8, 14, 14, 0x22d3ee).setStrokeStyle(1, 0xffffff);
      this.previewSwatches.push(sw);
      this.container.add(sw);
    }

    this.container.add([
      this.previewBg,
      this.previewSkyGlow,
      this.previewSkyOrb,
      this.previewParallax,
      this.previewDimmer,
      this.previewGround,
      this.previewPlat,
      this.miniHero,
      this.miniGun,
      this.previewHudPlate,
      this.miniHelmet,
      hudSampleTxt,
      this.previewTitle,
      this.previewSub,
    ]);
  }

  private refreshPreview(mainBox: Phaser.GameObjects.Rectangle): void {
    const theme = VISUAL_THEMES[this.selectedTheme];
    const suf = theme.heroSuffix;
    mainBox.setStrokeStyle(3, theme.accent);

    this.cardBorders.forEach((entry, tid) => {
      const active = tid === this.selectedTheme;
      const tMeta = VISUAL_THEMES[tid];
      entry.bg
        .setFillStyle(active ? tMeta.hudBg : 0x0f172a, 0.96)
        .setStrokeStyle(active ? 3 : 1, active ? tMeta.accent : 0x334155);
      entry.badge.setText(tid === this.initialTheme ? 'ACTIVE' : active ? 'PREVIEW' : '');
    });

    this.previewBg.setTint(theme.bgTint);
    this.previewSkyGlow.setFillStyle(theme.skyGlowColor, this.selectedTheme === 'neon_cyber' ? 0.1 : 0.2);
    this.previewSkyOrb
      .setFillStyle(theme.skyOrbColor, this.selectedTheme === 'solaris_desert' ? 0.55 : 0.28)
      .setVisible(this.selectedTheme !== 'neon_cyber');
    this.previewParallax.setTexture(theme.parallaxKey);
    this.previewDimmer.setFillStyle(theme.atmosColor, theme.atmosAlpha * 0.7);
    this.previewGround.setTexture(`tile_ground_1${suf}`);
    this.previewPlat.setTexture(`tile_plat_1${suf}`);
    this.miniHero.setTexture(`hero_base${suf}`);
    this.miniGun.setTexture(`hero_rifle${suf}`);
    this.miniHelmet.setTexture(`strikeforce_helmet${suf}`);
    this.previewHudPlate.setFillStyle(theme.hudBg, 0.88).setStrokeStyle(2, theme.hudBorder);
    this.previewTitle.setText(`PREVIEW: ${theme.name}`).setColor(theme.accentHex);
    this.previewSub.setText(theme.gearSummary);
    theme.swatches.forEach((hex, idx) => {
      if (this.previewSwatches[idx]) {
        this.previewSwatches[idx].setFillStyle(Phaser.Display.Color.HexStringToColor(hex).color);
      }
    });
  }

  private makeBtn(
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    fill: number,
    color: string,
    onClick: () => void,
  ): { container: Phaser.GameObjects.Container; bg: Phaser.GameObjects.Rectangle } {
    const container = this.scene.add.container(x, y);
    const bg = this.scene.add
      .rectangle(0, 0, w, h, fill)
      .setStrokeStyle(2, 0x94a3b8)
      .setInteractive({ useHandCursor: true });
    const txt = this.scene.add
      .text(0, 0, label, {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color,
      })
      .setOrigin(0.5);
    bg.on('pointerover', () => bg.setScale(1.03));
    bg.on('pointerout', () => bg.setScale(1));
    bg.on('pointerdown', onClick);
    container.add([bg, txt]);
    return { container, bg };
  }

  public getSelectedTheme(): ThemeId {
    return this.selectedTheme;
  }

  public destroy(): void {
    this.container.destroy();
  }
}
