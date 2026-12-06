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
import { requestImmersiveFullscreen, saveProgress, TOTAL_STAGES } from './platform';
import { GAME_CONFIG } from './gameConfig';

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

function getViewportDimensions(): { width: number; height: number } {
  const root = document.getElementById('game-root');
  const vv = window.visualViewport;
  const w = Math.round(root?.clientWidth || vv?.width || window.innerWidth || 1280);
  const h = Math.round(root?.clientHeight || vv?.height || window.innerHeight || 720);
  return { width: Math.max(240, w), height: Math.max(200, h) };
}

function createGame(): void {
  const initialSize = getViewportDimensions();
  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent: 'game-root',
    width: initialSize.width,
    height: initialSize.height,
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
        setTimeout(() => {
          const { width, height } = getViewportDimensions();
          if (game.isBooted && (game.scale.width !== width || game.scale.height !== height)) {
            game.scale.resize(width, height);
          }
        }, 0);
      },
    },
    scene: [BootScene, SplashScene, TitleScene, StageTransitionScene, GameScene],
  };

  const phaserGame = new Phaser.Game(config);

  const syncScale = () => {
    if (!phaserGame.isBooted) return;
    const { width, height } = getViewportDimensions();
    if (phaserGame.scale.width !== width || phaserGame.scale.height !== height) {
      phaserGame.scale.resize(width, height);
    }
  };

  const rootEl = document.getElementById('game-root');
  if (rootEl && typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => syncScale());
    ro.observe(rootEl);
  }
  window.addEventListener('resize', syncScale);
  window.visualViewport?.addEventListener('resize', syncScale);
  window.addEventListener('orientationchange', () => {
    setTimeout(syncScale, 60);
    setTimeout(syncScale, 250);
  });
  document.addEventListener('fullscreenchange', () => {
    setTimeout(syncScale, 50);
  });
  document.addEventListener(
    'pointerdown',
    () => {
      requestImmersiveFullscreen();
    },
    { passive: true },
  );

  gamepadManager.ensureListeners();

  const defDiff = GAME_CONFIG.progression.defaultDifficulty;
  const handle: GameHandle = {
    state: {
      screen: 'splash',
      difficulty: defDiff,
      theme: GAME_CONFIG.progression.defaultTheme,
      stage: GAME_CONFIG.progression.defaultStartStage,
      stageName: 'ORBITAL ELEVATOR',
      score: 0,
      highScore: 0,
      lives: DIFFICULTY_MODES[defDiff].lives,
      weapon: GAME_CONFIG.player.defaultWeapon,
      weaponLevel: GAME_CONFIG.player.defaultWeaponLevel,
      bombs: GAME_CONFIG.player.defaultBombs,
      maxBombs: GAME_CONFIG.player.maxBombs,
      onHoverbike: false,
      bossRush: false,
      miniBossActive: false,
      shield: GAME_CONFIG.player.defaultShield,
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
    startStage(stageNum: number, difficulty: DifficultyMode = GAME_CONFIG.progression.defaultDifficulty) {
      const clamped = Math.min(TOTAL_STAGES, Math.max(1, Math.floor(stageNum)));
      phaserGame.scene.stop('SplashScene');
      phaserGame.scene.stop('TitleScene');
      phaserGame.scene.stop('StageTransitionScene');
      phaserGame.scene.start('GameScene', {
        stageId: clamped,
        difficulty,
        score: 0,
        lives: DIFFICULTY_MODES[difficulty].lives,
        weapon: GAME_CONFIG.player.defaultWeapon,
        weaponLevel: GAME_CONFIG.player.defaultWeaponLevel,
        bombs: GAME_CONFIG.player.defaultBombs,
        shield: GAME_CONFIG.player.defaultShield,
        bossRush: false,
      });
    },
    startBossRush(difficulty: DifficultyMode = GAME_CONFIG.progression.defaultDifficulty) {
      phaserGame.scene.stop('SplashScene');
      phaserGame.scene.stop('TitleScene');
      phaserGame.scene.stop('StageTransitionScene');
      phaserGame.scene.start('GameScene', {
        stageId: 1,
        difficulty,
        score: 0,
        lives: DIFFICULTY_MODES[difficulty].lives,
        weapon: GAME_CONFIG.player.defaultWeapon,
        weaponLevel: GAME_CONFIG.player.defaultWeaponLevel,
        bombs: GAME_CONFIG.player.bossRushStartingBombs,
        shield: GAME_CONFIG.player.defaultShield,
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
