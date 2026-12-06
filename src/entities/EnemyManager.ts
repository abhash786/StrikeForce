import Phaser from 'phaser';
import { EnemyKind, EnemySpawnDef, PowerUpCode, ScriptedSupplyPodDef } from '../types';
import { ProjectileManager, Targetable } from './ProjectileManager';
import { soundManager } from '../audio/SoundManager';

const POWERUP_ROTATION: PowerUpCode[] = ['S', 'R', 'L', 'H', 'B'];

export class EnemyManager {
  public readonly enemies: Phaser.Physics.Arcade.Group;
  public readonly supplyPods: Phaser.Physics.Arcade.Group;
  public readonly powerups: Phaser.Physics.Arcade.Group;

  private scene: Phaser.Scene;
  private projectiles: ProjectileManager;
  private pendingSpawns: EnemySpawnDef[] = [];
  private pendingPods: ScriptedSupplyPodDef[] = [];
  private sniperLaserGfx: Phaser.GameObjects.Graphics;
  private isVertical = false;
  private stageId = 1;
  private podTimer = 5.5;
  private podCount = 0;

  constructor(scene: Phaser.Scene, projectiles: ProjectileManager) {
    this.scene = scene;
    this.projectiles = projectiles;
    this.enemies = scene.physics.add.group();
    this.supplyPods = scene.physics.add.group();
    this.powerups = scene.physics.add.group();
    this.sniperLaserGfx = scene.add.graphics().setDepth(19);
  }

  public loadStageSpawns(
    spawns: EnemySpawnDef[],
    scriptedPods: ScriptedSupplyPodDef[] = [],
    isVertical = false,
    stageId = 1,
  ): void {
    this.isVertical = isVertical;
    this.stageId = stageId;
    if (isVertical) {
      // Sort descending by y so enemies higher up spawn as player climbs upward
      this.pendingSpawns = spawns.map((s) => ({ ...s })).sort((a, b) => b.y - a.y);
      this.pendingPods = scriptedPods.map((p) => ({ ...p })).sort((a, b) => b.y - a.y);
    } else {
      this.pendingSpawns = spawns.map((s) => ({ ...s })).sort((a, b) => a.x - b.x);
      this.pendingPods = scriptedPods.map((p) => ({ ...p })).sort((a, b) => a.x - b.x);
    }
    this.podTimer = 6.5;
  }

  public spawnAmbushWave(spawns: EnemySpawnDef[]): void {
    spawns.forEach((def) => {
      this.spawnEnemy(def);
    });
  }

  public spawnBossMinion(def: EnemySpawnDef): Phaser.Physics.Arcade.Sprite {
    const sp = this.spawnEnemy(def);
    sp.setData('isBossMinion', true);
    return sp;
  }

  public countBossMinions(): number {
    let count = 0;
    this.enemies.getChildren().forEach((obj) => {
      const e = obj as Phaser.Physics.Arcade.Sprite;
      if (e.active && e.getData('isBossMinion')) count++;
    });
    return count;
  }

  public clearBossMinions(): void {
    const toDestroy: Phaser.Physics.Arcade.Sprite[] = [];
    this.enemies.getChildren().forEach((obj) => {
      const e = obj as Phaser.Physics.Arcade.Sprite;
      if (e.active && e.getData('isBossMinion')) {
        toDestroy.push(e);
      }
    });
    toDestroy.forEach((e) => {
      this.spawnExplosion(e.x, e.y - 20, 10, 0xf97316);
      e.destroy();
    });
  }

  private countActiveRegularEnemies(camLeft: number, camRight: number, camTop: number, camBottom: number): number {
    let count = 0;
    this.enemies.getChildren().forEach((obj) => {
      const e = obj as Phaser.Physics.Arcade.Sprite;
      if (!e.active || e.getData('isBossMinion')) return;
      if (e.x >= camLeft - 120 && e.x <= camRight + 160 && e.y >= camTop - 160 && e.y <= camBottom + 160) {
        count++;
      }
    });
    return count;
  }

  public update(
    dt: number,
    camLeft: number,
    camRight: number,
    playerX: number,
    playerY: number,
    bossActive: boolean,
    camTop = 0,
    camBottom = 450,
  ): void {
    // Keep screen readable: cap concurrent on-screen regular enemies at 5 (smart tactics over enemy spam!)
    const MAX_ONSCREEN = 5;
    let activeOnScreen = this.countActiveRegularEnemies(camLeft, camRight, camTop, camBottom);

    if (this.isVertical) {
      while (this.pendingSpawns.length > 0 && this.pendingSpawns[0].y >= camTop - 160) {
        if (activeOnScreen >= MAX_ONSCREEN) {
          // Drop stale spawn if player already climbed well past it
          if (this.pendingSpawns[0].y > camBottom + 120) {
            this.pendingSpawns.shift();
            continue;
          }
          break;
        }
        const def = this.pendingSpawns.shift()!;
        this.spawnEnemy(def);
        activeOnScreen++;
      }
      while (this.pendingPods.length > 0 && this.pendingPods[0].y >= camTop - 110) {
        const pod = this.pendingPods.shift()!;
        this.spawnSupplyPod(camRight + 24, pod.y, -1, pod.code);
      }
    } else {
      while (this.pendingSpawns.length > 0 && this.pendingSpawns[0].x <= camRight + 140) {
        if (activeOnScreen >= MAX_ONSCREEN) {
          if (this.pendingSpawns[0].x < camLeft - 80) {
            this.pendingSpawns.shift();
            continue;
          }
          break;
        }
        const def = this.pendingSpawns.shift()!;
        this.spawnEnemy(def);
        activeOnScreen++;
      }
      while (this.pendingPods.length > 0 && this.pendingPods[0].x <= camRight + 40) {
        const pod = this.pendingPods.shift()!;
        this.spawnSupplyPod(camRight + 24, pod.y, -1, pod.code);
      }
    }

    this.podTimer -= dt;
    if (this.podTimer <= 0) {
      this.podTimer = bossActive ? 13.0 : 10.5;
      const fromLeft = this.podCount % 2 === 1;
      const spawnX = fromLeft ? camLeft - 24 : camRight + 24;
      const spawnY = this.isVertical ? camTop + 88 + (this.podCount % 3) * 44 : 92 + (this.podCount % 3) * 28;
      this.spawnSupplyPod(spawnX, spawnY, fromLeft ? 1 : -1, POWERUP_ROTATION[this.podCount % POWERUP_ROTATION.length]);
      this.podCount++;
    }

    const now = this.scene.time.now;
    this.sniperLaserGfx.clear();

    // Difficulty tier (0..1 across 25 stages) scales smart tactics & projectile velocity, never enemy spam
    const tier = Phaser.Math.Clamp((this.stageId - 1) / 24, 0, 1);
    const bulletSpeedMult = 1 + tier * 0.28;
    const cooldownMult = 1 - tier * 0.22;

    this.supplyPods.getChildren().forEach((obj) => {
      const pod = obj as Phaser.Physics.Arcade.Sprite;
      if (!pod.active) return;
      const baseY = pod.getData('baseY') as number;
      const dir = pod.getData('dir') as number;
      pod.y = baseY + Math.sin(now * 0.005 + pod.x * 0.02) * 14;
      if ((dir > 0 && pod.x > camRight + 100) || (dir < 0 && pod.x < camLeft - 100)) {
        pod.destroy();
      }
    });

    this.enemies.getChildren().forEach((obj) => {
      const e = obj as Phaser.Physics.Arcade.Sprite;
      if (!e.active) return;
      if (this.isVertical) {
        if (e.y > camBottom + 280 || e.x < camLeft - 240 || e.x > camRight + 240) {
          e.destroy();
          return;
        }
      } else if (e.x < camLeft - 220 || e.y > 510) {
        e.destroy();
        return;
      }

      const kind = e.getData('kind') as EnemyKind;
      const body = e.body as Phaser.Physics.Arcade.Body;
      const dx = playerX - e.x;
      const dy = playerY - 26 - (e.y - 24);
      const dist = Math.hypot(dx, dy);

      const flashUntil = (e.getData('flashUntil') as number) || 0;
      if (flashUntil > 0 && now >= flashUntil) {
        e.setData('flashUntil', 0);
        e.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
      }

      if (kind === 'sniper') {
        // High-ground tactical sniper with visible red laser sightline telegraph!
        e.setFlipX(dx < 0);
        const aimState = (e.getData('sniperState') as string) || 'idle';
        const stateUntil = (e.getData('sniperUntil') as number) || 0;
        const muzzleX = e.x + (dx >= 0 ? 22 : -22);
        const muzzleY = e.y - 26;

        if (aimState === 'idle') {
          if (now >= stateUntil && dist < 560 && dist > 60) {
            e.setData('sniperState', 'aiming');
            e.setData('sniperUntil', now + Math.round(780 - tier * 180));
            e.setData('sniperTargetX', playerX);
            e.setData('sniperTargetY', playerY - 26);
          }
        } else if (aimState === 'aiming') {
          // Smoothly track player with thin red laser sight
          const tx = Phaser.Math.Linear((e.getData('sniperTargetX') as number) ?? playerX, playerX, Math.min(1, dt * 8));
          const ty = Phaser.Math.Linear(
            (e.getData('sniperTargetY') as number) ?? playerY - 26,
            playerY - 26,
            Math.min(1, dt * 8),
          );
          e.setData('sniperTargetX', tx);
          e.setData('sniperTargetY', ty);
          this.sniperLaserGfx.lineStyle(1.5, 0xef4444, 0.55);
          this.sniperLaserGfx.beginPath();
          this.sniperLaserGfx.moveTo(muzzleX, muzzleY);
          this.sniperLaserGfx.lineTo(tx, ty);
          this.sniperLaserGfx.strokePath();

          if (now >= stateUntil) {
            e.setData('sniperState', 'locked');
            e.setData('sniperUntil', now + 220);
            soundManager.sniperLock();
          }
        } else if (aimState === 'locked') {
          // Locked sightline flashes bright white/red right before firing
          const tx = (e.getData('sniperTargetX') as number) ?? playerX;
          const ty = (e.getData('sniperTargetY') as number) ?? playerY - 26;
          const blink = Math.floor(now / 45) % 2 === 0;
          this.sniperLaserGfx.lineStyle(2.5, blink ? 0xfef08a : 0xef4444, 0.92);
          this.sniperLaserGfx.beginPath();
          this.sniperLaserGfx.moveTo(muzzleX, muzzleY);
          this.sniperLaserGfx.lineTo(tx, ty);
          this.sniperLaserGfx.strokePath();

          if (now >= stateUntil) {
            const ang = Math.atan2(ty - muzzleY, tx - muzzleX);
            const spd = Math.round(435 * bulletSpeedMult);
            const bolt = this.projectiles.spawnEnemyBullet(
              muzzleX,
              muzzleY,
              Math.cos(ang) * spd,
              Math.sin(ang) * spd,
              'proj_sniper',
            );
            bolt.setRotation(ang);
            soundManager.sniperShot();
            e.setData('sniperState', 'idle');
            e.setData('sniperUntil', now + Math.round(1750 * cooldownMult));
          }
        }
      } else if (kind === 'trooper' || kind === 'shield_trooper') {
        const minX = e.getData('minX') as number;
        const maxX = e.getData('maxX') as number;
        let dir = e.getData('dir') as number;
        if (e.x <= minX) dir = 1;
        else if (e.x >= maxX) dir = -1;
        e.setData('dir', dir);
        // Smart spacing: shield troopers advance steadily toward player within patrol bounds
        if (kind === 'shield_trooper' && Math.abs(dx) < 320 && Math.abs(dx) > 90) {
          const toward = Math.sign(dx);
          if ((toward < 0 && e.x > minX) || (toward > 0 && e.x < maxX)) {
            dir = toward;
          }
        }
        body.setVelocityX(dir * (kind === 'shield_trooper' ? 52 : 74));
        e.setFlipX(dx < 0);

        const nextShot = (e.getData('nextShot') as number) || 0;
        if (now >= nextShot && dist < 460) {
          e.setData('nextShot', now + Math.round((kind === 'shield_trooper' ? 1850 : 1600) * cooldownMult));
          // Shield troopers briefly lower their shield for 450ms when firing!
          if (kind === 'shield_trooper') {
            e.setData('shieldDownUntil', now + 450);
          }
          const aimX = dx >= 0 ? 1 : -1;
          const spd = Math.round(230 * bulletSpeedMult);
          this.projectiles.spawnEnemyBullet(e.x + aimX * 18, e.y - 34, aimX * spd, 0, 'proj_enemy');
          // Higher stages: troopers fire a disciplined 2-round burst
          if (kind === 'trooper' && this.stageId >= 5) {
            this.scene.time.delayedCall(150, () => {
              if (!e.active || !this.scene.sys.isActive()) return;
              this.projectiles.spawnEnemyBullet(e.x + aimX * 18, e.y - 34, aimX * spd, 0, 'proj_enemy');
            });
          }
        }
      } else if (kind === 'turret') {
        e.setFlipX(dx < 0);
        const nextShot = (e.getData('nextShot') as number) || 0;
        if (now >= nextShot && dist < 480) {
          e.setData('nextShot', now + Math.round(1650 * cooldownMult));
          const ang = Math.atan2(playerY - 26 - (e.y - 20), dx);
          const spd = Math.round(250 * bulletSpeedMult);
          const muzzleX = e.x + Math.sign(dx || -1) * 16;
          this.projectiles.spawnEnemyBullet(muzzleX, e.y - 20, Math.cos(ang) * spd, Math.sin(ang) * spd, 'proj_enemy');
          // Smarter turrets on Stage 4+ fire tighter 2-shot bursts, Stage 10+ fire 3-shot angled fan
          if (this.stageId >= 10) {
            [-0.14, 0.14].forEach((off) => {
              this.projectiles.spawnEnemyBullet(
                muzzleX,
                e.y - 20,
                Math.cos(ang + off) * spd,
                Math.sin(ang + off) * spd,
                'proj_enemy',
              );
            });
          } else if (this.stageId >= 4) {
            this.scene.time.delayedCall(140, () => {
              if (!e.active || !this.scene.sys.isActive()) return;
              this.projectiles.spawnEnemyBullet(muzzleX, e.y - 20, Math.cos(ang) * spd, Math.sin(ang) * spd, 'proj_enemy');
            });
          }
        }
      } else if (kind === 'mini_tank') {
        const minX = e.getData('minX') as number;
        const maxX = e.getData('maxX') as number;
        let dir = e.getData('dir') as number;
        if (e.x <= minX) dir = 1;
        else if (e.x >= maxX) dir = -1;
        e.setData('dir', dir);
        body.setVelocityX(dir * 54);
        e.setFlipX(dx > 0);

        const nextShot = (e.getData('nextShot') as number) || 0;
        if (now >= nextShot && dist < 500) {
          e.setData('nextShot', now + Math.round(1750 * cooldownMult));
          const aimX = dx >= 0 ? 1 : -1;
          const spd = Math.round(265 * bulletSpeedMult);
          this.projectiles.spawnEnemyBullet(e.x + aimX * 24, e.y - 28, aimX * spd, -10, 'proj_enemy_big');
          this.projectiles.spawnEnemyBullet(e.x + aimX * 22, e.y - 32, aimX * 165, -185, 'proj_enemy', 360);
        }
      } else if (kind === 'drone') {
        const baseY = e.getData('baseY') as number;
        e.y = baseY + Math.sin(now * 0.004 + e.x * 0.015) * 22;
        if (this.isVertical) {
          const minX = e.getData('minX') as number;
          const maxX = e.getData('maxX') as number;
          let dir = e.getData('dir') as number;
          if (e.x <= minX) dir = 1;
          else if (e.x >= maxX) dir = -1;
          e.setData('dir', dir);
          body.setVelocityX(dir * 85);
          e.setFlipX(dir < 0);
        } else {
          body.setVelocityX(-85);
          e.setFlipX(true);
        }
        const nextShot = (e.getData('nextShot') as number) || 0;
        if (now >= nextShot && dist < 440) {
          e.setData('nextShot', now + Math.round(1700 * cooldownMult));
          if (this.stageId >= 6) {
            const ang = Math.atan2(playerY - 24 - (e.y + 12), dx);
            this.projectiles.spawnEnemyBullet(
              e.x,
              e.y + 12,
              Math.cos(ang) * 235 * bulletSpeedMult,
              Math.sin(ang) * 235 * bulletSpeedMult,
              'proj_enemy',
            );
          } else {
            this.projectiles.spawnEnemyBullet(e.x, e.y + 12, dx < 0 ? -90 : 90, 195, 'proj_enemy');
          }
        }
      } else if (kind === 'jetpack') {
        const baseY = e.getData('baseY') as number;
        e.y = baseY + Math.sin(now * 0.005 + e.x * 0.02) * 28;
        const targetVx = Math.abs(dx) > 130 ? Math.sign(dx) * 95 : 0;
        body.setVelocityX(targetVx);
        e.setFlipX(dx < 0);
        const nextShot = (e.getData('nextShot') as number) || 0;
        if (now >= nextShot && dist < 460) {
          e.setData('nextShot', now + Math.round(1500 * cooldownMult));
          const ang = Math.atan2(playerY - 26 - e.y, dx);
          const spd = Math.round(245 * bulletSpeedMult);
          if (this.stageId >= 7) {
            [-0.14, 0.14].forEach((off) => {
              this.projectiles.spawnEnemyBullet(e.x, e.y, Math.cos(ang + off) * spd, Math.sin(ang + off) * spd, 'proj_enemy');
            });
          } else {
            this.projectiles.spawnEnemyBullet(e.x, e.y, Math.cos(ang) * spd, Math.sin(ang) * spd, 'proj_enemy');
          }
        }
      } else if (kind === 'acid_mutant') {
        const minX = e.getData('minX') as number;
        const maxX = e.getData('maxX') as number;
        let dir = e.getData('dir') as number;
        if (e.x <= minX) dir = 1;
        else if (e.x >= maxX) dir = -1;
        e.setData('dir', dir);
        if (body.blocked.down) {
          body.setVelocityX(dir * 74);
        }
        e.setFlipX(dx < 0);
        const nextShot = (e.getData('nextShot') as number) || 0;
        if (now >= nextShot && dist < 430) {
          e.setData('nextShot', now + Math.round(1900 * cooldownMult));
          if (body.blocked.down) body.setVelocityY(-240);
          this.projectiles.spawnEnemyBullet(
            e.x,
            e.y - 28,
            Math.sign(dx || -1) * 175,
            -230,
            'proj_acid',
            520,
          );
        }
      } else if (kind === 'elite_mech') {
        const minX = e.getData('minX') as number;
        const maxX = e.getData('maxX') as number;
        let dir = e.getData('dir') as number;
        if (e.x <= minX) dir = 1;
        else if (e.x >= maxX) dir = -1;
        e.setData('dir', dir);
        body.setVelocityX(dir * 45);
        e.setFlipX(dx < 0);
        const nextShot = (e.getData('nextShot') as number) || 0;
        if (now >= nextShot && dist < 480) {
          e.setData('nextShot', now + Math.round(1750 * cooldownMult));
          const aimX = dx >= 0 ? 1 : -1;
          const spd = Math.round(250 * bulletSpeedMult);
          this.projectiles.spawnEnemyBullet(e.x + aimX * 22, e.y - 46, aimX * spd, -35, 'proj_enemy_big');
          this.projectiles.spawnEnemyBullet(e.x + aimX * 22, e.y - 46, aimX * spd, 35, 'proj_enemy_big');
        }
      } else if (kind === 'bio_pod') {
        const pulse = 0.22 + Math.sin(now * 0.008) * 0.012;
        e.setScale(pulse);
        const nextShot = (e.getData('nextShot') as number) || 0;
        if (now >= nextShot && dist < 430) {
          e.setData('nextShot', now + Math.round(2150 * cooldownMult));
          this.projectiles.spawnEnemyBullet(e.x, e.y - 26, -120, -210, 'proj_acid', 460);
          this.projectiles.spawnEnemyBullet(e.x, e.y - 26, 120, -210, 'proj_acid', 460);
        }
      }
    });

    this.powerups.getChildren().forEach((obj) => {
      const pu = obj as Phaser.Physics.Arcade.Sprite;
      if (!pu.active) return;
      if (pu.x < camLeft - 140 || pu.y > camBottom + 120) {
        pu.destroy();
      }
    });
  }

  private spawnEnemy(def: EnemySpawnDef): Phaser.Physics.Arcade.Sprite {
    const texMap: Record<EnemyKind, string> = {
      trooper: 'enemy_trooper',
      turret: 'enemy_turret',
      drone: 'enemy_drone',
      shield_trooper: 'enemy_shield_trooper',
      jetpack: 'enemy_jetpack',
      acid_mutant: 'enemy_acid_mutant',
      elite_mech: 'enemy_elite_mech',
      bio_pod: 'enemy_bio_pod',
      mini_tank: 'enemy_mini_tank',
      sniper: 'enemy_sniper',
    };
    const scaleMap: Record<EnemyKind, number> = {
      trooper: 0.235,
      turret: 0.22,
      drone: 0.2,
      shield_trooper: 0.235,
      jetpack: 0.23,
      acid_mutant: 0.23,
      elite_mech: 0.34,
      bio_pod: 0.22,
      mini_tank: 0.25,
      sniper: 0.245,
    };
    const hpMap: Record<EnemyKind, number> = {
      trooper: 2,
      turret: 4,
      drone: 2,
      shield_trooper: 5,
      jetpack: 3,
      acid_mutant: 3,
      elite_mech: 10,
      bio_pod: 6,
      mini_tank: 8,
      sniper: 3,
    };

    const flying = def.kind === 'drone' || def.kind === 'jetpack';
    const stationary = def.kind === 'turret' || def.kind === 'bio_pod' || def.kind === 'sniper';
    const scale = scaleMap[def.kind];

    const e = this.enemies.create(def.x, def.y, texMap[def.kind]) as Phaser.Physics.Arcade.Sprite;
    e.setOrigin(0.5, flying ? 0.5 : 1);
    e.setScale(scale);
    e.setDepth(14);

    const body = e.body as Phaser.Physics.Arcade.Body;
    if (flying || stationary) {
      body.setAllowGravity(false);
    }
    if (stationary) {
      body.setImmovable(true);
    }

    if (def.kind === 'trooper') {
      e.play('trooper_sprint');
      const srcW = 26 / scale;
      const srcH = 50 / scale;
      body.setSize(srcW, srcH, false);
      body.setOffset((512 - srcW) * 0.5, 506 - srcH);
    } else if (def.kind === 'shield_trooper') {
      const srcW = 30 / scale;
      const srcH = 50 / scale;
      body.setSize(srcW, srcH, false);
      body.setOffset((256 - srcW) * 0.5, 250 - srcH);
    } else if (def.kind === 'sniper') {
      const srcW = 30 / scale;
      const srcH = 42 / scale;
      body.setSize(srcW, srcH, false);
      body.setOffset((256 - srcW) * 0.5, 250 - srcH);
    } else if (def.kind === 'turret') {
      const srcW = 36 / scale;
      const srcH = 32 / scale;
      body.setSize(srcW, srcH, false);
      body.setOffset((256 - srcW) * 0.5, 250 - srcH);
    } else if (def.kind === 'mini_tank') {
      const srcW = 54 / scale;
      const srcH = 38 / scale;
      body.setSize(srcW, srcH, false);
      body.setOffset((256 - srcW) * 0.5, 250 - srcH);
    } else if (def.kind === 'drone') {
      const srcW = 38 / scale;
      const srcH = 24 / scale;
      body.setSize(srcW, srcH, false);
      body.setOffset((256 - srcW) * 0.5, 160 - srcH * 0.5);
    } else if (def.kind === 'jetpack') {
      const srcW = 28 / scale;
      const srcH = 44 / scale;
      body.setSize(srcW, srcH, false);
      body.setOffset((256 - srcW) * 0.5, (256 - srcH) * 0.5);
    } else if (def.kind === 'acid_mutant') {
      const srcW = 30 / scale;
      const srcH = 48 / scale;
      body.setSize(srcW, srcH, false);
      body.setOffset((256 - srcW) * 0.5, 250 - srcH);
    } else if (def.kind === 'elite_mech') {
      const srcW = 42 / scale;
      const srcH = 68 / scale;
      body.setSize(srcW, srcH, false);
      body.setOffset((256 - srcW) * 0.5, 250 - srcH);
    } else if (def.kind === 'bio_pod') {
      const srcW = 28 / scale;
      const srcH = 48 / scale;
      body.setSize(srcW, srcH, false);
      body.setOffset((256 - srcW) * 0.5, 250 - srcH);
    }

    const scoreMap: Record<EnemyKind, number> = {
      trooper: 100,
      drone: 200,
      turret: 250,
      shield_trooper: 300,
      sniper: 350,
      jetpack: 250,
      acid_mutant: 300,
      bio_pod: 350,
      mini_tank: 450,
      elite_mech: 500,
    };

    e.setData('kind', def.kind);
    e.setData('hp', hpMap[def.kind]);
    e.setData('maxHp', hpMap[def.kind]);
    e.setData('score', scoreMap[def.kind]);
    e.setData('minX', def.x - (def.patrolWidth ?? 80) * 0.5);
    e.setData('maxX', def.x + (def.patrolWidth ?? 80) * 0.5);
    e.setData('dir', -1);
    e.setData('baseY', def.y);
    e.setData('nextShot', this.scene.time.now + 700 + Math.random() * 600);
    e.setData('sniperState', 'idle');
    e.setData('sniperUntil', this.scene.time.now + 550);
    e.setData('dropsPowerup', def.kind === 'elite_mech' || def.kind === 'bio_pod' || def.kind === 'mini_tank');
    return e;
  }

  private spawnSupplyPod(x: number, y: number, dir: number, code: PowerUpCode): void {
    const scale = 0.2;
    const pod = this.supplyPods.create(x, y, 'supply_pod') as Phaser.Physics.Arcade.Sprite;
    pod.setScale(scale);
    pod.setFlipX(dir < 0);
    pod.setDepth(15);
    const body = pod.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setVelocityX(dir * 135);
    body.setSize(42 / scale, 22 / scale, true);
    pod.setData('baseY', y);
    pod.setData('dir', dir);
    pod.setData('code', code);
  }

  public spawnPowerUp(x: number, y: number, code?: PowerUpCode): void {
    const chosen = code ?? POWERUP_ROTATION[Math.floor(Math.random() * POWERUP_ROTATION.length)];
    const pu = this.powerups.create(x, y, `powerup_${chosen}`) as Phaser.Physics.Arcade.Sprite;
    pu.setDepth(16);
    const body = pu.body as Phaser.Physics.Arcade.Body;
    body.setBounce(0.45);
    body.setVelocity(0, -210);
    body.setDragX(60);
    body.setSize(26, 26, true);
    pu.setData('code', chosen);
  }

  public damageEnemy(
    enemy: Phaser.Physics.Arcade.Sprite,
    dmg: number,
    hitFromX?: number,
    bypassShield = false,
  ): { killed: boolean; score: number; blocked?: boolean } {
    const kind = enemy.getData('kind') as EnemyKind;
    // Shield Troopers block frontal standard fire unless flanked, pierced, hit while firing, or hit by explosives!
    if (kind === 'shield_trooper' && !bypassShield && hitFromX !== undefined) {
      const shieldDownUntil = (enemy.getData('shieldDownUntil') as number) || 0;
      const facingLeft = enemy.flipX;
      const hitFromFront = facingLeft ? hitFromX < enemy.x + 6 : hitFromX > enemy.x - 6;
      if (hitFromFront && this.scene.time.now >= shieldDownUntil) {
        soundManager.shieldHit();
        enemy.setTint(0x38bdf8).setTintMode(Phaser.TintModes.MULTIPLY);
        enemy.setData('flashUntil', this.scene.time.now + 75);
        return { killed: false, score: 0, blocked: true };
      }
    }

    const hp = ((enemy.getData('hp') as number) || 1) - dmg;
    enemy.setData('hp', hp);
    if (hp <= 0) {
      const score = (enemy.getData('score') as number) || 150;
      const drops = Boolean(enemy.getData('dropsPowerup'));
      const ex = enemy.x;
      const ey = enemy.y - enemy.displayHeight * 0.5;
      enemy.destroy();
      this.spawnExplosion(ex, ey, drops ? 16 : 10, 0xf97316);
      soundManager.explosion(drops);
      if (drops) {
        this.spawnPowerUp(ex, ey);
      }
      return { killed: true, score };
    }
    enemy.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    enemy.setData('flashUntil', this.scene.time.now + 70);
    soundManager.enemyHit();
    return { killed: false, score: 0 };
  }

  public destroySupplyPod(pod: Phaser.Physics.Arcade.Sprite): void {
    const code = (pod.getData('code') as PowerUpCode) || 'S';
    const px = pod.x;
    const py = pod.y;
    pod.destroy();
    this.spawnExplosion(px, py, 12, 0xfacc15);
    soundManager.explosion(false);
    this.spawnPowerUp(px, py, code);
  }

  public spawnExplosion(x: number, y: number, count = 10, color = 0xf97316): void {
    for (let i = 0; i < count; i++) {
      const p = this.scene.add.rectangle(x, y, 6, 6, i % 2 === 0 ? color : 0xfef08a).setDepth(25);
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 70 + Math.random() * 150;
      this.scene.tweens.add({
        targets: p,
        x: x + Math.cos(ang) * spd * 0.35,
        y: y + Math.sin(ang) * spd * 0.35,
        alpha: 0,
        scale: 0.4,
        duration: 280 + Math.random() * 160,
        onComplete: () => p.destroy(),
      });
    }
  }

  public getTargets(): Targetable[] {
    return this.enemies.getChildren() as unknown as Targetable[];
  }

  public clearAll(): void {
    this.pendingSpawns = [];
    this.pendingPods = [];
    this.sniperLaserGfx?.clear();
    this.enemies.clear(true, true);
    this.supplyPods.clear(true, true);
    this.powerups.clear(true, true);
  }
}
