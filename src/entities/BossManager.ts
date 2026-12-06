import Phaser from 'phaser';
import { EnemyKind, EnemySpawnDef, StageMotif } from '../types';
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

export interface BossCallbacks {
  onDefeated: () => void;
  onSpawnMinion?: (def: EnemySpawnDef) => void;
  onCountMinions?: () => number;
  onClearMinions?: () => void;
}

export class BossManager {
  public readonly hitGroup: Phaser.Physics.Arcade.Group;
  public active = false;
  public defeated = false;
  public stageId = 1;
  public archetype = 1;
  public motif: StageMotif = 'elevator';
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
  private bombSalvoTimer = 3.2;
  private summonTimer = 4.6;
  private summonStep = 0;
  private attackStep = 0;
  private elapsed = 0;
  private callbacks: BossCallbacks | null = null;

  // Dragon-rig combat state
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

  // Siege Walker rig state
  private walkerState: 'patrol' | 'telegraph_rail' | 'leap' = 'patrol';
  private walkerStateTimer = 0;
  private walkerDir = -1;
  private walkerLeapStartX = 0;
  private walkerLeapTargetX = 0;
  private walkerCycleIdx = 0;

  // Custom Stage 3 Hydro-Guardian Boss state (archetype 9)
  private hydroState: 'hover' | 'telegraph_beam' | 'beam_sweep' | 'mortar_volley' | 'core_exposed' = 'hover';
  private hydroStateTimer = 0;
  private hydroCycleIdx = 0;
  private hydroBeamAngle = Math.PI * 0.5;
  private hydroBeamDir = 1;
  private hydroBeamGfx: Phaser.GameObjects.Graphics | null = null;
  private hydroShieldRing: Phaser.GameObjects.Arc | null = null;
  private hydroMortars: Phaser.Physics.Arcade.Sprite[] = [];
  private hydroLeftPod: Phaser.Physics.Arcade.Sprite | null = null;
  private hydroRightPod: Phaser.Physics.Arcade.Sprite | null = null;

  // Campaign-wide boss weak-point core exposure window (all 25 stages)
  private coreExposed = false;
  private coreWindowTimer = 5.5;
  private weakCoreRing: Phaser.GameObjects.Arc | null = null;

  constructor(scene: Phaser.Scene, projectiles: ProjectileManager) {
    this.scene = scene;
    this.projectiles = projectiles;
    this.hitGroup = scene.physics.add.group({ allowGravity: false, immovable: true });
  }

  private resolveArchetype(stageId: number, motif: StageMotif): number {
    if (stageId === 3) return 9; // Custom Stage 3 Hydro-Guardian Boss!
    if (stageId === 25) return 8;
    if (motif === 'foundry') return 2;
    if (motif === 'cryo') return 3;
    if (motif === 'towers') return 4;
    if (motif === 'storm') return 5;
    if (motif === 'skytrain' || motif === 'waterfall') return stageId % 2 === 1 ? 6 : 2;
    if (motif === 'quantum') return 7;
    if (motif === 'citadel' || motif === 'fortress') return stageId >= 20 ? 8 : 1;
    if (motif === 'jungle') return stageId % 2 === 0 ? 7 : 6;
    if (motif === 'highlands') return 4;
    if (motif === 'compound') return 1;
    return ((stageId - 1) % 8) + 1;
  }

  public spawnBoss(
    stageId: number,
    bossName: string,
    arenaLeft: number,
    arenaRight: number,
    motif: StageMotif,
    callbacks: BossCallbacks,
  ): void {
    this.clearAll();
    this.stageId = stageId;
    this.motif = motif;
    this.archetype = this.resolveArchetype(stageId, motif);
    this.bossName = bossName;
    this.active = true;
    this.defeated = false;
    this.phase = 1;
    this.elapsed = 0;
    this.attackTimer = 0.65;
    this.bombSalvoTimer = 2.6;
    this.summonTimer = 3.8;
    this.summonStep = 0;
    this.attackStep = 0;
    this.arenaLeft = arenaLeft;
    this.arenaRight = arenaRight;
    this.callbacks = callbacks;
    this.coreExposed = false;
    this.coreWindowTimer = 5.5;

    // 2x Harder HP scaling across all 25 stages
    const hpScale = stageId === 1 ? 196 : stageId === 2 ? 236 : 160 + stageId * 24;
    this.maxHp = hpScale;
    this.hp = hpScale;

    this.telegraphRect = this.scene.add
      .rectangle((arenaLeft + arenaRight) * 0.5, 340, arenaRight - arenaLeft - 40, 12, 0xef4444, 0)
      .setDepth(21)
      .setVisible(false);

    // Campaign-wide glowing weak-point reticle (shows golden target ring when boss core is exposed!)
    this.weakCoreRing = this.scene.add
      .circle((arenaLeft + arenaRight) * 0.5, 220, 26, 0xfacc15, 0.14)
      .setStrokeStyle(2.5, 0xfef08a, 0.9)
      .setDepth(18)
      .setVisible(false);

    if (this.archetype === 9) {
      // Custom Stage 3 Boss: CATARACT-03 HYDRO-GUARDIAN with 2 Destructible Shoulder Pods + Shielded Core!
      const cx = (arenaLeft + arenaRight) * 0.5;
      this.hydroState = 'hover';
      this.hydroStateTimer = 0;
      this.hydroCycleIdx = 0;
      this.hydroBeamAngle = Math.PI * 0.5;
      this.hydroBeamDir = 1;
      this.attackTimer = 1.0;

      this.mainBody = this.addPart(cx, 128, 'boss_3_hydro_body', hpScale, true, 0.46, 220, 195);
      this.hydroLeftPod = this.addPart(cx - 88, 158, 'boss_3_hydro_pod', 40, true, 0.25, 190, 190);
      this.hydroLeftPod.setData('isWeakPod', true);
      this.hydroLeftPod.setData('podSide', -1);

      this.hydroRightPod = this.addPart(cx + 88, 158, 'boss_3_hydro_pod', 40, true, 0.25, 190, 190);
      this.hydroRightPod.setData('isWeakPod', true);
      this.hydroRightPod.setData('podSide', 1);

      this.hydroShieldRing = this.scene.add
        .circle(cx, 134, 42, 0x22d3ee, 0.16)
        .setStrokeStyle(3, 0x67e8f9, 0.85)
        .setDepth(17);
      this.hydroBeamGfx = this.scene.add.graphics().setDepth(20);
    } else if (this.archetype === 1) {
      this.walkerState = 'patrol';
      this.walkerStateTimer = 0;
      this.walkerDir = -1;
      this.walkerCycleIdx = 0;
      this.mainBody = this.addPart(arenaRight - 140, 314, 'boss_1_body', hpScale, true, 0.36, 360, 380);
    } else if (this.archetype === 2) {
      const spawnX = arenaRight - 145;
      const spawnY = 212;
      this.dragonState = 'hover';
      this.dragonStateTimer = 0;
      this.dragonCycleIdx = 0;
      this.dragonFacingLeft = true;
      this.attackTimer = 0.6;

      this.mainBody = this.addPart(spawnX, spawnY, 'boss_2_dragon', hpScale, true, 0.42, 260, 180);
      this.mainBody.play('dragon_flap');
      this.dragonMouthGlow = this.scene.add.rectangle(spawnX - 58, spawnY - 12, 14, 14, 0xfef08a, 0).setDepth(16);

      this.dragonSwoopWarning = this.scene.add
        .rectangle((arenaLeft + arenaRight) * 0.5, 326, arenaRight - arenaLeft - 80, 20, 0xf97316, 0.25)
        .setStrokeStyle(2, 0xfef08a, 0.65)
        .setDepth(11)
        .setVisible(false);
    } else if (this.archetype === 3) {
      this.mainBody = this.addPart(arenaLeft + 360, 126, 'boss_3_body', hpScale, true, 0.42, 300, 130);
    } else if (this.archetype === 4) {
      this.mainBody = this.addPart(arenaRight - 135, 308, 'boss_4_body', hpScale, true, 0.42, 160, 270);
    } else if (this.archetype === 5) {
      this.mainBody = this.addPart(arenaLeft + 360, 204, 'boss_5_body', hpScale, true, 0.32, 270, 270);
      const shieldCount = stageId >= 15 ? 4 : 3;
      for (let i = 0; i < shieldCount; i++) {
        const shield = this.addPart(arenaLeft + 360, 204, 'boss_5_shield', 28, true, 0.23, 145, 200);
        shield.setData('orbitIdx', i);
        shield.setData('orbitTotal', shieldCount);
        shield.setData('isShield', true);
      }
    } else if (this.archetype === 6) {
      this.mainBody = this.addPart(arenaRight - 150, 142, 'boss_6_body', hpScale, true, 0.46, 310, 130);
    } else if (this.archetype === 7) {
      this.mainBody = this.addPart(arenaRight - 145, 222, 'boss_7_body', hpScale, true, 0.38, 330, 220);
    } else {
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
    if (this.archetype === 2 && !this.defeated) {
      this.updateDragonFloorFires(dt);
    }

    if (!this.active || !this.mainBody) return;
    if (this.defeated) return;

    this.elapsed += dt;
    this.attackTimer -= dt;
    this.bombSalvoTimer -= dt;
    this.summonTimer -= dt;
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
    const enraged = this.hp <= this.maxHp * 0.55;

    // Campaign-wide periodic weak-point vulnerability windows for non-Stage-3 bosses
    if (this.archetype !== 9) {
      this.coreWindowTimer -= dt;
      if (this.coreWindowTimer <= 0) {
        this.coreExposed = !this.coreExposed;
        this.coreWindowTimer = this.coreExposed ? 2.5 : enraged ? 4.8 : 5.8;
        if (this.coreExposed) {
          soundManager.weakPointHit();
        }
      }
    }

    // Update glowing weak-point reticle position on mainBody when exposed
    if (this.weakCoreRing && this.weakCoreRing.active) {
      if (this.coreExposed) {
        const pulse = 0.88 + Math.sin(this.elapsed * 14) * 0.16;
        this.weakCoreRing
          .setPosition(this.mainBody.x, this.mainBody.y)
          .setScale(pulse)
          .setVisible(true);
      } else {
        this.weakCoreRing.setVisible(false);
      }
    }

    // Global Boss Specials (skip generic bomb/minion spam on Stage 3 so its custom multi-node kit shines!)
    if (this.archetype !== 9) {
      if (this.bombSalvoTimer <= 0) {
        const tierCooldown = Math.max(2.8, 4.6 - this.stageId * 0.06);
        this.bombSalvoTimer = enraged ? tierCooldown * 0.82 : tierCooldown;
        this.throwBossBombs(playerX, enraged);
      }

      if (this.summonTimer <= 0) {
        const summonCd = Math.max(4.6, 6.8 - this.stageId * 0.08);
        this.summonTimer = enraged ? summonCd * 0.85 : summonCd;
        this.deployReinforcements(playerX, enraged);
      }
    }

    switch (this.archetype) {
      case 1:
        this.updateBoss1(dt, centerX, playerX, playerY);
        break;
      case 2:
        this.updateBoss2(dt, centerX, playerX, playerY);
        break;
      case 3:
        this.updateBoss3(dt, centerX, playerX, playerY);
        break;
      case 4:
        this.updateBoss4(dt, centerX, playerX, playerY);
        break;
      case 5:
        this.updateBoss5(dt, centerX, playerX, playerY);
        break;
      case 6:
        this.updateBoss6(dt, centerX, playerX, playerY);
        break;
      case 7:
        this.updateBoss7(dt, centerX, playerX, playerY);
        break;
      case 8:
        this.updateBoss8(dt, centerX, playerX, playerY);
        break;
      case 9:
        this.updateBossHydroGuardian(dt, centerX, playerX, playerY);
        break;
    }
  }

  private throwBossBombs(playerX: number, enraged: boolean): void {
    const boss = this.mainBody;
    if (!boss) return;
    const count = enraged ? (this.stageId >= 12 ? 4 : 3) : 2;
    const dir = playerX < boss.x ? -1 : 1;
    for (let i = 0; i < count; i++) {
      const spreadVx = dir * (95 + i * 78) + (Math.random() - 0.5) * 40;
      const vy = -285 - (i % 2) * 55;
      this.projectiles.spawnEnemyBullet(boss.x + dir * 20, boss.y - 26, spreadVx, vy, 'proj_boss_bomb', 470);
    }
    soundManager.bossBomb();
  }

  private deployReinforcements(playerX: number, enraged: boolean): void {
    if (!this.callbacks?.onSpawnMinion) return;
    const activeCount = this.callbacks.onCountMinions ? this.callbacks.onCountMinions() : 0;
    const maxCap = this.stageId >= 14 ? 4 : 3;
    if (activeCount >= maxCap) return;

    const leftEdge = this.arenaLeft + 44;
    const rightEdge = this.arenaRight - 44;
    const spawnSideX = playerX > (leftEdge + rightEdge) * 0.5 ? leftEdge : rightEdge;
    const altSideX = spawnSideX === leftEdge ? rightEdge : leftEdge;

    this.summonStep++;
    soundManager.bossSummon();

    if (this.summonStep % 2 === 0) {
      // Deploy armored Mini-Tank or Heavy Turret
      const deployTank = this.summonStep % 4 === 0 || this.stageId >= 5;
      if (deployTank) {
        this.callbacks.onSpawnMinion({
          kind: 'mini_tank',
          x: spawnSideX,
          y: 396,
          patrolWidth: 320,
        });
      } else {
        this.callbacks.onSpawnMinion({
          kind: 'turret',
          x: spawnSideX,
          y: 396,
        });
      }
    } else {
      // Summon soldiers / drones
      const groundKind: EnemyKind =
        this.motif === 'jungle' || this.motif === 'quantum'
          ? 'acid_mutant'
          : this.stageId >= 6
            ? 'shield_trooper'
            : 'trooper';
      this.callbacks.onSpawnMinion({
        kind: groundKind,
        x: spawnSideX,
        y: 396,
        patrolWidth: 260,
      });

      if (enraged && activeCount + 1 < maxCap) {
        const airKind: EnemyKind = this.stageId >= 5 ? 'jetpack' : 'drone';
        this.callbacks.onSpawnMinion({
          kind: airKind,
          x: altSideX,
          y: 165,
          patrolWidth: 240,
        });
      }
    }
  }

  private updateBoss1(dt: number, centerX: number, playerX: number, playerY: number): void {
    const boss = this.mainBody!;
    if (this.hp <= this.maxHp * 0.55 && this.phase === 1) {
      this.phase = 2;
      soundManager.bossWarning();
      this.spawnBossBurst(boss.x, boss.y, 16);
    }

    const enraged = this.phase === 2;
    const minX = this.arenaLeft + 125;
    const maxX = this.arenaRight - 110;

    if (this.walkerState === 'patrol') {
      const speed = enraged ? 185 : 132;
      boss.x += this.walkerDir * speed * dt;
      if (boss.x <= minX) {
        boss.x = minX;
        this.walkerDir = 1;
      } else if (boss.x >= maxX) {
        boss.x = maxX;
        this.walkerDir = -1;
      }
      boss.y = 314 - Math.abs(Math.sin(this.elapsed * (enraged ? 11 : 8))) * 6;
      boss.setFlipX(playerX > boss.x);
      boss.setRotation(0);

      if (this.attackTimer <= 0) {
        const mode = this.walkerCycleIdx % 3;
        this.walkerCycleIdx++;
        if (mode === 0) {
          this.walkerState = 'telegraph_rail';
          this.walkerStateTimer = enraged ? 0.3 : 0.4;
          if (this.telegraphRect) {
            this.telegraphRect
              .setPosition(centerX, boss.y - 34)
              .setSize(680, 10)
              .setFillStyle(0x22d3ee, 0.42)
              .setVisible(true);
          }
        } else if (mode === 1) {
          this.walkerState = 'leap';
          this.walkerStateTimer = enraged ? 0.54 : 0.68;
          this.walkerLeapStartX = boss.x;
          this.walkerLeapTargetX = boss.x > centerX ? minX + 35 : maxX - 35;
          soundManager.jump();
        } else {
          const dir = playerX < boss.x ? -1 : 1;
          const count = enraged ? 6 : 5;
          for (let i = 0; i < count; i++) {
            this.projectiles.spawnEnemyBullet(
              boss.x + dir * 24,
              boss.y - 52,
              dir * (95 + i * 64),
              -275 - (i % 2) * 48,
              'proj_enemy_big',
              420,
            );
          }
          const aim = Math.atan2(playerY - 26 - (boss.y - 34), playerX - boss.x);
          [-0.12, 0, 0.12].forEach((off) => {
            this.projectiles.spawnEnemyBullet(
              boss.x + dir * 36,
              boss.y - 34,
              Math.cos(aim + off) * 320,
              Math.sin(aim + off) * 320,
              'proj_enemy',
            );
          });
          soundManager.explosion(false);
          this.attackTimer = enraged ? 0.62 : 0.88;
        }
      }
    } else if (this.walkerState === 'telegraph_rail') {
      boss.setFlipX(playerX > boss.x);
      boss.y = 320;
      if (this.telegraphRect) {
        const flash = Math.floor(this.scene.time.now / 55) % 2 === 0;
        this.telegraphRect.setAlpha(flash ? 0.48 : 0.18);
      }
      this.walkerStateTimer -= dt;
      if (this.walkerStateTimer <= 0) {
        if (this.telegraphRect) this.telegraphRect.setVisible(false);
        const dir = playerX < boss.x ? -1 : 1;
        const aim = Math.atan2(playerY - 28 - (boss.y - 34), playerX - boss.x);
        const spread = enraged ? [-0.34, -0.2, -0.08, 0, 0.08, 0.2, 0.34] : [-0.24, -0.12, 0, 0.12, 0.24];
        const railSpd = enraged ? 390 : 350;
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
        this.attackTimer = enraged ? 0.58 : 0.85;
      }
    } else if (this.walkerState === 'leap') {
      const total = enraged ? 0.54 : 0.68;
      const t = Phaser.Math.Clamp(1 - this.walkerStateTimer / total, 0, 1);
      boss.x = Phaser.Math.Linear(this.walkerLeapStartX, this.walkerLeapTargetX, t);
      boss.y = 314 - Math.sin(t * Math.PI) * 150;
      boss.setFlipX(this.walkerLeapTargetX > this.walkerLeapStartX);
      boss.setRotation(Math.sin(t * Math.PI) * (this.walkerLeapTargetX > this.walkerLeapStartX ? 0.08 : -0.08));
      this.walkerStateTimer -= dt;
      if (this.walkerStateTimer <= 0) {
        boss.y = 314;
        boss.setRotation(0);
        soundManager.explosion(false);
        this.spawnBossBurst(boss.x, 388, 12);
        const waveSpd = enraged ? 340 : 300;
        this.projectiles.spawnEnemyBullet(boss.x - 36, 376, -waveSpd, 0, 'proj_enemy_big');
        this.projectiles.spawnEnemyBullet(boss.x + 36, 376, waveSpd, 0, 'proj_enemy_big');
        this.projectiles.spawnEnemyBullet(boss.x - 24, 356, -185, -235, 'proj_enemy', 420);
        this.projectiles.spawnEnemyBullet(boss.x + 24, 356, 185, -235, 'proj_enemy', 420);
        if (enraged) {
          this.projectiles.spawnEnemyBullet(boss.x - 16, 356, -95, -260, 'proj_enemy_big', 420);
          this.projectiles.spawnEnemyBullet(boss.x + 16, 356, 95, -260, 'proj_enemy_big', 420);
        }
        this.walkerState = 'patrol';
        this.attackTimer = enraged ? 0.56 : 0.82;
      }
    }
  }

  private updateBoss2(dt: number, centerX: number, playerX: number, playerY: number): void {
    const boss = this.mainBody!;
    void centerX;

    if (this.hp <= this.maxHp * 0.55 && this.phase === 1) {
      this.phase = 2;
      soundManager.bossWarning();
      soundManager.dragonRoar();
      this.spawnBossBurst(boss.x, boss.y, 18);
      boss.anims.timeScale = 1.55;
      if (this.dragonState === 'hover') {
        this.attackTimer = Math.min(this.attackTimer, 0.2);
      }
    }

    const enraged = this.phase === 2;

    if (enraged) {
      this.dragonEmberTick -= dt;
      if (this.dragonEmberTick <= 0) {
        this.dragonEmberTick = 0.12;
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
        this.spawnDragonFloorFire(fx, 396, enraged ? 3.2 : 2.5);
        this.spawnBossBurst(fx, 390, 7);
        soundManager.fireballImpact();
        fb.destroy();
        this.dragonFireballs.splice(i, 1);
      }
    }

    if (this.dragonState === 'hover') {
      const hoverX = this.arenaRight - 145 + Math.sin(this.elapsed * (enraged ? 1.95 : 1.45)) * 78;
      const hoverY = 212 + Math.cos(this.elapsed * (enraged ? 3.2 : 2.5)) * 34;
      boss.x = Phaser.Math.Linear(boss.x, hoverX, Math.min(1, dt * 6.0));
      boss.y = Phaser.Math.Linear(boss.y, hoverY, Math.min(1, dt * 6.0));
      this.dragonFacingLeft = playerX <= boss.x + 24;
      boss.setFlipX(!this.dragonFacingLeft);
      boss.setRotation(0);

      if (this.attackTimer <= 0) {
        const nextAttack = this.dragonCycleIdx;
        this.dragonCycleIdx = (this.dragonCycleIdx + 1) % 3;
        if (nextAttack === 0) {
          this.dragonState = 'telegraph_breath';
          this.dragonStateTimer = enraged ? 0.3 : 0.4;
          soundManager.dragonRoar();
        } else if (nextAttack === 1) {
          this.dragonState = 'telegraph_fireball';
          this.dragonStateTimer = enraged ? 0.26 : 0.35;
        } else {
          this.dragonState = 'telegraph_swoop';
          this.dragonStateTimer = enraged ? 0.32 : 0.42;
          this.dragonFacingLeft = true;
          boss.setFlipX(false);
          if (this.dragonSwoopWarning) {
            this.dragonSwoopWarning.setVisible(true);
          }
        }
      }
    } else if (this.dragonState === 'telegraph_breath') {
      boss.x = Phaser.Math.Linear(boss.x, this.arenaRight - 125, Math.min(1, dt * 6));
      boss.y = Phaser.Math.Linear(boss.y, 232, Math.min(1, dt * 6));
      this.dragonFacingLeft = playerX <= boss.x + 24;
      boss.setFlipX(!this.dragonFacingLeft);
      this.dragonStateTimer -= dt;
      if (this.dragonStateTimer <= 0) {
        this.dragonState = 'breath';
        this.dragonStateTimer = enraged ? 1.55 : 1.3;
        this.dragonBreathTick = 0;
      }
    } else if (this.dragonState === 'breath') {
      const totalDur = enraged ? 1.55 : 1.3;
      const t = Phaser.Math.Clamp(1 - this.dragonStateTimer / totalDur, 0, 1);
      boss.y = 234 + Math.sin(this.elapsed * 8) * 4;
      const sweep = 0.1 + Math.sin(t * Math.PI) * (enraged ? 0.78 : 0.65);
      const baseAngle = this.dragonFacingLeft ? Math.PI - sweep : sweep;

      this.dragonBreathTick -= dt;
      if (this.dragonBreathTick <= 0) {
        this.dragonBreathTick = enraged ? 0.055 : 0.07;
        const mouth = this.getDragonMouthPos();
        const spd = enraged ? 390 : 345;
        this.projectiles.spawnEnemyBullet(
          mouth.x,
          mouth.y,
          Math.cos(baseAngle) * spd,
          Math.sin(baseAngle) * spd,
          'proj_dragon_flame',
        );
        const upperAngle = baseAngle + (this.dragonFacingLeft ? 0.14 : -0.14);
        const lowerAngle = baseAngle - (this.dragonFacingLeft ? 0.12 : -0.12);
        this.projectiles.spawnEnemyBullet(
          mouth.x,
          mouth.y,
          Math.cos(upperAngle) * (spd - 24),
          Math.sin(upperAngle) * (spd - 24),
          'proj_dragon_flame',
        );
        if (enraged) {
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
        this.attackTimer = enraged ? 0.52 : 0.78;
      }
    } else if (this.dragonState === 'telegraph_fireball') {
      boss.x = Phaser.Math.Linear(boss.x, this.arenaRight - 135, Math.min(1, dt * 6));
      boss.y = Phaser.Math.Linear(boss.y, 174, Math.min(1, dt * 6));
      this.dragonFacingLeft = playerX <= boss.x + 24;
      boss.setFlipX(!this.dragonFacingLeft);
      boss.setRotation(this.dragonFacingLeft ? 0.12 : -0.12);
      this.dragonStateTimer -= dt;
      if (this.dragonStateTimer <= 0) {
        const mouth = this.getDragonMouthPos();
        const dir = this.dragonFacingLeft ? -1 : 1;
        const vxList = enraged ? [75, 135, 195, 255, 315, 375, 435] : [90, 165, 240, 315, 390];
        vxList.forEach((vxMag, idx) => {
          const vy = -275 - (idx % 2) * 52;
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
        this.dragonStateTimer = 0.22;
      }
    } else if (this.dragonState === 'fireball') {
      boss.setRotation(0);
      this.dragonStateTimer -= dt;
      if (this.dragonStateTimer <= 0) {
        this.dragonState = 'hover';
        this.attackTimer = enraged ? 0.54 : 0.8;
      }
    } else if (this.dragonState === 'telegraph_swoop') {
      boss.x = Phaser.Math.Linear(boss.x, this.arenaRight - 96, Math.min(1, dt * 8));
      boss.y = Phaser.Math.Linear(boss.y, 194, Math.min(1, dt * 8));
      this.dragonFacingLeft = true;
      boss.setFlipX(false);
      boss.setRotation(-0.08);
      if (this.dragonSwoopWarning) {
        const blink = Math.floor(this.scene.time.now / 65) % 2 === 0;
        this.dragonSwoopWarning.setAlpha(blink ? 0.38 : 0.14);
      }
      this.dragonStateTimer -= dt;
      if (this.dragonStateTimer <= 0) {
        if (this.dragonSwoopWarning) {
          this.dragonSwoopWarning.setVisible(false);
        }
        this.dragonSwoopStartX = boss.x;
        this.dragonSwoopStartY = boss.y;
        this.dragonState = 'swoop';
        this.dragonStateTimer = enraged ? 0.72 : 0.92;
        this.dragonBreathTick = 0.14;
        soundManager.dragonRoar();
      }
    } else if (this.dragonState === 'swoop') {
      const totalDur = enraged ? 0.72 : 0.92;
      const t = Phaser.Math.Clamp(1 - this.dragonStateTimer / totalDur, 0, 1);
      const arc = Math.sin(t * Math.PI);
      boss.x = this.dragonSwoopStartX - arc * 420;
      boss.y = this.dragonSwoopStartY + arc * 142;
      boss.setRotation(-0.14);

      if (t >= 0.18 && t <= 0.82) {
        this.dragonBreathTick -= dt;
        if (this.dragonBreathTick <= 0) {
          this.dragonBreathTick = enraged ? 0.13 : 0.17;
          const emberCount = enraged ? 5 : 4;
          for (let i = 0; i < emberCount; i++) {
            const spreadVx = -160 + i * 75;
            this.projectiles.spawnEnemyBullet(boss.x - 20, boss.y + 12, spreadVx, 200, 'proj_enemy');
          }
        }
      }

      this.dragonStateTimer -= dt;
      if (this.dragonStateTimer <= 0) {
        this.dragonState = 'hover';
        boss.setRotation(0);
        this.attackTimer = enraged ? 0.5 : 0.75;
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
    if (this.dragonFloorFires.length >= 10) {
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
    if (!this.active || this.defeated || this.archetype !== 2) return false;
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

  private updateBoss3(dt: number, centerX: number, playerX: number, playerY: number): void {
    void dt;
    const boss = this.mainBody!;
    if (this.hp <= this.maxHp * 0.55 && this.phase === 1) {
      this.phase = 2;
      soundManager.bossWarning();
      this.spawnBossBurst(boss.x, boss.y, 16);
    }
    const enraged = this.phase === 2;
    boss.x = centerX + Math.sin(this.elapsed * (enraged ? 1.55 : 1.25)) * 225;
    boss.y = 122 + Math.cos(this.elapsed * (enraged ? 2.8 : 2.2)) * 22;
    boss.setFlipX(Math.cos(this.elapsed * (enraged ? 1.55 : 1.25)) > 0);

    if (this.attackTimer <= 0) {
      this.attackStep = (this.attackStep + 1) % 3;
      if (this.attackStep === 2 && this.telegraphRect) {
        this.attackTimer = enraged ? 1.25 : 1.55;
        this.telegraphRect.setPosition(centerX, 366).setSize(680, 16).setFillStyle(0x67e8f9, 0.38).setVisible(true);
        this.scene.time.delayedCall(500, () => {
          if (!this.active || this.defeated || !this.telegraphRect) return;
          this.telegraphRect.setVisible(false);
          for (let x = this.arenaLeft + 40; x < this.arenaRight - 40; x += 80) {
            this.projectiles.spawnEnemyBullet(x, 366, -210, 0, 'proj_enemy_big');
            this.projectiles.spawnEnemyBullet(x, 366, 210, 0, 'proj_enemy_big');
          }
        });
      } else if (this.attackStep === 1) {
        this.attackTimer = enraged ? 0.72 : 0.95;
        const ang = Math.atan2(playerY - 24 - boss.y, playerX - boss.x);
        const fan = enraged ? [-0.28, -0.14, 0, 0.14, 0.28] : [-0.18, 0, 0.18];
        fan.forEach((off) => {
          this.projectiles.spawnEnemyBullet(
            boss.x,
            boss.y + 18,
            Math.cos(ang + off) * 290,
            Math.sin(ang + off) * 290,
            'proj_enemy_big',
          );
        });
      } else {
        this.attackTimer = enraged ? 0.78 : 1.0;
        const count = enraged ? 3 : 2;
        for (let i = -count; i <= count; i++) {
          this.projectiles.spawnEnemyBullet(boss.x + i * 28, boss.y + 26, i * 65, 250, 'proj_enemy');
        }
      }
    }
  }

  private updateBoss4(dt: number, centerX: number, playerX: number, playerY: number): void {
    void dt;
    const boss = this.mainBody!;
    if (this.hp <= this.maxHp * 0.55 && this.phase === 1) {
      this.phase = 2;
      soundManager.bossWarning();
      this.spawnBossBurst(boss.x, boss.y, 16);
    }

    const enraged = this.phase === 2;
    boss.x = centerX + Math.cos(this.elapsed * (enraged ? 1.65 : 1.15)) * 215;
    boss.y = 264 + Math.sin(this.elapsed * 2.7) * 56;
    boss.setFlipX(playerX > boss.x);

    if (this.attackTimer <= 0) {
      this.attackTimer = enraged ? 0.76 : 1.05;
      this.attackStep = (this.attackStep + 1) % 3;
      if (this.attackStep === 0 && this.telegraphRect) {
        const sweepY = playerY < 320 ? 260 : 356;
        this.telegraphRect.setPosition(centerX, sweepY).setSize(680, 14).setFillStyle(0xe879f9, 0.44).setVisible(true);
        this.scene.time.delayedCall(420, () => {
          if (!this.active || this.defeated || !this.telegraphRect) return;
          this.telegraphRect.setVisible(false);
          const span = enraged ? 3 : 2;
          for (let i = -span; i <= span; i++) {
            const ang = (playerX < boss.x ? Math.PI : 0) + i * 0.14;
            this.projectiles.spawnEnemyBullet(boss.x, boss.y - 20, Math.cos(ang) * 340, Math.sin(ang) * 340, 'proj_enemy_big');
          }
        });
      } else {
        const ang = Math.atan2(playerY - 24 - (boss.y - 24), playerX - boss.x);
        const span = enraged ? 2 : 1;
        for (let i = -span; i <= span; i++) {
          this.projectiles.spawnEnemyBullet(
            boss.x,
            boss.y - 24,
            Math.cos(ang + i * 0.18) * 295,
            Math.sin(ang + i * 0.18) * 295,
            'proj_enemy',
          );
        }
      }
    }
  }

  private updateBoss5(dt: number, centerX: number, playerX: number, playerY: number): void {
    void dt;
    const boss = this.mainBody!;
    if (this.hp <= this.maxHp * 0.55 && this.phase === 1) {
      this.phase = 2;
      soundManager.bossWarning();
      this.spawnBossBurst(boss.x, boss.y, 16);
    }

    const enraged = this.phase === 2;
    boss.x = centerX + Math.sin(this.elapsed * (enraged ? 1.6 : 1.15)) * 190;
    boss.y = 196 + Math.sin(this.elapsed * 2.5) * 38;

    this.subParts.forEach((sp) => {
      if (!sp.active || !sp.getData('isShield')) return;
      const idx = (sp.getData('orbitIdx') as number) || 0;
      const total = (sp.getData('orbitTotal') as number) || 3;
      const ang = this.elapsed * (enraged ? 3.2 : 2.3) + (idx * Math.PI * 2) / total;
      sp.setPosition(boss.x + Math.cos(ang) * 80, boss.y + Math.sin(ang) * 70);
    });

    if (this.attackTimer <= 0) {
      this.attackTimer = enraged ? 0.8 : 1.08;
      this.attackStep = (this.attackStep + 1) % 3;
      if (this.attackStep === 0) {
        const ringCount = enraged ? 12 : 10;
        for (let i = 0; i < ringCount; i++) {
          const ang = this.elapsed + (i * Math.PI * 2) / ringCount;
          this.projectiles.spawnEnemyBullet(boss.x, boss.y, Math.cos(ang) * 235, Math.sin(ang) * 235, 'proj_enemy');
        }
      } else if (this.attackStep === 1) {
        const ang = Math.atan2(playerY - 24 - boss.y, playerX - boss.x);
        [-0.22, 0, 0.22].forEach((off) => {
          this.projectiles.spawnEnemyBullet(boss.x, boss.y, Math.cos(ang + off) * 305, Math.sin(ang + off) * 305, 'proj_enemy_big');
        });
      } else {
        const count = enraged ? 3 : 2;
        for (let i = -count; i <= count; i++) {
          this.projectiles.spawnEnemyBullet(centerX + i * 105, 42, 0, enraged ? 275 : 235, 'proj_enemy_big');
        }
      }
    }
  }

  private updateBoss6(dt: number, centerX: number, playerX: number, playerY: number): void {
    void dt;
    const boss = this.mainBody!;
    if (this.hp <= this.maxHp * 0.55 && this.phase === 1) {
      this.phase = 2;
      soundManager.bossWarning();
      this.spawnBossBurst(boss.x, boss.y, 16);
    }
    const enraged = this.phase === 2;
    boss.x = centerX + Math.sin(this.elapsed * (enraged ? 1.3 : 0.95)) * 210;
    boss.y = 142 + Math.sin(this.elapsed * 2.1) * 20;

    if (this.attackTimer <= 0) {
      this.attackTimer = enraged ? 0.72 : 0.98;
      this.attackStep = (this.attackStep + 1) % 3;
      if (this.attackStep === 0) {
        const ang = Math.atan2(playerY - 24 - boss.y, playerX - boss.x);
        const fan = enraged ? [-0.3, -0.15, 0, 0.15, 0.3] : [-0.2, 0, 0.2];
        fan.forEach((off) => {
          this.projectiles.spawnEnemyBullet(boss.x, boss.y + 18, Math.cos(ang + off) * 285, Math.sin(ang + off) * 285, 'proj_enemy_big');
        });
      } else if (this.attackStep === 1) {
        for (let i = -2; i <= 2; i++) {
          this.projectiles.spawnEnemyBullet(boss.x - 42, boss.y + 8, -240, 120 + i * 45, 'proj_enemy_big');
          this.projectiles.spawnEnemyBullet(boss.x + 42, boss.y + 8, 240, 120 + i * 45, 'proj_enemy_big');
        }
      } else {
        this.projectiles.spawnEnemyBullet(boss.x, boss.y + 32, -135, 195, 'proj_enemy_big', 220);
        this.projectiles.spawnEnemyBullet(boss.x, boss.y + 32, 0, 210, 'proj_enemy_big', 220);
        this.projectiles.spawnEnemyBullet(boss.x, boss.y + 32, 135, 195, 'proj_enemy_big', 220);
      }
    }
  }

  private updateBoss7(dt: number, centerX: number, playerX: number, playerY: number): void {
    void dt;
    const boss = this.mainBody!;
    if (this.hp <= this.maxHp * 0.55 && this.phase === 1) {
      this.phase = 2;
      soundManager.bossWarning();
      this.spawnBossBurst(boss.x, boss.y, 16);
    }

    const enraged = this.phase === 2;
    const speed = enraged ? 2.15 : 1.45;
    boss.x = centerX + Math.sin(this.elapsed * speed) * 220;
    boss.y = 212 + Math.sin(this.elapsed * 2.7) * 62;
    boss.setFlipX(playerX > boss.x);

    if (this.attackTimer <= 0) {
      this.attackTimer = enraged ? 0.68 : 0.98;
      this.attackStep = (this.attackStep + 1) % 3;

      if (this.attackStep === 0) {
        const rays = enraged ? 12 : 8;
        for (let i = 0; i < rays; i++) {
          const a = this.elapsed + (i * Math.PI * 2) / rays;
          this.projectiles.spawnEnemyBullet(boss.x, boss.y, Math.cos(a) * 255, Math.sin(a) * 255, 'proj_acid');
        }
      } else {
        const ang = Math.atan2(playerY - 24 - boss.y, playerX - boss.x);
        const fan = enraged ? [-0.34, -0.17, 0, 0.17, 0.34] : [-0.24, -0.08, 0.08, 0.24];
        fan.forEach((off) => {
          this.projectiles.spawnEnemyBullet(
            boss.x,
            boss.y,
            Math.cos(ang + off) * 305,
            Math.sin(ang + off) * 305,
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
      boss.setScale(0.42);
      (boss.body as Phaser.Physics.Arcade.Body).setSize(200, 200, true);
      boss.setPosition(centerX, 200);
      soundManager.explosion(true);
      soundManager.bossWarning();
    }

    if (this.phase === 1) {
      boss.x = centerX + Math.sin(this.elapsed * 1.35) * 215;
      boss.y = 314;
      boss.setFlipX(playerX > boss.x);
    } else {
      boss.x = centerX + Math.sin(this.elapsed * 1.95) * 230;
      boss.y = 195 + Math.cos(this.elapsed * 2.9) * 78;
      boss.rotation += dt * 1.9;
    }

    if (this.attackTimer <= 0) {
      this.attackTimer = this.phase === 2 ? 0.68 : 0.96;
      this.attackStep = (this.attackStep + 1) % 3;
      if (this.phase === 1) {
        if (this.attackStep === 0) {
          for (let i = -3; i <= 3; i++) {
            this.projectiles.spawnEnemyBullet(boss.x + i * 16, boss.y - 54, i * 85, -255, 'proj_enemy_big', 410);
          }
        } else {
          const ang = Math.atan2(playerY - 24 - boss.y, playerX - boss.x);
          for (let i = -2; i <= 2; i++) {
            this.projectiles.spawnEnemyBullet(
              boss.x,
              boss.y - 16,
              Math.cos(ang + i * 0.16) * 320,
              Math.sin(ang + i * 0.16) * 320,
              'proj_enemy',
            );
          }
        }
      } else {
        if (this.attackStep === 0) {
          const ang = Math.atan2(playerY - 24 - boss.y, playerX - boss.x);
          for (let i = -2; i <= 2; i++) {
            this.projectiles.spawnEnemyBullet(
              boss.x,
              boss.y,
              Math.cos(ang + i * 0.14) * 340,
              Math.sin(ang + i * 0.14) * 340,
              'proj_enemy_big',
            );
          }
        } else {
          for (let i = 0; i < 12; i++) {
            const ang = this.elapsed * 1.6 + (i * Math.PI * 2) / 12;
            this.projectiles.spawnEnemyBullet(boss.x, boss.y, Math.cos(ang) * 235, Math.sin(ang) * 235, 'proj_enemy');
          }
        }
      }
    }
  }

  private updateBossHydroGuardian(dt: number, centerX: number, playerX: number, playerY: number): void {
    const boss = this.mainBody!;
    const leftAlive = Boolean(this.hydroLeftPod && this.hydroLeftPod.active);
    const rightAlive = Boolean(this.hydroRightPod && this.hydroRightPod.active);
    const podsAlive = (leftAlive ? 1 : 0) + (rightAlive ? 1 : 0);

    // Phase 2 triggers at <=55% HP OR as soon as both destructible shoulder pods are destroyed!
    if ((this.hp <= this.maxHp * 0.55 || podsAlive === 0) && this.phase === 1) {
      this.phase = 2;
      soundManager.bossWarning();
      this.spawnBossBurst(boss.x, boss.y, 18);
    }
    const enraged = this.phase === 2;

    // Update arcing hydro-mortars: burst into lateral floor splash shots on hitting deck y=394
    for (let i = this.hydroMortars.length - 1; i >= 0; i--) {
      const m = this.hydroMortars[i];
      if (!m.active) {
        this.hydroMortars.splice(i, 1);
        continue;
      }
      if (m.y >= 390) {
        const mx = Phaser.Math.Clamp(m.x, this.arenaLeft + 24, this.arenaRight - 24);
        this.spawnBossBurst(mx, 392, 8);
        soundManager.explosion(false);
        this.projectiles.spawnEnemyBullet(mx - 12, 382, -195, -55, 'proj_enemy', 140);
        this.projectiles.spawnEnemyBullet(mx + 12, 382, 195, -55, 'proj_enemy', 140);
        m.destroy();
        this.hydroMortars.splice(i, 1);
      }
    }

    if (this.hydroBeamGfx) {
      this.hydroBeamGfx.clear();
    }

    // Core is exposed during core_exposed window OR permanently vulnerable in Phase 2 when not firing beam
    this.coreExposed = this.hydroState === 'core_exposed' || (podsAlive === 0 && this.hydroState !== 'beam_sweep');

    if (this.hydroState === 'hover') {
      const driftSpeed = enraged ? 1.45 : 1.05;
      const targetX = centerX + Math.sin(this.elapsed * driftSpeed) * 185;
      const targetY = 128 + Math.cos(this.elapsed * 2.1) * 18;
      boss.x = Phaser.Math.Linear(boss.x, targetX, Math.min(1, dt * 5));
      boss.y = Phaser.Math.Linear(boss.y, targetY, Math.min(1, dt * 5));

      if (this.attackTimer <= 0) {
        const step = this.hydroCycleIdx % 3;
        this.hydroCycleIdx++;
        if (step === 0) {
          // Attack 1: Sweeping Hydro-Plasma Beam
          this.hydroState = 'telegraph_beam';
          this.hydroStateTimer = enraged ? 0.65 : 0.8;
          this.hydroBeamDir = playerX >= boss.x ? -1 : 1;
          this.hydroBeamAngle = this.hydroBeamDir > 0 ? Math.PI * 0.24 : Math.PI * 0.76;
          soundManager.sniperLock();
        } else if (step === 1) {
          // Attack 2: Aimed Hydro-Mortar Volley from surviving shoulder pods (or core in Phase 2)
          this.hydroState = 'mortar_volley';
          this.hydroStateTimer = 0.55;
          const sources: Array<{ x: number; y: number }> = [];
          if (leftAlive && this.hydroLeftPod) sources.push({ x: this.hydroLeftPod.x, y: this.hydroLeftPod.y + 18 });
          if (rightAlive && this.hydroRightPod) sources.push({ x: this.hydroRightPod.x, y: this.hydroRightPod.y + 18 });
          if (sources.length === 0) sources.push({ x: boss.x, y: boss.y + 20 });

          sources.forEach((src) => {
            const count = enraged ? 2 : 1;
            for (let k = 0; k < count; k++) {
              const targetXOff = playerX + (k === 0 ? 0 : (Math.random() > 0.5 ? 110 : -110));
              const vx = Phaser.Math.Clamp((targetXOff - src.x) * 0.72, -260, 260);
              const shell = this.projectiles.spawnEnemyBullet(src.x, src.y, vx, -195 - k * 35, 'proj_boss_bomb', 420);
              this.hydroMortars.push(shell);
            }
          });
          soundManager.bossBomb();
        } else {
          // Attack 3: Twin Pod Turbine Crossfire
          const ang = Math.atan2(playerY - 24 - boss.y, playerX - boss.x);
          const spd = enraged ? 315 : 270;
          if (leftAlive && this.hydroLeftPod) {
            [-0.14, 0.14].forEach((off) => {
              this.projectiles.spawnEnemyBullet(
                this.hydroLeftPod!.x,
                this.hydroLeftPod!.y + 22,
                Math.cos(ang + off) * spd,
                Math.sin(ang + off) * spd,
                'proj_enemy_big',
              );
            });
          }
          if (rightAlive && this.hydroRightPod) {
            [-0.14, 0.14].forEach((off) => {
              this.projectiles.spawnEnemyBullet(
                this.hydroRightPod!.x,
                this.hydroRightPod!.y + 22,
                Math.cos(ang + off) * spd,
                Math.sin(ang + off) * spd,
                'proj_enemy_big',
              );
            });
          }
          if (podsAlive === 0) {
            [-0.26, -0.13, 0, 0.13, 0.26].forEach((off) => {
              this.projectiles.spawnEnemyBullet(
                boss.x,
                boss.y + 18,
                Math.cos(ang + off) * spd,
                Math.sin(ang + off) * spd,
                'proj_enemy_big',
              );
            });
          }
          soundManager.shoot('laser');
          this.attackTimer = enraged ? 0.9 : 1.15;
        }
      }
    } else if (this.hydroState === 'telegraph_beam') {
      // Lock near top center and show converging laser telegraph sightline
      boss.x = Phaser.Math.Linear(boss.x, centerX, Math.min(1, dt * 6));
      boss.y = Phaser.Math.Linear(boss.y, 122, Math.min(1, dt * 6));
      this.hydroStateTimer -= dt;
      if (this.hydroBeamGfx) {
        const blink = Math.floor(this.scene.time.now / 60) % 2 === 0;
        const ox = boss.x;
        const oy = boss.y + 10;
        const ex = ox + Math.cos(this.hydroBeamAngle) * 520;
        const ey = oy + Math.sin(this.hydroBeamAngle) * 520;
        this.hydroBeamGfx.lineStyle(blink ? 4 : 2, blink ? 0xfef08a : 0xef4444, 0.85);
        this.hydroBeamGfx.beginPath();
        this.hydroBeamGfx.moveTo(ox, oy);
        this.hydroBeamGfx.lineTo(ex, ey);
        this.hydroBeamGfx.strokePath();
      }
      if (this.hydroStateTimer <= 0) {
        this.hydroState = 'beam_sweep';
        this.hydroStateTimer = enraged ? 1.45 : 1.6;
        soundManager.beamSweep();
      }
    } else if (this.hydroState === 'beam_sweep') {
      const total = enraged ? 1.45 : 1.6;
      const sweepRate = (Math.PI * 0.52) / total;
      this.hydroBeamAngle += this.hydroBeamDir * sweepRate * dt;
      this.hydroStateTimer -= dt;

      if (this.hydroBeamGfx) {
        const ox = boss.x;
        const oy = boss.y + 10;
        const ex = ox + Math.cos(this.hydroBeamAngle) * 520;
        const ey = oy + Math.sin(this.hydroBeamAngle) * 520;
        // Outer cyan hydro-plasma aura
        this.hydroBeamGfx.lineStyle(18, 0x22d3ee, 0.42);
        this.hydroBeamGfx.beginPath();
        this.hydroBeamGfx.moveTo(ox, oy);
        this.hydroBeamGfx.lineTo(ex, ey);
        this.hydroBeamGfx.strokePath();
        // Inner bright white-gold core beam
        this.hydroBeamGfx.lineStyle(7, 0xfef08a, 0.95);
        this.hydroBeamGfx.beginPath();
        this.hydroBeamGfx.moveTo(ox, oy);
        this.hydroBeamGfx.lineTo(ex, ey);
        this.hydroBeamGfx.strokePath();
      }

      if (this.hydroStateTimer <= 0) {
        // After beam sweep, core overheats and drops its shield for a high-reward vulnerability window!
        this.hydroState = 'core_exposed';
        this.hydroStateTimer = enraged ? 2.1 : 2.5;
        soundManager.weakPointHit();
      }
    } else if (this.hydroState === 'mortar_volley') {
      this.hydroStateTimer -= dt;
      if (this.hydroStateTimer <= 0) {
        this.hydroState = 'hover';
        this.attackTimer = enraged ? 0.85 : 1.1;
      }
    } else if (this.hydroState === 'core_exposed') {
      // Lower slightly and vent steam/sparks while glowing core takes 2x CRIT damage!
      boss.y = Phaser.Math.Linear(boss.y, 174, Math.min(1, dt * 4.5));
      boss.x = centerX + Math.sin(this.elapsed * 22) * 3;
      this.hydroStateTimer -= dt;
      if (this.hydroStateTimer <= 0) {
        this.hydroState = 'hover';
        this.attackTimer = enraged ? 0.75 : 1.0;
      }
    }

    // Sync Shoulder Weak-Point Pods to main body wings
    if (this.hydroLeftPod && this.hydroLeftPod.active) {
      this.hydroLeftPod.setPosition(boss.x - 86, boss.y + 30 + Math.sin(this.elapsed * 5) * 3);
    }
    if (this.hydroRightPod && this.hydroRightPod.active) {
      this.hydroRightPod.setPosition(boss.x + 86, boss.y + 30 + Math.cos(this.elapsed * 5) * 3);
    }

    // Sync cyan energy barrier ring when shielded vs golden exposed reticle
    if (this.hydroShieldRing && this.hydroShieldRing.active) {
      const shielded = podsAlive > 0 && !this.coreExposed;
      this.hydroShieldRing
        .setPosition(boss.x, boss.y + 4)
        .setScale(1 + Math.sin(this.elapsed * 8) * 0.06)
        .setVisible(shielded);
    }
  }

  public damagePart(
    part: Phaser.Physics.Arcade.Sprite,
    dmg: number,
  ): { defeated: boolean; crit: boolean; armored: boolean; podDestroyed: boolean } {
    if (!this.active || this.defeated) {
      return { defeated: false, crit: false, armored: false, podDestroyed: false };
    }
    if (!part.getData('damageable')) {
      soundManager.shieldHit();
      return { defeated: false, crit: false, armored: true, podDestroyed: false };
    }

    let crit = false;
    let armored = false;
    let podDestroyed = false;

    if (part.getData('isWeakPod')) {
      // Destructible Stage 3 shoulder weak-point pod: takes 1.25x damage + huge bonus when destroyed!
      const dealt = dmg * 1.25;
      const pHp = ((part.getData('partHp') as number) || 1) - dealt;
      part.setData('partHp', pHp);
      part.setTint(0xfef08a).setTintMode(Phaser.TintModes.FILL);
      part.setData('flashUntil', this.scene.time.now + 75);
      this.hp = Math.max(0, this.hp - dealt * 0.85);
      crit = true;
      soundManager.weakPointHit();
      if (pHp <= 0) {
        podDestroyed = true;
        this.hp = Math.max(0, this.hp - 18); // Structural shock bonus!
        this.spawnBossBurst(part.x, part.y, 18);
        soundManager.explosion(true);
        part.destroy();
      }
    } else if (part.getData('isTurret') || part.getData('isShield')) {
      part.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      part.setData('flashUntil', this.scene.time.now + 70);
      soundManager.enemyHit();
      const pHp = ((part.getData('partHp') as number) || 1) - dmg;
      part.setData('partHp', pHp);
      this.hp = Math.max(0, this.hp - dmg * 0.5);
      if (pHp <= 0) {
        podDestroyed = true;
        this.spawnBossBurst(part.x, part.y, 12);
        soundManager.explosion(true);
        part.destroy();
      }
    } else {
      // Main body hit: check if Stage 3 core is shielded OR if campaign-wide weak-point core is EXPOSED!
      const stage3Shielded =
        this.archetype === 9 &&
        !this.coreExposed &&
        Boolean((this.hydroLeftPod && this.hydroLeftPod.active) || (this.hydroRightPod && this.hydroRightPod.active));

      if (stage3Shielded) {
        armored = true;
        this.hp = Math.max(0, this.hp - dmg * 0.45);
        part.setTint(0x38bdf8).setTintMode(Phaser.TintModes.MULTIPLY);
        part.setData('flashUntil', this.scene.time.now + 65);
        soundManager.shieldHit();
      } else if (this.coreExposed) {
        crit = true;
        const mult = this.archetype === 9 ? 2.0 : 1.75;
        this.hp = Math.max(0, this.hp - dmg * mult);
        part.setTint(0xfef08a).setTintMode(Phaser.TintModes.FILL);
        part.setData('flashUntil', this.scene.time.now + 75);
        soundManager.weakPointHit();
      } else {
        this.hp = Math.max(0, this.hp - dmg);
        part.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
        part.setData('flashUntil', this.scene.time.now + 70);
        soundManager.enemyHit();
      }
    }

    if (this.hp <= 0 && !this.defeated) {
      this.triggerDefeatSequence();
      return { defeated: true, crit, armored, podDestroyed };
    }
    return { defeated: false, crit, armored, podDestroyed };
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
    this.coreExposed = false;
    if (this.telegraphRect) this.telegraphRect.setVisible(false);
    if (this.weakCoreRing) this.weakCoreRing.setVisible(false);
    if (this.hydroShieldRing) this.hydroShieldRing.setVisible(false);
    if (this.hydroBeamGfx) this.hydroBeamGfx.clear();
    this.hydroMortars.forEach((m) => m.active && m.destroy());
    this.hydroMortars = [];
    if (this.dragonSwoopWarning) this.dragonSwoopWarning.setVisible(false);
    if (this.dragonMouthGlow) this.dragonMouthGlow.setVisible(false);
    this.dragonFireballs.forEach((fb) => fb.active && fb.destroy());
    this.dragonFireballs = [];
    this.dragonFloorFires.forEach((ff) => ff.sprite.destroy());
    this.dragonFloorFires = [];
    this.projectiles.enemyBullets.clear(true, true);
    this.callbacks?.onClearMinions?.();
    soundManager.bossDefeat();

    const bx = this.mainBody?.x ?? (this.arenaLeft + this.arenaRight) * 0.5;
    const by = this.mainBody?.y ?? 260;

    if (this.archetype === 2 && this.mainBody) {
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
        const cb = this.callbacks?.onDefeated;
        this.clearAll();
        cb?.();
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
      const cb = this.callbacks?.onDefeated;
      this.clearAll();
      cb?.();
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
    this.coreExposed = false;
    this.subParts = [];
    this.mainBody = null;
    this.hydroLeftPod = null;
    this.hydroRightPod = null;
    if (this.weakCoreRing) {
      this.weakCoreRing.destroy();
      this.weakCoreRing = null;
    }
    if (this.hydroShieldRing) {
      this.hydroShieldRing.destroy();
      this.hydroShieldRing = null;
    }
    if (this.hydroBeamGfx) {
      this.hydroBeamGfx.destroy();
      this.hydroBeamGfx = null;
    }
    this.hydroMortars.forEach((m) => m.active && m.destroy());
    this.hydroMortars = [];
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
