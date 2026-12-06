import Phaser from 'phaser';
import { MiniBossDef, MiniBossKind } from '../types';
import { ProjectileManager, Targetable } from './ProjectileManager';
import { soundManager } from '../audio/SoundManager';

export class MiniBossManager {
  public readonly hitGroup: Phaser.Physics.Arcade.Group;
  public active = false;
  public dying = false;
  public defeated = false;
  public name = '';
  public hp = 0;
  public maxHp = 1;
  public arenaLeft = 0;
  public arenaRight = 0;

  private scene: Phaser.Scene;
  private projectiles: ProjectileManager;
  private sprite: Phaser.Physics.Arcade.Sprite | null = null;
  private auraRing: Phaser.GameObjects.Arc | null = null;
  private kind: MiniBossKind = 'juggernaut';
  private elapsed = 0;
  private attackTimer = 1.0;
  private attackStep = 0;
  private patrolDir = -1;
  private baseGroundY = 396;
  private baseScale = 0.45;
  private onDefeatedCallback: ((x: number, y: number) => void) | null = null;

  // Kneel -> Collapse -> Explode death state
  private deathPhase: 'none' | 'kneel' | 'collapse' | 'explode' = 'none';
  private deathTimer = 0;
  private deathSparkTick = 0;
  private deathBoomTick = 0;
  private deathStartX = 0;
  private deathCollapseDir = 1;

  constructor(scene: Phaser.Scene, projectiles: ProjectileManager) {
    this.scene = scene;
    this.projectiles = projectiles;
    this.hitGroup = scene.physics.add.group({ allowGravity: false, immovable: true });
  }

  public spawn(
    def: MiniBossDef,
    arenaLeft: number,
    arenaRight: number,
    groundY: number,
    onDefeated: (x: number, y: number) => void,
  ): void {
    this.clearAll();
    this.active = true;
    this.dying = false;
    this.defeated = false;
    this.deathPhase = 'none';
    this.deathTimer = 0;
    this.name = def.name;
    this.kind = def.kind;
    this.hp = def.hp;
    this.maxHp = def.hp;
    this.arenaLeft = arenaLeft;
    this.arenaRight = arenaRight;
    this.baseGroundY = groundY;
    this.elapsed = 0;
    this.attackTimer = 0.85;
    this.attackStep = 0;
    this.patrolDir = -1;
    this.onDefeatedCallback = onDefeated;

    const texMap: Record<MiniBossKind, string> = {
      juggernaut: 'enemy_elite_mech',
      interceptor: 'enemy_drone',
      valkyrie: 'enemy_jetpack',
    };
    const scaleMap: Record<MiniBossKind, number> = {
      juggernaut: 0.48,
      interceptor: 0.44,
      valkyrie: 0.42,
    };
    this.baseScale = scaleMap[def.kind];
    const spawnX = arenaRight - 110;
    const spawnY = def.kind === 'juggernaut' ? groundY : groundY - 190;

    const sp = this.hitGroup.create(spawnX, spawnY, texMap[def.kind]) as Phaser.Physics.Arcade.Sprite;
    sp.setOrigin(0.5, def.kind === 'juggernaut' ? 1 : 0.5);
    sp.setScale(this.baseScale);
    sp.setDepth(15);
    const body = sp.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setImmovable(true);

    if (def.kind === 'juggernaut') {
      const srcW = 60 / scaleMap.juggernaut;
      const srcH = 92 / scaleMap.juggernaut;
      body.setSize(srcW, srcH, false);
      body.setOffset((256 - srcW) * 0.5, 250 - srcH);
    } else if (def.kind === 'interceptor') {
      const srcW = 82 / scaleMap.interceptor;
      const srcH = 52 / scaleMap.interceptor;
      body.setSize(srcW, srcH, true);
    } else {
      const srcW = 54 / scaleMap.valkyrie;
      const srcH = 74 / scaleMap.valkyrie;
      body.setSize(srcW, srcH, true);
    }
    sp.setData('flashUntil', 0);
    this.sprite = sp;

    const auraCol = def.kind === 'juggernaut' ? 0xf97316 : def.kind === 'interceptor' ? 0xef4444 : 0x38bdf8;
    this.auraRing = this.scene.add
      .circle(spawnX, def.kind === 'juggernaut' ? spawnY - 46 : spawnY, 44, auraCol, 0.14)
      .setStrokeStyle(2, auraCol, 0.72)
      .setDepth(14);
  }

  public update(dt: number, playerX: number, playerY: number): void {
    if (!this.active || this.defeated || !this.sprite || !this.sprite.active) return;

    if (this.dying) {
      this.updateDeathSequence(dt);
      return;
    }

    this.elapsed += dt;
    this.attackTimer -= dt;
    const now = this.scene.time.now;

    const fu = (this.sprite.getData('flashUntil') as number) || 0;
    if (fu > 0 && now >= fu) {
      this.sprite.setData('flashUntil', 0);
      this.sprite.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    }

    const sp = this.sprite;
    const centerX = (this.arenaLeft + this.arenaRight) * 0.5;
    const minX = this.arenaLeft + 88;
    const maxX = this.arenaRight - 88;

    if (this.kind === 'juggernaut') {
      sp.x += this.patrolDir * 82 * dt;
      if (sp.x <= minX) {
        sp.x = minX;
        this.patrolDir = 1;
      } else if (sp.x >= maxX) {
        sp.x = maxX;
        this.patrolDir = -1;
      }
      sp.y = this.baseGroundY - Math.abs(Math.sin(this.elapsed * 5.5)) * 4;
      sp.setFlipX(playerX < sp.x);

      if (this.attackTimer <= 0) {
        this.attackStep = (this.attackStep + 1) % 3;
        const dir = playerX < sp.x ? -1 : 1;
        if (this.attackStep === 0) {
          const ang = Math.atan2(playerY - 26 - (sp.y - 52), playerX - sp.x);
          [-0.2, 0, 0.2].forEach((off) => {
            this.projectiles.spawnEnemyBullet(
              sp.x + dir * 28,
              sp.y - 52,
              Math.cos(ang + off) * 280,
              Math.sin(ang + off) * 280,
              'proj_enemy_big',
            );
          });
          soundManager.shoot('laser');
          this.attackTimer = 1.35;
        } else if (this.attackStep === 1) {
          this.projectiles.spawnEnemyBullet(sp.x - 28, this.baseGroundY - 14, -245, 0, 'proj_enemy_big');
          this.projectiles.spawnEnemyBullet(sp.x + 28, this.baseGroundY - 14, 245, 0, 'proj_enemy_big');
          soundManager.explosion(false);
          this.attackTimer = 1.2;
        } else {
          for (let i = 0; i < 3; i++) {
            this.projectiles.spawnEnemyBullet(
              sp.x + dir * 18,
              sp.y - 68,
              dir * (115 + i * 75),
              -245 - (i % 2) * 35,
              'proj_enemy_big',
              420,
            );
          }
          soundManager.explosion(false);
          this.attackTimer = 1.45;
        }
      }
    } else if (this.kind === 'interceptor') {
      sp.x = centerX + Math.sin(this.elapsed * 1.4) * Math.min(200, (maxX - minX) * 0.45);
      sp.y = this.baseGroundY - 220 + Math.cos(this.elapsed * 2.5) * 36;
      sp.setFlipX(playerX < sp.x);

      if (this.attackTimer <= 0) {
        this.attackStep = (this.attackStep + 1) % 2;
        if (this.attackStep === 0) {
          const ang = Math.atan2(playerY - 24 - sp.y, playerX - sp.x);
          [-0.22, 0, 0.22].forEach((off) => {
            this.projectiles.spawnEnemyBullet(
              sp.x,
              sp.y + 14,
              Math.cos(ang + off) * 270,
              Math.sin(ang + off) * 270,
              'proj_enemy',
            );
          });
          soundManager.shoot('rapid');
          this.attackTimer = 1.25;
        } else {
          for (let i = -1; i <= 1; i++) {
            this.projectiles.spawnEnemyBullet(sp.x + i * 24, sp.y + 18, i * 85, 195, 'proj_enemy_big', 180);
          }
          soundManager.explosion(false);
          this.attackTimer = 1.45;
        }
      }
    } else {
      sp.x = centerX + Math.cos(this.elapsed * 1.75) * Math.min(210, (maxX - minX) * 0.46);
      sp.y = this.baseGroundY - 180 + Math.sin(this.elapsed * 3.1) * 52;
      sp.setFlipX(playerX < sp.x);

      if (this.attackTimer <= 0) {
        this.attackStep = (this.attackStep + 1) % 2;
        if (this.attackStep === 0) {
          for (let i = 0; i < 6; i++) {
            const a = this.elapsed + (i * Math.PI * 2) / 6;
            this.projectiles.spawnEnemyBullet(sp.x, sp.y, Math.cos(a) * 225, Math.sin(a) * 225, 'proj_acid');
          }
          soundManager.shoot('homing');
          this.attackTimer = 1.4;
        } else {
          const ang = Math.atan2(playerY - 24 - sp.y, playerX - sp.x);
          [-0.18, 0, 0.18].forEach((off) => {
            this.projectiles.spawnEnemyBullet(
              sp.x,
              sp.y,
              Math.cos(ang + off) * 295,
              Math.sin(ang + off) * 295,
              'proj_enemy_big',
            );
          });
          soundManager.shoot('laser');
          this.attackTimer = 1.2;
        }
      }
    }

    if (this.auraRing && this.auraRing.active) {
      const cy = this.kind === 'juggernaut' ? sp.y - 46 : sp.y;
      this.auraRing.setPosition(sp.x, cy);
      const pulse = 1 + Math.sin(this.elapsed * 7) * 0.08;
      this.auraRing.setScale(pulse);
    }
  }

  private spawnSmokeAndSparks(x: number, y: number, heavy = false): void {
    // Rising dark smoke puff
    const puff = this.scene.add
      .circle(x + (Math.random() - 0.5) * 34, y + (Math.random() - 0.5) * 20, heavy ? 11 : 7, 0x334155, 0.72)
      .setDepth(18);
    this.scene.tweens.add({
      targets: puff,
      y: puff.y - (heavy ? 48 : 34),
      scale: heavy ? 1.8 : 1.4,
      alpha: 0,
      duration: 520,
      onComplete: () => puff.destroy(),
    });
    // Electrical sparks
    const sparkCount = heavy ? 6 : 3;
    for (let i = 0; i < sparkCount; i++) {
      const sp = this.scene.add
        .rectangle(x + (Math.random() - 0.5) * 26, y + (Math.random() - 0.5) * 18, 4, 4, i % 2 === 0 ? 0xfef08a : 0x38bdf8)
        .setDepth(24);
      const ang = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
      const dist = 24 + Math.random() * 44;
      this.scene.tweens.add({
        targets: sp,
        x: sp.x + Math.cos(ang) * dist,
        y: sp.y + Math.sin(ang) * dist + 18,
        alpha: 0,
        duration: 280 + Math.random() * 140,
        onComplete: () => sp.destroy(),
      });
    }
  }

  private spawnDeathBurst(x: number, y: number, count: number, color = 0xf97316): void {
    for (let i = 0; i < count; i++) {
      const r = this.scene.add.rectangle(x, y, 7, 7, i % 2 === 0 ? color : 0xfef08a).setDepth(26);
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.35;
      const spd = 75 + Math.random() * 165;
      this.scene.tweens.add({
        targets: r,
        x: x + Math.cos(ang) * spd * 0.42,
        y: y + Math.sin(ang) * spd * 0.42,
        alpha: 0,
        scale: 0.35,
        duration: 360 + Math.random() * 140,
        onComplete: () => r.destroy(),
      });
    }
  }

  private updateDeathSequence(dt: number): void {
    const sp = this.sprite;
    if (!sp || !sp.active) return;

    this.deathTimer += dt;
    this.deathSparkTick -= dt;
    const groundedY = this.kind === 'juggernaut' ? this.baseGroundY : this.baseGroundY - 26;
    const centerY = this.kind === 'juggernaut' ? sp.y - 34 : sp.y;

    if (this.deathSparkTick <= 0) {
      this.deathSparkTick = this.deathPhase === 'explode' ? 0.08 : 0.13;
      this.spawnSmokeAndSparks(sp.x, centerY, this.deathPhase !== 'kneel');
    }

    if (this.deathPhase === 'kneel') {
      // Phase 1 (0.0 -> 0.85s): Drop to ground if airborne, kneel down (squash Y + forward tilt + sputter)
      const t = Phaser.Math.Clamp(this.deathTimer / 0.85, 0, 1);
      if (sp.y < groundedY) {
        sp.y = Phaser.Math.Linear(sp.y, groundedY, Math.min(1, dt * 8.5));
      } else {
        sp.y = groundedY;
      }
      const kneelScaleY = Phaser.Math.Linear(this.baseScale, this.baseScale * 0.74, t);
      const kneelScaleX = Phaser.Math.Linear(this.baseScale, this.baseScale * 1.08, t);
      sp.setScale(kneelScaleX, kneelScaleY);
      sp.setAngle(this.deathCollapseDir * Phaser.Math.Linear(0, 16, t));
      sp.x = this.deathStartX + Math.sin(this.deathTimer * 48) * 3.5;

      const flicker = Math.floor(this.deathTimer * 16) % 2 === 0;
      if (flicker) {
        sp.setTint(0xfb923c).setTintMode(Phaser.TintModes.MULTIPLY);
      } else {
        sp.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
      }

      if (this.deathTimer >= 0.85) {
        this.deathPhase = 'collapse';
        this.deathTimer = 0;
        soundManager.landDrop();
      }
    } else if (this.deathPhase === 'collapse') {
      // Phase 2 (0.85 -> 1.65s): Fully collapse flat onto the deck with impact dust ring
      const t = Phaser.Math.Clamp(this.deathTimer / 0.8, 0, 1);
      const easeIn = t * t;
      sp.setAngle(this.deathCollapseDir * Phaser.Math.Linear(16, 84, easeIn));
      sp.setScale(this.baseScale * 1.04, this.baseScale * Phaser.Math.Linear(0.74, 0.64, easeIn));
      const collapsedY = this.kind === 'juggernaut' ? this.baseGroundY - 6 : this.baseGroundY - 12;
      sp.y = Phaser.Math.Linear(groundedY, collapsedY, easeIn);
      sp.x = this.deathStartX + this.deathCollapseDir * easeIn * 14 + (t < 0.75 ? Math.sin(this.deathTimer * 36) * 2 : 0);

      if (t >= 0.72 && this.deathBoomTick === 0) {
        this.deathBoomTick = 1;
        soundManager.landDrop();
        const dust = this.scene.add
          .ellipse(sp.x, this.baseGroundY - 4, 24, 10, 0x94a3b8, 0.65)
          .setDepth(17);
        this.scene.tweens.add({
          targets: dust,
          scaleX: 3.6,
          scaleY: 1.8,
          alpha: 0,
          duration: 340,
          onComplete: () => dust.destroy(),
        });
      }

      if (this.deathTimer >= 0.8) {
        this.deathPhase = 'explode';
        this.deathTimer = 0;
        this.deathBoomTick = 0;
      }
    } else if (this.deathPhase === 'explode') {
      // Phase 3 (1.65 -> 2.45s): Rapid escalating chain explosions across the collapsed chassis
      this.deathBoomTick -= dt;
      const flash = Math.floor(this.deathTimer * 22) % 2 === 0;
      if (flash) {
        sp.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      } else {
        sp.setTint(0xf97316).setTintMode(Phaser.TintModes.MULTIPLY);
      }
      sp.x = this.deathStartX + this.deathCollapseDir * 14 + (Math.random() - 0.5) * 6;

      if (this.deathBoomTick <= 0) {
        this.deathBoomTick = 0.14;
        const bx = sp.x + (Math.random() - 0.5) * 58;
        const by = sp.y - 16 + (Math.random() - 0.5) * 28;
        this.spawnDeathBurst(bx, by, 12, Math.random() > 0.4 ? 0xf97316 : 0xef4444);
        soundManager.explosion(false);
      }

      if (this.deathTimer >= 0.82) {
        const finalX = sp.x;
        const finalY = this.baseGroundY - 26;
        // Final massive detonation + blast ring
        const blastRing = this.scene.add
          .circle(finalX, finalY, 16, 0xfef08a, 0.55)
          .setStrokeStyle(4, 0xf97316, 0.95)
          .setDepth(27);
        this.scene.tweens.add({
          targets: blastRing,
          scale: 4.8,
          alpha: 0,
          duration: 360,
          onComplete: () => blastRing.destroy(),
        });
        this.spawnDeathBurst(finalX, finalY, 28, 0xf97316);
        soundManager.explosion(true);

        sp.destroy();
        this.sprite = null;
        this.dying = false;
        this.defeated = true;
        this.active = false;
        this.deathPhase = 'none';
        if (this.onDefeatedCallback) {
          this.onDefeatedCallback(finalX, finalY);
        }
      }
    }
  }

  public damage(dmg: number): boolean {
    if (!this.active || this.dying || this.defeated || !this.sprite) return false;
    this.hp = Math.max(0, this.hp - dmg);
    this.sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    this.sprite.setData('flashUntil', this.scene.time.now + 70);
    soundManager.enemyHit();

    if (this.hp <= 0) {
      // Begin multi-step Kneel -> Collapse -> Explode death sequence!
      this.dying = true;
      this.deathPhase = 'kneel';
      this.deathTimer = 0;
      this.deathSparkTick = 0;
      this.deathBoomTick = 0;
      this.deathStartX = this.sprite.x;
      this.deathCollapseDir = this.sprite.flipX ? -1 : 1;

      const body = this.sprite.body as Phaser.Physics.Arcade.Body;
      body.enable = false;
      if (this.auraRing) {
        this.auraRing.destroy();
        this.auraRing = null;
      }
      this.projectiles.enemyBullets.clear(true, true);
      soundManager.miniBossKneel();
      this.spawnSmokeAndSparks(this.sprite.x, this.kind === 'juggernaut' ? this.sprite.y - 44 : this.sprite.y, true);
      return true;
    }
    return false;
  }

  public getTargets(): Targetable[] {
    if (!this.active || this.dying || this.defeated || !this.sprite || !this.sprite.active) return [];
    return [this.sprite as unknown as Targetable];
  }

  public clearAll(): void {
    this.active = false;
    this.dying = false;
    this.defeated = false;
    this.deathPhase = 'none';
    this.sprite = null;
    if (this.auraRing) {
      this.auraRing.destroy();
      this.auraRing = null;
    }
    this.hitGroup.clear(true, true);
  }
}
