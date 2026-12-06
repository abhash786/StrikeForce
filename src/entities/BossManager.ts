import Phaser from 'phaser';
import { ProjectileManager, Targetable } from './ProjectileManager';
import { soundManager } from '../audio/SoundManager';

interface DragonFloorFire {
  sprite: Phaser.GameObjects.Sprite;
  life: number;
  maxLife: number;
  animTimer: number;
  frame: number;
}

type DragonState =
  | 'hover'
  | 'telegraph_breath'
  | 'breath'
  | 'telegraph_fireball'
  | 'fireball'
  | 'telegraph_swoop'
  | 'swoop';

export class BossManager {
  public readonly hitGroup: Phaser.Physics.Arcade.Group;
  public active = false;
  public defeated = false;
  public stageId = 1;
  public bossName = '';
  public hp = 0;
  public maxHp = 1;
  public phase = 1;

  private scene: Phaser.Scene;
  private projectiles: ProjectileManager;
  private arenaLeft = 0;
  private arenaRight = 0;

  private mainBody: Phaser.Physics.Arcade.Sprite | null = null;
  private subParts: Phaser.Physics.Arcade.Sprite[] = [];
  private telegraphRect: Phaser.GameObjects.Rectangle | null = null;
  private attackTimer = 0;
  private attackStep = 0;
  private elapsed = 0;
  private onDefeatedCallback: (() => void) | null = null;

  // Stage 2 Dragon combat state
  private dragonMouthGlow: Phaser.GameObjects.Rectangle | null = null;
  private dragonSwoopWarning: Phaser.GameObjects.Rectangle | null = null;
  private dragonState: DragonState = 'hover';
  private dragonStateTimer = 0;
  private dragonBreathTick = 0;
  private dragonEmberTick = 0;
  private dragonCycleIdx = 0;
  private dragonFacingLeft = true;
  private dragonSwoopStartX = 0;
  private dragonSwoopStartY = 0;
  private dragonFireballs: Phaser.Physics.Arcade.Sprite[] = [];
  private dragonFloorFires: DragonFloorFire[] = [];

  // Stage 1 Siege Walker state
  private walkerState: 'patrol' | 'telegraph_rail' | 'leap' = 'patrol';
  private walkerStateTimer = 0;
  private walkerDir = -1;
  private walkerLeapStartX = 0;
  private walkerLeapTargetX = 0;
  private walkerCycleIdx = 0;

  constructor(scene: Phaser.Scene, projectiles: ProjectileManager) {
    this.scene = scene;
    this.projectiles = projectiles;
    this.hitGroup = scene.physics.add.group({ allowGravity: false, immovable: true });
  }

  public spawnBoss(
    stageId: number,
    bossName: string,
    arenaLeft: number,
    arenaRight: number,
    onDefeated: () => void,
  ): void {
    this.clearAll();
    this.stageId = stageId;
    this.bossName = bossName;
    this.active = true;
    this.defeated = false;
    this.phase = 1;
    this.elapsed = 0;
    this.attackTimer = stageId === 1 ? 0.85 : stageId === 2 ? 0.75 : 1.1;
    this.attackStep = 0;
    this.arenaLeft = arenaLeft;
    this.arenaRight = arenaRight;
    this.onDefeatedCallback = onDefeated;

    const baseHp = 52 + stageId * 18;
    const hpScale = stageId === 1 ? 98 : stageId === 2 ? 118 : baseHp;
    this.maxHp = hpScale;
    this.hp = hpScale;

    this.telegraphRect = this.scene.add
      .rectangle(arenaLeft + 340, 340, 680, 12, 0xef4444, 0)
      .setDepth(21)
      .setVisible(false);

    if (stageId === 1) {
      // STRIDER-01 SIEGE WALKER — Mobile Quadruped Assault Mech
      this.walkerState = 'patrol';
      this.walkerStateTimer = 0;
      this.walkerDir = -1;
      this.walkerCycleIdx = 0;
      this.mainBody = this.addPart(arenaRight - 140, 314, 'boss_1_body', hpScale, true, 0.35, 360, 380);
    } else if (stageId === 2) {
      // PYRODRAKE MK-IX — Animated Thermal Forge Drone
      const spawnX = arenaRight - 145;
      const spawnY = 216;
      this.dragonState = 'hover';
      this.dragonStateTimer = 0;
      this.dragonCycleIdx = 0;
      this.dragonFacingLeft = true;
      this.attackTimer = 0.75;

      this.mainBody = this.addPart(spawnX, spawnY, 'boss_2_dragon', hpScale, true, 0.42, 260, 180);
      this.mainBody.play('dragon_flap');
      this.dragonMouthGlow = this.scene.add.rectangle(spawnX - 58, spawnY - 12, 14, 14, 0xfef08a, 0).setDepth(16);

      this.dragonSwoopWarning = this.scene.add
        .rectangle((arenaLeft + arenaRight) * 0.5, 326, arenaRight - arenaLeft - 80, 20, 0xf97316, 0.25)
        .setStrokeStyle(2, 0xfef08a, 0.65)
        .setDepth(11)
        .setVisible(false);
    } else if (stageId === 3) {
      // GLACIALIS MK-III — Cryo-Carrier Gunship
      this.mainBody = this.addPart(arenaLeft + 360, 128, 'boss_3_body', hpScale, true, 0.42, 300, 130);
    } else if (stageId === 4) {
      // APEX-4 RAIL SENTINEL
      this.mainBody = this.addPart(arenaRight - 135, 308, 'boss_4_body', hpScale, true, 0.42, 160, 270);
    } else if (stageId === 5) {
      // VOLTAIC CORE SENTINEL + 3 orbiting electromagnetic capacitor shields
      this.mainBody = this.addPart(arenaLeft + 360, 206, 'boss_5_body', hpScale, true, 0.32, 270, 270);
      for (let i = 0; i < 3; i++) {
        const shield = this.addPart(arenaLeft + 360, 206, 'boss_5_shield', 18, true, 0.23, 145, 200);
        shield.setData('orbitIdx', i);
        shield.setData('isShield', true);
      }
    } else if (stageId === 6) {
      // AEGIS-9 INTERCEPTOR
      this.mainBody = this.addPart(arenaRight - 150, 144, 'boss_6_body', hpScale, true, 0.46, 310, 130);
    } else if (stageId === 7) {
      // CHRONO-7 QUANTUM ARBITER — Hovering Phase-Shift Sentinel Drone
      this.mainBody = this.addPart(arenaRight - 145, 224, 'boss_7_body', hpScale, true, 0.38, 330, 220);
    } else {
      // Stage 8: OMEGA-9 COMMAND TITAN (Phase 1 -> Phase 2 Singularity Core)
      this.mainBody = this.addPart(arenaRight - 130, 314, 'boss_8_titan', hpScale, true, 0.42, 180, 330);
    }
  }

  private addPart(
    x: number,
    y: number,
    texture: string,
    partHp: number,
    damageable: boolean,
    scale = 1,
    bodyW?: number,
    bodyH?: number,
  ): Phaser.Physics.Arcade.Sprite {
    const sp = this.hitGroup.create(x, y, texture) as Phaser.Physics.Arcade.Sprite;
    sp.setScale(scale);
    sp.setDepth(14);
    const body = sp.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setImmovable(true);
    if (bodyW && bodyH) {
      body.setSize(bodyW, bodyH, true);
    }
    sp.setData('partHp', partHp);
    sp.setData('damageable', damageable);
    sp.setData('flashUntil', 0);
    if (damageable) {
      this.subParts.push(sp);
    }
    return sp;
  }

  public update(dt: number, playerX: number, playerY: number): void {
    if (this.stageId === 2 && !this.defeated) {
      this.updateDragonFloorFires(dt);
    }

    if (!this.active || !this.mainBody) return;
    if (this.defeated) return;

    this.elapsed += dt;
    this.attackTimer -= dt;
    const now = this.scene.time.now;

    this.hitGroup.getChildren().forEach((obj) => {
      const sp = obj as Phaser.Physics.Arcade.Sprite;
      const fu = (sp.getData('flashUntil') as number) || 0;
      if (fu > 0 && now >= fu) {
        sp.setData('flashUntil', 0);
        sp.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
      }
    });

    const centerX = (this.arenaLeft + this.arenaRight) * 0.5;

    switch (this.stageId) {
      case 1:
        this.updateBoss1(dt, centerX, playerX, playerY);
        break;
      case 2:
        this.updateBoss2(dt, centerX, playerX, playerY);
        break;
      case 3:
        this.updateBoss3(dt, centerX);
        break;
      case 4:
        this.updateBoss4(dt, centerX, playerX, playerY);
        break;
      case 5:
        this.updateBoss5(dt, centerX);
        break;
      case 6:
        this.updateBoss6(dt, centerX);
        break;
      case 7:
        this.updateBoss7(dt, centerX, playerX, playerY);
        break;
      case 8:
        this.updateBoss8(dt, centerX, playerX, playerY);
        break;
    }
  }

  private updateBoss1(dt: number, centerX: number, playerX: number, playerY: number): void {
    const boss = this.mainBody!;
    if (this.hp <= this.maxHp * 0.5 && this.phase === 1) {
      this.phase = 2;
      soundManager.bossWarning();
      this.spawnBossBurst(boss.x, boss.y, 14);
    }

    const enraged = this.phase === 2;
    const minX = this.arenaLeft + 135;
    const maxX = this.arenaRight - 115;

    if (this.walkerState === 'patrol') {
      const speed = enraged ? 156 : 108;
      boss.x += this.walkerDir * speed * dt;
      if (boss.x <= minX) {
        boss.x = minX;
        this.walkerDir = 1;
      } else if (boss.x >= maxX) {
        boss.x = maxX;
        this.walkerDir = -1;
      }
      boss.y = 314 - Math.abs(Math.sin(this.elapsed * (enraged ? 10 : 7))) * 5;
      boss.setFlipX(playerX > boss.x);
      boss.setRotation(0);

      if (this.attackTimer <= 0) {
        const mode = this.walkerCycleIdx % 3;
        this.walkerCycleIdx++;
        if (mode === 0) {
          // Telegraphed Rail-Burst
          this.walkerState = 'telegraph_rail';
          this.walkerStateTimer = enraged ? 0.36 : 0.48;
          if (this.telegraphRect) {
            this.telegraphRect
              .setPosition(centerX, boss.y - 34)
              .setSize(680, 10)
              .setFillStyle(0x22d3ee, 0.38)
              .setVisible(true);
          }
        } else if (mode === 1) {
          // Hydraulic Siege Leap across arena with shockwave on landing
          this.walkerState = 'leap';
          this.walkerStateTimer = enraged ? 0.62 : 0.8;
          this.walkerLeapStartX = boss.x;
          this.walkerLeapTargetX = boss.x > centerX ? minX + 35 : maxX - 35;
          soundManager.jump();
        } else {
          // Arc Mortar Salvo (+ aimed suppressive shot in Phase 2)
          const dir = playerX < boss.x ? -1 : 1;
          const count = enraged ? 5 : 4;
          for (let i = 0; i < count; i++) {
            this.projectiles.spawnEnemyBullet(
              boss.x + dir * 24,
              boss.y - 52,
              dir * (105 + i * 68),
              -265 - (i % 2) * 45,
              'proj_enemy_big',
              420,
            );
          }
          if (enraged) {
            const aim = Math.atan2(playerY - 26 - (boss.y - 34), playerX - boss.x);
            this.projectiles.spawnEnemyBullet(
              boss.x + dir * 36,
              boss.y - 34,
              Math.cos(aim) * 290,
              Math.sin(aim) * 290,
              'proj_enemy',
            );
          }
          soundManager.explosion(false);
          this.attackTimer = enraged ? 0.82 : 1.2;
        }
      }
    } else if (this.walkerState === 'telegraph_rail') {
      boss.setFlipX(playerX > boss.x);
      boss.y = 320;
      if (this.telegraphRect) {
        const flash = Math.floor(this.scene.time.now / 60) % 2 === 0;
        this.telegraphRect.setAlpha(flash ? 0.45 : 0.16);
      }
      this.walkerStateTimer -= dt;
      if (this.walkerStateTimer <= 0) {
        if (this.telegraphRect) this.telegraphRect.setVisible(false);
        const dir = playerX < boss.x ? -1 : 1;
        const aim = Math.atan2(playerY - 28 - (boss.y - 34), playerX - boss.x);
        const spread = enraged ? [-0.28, -0.14, 0, 0.14, 0.28] : [-0.16, 0, 0.16];
        const railSpd = enraged ? 360 : 330;
        spread.forEach((off) => {
          this.projectiles.spawnEnemyBullet(
            boss.x + dir * 42,
            boss.y - 34,
            Math.cos(aim + off) * railSpd,
            Math.sin(aim + off) * railSpd,
            'proj_enemy_big',
          );
        });
        soundManager.shoot('laser');
        this.walkerState = 'patrol';
        this.attackTimer = enraged ? 0.78 : 1.15;
      }
    } else if (this.walkerState === 'leap') {
      const total = enraged ? 0.62 : 0.8;
      const t = Phaser.Math.Clamp(1 - this.walkerStateTimer / total, 0, 1);
      boss.x = Phaser.Math.Linear(this.walkerLeapStartX, this.walkerLeapTargetX, t);
      boss.y = 314 - Math.sin(t * Math.PI) * 145;
      boss.setFlipX(this.walkerLeapTargetX > this.walkerLeapStartX);
      boss.setRotation(Math.sin(t * Math.PI) * (this.walkerLeapTargetX > this.walkerLeapStartX ? 0.08 : -0.08));
      this.walkerStateTimer -= dt;
      if (this.walkerStateTimer <= 0) {
        boss.y = 314;
        boss.setRotation(0);
        soundManager.explosion(false);
        this.spawnBossBurst(boss.x, 388, 10);
        // Twin ground-skimming shockwave bolts (+ angled flak in Phase 2)
        const waveSpd = enraged ? 310 : 275;
        this.projectiles.spawnEnemyBullet(boss.x - 36, 376, -waveSpd, 0, 'proj_enemy_big');
        this.projectiles.spawnEnemyBullet(boss.x + 36, 376, waveSpd, 0, 'proj_enemy_big');
        if (enraged) {
          this.projectiles.spawnEnemyBullet(boss.x - 24, 356, -175, -225, 'proj_enemy', 420);
          this.projectiles.spawnEnemyBullet(boss.x + 24, 356, 175, -225, 'proj_enemy', 420);
        }
        this.walkerState = 'patrol';
        this.attackTimer = enraged ? 0.72 : 1.1;
      }
    }
  }

  private updateBoss2(dt: number, centerX: number, playerX: number, playerY: number): void {
    const boss = this.mainBody!;
    void centerX;

    if (this.hp <= this.maxHp * 0.5 && this.phase === 1) {
      this.phase = 2;
      soundManager.bossWarning();
      soundManager.dragonRoar();
      this.spawnBossBurst(boss.x, boss.y, 18);
      boss.anims.timeScale = 1.45;
      if (this.dragonState === 'hover') {
        this.attackTimer = Math.min(this.attackTimer, 0.25);
      }
    }

    const enraged = this.phase === 2;

    if (enraged) {
      this.dragonEmberTick -= dt;
      if (this.dragonEmberTick <= 0) {
        this.dragonEmberTick = 0.14;
        const ember = this.scene.add
          .rectangle(boss.x + (Math.random() - 0.5) * 44, boss.y + (Math.random() - 0.5) * 30, 5, 5, 0xf97316, 0.9)
          .setDepth(18);
        this.scene.tweens.add({
          targets: ember,
          y: ember.y - 28,
          alpha: 0,
          duration: 360,
          onComplete: () => ember.destroy(),
        });
      }
    }

    for (let i = this.dragonFireballs.length - 1; i >= 0; i--) {
      const fb = this.dragonFireballs[i];
      if (!fb.active) {
        this.dragonFireballs.splice(i, 1);
        continue;
      }
      fb.rotation += dt * 9;
      if (fb.y >= 390) {
        const fx = Phaser.Math.Clamp(fb.x, this.arenaLeft + 24, this.arenaRight - 24);
        this.spawnDragonFloorFire(fx, 396, enraged ? 2.8 : 2.3);
        this.spawnBossBurst(fx, 390, 7);
        soundManager.fireballImpact();
        fb.destroy();
        this.dragonFireballs.splice(i, 1);
      }
    }

    if (this.dragonState === 'hover') {
      const hoverX = this.arenaRight - 145 + Math.sin(this.elapsed * (enraged ? 1.75 : 1.25)) * 72;
      const hoverY = 212 + Math.cos(this.elapsed * (enraged ? 3.0 : 2.3)) * 30;
      boss.x = Phaser.Math.Linear(boss.x, hoverX, Math.min(1, dt * 5.2));
      boss.y = Phaser.Math.Linear(boss.y, hoverY, Math.min(1, dt * 5.2));
      this.dragonFacingLeft = playerX <= boss.x + 24;
      boss.setFlipX(!this.dragonFacingLeft);
      boss.setRotation(0);

      if (this.attackTimer <= 0) {
        const nextAttack = this.dragonCycleIdx;
        this.dragonCycleIdx = (this.dragonCycleIdx + 1) % 3;
        if (nextAttack === 0) {
          this.dragonState = 'telegraph_breath';
          this.dragonStateTimer = enraged ? 0.38 : 0.52;
          soundManager.dragonRoar();
        } else if (nextAttack === 1) {
          this.dragonState = 'telegraph_fireball';
          this.dragonStateTimer = enraged ? 0.32 : 0.44;
        } else {
          this.dragonState = 'telegraph_swoop';
          this.dragonStateTimer = enraged ? 0.38 : 0.5;
          this.dragonFacingLeft = true;
          boss.setFlipX(false);
          if (this.dragonSwoopWarning) {
            this.dragonSwoopWarning.setVisible(true);
          }
        }
      }
    } else if (this.dragonState === 'telegraph_breath') {
      boss.x = Phaser.Math.Linear(boss.x, this.arenaRight - 125, Math.min(1, dt * 5.5));
      boss.y = Phaser.Math.Linear(boss.y, 232, Math.min(1, dt * 5.5));
      this.dragonFacingLeft = playerX <= boss.x + 24;
      boss.setFlipX(!this.dragonFacingLeft);
      this.dragonStateTimer -= dt;
      if (this.dragonStateTimer <= 0) {
        this.dragonState = 'breath';
        this.dragonStateTimer = enraged ? 1.4 : 1.18;
        this.dragonBreathTick = 0;
      }
    } else if (this.dragonState === 'breath') {
      const totalDur = enraged ? 1.4 : 1.18;
      const t = Phaser.Math.Clamp(1 - this.dragonStateTimer / totalDur, 0, 1);
      boss.y = 234 + Math.sin(this.elapsed * 7) * 4;
      const sweep = 0.12 + Math.sin(t * Math.PI) * (enraged ? 0.7 : 0.6);
      const baseAngle = this.dragonFacingLeft ? Math.PI - sweep : sweep;

      this.dragonBreathTick -= dt;
      if (this.dragonBreathTick <= 0) {
        this.dragonBreathTick = enraged ? 0.065 : 0.082;
        const mouth = this.getDragonMouthPos();
        const spd = enraged ? 360 : 320;
        this.projectiles.spawnEnemyBullet(
          mouth.x,
          mouth.y,
          Math.cos(baseAngle) * spd,
          Math.sin(baseAngle) * spd,
          'proj_dragon_flame',
        );
        if (enraged) {
          const upperAngle = baseAngle + (this.dragonFacingLeft ? 0.14 : -0.14);
          const lowerAngle = baseAngle - (this.dragonFacingLeft ? 0.12 : -0.12);
          this.projectiles.spawnEnemyBullet(
            mouth.x,
            mouth.y,
            Math.cos(upperAngle) * (spd - 24),
            Math.sin(upperAngle) * (spd - 24),
            'proj_dragon_flame',
          );
          this.projectiles.spawnEnemyBullet(
            mouth.x,
            mouth.y,
            Math.cos(lowerAngle) * (spd - 32),
            Math.sin(lowerAngle) * (spd - 32),
            'proj_dragon_flame',
          );
        }
        soundManager.dragonBreath();
      }

      this.dragonStateTimer -= dt;
      if (this.dragonStateTimer <= 0) {
        this.dragonState = 'hover';
        this.attackTimer = enraged ? 0.72 : 1.1;
      }
    } else if (this.dragonState === 'telegraph_fireball') {
      boss.x = Phaser.Math.Linear(boss.x, this.arenaRight - 135, Math.min(1, dt * 5.5));
      boss.y = Phaser.Math.Linear(boss.y, 174, Math.min(1, dt * 5.5));
      this.dragonFacingLeft = playerX <= boss.x + 24;
      boss.setFlipX(!this.dragonFacingLeft);
      boss.setRotation(this.dragonFacingLeft ? 0.12 : -0.12);
      this.dragonStateTimer -= dt;
      if (this.dragonStateTimer <= 0) {
        const mouth = this.getDragonMouthPos();
        const dir = this.dragonFacingLeft ? -1 : 1;
        const vxList = enraged ? [85, 150, 215, 280, 345, 410] : [105, 195, 285, 375];
        vxList.forEach((vxMag, idx) => {
          const vy = -265 - (idx % 2) * 50;
          const fb = this.projectiles.spawnEnemyBullet(
            mouth.x,
            mouth.y,
            dir * vxMag,
            vy,
            'proj_dragon_fireball',
            430,
          );
          this.dragonFireballs.push(fb);
        });
        soundManager.explosion(false);
        this.dragonState = 'fireball';
        this.dragonStateTimer = 0.28;
      }
    } else if (this.dragonState === 'fireball') {
      boss.setRotation(0);
      this.dragonStateTimer -= dt;
      if (this.dragonStateTimer <= 0) {
        this.dragonState = 'hover';
        this.attackTimer = enraged ? 0.75 : 1.15;
      }
    } else if (this.dragonState === 'telegraph_swoop') {
      boss.x = Phaser.Math.Linear(boss.x, this.arenaRight - 96, Math.min(1, dt * 7.5));
      boss.y = Phaser.Math.Linear(boss.y, 194, Math.min(1, dt * 7.5));
      this.dragonFacingLeft = true;
      boss.setFlipX(false);
      boss.setRotation(-0.08);
      if (this.dragonSwoopWarning) {
        const blink = Math.floor(this.scene.time.now / 70) % 2 === 0;
        this.dragonSwoopWarning.setAlpha(blink ? 0.34 : 0.12);
      }
      this.dragonStateTimer -= dt;
      if (this.dragonStateTimer <= 0) {
        if (this.dragonSwoopWarning) {
          this.dragonSwoopWarning.setVisible(false);
        }
        this.dragonSwoopStartX = boss.x;
        this.dragonSwoopStartY = boss.y;
        this.dragonState = 'swoop';
        this.dragonStateTimer = enraged ? 0.82 : 1.05;
        this.dragonBreathTick = 0.18;
        soundManager.dragonRoar();
      }
    } else if (this.dragonState === 'swoop') {
      const totalDur = enraged ? 0.82 : 1.05;
      const t = Phaser.Math.Clamp(1 - this.dragonStateTimer / totalDur, 0, 1);
      const arc = Math.sin(t * Math.PI);
      boss.x = this.dragonSwoopStartX - arc * 420;
      boss.y = this.dragonSwoopStartY + arc * 142;
      boss.setRotation(-0.14);

      if (t >= 0.22 && t <= 0.78) {
        this.dragonBreathTick -= dt;
        if (this.dragonBreathTick <= 0) {
          this.dragonBreathTick = enraged ? 0.16 : 0.22;
          const emberCount = enraged ? 4 : 3;
          for (let i = 0; i < emberCount; i++) {
            const spreadVx = -145 + i * 72;
            this.projectiles.spawnEnemyBullet(boss.x - 20, boss.y + 12, spreadVx, 185, 'proj_enemy');
          }
        }
      }

      this.dragonStateTimer -= dt;
      if (this.dragonStateTimer <= 0) {
        this.dragonState = 'hover';
        boss.setRotation(0);
        this.attackTimer = enraged ? 0.68 : 1.05;
      }
    }

    if (this.dragonMouthGlow && this.dragonMouthGlow.active) {
      const charging =
        this.dragonState === 'telegraph_breath' ||
        this.dragonState === 'breath' ||
        this.dragonState === 'telegraph_fireball';
      if (charging) {
        const mouth = this.getDragonMouthPos();
        const pulse = 0.85 + Math.abs(Math.sin(this.scene.time.now * 0.02)) * 0.65;
        const flickerCol = Math.floor(this.scene.time.now / 60) % 2 === 0 ? 0xfef08a : 0xf97316;
        this.dragonMouthGlow
          .setPosition(mouth.x, mouth.y)
          .setScale(pulse)
          .setFillStyle(flickerCol, 0.92)
          .setVisible(true);
      } else {
        this.dragonMouthGlow.setVisible(false);
      }
    }
    void playerY;
  }

  private getDragonMouthPos(): { x: number; y: number } {
    const boss = this.mainBody!;
    const dir = this.dragonFacingLeft ? -1 : 1;
    return {
      x: boss.x + dir * 56,
      y: boss.y - 10,
    };
  }

  private spawnDragonFloorFire(x: number, groundY: number, durationSec: number): void {
    if (this.dragonFloorFires.length >= 8) {
      const oldest = this.dragonFloorFires.shift()!;
      oldest.sprite.destroy();
    }
    const sp = this.scene.add.sprite(x, groundY, 'dragon_floor_fire_0').setOrigin(0.5, 1).setDepth(13);
    this.dragonFloorFires.push({
      sprite: sp,
      life: durationSec,
      maxLife: durationSec,
      animTimer: 0,
      frame: 0,
    });
  }

  private updateDragonFloorFires(dt: number): void {
    for (let i = this.dragonFloorFires.length - 1; i >= 0; i--) {
      const ff = this.dragonFloorFires[i];
      ff.life -= dt;
      if (ff.life <= 0 || !ff.sprite.active) {
        ff.sprite.destroy();
        this.dragonFloorFires.splice(i, 1);
        continue;
      }
      ff.animTimer += dt;
      if (ff.animTimer >= 0.1) {
        ff.animTimer = 0;
        ff.frame = 1 - ff.frame;
        ff.sprite.setTexture(`dragon_floor_fire_${ff.frame}`);
      }
      if (ff.life < 0.4) {
        ff.sprite.setAlpha(ff.life / 0.4);
      }
    }
  }

  public isTouchingHazard(playerBounds: Phaser.Geom.Rectangle): boolean {
    if (!this.active || this.defeated || this.stageId !== 2) return false;
    for (const ff of this.dragonFloorFires) {
      if (!ff.sprite.active || ff.life < 0.15) continue;
      const b = ff.sprite.getBounds();
      const inset = new Phaser.Geom.Rectangle(b.x + 5, b.y + 6, Math.max(8, b.width - 10), Math.max(8, b.height - 6));
      if (Phaser.Geom.Intersects.RectangleToRectangle(playerBounds, inset)) {
        return true;
      }
    }
    return false;
  }

  private updateBoss3(dt: number, centerX: number): void {
    void dt;
    const boss = this.mainBody!;
    boss.x = centerX + Math.sin(this.elapsed * 1.1) * 210;
    boss.y = 122 + Math.cos(this.elapsed * 2.1) * 18;
    boss.setFlipX(Math.cos(this.elapsed * 1.1) > 0);

    if (this.attackTimer <= 0) {
      this.attackStep = (this.attackStep + 1) % 3;
      if (this.attackStep === 2 && this.telegraphRect) {
        this.attackTimer = 2.0;
        this.telegraphRect.setPosition(centerX, 366).setSize(680, 16).setFillStyle(0x67e8f9, 0.35).setVisible(true);
        this.scene.time.delayedCall(650, () => {
          if (!this.active || this.defeated || !this.telegraphRect) return;
          this.telegraphRect.setVisible(false);
          for (let x = this.arenaLeft + 40; x < this.arenaRight - 40; x += 90) {
            this.projectiles.spawnEnemyBullet(x, 366, -180, 0, 'proj_enemy_big');
            this.projectiles.spawnEnemyBullet(x, 366, 180, 0, 'proj_enemy_big');
          }
        });
      } else {
        this.attackTimer = 1.25;
        for (let i = -1; i <= 1; i++) {
          this.projectiles.spawnEnemyBullet(boss.x + i * 36, boss.y + 26, i * 65, 225, 'proj_enemy');
        }
      }
    }
  }

  private updateBoss4(dt: number, centerX: number, playerX: number, playerY: number): void {
    void dt;
    const boss = this.mainBody!;
    if (this.hp <= this.maxHp * 0.5 && this.phase === 1) {
      this.phase = 2;
      soundManager.bossWarning();
    }

    const enraged = this.phase === 2;
    boss.x = centerX + Math.cos(this.elapsed * (enraged ? 1.45 : 0.95)) * 205;
    boss.y = 264 + Math.sin(this.elapsed * 2.4) * 52;
    boss.setFlipX(playerX > boss.x);

    if (this.attackTimer <= 0) {
      this.attackTimer = enraged ? 1.05 : 1.4;
      this.attackStep = (this.attackStep + 1) % 3;
      if (this.attackStep === 0 && this.telegraphRect) {
        // Telegraphed neon skyline laser sweep
        const sweepY = playerY < 320 ? 260 : 356;
        this.telegraphRect.setPosition(centerX, sweepY).setSize(680, 14).setFillStyle(0xe879f9, 0.42).setVisible(true);
        this.scene.time.delayedCall(540, () => {
          if (!this.active || this.defeated || !this.telegraphRect) return;
          this.telegraphRect.setVisible(false);
          for (let i = -2; i <= 2; i++) {
            const ang = (playerX < boss.x ? Math.PI : 0) + i * 0.14;
            this.projectiles.spawnEnemyBullet(boss.x, boss.y - 20, Math.cos(ang) * 310, Math.sin(ang) * 310, 'proj_enemy_big');
          }
        });
      } else {
        const ang = Math.atan2(playerY - 24 - (boss.y - 24), playerX - boss.x);
        for (let i = -1; i <= 1; i++) {
          this.projectiles.spawnEnemyBullet(
            boss.x,
            boss.y - 24,
            Math.cos(ang + i * 0.18) * 265,
            Math.sin(ang + i * 0.18) * 265,
            'proj_enemy',
          );
        }
      }
    }
  }

  private updateBoss5(dt: number, centerX: number): void {
    void dt;
    const boss = this.mainBody!;
    if (this.hp <= this.maxHp * 0.5 && this.phase === 1) {
      this.phase = 2;
      soundManager.bossWarning();
      this.spawnBossBurst(boss.x, boss.y, 14);
    }

    const enraged = this.phase === 2;
    boss.x = centerX + Math.sin(this.elapsed * (enraged ? 1.45 : 1.0)) * 180;
    boss.y = 196 + Math.sin(this.elapsed * 2.3) * 34;

    this.subParts.forEach((sp) => {
      if (!sp.active || !sp.getData('isShield')) return;
      const idx = (sp.getData('orbitIdx') as number) || 0;
      const ang = this.elapsed * (enraged ? 2.8 : 2.1) + (idx * Math.PI * 2) / 3;
      sp.setPosition(boss.x + Math.cos(ang) * 76, boss.y + Math.sin(ang) * 68);
    });

    if (this.attackTimer <= 0) {
      this.attackTimer = enraged ? 1.15 : 1.5;
      this.attackStep = (this.attackStep + 1) % 3;
      if (this.attackStep === 0) {
        const ringCount = enraged ? 10 : 8;
        for (let i = 0; i < ringCount; i++) {
          const ang = this.elapsed + (i * Math.PI * 2) / ringCount;
          this.projectiles.spawnEnemyBullet(boss.x, boss.y, Math.cos(ang) * 210, Math.sin(ang) * 210, 'proj_enemy');
        }
      } else {
        for (let i = -2; i <= 2; i++) {
          this.projectiles.spawnEnemyBullet(centerX + i * 115, 42, 0, enraged ? 250 : 210, 'proj_enemy_big');
        }
      }
    }
  }

  private updateBoss6(dt: number, centerX: number): void {
    void dt;
    const boss = this.mainBody!;
    boss.x = centerX + Math.sin(this.elapsed * 0.8) * 195;
    boss.y = 142 + Math.sin(this.elapsed * 1.8) * 16;

    if (this.attackTimer <= 0) {
      this.attackTimer = 1.3;
      this.attackStep = (this.attackStep + 1) % 3;
      if (this.attackStep === 0) {
        for (let i = -1; i <= 1; i++) {
          this.projectiles.spawnEnemyBullet(boss.x - 58, boss.y + 8, -230, 120 + i * 45, 'proj_enemy_big');
        }
      } else {
        this.projectiles.spawnEnemyBullet(boss.x, boss.y + 32, -80, 175, 'proj_enemy_big', 220);
        this.projectiles.spawnEnemyBullet(boss.x, boss.y + 32, 80, 175, 'proj_enemy_big', 220);
      }
    }
  }

  private updateBoss7(dt: number, centerX: number, playerX: number, playerY: number): void {
    void dt;
    const boss = this.mainBody!;
    if (this.hp <= this.maxHp * 0.5 && this.phase === 1) {
      this.phase = 2;
      soundManager.bossWarning();
      this.spawnBossBurst(boss.x, boss.y, 16);
    }

    const enraged = this.phase === 2;
    const speed = enraged ? 1.85 : 1.15;
    boss.x = centerX + Math.sin(this.elapsed * speed) * 215;
    boss.y = 212 + Math.sin(this.elapsed * 2.4) * 58;
    boss.setFlipX(playerX > boss.x);

    if (this.attackTimer <= 0) {
      this.attackTimer = enraged ? 0.95 : 1.4;
      this.attackStep = (this.attackStep + 1) % 3;

      if (this.attackStep === 0) {
        // Quantum Prism Ring Burst
        const rays = enraged ? 8 : 6;
        for (let i = 0; i < rays; i++) {
          const a = this.elapsed + (i * Math.PI * 2) / rays;
          this.projectiles.spawnEnemyBullet(boss.x, boss.y, Math.cos(a) * 225, Math.sin(a) * 225, 'proj_acid');
        }
      } else {
        // Aimed Tri-Beam Quantum Fan
        const ang = Math.atan2(playerY - 24 - boss.y, playerX - boss.x);
        const fan = enraged ? [-0.3, -0.15, 0, 0.15, 0.3] : [-0.22, 0, 0.22];
        fan.forEach((off) => {
          this.projectiles.spawnEnemyBullet(
            boss.x,
            boss.y,
            Math.cos(ang + off) * 275,
            Math.sin(ang + off) * 275,
            'proj_acid',
          );
        });
      }
    }
  }

  private updateBoss8(dt: number, centerX: number, playerX: number, playerY: number): void {
    void dt;
    const boss = this.mainBody!;
    if (this.hp <= this.maxHp * 0.5 && this.phase === 1) {
      this.phase = 2;
      boss.setTexture('boss_8_voidcore');
      boss.setScale(0.4);
      (boss.body as Phaser.Physics.Arcade.Body).setSize(200, 200, true);
      boss.setPosition(centerX, 200);
      soundManager.explosion(true);
      soundManager.bossWarning();
    }

    if (this.phase === 1) {
      boss.x = centerX + Math.sin(this.elapsed * 1.1) * 205;
      boss.y = 314;
      boss.setFlipX(playerX > boss.x);
    } else {
      boss.x = centerX + Math.sin(this.elapsed * 1.7) * 225;
      boss.y = 195 + Math.cos(this.elapsed * 2.6) * 75;
      boss.rotation += dt * 1.6;
    }

    if (this.attackTimer <= 0) {
      this.attackTimer = this.phase === 2 ? 0.95 : 1.35;
      this.attackStep = (this.attackStep + 1) % 3;
      if (this.phase === 1) {
        if (this.attackStep === 0) {
          for (let i = -2; i <= 2; i++) {
            this.projectiles.spawnEnemyBullet(boss.x + i * 16, boss.y - 54, i * 95, -240, 'proj_enemy_big', 410);
          }
        } else {
          const ang = Math.atan2(playerY - 24 - boss.y, playerX - boss.x);
          for (let i = -1; i <= 1; i++) {
            this.projectiles.spawnEnemyBullet(
              boss.x,
              boss.y - 16,
              Math.cos(ang + i * 0.18) * 290,
              Math.sin(ang + i * 0.18) * 290,
              'proj_enemy',
            );
          }
        }
      } else {
        for (let i = 0; i < 10; i++) {
          const ang = this.elapsed * 1.4 + (i * Math.PI * 2) / 10;
          this.projectiles.spawnEnemyBullet(boss.x, boss.y, Math.cos(ang) * 215, Math.sin(ang) * 215, 'proj_enemy');
        }
      }
    }
  }

  public damagePart(part: Phaser.Physics.Arcade.Sprite, dmg: number): boolean {
    if (!this.active || this.defeated) return false;
    if (!part.getData('damageable')) {
      soundManager.shieldHit();
      return false;
    }

    part.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    part.setData('flashUntil', this.scene.time.now + 70);
    soundManager.enemyHit();

    if (part.getData('isTurret') || part.getData('isShield')) {
      const pHp = ((part.getData('partHp') as number) || 1) - dmg;
      part.setData('partHp', pHp);
      this.hp = Math.max(0, this.hp - dmg * 0.5);
      if (pHp <= 0) {
        this.spawnBossBurst(part.x, part.y, 12);
        soundManager.explosion(true);
        part.destroy();
      }
    } else {
      this.hp = Math.max(0, this.hp - dmg);
    }

    if (this.hp <= 0 && !this.defeated) {
      this.triggerDefeatSequence();
      return true;
    }
    return false;
  }

  private spawnBossBurst(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const r = this.scene.add.rectangle(x, y, 7, 7, i % 2 === 0 ? 0xf97316 : 0xfef08a).setDepth(26);
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.3;
      const spd = 80 + Math.random() * 170;
      this.scene.tweens.add({
        targets: r,
        x: x + Math.cos(ang) * spd * 0.45,
        y: y + Math.sin(ang) * spd * 0.45,
        alpha: 0,
        duration: 420,
        onComplete: () => r.destroy(),
      });
    }
  }

  private triggerDefeatSequence(): void {
    this.defeated = true;
    if (this.telegraphRect) this.telegraphRect.setVisible(false);
    if (this.dragonSwoopWarning) this.dragonSwoopWarning.setVisible(false);
    if (this.dragonMouthGlow) this.dragonMouthGlow.setVisible(false);
    this.dragonFireballs.forEach((fb) => fb.active && fb.destroy());
    this.dragonFireballs = [];
    this.dragonFloorFires.forEach((ff) => ff.sprite.destroy());
    this.dragonFloorFires = [];
    this.projectiles.enemyBullets.clear(true, true);
    soundManager.bossDefeat();

    const bx = this.mainBody?.x ?? (this.arenaLeft + this.arenaRight) * 0.5;
    const by = this.mainBody?.y ?? 260;

    if (this.stageId === 2 && this.mainBody) {
      soundManager.dragonRoar();
      const boss = this.mainBody;
      const startX = boss.x;
      this.scene.tweens.add({
        targets: boss,
        y: 356,
        duration: 1380,
        ease: 'Quad.easeIn',
      });

      for (let i = 0; i < 8; i++) {
        this.scene.time.delayedCall(i * 165, () => {
          if (!this.scene.sys.isActive() || !this.mainBody) return;
          boss.x = startX + (i % 2 === 0 ? -6 : 6);
          if (i % 2 === 0) {
            boss.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
          } else {
            boss.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
          }
          const ox = (Math.random() - 0.5) * 90;
          const oy = (Math.random() - 0.5) * 65;
          this.spawnBossBurst(boss.x + ox, boss.y + oy, 16);
          soundManager.explosion(i % 2 === 0);
        });
      }

      this.scene.time.delayedCall(1380, () => {
        if (!this.scene.sys.isActive() || !this.mainBody) return;
        this.spawnBossBurst(this.mainBody.x, this.mainBody.y, 28);
        soundManager.explosion(true);
      });

      this.scene.time.delayedCall(1580, () => {
        if (!this.scene.sys.isActive()) return;
        this.clearAll();
        if (this.onDefeatedCallback) {
          this.onDefeatedCallback();
        }
      });
      return;
    }

    for (let i = 0; i < 6; i++) {
      this.scene.time.delayedCall(i * 180, () => {
        if (!this.scene.sys.isActive()) return;
        this.spawnBossBurst(bx + (Math.random() - 0.5) * 80, by + (Math.random() - 0.5) * 80, 16);
        soundManager.explosion(i % 2 === 0);
      });
    }

    this.scene.time.delayedCall(1250, () => {
      if (!this.scene.sys.isActive()) return;
      this.clearAll();
      if (this.onDefeatedCallback) {
        this.onDefeatedCallback();
      }
    });
  }

  public getTargets(): Targetable[] {
    return this.hitGroup.getChildren().filter((o) => {
      const s = o as Phaser.Physics.Arcade.Sprite;
      return s.active && Boolean(s.getData('damageable'));
    }) as unknown as Targetable[];
  }

  public clearAll(): void {
    this.active = false;
    this.defeated = false;
    this.subParts = [];
    this.mainBody = null;
    if (this.dragonMouthGlow) {
      this.dragonMouthGlow.destroy();
      this.dragonMouthGlow = null;
    }
    if (this.dragonSwoopWarning) {
      this.dragonSwoopWarning.destroy();
      this.dragonSwoopWarning = null;
    }
    this.dragonFireballs.forEach((fb) => fb.active && fb.destroy());
    this.dragonFireballs = [];
    this.dragonFloorFires.forEach((ff) => ff.sprite.destroy());
    this.dragonFloorFires = [];
    if (this.telegraphRect) {
      this.telegraphRect.destroy();
      this.telegraphRect = null;
    }
    this.hitGroup.clear(true, true);
  }
}
