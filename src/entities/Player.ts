import Phaser from 'phaser';
import { WEAPONS, WeaponType, PlayerSnapshot, ThemeId } from '../types';
import { VISUAL_THEMES } from '../data/themes';
import { ProjectileManager } from './ProjectileManager';
import { soundManager } from '../audio/SoundManager';
import { retroController } from '../ui/RetroController';
import { gamepadManager } from '../input/GamepadManager';
import { GAME_CONFIG } from '../gameConfig';

const HERO_SCALE = 0.24;
const RIFLE_SCALE = 0.165;

export class Player {
  public sprite: Phaser.Physics.Arcade.Sprite;
  private gunSprite: Phaser.GameObjects.Image;
  private shieldSprite: Phaser.GameObjects.Image;
  private hoverbikeSprite: Phaser.GameObjects.Image;
  private muzzleFlash: Phaser.GameObjects.Rectangle;
  private aimDot: Phaser.GameObjects.Arc;
  private scene: Phaser.Scene;
  private projectiles: ProjectileManager;
  private activeTheme: ThemeId = 'neon_cyber';

  public weapon: WeaponType = GAME_CONFIG.player.defaultWeapon;
  public weaponLevel: 1 | 2 | 3 = GAME_CONFIG.player.defaultWeaponLevel;
  public bombs: number = GAME_CONFIG.player.defaultBombs;
  public readonly maxBombs: number = GAME_CONFIG.player.maxBombs;
  public onHoverbike = false;
  public hasShield: boolean = GAME_CONFIG.player.defaultShield;
  public facing: 1 | -1 = 1;
  public crouching = false;
  public sliding = false;
  public aimAngleDeg = 0;
  public invulnUntil = 0;
  public dropThroughUntil = 0;
  public standingOnOneWay = false;
  public standingOnBridge = false;
  public alive = true;

  private lastShotAt = 0;
  private lastBombAt = 0;
  private lastSafeX = 120;
  private lastSafeY = 396;
  private prevJumpPressed = false;
  private prevSlidePressed = false;
  private prevBombPressed = false;
  private jumpBufferUntil = 0;
  private slideUntil = 0;
  private slideCooldownUntil = 0;
  private slideDir: 1 | -1 = 1;
  private slideDustTimer = 0;
  private bikeExhaustTimer = 0;
  private muzzleTimer = 0;
  private hitFlashUntil = 0;
  private recoilOffset = 0;
  private airborneTimer = 0;
  private currentPose: 'idle' | 'run' | 'jump' | 'crouch' | 'slide' = 'idle';
  private mouseFireHeld = false;
  private activeMousePointerId: number | null = null;
  private cleanupInputListeners: Array<() => void> = [];

  private keys: {
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
    up: Phaser.Input.Keyboard.Key;
    down: Phaser.Input.Keyboard.Key;
    w: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
    space: Phaser.Input.Keyboard.Key;
    z: Phaser.Input.Keyboard.Key;
    j: Phaser.Input.Keyboard.Key;
    x: Phaser.Input.Keyboard.Key;
    enter: Phaser.Input.Keyboard.Key;
    shift: Phaser.Input.Keyboard.Key;
    c: Phaser.Input.Keyboard.Key;
    k: Phaser.Input.Keyboard.Key;
    v: Phaser.Input.Keyboard.Key;
    b: Phaser.Input.Keyboard.Key;
    q: Phaser.Input.Keyboard.Key;
    e: Phaser.Input.Keyboard.Key;
  };

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    projectiles: ProjectileManager,
    themeId: ThemeId = 'neon_cyber',
  ) {
    this.scene = scene;
    this.projectiles = projectiles;
    this.activeTheme = themeId;
    this.lastSafeX = x;
    this.lastSafeY = y;

    const theme = VISUAL_THEMES[this.activeTheme];
    const suf = theme.heroSuffix;

    this.sprite = scene.physics.add.sprite(x, y, `hero_base${suf}`);
    this.sprite.setOrigin(0.5, 1);
    this.sprite.setScale(HERO_SCALE);
    this.sprite.setDepth(15);

    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    body.setMaxVelocity(460, 680);
    this.syncBodyHitbox(false, false, false);

    this.sprite.on('animationstart', () => {
      this.syncBodyHitbox(this.crouching, this.currentPose === 'run', this.sliding);
    });
    this.sprite.on('animationupdate', () => {
      if (this.currentPose === 'run') {
        this.syncBodyHitbox(false, true, false);
      }
    });

    this.gunSprite = scene.add
      .image(x, y - 38, `hero_rifle${suf}`)
      .setOrigin(0.28, 0.5)
      .setScale(RIFLE_SCALE)
      .setDepth(16);

    this.shieldSprite = scene.add
      .image(x, y - 30, `strikeforce_shield${suf}`)
      .setScale(1.1)
      .setDepth(17)
      .setVisible(false);

    this.hoverbikeSprite = scene.add
      .image(x, y - 10, 'hoverbike_chassis')
      .setOrigin(0.5, 0.72)
      .setScale(1.18)
      .setDepth(14)
      .setVisible(false);

    this.muzzleFlash = scene.add.rectangle(x, y - 38, 12, 8, theme.muzzleColor).setDepth(19).setVisible(false);
    this.aimDot = scene.add.circle(x + 48, y - 38, 2.5, theme.accent, 0.78).setDepth(18);

    const kb = scene.input.keyboard!;
    kb.resetKeys();
    this.keys = {
      left: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      right: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
      up: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      down: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      w: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      a: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      s: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      d: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      space: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      z: kb.addKey(Phaser.Input.Keyboard.KeyCodes.Z),
      j: kb.addKey(Phaser.Input.Keyboard.KeyCodes.J),
      x: kb.addKey(Phaser.Input.Keyboard.KeyCodes.X),
      enter: kb.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER),
      shift: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT),
      c: kb.addKey(Phaser.Input.Keyboard.KeyCodes.C),
      k: kb.addKey(Phaser.Input.Keyboard.KeyCodes.K),
      v: kb.addKey(Phaser.Input.Keyboard.KeyCodes.V),
      b: kb.addKey(Phaser.Input.Keyboard.KeyCodes.B),
      q: kb.addKey(Phaser.Input.Keyboard.KeyCodes.Q),
      e: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E),
    };

    this.bindPointerAndFocusGuards();
  }

  private bindPointerAndFocusGuards(): void {
    const onPointerDown = (
      pointer: Phaser.Input.Pointer,
      currentlyOver: Phaser.GameObjects.GameObject[],
    ) => {
      if (!this.alive || !this.scene.sys.isActive()) return;
      if (currentlyOver && currentlyOver.length > 0) return;
      if (pointer.y <= 72) return;
      if (retroController.isCustomActive()) {
        if (pointer.wasTouch || pointer.y > this.scene.scale.height - 130) return;
      }
      if (!pointer.wasTouch && !pointer.leftButtonDown()) return;
      this.mouseFireHeld = true;
      this.activeMousePointerId = pointer.id;
    };

    const onPointerUp = (pointer: Phaser.Input.Pointer) => {
      if (
        this.activeMousePointerId === null ||
        pointer.id === this.activeMousePointerId ||
        !pointer.isDown
      ) {
        this.clearMouseFire();
      }
    };

    const onGameOut = () => {
      this.clearMouseFire();
    };

    const onWindowRelease = () => {
      this.clearMouseFire();
    };

    const onWindowBlur = () => {
      this.clearTransientInputs();
      this.scene.input.keyboard?.resetKeys();
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        onWindowBlur();
      }
    };

    this.scene.input.on('pointerdown', onPointerDown);
    this.scene.input.on('pointerup', onPointerUp);
    this.scene.input.on('pointerupoutside', onPointerUp);
    this.scene.input.on('gameout', onGameOut);
    window.addEventListener('pointerup', onWindowRelease);
    window.addEventListener('mouseup', onWindowRelease);
    window.addEventListener('pointercancel', onWindowRelease);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    this.cleanupInputListeners.push(
      () => this.scene.input.off('pointerdown', onPointerDown),
      () => this.scene.input.off('pointerup', onPointerUp),
      () => this.scene.input.off('pointerupoutside', onPointerUp),
      () => this.scene.input.off('gameout', onGameOut),
      () => window.removeEventListener('pointerup', onWindowRelease),
      () => window.removeEventListener('mouseup', onWindowRelease),
      () => window.removeEventListener('pointercancel', onWindowRelease),
      () => window.removeEventListener('blur', onWindowBlur),
      () => document.removeEventListener('visibilitychange', onVisibilityChange),
    );
  }

  public clearMouseFire(): void {
    this.mouseFireHeld = false;
    this.activeMousePointerId = null;
  }

  public clearTransientInputs(): void {
    this.clearMouseFire();
    this.prevJumpPressed = false;
    this.prevSlidePressed = false;
    this.prevBombPressed = false;
    this.jumpBufferUntil = 0;
  }

  public isControllable(): boolean {
    return this.alive;
  }

  public canTakeDamage(): boolean {
    return this.alive && !this.isInvulnerable();
  }

  public getSafeX(minX: number, maxX: number): number {
    return Phaser.Math.Clamp(this.lastSafeX, minX + 44, maxX - 44);
  }

  public getSafeY(): number {
    return this.lastSafeY;
  }

  public setTheme(themeId: ThemeId): void {
    this.activeTheme = themeId;
    const theme = VISUAL_THEMES[themeId];
    const suf = theme.heroSuffix;

    this.gunSprite.setTexture(`hero_rifle${suf}`);
    this.shieldSprite.setTexture(`strikeforce_shield${suf}`);
    this.muzzleFlash.setFillStyle(theme.muzzleColor);

    if (this.currentPose === 'run') {
      this.sprite.setScale(theme.runScale);
      this.sprite.play(`hero_sprint${suf}`, true);
      this.syncBodyHitbox(false, true, false);
    } else {
      this.sprite.setScale(HERO_SCALE);
      const tex =
        this.currentPose === 'slide'
          ? `hero_slide${suf}`
          : this.currentPose === 'crouch'
            ? `hero_crouch${suf}`
            : this.currentPose === 'jump'
              ? `hero_jump${suf}`
              : `hero_base${suf}`;
      this.sprite.setTexture(tex);
      this.syncBodyHitbox(this.currentPose === 'crouch', false, this.currentPose === 'slide');
    }
  }

  private syncBodyHitbox(crouching: boolean, isRunSheet: boolean, sliding: boolean): void {
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    if (!body) return;
    const theme = VISUAL_THEMES[this.activeTheme];
    if (sliding) {
      // 512x256 slide frame -> low 34x20 world hitbox so bullets fly harmlessly overhead
      const srcW = 34 / HERO_SCALE;
      const srcH = 20 / HERO_SCALE;
      body.setSize(srcW, srcH, false);
      body.setOffset((512 - srcW) * 0.5, 252 - srcH);
    } else if (crouching) {
      // 256x256 crouch frame -> desired 28x36 world hitbox
      const srcW = 28 / HERO_SCALE;
      const srcH = 36 / HERO_SCALE;
      body.setSize(srcW, srcH, false);
      body.setOffset((256 - srcW) * 0.5, 252 - srcH);
    } else if (isRunSheet) {
      // neon_cyber uses 512x512 run cell; alternate themes use 256x256 run cell
      const runScale = theme.runScale;
      const cellW = this.activeTheme === 'neon_cyber' ? 512 : 256;
      const cellBot = this.activeTheme === 'neon_cyber' ? 508 : 252;
      const srcW = 24 / runScale;
      const srcH = 50 / runScale;
      body.setSize(srcW, srcH, false);
      body.setOffset((cellW - srcW) * 0.5, cellBot - srcH);
    } else {
      // 256x256 standing/jump frame -> desired 24x50 world hitbox
      const srcW = 24 / HERO_SCALE;
      const srcH = 50 / HERO_SCALE;
      body.setSize(srcW, srcH, false);
      body.setOffset((256 - srcW) * 0.5, 252 - srcH);
    }
  }

  public getHitBounds(): Phaser.Geom.Rectangle {
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    return new Phaser.Geom.Rectangle(body.x, body.y, body.width, body.height);
  }

  public update(
    dt: number,
    frictionMult: number,
    windForceX: number,
    minX: number,
    maxX: number,
    safeYThreshold = 425,
  ): void {
    if (!this.alive) return;

    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    const now = this.scene.time.now;
    const gp = gamepadManager.getGameplay();
    const retro = retroController.getInput();

    const moveLeft = this.keys.left.isDown || this.keys.a.isDown || gp.mx < 0 || retro.mx < 0;
    const moveRight = this.keys.right.isDown || this.keys.d.isDown || gp.mx > 0 || retro.mx > 0;
    const aimUp = this.keys.up.isDown || this.keys.w.isDown || gp.my < 0 || retro.my < 0;
    const aimDown = this.keys.down.isDown || this.keys.s.isDown || gp.my > 0 || retro.my > 0;
    const aimLock = this.keys.shift.isDown || this.keys.v.isDown || gp.lock || retro.lock;

    let pointer = this.scene.input.activePointer;
    let mouseShoot = false;
    if (this.mouseFireHeld) {
      const matchedPtr =
        this.activeMousePointerId !== null
          ? this.scene.input.manager.pointers.find((p) => p.id === this.activeMousePointerId)
          : undefined;
      pointer = matchedPtr ?? this.scene.input.activePointer;
      const ev = pointer?.event as MouseEvent | PointerEvent | undefined;
      const buttonsGone =
        ev && typeof ev.buttons === 'number' && !pointer.wasTouch && (ev.buttons & 1) === 0;
      const pointerOnUi = retroController.isCustomActive() && pointer.y > this.scene.scale.height - 130;
      if (!pointer || !pointer.isDown || buttonsGone || pointerOnUi || pointer.y <= 72) {
        this.clearMouseFire();
      } else {
        mouseShoot = true;
      }
    }

    const fireHeld =
      this.keys.j.isDown ||
      this.keys.x.isDown ||
      this.keys.enter.isDown ||
      gp.shoot ||
      retro.shoot ||
      mouseShoot;

    let hDir = 0;
    if (moveLeft && !moveRight) hDir = -1;
    else if (moveRight && !moveLeft) hDir = 1;

    if (hDir !== 0 && !this.sliding) {
      this.facing = hDir as 1 | -1;
    }

    const grounded = body.blocked.down || body.touching.down;
    if (grounded) {
      this.airborneTimer = 0;
    } else {
      this.airborneTimer += dt;
    }
    if (grounded && body.y < safeYThreshold && !this.standingOnBridge) {
      this.lastSafeX = this.sprite.x;
      this.lastSafeY = this.sprite.y;
    }

    // Dedicated Jump input (separate from Up aim!)
    const jumpPressed = this.keys.space.isDown || this.keys.z.isDown || gp.jump || retro.jump;
    const jumpJustPressed = jumpPressed && !this.prevJumpPressed;
    this.prevJumpPressed = jumpPressed;
    if (jumpJustPressed && !aimDown) {
      this.jumpBufferUntil = now + 115;
    }

    // Slide input (C, K, mobile SLIDE button, or Down + Jump on solid ground)
    const slidePressed = this.keys.c.isDown || this.keys.k.isDown || gp.slide || retro.slide;
    const slideJustPressed = slidePressed && !this.prevSlidePressed;
    this.prevSlidePressed = slidePressed;

    const downJumpTriggered = grounded && aimDown && jumpJustPressed;
    const wantSlide = !this.onHoverbike && (slideJustPressed || (downJumpTriggered && !this.standingOnOneWay));

    if (grounded && !this.sliding && now >= this.slideCooldownUntil && wantSlide) {
      this.sliding = true;
      this.slideUntil = now + GAME_CONFIG.movement.slideDurationMs;
      this.slideCooldownUntil = now + GAME_CONFIG.movement.slideCooldownMs;
      this.slideDir = (hDir !== 0 ? hDir : this.facing) as 1 | -1;
      this.facing = this.slideDir;
      this.slideDustTimer = 0;
      this.jumpBufferUntil = 0;
      soundManager.slide();
    } else if (downJumpTriggered && this.standingOnOneWay) {
      // Drop through one-way platforms with Down + Jump
      this.dropThroughUntil = now + 240;
      this.sprite.y += 4;
      this.jumpBufferUntil = 0;
    }

    // End slide when timer expires, hero walks off a ledge, or hero jumps out of slide
    if (this.sliding) {
      if (this.onHoverbike || now >= this.slideUntil || this.airborneTimer > 0.09) {
        this.sliding = false;
      } else if (!aimDown && jumpJustPressed) {
        this.sliding = false;
        body.setAllowGravity(true);
        body.setVelocityY(-GAME_CONFIG.movement.jumpVelocity);
        this.standingOnOneWay = false;
        this.standingOnBridge = false;
        this.jumpBufferUntil = 0;
        soundManager.jump();
      }
    }

    // Crouch when grounded, holding Down, no horizontal input, not sliding, not on hoverbike, and not aim-locked
    this.crouching = !this.onHoverbike && grounded && !this.sliding && aimDown && hDir === 0 && !aimLock;

    // Jump from ground (or buffered jump on touchdown)
    if (grounded && !this.sliding && !this.crouching && !aimDown && now <= this.jumpBufferUntil) {
      body.setAllowGravity(true);
      body.setVelocityY(
        this.onHoverbike ? -GAME_CONFIG.movement.hoverbikeJumpVelocity : -GAME_CONFIG.movement.jumpVelocity,
      );
      this.standingOnOneWay = false;
      this.standingOnBridge = false;
      this.jumpBufferUntil = 0;
      soundManager.jump();
    }

    // Horizontal locomotion (Hoverbike high-speed cruise vs on-foot)
    if (this.onHoverbike) {
      const cruise = GAME_CONFIG.movement.hoverbikeCruiseSpeed;
      const bikeVx = hDir > 0 ? cruise + 95 : hDir < 0 ? Math.max(90, cruise - 150) : cruise;
      body.setVelocityX(bikeVx + windForceX * 0.3);
      if (hDir >= 0) this.facing = 1;
      this.bikeExhaustTimer -= dt;
      if (this.bikeExhaustTimer <= 0) {
        this.bikeExhaustTimer = 0.035;
        this.spawnHoverbikeExhaust();
      }
    } else if (this.sliding) {
      const progress = Phaser.Math.Clamp(
        1 - (this.slideUntil - now) / GAME_CONFIG.movement.slideDurationMs,
        0,
        1,
      );
      const slideSpeed = 365 - progress * 85;
      body.setVelocityX(this.slideDir * slideSpeed + windForceX * 0.35);

      this.slideDustTimer -= dt;
      if (this.slideDustTimer <= 0) {
        this.slideDustTimer = 0.045;
        this.spawnSlideDust();
      }
    } else {
      const targetVx = aimLock || this.crouching ? 0 : hDir * GAME_CONFIG.movement.runSpeed;
      if (frictionMult < 0.5 && grounded) {
        const accel = hDir !== 0 ? 520 : 210;
        const diff = targetVx - body.velocity.x;
        const nextVx = Math.abs(diff) <= accel * dt ? targetVx : body.velocity.x + Math.sign(diff) * accel * dt;
        body.setVelocityX(nextVx + windForceX * dt);
      } else {
        body.setVelocityX(targetVx + (grounded ? windForceX * 0.45 : windForceX));
      }
    }

    // Clamp to current stage/arena bounds
    if (this.sprite.x < minX + 18) {
      this.sprite.x = minX + 18;
      if (body.velocity.x < 0) body.setVelocityX(0);
    }
    if (this.sprite.x > maxX - 18) {
      this.sprite.x = maxX - 18;
      if (body.velocity.x > 0) body.setVelocityX(0);
    }

    // Full 8-directional aim (Up, Down, Left, Right, and all 4 diagonals)
    // Firing keeps the hero facing their current direction unless Left/Right is actively pressed.
    if (this.sliding) {
      this.aimAngleDeg = this.facing === 1 ? 0 : 180;
    } else {
      let ax = hDir;
      let ay = 0;
      if (aimUp) {
        ay = -1;
      } else if (aimDown && (hDir !== 0 || !grounded || aimLock)) {
        ay = 1;
      }
      if (ax === 0 && ay === 0) {
        ax = this.facing;
      }
      this.aimAngleDeg = Phaser.Math.RadToDeg(Math.atan2(ay, ax));
    }

    // Update hero pose & animation
    this.sprite.setFlipX(this.facing === -1);
    let nextPose: 'idle' | 'run' | 'jump' | 'crouch' | 'slide' = 'idle';
    if (this.onHoverbike) {
      nextPose = !grounded && this.airborneTimer > 0.05 ? 'jump' : 'idle';
    } else if (this.sliding) {
      nextPose = 'slide';
    } else if (this.crouching) {
      nextPose = 'crouch';
    } else if (!grounded && this.airborneTimer > 0.05) {
      nextPose = 'jump';
    } else if (Math.abs(body.velocity.x) > 25 && hDir !== 0 && !aimLock) {
      nextPose = 'run';
    } else {
      nextPose = 'idle';
    }

    const tMeta = VISUAL_THEMES[this.activeTheme];
    const suf = tMeta.heroSuffix;

    if (nextPose !== this.currentPose) {
      this.currentPose = nextPose;
      if (nextPose === 'run') {
        this.sprite.setScale(tMeta.runScale);
        this.sprite.play(`hero_sprint${suf}`, true);
        this.syncBodyHitbox(false, true, false);
      } else {
        this.sprite.anims.stop();
        this.sprite.setScale(HERO_SCALE);
        const tex =
          nextPose === 'slide'
            ? `hero_slide${suf}`
            : nextPose === 'crouch'
              ? `hero_crouch${suf}`
              : nextPose === 'jump'
                ? `hero_jump${suf}`
                : `hero_base${suf}`;
        this.sprite.setTexture(tex);
        this.syncBodyHitbox(nextPose === 'crouch', false, nextPose === 'slide');
      }
    }
    if (nextPose === 'run') {
      this.sprite.anims.timeScale = Phaser.Math.Clamp(Math.abs(body.velocity.x) / 215, 0.7, 1.35);
    }

    // Hoverbike chassis visual
    if (this.onHoverbike) {
      const hoverBob = grounded ? Math.sin(now * 0.025) * 2.2 : 0;
      const pitch = grounded ? 0 : Phaser.Math.Clamp(body.velocity.y * 0.00045, -0.22, 0.18);
      this.hoverbikeSprite
        .setVisible(true)
        .setPosition(this.sprite.x + 2, this.sprite.y - 4 + hoverBob)
        .setRotation(pitch);
    } else {
      this.hoverbikeSprite.setVisible(false);
    }

    // Position articulated heavy rifle with recoil kickback & 8-way aim dot
    this.recoilOffset = Math.max(0, this.recoilOffset - dt * 32);
    const aimRad = Phaser.Math.DegToRad(this.aimAngleDeg);
    const runBob = nextPose === 'run' ? Math.sin(now * 0.022) * 1.5 : 0;
    const shoulderY =
      (this.sliding ? this.sprite.y - 30 : nextPose === 'crouch' ? this.sprite.y - 26 : this.sprite.y - 38) + runBob;
    const shoulderX = this.sprite.x + this.facing * (this.sliding ? 12 : 4);

    this.gunSprite.setVisible(!this.sliding);
    this.gunSprite.setPosition(
      shoulderX - Math.cos(aimRad) * this.recoilOffset,
      shoulderY - Math.sin(aimRad) * this.recoilOffset,
    );
    this.gunSprite.setRotation(aimRad);
    this.gunSprite.setFlipY(
      Math.abs(this.aimAngleDeg) > 90 || (Math.abs(this.aimAngleDeg) === 90 && this.facing === -1),
    );

    const meta = WEAPONS[this.weapon];
    const dotCol = this.activeTheme === 'neon_cyber' ? meta.color : tMeta.accent;
    this.aimDot
      .setVisible(true)
      .setPosition(shoulderX + Math.cos(aimRad) * 48, shoulderY + Math.sin(aimRad) * 48)
      .setFillStyle(dotCol, 0.72);

    // Hit-flash clear & Invincibility blink
    if (this.hitFlashUntil > 0 && now >= this.hitFlashUntil) {
      this.hitFlashUntil = 0;
      this.sprite.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
      this.gunSprite.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    }

    if (now < this.invulnUntil) {
      const blink = Math.floor(now / 85) % 2 === 0;
      this.sprite.setAlpha(blink ? 0.2 : 1);
      this.gunSprite.setAlpha(blink ? 0.2 : 1);
    } else {
      this.sprite.setAlpha(1);
      this.gunSprite.setAlpha(1);
    }

    // Shield ring animation
    if (this.hasShield) {
      this.shieldSprite.setVisible(true);
      this.shieldSprite.setPosition(this.sprite.x, this.sprite.y - (this.sliding ? 15 : nextPose === 'crouch' ? 20 : 30));
      this.shieldSprite.setRotation(this.shieldSprite.rotation + dt * 2.5);
    } else {
      this.shieldSprite.setVisible(false);
    }

    // Bomb throw input (B, Q, E, Gamepad L1, or Retro Pad BOMB)
    const bombPressed = this.keys.b.isDown || this.keys.q.isDown || this.keys.e.isDown || gp.bomb || retro.bomb;
    const bombJustPressed = bombPressed && !this.prevBombPressed;
    this.prevBombPressed = bombPressed;
    if (bombJustPressed) {
      this.triggerBomb();
    }

    // Firing (faster cooldown at higher weapon levels)
    if (fireHeld) {
      const cdMult = this.weaponLevel === 3 ? 0.84 : this.weaponLevel === 2 ? 0.92 : 1;
      if (now - this.lastShotAt >= meta.fireCooldownMs * cdMult) {
        this.lastShotAt = now;
        const rad = Phaser.Math.DegToRad(this.aimAngleDeg);
        const mx = shoulderX + Math.cos(rad) * 28;
        const my = shoulderY + Math.sin(rad) * 28;
        this.projectiles.spawnPlayerShot(mx, my, rad, this.weapon, this.weaponLevel);
        soundManager.shoot(this.weapon);

        const heavy = this.weapon === 'spread' || this.weapon === 'laser' || this.weapon === 'homing' || this.weaponLevel >= 2;
        const flashCol = this.activeTheme === 'neon_cyber' ? meta.color : tMeta.muzzleColor;
        this.recoilOffset = this.weapon === 'spread' || this.weapon === 'laser' ? 4.5 : 2.5;
        this.muzzleFlash
          .setPosition(mx, my)
          .setRotation(rad)
          .setSize(heavy ? 18 : 13, heavy ? 12 : 7)
          .setFillStyle(flashCol)
          .setVisible(true);
        this.muzzleTimer = 0.048;
        this.spawnMuzzleSparks(mx, my, rad, flashCol, heavy ? 5 : 3);
      }
    }

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) {
        this.muzzleFlash.setVisible(false);
      }
    }

    // Reset per-frame surface flags (set during Arcade physics step before update)
    this.standingOnOneWay = false;
    this.standingOnBridge = false;
  }

  private spawnHoverbikeExhaust(): void {
    const tMeta = VISUAL_THEMES[this.activeTheme];
    const ex = this.sprite.x - 32;
    const ey = this.sprite.y - 10;
    for (let i = 0; i < 2; i++) {
      const flame = this.scene.add
        .rectangle(ex, ey + (Math.random() - 0.5) * 6, 8 + Math.random() * 5, 4, i === 0 ? tMeta.thrusterOuter : tMeta.thrusterInner, 0.85)
        .setDepth(13);
      this.scene.tweens.add({
        targets: flame,
        x: ex - (26 + Math.random() * 18),
        alpha: 0,
        scaleX: 1.8,
        duration: 140,
        onComplete: () => flame.destroy(),
      });
    }
  }

  private spawnSlideDust(): void {
    const tMeta = VISUAL_THEMES[this.activeTheme];
    const baseX = this.sprite.x - this.slideDir * 14;
    const baseY = this.sprite.y - 3;
    for (let i = 0; i < 3; i++) {
      const puff = this.scene.add
        .rectangle(
          baseX + (Math.random() - 0.5) * 10,
          baseY - Math.random() * 5,
          5 + Math.random() * 4,
          4 + Math.random() * 3,
          i === 0 ? tMeta.particleColor : tMeta.accent,
          0.75,
        )
        .setDepth(14);
      this.scene.tweens.add({
        targets: puff,
        x: puff.x - this.slideDir * (14 + Math.random() * 14),
        y: puff.y - (6 + Math.random() * 10),
        alpha: 0,
        scale: 1.5,
        duration: 210 + Math.random() * 90,
        onComplete: () => puff.destroy(),
      });
    }
  }

  private spawnMuzzleSparks(x: number, y: number, angleRad: number, color: number, count: number): void {
    const core = VISUAL_THEMES[this.activeTheme].projectileCore;
    for (let i = 0; i < count; i++) {
      const spark = this.scene.add.rectangle(x, y, 3, 3, i % 2 === 0 ? core : color).setDepth(19);
      const spread = (Math.random() - 0.5) * 0.85;
      const dist = 10 + Math.random() * 14;
      this.scene.tweens.add({
        targets: spark,
        x: x + Math.cos(angleRad + spread) * dist,
        y: y + Math.sin(angleRad + spread) * dist,
        alpha: 0,
        duration: 100 + Math.random() * 40,
        onComplete: () => spark.destroy(),
      });
    }
  }

  public playHitFeedback(shieldAbsorbed: boolean): void {
    const now = this.scene.time.now;
    this.hitFlashUntil = now + 90;
    this.sprite.setTint(shieldAbsorbed ? 0x67e8f9 : 0xfca5a5).setTintMode(Phaser.TintModes.MULTIPLY);
    this.gunSprite.setTint(shieldAbsorbed ? 0x67e8f9 : 0xfca5a5).setTintMode(Phaser.TintModes.MULTIPLY);

    const cx = this.sprite.x;
    const cy = this.sprite.y - (this.sliding ? 12 : this.crouching ? 18 : 28);
    const count = 10;
    const primary = shieldAbsorbed ? 0x22d3ee : 0xef4444;
    const secondary = shieldAbsorbed ? 0xe0f2fe : 0xfef08a;

    for (let i = 0; i < count; i++) {
      const sp = this.scene.add.rectangle(cx, cy, 3, 3, i % 2 === 0 ? primary : secondary).setDepth(25);
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.3;
      const dist = 18 + Math.random() * 16;
      this.scene.tweens.add({
        targets: sp,
        x: cx + Math.cos(ang) * dist,
        y: cy + Math.sin(ang) * dist,
        alpha: 0,
        duration: 180 + Math.random() * 80,
        onComplete: () => sp.destroy(),
      });
    }
  }

  public triggerBomb(): void {
    const now = this.scene.time.now;
    if (!this.alive || this.bombs <= 0 || now - this.lastBombAt < GAME_CONFIG.movement.bombCooldownMs) return;
    const shoulderY = this.sliding ? this.sprite.y - 30 : this.crouching ? this.sprite.y - 26 : this.sprite.y - 38;
    const shoulderX = this.sprite.x + this.facing * (this.sliding ? 12 : 4);
    this.bombs -= 1;
    this.lastBombAt = now;
    this.projectiles.spawnPlayerBomb(shoulderX + this.facing * 14, shoulderY - 6, this.facing, this.aimAngleDeg);
    soundManager.bombThrow();
    retroController.setBombCount(this.bombs);
  }

  public grantInvuln(ms: number): void {
    this.invulnUntil = this.scene.time.now + ms;
  }

  public isInvulnerable(): boolean {
    return this.scene.time.now < this.invulnUntil;
  }

  public respawnAtSafeSpot(safeX: number, safeY?: number): void {
    this.sliding = false;
    this.crouching = false;
    this.clearMouseFire();
    const targetY = safeY ?? Math.min(392, this.lastSafeY - 4);
    this.sprite.setPosition(safeX, targetY);
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    body.reset(safeX, targetY);
    body.setAllowGravity(true);
    body.setVelocity(0, 0);
    this.grantInvuln(GAME_CONFIG.player.pitfallRespawnInvulnMs);
  }

  public getSnapshot(): PlayerSnapshot {
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    return {
      x: Math.round(this.sprite.x),
      y: Math.round(this.sprite.y),
      vx: Math.round(body.velocity.x),
      vy: Math.round(body.velocity.y),
      grounded: body.blocked.down || body.touching.down,
      crouching: this.crouching,
      sliding: this.sliding,
      facing: this.facing,
      aimAngleDeg: this.aimAngleDeg,
    };
  }

  public destroy(): void {
    this.cleanupInputListeners.forEach((fn) => fn());
    this.cleanupInputListeners = [];
    this.sprite.destroy();
    this.gunSprite.destroy();
    this.shieldSprite.destroy();
    this.hoverbikeSprite.destroy();
    this.muzzleFlash.destroy();
    this.aimDot.destroy();
  }
}
