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
  public readonly playerBombs: Phaser.Physics.Arcade.Group;
  public readonly enemyBullets: Phaser.Physics.Arcade.Group;
  private scene: Phaser.Scene;
  private activeTheme: ThemeId = 'neon_cyber';
  private laserHitMap = new WeakMap<Phaser.Physics.Arcade.Sprite, Set<object>>();

  constructor(scene: Phaser.Scene, themeId: ThemeId = 'neon_cyber') {
    this.scene = scene;
    this.activeTheme = themeId;
    this.playerBullets = scene.physics.add.group({ allowGravity: false });
    this.playerBombs = scene.physics.add.group();
    this.enemyBullets = scene.physics.add.group({ allowGravity: false });
  }

  public setTheme(themeId: ThemeId): void {
    this.activeTheme = themeId;
  }

  public spawnPlayerShot(x: number, y: number, angleRad: number, weapon: WeaponType, level = 1): void {
    const lv = Math.min(3, Math.max(1, level));
    const theme = VISUAL_THEMES[this.activeTheme];
    const suffix = theme.heroSuffix;
    const themeColor = this.activeTheme === 'neon_cyber' ? null : theme.accent;
    const perpX = -Math.sin(angleRad);
    const perpY = Math.cos(angleRad);

    if (weapon === 'spread') {
      const offsets =
        lv === 1
          ? [-0.32, -0.16, 0, 0.16, 0.32]
          : lv === 2
            ? [-0.42, -0.28, -0.14, 0, 0.14, 0.28, 0.42]
            : [-0.48, -0.36, -0.24, -0.12, 0, 0.12, 0.24, 0.36, 0.48];
      const spd = lv === 1 ? 510 : lv === 2 ? 550 : 590;
      const dmg = lv === 1 ? 1 : lv === 2 ? 1.25 : 1.5;
      const scale = lv === 3 ? 1.22 : lv === 2 ? 1.1 : 1;
      offsets.forEach((off) => {
        this.createPlayerBullet(
          x,
          y,
          angleRad + off,
          spd,
          `proj_spread${suffix}`,
          dmg,
          false,
          false,
          themeColor ?? 0xf97316,
          scale,
        );
      });
      return;
    }

    if (weapon === 'rapid') {
      const jitter = (Math.random() - 0.5) * 0.04;
      const spd = lv === 1 ? 640 : lv === 2 ? 700 : 760;
      if (lv === 1) {
        this.createPlayerBullet(
          x,
          y,
          angleRad + jitter,
          spd,
          `proj_rapid${suffix}`,
          1,
          false,
          false,
          themeColor ?? 0x22d3ee,
        );
      } else if (lv === 2) {
        [-4.5, 4.5].forEach((side) => {
          this.createPlayerBullet(
            x + perpX * side,
            y + perpY * side,
            angleRad + jitter,
            spd,
            `proj_rapid${suffix}`,
            1,
            false,
            false,
            themeColor ?? 0x22d3ee,
            1.08,
          );
        });
      } else {
        this.createPlayerBullet(
          x,
          y,
          angleRad,
          spd + 60,
          `proj_rapid${suffix}`,
          1.5,
          true,
          false,
          themeColor ?? 0x22d3ee,
          1.2,
        );
        [-6, 6].forEach((side) => {
          this.createPlayerBullet(
            x + perpX * side,
            y + perpY * side,
            angleRad + (side < 0 ? -0.04 : 0.04),
            spd,
            `proj_rapid${suffix}`,
            1,
            false,
            false,
            themeColor ?? 0x22d3ee,
            1.08,
          );
        });
      }
      return;
    }

    if (weapon === 'laser') {
      const spd = lv === 1 ? 820 : lv === 2 ? 900 : 980;
      const dmg = lv === 1 ? 2 : lv === 2 ? 3.5 : 5;
      const scale = lv === 1 ? 1 : lv === 2 ? 1.3 : 1.55;
      this.createPlayerBullet(
        x,
        y,
        angleRad,
        spd,
        `proj_laser${suffix}`,
        dmg,
        true,
        false,
        themeColor ?? 0xe879f9,
        scale,
      );
      if (lv === 3) {
        [-9, 9].forEach((side) => {
          this.createPlayerBullet(
            x + perpX * side,
            y + perpY * side,
            angleRad,
            spd - 40,
            `proj_laser${suffix}`,
            2,
            true,
            false,
            themeColor ?? 0xe879f9,
            0.9,
          );
        });
      }
      return;
    }

    if (weapon === 'homing') {
      const spd = lv === 1 ? 410 : lv === 2 ? 450 : 490;
      const dmg = lv === 3 ? 2.5 : 2;
      const angles = lv === 1 ? [0] : lv === 2 ? [-0.22, 0.22] : [-0.34, 0, 0.34];
      angles.forEach((off) => {
        this.createPlayerBullet(
          x,
          y,
          angleRad + off,
          spd,
          `proj_homing${suffix}`,
          dmg,
          false,
          true,
          themeColor ?? 0xa3e635,
          lv === 3 ? 1.15 : 1,
        );
      });
      return;
    }

    // Default pulse (supports Lv1-Lv3 too!)
    const spd = lv === 1 ? 560 : lv === 2 ? 620 : 680;
    if (lv === 1) {
      this.createPlayerBullet(x, y, angleRad, spd, `proj_pulse${suffix}`, 1, false, false, themeColor ?? 0x38bdf8);
    } else if (lv === 2) {
      [-4.5, 4.5].forEach((side) => {
        this.createPlayerBullet(
          x + perpX * side,
          y + perpY * side,
          angleRad,
          spd,
          `proj_pulse${suffix}`,
          1,
          false,
          false,
          themeColor ?? 0x38bdf8,
          1.08,
        );
      });
    } else {
      this.createPlayerBullet(x, y, angleRad, spd + 40, `proj_pulse${suffix}`, 1.5, false, false, themeColor ?? 0x38bdf8, 1.25);
      [-0.1, 0.1].forEach((off) => {
        this.createPlayerBullet(
          x,
          y,
          angleRad + off,
          spd,
          `proj_pulse${suffix}`,
          1,
          false,
          false,
          themeColor ?? 0x38bdf8,
          1.08,
        );
      });
    }
  }

  public spawnPlayerBomb(x: number, y: number, facing: 1 | -1, aimAngleDeg = 0): Phaser.Physics.Arcade.Sprite {
    const bomb = this.playerBombs.create(x, y, 'proj_bomb') as Phaser.Physics.Arcade.Sprite;
    bomb.setDepth(20);
    const body = bomb.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(true);
    body.setGravityY(620);
    body.setSize(16, 16, true);
    const aimRad = Phaser.Math.DegToRad(aimAngleDeg);
    const vx = Math.abs(Math.cos(aimRad)) > 0.2 ? Math.sign(Math.cos(aimRad)) * 270 : facing * 270;
    const vy = Math.sin(aimRad) < -0.4 ? -330 : -240;
    body.setVelocity(vx, vy);
    bomb.setData('born', this.scene.time.now);
    bomb.setData('fuseMs', 1050);
    return bomb;
  }

  public spawnBombBlastVisual(x: number, y: number, radius = 195): void {
    const flash = this.scene.add.circle(x, y, 26, 0xffffff, 0.95).setDepth(28);
    this.scene.tweens.add({
      targets: flash,
      scale: radius / 26,
      alpha: 0,
      duration: 240,
      ease: 'Cubic.easeOut',
      onComplete: () => flash.destroy(),
    });

    const ring = this.scene.add
      .circle(x, y, 22, 0xf97316, 0.32)
      .setStrokeStyle(5, 0xfef08a, 0.95)
      .setDepth(27);
    this.scene.tweens.add({
      targets: ring,
      scale: radius / 22,
      alpha: 0,
      duration: 360,
      ease: 'Quad.easeOut',
      onComplete: () => ring.destroy(),
    });

    for (let i = 0; i < 24; i++) {
      const ang = (Math.PI * 2 * i) / 24 + (Math.random() - 0.5) * 0.25;
      const dist = 48 + Math.random() * (radius - 40);
      const sz = 6 + Math.random() * 6;
      const col = i % 3 === 0 ? 0xfef08a : i % 3 === 1 ? 0xf97316 : 0xef4444;
      const p = this.scene.add.rectangle(x, y, sz, sz, col, 0.95).setDepth(27);
      this.scene.tweens.add({
        targets: p,
        x: x + Math.cos(ang) * dist,
        y: y + Math.sin(ang) * dist,
        angle: (Math.random() - 0.5) * 320,
        alpha: 0,
        scale: 0.25,
        duration: 320 + Math.random() * 180,
        ease: 'Cubic.easeOut',
        onComplete: () => p.destroy(),
      });
    }
  }

  public clearEnemyBulletsInRadius(x: number, y: number, radius: number): void {
    const r2 = radius * radius;
    this.enemyBullets.getChildren().forEach((obj) => {
      const b = obj as Phaser.Physics.Arcade.Sprite;
      if (!b.active) return;
      const dx = b.x - x;
      const dy = b.y - y;
      if (dx * dx + dy * dy <= r2) {
        b.destroy();
      }
    });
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
    scale = 1,
  ): void {
    const bullet = this.playerBullets.create(x, y, texture) as Phaser.Physics.Arcade.Sprite;
    bullet.setDepth(18);
    bullet.setScale(scale);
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
    texture:
      | 'proj_enemy'
      | 'proj_enemy_big'
      | 'proj_acid'
      | 'proj_dragon_flame'
      | 'proj_dragon_fireball'
      | 'proj_boss_bomb'
      | 'proj_sniper' = 'proj_enemy',
    gravityY = 0,
  ): Phaser.Physics.Arcade.Sprite {
    const bullet = this.enemyBullets.create(x, y, texture) as Phaser.Physics.Arcade.Sprite;
    bullet.setDepth(18);
    const body = bullet.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(gravityY !== 0);
    body.setGravityY(gravityY);
    body.setVelocity(vx, vy);
    const size =
      texture === 'proj_boss_bomb'
        ? 14
        : texture === 'proj_dragon_fireball'
          ? 12
          : texture === 'proj_dragon_flame'
            ? 10
            : texture === 'proj_enemy_big'
              ? 10
              : texture === 'proj_sniper'
                ? 8
                : 6;
    body.setSize(size, size, true);
    if (texture === 'proj_dragon_flame' || texture === 'proj_sniper') {
      bullet.setRotation(Math.atan2(vy, vx));
    }
    if (texture === 'proj_boss_bomb') {
      bullet.setData('isBossBomb', true);
    }
    bullet.setData('born', this.scene.time.now);
    return bullet;
  }

  public update(
    dt: number,
    camLeft: number,
    camRight: number,
    targets: Targetable[],
    onBombFuseExpire?: (bomb: Phaser.Physics.Arcade.Sprite) => void,
    camTop = 0,
    camBottom = 450,
  ): void {
    const now = this.scene.time.now;
    const minX = camLeft - 140;
    const maxX = camRight + 160;
    const minY = camTop - 130;
    const maxY = camBottom + 130;

    this.playerBullets.getChildren().forEach((obj) => {
      const b = obj as Phaser.Physics.Arcade.Sprite;
      if (!b.active) return;
      if (b.x < minX || b.x > maxX || b.y < minY || b.y > maxY || now - (b.getData('born') as number) > 2200) {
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

    this.playerBombs.getChildren().forEach((obj) => {
      const bomb = obj as Phaser.Physics.Arcade.Sprite;
      if (!bomb.active) return;
      bomb.rotation += dt * 11;
      const born = (bomb.getData('born') as number) || now;
      const fuseMs = (bomb.getData('fuseMs') as number) || 1050;
      if (now - born >= fuseMs || bomb.y > camBottom + 45) {
        if (onBombFuseExpire) {
          onBombFuseExpire(bomb);
        } else {
          bomb.destroy();
        }
      }
    });

    this.enemyBullets.getChildren().forEach((obj) => {
      const b = obj as Phaser.Physics.Arcade.Sprite;
      if (!b.active) return;
      if (b.getData('isBossBomb')) {
        b.rotation += dt * 8;
        if (b.y >= 394 || now - (b.getData('born') as number) > 2200) {
          // Detonate arcing boss bomb into twin ground shockwave bolts
          const bx = b.x;
          const by = Math.min(392, b.y);
          b.destroy();
          this.spawnHitSparks(bx, by, 0xf97316, 10, true);
          this.spawnEnemyBullet(bx - 6, by - 8, -195, -45, 'proj_enemy');
          this.spawnEnemyBullet(bx + 6, by - 8, 195, -45, 'proj_enemy');
          return;
        }
      }
      if (b.x < minX || b.x > maxX || b.y < minY - 40 || b.y > maxY + 40 || now - (b.getData('born') as number) > 5000) {
        b.destroy();
      }
    });
  }

  public clearAll(): void {
    this.playerBullets.clear(true, true);
    this.playerBombs.clear(true, true);
    this.enemyBullets.clear(true, true);
  }
}
