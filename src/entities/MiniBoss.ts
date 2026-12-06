import Phaser from 'phaser';
import { MiniBossDef, MiniBossKind } from '../types';
import { ProjectileManager, Targetable } from './ProjectileManager';
import { soundManager } from '../audio/SoundManager';

export class MiniBossManager {
  public readonly hitGroup: Phaser.Physics.Arcade.Group;
  public active = false;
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
  private onDefeatedCallback: ((x: number, y: number) => void) | null = null;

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
    this.defeated = false;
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
    const spawnX = arenaRight - 110;
    const spawnY = def.kind === 'juggernaut' ? groundY : groundY - 190;

    const sp = this.hitGroup.create(spawnX, spawnY, texMap[def.kind]) as Phaser.Physics.Arcade.Sprite;
    sp.setOrigin(0.5, def.kind === 'juggernaut' ? 1 : 0.5);
    sp.setScale(scaleMap[def.kind]);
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
          // 3-bolt aimed plasma fan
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
          // Twin shockwave along ground
          this.projectiles.spawnEnemyBullet(sp.x - 28, this.baseGroundY - 14, -245, 0, 'proj_enemy_big');
          this.projectiles.spawnEnemyBullet(sp.x + 28, this.baseGroundY - 14, 245, 0, 'proj_enemy_big');
          soundManager.explosion(false);
          this.attackTimer = 1.2;
        } else {
          // Mortar arc pair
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
      // Valkyrie exosuit commander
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

  public damage(dmg: number): boolean {
    if (!this.active || this.defeated || !this.sprite) return false;
    this.hp = Math.max(0, this.hp - dmg);
    this.sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    this.sprite.setData('flashUntil', this.scene.time.now + 70);
    soundManager.enemyHit();

    if (this.hp <= 0) {
      this.defeated = true;
      this.active = false;
      const dx = this.sprite.x;
      const dy = this.kind === 'juggernaut' ? this.sprite.y - 44 : this.sprite.y;
      this.sprite.destroy();
      this.sprite = null;
      if (this.auraRing) {
        this.auraRing.destroy();
        this.auraRing = null;
      }
      soundManager.explosion(true);
      if (this.onDefeatedCallback) {
        this.onDefeatedCallback(dx, dy);
      }
      return true;
    }
    return false;
  }

  public getTargets(): Targetable[] {
    if (!this.active || this.defeated || !this.sprite || !this.sprite.active) return [];
    return [this.sprite as unknown as Targetable];
  }

  public clearAll(): void {
    this.active = false;
    this.defeated = false;
    this.sprite = null;
    if (this.auraRing) {
      this.auraRing.destroy();
      this.auraRing = null;
    }
    this.hitGroup.clear(true, true);
  }
}
