import Phaser from 'phaser';
import { ThemeId, WeaponType } from '../types';
import { VISUAL_THEMES } from '../data/themes';

export interface Targetable {
  x: number;
  y: number;
  active: boolean;
}

export class ProjectileManager {
  public readonly playerBullets: Phaser.Physics.Arcade.Group;
  public readonly enemyBullets: Phaser.Physics.Arcade.Group;
  private scene: Phaser.Scene;
  private activeTheme: ThemeId = 'neon_cyber';
  private laserHitMap = new WeakMap<Phaser.Physics.Arcade.Sprite, Set<object>>();

  constructor(scene: Phaser.Scene, themeId: ThemeId = 'neon_cyber') {
    this.scene = scene;
    this.activeTheme = themeId;
    this.playerBullets = scene.physics.add.group({ allowGravity: false });
    this.enemyBullets = scene.physics.add.group({ allowGravity: false });
  }

  public setTheme(themeId: ThemeId): void {
    this.activeTheme = themeId;
  }

  public spawnPlayerShot(x: number, y: number, angleRad: number, weapon: WeaponType): void {
    const theme = VISUAL_THEMES[this.activeTheme];
    const suffix = theme.heroSuffix;
    const themeColor = this.activeTheme === 'neon_cyber' ? null : theme.accent;

    if (weapon === 'spread') {
      const offsets = [-0.32, -0.16, 0, 0.16, 0.32];
      offsets.forEach((off) => {
        this.createPlayerBullet(
          x,
          y,
          angleRad + off,
          510,
          `proj_spread${suffix}`,
          1,
          false,
          false,
          themeColor ?? 0xf97316,
        );
      });
      return;
    }

    if (weapon === 'rapid') {
      const jitter = (Math.random() - 0.5) * 0.05;
      this.createPlayerBullet(
        x,
        y,
        angleRad + jitter,
        640,
        `proj_rapid${suffix}`,
        1,
        false,
        false,
        themeColor ?? 0x22d3ee,
      );
      return;
    }

    if (weapon === 'laser') {
      this.createPlayerBullet(
        x,
        y,
        angleRad,
        820,
        `proj_laser${suffix}`,
        2,
        true,
        false,
        themeColor ?? 0xe879f9,
      );
      return;
    }

    if (weapon === 'homing') {
      this.createPlayerBullet(
        x,
        y,
        angleRad,
        410,
        `proj_homing${suffix}`,
        2,
        false,
        true,
        themeColor ?? 0xa3e635,
      );
      return;
    }

    // Default pulse
    this.createPlayerBullet(
      x,
      y,
      angleRad,
      560,
      `proj_pulse${suffix}`,
      1,
      false,
      false,
      themeColor ?? 0x38bdf8,
    );
  }

  private createPlayerBullet(
    x: number,
    y: number,
    angleRad: number,
    speed: number,
    texture: string,
    damage: number,
    piercing: boolean,
    homing: boolean,
    color: number,
  ): void {
    const bullet = this.playerBullets.create(x, y, texture) as Phaser.Physics.Arcade.Sprite;
    bullet.setDepth(18);
    bullet.setRotation(angleRad);
    const body = bullet.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setVelocity(Math.cos(angleRad) * speed, Math.sin(angleRad) * speed);
    if (texture.startsWith('proj_laser')) {
      body.setSize(22, 8, true);
    } else {
      body.setSize(8, 8, true);
    }
    bullet.setData('damage', damage);
    bullet.setData('piercing', piercing);
    bullet.setData('homing', homing);
    bullet.setData('speed', speed);
    bullet.setData('color', color);
    bullet.setData('born', this.scene.time.now);
    if (piercing) {
      this.laserHitMap.set(bullet, new Set());
    }
  }

  public spawnHitSparks(x: number, y: number, color: number, count = 6, large = false): void {
    const flashSize = large ? 9 : 6;
    const flash = this.scene.add.rectangle(x, y, flashSize, flashSize, 0xffffff, 0.95).setDepth(24);
    this.scene.tweens.add({
      targets: flash,
      scale: 0.2,
      alpha: 0,
      duration: 75,
      onComplete: () => flash.destroy(),
    });

    const coreCol = VISUAL_THEMES[this.activeTheme].projectileCore;
    for (let i = 0; i < count; i++) {
      const sz = large ? 4 : 3;
      const spark = this.scene.add.rectangle(x, y, sz, sz, i % 2 === 0 ? color : coreCol).setDepth(24);
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const dist = (large ? 22 : 14) + Math.random() * 18;
      this.scene.tweens.add({
        targets: spark,
        x: x + Math.cos(ang) * dist,
        y: y + Math.sin(ang) * dist,
        alpha: 0,
        duration: 140 + Math.random() * 80,
        onComplete: () => spark.destroy(),
      });
    }
  }

  public canLaserHit(bullet: Phaser.Physics.Arcade.Sprite, target: object): boolean {
    if (!bullet.getData('piercing')) return true;
    const set = this.laserHitMap.get(bullet);
    if (!set) return true;
    if (set.has(target)) return false;
    set.add(target);
    return true;
  }

  public spawnEnemyBullet(
    x: number,
    y: number,
    vx: number,
    vy: number,
    texture: 'proj_enemy' | 'proj_enemy_big' | 'proj_acid' | 'proj_dragon_flame' | 'proj_dragon_fireball' = 'proj_enemy',
    gravityY = 0,
  ): Phaser.Physics.Arcade.Sprite {
    const bullet = this.enemyBullets.create(x, y, texture) as Phaser.Physics.Arcade.Sprite;
    bullet.setDepth(18);
    const body = bullet.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(gravityY !== 0);
    body.setGravityY(gravityY);
    body.setVelocity(vx, vy);
    const size =
      texture === 'proj_dragon_fireball' ? 12 : texture === 'proj_dragon_flame' ? 10 : texture === 'proj_enemy_big' ? 10 : 6;
    body.setSize(size, size, true);
    if (texture === 'proj_dragon_flame') {
      bullet.setRotation(Math.atan2(vy, vx));
    }
    bullet.setData('born', this.scene.time.now);
    return bullet;
  }

  public update(dt: number, camLeft: number, camRight: number, targets: Targetable[]): void {
    const now = this.scene.time.now;
    const minX = camLeft - 120;
    const maxX = camRight + 160;

    this.playerBullets.getChildren().forEach((obj) => {
      const b = obj as Phaser.Physics.Arcade.Sprite;
      if (!b.active) return;
      if (b.x < minX || b.x > maxX || b.y < -80 || b.y > 520 || now - (b.getData('born') as number) > 2200) {
        b.destroy();
        return;
      }
      if (b.getData('homing') && targets.length > 0) {
        let nearest: Targetable | null = null;
        let bestDistSq = 360 * 360;
        for (const t of targets) {
          if (!t.active) continue;
          const dx = t.x - b.x;
          const dy = t.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            nearest = t;
          }
        }
        if (nearest) {
          const body = b.body as Phaser.Physics.Arcade.Body;
          const speed = (b.getData('speed') as number) || 410;
          const desired = Math.atan2(nearest.y - b.y, nearest.x - b.x);
          const current = Math.atan2(body.velocity.y, body.velocity.x);
          const diff = Phaser.Math.Angle.Wrap(desired - current);
          const next = current + Phaser.Math.Clamp(diff, -7.2 * dt, 7.2 * dt);
          body.setVelocity(Math.cos(next) * speed, Math.sin(next) * speed);
          b.setRotation(next);
        }
      }
    });

    this.enemyBullets.getChildren().forEach((obj) => {
      const b = obj as Phaser.Physics.Arcade.Sprite;
      if (!b.active) return;
      if (b.x < minX || b.x > maxX || b.y < -90 || b.y > 520 || now - (b.getData('born') as number) > 5000) {
        b.destroy();
      }
    });
  }

  public clearAll(): void {
    this.playerBullets.clear(true, true);
    this.enemyBullets.clear(true, true);
  }
}
