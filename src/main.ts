import Phaser from 'phaser';
import { BootScene, sharedProgress } from './scenes/BootScene';
import { SplashScene } from './scenes/SplashScene';
import { TitleScene } from './scenes/TitleScene';
import { StageTransitionScene } from './scenes/StageTransitionScene';
import { GameScene } from './scenes/GameScene';
import { DIFFICULTY_MODES, DifficultyMode, GameHandle, ThemeId } from './types';
import { retroController } from './ui/RetroController';
import { gamepadManager } from './input/GamepadManager';
import { normalizeThemeId } from './data/themes';
import { saveProgress, TOTAL_STAGES } from './platform';

function enableTileSpriteHardwareRepeat(game: Phaser.Game): void {
  const renderer = game.renderer as unknown as {
    renderNodes?: { getNode?: (name: string) => any };
  };
  const nodes = renderer?.renderNodes;
  const submitter = nodes?.getNode?.('SubmitterTileSprite');
  const texturer = nodes?.getNode?.('TexturerTileSprite');
  if (!submitter || !texturer || texturer._hwRepeatPatched) return;
  texturer._hwRepeatPatched = true;
  const origRun = texturer.run;
  texturer.run = function (ctx: unknown, go: { isCropped?: boolean }, el: unknown) {
    origRun.call(this, ctx, go, el);
    const f = this.frame;
    const glTex = f?.source?.glTexture;
    const hwRepeat =
      !go.isCropped &&
      glTex?.wrapS === Phaser.Textures.WrapMode.REPEAT &&
      glTex?.wrapT === Phaser.Textures.WrapMode.REPEAT &&
      f.u0 === 0 &&
      f.v0 === 1 &&
      f.u1 === 1 &&
      f.v1 === 0;
    submitter._renderOptions.wrapFrame = !hwRepeat;
    if (hwRepeat) {
      const q = this.uvMatrix.quad;
      q[1] = 1 - q[1];
      q[3] = 1 - q[3];
      q[5] = 1 - q[5];
      q[7] = 1 - q[7];
    }
  };
}

function createGame(): void {
  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent: 'game-root',
    width: window.innerWidth || 1280,
    height: window.innerHeight || 720,
    backgroundColor: '#060913',
    pixelArt: false,
    roundPixels: false,
    render: {
      antialias: true,
      mipmapFilter: 'LINEAR_MIPMAP_LINEAR',
    },
    input: {
      activePointers: 4,
    },
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.NO_CENTER,
    },
    physics: {
      default: 'arcade',
      arcade: {
        gravity: { x: 0, y: 980 },
        debug: false,
      },
    },
    callbacks: {
      postBoot: (game) => {
        enableTileSpriteHardwareRepeat(game);
      },
    },
    scene: [BootScene, SplashScene, TitleScene, StageTransitionScene, GameScene],
  };

  const phaserGame = new Phaser.Game(config);

  gamepadManager.ensureListeners();

  const handle: GameHandle = {
    state: {
      screen: 'splash',
      difficulty: 'normal',
      theme: 'neon_cyber',
      stage: 1,
      stageName: 'ORBITAL ELEVATOR',
      score: 0,
      highScore: 0,
      lives: DIFFICULTY_MODES.normal.lives,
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
      gamepadConnected: false,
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
    },
    sim(seconds: number) {
      const steps = Math.max(1, Math.round(seconds * 60));
      let t = performance.now();
      for (let i = 0; i < steps; i++) {
        t += 16.6667;
        phaserGame.step(t, 16.6667);
      }
    },
    pause() {
      const gs = phaserGame.scene.getScene('GameScene') as GameScene | undefined;
      if (gs && gs.sys.isActive()) {
        gs.setPaused(true);
      }
    },
    resume() {
      const gs = phaserGame.scene.getScene('GameScene') as GameScene | undefined;
      if (gs && gs.sys.isActive()) {
        gs.setPaused(false);
      }
    },
    startStage(stageNum: number, difficulty: DifficultyMode = 'normal') {
      const clamped = Math.min(TOTAL_STAGES, Math.max(1, Math.floor(stageNum)));
      phaserGame.scene.stop('SplashScene');
      phaserGame.scene.stop('TitleScene');
      phaserGame.scene.stop('StageTransitionScene');
      phaserGame.scene.start('GameScene', {
        stageId: clamped,
        difficulty,
        score: 0,
        lives: DIFFICULTY_MODES[difficulty].lives,
        weapon: 'pulse',
        weaponLevel: 1,
        bombs: 1,
        shield: false,
        bossRush: false,
      });
    },
    startBossRush(difficulty: DifficultyMode = 'normal') {
      phaserGame.scene.stop('SplashScene');
      phaserGame.scene.stop('TitleScene');
      phaserGame.scene.stop('StageTransitionScene');
      phaserGame.scene.start('GameScene', {
        stageId: 1,
        difficulty,
        score: 0,
        lives: DIFFICULTY_MODES[difficulty].lives,
        weapon: 'pulse',
        weaponLevel: 1,
        bombs: 2,
        shield: false,
        bossRush: true,
      });
    },
    toggleRetroPad() {
      return retroController.toggleUserOverride();
    },
    setTheme(theme: ThemeId) {
      const normalized = normalizeThemeId(theme);
      sharedProgress.theme = normalized;
      saveProgress(sharedProgress).catch(() => {});
      const gs = phaserGame.scene.getScene('GameScene') as GameScene | undefined;
      if (gs && gs.sys.isActive()) {
        gs.applyVisualTheme(normalized);
      }
      const ts = phaserGame.scene.getScene('TitleScene') as TitleScene | undefined;
      if (ts && ts.sys.isActive()) {
        ts.applyTheme(normalized);
      }
    },
    phaser: phaserGame,
  };

  window.game = handle;

  phaserGame.canvas?.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
  });
}

const fontWait = document.fonts ? document.fonts.ready : Promise.resolve();
Promise.race([fontWait, new Promise((resolve) => setTimeout(resolve, 1200))]).then(() => {
  createGame();
});
