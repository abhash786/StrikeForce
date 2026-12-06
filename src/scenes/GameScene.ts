import Phaser from 'phaser';
import { STAGES } from '../data/stages';
import {
  BridgeDef,
  DIFFICULTY_MODES,
  DifficultyMode,
  HazardDef,
  PowerUpCode,
  StageConfig,
  ThemeId,
  WEAPONS,
  WeaponType,
} from '../types';
import { Player } from '../entities/Player';
import { ProjectileManager, Targetable } from '../entities/ProjectileManager';
import { EnemyManager } from '../entities/EnemyManager';
import { BossManager } from '../entities/BossManager';
import { MiniBossManager } from '../entities/MiniBoss';
import { soundManager } from '../audio/SoundManager';
import { getSafeAreaInsets, isAnyTouchPadActive, saveProgress, setTouchControls } from '../platform';
import { sharedProgress } from './BootScene';
import { retroController } from '../ui/RetroController';
import { getThemedStagePalette, normalizeThemeId, VISUAL_THEMES } from '../data/themes';
import { buildAllProceduralTextures, ensureThemeStageTextures } from '../graphics/PixelAtlas';
import { ThemeModal } from '../ui/ThemeModal';
import { gamepadManager } from '../input/GamepadManager';
import { GAME_CONFIG } from '../gameConfig';

interface GameInitData {
  stageId?: number;
  difficulty?: DifficultyMode;
  score?: number;
  lives?: number;
  weapon?: WeaponType;
  weaponLevel?: 1 | 2 | 3;
  bombs?: number;
  shield?: boolean;
  bossRush?: boolean;
}

interface MovingPlatRuntime {
  sprite: Phaser.Physics.Arcade.Image;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  speed: number;
  phase: number;
}

interface HazardRuntime {
  def: HazardDef;
  rect: Phaser.GameObjects.Rectangle;
  active: boolean;
  timer: number;
}

interface LandmineRuntime {
  x: number;
  y: number;
  sprite: Phaser.GameObjects.Image;
  led: Phaser.GameObjects.Image;
  warningRing: Phaser.GameObjects.Arc;
  state: 'hidden' | 'armed' | 'exploded';
  fuse: number;
  phaseOffset: number;
}

interface BridgeSegmentRuntime {
  index: number;
  baseX: number;
  baseY: number;
  w: number;
  sprite: Phaser.Physics.Arcade.Image;
  state: 'intact' | 'triggered' | 'collapsed';
  fuse: number;
}

interface BridgeRuntime {
  def: BridgeDef;
  segments: BridgeSegmentRuntime[];
}

interface CrumblingPlatRuntime {
  sprite: Phaser.Physics.Arcade.Image;
  baseX: number;
  baseY: number;
  state: 'intact' | 'shaking' | 'collapsed';
  timer: number;
}

export class GameScene extends Phaser.Scene {
  private stage!: StageConfig;
  private stageId = 1;
  private difficulty: DifficultyMode = 'normal';
  private activeTheme: ThemeId = 'neon_cyber';
  private score = 0;
  private nextExtraLifeScore = 1000;
  private lives = 10;
  private initWeapon: WeaponType = 'pulse';
  private initWeaponLevel: 1 | 2 | 3 = 1;
  private initBombs = 1;
  private initShield = false;
  private bossRush = false;

  private player!: Player;
  private projectiles!: ProjectileManager;
  private enemies!: EnemyManager;
  private miniBoss!: MiniBossManager;
  private boss!: BossManager;

  private farBg!: Phaser.GameObjects.TileSprite;
  private skyGlow!: Phaser.GameObjects.Rectangle;
  private skyOrbPrimary!: Phaser.GameObjects.Arc;
  private skyOrbSecondary!: Phaser.GameObjects.Arc;
  private themeMidBg!: Phaser.GameObjects.TileSprite;
  private bgDimmer!: Phaser.GameObjects.Rectangle;
  private solidPlatforms!: Phaser.Physics.Arcade.StaticGroup;
  private oneWayPlatforms!: Phaser.Physics.Arcade.Group;
  private bridgePlatforms!: Phaser.Physics.Arcade.Group;
  private barrelsGroup!: Phaser.Physics.Arcade.Group;
  private groundFillRects: Phaser.GameObjects.Rectangle[] = [];
  private themeSceneryObjects: Phaser.GameObjects.GameObject[] = [];
  private movingPlatforms: MovingPlatRuntime[] = [];
  private crumblingPlatforms: CrumblingPlatRuntime[] = [];
  private crumblingLookup = new Map<Phaser.Physics.Arcade.Image, CrumblingPlatRuntime>();
  private hazards: HazardRuntime[] = [];
  private landmines: LandmineRuntime[] = [];
  private bridges: BridgeRuntime[] = [];
  private bridgeSegLookup = new Map<Phaser.Physics.Arcade.Image, { bridge: BridgeRuntime; seg: BridgeSegmentRuntime }>();
  private ambientParticles: Array<{ rect: Phaser.GameObjects.Rectangle; vx: number; vy: number }> = [];
  private searchlights: Array<{ shape: Phaser.GameObjects.Triangle; baseRot: number; speed: number; amp: number }> = [];
  private swayingVines: Array<{ obj: Phaser.GameObjects.GameObject & { setRotation(r: number): unknown }; baseAngle: number; speed: number }> = [];
  private pulsingProps: Array<{ obj: Phaser.GameObjects.GameObject & { setAlpha(a: number): unknown }; baseAlpha: number; speed: number; offset: number }> = [];

  private ambushTriggered = false;
  private miniBossTriggered = false;
  private hoverbikeEntered = false;
  private hoverbikeExited = false;
  private bossTriggered = false;
  private bossWarningActive = false;
  private bossWarningTimer = 0;
  private stageCleared = false;
  private isPaused = false;
  private isGameOver = false;
  private isVictory = false;
  private camLockedLeft = 0;
  private camLockedRight = 0;
  private miniBossCenterY = 230;
  private windTimer = 0;
  private windActive = false;
  private standingMovingPlat: MovingPlatRuntime | null = null;

  // HUD & overlays
  private hudRoot!: Phaser.GameObjects.Container;
  private scoreText!: Phaser.GameObjects.Text;
  private stageText!: Phaser.GameObjects.Text;
  private lifeIcon!: Phaser.GameObjects.Image;
  private livesCountText!: Phaser.GameObjects.Text;
  private bombsText!: Phaser.GameObjects.Text;
  private modeBadge!: Phaser.GameObjects.Text;
  private shieldBadge!: Phaser.GameObjects.Text;
  private weaponBadgeBg!: Phaser.GameObjects.Rectangle;
  private weaponBadgeText!: Phaser.GameObjects.Text;
  private muteBtnText!: Phaser.GameObjects.Text;
  private padBtnText!: Phaser.GameObjects.Text;
  private bossBarGroup!: Phaser.GameObjects.Container;
  private bossNameText!: Phaser.GameObjects.Text;
  private bossBarFill!: Phaser.GameObjects.Rectangle;
  private bossBarWidth = 280;
  private bossWarningGroup!: Phaser.GameObjects.Container;
  private bossWarningTitle!: Phaser.GameObjects.Text;
  private bossWarningName!: Phaser.GameObjects.Text;
  private bossWarningSub!: Phaser.GameObjects.Text;
  private bossWarningFrame!: Phaser.GameObjects.Rectangle;
  private bossWarningTopBar!: Phaser.GameObjects.Rectangle;
  private bossWarningBotBar!: Phaser.GameObjects.Rectangle;
  private bannerText!: Phaser.GameObjects.Text;
  private windNoticeText!: Phaser.GameObjects.Text;
  private directHudItems: Phaser.GameObjects.GameObject[] = [];
  private modalItems: Phaser.GameObjects.GameObject[] = [];
  private modalMode: 'pause' | 'gameover' | 'victory' | null = null;
  private themeModal: ThemeModal | null = null;

  private camZoom = 1;
  private hudVx0 = 0;
  private hudVy0 = 0;
  private livesTweenActive = false;
  private lifeIconBaseScale = 0.76;
  private resizeHandler?: () => void;

  constructor() {
    super('GameScene');
  }

  public init(data: GameInitData): void {
    this.stageId = Phaser.Math.Clamp(data?.stageId ?? GAME_CONFIG.progression.defaultStartStage, 1, STAGES.length);
    this.stage = STAGES[this.stageId - 1];
    this.difficulty = data?.difficulty ?? sharedProgress.difficulty ?? GAME_CONFIG.progression.defaultDifficulty;
    this.activeTheme = normalizeThemeId(sharedProgress.theme);
    this.score = data?.score ?? 0;
    this.lives = data?.lives ?? DIFFICULTY_MODES[this.difficulty].lives;
    const step = GAME_CONFIG.scoring.extraLifeScoreStep;
    this.nextExtraLifeScore = Math.floor(this.score / step + 1) * step;
    this.initWeapon = data?.weapon ?? GAME_CONFIG.player.defaultWeapon;
    this.initWeaponLevel = data?.weaponLevel ?? GAME_CONFIG.player.defaultWeaponLevel;
    this.bossRush = Boolean(data?.bossRush);
    this.initBombs =
      data?.bombs ?? (this.bossRush ? GAME_CONFIG.player.bossRushStartingBombs : GAME_CONFIG.player.defaultBombs);
    this.initShield = data?.shield ?? GAME_CONFIG.player.defaultShield;

    this.ambushTriggered = false;
    this.miniBossTriggered = false;
    this.hoverbikeEntered = false;
    this.hoverbikeExited = false;
    this.bossTriggered = false;
    this.bossWarningActive = false;
    this.bossWarningTimer = 0;
    this.stageCleared = false;
    this.isPaused = false;
    this.isGameOver = false;
    this.isVictory = false;
    this.camLockedLeft = 0;
    this.camLockedRight = 0;
    this.miniBossCenterY = 230;
    this.groundFillRects = [];
    this.themeSceneryObjects = [];
    this.movingPlatforms = [];
    this.crumblingPlatforms = [];
    this.crumblingLookup.clear();
    this.hazards = [];
    this.landmines = [];
    this.bridges = [];
    this.bridgeSegLookup.clear();
    this.ambientParticles = [];
    this.searchlights = [];
    this.swayingVines = [];
    this.pulsingProps = [];
    this.directHudItems = [];
    this.modalItems = [];
    this.modalMode = null;
    this.themeModal = null;
    this.windTimer = 0;
    this.windActive = false;
    this.standingMovingPlat = null;
    this.livesTweenActive = false;
  }

  public create(): void {
    setTouchControls(true);
    soundManager.unlock();
    soundManager.playBgm(this.stage.bgmTrack, this.stage.musicRate);
    ensureThemeStageTextures(this, this.activeTheme);
    const theme = VISUAL_THEMES[this.activeTheme];
    const isVertical = this.stage.direction === 'vertical';

    this.physics.world.isPaused = false;
    this.physics.world.setBounds(0, -160, this.stage.length, this.stage.worldHeight + 220);

    // Rich illustrated seamless stage background + theme sky + theme parallax + contrast dimmer
    this.farBg = this.add
      .tileSprite(0, 0, 2048, 1024, this.stage.bgKey)
      .setOrigin(0, 0)
      .setDepth(0)
      .setScrollFactor(0)
      .setTint(theme.bgTint);
    this.skyGlow = this.add
      .rectangle(0, 0, 2048, 360, theme.skyGlowColor, 0.14)
      .setOrigin(0, 0)
      .setDepth(1)
      .setScrollFactor(0);
    this.skyOrbPrimary = this.add
      .circle(500, 120, 42, theme.skyOrbColor, 0.42)
      .setDepth(1)
      .setScrollFactor(0);
    this.skyOrbSecondary = this.add
      .circle(420, 148, 20, theme.accent, 0.32)
      .setDepth(1)
      .setScrollFactor(0);
    const isNaturalBiome =
      this.stage.motif === 'jungle' || this.stage.motif === 'waterfall' || this.stage.motif === 'highlands';
    this.themeMidBg = this.add
      .tileSprite(0, 0, 2048, 1024, theme.parallaxKey)
      .setOrigin(0, 0)
      .setDepth(2)
      .setScrollFactor(0)
      .setVisible(!(isNaturalBiome && this.activeTheme === 'neon_cyber'))
      .setAlpha(isNaturalBiome ? 0.45 : 1);
    this.bgDimmer = this.add
      .rectangle(0, 0, 2048, 1024, theme.atmosColor, theme.atmosAlpha)
      .setOrigin(0, 0)
      .setDepth(3)
      .setScrollFactor(0);
    this.syncSkyOrbs();

    // Build stage geometry & distinct atmospheric props
    this.solidPlatforms = this.physics.add.staticGroup();
    this.oneWayPlatforms = this.physics.add.group({ allowGravity: false, immovable: true });
    this.bridgePlatforms = this.physics.add.group({ allowGravity: false, immovable: true });
    this.barrelsGroup = this.physics.add.group({ allowGravity: false, immovable: true });

    this.buildStageGeometry();
    this.buildStageEnvironment();
    this.buildThemeScenery();
    this.buildAmbientParticles();

    // Entities
    this.projectiles = new ProjectileManager(this, this.activeTheme);
    const spawnX = this.bossRush ? this.stage.arenaX + 96 : (this.stage.spawnX ?? 100);
    const spawnY = this.bossRush ? 396 : (this.stage.spawnY ?? this.stage.groundSegments[0]?.y ?? 396);
    this.player = new Player(this, spawnX, spawnY, this.projectiles, this.activeTheme);
    this.player.weapon = this.initWeapon;
    this.player.weaponLevel = this.initWeaponLevel;
    this.player.bombs = Phaser.Math.Clamp(this.initBombs, 0, this.player.maxBombs);
    this.player.hasShield = this.initShield;
    this.player.grantInvuln(GAME_CONFIG.player.spawnInvulnMs);
    retroController.setBombCount(this.player.bombs);

    this.enemies = new EnemyManager(this, this.projectiles);
    if (this.bossRush) {
      this.enemies.loadStageSpawns([], [], false, this.stageId);
    } else {
      this.enemies.loadStageSpawns(this.stage.enemies, this.stage.supplyPods ?? [], isVertical, this.stageId);
      const pickups =
        this.stage.bombPickups && this.stage.bombPickups.length > 0
          ? this.stage.bombPickups
          : this.stage.bombPickup
            ? [this.stage.bombPickup]
            : [];
      pickups.forEach((bp) => {
        const pu = this.enemies.powerups.create(bp.x, bp.y, 'powerup_M') as Phaser.Physics.Arcade.Sprite;
        pu.setDepth(16);
        const body = pu.body as Phaser.Physics.Arcade.Body;
        body.setAllowGravity(false);
        body.setImmovable(true);
        body.setSize(28, 28, true);
        pu.setData('code', 'M' as PowerUpCode);
        this.tweens.add({
          targets: pu,
          y: bp.y - 6,
          duration: 650,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      });
    }

    this.miniBoss = new MiniBossManager(this, this.projectiles);
    this.boss = new BossManager(this, this.projectiles);

    // Collisions
    this.physics.add.collider(this.player.sprite, this.solidPlatforms);
    this.physics.add.collider(this.enemies.enemies, this.solidPlatforms);
    this.physics.add.collider(this.enemies.powerups, this.solidPlatforms);

    this.physics.add.collider(
      this.player.sprite,
      this.bridgePlatforms,
      (_playerObj, segObj) => {
        const entry = this.bridgeSegLookup.get(segObj as Phaser.Physics.Arcade.Image);
        if (!entry) return;
        const pBody = this.player.sprite.body as Phaser.Physics.Arcade.Body;
        const sBody = entry.seg.sprite.body as Phaser.Physics.Arcade.Body;
        if (this.player.isControllable() && pBody.velocity.y >= 0 && pBody.bottom <= sBody.top + 14) {
          this.player.standingOnBridge = true;
          this.triggerBridgeSegment(entry.bridge, entry.seg);
        }
      },
      (_playerObj, segObj) => {
        const entry = this.bridgeSegLookup.get(segObj as Phaser.Physics.Arcade.Image);
        return Boolean(entry && entry.seg.state !== 'collapsed');
      },
    );
    this.physics.add.collider(this.enemies.enemies, this.bridgePlatforms);
    this.physics.add.collider(this.enemies.powerups, this.bridgePlatforms);

    this.physics.add.collider(
      this.player.sprite,
      this.oneWayPlatforms,
      (_playerObj, platObj) => {
        this.player.standingOnOneWay = true;
        const img = platObj as Phaser.Physics.Arcade.Image;
        const mp = this.movingPlatforms.find((m) => m.sprite === img);
        if (mp) {
          this.standingMovingPlat = mp;
        }
        const cp = this.crumblingLookup.get(img);
        if (cp && cp.state === 'intact') {
          cp.state = 'shaking';
          cp.timer = 0.65;
          soundManager.bridgeCrackle();
        }
      },
      (playerObj, platObj) => {
        const img = platObj as Phaser.Physics.Arcade.Image;
        const cp = this.crumblingLookup.get(img);
        if (cp && cp.state === 'collapsed') return false;
        const platBody = img.body as Phaser.Physics.Arcade.Body;
        const pBody = (playerObj as Phaser.Physics.Arcade.Sprite).body as Phaser.Physics.Arcade.Body;
        const lockedArenaDeck = isVertical && this.bossTriggered && platBody.y >= 390 && platBody.y <= 410;
        if (!lockedArenaDeck && this.time.now < this.player.dropThroughUntil) return false;
        return pBody.velocity.y >= 0 && pBody.prev.y + pBody.height <= platBody.y + 12;
      },
    );
    this.physics.add.collider(
      this.enemies.enemies,
      this.oneWayPlatforms,
      undefined,
      (enemyObj, platObj) => {
        const img = platObj as Phaser.Physics.Arcade.Image;
        const cp = this.crumblingLookup.get(img);
        if (cp && cp.state === 'collapsed') return false;
        const eBody = (enemyObj as Phaser.Physics.Arcade.Sprite).body as Phaser.Physics.Arcade.Body;
        const platBody = img.body as Phaser.Physics.Arcade.Body;
        return eBody.velocity.y >= 0 && eBody.prev.y + eBody.height <= platBody.y + 12;
      },
    );
    this.physics.add.collider(this.enemies.powerups, this.oneWayPlatforms);

    // Bomb detonation collisions (terrain, enemies, barrels, mini-boss, stage boss)
    const onBombImpact = (bombObj: unknown) => {
      this.detonateBomb(bombObj as Phaser.Physics.Arcade.Sprite);
    };
    this.physics.add.collider(this.projectiles.playerBombs, this.solidPlatforms, onBombImpact);
    this.physics.add.collider(this.projectiles.playerBombs, this.bridgePlatforms, onBombImpact);
    this.physics.add.overlap(this.projectiles.playerBombs, this.enemies.enemies, onBombImpact);
    this.physics.add.overlap(this.projectiles.playerBombs, this.barrelsGroup, onBombImpact);
    this.physics.add.overlap(this.projectiles.playerBombs, this.miniBoss.hitGroup, onBombImpact);
    this.physics.add.overlap(this.projectiles.playerBombs, this.boss.hitGroup, onBombImpact);

    // Combat overlaps
    this.physics.add.overlap(this.projectiles.playerBullets, this.enemies.enemies, (bulletObj, enemyObj) =>
      this.onBulletHitEnemy(bulletObj as Phaser.Physics.Arcade.Sprite, enemyObj as Phaser.Physics.Arcade.Sprite),
    );
    this.physics.add.overlap(this.projectiles.playerBullets, this.barrelsGroup, (bulletObj, barrelObj) =>
      this.onBulletHitBarrel(bulletObj as Phaser.Physics.Arcade.Sprite, barrelObj as Phaser.Physics.Arcade.Sprite),
    );
    this.physics.add.overlap(this.projectiles.playerBullets, this.enemies.supplyPods, (bulletObj, podObj) => {
      const b = bulletObj as Phaser.Physics.Arcade.Sprite;
      if (!b.getData('piercing')) b.destroy();
      const pod = podObj as Phaser.Physics.Arcade.Sprite;
      const px = pod.x;
      const py = pod.y;
      this.enemies.destroySupplyPod(pod);
      this.addScore(100);
      this.spawnFloatingText(px, py - 18, '+100', '#fef08a');
    });
    this.physics.add.overlap(this.projectiles.playerBullets, this.miniBoss.hitGroup, (bulletObj) =>
      this.onBulletHitMiniBoss(bulletObj as Phaser.Physics.Arcade.Sprite),
    );
    this.physics.add.overlap(this.projectiles.playerBullets, this.boss.hitGroup, (bulletObj, partObj) =>
      this.onBulletHitBoss(bulletObj as Phaser.Physics.Arcade.Sprite, partObj as Phaser.Physics.Arcade.Sprite),
    );

    this.physics.add.overlap(this.player.sprite, this.enemies.powerups, (_p, puObj) =>
      this.onCollectPowerUp(puObj as Phaser.Physics.Arcade.Sprite),
    );
    this.physics.add.overlap(this.player.sprite, this.projectiles.enemyBullets, (_p, bObj) => {
      const b = bObj as Phaser.Physics.Arcade.Sprite;
      if (this.player.isInvulnerable() || this.stageCleared || this.isGameOver) return;
      b.destroy();
      this.damagePlayer();
    });
    this.physics.add.overlap(this.player.sprite, this.enemies.enemies, () => {
      if (this.player.isInvulnerable() || this.stageCleared || this.isGameOver) return;
      this.damagePlayer();
    });
    this.physics.add.overlap(this.player.sprite, this.miniBoss.hitGroup, () => {
      if (
        this.player.isInvulnerable() ||
        this.stageCleared ||
        this.isGameOver ||
        !this.miniBoss.active ||
        this.miniBoss.dying ||
        this.miniBoss.defeated
      )
        return;
      this.damagePlayer();
    });
    this.physics.add.overlap(this.player.sprite, this.boss.hitGroup, () => {
      if (
        this.player.isInvulnerable() ||
        this.stageCleared ||
        this.isGameOver ||
        !this.boss.active ||
        this.boss.defeated
      )
        return;
      this.damagePlayer();
    });

    // Camera & HUD
    this.hudRoot = this.add.container(0, 0).setDepth(50);
    this.updateCameraZoomAndLayout();
    if (this.bossRush) {
      this.triggerBossEncounter();
      this.showBanner(`BOSS RUSH ${this.stage.id}/${STAGES.length}`, this.stage.bossName, '#facc15', 2200);
    } else {
      const sub = isVertical ? `${this.stage.subtitle} (CLIMB UPWARD)` : this.stage.subtitle;
      this.showBanner(`STAGE ${this.stage.id}: ${this.stage.name}`, sub, this.stage.palette.accentHex, 2400);
    }

    const escKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    escKey?.on('down', () => {
      if (!this.isGameOver && !this.isVictory && !this.stageCleared) {
        this.setPaused(!this.isPaused);
      }
    });
    const pKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.P);
    pKey?.on('down', () => {
      if (!this.isGameOver && !this.isVictory && !this.stageCleared) {
        this.setPaused(!this.isPaused);
      }
    });
    const mKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.M);
    mKey?.on('down', () => this.toggleMute());

    this.resizeHandler = () => this.updateCameraZoomAndLayout();
    this.scale.on('resize', this.resizeHandler);
    this.events.once('shutdown', () => {
      if (this.resizeHandler) this.scale.off('resize', this.resizeHandler);
      this.player?.destroy();
      if (this.themeModal) {
        this.themeModal.destroy();
        this.themeModal = null;
      }
      setTouchControls(false);
    });

    this.syncWindowState();
  }

  private buildStageGeometry(): void {
    const suffix = this.activeTheme === 'neon_cyber' ? '' : `_${this.activeTheme}`;
    const groundKey = `tile_ground_${this.stageId}${suffix}`;
    const platKey = `tile_plat_${this.stageId}${suffix}`;
    const hazKey = `tile_hazard_${this.stageId}${suffix}`;
    const bridgeKey = `bridge_seg_${this.stageId}${suffix}`;
    const tp = getThemedStagePalette(this.stage, this.activeTheme);

    // Ground segments (32x32 tiles + deep structural base below)
    this.stage.groundSegments.forEach((seg, segIdx) => {
      const tiles = Math.ceil(seg.w / 32);
      for (let i = 0; i < tiles; i++) {
        const tx = seg.x + i * 32 + 16;
        const topTile = this.solidPlatforms.create(tx, seg.y + 16, groundKey) as Phaser.Physics.Arcade.Image;
        topTile.setDepth(8).refreshBody();
        const fillRect = this.add.rectangle(tx, seg.y + 312, 32, 560, tp.groundFill).setDepth(7);
        this.groundFillRects.push(fillRect);
      }

      // Stage 6 Orbital Shipyard: Armored carrier bogies & glowing thruster couplings
      if (this.stage.motif === 'skytrain') {
        const carCenter = seg.x + seg.w * 0.5;
        this.add.rectangle(carCenter, seg.y + 38, seg.w - 16, 12, 0x1e1b4b).setDepth(8);
        this.add.rectangle(carCenter, seg.y + 44, seg.w + 48, 4, 0xf59e0b, 0.45).setDepth(6);
        for (let wx = seg.x + 48; wx < seg.x + seg.w - 32; wx += 140) {
          this.add.circle(wx, seg.y + 42, 11, 0x475569).setStrokeStyle(2, 0xfbbf24).setDepth(9);
          this.add.circle(wx + 32, seg.y + 42, 11, 0x475569).setStrokeStyle(2, 0xfbbf24).setDepth(9);
        }
        if (segIdx > 0) {
          this.add.rectangle(seg.x - 10, seg.y + 24, 24, 10, 0xf97316, 0.85).setDepth(8);
        }
      }
    });

    // Exploding / Collapsing Bridges
    (this.stage.bridges ?? []).forEach((bDef) => {
      const segW = bDef.segmentWidth ?? 64;
      const runtime: BridgeRuntime = { def: bDef, segments: [] };
      const totalW = bDef.segments * segW;

      // End anchor pylons so bridge boundaries are visually readable
      this.add.rectangle(bDef.x + 2, bDef.y + 6, 8, 22, 0x64748b).setStrokeStyle(1, 0xf59e0b).setDepth(10);
      this.add.rectangle(bDef.x + totalW - 2, bDef.y + 6, 8, 22, 0x64748b).setStrokeStyle(1, 0xf59e0b).setDepth(10);

      for (let i = 0; i < bDef.segments; i++) {
        const sx = bDef.x + i * segW + segW * 0.5;
        const sy = bDef.y + 8;
        const segSprite = this.bridgePlatforms.create(sx, sy, bridgeKey) as Phaser.Physics.Arcade.Image;
        segSprite.setDisplaySize(segW, 16).setDepth(9);
        const body = segSprite.body as Phaser.Physics.Arcade.Body;
        body.setAllowGravity(false);
        body.setImmovable(true);
        // bridgeKey is 64x16; setSize takes unscaled source pixels (Phaser multiplies by scaleX/scaleY)
        body.setSize(64, 16, true);
        body.checkCollision.down = false;
        body.checkCollision.left = false;
        body.checkCollision.right = false;

        const segRt: BridgeSegmentRuntime = {
          index: i,
          baseX: sx,
          baseY: sy,
          w: segW,
          sprite: segSprite,
          state: 'intact',
          fuse: 0,
        };
        runtime.segments.push(segRt);
        this.bridgeSegLookup.set(segSprite, { bridge: runtime, seg: segRt });
      }
      this.bridges.push(runtime);
    });

    // Hidden Landmines embedded in ground
    (this.stage.landmines ?? []).forEach((lm, idx) => {
      const mound = this.add.image(lm.x, lm.y, 'landmine_hidden').setOrigin(0.5, 1).setDepth(9);
      const led = this.add.image(lm.x, lm.y - 6, 'landmine_led').setDepth(10).setScale(0.75).setAlpha(0.14);
      const warningRing = this.add
        .circle(lm.x, lm.y - 4, 24, 0xef4444, 0.16)
        .setStrokeStyle(2, 0xfef08a, 0.9)
        .setDepth(11)
        .setVisible(false);
      this.landmines.push({
        x: lm.x,
        y: lm.y,
        sprite: mound,
        led,
        warningRing,
        state: 'hidden',
        fuse: 0,
        phaseOffset: idx * 340,
      });
    });

    // Shootable Explosive Hazard Barrels
    (this.stage.barrels ?? []).forEach((bDef) => {
      const barrel = this.barrelsGroup.create(bDef.x, bDef.y, 'prop_barrel_explosive') as Phaser.Physics.Arcade.Sprite;
      barrel.setOrigin(0.5, 1).setDepth(13);
      const body = barrel.body as Phaser.Physics.Arcade.Body;
      body.setAllowGravity(false);
      body.setImmovable(true);
      body.setSize(22, 30, true);
      barrel.setData('hp', 2);
      barrel.setData('detonated', false);
    });

    // Platforms (stage + arena)
    [...this.stage.platforms, ...this.stage.arenaPlatforms].forEach((p) => {
      const tiles = Math.max(2, Math.round(p.w / 32));
      if (p.moving) {
        const centerX = p.x + (tiles * 32) / 2;
        const plat = this.oneWayPlatforms.create(centerX, p.y + 8, platKey) as Phaser.Physics.Arcade.Image;
        plat.setDisplaySize(tiles * 32, 16).setDepth(9);
        const body = plat.body as Phaser.Physics.Arcade.Body;
        body.setAllowGravity(false);
        body.setImmovable(true);
        body.setSize(32, 16, true);
        body.checkCollision.down = false;
        body.checkCollision.left = false;
        body.checkCollision.right = false;
        this.movingPlatforms.push({
          sprite: plat,
          startX: centerX,
          startY: p.y + 8,
          dx: p.moving.dx,
          dy: p.moving.dy,
          speed: p.moving.speed,
          phase: 0,
        });
      } else if (p.crumbling) {
        const centerX = p.x + (tiles * 32) / 2;
        const plat = this.oneWayPlatforms.create(centerX, p.y + 8, 'prop_crumbling_plat') as Phaser.Physics.Arcade.Image;
        plat.setDisplaySize(tiles * 32, 16).setDepth(9);
        const body = plat.body as Phaser.Physics.Arcade.Body;
        body.setAllowGravity(false);
        body.setImmovable(true);
        body.setSize(32, 16, true);
        body.checkCollision.down = false;
        body.checkCollision.left = false;
        body.checkCollision.right = false;
        const rt: CrumblingPlatRuntime = {
          sprite: plat,
          baseX: centerX,
          baseY: p.y + 8,
          state: 'intact',
          timer: 0,
        };
        this.crumblingPlatforms.push(rt);
        this.crumblingLookup.set(plat, rt);
      } else {
        for (let i = 0; i < tiles; i++) {
          const tx = p.x + i * 32 + 16;
          const plat = this.oneWayPlatforms.create(tx, p.y + 8, platKey) as Phaser.Physics.Arcade.Image;
          plat.setDepth(9);
          const body = plat.body as Phaser.Physics.Arcade.Body;
          body.setAllowGravity(false);
          body.setImmovable(true);
          body.checkCollision.down = false;
          body.checkCollision.left = false;
          body.checkCollision.right = false;
        }
      }

      // Stage-specific platform underside accents
      if (this.stage.motif === 'cryo') {
        for (let ix = p.x + 16; ix < p.x + p.w - 8; ix += 36) {
          this.add.triangle(ix, p.y + 16, 0, 0, 10, 0, 5, 14, 0xbae6fd, 0.8).setOrigin(0.5, 0).setDepth(8);
        }
      } else if (this.stage.motif === 'elevator') {
        this.add.rectangle(p.x + p.w / 2, p.y + 18, p.w - 16, 3, tp.accent, 0.55).setDepth(8);
      } else if (this.stage.motif === 'towers' || this.stage.motif === 'quantum') {
        this.add.rectangle(p.x + p.w / 2, p.y + 18, p.w - 12, 3, tp.platformColor, 0.55).setDepth(8);
      } else if (this.stage.motif === 'skytrain') {
        this.add.rectangle(p.x + p.w / 2, p.y + 16, p.w - 6, 4, 0x1e1b4b).setDepth(8);
      }
    });

    // Hazards (acid, magma, steam vents, laser gates)
    this.stage.hazards.forEach((h) => {
      if (h.kind === 'acid' || h.kind === 'magma') {
        const count = Math.ceil(h.w / 32);
        for (let i = 0; i < count; i++) {
          this.add.image(h.x + i * 32 + 16, h.y + 16, hazKey).setDepth(6);
        }
        const rect = this.add
          .rectangle(h.x + h.w / 2, h.y + h.h / 2, h.w, h.h, tp.hazardColor, 0.25)
          .setDepth(6);
        this.hazards.push({ def: h, rect, active: true, timer: 0 });
      } else if (h.kind === 'steam') {
        this.add.rectangle(h.x + h.w / 2, h.y + h.h - 4, 26, 10, 0x64748b).setDepth(9);
        const rect = this.add
          .rectangle(h.x + h.w / 2, h.y + h.h / 2, h.w - 10, h.h, 0xfef08a, 0.15)
          .setDepth(12);
        this.hazards.push({ def: h, rect, active: false, timer: Math.random() * 1.2 });
      } else if (h.kind === 'laser_gate') {
        this.add.rectangle(h.x + h.w / 2, h.y - 4, 24, 8, 0x475569).setDepth(10);
        this.add.rectangle(h.x + h.w / 2, h.y + h.h - 2, 24, 8, 0x475569).setDepth(10);
        const rect = this.add
          .rectangle(h.x + h.w / 2, h.y + h.h / 2, 10, h.h - 6, tp.hazardColor, 0.25)
          .setDepth(12);
        this.hazards.push({ def: h, rect, active: false, timer: Math.random() * 1.0 });
      }
    });
  }

  private triggerBridgeSegment(bridge: BridgeRuntime, seg: BridgeSegmentRuntime): void {
    if (seg.state !== 'intact') return;
    seg.state = 'triggered';
    seg.fuse = 0.22;
    soundManager.bridgeCrackle();

    // Cascade any untouched segments behind the hero so the bridge collapses sequentially behind them
    for (let j = 0; j < seg.index; j++) {
      const prev = bridge.segments[j];
      if (prev.state === 'intact') {
        prev.state = 'triggered';
        prev.fuse = 0.08 + j * 0.06;
      }
    }
  }

  private resetBridges(): void {
    this.bridges.forEach((bridge) => {
      bridge.segments.forEach((seg) => {
        seg.state = 'intact';
        seg.fuse = 0;
        seg.sprite.setPosition(seg.baseX, seg.baseY).setVisible(true).setAlpha(1);
        seg.sprite.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
        const body = seg.sprite.body as Phaser.Physics.Arcade.Body;
        body.enable = true;
        body.updateFromGameObject();
      });
    });
  }

  private updateBridges(dt: number): void {
    this.bridges.forEach((bridge) => {
      bridge.segments.forEach((seg) => {
        if (seg.state !== 'triggered') return;
        seg.fuse -= dt;
        const flicker = Math.floor(this.time.now / 45) % 2 === 0;
        seg.sprite.x = seg.baseX + (Math.random() - 0.5) * 4;
        seg.sprite.setTint(flicker ? 0xf97316 : 0xef4444).setTintMode(Phaser.TintModes.FILL);

        if (seg.fuse <= 0) {
          seg.state = 'collapsed';
          seg.sprite.setVisible(false);
          (seg.sprite.body as Phaser.Physics.Arcade.Body).enable = false;

          this.enemies.spawnExplosion(seg.baseX, seg.baseY, 12, 0xf97316);
          for (let d = 0; d < 4; d++) {
            const chunk = this.add
              .rectangle(seg.baseX + (d - 1.5) * 12, seg.baseY, 8, 6, d % 2 === 0 ? 0x475569 : 0xf59e0b)
              .setDepth(14);
            this.tweens.add({
              targets: chunk,
              x: chunk.x + (Math.random() - 0.5) * 34,
              y: seg.baseY + 54 + Math.random() * 24,
              angle: (Math.random() - 0.5) * 160,
              alpha: 0,
              duration: 340,
              onComplete: () => chunk.destroy(),
            });
          }
          soundManager.explosion(false);
        }
      });
    });
  }

  private updateLandmines(dt: number): void {
    const now = this.time.now;
    const px = this.player.sprite.x;
    const py = this.player.sprite.y;
    const pBody = this.player.sprite.body as Phaser.Physics.Arcade.Body;
    const grounded = pBody.blocked.down || pBody.touching.down;

    this.landmines.forEach((lm) => {
      if (lm.state === 'exploded') return;

      if (lm.state === 'hidden') {
        const blinkPhase = (now + lm.phaseOffset) % 1350;
        if (blinkPhase < 170) {
          lm.led.setAlpha(0.92).setScale(0.95);
        } else {
          lm.led.setAlpha(0.12).setScale(0.68);
        }

        if (
          !this.stageCleared &&
          !this.isGameOver &&
          this.player.isControllable() &&
          !this.player.isInvulnerable() &&
          grounded &&
          Math.abs(px - lm.x) <= 22 &&
          Math.abs(py - lm.y) <= 18
        ) {
          lm.state = 'armed';
          lm.fuse = 0.19;
          lm.warningRing.setVisible(true);
          soundManager.landmineBeep();
        }
      } else if (lm.state === 'armed') {
        lm.fuse -= dt;
        const flash = Math.floor(now / 45) % 2 === 0;
        lm.led.setAlpha(1).setScale(flash ? 1.45 : 0.9);
        lm.warningRing.setVisible(true).setAlpha(flash ? 0.9 : 0.35);

        if (lm.fuse <= 0) {
          lm.state = 'exploded';
          lm.sprite.setVisible(false);
          lm.led.setVisible(false);
          lm.warningRing.setVisible(false);

          // Scorch crater decal
          this.add.ellipse(lm.x, lm.y + 1, 28, 7, 0x090d16, 0.85).setDepth(9);
          this.enemies.spawnExplosion(lm.x, lm.y - 12, 20, 0xef4444);
          this.spawnLandmineShockwave(lm.x, lm.y - 8);
          soundManager.explosion(true);

          if (
            this.player.canTakeDamage() &&
            !this.stageCleared &&
            !this.isGameOver &&
            Math.abs(px - lm.x) <= 42 &&
            Math.abs(py - lm.y) <= 46
          ) {
            this.damagePlayer();
          }
        }
      }
    });
  }

  private spawnLandmineShockwave(x: number, y: number): void {
    const wave = this.add.circle(x, y, 10, 0xf97316, 0.35).setStrokeStyle(3, 0xfef08a, 0.95).setDepth(25);
    this.tweens.add({
      targets: wave,
      scale: 3.6,
      alpha: 0,
      duration: 240,
      onComplete: () => wave.destroy(),
    });
  }

  private getStageParticleColor(motif: StageConfig['motif']): number {
    const colorMap: Record<StageConfig['motif'], number> = {
      elevator: 0x22d3ee,
      foundry: 0xfb923c,
      cryo: 0xe0f2fe,
      towers: 0x38bdf8,
      storm: 0x38bdf8,
      skytrain: 0xfef3c7,
      quantum: 0xc084fc,
      citadel: 0xef4444,
      jungle: 0x4ade80,
      waterfall: 0x67e8f9,
      highlands: 0xfbbf24,
      fortress: 0xf97316,
      compound: 0xf43f5e,
    };
    return colorMap[motif];
  }

  private syncSkyOrbs(): void {
    const theme = VISUAL_THEMES[this.activeTheme];
    this.skyGlow?.setFillStyle(theme.skyGlowColor, this.activeTheme === 'neon_cyber' ? 0.08 : 0.18);
    if (this.activeTheme === 'solaris_desert') {
      this.skyOrbPrimary?.setVisible(true).setFillStyle(0xfef08a, 0.54).setRadius(42);
      this.skyOrbSecondary?.setVisible(true).setFillStyle(0xf97316, 0.36).setRadius(20);
    } else if (this.activeTheme === 'cryo_void') {
      this.skyOrbPrimary?.setVisible(true).setFillStyle(0x67e8f9, 0.24).setRadius(64);
      this.skyOrbSecondary?.setVisible(true).setFillStyle(0xa5f3fc, 0.2).setRadius(34);
    } else if (this.activeTheme === 'crimson_foundry') {
      this.skyOrbPrimary?.setVisible(true).setFillStyle(0xef4444, 0.26).setRadius(56);
      this.skyOrbSecondary?.setVisible(false);
    } else {
      this.skyOrbPrimary?.setVisible(false);
      this.skyOrbSecondary?.setVisible(false);
    }
  }

  private buildThemeScenery(): void {
    this.themeSceneryObjects.forEach((o) => {
      if (o && typeof (o as { destroy?: () => void }).destroy === 'function') {
        o.destroy();
      }
    });
    this.themeSceneryObjects = [];

    const theme = VISUAL_THEMES[this.activeTheme];

    if (this.activeTheme === 'solaris_desert') {
      this.stage.groundSegments.forEach((seg) => {
        for (let x = seg.x + 80; x < seg.x + seg.w - 60; x += 260) {
          const mound = this.add.ellipse(x, seg.y + 1, 68, 12, 0xd97706, 0.48).setDepth(8);
          const mast = this.add.rectangle(x + 28, seg.y - 26, 4, 52, 0x92400e, 0.72).setDepth(5);
          const dish = this.add.circle(x + 28, seg.y - 54, 7, 0xfbbf24, 0.78).setDepth(5);
          this.themeSceneryObjects.push(mound, mast, dish);
        }
      });
    } else if (this.activeTheme === 'cryo_void') {
      this.stage.groundSegments.forEach((seg) => {
        for (let x = seg.x + 64; x < seg.x + seg.w - 48; x += 240) {
          const spire = this.add
            .triangle(x, seg.y, 0, 0, 12, -34, 24, 0, 0x7dd3fc, 0.52)
            .setOrigin(0.5, 1)
            .setDepth(5);
          const frost = this.add.ellipse(x + 36, seg.y + 1, 56, 8, 0xe0f2fe, 0.55).setDepth(8);
          this.themeSceneryObjects.push(spire, frost);
        }
      });
      this.stage.platforms.forEach((p) => {
        for (let ix = p.x + 20; ix < p.x + p.w - 12; ix += 44) {
          const icicle = this.add
            .triangle(ix, p.y + 16, 0, 0, 10, 0, 5, 14, 0xbae6fd, 0.78)
            .setOrigin(0.5, 0)
            .setDepth(8);
          this.themeSceneryObjects.push(icicle);
        }
      });
    } else if (this.activeTheme === 'crimson_foundry') {
      this.stage.groundSegments.forEach((seg) => {
        for (let x = seg.x + 96; x < seg.x + seg.w - 64; x += 260) {
          const stack = this.add.rectangle(x, seg.y - 30, 12, 60, 0x27272a, 0.75).setDepth(5);
          const vent = this.add.rectangle(x, seg.y - 48, 16, 6, 0xf97316, 0.85).setDepth(5);
          const glow = this.add.rectangle(x + 48, seg.y + 2, 34, 6, 0xef4444, 0.72).setDepth(8);
          this.themeSceneryObjects.push(stack, vent, glow);
        }
      });
    } else {
      this.stage.groundSegments.forEach((seg) => {
        for (let x = seg.x + 110; x < seg.x + seg.w - 70; x += 300) {
          const pylon = this.add.rectangle(x, seg.y - 28, 6, 56, 0x0f172a, 0.78).setStrokeStyle(1, theme.accent).setDepth(5);
          const holo = this.add.rectangle(x, seg.y - 46, 18, 8, theme.secondary, 0.55).setDepth(5);
          this.themeSceneryObjects.push(pylon, holo);
        }
      });
    }
  }

  private buildStageEnvironment(): void {
    const motif = this.stage.motif;
    const isVert = this.stage.direction === 'vertical';
    const tp = getThemedStagePalette(this.stage, this.activeTheme);

    const addCampfire = (x: number, y: number) => {
      this.add.image(x, y + 2, 'prop_campfire').setOrigin(0.5, 1).setDepth(7);
      const glow = this.add.circle(x, y - 14, 34, 0xf97316, 0.16).setDepth(6);
      this.pulsingProps.push({ obj: glow, baseAlpha: 0.16, speed: 6.5, offset: x * 0.03 });
    };

    const addLantern = (x: number, y: number) => {
      const lantern = this.add.image(x, y, 'prop_lantern').setOrigin(0.5, 0).setDepth(7);
      const glow = this.add.circle(x, y + 16, 22, 0xfbbf24, 0.14).setDepth(6);
      this.swayingVines.push({ obj: lantern, baseAngle: 0, speed: 1.8 + (x % 3) * 0.25 });
      this.pulsingProps.push({ obj: glow, baseAlpha: 0.14, speed: 4.0, offset: (x + y) * 0.02 });
    };

    const addBanner = (x: number, y: number, tint: number) => {
      const banner = this.add.image(x, y, 'prop_banner').setOrigin(0.5, 0).setTint(tint).setDepth(6);
      this.swayingVines.push({ obj: banner, baseAngle: 0, speed: 2.1 + (x % 4) * 0.2 });
    };

    // Biome-specific structural atmosphere
    if (motif === 'elevator') {
      if (isVert) {
        for (let y = 120; y < this.stage.worldHeight; y += 260) {
          const beacon = this.add.rectangle(36, y, 8, 16, 0x22d3ee, 0.7).setDepth(4);
          const beaconR = this.add.rectangle(this.stage.length - 36, y, 8, 16, 0x22d3ee, 0.7).setDepth(4);
          this.pulsingProps.push({ obj: beacon, baseAlpha: 0.65, speed: 2.4, offset: y * 0.01 });
          this.pulsingProps.push({ obj: beaconR, baseAlpha: 0.65, speed: 2.4, offset: y * 0.01 });
        }
      } else {
        for (let x = 160; x < this.stage.length; x += 320) {
          this.add.rectangle(x, 120, 4, 340, 0x334155, 0.55).setDepth(3);
          const beacon = this.add.rectangle(x, 110 + (x % 90), 8, 12, 0x22d3ee, 0.7).setDepth(4);
          this.pulsingProps.push({ obj: beacon, baseAlpha: 0.65, speed: 2.2, offset: x * 0.01 });
        }
      }
    } else if (motif === 'towers' || motif === 'fortress') {
      const span = isVert ? this.stage.worldHeight : this.stage.length;
      for (let pos = 220; pos < span; pos += 480) {
        const col = motif === 'fortress' ? 0xf97316 : pos % 960 === 220 ? 0x38bdf8 : 0xe879f9;
        const bx = isVert ? (pos % 960 === 220 ? 120 : 680) : pos;
        const by = isVert ? pos : 420;
        const beam = this.add
          .triangle(bx, by, 0, 0, -48, -460, 48, -460, col, 0.14)
          .setOrigin(0.5, 1)
          .setDepth(3);
        this.searchlights.push({ shape: beam, baseRot: ((pos % 3) - 1) * 0.2, speed: 0.85, amp: 0.32 });
      }
    } else if (motif === 'storm') {
      for (let x = 190; x < this.stage.length; x += 360) {
        this.add.rectangle(x, 40, 6, 120, 0x1e293b, 0.85).setDepth(3);
        const arc = this.add.rectangle(x, 102, 14, 14, 0x38bdf8, 0.72).setDepth(4);
        this.pulsingProps.push({ obj: arc, baseAlpha: 0.6, speed: 3.4, offset: x * 0.02 });
      }
    } else if (motif === 'quantum') {
      for (let x = 200; x < this.stage.length; x += 340) {
        const conduit = this.add.rectangle(x, 180, 6, 360, 0xa855f7, 0.22).setDepth(3);
        this.pulsingProps.push({ obj: conduit, baseAlpha: 0.25, speed: 2.0, offset: x * 0.015 });
      }
    } else if (motif === 'jungle') {
      for (let x = 140; x < this.stage.length; x += 260) {
        const vineCluster = this.add
          .image(x, 0, 'prop_vines_cluster')
          .setOrigin(0.5, 0)
          .setScale(1 + (x % 3) * 0.18)
          .setAlpha(0.86)
          .setDepth(5);
        this.swayingVines.push({ obj: vineCluster, baseAngle: 0, speed: 1.15 + (x % 3) * 0.25 });
      }
    } else if (motif === 'waterfall') {
      for (let y = 180; y < this.stage.worldHeight; y += 260) {
        const mist = this.add.rectangle(400, y, 680, 28, 0xbae6fd, 0.09).setDepth(3);
        this.pulsingProps.push({ obj: mist, baseAlpha: 0.09, speed: 1.8, offset: y * 0.01 });
        // Shimmering vertical waterfall streams in the distance
        const streamX = y % 520 === 180 ? 150 : 650;
        const stream = this.add.rectangle(streamX, y, 36, 220, 0x38bdf8, 0.11).setDepth(3);
        this.pulsingProps.push({ obj: stream, baseAlpha: 0.11, speed: 3.0, offset: y * 0.02 });
      }
    } else if (motif === 'compound') {
      for (let x = 220; x < this.stage.length; x += 380) {
        const strobe = this.add.rectangle(x, 96, 16, 10, 0xef4444, 0.65).setDepth(4);
        this.pulsingProps.push({ obj: strobe, baseAlpha: 0.45, speed: 4.2, offset: x * 0.02 });
      }
    }

    // Human & Organic Lived-In World Dressing along Ground Segments
    this.stage.groundSegments.forEach((seg, segIdx) => {
      if (seg.w < 240) return;
      const step = 340;
      for (let x = seg.x + 110; x < seg.x + seg.w - 90; x += step) {
        const pick = (segIdx + Math.floor(x / step)) % 4;
        if (motif === 'jungle') {
          if (pick === 0) {
            this.add.image(x, seg.y + 2, 'prop_ruin_pillar').setOrigin(0.5, 1).setAlpha(0.82).setDepth(5);
          } else if (pick === 1) {
            addCampfire(x, seg.y);
            this.add.image(x + 34, seg.y + 2, 'prop_crate_wood').setOrigin(0.5, 1).setDepth(7);
          } else if (pick === 2) {
            this.add.image(x, seg.y + 2, 'prop_sandbags').setOrigin(0.5, 1).setDepth(7);
          } else {
            this.add.image(x, seg.y + 2, 'prop_signpost').setOrigin(0.5, 1).setDepth(7);
          }
        } else if (motif === 'highlands') {
          if (pick === 0) {
            this.add.image(x, seg.y + 2, 'prop_sandbags').setOrigin(0.5, 1).setDepth(7);
          } else if (pick === 1) {
            addCampfire(x, seg.y);
          } else if (pick === 2) {
            this.add.image(x, seg.y + 2, 'prop_signpost').setOrigin(0.5, 1).setDepth(7);
            this.add.image(x + 30, seg.y + 2, 'prop_crate_wood').setOrigin(0.5, 1).setDepth(7);
          } else {
            this.add.image(x, seg.y + 2, 'prop_ruin_pillar').setOrigin(0.5, 1).setTint(0xd97706).setAlpha(0.75).setDepth(5);
          }
        } else if (motif === 'fortress' || motif === 'compound' || motif === 'foundry' || motif === 'citadel') {
          if (pick === 0) {
            this.add.image(x, seg.y + 2, 'prop_sandbags').setOrigin(0.5, 1).setDepth(7);
          } else if (pick === 1) {
            this.add.image(x, seg.y + 2, 'prop_crate_wood').setOrigin(0.5, 1).setDepth(7);
            this.add.image(x + 26, seg.y + 2, 'prop_crate_wood').setOrigin(0.5, 1).setScale(0.82).setDepth(7);
          } else if (pick === 2) {
            addCampfire(x, seg.y);
          } else {
            this.add.image(x, seg.y + 2, 'prop_signpost').setOrigin(0.5, 1).setDepth(7);
          }
        } else if (motif === 'cryo') {
          if (pick === 0 || pick === 2) {
            this.add.image(x, seg.y + 2, 'prop_crate_wood').setOrigin(0.5, 1).setTint(0xbae6fd).setDepth(7);
            addCampfire(x + 36, seg.y);
          } else if (pick === 1) {
            this.add.image(x, seg.y + 2, 'prop_sandbags').setOrigin(0.5, 1).setTint(0xe0f2fe).setDepth(7);
          } else {
            this.add.image(x, seg.y + 2, 'prop_signpost').setOrigin(0.5, 1).setDepth(7);
          }
        } else {
          // elevator, towers, storm, skytrain, quantum, waterfall bottom dock
          if (pick === 0) {
            this.add.image(x, seg.y + 2, 'prop_crate_wood').setOrigin(0.5, 1).setDepth(7);
          } else if (pick === 1) {
            this.add.image(x, seg.y + 2, 'prop_sandbags').setOrigin(0.5, 1).setDepth(7);
          } else if (pick === 2) {
            this.add.image(x, seg.y + 2, 'prop_signpost').setOrigin(0.5, 1).setDepth(7);
          } else {
            addCampfire(x, seg.y);
          }
        }
      }
    });

    // Platform Organic / Human Accents (mossy ledges, swaying lanterns, tattered banners, sniper sandbags)
    this.stage.platforms.forEach((p, idx) => {
      if (p.moving || p.crumbling) return;
      if ((motif === 'jungle' || motif === 'waterfall') && idx % 2 === 0) {
        for (let mx = p.x + 16; mx < p.x + p.w - 8; mx += 32) {
          this.add.image(mx, p.y + 12, 'prop_moss_ledge').setOrigin(0.5, 0).setDepth(8);
        }
      }
      if (idx % 3 === 1) {
        addLantern(p.x + 16, p.y + 16);
      }
      if (idx % 4 === 2) {
        addBanner(p.x + p.w - 20, p.y + 16, tp.accent);
      }
      if (idx % 5 === 3 && p.w >= 160) {
        this.add.image(p.x + 32, p.y + 2, 'prop_sandbags').setOrigin(0.5, 1).setScale(0.75).setDepth(8);
      }
    });
  }

  private buildAmbientParticles(): void {
    this.ambientParticles.forEach((ap) => ap.rect.destroy());
    this.ambientParticles = [];

    const motif = this.stage.motif;
    const theme = VISUAL_THEMES[this.activeTheme];
    const kind = theme.weatherKind;
    const count = kind === 'sandstorm' || kind === 'blizzard' || motif === 'skytrain' || motif === 'waterfall' ? 28 : 22;
    const baseColor = this.getStageParticleColor(motif);
    const color = this.activeTheme === 'neon_cyber' ? baseColor : theme.particleColor;

    for (let i = 0; i < count; i++) {
      const w = kind === 'sandstorm' || motif === 'skytrain' ? 18 + (i % 3) * 10 : kind === 'blizzard' ? 4 : 3;
      const h = kind === 'sandstorm' || motif === 'skytrain' ? 2 : kind === 'blizzard' || motif === 'waterfall' ? 6 : 3;
      const rect = this.add
        .rectangle(Math.random() * 1100, Math.random() * 480, w, h, color, kind === 'sandstorm' || motif === 'skytrain' ? 0.42 : 0.62)
        .setDepth(4)
        .setScrollFactor(0);
      let vx = (Math.random() - 0.5) * 22;
      let vy = 0;
      if (kind === 'sandstorm') {
        vx = -230 - Math.random() * 120;
        vy = 10 + Math.random() * 14;
      } else if (kind === 'blizzard') {
        vx = -65 - Math.random() * 45;
        vy = 54 + Math.random() * 42;
      } else if (kind === 'embers') {
        vx = (Math.random() - 0.5) * 32;
        vy = -48 - Math.random() * 36;
      } else {
        vx =
          motif === 'skytrain'
            ? -240 - Math.random() * 140
            : motif === 'cryo' || motif === 'storm' || motif === 'highlands'
              ? -35 - Math.random() * 25
              : (Math.random() - 0.5) * 22;
        vy =
          motif === 'foundry' || motif === 'quantum' || motif === 'fortress'
            ? -38 - Math.random() * 32
            : motif === 'cryo' || motif === 'waterfall'
              ? 52 + Math.random() * 40
              : motif === 'elevator' || motif === 'jungle'
                ? -20 - Math.random() * 20
                : 0;
      }
      this.ambientParticles.push({ rect, vx, vy });
    }
  }

  public update(_time: number, delta: number): void {
    gamepadManager.update();
    const gpMenu = gamepadManager.getMenu();
    if (gpMenu.connected) {
      if (this.themeModal) {
        if (gpMenu.backJustPressed) {
          this.applyVisualTheme(normalizeThemeId(sharedProgress.theme), false);
          this.themeModal.destroy();
          this.themeModal = null;
        }
      } else if (this.isPaused) {
        if (gpMenu.startJustPressed || gpMenu.backJustPressed) {
          this.setPaused(false);
        }
      } else if (this.isGameOver) {
        if (gpMenu.confirmJustPressed) {
          this.scene.restart({
            stageId: this.stageId,
            difficulty: this.difficulty,
            score: 0,
            lives: DIFFICULTY_MODES[this.difficulty].lives,
            weapon: GAME_CONFIG.player.defaultWeapon,
            weaponLevel: GAME_CONFIG.player.defaultWeaponLevel,
            bombs: this.bossRush ? GAME_CONFIG.player.bossRushStartingBombs : GAME_CONFIG.player.defaultBombs,
            shield: GAME_CONFIG.player.defaultShield,
            bossRush: this.bossRush,
          });
          return;
        } else if (gpMenu.backJustPressed) {
          this.scene.start('TitleScene');
          return;
        }
      } else if (this.isVictory) {
        if (gpMenu.confirmJustPressed) {
          this.scene.restart({
            stageId: GAME_CONFIG.progression.defaultStartStage,
            difficulty: this.difficulty,
            score: 0,
            lives: DIFFICULTY_MODES[this.difficulty].lives,
            weapon: GAME_CONFIG.player.defaultWeapon,
            weaponLevel: GAME_CONFIG.player.defaultWeaponLevel,
            bombs: this.bossRush ? GAME_CONFIG.player.bossRushStartingBombs : GAME_CONFIG.player.defaultBombs,
            shield: GAME_CONFIG.player.defaultShield,
            bossRush: this.bossRush,
          });
          return;
        } else if (gpMenu.backJustPressed) {
          this.scene.start('TitleScene');
          return;
        }
      } else if (!this.stageCleared && gpMenu.startJustPressed) {
        this.setPaused(true);
      }
    }

    if (this.isPaused || this.isGameOver || this.isVictory) {
      this.syncWindowState();
      return;
    }

    const dt = Math.min(0.05, delta / 1000);
    const cam = this.cameras.main;

    // Update moving platforms (supports both horizontal dx and vertical dy!)
    this.movingPlatforms.forEach((mp) => {
      const sp = mp.sprite;
      const body = sp.body as Phaser.Physics.Arcade.Body;
      const prevX = sp.x;
      const prevY = sp.y;
      const span = Math.max(1, Math.hypot(mp.dx, mp.dy));
      mp.phase += (mp.speed / span) * dt;
      const offset = Math.sin(mp.phase);
      sp.x = mp.startX + mp.dx * offset;
      sp.y = mp.startY + mp.dy * offset;
      body.updateFromGameObject();

      if (this.standingMovingPlat === mp) {
        const pBody = this.player.sprite.body as Phaser.Physics.Arcade.Body;
        const stillOverPlat = pBody.right > body.left - 2 && pBody.left < body.right + 2;
        if ((pBody.blocked.down || pBody.touching.down) && pBody.velocity.y >= 0 && stillOverPlat) {
          const moveX = sp.x - prevX;
          const moveY = sp.y - prevY;
          this.player.sprite.x += moveX;
          this.player.sprite.y += moveY;
          pBody.position.x += moveX;
          pBody.position.y += moveY;
        }
      }
    });
    this.standingMovingPlat = null;

    // Animate stage environmental props
    this.searchlights.forEach((sl) => {
      sl.shape.setRotation(sl.baseRot + Math.sin(this.time.now * 0.001 * sl.speed) * sl.amp);
    });
    this.swayingVines.forEach((sv) => {
      sv.obj.setRotation(sv.baseAngle + Math.sin(this.time.now * 0.0015 * sv.speed) * 0.09);
    });
    this.pulsingProps.forEach((pp) => {
      pp.obj.setAlpha(Math.max(0.03, pp.baseAlpha + Math.sin(this.time.now * 0.001 * pp.speed + pp.offset) * 0.08));
    });

    // Update crumbling platforms, exploding bridges & hidden landmines
    this.updateCrumblingPlatforms(dt);
    this.updateBridges(dt);
    this.updateLandmines(dt);

    // Update Incoming Boss Warning Siren & Flashing Alert Banner sequence
    if (this.bossWarningActive) {
      this.bossWarningTimer -= dt;
      if (this.bossWarningGroup && this.bossWarningGroup.visible) {
        const flash = Math.floor(this.time.now / 110) % 2 === 0;
        this.bossWarningTitle?.setColor(flash ? '#ef4444' : '#fde047');
        this.bossWarningFrame?.setStrokeStyle(3, flash ? 0xef4444 : 0xfacc15, 0.95);
        this.bossWarningTopBar?.setFillStyle(flash ? 0xef4444 : 0xf59e0b, 0.92);
        this.bossWarningBotBar?.setFillStyle(flash ? 0xef4444 : 0xf59e0b, 0.92);
        this.bossWarningGroup.setAlpha(0.88 + Math.sin(this.time.now * 0.025) * 0.12);
      }
      if (this.bossWarningTimer <= 0) {
        this.finishBossWarningAndSpawn();
      }
    }

    // Update timed hazards (steam / laser gates)
    const playerHitBounds = this.player.getHitBounds();
    this.hazards.forEach((hz) => {
      if (hz.def.kind === 'acid' || hz.def.kind === 'magma') {
        hz.rect.setAlpha(0.18 + Math.sin(this.time.now * 0.008) * 0.08);
      } else {
        const period = (hz.def.periodMs ?? 2400) / 1000;
        hz.timer = (hz.timer + dt) % period;
        const phase = hz.timer / period;
        if (phase < 0.45) {
          hz.active = false;
          hz.rect.setFillStyle(this.stage.palette.hazardColor, 0.08);
        } else if (phase < 0.65) {
          hz.active = false;
          const blink = Math.floor(this.time.now / 70) % 2 === 0;
          hz.rect.setFillStyle(0xfef08a, blink ? 0.55 : 0.18);
        } else {
          hz.active = true;
          hz.rect.setFillStyle(this.stage.palette.hazardColor, 0.92);
        }
      }

      const isPitHazard = hz.def.kind === 'magma' || hz.def.kind === 'acid';
      if (hz.active && (isPitHazard || !this.player.isInvulnerable()) && !this.stageCleared && !this.isGameOver) {
        const hb = hz.rect.getBounds();
        if (Phaser.Geom.Intersects.RectangleToRectangle(playerHitBounds, hb)) {
          this.damagePlayer(isPitHazard);
        }
      }
    });

    // Periodic wind gust on windy stages
    let windPush = 0;
    if (this.stage.windForceX !== 0) {
      this.windTimer = (this.windTimer + dt) % 6.0;
      this.windActive = this.windTimer >= 3.2;
      if (this.windActive) {
        windPush = this.stage.windForceX;
      }
      this.windNoticeText.setVisible(this.windActive);
    } else {
      this.windNoticeText.setVisible(false);
    }

    // Hoverbike High-Speed Zone entry/exit (regular stages)
    if (!this.bossRush && this.stage.hoverbikeZone) {
      const hz = this.stage.hoverbikeZone;
      if (!this.hoverbikeEntered && this.player.sprite.x >= hz.startX && this.player.sprite.x < hz.endX) {
        this.hoverbikeEntered = true;
        this.player.onHoverbike = true;
        soundManager.hoverbikeEngage();
        this.showBanner('HOVERBIKE ENGAGED!', 'HIGH-SPEED ASSAULT // JUMP OVER GAPS', '#22d3ee', 2000);
      } else if (this.hoverbikeEntered && !this.hoverbikeExited && this.player.sprite.x >= hz.endX) {
        this.hoverbikeExited = true;
        this.player.onHoverbike = false;
        this.showBanner('HOVERBIKE DISENGAGED', 'APPROACHING MID-SECTOR TARGET', '#fde047', 1600);
      }
    }

    const isVertical = this.stage.direction === 'vertical';

    // Check Mid-Stage Mini-Boss & Squad Ambush trigger
    const miniBossReady =
      !this.bossRush &&
      this.stage.miniBoss &&
      !this.miniBossTriggered &&
      !this.bossTriggered &&
      (isVertical
        ? this.stage.miniBoss.triggerY !== undefined && this.player.sprite.y <= this.stage.miniBoss.triggerY
        : this.player.sprite.x >= this.stage.miniBoss.triggerX);

    if (miniBossReady && this.stage.miniBoss) {
      this.miniBossTriggered = true;
      this.player.onHoverbike = false;
      const mb = this.stage.miniBoss;
      const arenaLeft = isVertical ? 0 : Math.max(0, mb.triggerX - 200);
      const arenaRight = isVertical ? this.stage.length : Math.min(this.stage.arenaX - 120, arenaLeft + 740);
      const seg = this.stage.groundSegments.find((s) => mb.triggerX >= s.x && mb.triggerX <= s.x + s.w);
      const groundY = isVertical ? (mb.triggerY ?? 1500) : seg ? seg.y : 396;
      this.miniBossCenterY = isVertical ? groundY - 120 : 230;
      soundManager.bossWarning();
      this.showBanner(`MINI-BOSS // ${mb.name}`, mb.subtitle, '#f97316', 2400);
      this.miniBoss.spawn(mb, arenaLeft, arenaRight, groundY, (dx, dy) => {
        this.enemies.spawnExplosion(dx, dy, 24, 0xf97316);
        this.addScore(600);
        this.spawnFloatingText(dx, dy - 20, '+600', '#facc15', '14px');
        this.enemies.spawnPowerUp(dx, dy);
        this.showBanner('MINI-BOSS DESTROYED!', 'ADVANCE TO SECTOR BOSS', '#4ade80', 1800);
      });
    } else if (
      !this.bossRush &&
      this.stage.ambush &&
      !this.ambushTriggered &&
      !this.bossTriggered &&
      !isVertical &&
      this.player.sprite.x >= this.stage.ambush.triggerX
    ) {
      this.ambushTriggered = true;
      soundManager.bossWarning();
      this.showBanner(this.stage.ambush.title, this.stage.ambush.subtitle, '#facc15', 2200);
      this.enemies.spawnAmbushWave(this.stage.ambush.spawns);
    }

    // Check Boss Arena trigger
    const bossReady = isVertical
      ? this.player.sprite.y <= (this.stage.arenaY || 396) + 4
      : this.player.sprite.x >= this.stage.arenaX + 120;
    if (!this.bossTriggered && bossReady) {
      this.player.onHoverbike = false;
      this.triggerBossEncounter();
    }

    // Camera scroll / clamp (Horizontal vs Vertical Climbing)
    const visW = cam.width / this.camZoom;
    const visH = cam.height / this.camZoom;
    const touchReserve = this.getTouchBottomReserve(this.scale.height);
    if (isVertical) {
      this.camLockedLeft = 0;
      this.camLockedRight = this.stage.length;
      if (visW < this.stage.length) {
        cam.scrollX = Phaser.Math.Clamp(
          this.player.sprite.x - cam.width * 0.5,
          -(cam.width - visW) * 0.5,
          this.stage.length - visW - (cam.width - visW) * 0.5,
        );
      } else {
        cam.scrollX = (this.stage.length - cam.width) * 0.5;
      }

      const vertShift = touchReserve > 0 ? Math.round((touchReserve * 0.35) / this.camZoom) : 0;
      const minScrollY = 230 - cam.height * 0.5;
      const maxScrollY = this.stage.worldHeight - (touchReserve > 0 ? 165 : 220) - cam.height * 0.5;
      if (this.bossTriggered) {
        cam.scrollY = Phaser.Math.Linear(cam.scrollY, minScrollY, Math.min(1, dt * 6));
      } else if (this.miniBoss.active && !this.miniBoss.defeated) {
        const targetY = Phaser.Math.Clamp(this.miniBossCenterY - cam.height * 0.5 + vertShift, minScrollY, maxScrollY);
        cam.scrollY = Phaser.Math.Linear(cam.scrollY, targetY, Math.min(1, dt * 6));
      } else {
        const desiredY = Phaser.Math.Clamp(
          this.player.sprite.y - cam.height * (touchReserve > 0 ? 0.5 : 0.55) + vertShift,
          minScrollY,
          maxScrollY,
        );
        cam.scrollY = Phaser.Math.Linear(cam.scrollY, desiredY, Math.min(1, dt * 10));
      }
    } else {
      if (this.bossTriggered) {
        const targetLeft = this.stage.arenaX;
        this.camLockedLeft = targetLeft;
        this.camLockedRight = Math.min(this.stage.length, targetLeft + 740);
        const centerTargetX = (this.camLockedLeft + this.camLockedRight) * 0.5;
        cam.scrollX = Phaser.Math.Linear(cam.scrollX, centerTargetX - cam.width * 0.5, Math.min(1, dt * 6));
      } else if (this.miniBoss.active && !this.miniBoss.defeated) {
        this.camLockedLeft = this.miniBoss.arenaLeft;
        this.camLockedRight = this.miniBoss.arenaRight;
        const centerTargetX = (this.camLockedLeft + this.camLockedRight) * 0.5;
        cam.scrollX = Phaser.Math.Linear(cam.scrollX, centerTargetX - cam.width * 0.5, Math.min(1, dt * 6));
      } else {
        this.camLockedLeft = 0;
        const desiredScrollX = Phaser.Math.Clamp(
          this.player.sprite.x - cam.width * 0.5 + (this.player.onHoverbike ? 130 : 80),
          this.camLockedLeft - (cam.width - visW) * 0.5,
          this.stage.length - visW - (cam.width - visW) * 0.5,
        );
        cam.scrollX = desiredScrollX;
        this.camLockedRight = this.stage.length;
      }
      const h = this.scale.height;
      const targetCamCenterY =
        touchReserve > 0
          ? Phaser.Math.Clamp(396 - (h * 0.5 - touchReserve) / this.camZoom, 230, 336)
          : 230;
      cam.scrollY = targetCamCenterY - cam.height * 0.5;
    }

    // Update seamless parallax (horizontal & vertical)
    const camLeftWorld = cam.scrollX + (cam.width - visW) * 0.5;
    const camRightWorld = camLeftWorld + visW;
    const camTopWorld = cam.scrollY + (cam.height - visH) * 0.5;
    const camBottomWorld = camTopWorld + visH;
    this.farBg.tilePositionX = camLeftWorld * 0.25 + (this.stage.motif === 'skytrain' ? this.time.now * 0.035 : 0);
    this.themeMidBg.tilePositionX = camLeftWorld * 0.52 + (this.stage.motif === 'skytrain' ? this.time.now * 0.065 : 0);
    if (isVertical) {
      this.farBg.tilePositionY = camTopWorld * 0.24;
      this.themeMidBg.tilePositionY = camTopWorld * 0.45;
    }

    // Ambient particles
    this.ambientParticles.forEach((ap) => {
      ap.rect.x += (ap.vx + (this.windActive ? -140 : 0)) * dt;
      ap.rect.y += ap.vy * dt;
      if (ap.rect.x < 0) ap.rect.x += cam.width;
      if (ap.rect.x > cam.width) ap.rect.x -= cam.width;
      if (ap.rect.y < 0) ap.rect.y += cam.height;
      if (ap.rect.y > cam.height) ap.rect.y -= cam.height;
    });

    // Update Player
    const arenaLocked = this.bossTriggered || (this.miniBoss.active && !this.miniBoss.defeated);
    const minPlayX = arenaLocked ? this.camLockedLeft : 0;
    const maxPlayX = arenaLocked ? this.camLockedRight : this.stage.length;
    const safeYThreshold = isVertical ? this.stage.worldHeight - 25 : 425;
    this.player.update(dt, this.stage.frictionMultiplier, windPush, minPlayX, maxPlayX, safeYThreshold);

    // Pitfall check (still kills hero even during 5s blinking invulnerability)
    const pitY = isVertical ? this.stage.worldHeight + 45 : 465;
    if (this.player.sprite.y > pitY && !this.stageCleared && !this.isGameOver && this.player.isControllable()) {
      this.damagePlayer(true);
    }

    // Update Enemies, Mini-Boss & Boss
    this.enemies.update(
      dt,
      camLeftWorld,
      camRightWorld,
      this.player.sprite.x,
      this.player.sprite.y,
      this.boss.active || this.bossWarningActive,
      camTopWorld,
      camBottomWorld,
    );
    this.miniBoss.update(dt, this.player.sprite.x, this.player.sprite.y);
    this.boss.update(dt, this.player.sprite.x, this.player.sprite.y);
    if (
      this.boss.active &&
      !this.boss.defeated &&
      !this.player.isInvulnerable() &&
      !this.stageCleared &&
      !this.isGameOver &&
      this.boss.isTouchingHazard(this.player.getHitBounds())
    ) {
      this.damagePlayer();
    }

    // Update Projectiles & Bombs
    const targets: Targetable[] = [
      ...this.enemies.getTargets(),
      ...this.miniBoss.getTargets(),
      ...this.boss.getTargets(),
    ];
    this.projectiles.update(
      dt,
      camLeftWorld,
      camRightWorld,
      targets,
      (bomb) => this.detonateBomb(bomb),
      camTopWorld,
      camBottomWorld,
    );

    this.refreshHUD();
    this.syncWindowState();
  }

  private updateCrumblingPlatforms(dt: number): void {
    this.crumblingPlatforms.forEach((cp) => {
      if (cp.state === 'shaking') {
        cp.timer -= dt;
        cp.sprite.x = cp.baseX + (Math.random() - 0.5) * 4;
        const flash = Math.floor(this.time.now / 65) % 2 === 0;
        cp.sprite.setTint(flash ? 0xf59e0b : 0xa8a29e).setTintMode(Phaser.TintModes.MULTIPLY);
        if (cp.timer <= 0) {
          cp.state = 'collapsed';
          cp.timer = 3.5;
          cp.sprite.setVisible(false);
          (cp.sprite.body as Phaser.Physics.Arcade.Body).enable = false;
          this.enemies.spawnExplosion(cp.baseX, cp.baseY, 8, 0xa8a29e);
          soundManager.explosion(false);
        }
      } else if (cp.state === 'collapsed') {
        cp.timer -= dt;
        if (cp.timer <= 0) {
          cp.state = 'intact';
          cp.sprite.setPosition(cp.baseX, cp.baseY).setVisible(true).setAlpha(1);
          cp.sprite.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
          const body = cp.sprite.body as Phaser.Physics.Arcade.Body;
          body.enable = true;
          body.updateFromGameObject();
        }
      }
    });
  }

  private triggerBossEncounter(): void {
    this.bossTriggered = true;
    this.bossWarningActive = true;
    this.bossWarningTimer = GAME_CONFIG.timing.bossWarningDurationSec;
    this.projectiles.enemyBullets.clear(true, true);
    if (this.bannerText) {
      this.tweens.killTweensOf(this.bannerText);
      this.bannerText.setVisible(false);
    }
    soundManager.bossWarningSiren();
    if (this.bossWarningGroup) {
      this.bossWarningName?.setText(this.stage.bossName);
      this.bossWarningSub?.setText(this.stage.bossSubtitle);
      this.bossWarningGroup.setVisible(true).setAlpha(1);
    }
  }

  private finishBossWarningAndSpawn(): void {
    this.bossWarningActive = false;
    this.bossWarningTimer = 0;
    if (this.bossWarningGroup) {
      this.bossWarningGroup.setVisible(false);
    }
    soundManager.playBgm('boss', 0.96 + (this.stageId % 5) * 0.025);

    const isVertical = this.stage.direction === 'vertical';
    const arenaLeft = isVertical ? 0 : this.stage.arenaX;
    const arenaRight = isVertical ? this.stage.length : Math.min(this.stage.length, arenaLeft + 740);
    this.boss.spawnBoss(this.stageId, this.stage.bossName, arenaLeft, arenaRight, this.stage.motif, {
      onDefeated: () => this.onBossDefeated(),
      onSpawnMinion: (def) => this.enemies.spawnBossMinion(def),
      onCountMinions: () => this.enemies.countBossMinions(),
      onClearMinions: () => this.enemies.clearBossMinions(),
    });
    this.bossBarGroup.setVisible(true);
  }

  private onBulletHitBarrel(bullet: Phaser.Physics.Arcade.Sprite, barrel: Phaser.Physics.Arcade.Sprite): void {
    if (!bullet.active || !barrel.active || barrel.getData('detonated')) return;
    const dmg = (bullet.getData('damage') as number) || 1;
    const hx = bullet.x;
    const hy = bullet.y;
    if (!bullet.getData('piercing')) {
      bullet.destroy();
    }
    this.projectiles.spawnHitSparks(hx, hy, 0xfacc15, 5, false);
    const hp = ((barrel.getData('hp') as number) || 2) - dmg;
    barrel.setData('hp', hp);
    if (hp <= 0) {
      this.detonateBarrel(barrel);
    } else {
      barrel.setTint(0xfef08a).setTintMode(Phaser.TintModes.FILL);
      this.time.delayedCall(75, () => {
        if (barrel.active) barrel.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
      });
      soundManager.enemyHit();
    }
  }

  private detonateBarrel(barrel: Phaser.Physics.Arcade.Sprite): void {
    if (!barrel.active || barrel.getData('detonated')) return;
    barrel.setData('detonated', true);
    const bx = barrel.x;
    const by = barrel.y - 14;
    barrel.destroy();

    const radius = 138;
    const blastDmg = 9;
    this.projectiles.spawnBombBlastVisual(bx, by, radius);
    this.enemies.spawnExplosion(bx, by, 18, 0xef4444);
    soundManager.explosion(true);
    this.spawnFloatingText(bx, by - 18, 'BOOM!', '#f97316', '13px');

    // Blast damages nearby enemies (bypassing shields!)
    const enemies = [...this.enemies.enemies.getChildren()] as Phaser.Physics.Arcade.Sprite[];
    enemies.forEach((e) => {
      if (!e.active) return;
      if (Phaser.Math.Distance.Between(bx, by, e.x, e.y - e.displayHeight * 0.4) <= radius) {
        const ex = e.x;
        const ey = e.y - e.displayHeight * 0.5;
        const res = this.enemies.damageEnemy(e, blastDmg, bx, true);
        if (res.killed) {
          this.spawnFloatingText(ex, ey - 10, `+${res.score}`, '#fef08a');
          this.addScore(res.score);
        }
      }
    });

    // Chain-detonate nearby barrels
    const others = [...this.barrelsGroup.getChildren()] as Phaser.Physics.Arcade.Sprite[];
    others.forEach((other) => {
      if (!other.active || other.getData('detonated')) return;
      if (Phaser.Math.Distance.Between(bx, by, other.x, other.y - 14) <= radius) {
        this.time.delayedCall(95, () => this.detonateBarrel(other));
      }
    });

    // Damage mini-boss if nearby
    if (this.miniBoss.active && !this.miniBoss.dying && !this.miniBoss.defeated) {
      const mt = this.miniBoss.getTargets()[0];
      if (mt && Phaser.Math.Distance.Between(bx, by, mt.x, mt.y) <= radius + 40) {
        this.miniBoss.damage(blastDmg);
      }
    }
  }

  private onBulletHitEnemy(bullet: Phaser.Physics.Arcade.Sprite, enemy: Phaser.Physics.Arcade.Sprite): void {
    if (!bullet.active || !enemy.active) return;
    if (!this.projectiles.canLaserHit(bullet, enemy)) return;
    const dmg = (bullet.getData('damage') as number) || 1;
    const col = (bullet.getData('color') as number) || 0x38bdf8;
    const piercing = Boolean(bullet.getData('piercing'));
    const hx = bullet.x;
    const hy = bullet.y;
    const ex = enemy.x;
    const ey = enemy.y - enemy.displayHeight * 0.5;
    if (!piercing) {
      bullet.destroy();
    }
    const bypassShield = piercing || dmg >= 1.5;
    const res = this.enemies.damageEnemy(enemy, dmg, hx, bypassShield);
    if (res.blocked) {
      this.projectiles.spawnHitSparks(hx, hy, 0x38bdf8, 6, false);
      return;
    }
    this.projectiles.spawnHitSparks(hx, hy, col, dmg >= 2 ? 7 : 5, dmg >= 2);
    if (res.killed) {
      this.spawnFloatingText(ex, ey - 10, `+${res.score}`, '#fef08a');
      this.addScore(res.score);
    }
  }

  private onBulletHitMiniBoss(bullet: Phaser.Physics.Arcade.Sprite): void {
    if (!bullet.active || !this.miniBoss.active || this.miniBoss.dying || this.miniBoss.defeated) return;
    if (!this.projectiles.canLaserHit(bullet, this.miniBoss)) return;
    const dmg = (bullet.getData('damage') as number) || 1;
    const col = (bullet.getData('color') as number) || 0x38bdf8;
    const hx = bullet.x;
    const hy = bullet.y;
    if (!bullet.getData('piercing')) {
      bullet.destroy();
    }
    this.projectiles.spawnHitSparks(hx, hy, col, 7, dmg >= 2);
    this.miniBoss.damage(dmg);
  }

  private onBulletHitBoss(bullet: Phaser.Physics.Arcade.Sprite, part: Phaser.Physics.Arcade.Sprite): void {
    if (!bullet.active || !part.active) return;
    if (!this.projectiles.canLaserHit(bullet, part)) return;
    const dmg = (bullet.getData('damage') as number) || 1;
    const col = (bullet.getData('color') as number) || 0x38bdf8;
    const damageable = Boolean(part.getData('damageable'));
    const isWeakPod = Boolean(part.getData('isWeakPod'));
    const isSubPart = Boolean(part.getData('isTurret') || part.getData('isShield') || isWeakPod);
    const hx = bullet.x;
    const hy = bullet.y;
    const px = part.x;
    const py = part.y;
    if (!bullet.getData('piercing')) {
      bullet.destroy();
    }
    const res = this.boss.damagePart(part, dmg);
    this.projectiles.spawnHitSparks(
      hx,
      hy,
      res.crit ? 0xfacc15 : res.armored ? 0x38bdf8 : damageable ? col : 0x94a3b8,
      res.crit ? 9 : damageable ? 7 : 4,
      res.crit || (damageable && dmg >= 2),
    );
    if (res.podDestroyed) {
      const bonus = isWeakPod ? 300 : 250;
      this.spawnFloatingText(px, py - 18, isWeakPod ? `POD DESTROYED! +${bonus}` : `+${bonus}`, '#facc15', '12px');
      this.addScore(bonus);
    } else if (res.crit && Math.random() < 0.35) {
      this.spawnFloatingText(hx, hy - 14, 'CRIT!', '#fde047', '10px');
    } else if (res.armored && Math.random() < 0.25) {
      this.spawnFloatingText(hx, hy - 14, 'SHIELDED', '#67e8f9', '9px');
    }
  }

  private detonateBomb(bomb: Phaser.Physics.Arcade.Sprite): void {
    if (!bomb || !bomb.active) return;
    const bx = bomb.x;
    const by = bomb.y;
    bomb.destroy();

    const blastRadius = GAME_CONFIG.movement.bombBlastRadius;
    const blastDamage = GAME_CONFIG.movement.bombBlastDamage;
    this.projectiles.spawnBombBlastVisual(bx, by, blastRadius);
    this.projectiles.clearEnemyBulletsInRadius(bx, by, blastRadius);
    soundManager.bombDetonate();

    // Detonate any barrels inside bomb blast radius
    const barrels = [...this.barrelsGroup.getChildren()] as Phaser.Physics.Arcade.Sprite[];
    barrels.forEach((bar) => {
      if (bar.active && !bar.getData('detonated') && Phaser.Math.Distance.Between(bx, by, bar.x, bar.y - 14) <= blastRadius) {
        this.detonateBarrel(bar);
      }
    });

    // Damage all regular enemies within blast radius (bypassing shields!)
    const enemies = [...this.enemies.enemies.getChildren()] as Phaser.Physics.Arcade.Sprite[];
    enemies.forEach((e) => {
      if (!e.active) return;
      const dist = Phaser.Math.Distance.Between(bx, by, e.x, e.y - e.displayHeight * 0.4);
      if (dist <= blastRadius + 24) {
        const ex = e.x;
        const ey = e.y - e.displayHeight * 0.5;
        const res = this.enemies.damageEnemy(e, blastDamage, bx, true);
        if (res.killed) {
          this.spawnFloatingText(ex, ey - 10, `+${res.score}`, '#fef08a');
          this.addScore(res.score);
        }
      }
    });

    // Damage mini-boss if within blast radius
    if (this.miniBoss.active && !this.miniBoss.dying && !this.miniBoss.defeated) {
      const mbTargets = this.miniBoss.getTargets();
      if (mbTargets.length > 0) {
        const mt = mbTargets[0];
        if (Phaser.Math.Distance.Between(bx, by, mt.x, mt.y) <= blastRadius + 55) {
          this.miniBoss.damage(blastDamage);
          this.spawnFloatingText(mt.x, mt.y - 30, `-${blastDamage} BOMB!`, '#fde047', '13px');
        }
      }
    }

    // Damage stage boss (once per detonation so multi-part bosses don't get double-hit unfairly)
    if (this.boss.active && !this.boss.defeated) {
      const parts = [...this.boss.hitGroup.getChildren()] as Phaser.Physics.Arcade.Sprite[];
      let bestPart: Phaser.Physics.Arcade.Sprite | null = null;
      let bestDist = Infinity;
      parts.forEach((part) => {
        if (!part.active || !part.getData('damageable')) return;
        const d = Phaser.Math.Distance.Between(bx, by, part.x, part.y);
        if (d <= blastRadius + 75 && d < bestDist) {
          bestDist = d;
          bestPart = part;
        }
      });
      if (bestPart) {
        const bp = bestPart as Phaser.Physics.Arcade.Sprite;
        this.boss.damagePart(bp, blastDamage);
        this.spawnFloatingText(bp.x, bp.y - 36, `-${blastDamage} BOMB!`, '#fde047', '13px');
      }
    }
  }

  private onCollectPowerUp(pu: Phaser.Physics.Arcade.Sprite): void {
    const code = pu.getData('code') as PowerUpCode;
    const px = pu.x;
    const py = pu.y;
    pu.destroy();
    const puPts = GAME_CONFIG.scoring.powerUpBonus;
    const maxPts = GAME_CONFIG.scoring.maxedPickupBonus;
    this.spawnFloatingText(px, py - 14, `+${puPts}`, '#38bdf8');
    this.addScore(puPts);

    if (code === 'M') {
      soundManager.weaponUpgrade();
      if (this.player.bombs < this.player.maxBombs) {
        this.player.bombs += 1;
        retroController.setBombCount(this.player.bombs);
        this.showBanner('MEGA-BOMB ACQUIRED!', `STOCK: ${this.player.bombs}/${this.player.maxBombs} (PRESS B / Q)`, '#f97316', 1400);
      } else {
        this.addScore(maxPts);
        this.showBanner(`BOMBS MAXED (${this.player.maxBombs}/${this.player.maxBombs})`, `+${maxPts} BONUS SCORE`, '#facc15', 1200);
      }
      return;
    }

    if (code === 'B') {
      soundManager.powerup();
      if (this.player.hasShield) {
        this.addScore(maxPts);
      }
      this.player.hasShield = true;
      this.showBanner('BARRIER ONLINE', 'ABSORBS 1 HIT', '#38bdf8', 1100);
      return;
    }

    const map: Record<Exclude<PowerUpCode, 'B' | 'M'>, WeaponType> = {
      R: 'rapid',
      S: 'spread',
      L: 'laser',
      H: 'homing',
    };
    const nextWeapon = map[code];
    const meta = WEAPONS[nextWeapon];

    if (this.player.weapon === nextWeapon) {
      if (this.player.weaponLevel < 3) {
        this.player.weaponLevel = (this.player.weaponLevel + 1) as 1 | 2 | 3;
        soundManager.weaponUpgrade();
        const sub = this.player.weaponLevel === 3 ? 'LEVEL 3 // MAX OVERDRIVE!' : 'LEVEL 2 // ENHANCED FIREPOWER';
        this.showBanner(`${meta.label} UPGRADED!`, sub, '#facc15', 1300);
      } else {
        soundManager.powerup();
        this.addScore(maxPts);
        this.showBanner(`${meta.label} MAX LV.3`, `+${maxPts} OVERCHARGE BONUS`, '#facc15', 1100);
      }
    } else {
      soundManager.powerup();
      this.player.weapon = nextWeapon;
      this.player.weaponLevel = 1;
      this.showBanner(`WEAPON: ${meta.label}`, 'SYSTEM UPGRADED (LV.1)', meta.hex, 1100);
    }
  }

  private findSafeGroundSpot(): { x: number; y: number } {
    if (this.stage.direction === 'vertical') {
      const safeX = Phaser.Math.Clamp(this.player.getSafeX(0, this.stage.length), 48, this.stage.length - 48);
      const safeY = this.player.getSafeY();
      // Find nearest platform or bottom ground segment near safeY
      let bestX = safeX;
      let bestY = this.stage.worldHeight - 58;
      let bestDist = Infinity;
      const allSurfaces = [
        ...this.stage.groundSegments.map((s) => ({ x: s.x, w: s.w, y: s.y })),
        ...this.stage.platforms.map((p) => ({ x: p.x, w: p.w, y: p.y })),
        ...this.stage.arenaPlatforms.map((p) => ({ x: p.x, w: p.w, y: p.y })),
      ];
      for (const s of allSurfaces) {
        const dy = Math.abs(s.y - safeY);
        if (dy < bestDist) {
          bestDist = dy;
          bestX = Phaser.Math.Clamp(safeX, s.x + 28, s.x + s.w - 28);
          bestY = s.y - 4;
        }
      }
      return { x: bestX, y: bestY };
    }

    const cam = this.cameras.main;
    const visW = cam.width / this.camZoom;
    const camLeftWorld = cam.scrollX + (cam.width - visW) * 0.5;
    const camRightWorld = camLeftWorld + visW;
    const arenaLocked = this.bossTriggered || (this.miniBoss.active && !this.miniBoss.defeated);
    let minPlayX = Math.max(arenaLocked ? this.camLockedLeft : 0, camLeftWorld + 36);
    let maxPlayX = Math.min(arenaLocked ? this.camLockedRight : this.stage.length, camRightWorld - 36);
    if (minPlayX > maxPlayX) {
      minPlayX = arenaLocked ? this.camLockedLeft : 0;
      maxPlayX = arenaLocked ? this.camLockedRight : this.stage.length;
    }
    const preferredX = this.player.getSafeX(minPlayX, maxPlayX);

    const matchingSeg = this.stage.groundSegments.find(
      (seg) => preferredX >= seg.x + 22 && preferredX <= seg.x + seg.w - 22,
    );
    if (matchingSeg) {
      return {
        x: preferredX,
        y: Math.min(matchingSeg.y - 4, this.player.getSafeY() - 4),
      };
    }

    let bestX = preferredX;
    let bestY = 392;
    let bestDist = Infinity;
    for (const seg of this.stage.groundSegments) {
      const segMin = Math.max(minPlayX, seg.x + 24);
      const segMax = Math.min(maxPlayX, seg.x + seg.w - 24);
      if (segMin <= segMax) {
        const clamped = Phaser.Math.Clamp(preferredX, segMin, segMax);
        const d = Math.abs(clamped - preferredX);
        if (d < bestDist) {
          bestDist = d;
          bestX = clamped;
          bestY = seg.y - 4;
        }
      }
    }
    return { x: bestX, y: bestY };
  }

  private damagePlayer(pitfall = false): void {
    if (!this.player.alive || this.stageCleared || this.isGameOver) return;
    if (!pitfall && !this.player.canTakeDamage()) return;

    if (!pitfall && this.player.hasShield) {
      this.player.hasShield = false;
      this.player.grantInvuln(GAME_CONFIG.player.postHitInvulnMs);
      this.player.playHitFeedback(true);
      soundManager.shieldHit();
      return;
    }

    this.player.playHitFeedback(false);
    soundManager.playerHit();
    this.lives = Math.max(0, this.lives - 1);
    this.triggerLifeLostFeedback();

    if (this.lives <= 0) {
      this.lives = 0;
      this.triggerGameOver();
      return;
    }

    if (
      !pitfall &&
      GAME_CONFIG.player.loseWeaponUpgradeOnHit &&
      (this.player.weapon !== GAME_CONFIG.player.defaultWeapon ||
        this.player.weaponLevel > GAME_CONFIG.player.defaultWeaponLevel)
    ) {
      this.player.weapon = GAME_CONFIG.player.defaultWeapon;
      this.player.weaponLevel = GAME_CONFIG.player.defaultWeaponLevel;
    }
    this.resetBridges();

    if (pitfall) {
      const spot = this.findSafeGroundSpot();
      this.player.respawnAtSafeSpot(spot.x, spot.y);
    } else {
      // Continue normally in place where the hero was, with blinking invulnerability
      this.player.grantInvuln(GAME_CONFIG.player.postHitInvulnMs);
    }
  }

  private triggerLifeLostFeedback(): void {
    if (this.player?.sprite?.active) {
      this.spawnFloatingText(this.player.sprite.x, this.player.sprite.y - 38, '-1 LIFE', '#f87171', '11px');
    }
    if (this.livesCountText) {
      this.livesCountText.setText(`LIVES: ${String(this.lives).padStart(2, '0')}`);
      this.livesTweenActive = true;
      this.livesCountText.setColor('#ef4444').setScale(1.25);
      this.tweens.killTweensOf(this.livesCountText);
      this.tweens.add({
        targets: this.livesCountText,
        scale: 1,
        duration: 400,
        ease: 'Back.easeOut',
        onComplete: () => {
          this.livesTweenActive = false;
          if (this.livesCountText) this.livesCountText.setColor(this.getLivesRestColor());
        },
      });
    }
    if (this.lifeIcon) {
      this.lifeIcon.setTint(0xef4444).setTintMode(Phaser.TintModes.FILL).setScale(this.lifeIconBaseScale * 1.28);
      this.tweens.killTweensOf(this.lifeIcon);
      this.tweens.add({
        targets: this.lifeIcon,
        scale: this.lifeIconBaseScale,
        duration: 380,
        ease: 'Back.easeOut',
        onComplete: () => {
          if (this.lifeIcon) this.lifeIcon.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
        },
      });
    }
  }

  private onBossDefeated(): void {
    if (this.stageCleared) return;
    this.stageCleared = true;
    this.bossBarGroup.setVisible(false);

    const stageBonus =
      GAME_CONFIG.scoring.stageClearBaseBonus + this.stageId * GAME_CONFIG.scoring.stageClearPerStageBonus;
    this.addScore(stageBonus);

    if (!this.bossRush) {
      if (!sharedProgress.clearedStages.includes(this.stageId)) {
        sharedProgress.clearedStages.push(this.stageId);
      }
      const nextUnlock = Math.min(STAGES.length, this.stageId + 1);
      sharedProgress.highestUnlockedStage = Math.max(sharedProgress.highestUnlockedStage ?? 1, nextUnlock);
      sharedProgress.unlockedStage = sharedProgress.highestUnlockedStage;
    }
    sharedProgress.highScore = Math.max(sharedProgress.highScore, this.score);
    saveProgress(sharedProgress).catch(() => {});

    const nextBombs =
      this.bossRush && this.stageId % 2 === 0
        ? Math.min(this.player.maxBombs, this.player.bombs + 1)
        : this.player.bombs;

    if (this.bossRush) {
      const sub =
        this.stageId < STAGES.length
          ? `NEXT BOSS INBOUND (+${stageBonus})`
          : `ALL ${STAGES.length} BOSSES DEFEATED! (+${stageBonus})`;
      this.showBanner(`BOSS ${this.stageId}/${STAGES.length} DEFEATED!`, sub, '#facc15', 1400);
    } else {
      this.showBanner(`STAGE ${this.stageId} COMPLETED!`, `BOSS BONUS +${stageBonus}`, '#4ade80', 1400);
    }

    this.time.delayedCall(1500, () => {
      if (!this.sys.isActive()) return;
      if (this.stageId < STAGES.length) {
        this.scene.start('StageTransitionScene', {
          completedStageId: this.stageId,
          nextStageId: this.stageId + 1,
          stageBonus,
          difficulty: this.difficulty,
          score: this.score,
          lives: this.lives,
          weapon: this.player.weapon,
          weaponLevel: this.player.weaponLevel,
          bombs: nextBombs,
          shield: this.player.hasShield,
          bossRush: this.bossRush,
        });
      } else {
        this.triggerVictory();
      }
    });
  }

  private addScore(pts: number): void {
    this.score += pts;
    let gainedLives = 0;
    while (this.score >= this.nextExtraLifeScore) {
      this.nextExtraLifeScore += GAME_CONFIG.scoring.extraLifeScoreStep;
      this.lives = Math.min(GAME_CONFIG.scoring.maxLives, this.lives + 1);
      gainedLives += 1;
    }
    if (gainedLives > 0) {
      this.triggerOneUpFeedback(gainedLives);
    }
    if (this.score > sharedProgress.highScore) {
      sharedProgress.highScore = this.score;
    }
  }

  private triggerOneUpFeedback(gainedLives: number): void {
    soundManager.oneUp();
    const label = gainedLives > 1 ? `1-UP ×${gainedLives}!` : '1-UP!';
    if (this.player?.sprite?.active) {
      this.spawnFloatingText(this.player.sprite.x, this.player.sprite.y - 64, label, '#4ade80', '15px');
    }
    if (this.livesCountText) {
      this.livesCountText.setText(`LIVES: ${String(this.lives).padStart(2, '0')}`);
      this.livesTweenActive = true;
      this.livesCountText.setColor('#4ade80').setScale(1.28);
      this.tweens.killTweensOf(this.livesCountText);
      this.tweens.add({
        targets: this.livesCountText,
        scale: 1,
        duration: 450,
        ease: 'Back.easeOut',
        onComplete: () => {
          this.livesTweenActive = false;
          if (this.livesCountText) this.livesCountText.setColor(this.getLivesRestColor());
        },
      });
    }
    if (this.lifeIcon) {
      this.lifeIcon.setTint(0x4ade80).setTintMode(Phaser.TintModes.FILL).setScale(this.lifeIconBaseScale * 1.32);
      this.tweens.killTweensOf(this.lifeIcon);
      this.tweens.add({
        targets: this.lifeIcon,
        scale: this.lifeIconBaseScale,
        duration: 420,
        ease: 'Back.easeOut',
        onComplete: () => {
          if (this.lifeIcon) this.lifeIcon.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
        },
      });
    }
    if (!this.stageCleared) {
      this.showBanner('1-UP // EXTRA LIFE!', `+${gainedLives} STRIKEFORCE UNIT`, '#4ade80', 1200);
    }
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string, fontSize = '11px'): void {
    const lbl = this.add
      .text(x, y, text, {
        fontFamily: 'Silkscreen, monospace',
        fontSize,
        fontStyle: 'bold',
        color,
        stroke: '#020617',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(32);
    this.tweens.add({
      targets: lbl,
      y: y - 34,
      alpha: 0,
      duration: 950,
      ease: 'Cubic.easeOut',
      onComplete: () => lbl.destroy(),
    });
  }

  private getTouchBottomReserve(h: number): number {
    if (!isAnyTouchPadActive()) return 0;
    const insets = getSafeAreaInsets();
    if (retroController.isCustomActive()) {
      return Math.min(
        GAME_CONFIG.mobile.customPadMaxBottomReservePx,
        Math.round(h * GAME_CONFIG.mobile.customPadBottomReserveRatio) + Math.round(insets.bottom * 0.5),
      );
    }
    return Math.min(
      GAME_CONFIG.mobile.platformPadMaxBottomReservePx,
      Math.round(h * GAME_CONFIG.mobile.platformPadBottomReserveRatio) + Math.round(insets.bottom * 0.5),
    );
  }

  private updateCameraZoomAndLayout(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const zoom = Phaser.Math.Clamp(Math.min(w / 560, h / 450), 0.72, 2.2);
    this.camZoom = zoom;
    const cam = this.cameras.main;
    cam.setZoom(zoom);

    const vx0 = w * 0.5 - (w * 0.5) / zoom;
    const vy0 = h * 0.5 - (h * 0.5) / zoom;
    this.hudVx0 = vx0;
    this.hudVy0 = vy0;
    this.hudRoot.setPosition(vx0, vy0).setScale(1 / zoom);

    const bleed = 48;
    const bgScale = (h / zoom + bleed * 2) / 1024;
    const bgTileW = Math.ceil((w / zoom + bleed * 2) / bgScale) + 4;
    this.farBg
      .setPosition(vx0 - bleed, vy0 - bleed)
      .setSize(bgTileW, 1024)
      .setScale(bgScale);
    this.themeMidBg
      .setPosition(vx0 - bleed, vy0 - bleed)
      .setSize(bgTileW, 1024)
      .setScale(bgScale);
    this.skyGlow.setPosition(vx0 - bleed, vy0 - bleed).setSize(w / zoom + bleed * 2, (h / zoom) * 0.55);
    this.skyOrbPrimary.setPosition(vx0 + (w / zoom) * 0.78, vy0 + (h / zoom) * 0.2);
    this.skyOrbSecondary.setPosition(vx0 + (w / zoom) * 0.68, vy0 + (h / zoom) * 0.26);
    this.bgDimmer.setPosition(vx0 - bleed, vy0 - bleed).setSize(w / zoom + bleed * 2, h / zoom + bleed * 2);

    this.rebuildHUD(w, h);
    if (this.modalMode) {
      const mode = this.modalMode;
      this.clearModal();
      this.openEndModal(mode);
    }
  }

  private screenToCam(sx: number, sy: number): { x: number; y: number } {
    return {
      x: this.hudVx0 + sx / this.camZoom,
      y: this.hudVy0 + sy / this.camZoom,
    };
  }

  private rebuildHUD(w: number, h: number): void {
    this.hudRoot.removeAll(true);
    this.directHudItems.forEach((o) => o.destroy());
    this.directHudItems = [];
    this.livesTweenActive = false;

    const compact = w < 640;
    const narrow = w < 460;
    const shortScreen = h < 480;
    const insets = getSafeAreaInsets();
    const padTop = Math.max(shortScreen ? 6 : narrow ? 10 : 14, Math.round(insets.top) + 4);
    const padLeft = Math.max(narrow ? 8 : shortScreen ? 10 : 16, Math.round(insets.left) + 6);
    const padRight = Math.max(narrow ? 8 : shortScreen ? 10 : 16, Math.round(insets.right) + 6);
    const theme = VISUAL_THEMES[this.activeTheme];
    const tp = getThemedStagePalette(this.stage, this.activeTheme);

    // Top-left plate: Score, Stage, Lives & Mode
    const availW = Math.max(260, w - padLeft - padRight - 12);
    const rightPlateW = narrow
      ? Math.max(140, Math.floor(availW * 0.42))
      : compact
        ? 184
        : shortScreen
          ? 204
          : 234;
    const leftPlateW = narrow
      ? Math.max(168, availW - rightPlateW)
      : compact
        ? Math.min(248, availW - rightPlateW)
        : shortScreen
          ? 264
          : 304;
    const leftPlateH = shortScreen ? 52 : compact ? 66 : 78;
    const leftPlate = this.add
      .rectangle(padLeft, padTop, leftPlateW, leftPlateH, theme.hudBg, 0.86)
      .setOrigin(0, 0)
      .setStrokeStyle(2, theme.hudBorder);

    this.scoreText = this.add.text(padLeft + 10, padTop + (shortScreen ? 5 : 7), `SCORE ${String(this.score).padStart(6, '0')}`, {
      fontFamily: 'Silkscreen, monospace',
      fontSize: narrow || shortScreen ? '11px' : compact ? '12px' : '15px',
      fontStyle: 'bold',
      color: '#f8fafc',
    });

    const diffMeta = DIFFICULTY_MODES[this.difficulty];
    this.modeBadge = this.add
      .text(padLeft + leftPlateW - 10, padTop + (shortScreen ? 6 : compact ? 8 : 10), `[${diffMeta.shortLabel}]`, {
        fontFamily: 'Silkscreen, monospace',
        fontSize: narrow || shortScreen ? '8px' : compact ? '9px' : '11px',
        fontStyle: 'bold',
        color: diffMeta.hex,
      })
      .setOrigin(1, 0);

    const stageLabel = this.bossRush
      ? `BOSS RUSH ${this.stageId}/${STAGES.length}`
      : `STG ${this.stageId}/${STAGES.length} ${this.stage.name}`;
    this.stageText = this.add.text(padLeft + 10, padTop + (shortScreen ? 19 : compact ? 25 : 29), stageLabel, {
      fontFamily: 'Silkscreen, monospace',
      fontSize: narrow || shortScreen ? '8px' : compact ? '9px' : '11px',
      color: this.bossRush ? '#facc15' : tp.accentHex,
    });
    this.hudRoot.add([leftPlate, this.scoreText, this.modeBadge, this.stageText]);

    const lifeY = padTop + (shortScreen ? 39 : compact ? 51 : 57);
    this.lifeIconBaseScale = narrow || shortScreen ? 0.58 : compact ? 0.68 : 0.76;
    this.lifeIcon = this.add.image(padLeft + 18, lifeY, `strikeforce_helmet${theme.heroSuffix}`).setScale(this.lifeIconBaseScale);
    this.livesCountText = this.add
      .text(padLeft + 32, lifeY, `LIVES: ${String(this.lives).padStart(2, '0')}`, {
        fontFamily: 'Silkscreen, monospace',
        fontSize: narrow || shortScreen ? '10px' : compact ? '11px' : '13px',
        fontStyle: 'bold',
        color: this.getLivesRestColor(),
      })
      .setOrigin(0, 0.5);

    const bombX = padLeft + (narrow ? 104 : shortScreen ? 122 : compact ? 126 : 148);
    this.bombsText = this.add
      .text(
        bombX,
        lifeY,
        `BOMB:${this.player?.bombs ?? this.initBombs}/${GAME_CONFIG.player.maxBombs}`,
        {
          fontFamily: 'Silkscreen, monospace',
          fontSize: narrow || shortScreen ? '9px' : compact ? '10px' : '12px',
          fontStyle: 'bold',
          color: '#fb923c',
        },
      )
      .setOrigin(0, 0.5);

    this.shieldBadge = this.add
      .text(padLeft + leftPlateW - 10, lifeY, '[SHD]', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: narrow || shortScreen ? '8px' : compact ? '9px' : '10px',
        fontStyle: 'bold',
        color: '#22d3ee',
      })
      .setOrigin(1, 0.5)
      .setVisible(this.player?.hasShield ?? false);
    this.hudRoot.add([this.lifeIcon, this.livesCountText, this.bombsText, this.shieldBadge]);

    const invScale = 1 / this.camZoom;
    const bombHitPos = this.screenToCam(bombX - 4, lifeY - 12);
    const bombHitZone = this.add
      .rectangle(bombHitPos.x, bombHitPos.y, 78, 24, 0x000000, 0)
      .setOrigin(0, 0)
      .setScale(invScale)
      .setDepth(52)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
    bombHitZone.on('pointerdown', () => {
      if (!this.isPaused && !this.isGameOver && !this.isVictory && !this.stageCleared) {
        this.player?.triggerBomb();
      }
    });
    this.directHudItems.push(bombHitZone);

    // Top-right plate: Active Weapon + Level + SFX + PAD + PAUSE
    const rightX = w - padRight - rightPlateW;
    const rightPlate = this.add
      .rectangle(rightX, padTop, rightPlateW, leftPlateH, theme.hudBg, 0.86)
      .setOrigin(0, 0)
      .setStrokeStyle(2, theme.hudBorder);
    const meta = WEAPONS[this.player?.weapon ?? 'pulse'];
    const wLv = this.player?.weaponLevel ?? 1;
    const wBadgeH = shortScreen ? 19 : 26;
    const wBadgeY = padTop + (shortScreen ? 5 : 8);
    this.weaponBadgeBg = this.add
      .rectangle(rightX + 8, wBadgeY, rightPlateW - 16, wBadgeH, meta.color, 0.22)
      .setOrigin(0, 0)
      .setStrokeStyle(1, meta.color);
    this.weaponBadgeText = this.add
      .text(rightX + rightPlateW / 2, wBadgeY + wBadgeH / 2, `[${meta.code}] ${meta.label} LV.${wLv}`, {
        fontFamily: 'Silkscreen, monospace',
        fontSize: narrow || shortScreen ? '9px' : compact ? '10px' : '12px',
        fontStyle: 'bold',
        color: meta.hex,
      })
      .setOrigin(0.5);

    this.hudRoot.add([rightPlate, this.weaponBadgeBg, this.weaponBadgeText]);

    const btnW = Math.floor((rightPlateW - 28) / 3);
    const miniBtnH = shortScreen ? 19 : 24;
    const miniBtnY = padTop + (shortScreen ? 28 : 40);

    const addMiniBtn = (idx: number, label: string, onClick: () => void): Phaser.GameObjects.Text => {
      const bx = rightX + 8 + idx * (btnW + 6);
      const pos = this.screenToCam(bx, miniBtnY);
      const bg = this.add
        .rectangle(pos.x, pos.y, btnW, miniBtnH, 0x1e293b)
        .setOrigin(0, 0)
        .setScale(invScale)
        .setDepth(52)
        .setStrokeStyle(1, 0x475569)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
      const txtPos = this.screenToCam(bx + btnW / 2, miniBtnY + miniBtnH / 2);
      const txt = this.add
        .text(txtPos.x, txtPos.y, label, {
          fontFamily: 'Silkscreen, monospace',
          fontSize: compact || shortScreen ? '9px' : '10px',
          color: '#e2e8f0',
        })
        .setOrigin(0.5)
        .setScale(invScale)
        .setDepth(53)
        .setScrollFactor(0);
      bg.on('pointerdown', onClick);
      this.directHudItems.push(bg, txt);
      return txt;
    };

    this.muteBtnText = addMiniBtn(0, soundManager.isMuted() ? 'MUTE' : 'SFX', () => this.toggleMute());
    this.padBtnText = addMiniBtn(1, retroController.isToggledOn() ? 'PAD*' : 'PAD', () => this.toggleRetroPad());
    addMiniBtn(2, 'PAUSE', () => {
      if (!this.isGameOver && !this.isVictory && !this.stageCleared) {
        this.setPaused(!this.isPaused);
      }
    });

    // Top-center Boss / Mini-Boss HP Bar
    const centerGap = w - padLeft - padRight - leftPlateW - rightPlateW - 24;
    const stackBossBar = compact || centerGap < 180;
    this.bossBarWidth = stackBossBar ? Math.min(w - padLeft - padRight - 24, 260) : Math.min(320, centerGap);
    const bossBarY = stackBossBar ? padTop + leftPlateH + 8 : padTop + 14;
    this.bossBarGroup = this.add
      .container(w / 2, bossBarY)
      .setVisible((this.boss?.active && !this.boss?.defeated) || (this.miniBoss?.active && !this.miniBoss?.defeated));
    const barBg = this.add.rectangle(0, 18, this.bossBarWidth + 8, 16, 0x090d16, 0.9).setStrokeStyle(2, 0xef4444);
    this.bossBarFill = this.add
      .rectangle(-this.bossBarWidth / 2, 18, this.bossBarWidth, 10, 0xef4444)
      .setOrigin(0, 0.5);
    this.bossNameText = this.add
      .text(0, 0, this.stage.bossName, {
        fontFamily: 'Silkscreen, monospace',
        fontSize: compact || shortScreen ? '10px' : '12px',
        fontStyle: 'bold',
        color: '#fca5a5',
        backgroundColor: '#090d16cc',
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5);
    this.bossBarGroup.add([barBg, this.bossBarFill, this.bossNameText]);
    this.hudRoot.add(this.bossBarGroup);

    const bannerY = shortScreen ? h * 0.34 : h * 0.25;
    this.bannerText = this.add
      .text(w / 2, bannerY, '', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: compact || shortScreen ? '13px' : '22px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: '#060d18d8',
        padding: { x: 14, y: 8 },
        align: 'center',
      })
      .setOrigin(0.5)
      .setVisible(false);
    this.hudRoot.add(this.bannerText);

    this.windNoticeText = this.add
      .text(w / 2, stackBossBar ? padTop + leftPlateH + 40 : padTop + 56, '<< CROSSWIND GUST <<', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#fde047',
        backgroundColor: '#090d16cc',
        padding: { x: 8, y: 3 },
      })
      .setOrigin(0.5)
      .setVisible(false);
    this.hudRoot.add(this.windNoticeText);

    // Dedicated Flashing Incoming Boss Warning Alert Banner
    const warnW = Math.min(w - 28, compact ? 360 : 520);
    const warnH = compact ? 92 : 112;
    this.bossWarningGroup = this.add.container(w / 2, h * 0.42).setVisible(this.bossWarningActive);
    this.bossWarningFrame = this.add
      .rectangle(0, 0, warnW, warnH, 0x09040b, 0.92)
      .setStrokeStyle(3, 0xef4444, 0.95);
    this.bossWarningTopBar = this.add.rectangle(0, -warnH / 2 + 5, warnW - 4, 8, 0xef4444, 0.92);
    this.bossWarningBotBar = this.add.rectangle(0, warnH / 2 - 5, warnW - 4, 8, 0xef4444, 0.92);
    this.bossWarningTitle = this.add
      .text(0, -warnH * 0.24, '!! WARNING: BOSS APPROACHING !!', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: narrow ? '11px' : compact ? '13px' : '18px',
        fontStyle: 'bold',
        color: '#ef4444',
        stroke: '#020617',
        strokeThickness: 4,
      })
      .setOrigin(0.5);
    this.bossWarningName = this.add
      .text(0, 6, this.stage.bossName, {
        fontFamily: 'Silkscreen, monospace',
        fontSize: narrow ? '11px' : compact ? '14px' : '20px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#020617',
        strokeThickness: 4,
      })
      .setOrigin(0.5);
    this.bossWarningSub = this.add
      .text(0, warnH * 0.28, this.stage.bossSubtitle, {
        fontFamily: 'Silkscreen, monospace',
        fontSize: narrow ? '8px' : compact ? '9px' : '11px',
        color: '#fde047',
      })
      .setOrigin(0.5);
    this.bossWarningGroup.add([
      this.bossWarningFrame,
      this.bossWarningTopBar,
      this.bossWarningBotBar,
      this.bossWarningTitle,
      this.bossWarningName,
      this.bossWarningSub,
    ]);
    this.hudRoot.add(this.bossWarningGroup);

    this.hudRoot.setScrollFactor(0, 0, true);
  }

  private getLivesRestColor(): string {
    if (this.lives <= 0) return '#ef4444';
    if (this.lives === 1) return '#f87171';
    if (this.lives === 2) return '#fde047';
    return '#f8fafc';
  }

  private refreshHUD(): void {
    if (!this.scoreText) return;
    this.scoreText.setText(`SCORE ${String(this.score).padStart(6, '0')}`);
    this.livesCountText.setText(`LIVES: ${String(this.lives).padStart(2, '0')}`);
    if (!this.livesTweenActive) {
      this.livesCountText.setColor(this.getLivesRestColor());
    }
    if (this.bombsText) {
      this.bombsText.setText(`BOMB:${this.player.bombs}/${this.player.maxBombs}`);
      this.bombsText.setColor(this.player.bombs > 0 ? '#fb923c' : '#64748b');
    }
    this.shieldBadge.setVisible(this.player.hasShield);

    const meta = WEAPONS[this.player.weapon];
    const lv = this.player.weaponLevel;
    const lvColor = lv === 3 ? '#facc15' : meta.hex;
    this.weaponBadgeBg.setFillStyle(meta.color, lv === 3 ? 0.34 : 0.22).setStrokeStyle(lv === 3 ? 2 : 1, lv === 3 ? 0xfacc15 : meta.color);
    this.weaponBadgeText.setText(`[${meta.code}] ${meta.label} LV.${lv}`).setColor(lvColor);

    if (this.boss.active && !this.boss.defeated) {
      this.bossBarGroup.setVisible(true);
      const ratio = Phaser.Math.Clamp(this.boss.hp / Math.max(1, this.boss.maxHp), 0, 1);
      this.bossBarFill.width = Math.max(2, this.bossBarWidth * ratio);
      if (this.boss.phase >= 2) {
        this.bossNameText.setText(`${this.stage.bossName} [ENRAGED]`).setColor('#fde047');
        this.bossBarFill.setFillStyle(0xf97316);
      } else {
        this.bossNameText.setText(this.stage.bossName).setColor('#fca5a5');
        this.bossBarFill.setFillStyle(0xef4444);
      }
    } else if (this.miniBoss.active && !this.miniBoss.defeated) {
      this.bossBarGroup.setVisible(true);
      const ratio = Phaser.Math.Clamp(this.miniBoss.hp / Math.max(1, this.miniBoss.maxHp), 0, 1);
      this.bossBarFill.width = Math.max(2, this.bossBarWidth * ratio);
      this.bossNameText.setText(`MINI-BOSS: ${this.miniBoss.name}`).setColor('#fdba74');
      this.bossBarFill.setFillStyle(0xf97316);
    } else {
      this.bossBarGroup.setVisible(false);
    }
  }

  private showBanner(title: string, subtitle: string, hexColor: string, durationMs: number): void {
    if (!this.bannerText) return;
    this.bannerText.setText(`${title}\n${subtitle}`).setColor(hexColor).setVisible(true).setAlpha(1);
    this.tweens.killTweensOf(this.bannerText);
    this.tweens.add({
      targets: this.bannerText,
      alpha: 0,
      delay: Math.max(200, durationMs - 400),
      duration: 400,
      onComplete: () => {
        if (this.bannerText) this.bannerText.setVisible(false);
      },
    });
  }

  private toggleMute(): void {
    soundManager.unlock();
    const muted = soundManager.toggleMute();
    sharedProgress.muted = muted;
    saveProgress(sharedProgress).catch(() => {});
    if (this.muteBtnText) {
      this.muteBtnText.setText(muted ? 'MUTE' : 'SFX');
    }
    soundManager.uiClick();
  }

  private toggleRetroPad(): void {
    soundManager.unlock();
    soundManager.uiClick();
    retroController.toggleUserOverride();
    setTouchControls(!this.isPaused && !this.isGameOver && !this.isVictory);
    if (this.padBtnText) {
      this.padBtnText.setText(retroController.isToggledOn() ? 'PAD*' : 'PAD');
    }
  }

  public setPaused(pause: boolean): void {
    if (this.isPaused === pause) return;
    this.isPaused = pause;
    this.physics.world.isPaused = pause;
    this.player?.clearTransientInputs();
    if (pause) {
      this.input.keyboard?.resetKeys();
    }
    setTouchControls(!pause && !this.isGameOver && !this.isVictory);
    if (pause) {
      this.openEndModal('pause');
    } else {
      this.clearModal();
    }
    this.syncWindowState();
  }

  private clearModal(): void {
    this.modalItems.forEach((o) => o.destroy());
    this.modalItems = [];
    this.modalMode = null;
  }

  private triggerGameOver(): void {
    this.isGameOver = true;
    this.physics.world.isPaused = true;
    this.player?.clearTransientInputs();
    this.input.keyboard?.resetKeys();
    soundManager.playBgm('none');
    setTouchControls(false);
    sharedProgress.highScore = Math.max(sharedProgress.highScore, this.score);
    saveProgress(sharedProgress).catch(() => {});
    this.openEndModal('gameover');
    this.syncWindowState();
  }

  private triggerVictory(): void {
    this.isVictory = true;
    this.physics.world.isPaused = true;
    this.player?.clearTransientInputs();
    this.input.keyboard?.resetKeys();
    soundManager.playBgm('none');
    setTouchControls(false);
    sharedProgress.highScore = Math.max(sharedProgress.highScore, this.score);
    saveProgress(sharedProgress).catch(() => {});
    this.openEndModal('victory');
    this.syncWindowState();
  }

  private openEndModal(mode: 'pause' | 'gameover' | 'victory'): void {
    this.clearModal();
    this.modalMode = mode;
    const w = this.scale.width;
    const h = this.scale.height;
    const invScale = 1 / this.camZoom;
    const theme = VISUAL_THEMES[this.activeTheme];

    const cPos = this.screenToCam(w / 2, h / 2);
    const backdrop = this.add
      .rectangle(cPos.x, cPos.y, w, h, 0x020617, 0.82)
      .setScale(invScale)
      .setDepth(70)
      .setScrollFactor(0)
      .setInteractive();
    const boxW = Math.min(w - 32, 420);
    const boxH = Math.min(h - 24, mode === 'pause' ? 358 : 310);
    const borderCol = mode === 'victory' ? 0xfacc15 : mode === 'gameover' ? 0xef4444 : theme.accent;
    const box = this.add
      .rectangle(cPos.x, cPos.y, boxW, boxH, theme.hudBg, 0.96)
      .setScale(invScale)
      .setDepth(71)
      .setScrollFactor(0)
      .setStrokeStyle(3, borderCol);

    const titleStr =
      mode === 'victory'
        ? this.bossRush
          ? 'BOSS RUSH COMPLETE!'
          : 'MISSION COMPLETE!'
        : mode === 'gameover'
          ? 'MISSION FAILED'
          : 'MISSION PAUSED';
    const titleCol = mode === 'victory' ? '#facc15' : mode === 'gameover' ? '#f87171' : theme.accentHex;

    const titlePos = this.screenToCam(w / 2, h / 2 - boxH / 2 + 32);
    const title = this.add
      .text(titlePos.x, titlePos.y, titleStr, {
        fontFamily: 'Silkscreen, monospace',
        fontSize: h < 450 ? '18px' : '22px',
        fontStyle: 'bold',
        color: titleCol,
      })
      .setOrigin(0.5)
      .setScale(invScale)
      .setDepth(72)
      .setScrollFactor(0);

    const subStr =
      mode === 'victory'
        ? this.bossRush
          ? `ALL ${STAGES.length} SYNDICATE BOSSES DEFEATED!\nFINAL SCORE: ${this.score}`
          : `ALL ${STAGES.length} SYNDICATE SECTORS LIBERATED!\nFINAL SCORE: ${this.score}`
        : `${this.bossRush ? `BOSS RUSH ${this.stageId}/${STAGES.length}` : `SECTOR ${this.stageId}: ${this.stage.name}`} [${DIFFICULTY_MODES[this.difficulty].label}]\nSCORE: ${this.score}  |  BEST: ${sharedProgress.highScore}`;

    const subPos = this.screenToCam(w / 2, h / 2 - boxH / 2 + 76);
    const sub = this.add
      .text(subPos.x, subPos.y, subStr, {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '12px',
        color: '#cbd5e1',
        align: 'center',
        wordWrap: { width: boxW - 30 },
      })
      .setOrigin(0.5)
      .setScale(invScale)
      .setDepth(72)
      .setScrollFactor(0);

    this.modalItems.push(backdrop, box, title, sub);

    const addModalBtn = (yOff: number, label: string, fill: number, cb: () => void) => {
      const btnPos = this.screenToCam(w / 2, h / 2 + yOff);
      const bg = this.add
        .rectangle(btnPos.x, btnPos.y, 248, 34, fill)
        .setScale(invScale)
        .setDepth(72)
        .setStrokeStyle(2, 0x94a3b8)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
      const txt = this.add
        .text(btnPos.x, btnPos.y, label, {
          fontFamily: 'Silkscreen, monospace',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#ffffff',
        })
        .setOrigin(0.5)
        .setScale(invScale)
        .setDepth(73)
        .setScrollFactor(0);
      bg.on('pointerover', () => bg.setScale(invScale * 1.03));
      bg.on('pointerout', () => bg.setScale(invScale));
      bg.on('pointerdown', () => {
        soundManager.uiClick();
        cb();
      });
      this.modalItems.push(bg, txt);
    };

    const restartLives = DIFFICULTY_MODES[this.difficulty].lives;
    const restartBombs = this.bossRush
      ? GAME_CONFIG.player.bossRushStartingBombs
      : GAME_CONFIG.player.defaultBombs;
    if (mode === 'pause') {
      addModalBtn(-42, 'RESUME', 0x0284c7, () => this.setPaused(false));
      addModalBtn(0, `THEMES (${theme.name})`, 0x1e293b, () => this.openThemesModal());
      addModalBtn(42, `RETRO PAD: ${retroController.isToggledOn() ? 'ON' : 'OFF'}`, 0x0f766e, () => {
        this.toggleRetroPad();
        this.openEndModal('pause');
      });
      addModalBtn(84, this.bossRush ? 'RESTART RUSH' : 'RESTART STAGE', 0x334155, () =>
        this.scene.restart({
          stageId: this.bossRush ? 1 : this.stageId,
          difficulty: this.difficulty,
          score: 0,
          lives: restartLives,
          weapon: GAME_CONFIG.player.defaultWeapon,
          weaponLevel: GAME_CONFIG.player.defaultWeaponLevel,
          bombs: restartBombs,
          shield: GAME_CONFIG.player.defaultShield,
          bossRush: this.bossRush,
        }),
      );
      addModalBtn(126, 'TITLE SCREEN', 0x1e293b, () => this.scene.start('TitleScene'));
    } else if (mode === 'gameover') {
      addModalBtn(4, this.bossRush ? 'RETRY BOSS RUSH' : 'RETRY STAGE', 0x0284c7, () =>
        this.scene.restart({
          stageId: this.bossRush ? 1 : this.stageId,
          difficulty: this.difficulty,
          score: 0,
          lives: restartLives,
          weapon: GAME_CONFIG.player.defaultWeapon,
          weaponLevel: GAME_CONFIG.player.defaultWeaponLevel,
          bombs: restartBombs,
          shield: GAME_CONFIG.player.defaultShield,
          bossRush: this.bossRush,
        }),
      );
      addModalBtn(56, 'TITLE SCREEN', 0x1e293b, () => this.scene.start('TitleScene'));
    } else {
      addModalBtn(-6, 'PLAY AGAIN', 0x0284c7, () =>
        this.scene.restart({
          stageId: GAME_CONFIG.progression.defaultStartStage,
          difficulty: this.difficulty,
          score: 0,
          lives: restartLives,
          weapon: GAME_CONFIG.player.defaultWeapon,
          weaponLevel: GAME_CONFIG.player.defaultWeaponLevel,
          bombs: restartBombs,
          shield: GAME_CONFIG.player.defaultShield,
          bossRush: this.bossRush,
        }),
      );
      addModalBtn(40, 'TITLE SCREEN', 0x334155, () => this.scene.start('TitleScene'));
    }
  }

  private openThemesModal(initialOverride?: ThemeId): void {
    if (this.themeModal) return;
    const savedBefore = normalizeThemeId(sharedProgress.theme);
    this.themeModal = new ThemeModal(
      this,
      {
        initialTheme: initialOverride ?? savedBefore,
        onPreview: (tid) => {
          this.applyVisualTheme(tid, false);
        },
        onApply: (tid) => {
          this.applyVisualTheme(tid, true);
          this.themeModal?.destroy();
          this.themeModal = null;
          if (this.isPaused) {
            this.openEndModal('pause');
          }
        },
        onClose: () => {
          this.applyVisualTheme(savedBefore, false);
          this.themeModal?.destroy();
          this.themeModal = null;
        },
      },
      true,
      this.camZoom,
      (sx, sy) => this.screenToCam(sx, sy),
    );
  }

  public applyVisualTheme(themeId: ThemeId, persist = true): void {
    this.activeTheme = normalizeThemeId(themeId);
    ensureThemeStageTextures(this, this.activeTheme);
    if (persist) {
      sharedProgress.theme = this.activeTheme;
      saveProgress(sharedProgress).catch(() => {});
    }

    const theme = VISUAL_THEMES[this.activeTheme];
    const tp = getThemedStagePalette(this.stage, this.activeTheme);
    const suffix = theme.heroSuffix;

    const isNaturalBiome =
      this.stage.motif === 'jungle' || this.stage.motif === 'waterfall' || this.stage.motif === 'highlands';
    if (this.farBg) this.farBg.setTint(theme.bgTint);
    if (this.themeMidBg) {
      this.themeMidBg
        .setTexture(theme.parallaxKey)
        .setVisible(!(isNaturalBiome && this.activeTheme === 'neon_cyber'))
        .setAlpha(isNaturalBiome ? 0.45 : 1);
    }
    if (this.bgDimmer) this.bgDimmer.setFillStyle(theme.atmosColor, theme.atmosAlpha);
    this.syncSkyOrbs();
    this.buildThemeScenery();
    this.buildAmbientParticles();

    const groundKey = `tile_ground_${this.stageId}${suffix}`;
    const platKey = `tile_plat_${this.stageId}${suffix}`;
    const bridgeKey = `bridge_seg_${this.stageId}${suffix}`;

    this.solidPlatforms?.getChildren().forEach((obj) => {
      (obj as Phaser.Physics.Arcade.Image).setTexture(groundKey);
    });
    this.oneWayPlatforms?.getChildren().forEach((obj) => {
      const img = obj as Phaser.Physics.Arcade.Image;
      if (!this.crumblingLookup.has(img)) {
        img.setTexture(platKey);
      }
    });
    this.bridgePlatforms?.getChildren().forEach((obj) => {
      (obj as Phaser.Physics.Arcade.Image).setTexture(bridgeKey);
    });
    this.groundFillRects.forEach((r) => {
      if (r.active) r.setFillStyle(tp.groundFill);
    });

    this.projectiles?.setTheme(this.activeTheme);
    this.player?.setTheme(this.activeTheme);

    this.rebuildHUD(this.scale.width, this.scale.height);
    if (this.modalMode && !this.themeModal) {
      const m = this.modalMode;
      this.openEndModal(m);
    }
    this.syncWindowState();
  }

  private syncWindowState(): void {
    if (!window.game) return;
    window.game.state = {
      screen: this.isVictory ? 'victory' : this.isGameOver ? 'gameover' : this.isPaused ? 'paused' : 'playing',
      difficulty: this.difficulty,
      theme: this.activeTheme,
      stage: this.stageId,
      stageName: this.stage.name,
      score: this.score,
      highScore: sharedProgress.highScore,
      lives: this.lives,
      weapon: this.player?.weapon ?? 'pulse',
      weaponLevel: this.player?.weaponLevel ?? 1,
      bombs: this.player?.bombs ?? 0,
      maxBombs: this.player?.maxBombs ?? 5,
      onHoverbike: this.player?.onHoverbike ?? false,
      bossRush: this.bossRush,
      miniBossActive: Boolean(this.miniBoss?.active && !this.miniBoss?.defeated),
      shield: this.player?.hasShield ?? false,
      bossWarningActive: this.bossWarningActive,
      bossActive: this.boss?.active ?? false,
      bossName: this.boss?.bossName ?? '',
      bossHp: this.boss?.hp ?? 0,
      bossMaxHp: this.boss?.maxHp ?? 1,
      gamepadConnected: gamepadManager.isConnected(),
      player: this.player
        ? this.player.getSnapshot()
        : {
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
}
