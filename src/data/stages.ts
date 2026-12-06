import {
  AmbushDef,
  BarrelDef,
  BridgeDef,
  EnemyKind,
  EnemySpawnDef,
  HazardDef,
  HazardKind,
  HoverbikeZoneDef,
  LandmineDef,
  MiniBossDef,
  PlatformDef,
  PowerUpCode,
  ScriptedSupplyPodDef,
  StageBgmTrack,
  StageConfig,
  StageMotif,
  StagePalette,
} from '../types';

interface HorizontalBlueprint {
  id: number;
  name: string;
  subtitle: string;
  bossName: string;
  bossSubtitle: string;
  length: number;
  bgKey: string;
  bgmTrack: StageBgmTrack;
  musicRate: number;
  motif: StageMotif;
  palette: StagePalette;
  frictionMultiplier?: number;
  windForceX?: number;
  seed: number;
  enemyPool: EnemyKind[];
  hazardKind?: HazardKind | 'none';
  pitHazard?: 'magma' | 'acid' | 'none';
  hasBridges?: boolean;
  hasHoverbike?: boolean;
  miniBossName: string;
  miniBossSub: string;
  miniBossKind: MiniBossDef['kind'];
  ambushSub: string;
  weapons: [PowerUpCode, PowerUpCode, PowerUpCode, PowerUpCode];
}

interface VerticalBlueprint {
  id: number;
  name: string;
  subtitle: string;
  bossName: string;
  bossSubtitle: string;
  worldHeight: number;
  bgKey: string;
  bgmTrack: StageBgmTrack;
  musicRate: number;
  motif: StageMotif;
  palette: StagePalette;
  frictionMultiplier?: number;
  windForceX?: number;
  seed: number;
  enemyPool: EnemyKind[];
  hazardKind?: 'steam' | 'laser_gate' | 'none';
  miniBossName: string;
  miniBossSub: string;
  miniBossKind: MiniBossDef['kind'];
  weapons: [PowerUpCode, PowerUpCode, PowerUpCode, PowerUpCode];
}

function makeRng(seed: number): () => number {
  let s = (seed * 1664525 + 1013904223) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildHorizontalStage(bp: HorizontalBlueprint): StageConfig {
  const rng = makeRng(bp.seed);
  // Double stage length so every stage feels substantial and rewarding
  const length = bp.length * 2;
  const arenaX = length - 760;
  const icy = (bp.frictionMultiplier ?? 1) < 0.5;
  // Ensure later stages introduce timed laser/steam hazards even if base blueprint was none
  const hazardKind: HazardKind | 'none' =
    bp.hazardKind && bp.hazardKind !== 'none' ? bp.hazardKind : bp.id >= 4 ? (bp.id % 2 === 0 ? 'laser_gate' : 'steam') : 'none';
  const pitHazard = bp.pitHazard ?? 'none';

  const groundSegments: Array<{ x: number; w: number; y: number }> = [];
  const bridges: BridgeDef[] = [];
  const landmines: LandmineDef[] = [];
  const barrels: BarrelDef[] = [];
  const platforms: PlatformDef[] = [];
  const hazards: HazardDef[] = [];
  const enemies: EnemySpawnDef[] = [];

  // Zone layout across [0 .. arenaX] with deliberate pacing (no enemy spam)
  let curX = 0;
  let zoneIdx = 0;
  const elevations = [396, 396, 364, 396, 332, 364, 396];
  const ambushX = Math.round(arenaX * 0.28);
  const miniBossX = Math.round(arenaX * 0.54);
  let ambushSegY = 396;

  while (curX < arenaX - 240) {
    const isAmbushZone = curX <= ambushX && curX + 920 >= ambushX;
    const isMiniBossZone = curX <= miniBossX && curX + 960 >= miniBossX;
    const segW = isAmbushZone || isMiniBossZone ? 896 : Math.round((576 + rng() * 320) / 32) * 32;
    const clampedW = Math.min(segW, arenaX - 160 - curX);
    if (clampedW < 256) break;

    const elevY =
      zoneIdx === 0 ? 396 : isAmbushZone || isMiniBossZone ? 364 : elevations[(zoneIdx + bp.id) % elevations.length];
    if (isAmbushZone) ambushSegY = elevY;
    groundSegments.push({ x: curX, w: clampedW, y: elevY });

    // Landmines (tactical placement, not cluttered)
    if (clampedW >= 440 && (zoneIdx % 2 === 1 || bp.id >= 8)) {
      const lmCount = bp.id >= 14 ? 2 : 1;
      for (let m = 0; m < lmCount; m++) {
        landmines.push({
          x: Math.round(curX + 185 + m * 250 + rng() * 80),
          y: elevY,
        });
      }
    }

    // Explosive hazard barrels placed near cover/enemy positions for tactical chain-kills
    if (zoneIdx >= 1 && clampedW >= 420 && rng() > 0.35) {
      barrels.push({
        x: Math.round(curX + 220 + rng() * (clampedW - 360)),
        y: elevY,
      });
    }

    // Elevated platforms (mix of standard, moving, and crumbling ledges + sniper perches)
    const platCount = isAmbushZone || isMiniBossZone ? 3 : 2 + (clampedW > 720 ? 1 : 0);
    let sniperPlacedInZone = false;
    for (let p = 0; p < platCount; p++) {
      const px = Math.round(curX + 96 + p * Math.floor((clampedW - 180) / platCount));
      const py = elevY - (p % 2 === 0 ? 92 : 156);
      const pw = p === 1 && (isAmbushZone || isMiniBossZone) ? 224 : 160;
      const isMoving = !isAmbushZone && !isMiniBossZone && zoneIdx >= 1 && p === platCount - 1 && rng() > 0.58;
      const isCrumbling =
        !isMoving && !isAmbushZone && !isMiniBossZone && zoneIdx >= 2 && p === 0 && rng() > 0.56;
      const moving = isMoving
        ? { dx: rng() > 0.5 ? 56 : 0, dy: rng() > 0.5 ? 0 : 40, speed: 62 + (bp.id % 5) * 4 }
        : undefined;
      platforms.push({ x: px, y: py, w: pw, oneWay: true, icy, crumbling: isCrumbling, moving });

      // High-ground Sniper Perch or tactical platform defender (capped to prevent spam)
      const isHighPerch = p % 2 === 1 && !isMoving && !isCrumbling;
      if (isHighPerch && !sniperPlacedInZone && zoneIdx >= 1 && (bp.id >= 2 || zoneIdx >= 4) && rng() > 0.42) {
        sniperPlacedInZone = true;
        enemies.push({ kind: 'sniper', x: px + Math.floor(pw * 0.55), y: py });
      } else if (!isCrumbling && rng() > 0.56) {
        const kind = bp.enemyPool[Math.floor(rng() * bp.enemyPool.length)];
        if (kind === 'drone' || kind === 'jetpack') {
          enemies.push({ kind, x: px + Math.floor(pw * 0.5), y: Math.max(135, py - 42), patrolWidth: 160 });
        } else if (kind === 'turret' || kind === 'bio_pod') {
          enemies.push({ kind, x: px + Math.floor(pw * 0.5), y: py });
        } else {
          enemies.push({ kind, x: px + Math.floor(pw * 0.5), y: py, patrolWidth: Math.max(96, pw - 32) });
        }
      }
    }

    // Ground enemies along the segment (strictly 1-2 per segment, well-spaced — no screen flooding!)
    const groundEnemies = clampedW >= 680 ? 2 : 1;
    for (let g = 0; g < groundEnemies; g++) {
      const gx = Math.round(curX + 190 + g * 310 + rng() * 65);
      if (gx < curX + clampedW - 65 && curX > 80) {
        const groundPool = bp.enemyPool.filter((k) => k !== 'turret');
        const kind = groundPool[Math.floor(rng() * groundPool.length)] ?? 'trooper';
        const ey = kind === 'drone' || kind === 'jetpack' ? elevY - 175 : elevY;
        enemies.push({ kind, x: gx, y: ey, patrolWidth: 150 });
      }
    }

    // Timed hazards (steam vents or laser gates)
    if (hazardKind !== 'none' && zoneIdx >= 1 && rng() > 0.28) {
      const hx = Math.round(curX + clampedW * 0.54);
      const period = Math.max(1550, 2450 - bp.id * 35);
      if (hazardKind === 'steam') {
        hazards.push({ kind: 'steam', x: hx, y: elevY - 88, w: 40, h: 88, periodMs: period });
      } else if (hazardKind === 'laser_gate') {
        hazards.push({ kind: 'laser_gate', x: hx, y: elevY - 96, w: 20, h: 96, periodMs: period });
      }
    }

    curX += clampedW;

    // Gap / Bridge / Pit Hazard between segments
    const remaining = arenaX - 120 - curX;
    if (remaining > 380) {
      const useBridge = bp.hasBridges && (zoneIdx === 1 || zoneIdx === 4 || zoneIdx === 8 || zoneIdx === 12);
      if (useBridge) {
        const segs = 7 + (zoneIdx % 2);
        const bw = segs * 64;
        if (curX + bw < arenaX - 180) {
          bridges.push({ x: curX, y: elevY, segments: segs, segmentWidth: 64 });
          if (pitHazard === 'magma' || pitHazard === 'acid') {
            hazards.push({ kind: pitHazard, x: curX, y: 404, w: bw, h: 46 });
          }
          enemies.push({ kind: 'drone', x: curX + Math.floor(bw * 0.5), y: 185, patrolWidth: 160 });
          curX += bw;
        }
      } else {
        const gapW = Math.round((160 + rng() * 96) / 32) * 32;
        if (pitHazard === 'magma' || pitHazard === 'acid') {
          hazards.push({ kind: pitHazard, x: curX, y: 404, w: gapW, h: 46 });
        }
        if (gapW >= 192) {
          const crumbGap = zoneIdx >= 3 && rng() > 0.58;
          platforms.push({
            x: curX + 24,
            y: elevY - 56,
            w: 128,
            oneWay: true,
            icy,
            crumbling: crumbGap,
            moving: !crumbGap && rng() > 0.5 ? { dx: 48, dy: 0, speed: 64 } : undefined,
          });
        }
        curX += gapW;
      }
    } else {
      curX += 128;
    }

    zoneIdx++;
  }

  // Final pre-boss approach & Boss Arena floor
  if (curX < arenaX - 64) {
    groundSegments.push({ x: curX, w: arenaX - 64 - curX, y: 396 });
  }
  groundSegments.push({ x: arenaX - 60, w: length - (arenaX - 60), y: 396 });

  const arenaPlatforms: PlatformDef[] = [
    { x: arenaX + 40, y: 304, w: 128, oneWay: true, icy },
    { x: arenaX + 540, y: 304, w: 128, oneWay: true, icy },
  ];
  if (bp.id % 3 === 0) {
    arenaPlatforms.push({ x: arenaX + 290, y: 244, w: 128, oneWay: true, icy });
  }

  const supplyPods: ScriptedSupplyPodDef[] = [
    { x: Math.round(arenaX * 0.08), y: 118, code: bp.weapons[0] },
    { x: Math.round(arenaX * 0.21), y: 112, code: bp.weapons[1] },
    { x: Math.round(arenaX * 0.35), y: 116, code: 'B' },
    { x: Math.round(arenaX * 0.48), y: 114, code: bp.weapons[2] },
    { x: Math.round(arenaX * 0.63), y: 110, code: bp.weapons[0] },
    { x: Math.round(arenaX * 0.76), y: 114, code: 'B' },
    { x: Math.round(arenaX * 0.88), y: 112, code: bp.weapons[3] },
    { x: Math.round(arenaX * 0.95), y: 116, code: bp.weapons[1] },
  ];

  const hoverbikeZone: HoverbikeZoneDef | undefined = bp.hasHoverbike
    ? { startX: Math.round(arenaX * 0.14), endX: Math.round(arenaX * 0.27) }
    : undefined;

  const miniBoss: MiniBossDef = {
    triggerX: miniBossX,
    name: bp.miniBossName,
    subtitle: bp.miniBossSub,
    kind: bp.miniBossKind,
    hp: 38 + bp.id * 3,
  };

  const ambush: AmbushDef = {
    triggerX: ambushX,
    title: 'TACTICAL AMBUSH',
    subtitle: bp.ambushSub,
    spawns: [
      { kind: bp.enemyPool[0] ?? 'trooper', x: ambushX - 80, y: ambushSegY, patrolWidth: 130 },
      { kind: bp.id >= 2 ? 'sniper' : 'jetpack', x: ambushX + 210, y: bp.id >= 2 ? ambushSegY - 92 : 165 },
      { kind: bp.enemyPool[bp.enemyPool.length - 1] ?? 'elite_mech', x: ambushX + 360, y: ambushSegY, patrolWidth: 140 },
    ],
  };

  return {
    id: bp.id,
    name: bp.name,
    subtitle: bp.subtitle,
    bossName: bp.bossName,
    bossSubtitle: bp.bossSubtitle,
    direction: 'horizontal',
    length,
    worldHeight: 450,
    arenaX,
    arenaY: 0,
    bgKey: bp.bgKey,
    bgmTrack: bp.bgmTrack,
    musicRate: bp.musicRate,
    palette: bp.palette,
    motif: bp.motif,
    frictionMultiplier: bp.frictionMultiplier ?? 1.0,
    windForceX: bp.windForceX ?? 0,
    groundSegments,
    bridges,
    landmines,
    barrels,
    platforms,
    hazards,
    enemies,
    supplyPods,
    bombPickup: { x: Math.round(arenaX * 0.36), y: 204 },
    bombPickups: [
      { x: Math.round(arenaX * 0.34), y: 204 },
      { x: Math.round(arenaX * 0.74), y: 204 },
    ],
    ambush,
    miniBoss,
    hoverbikeZone,
    arenaPlatforms,
  };
}

function buildVerticalStage(bp: VerticalBlueprint): StageConfig {
  const rng = makeRng(bp.seed);
  const length = 800;
  // Nearly double vertical climb height so vertical stages feel epic and rewarding
  const worldHeight = Math.round((bp.worldHeight * 1.9) / 32) * 32;
  const icy = (bp.frictionMultiplier ?? 1) < 0.5;
  const startFloorY = worldHeight - 54;
  const bossFloorY = 396;

  // Solid bottom floor only (boss arena floor at y=396 uses one-way decks so hero climbs up into it!)
  const groundSegments = [{ x: 0, w: length, y: startFloorY }];
  const platforms: PlatformDef[] = [];
  const landmines: LandmineDef[] = [];
  const barrels: BarrelDef[] = [];
  const hazards: HazardDef[] = [];
  const enemies: EnemySpawnDef[] = [];

  // Climb from startFloorY - 76 upward to bossFloorY + 72
  const tierStep = 76;
  let tierY = startFloorY - tierStep;
  let tierIdx = 0;

  while (tierY > bossFloorY + 58) {
    const pattern = tierIdx % 4;
    if (pattern === 0) {
      // Left & Right split ledges (one may crumble on higher tiers)
      const crumbSide = tierIdx >= 4 && rng() > 0.62 ? (rng() > 0.5 ? 'left' : 'right') : 'none';
      platforms.push({ x: 48, y: tierY, w: 192, oneWay: true, icy, crumbling: crumbSide === 'left' });
      platforms.push({ x: 560, y: tierY, w: 192, oneWay: true, icy, crumbling: crumbSide === 'right' });
      if (tierIdx > 1 && rng() > 0.45) {
        const useSniper = tierIdx >= 3 && rng() > 0.55;
        const k: EnemyKind = useSniper ? 'sniper' : bp.enemyPool[Math.floor(rng() * bp.enemyPool.length)];
        const ex = crumbSide === 'left' ? 656 : crumbSide === 'right' ? 144 : rng() > 0.5 ? 144 : 656;
        enemies.push({
          kind: k,
          x: ex,
          y: k === 'drone' || k === 'jetpack' ? tierY - 46 : tierY,
          patrolWidth: 120,
        });
      }
    } else if (pattern === 1) {
      // Center bridge ledge (with occasional horizontal moving lift)
      const moving = tierIdx >= 3 && rng() > 0.55 ? { dx: 72, dy: 0, speed: 65 } : undefined;
      platforms.push({ x: 272, y: tierY, w: 256, oneWay: true, icy, moving });
      if (!moving && rng() > 0.52) {
        landmines.push({ x: 400 + Math.round((rng() - 0.5) * 80), y: tierY });
      }
      if (!moving && rng() > 0.62) {
        barrels.push({ x: 320 + Math.round(rng() * 160), y: tierY });
      }
      if (rng() > 0.48) {
        const k = bp.enemyPool[Math.floor(rng() * bp.enemyPool.length)];
        enemies.push({
          kind: k,
          x: 400,
          y: k === 'drone' || k === 'jetpack' ? tierY - 42 : tierY,
          patrolWidth: 160,
        });
      }
    } else if (pattern === 2) {
      // Staggered dual mid-inner ledges
      platforms.push({ x: 112, y: tierY, w: 192, oneWay: true, icy });
      platforms.push({ x: 496, y: tierY, w: 192, oneWay: true, icy });
      if (bp.hazardKind && bp.hazardKind !== 'none' && rng() > 0.44) {
        const hx = rng() > 0.5 ? 190 : 580;
        const period = Math.max(1650, 2250 - bp.id * 25);
        if (bp.hazardKind === 'steam') {
          hazards.push({ kind: 'steam', x: hx, y: tierY - 82, w: 36, h: 82, periodMs: period });
        } else {
          hazards.push({ kind: 'laser_gate', x: hx, y: tierY - 88, w: 20, h: 88, periodMs: period });
        }
      }
    } else {
      // Wide tactical landing + optional barrel & defender
      platforms.push({ x: 240, y: tierY, w: 320, oneWay: true, icy });
      if (rng() > 0.55) {
        barrels.push({ x: 286 + Math.round(rng() * 220), y: tierY });
      }
      if (rng() > 0.44) {
        const k = bp.enemyPool[Math.floor(rng() * bp.enemyPool.length)];
        enemies.push({
          kind: k,
          x: 340 + Math.round(rng() * 120),
          y: k === 'drone' || k === 'jetpack' ? tierY - 48 : tierY,
          patrolWidth: 180,
        });
      }
    }

    tierY -= tierStep;
    tierIdx++;
  }

  // Ensure guaranteed step right below boss arena deck (y = bossFloorY + 72 = 468)
  platforms.push({ x: 288, y: bossFloorY + 72, w: 224, oneWay: true, icy });

  // Top Boss Arena Deck at y = 396 (3 contiguous one-way spans so player can jump UP through them!)
  const arenaPlatforms: PlatformDef[] = [
    { x: 0, y: bossFloorY, w: 256, oneWay: true, icy },
    { x: 256, y: bossFloorY, w: 288, oneWay: true, icy },
    { x: 544, y: bossFloorY, w: 256, oneWay: true, icy },
    { x: 64, y: 304, w: 160, oneWay: true, icy },
    { x: 576, y: 304, w: 160, oneWay: true, icy },
  ];

  const midY = Math.round((startFloorY + bossFloorY) * 0.52);
  const supplyPods: ScriptedSupplyPodDef[] = [
    { x: 400, y: startFloorY - 240, code: bp.weapons[0] },
    { x: 400, y: Math.round(worldHeight * 0.78), code: bp.weapons[1] },
    { x: 400, y: Math.round(worldHeight * 0.64), code: 'B' },
    { x: 400, y: midY - 120, code: bp.weapons[2] },
    { x: 400, y: Math.round(worldHeight * 0.36), code: bp.weapons[0] },
    { x: 400, y: Math.round(worldHeight * 0.22), code: 'B' },
    { x: 400, y: bossFloorY + 140, code: bp.weapons[3] },
  ];

  const miniBoss: MiniBossDef = {
    triggerX: 400,
    triggerY: midY,
    name: bp.miniBossName,
    subtitle: bp.miniBossSub,
    kind: bp.miniBossKind,
    hp: 38 + bp.id * 3,
  };

  return {
    id: bp.id,
    name: bp.name,
    subtitle: bp.subtitle,
    bossName: bp.bossName,
    bossSubtitle: bp.bossSubtitle,
    direction: 'vertical',
    length,
    worldHeight,
    arenaX: 30,
    arenaY: bossFloorY,
    spawnX: 400,
    spawnY: startFloorY,
    bgKey: bp.bgKey,
    bgmTrack: bp.bgmTrack,
    musicRate: bp.musicRate,
    palette: bp.palette,
    motif: bp.motif,
    frictionMultiplier: bp.frictionMultiplier ?? 1.0,
    windForceX: bp.windForceX ?? 0,
    groundSegments,
    bridges: [],
    landmines,
    barrels,
    platforms,
    hazards,
    enemies,
    supplyPods,
    bombPickup: { x: 400, y: midY - 64 },
    bombPickups: [
      { x: 400, y: Math.round(worldHeight * 0.72) },
      { x: 400, y: midY - 64 },
    ],
    miniBoss,
    arenaPlatforms,
  };
}

// Palettes
const PAL_ELEVATOR: StagePalette = {
  skyTop: 0x071422,
  skyBottom: 0x103b4e,
  farColor: 0x0e4756,
  midColor: 0x155e75,
  accent: 0x22d3ee,
  accentHex: '#22d3ee',
  groundTop: 0x06b6d4,
  groundFill: 0x132633,
  platformColor: 0x2dd4bf,
  hazardColor: 0x22d3ee,
};
const PAL_JUNGLE: StagePalette = {
  skyTop: 0x051a14,
  skyBottom: 0x0f3b2c,
  farColor: 0x114f3a,
  midColor: 0x166534,
  accent: 0x4ade80,
  accentHex: '#4ade80',
  groundTop: 0x22c55e,
  groundFill: 0x1c2b20,
  platformColor: 0x86efac,
  hazardColor: 0xa3e635,
};
const PAL_WATERFALL: StagePalette = {
  skyTop: 0x061529,
  skyBottom: 0x0e3358,
  farColor: 0x164e63,
  midColor: 0x0284c7,
  accent: 0x38bdf8,
  accentHex: '#38bdf8',
  groundTop: 0x0ea5e9,
  groundFill: 0x16293d,
  platformColor: 0x67e8f9,
  hazardColor: 0x22d3ee,
};
const PAL_HIGHLANDS: StagePalette = {
  skyTop: 0x181326,
  skyBottom: 0x3d231d,
  farColor: 0x573322,
  midColor: 0x78350f,
  accent: 0xfbbf24,
  accentHex: '#fbbf24',
  groundTop: 0xd97706,
  groundFill: 0x292524,
  platformColor: 0xfde047,
  hazardColor: 0xf59e0b,
};
const PAL_FORTRESS: StagePalette = {
  skyTop: 0x111217,
  skyBottom: 0x291a16,
  farColor: 0x3f231a,
  midColor: 0x522e22,
  accent: 0xf97316,
  accentHex: '#f97316',
  groundTop: 0xea580c,
  groundFill: 0x1f2937,
  platformColor: 0xfbbf24,
  hazardColor: 0xef4444,
};
const PAL_COMPOUND: StagePalette = {
  skyTop: 0x0d0e14,
  skyBottom: 0x241219,
  farColor: 0x3b1822,
  midColor: 0x4c1d28,
  accent: 0xf43f5e,
  accentHex: '#fb7185',
  groundTop: 0xe11d48,
  groundFill: 0x18181b,
  platformColor: 0xfda4af,
  hazardColor: 0xef4444,
};
const PAL_FOUNDRY: StagePalette = {
  skyTop: 0x1a0c06,
  skyBottom: 0x3b180b,
  farColor: 0x4c2110,
  midColor: 0x6b2f14,
  accent: 0xf59e0b,
  accentHex: '#f59e0b',
  groundTop: 0xd97706,
  groundFill: 0x2c1b18,
  platformColor: 0xf59e0b,
  hazardColor: 0xf97316,
};
const PAL_CRYO: StagePalette = {
  skyTop: 0x07172b,
  skyBottom: 0x163859,
  farColor: 0x1e4d73,
  midColor: 0x2c6b96,
  accent: 0x67e8f9,
  accentHex: '#67e8f9',
  groundTop: 0xe0f2fe,
  groundFill: 0x1e3a5f,
  platformColor: 0x7dd3fc,
  hazardColor: 0xa5f3fc,
};
const PAL_TOWERS: StagePalette = {
  skyTop: 0x090b1d,
  skyBottom: 0x1a153a,
  farColor: 0x262159,
  midColor: 0x3730a3,
  accent: 0x38bdf8,
  accentHex: '#38bdf8',
  groundTop: 0x38bdf8,
  groundFill: 0x161b33,
  platformColor: 0xe879f9,
  hazardColor: 0xe879f9,
};
const PAL_STORM: StagePalette = {
  skyTop: 0x0a1124,
  skyBottom: 0x172546,
  farColor: 0x1e355e,
  midColor: 0x2b4a7a,
  accent: 0x38bdf8,
  accentHex: '#38bdf8',
  groundTop: 0x0ea5e9,
  groundFill: 0x111c33,
  platformColor: 0xfbbf24,
  hazardColor: 0x38bdf8,
};
const PAL_SKYTRAIN: StagePalette = {
  skyTop: 0x141536,
  skyBottom: 0x2b2963,
  farColor: 0x3b367d,
  midColor: 0x524691,
  accent: 0xfbbf24,
  accentHex: '#fbbf24',
  groundTop: 0xf59e0b,
  groundFill: 0x222244,
  platformColor: 0xfde047,
  hazardColor: 0xfbbf24,
};
const PAL_QUANTUM: StagePalette = {
  skyTop: 0x0b0b21,
  skyBottom: 0x1e1340,
  farColor: 0x311b63,
  midColor: 0x4c1d95,
  accent: 0xa855f7,
  accentHex: '#c084fc',
  groundTop: 0xa855f7,
  groundFill: 0x18132e,
  platformColor: 0x22d3ee,
  hazardColor: 0xc084fc,
};
const PAL_CITADEL: StagePalette = {
  skyTop: 0x09090d,
  skyBottom: 0x260912,
  farColor: 0x360d18,
  midColor: 0x4d1422,
  accent: 0xef4444,
  accentHex: '#ef4444',
  groundTop: 0xdc2626,
  groundFill: 0x18181f,
  platformColor: 0xf87171,
  hazardColor: 0xef4444,
};

export const STAGES: StageConfig[] = [
  // 01
  buildHorizontalStage({
    id: 1,
    name: 'ORBITAL ELEVATOR',
    subtitle: 'SECTOR 01 // TETHER ASCENT GANTRY',
    bossName: 'STRIDER-01 SIEGE WALKER',
    bossSubtitle: 'QUADRUPED ASSAULT MECH',
    length: 7200,
    bgKey: 'bg_stage_1',
    bgmTrack: 'stage',
    musicRate: 1.0,
    motif: 'elevator',
    palette: PAL_ELEVATOR,
    seed: 101,
    enemyPool: ['trooper', 'turret', 'drone', 'shield_trooper', 'elite_mech'],
    hazardKind: 'none',
    pitHazard: 'none',
    hasBridges: true,
    hasHoverbike: true,
    miniBossName: 'VANGUARD JUGGERNAUT',
    miniBossSub: 'TETHER GARRISON ENFORCER',
    miniBossKind: 'juggernaut',
    ambushSub: 'TETHER INTERCEPT SQUAD',
    weapons: ['S', 'R', 'L', 'H'],
  }),
  // 02
  buildHorizontalStage({
    id: 2,
    name: 'VERDANT CANOPY',
    subtitle: 'SECTOR 02 // BIO-JUNGLE PERIMETER',
    bossName: 'STALKER HYDRA-02',
    bossSubtitle: 'CANOPY SIEGE CARRIER',
    length: 7300,
    bgKey: 'bg_jungle',
    bgmTrack: 'jungle',
    musicRate: 1.0,
    motif: 'jungle',
    palette: PAL_JUNGLE,
    seed: 202,
    enemyPool: ['trooper', 'acid_mutant', 'bio_pod', 'drone', 'turret'],
    hazardKind: 'none',
    pitHazard: 'acid',
    hasBridges: true,
    hasHoverbike: false,
    miniBossName: 'CANOPY INTERCEPTOR',
    miniBossSub: 'JUNGLE RECON GUNSHIP',
    miniBossKind: 'interceptor',
    ambushSub: 'XENO-FLORA AMBUSH WAVE',
    weapons: ['S', 'H', 'R', 'L'],
  }),
  // 03 — VERTICAL CLIMB
  buildVerticalStage({
    id: 3,
    name: 'CASCADE WATERFALL',
    subtitle: 'SECTOR 03 // HYDRO-CLIFF ASCENT',
    bossName: 'CATARACT-03 HYDRO-GUARDIAN',
    bossSubtitle: 'MULTI-NODE TURBINE CARRIER',
    worldHeight: 2850,
    bgKey: 'bg_waterfall',
    bgmTrack: 'ascent',
    musicRate: 0.98,
    motif: 'waterfall',
    palette: PAL_WATERFALL,
    seed: 303,
    enemyPool: ['drone', 'jetpack', 'turret', 'trooper'],
    hazardKind: 'steam',
    miniBossName: 'CASCADE VALKYRIE',
    miniBossSub: 'WATERFALL AERIAL WARDEN',
    miniBossKind: 'valkyrie',
    weapons: ['S', 'H', 'L', 'R'],
  }),
  // 04
  buildHorizontalStage({
    id: 4,
    name: 'SOLAR HIGHLANDS',
    subtitle: 'SECTOR 04 // RIDGE CANYON PASS',
    bossName: 'MESA RAIL SENTINEL',
    bossSubtitle: 'HIGHLAND ARTILLERY MECH',
    length: 7400,
    bgKey: 'bg_highlands',
    bgmTrack: 'stage',
    musicRate: 1.03,
    motif: 'highlands',
    palette: PAL_HIGHLANDS,
    windForceX: -28,
    seed: 404,
    enemyPool: ['trooper', 'shield_trooper', 'jetpack', 'turret', 'mini_tank'],
    hazardKind: 'steam',
    pitHazard: 'none',
    hasBridges: true,
    hasHoverbike: true,
    miniBossName: 'CANYON JUGGERNAUT',
    miniBossSub: 'RIDGE ARMORED PATROL',
    miniBossKind: 'juggernaut',
    ambushSub: 'HIGHLAND SNIPER UNIT',
    weapons: ['R', 'S', 'H', 'L'],
  }),
  // 05
  buildHorizontalStage({
    id: 5,
    name: 'IRON BASTION',
    subtitle: 'SECTOR 05 // FORTIFIED OUTER WALL',
    bossName: 'BASTION CORE TITAN',
    bossSubtitle: 'FORTRESS ARTILLERY NODE',
    length: 7500,
    bgKey: 'bg_fortress',
    bgmTrack: 'fortress',
    musicRate: 0.98,
    motif: 'fortress',
    palette: PAL_FORTRESS,
    seed: 505,
    enemyPool: ['shield_trooper', 'mini_tank', 'turret', 'elite_mech', 'trooper'],
    hazardKind: 'laser_gate',
    pitHazard: 'none',
    hasBridges: false,
    hasHoverbike: false,
    miniBossName: 'WALLBREAKER MECH',
    miniBossSub: 'BASTION GATE ENFORCER',
    miniBossKind: 'juggernaut',
    ambushSub: 'GARRISON HEAVY PLATOON',
    weapons: ['L', 'S', 'R', 'H'],
  }),
  // 06 — VERTICAL CLIMB
  buildVerticalStage({
    id: 6,
    name: 'CLIFFSIDE SPIRE',
    subtitle: 'SECTOR 06 // HIGHLAND VERTICAL CLIMB',
    bossName: 'TALON-6 SKYBREAKER',
    bossSubtitle: 'CLIFFSIDE ASSAULT CORVETTE',
    worldHeight: 3000,
    bgKey: 'bg_highlands',
    bgmTrack: 'ascent',
    musicRate: 1.02,
    motif: 'highlands',
    palette: PAL_HIGHLANDS,
    windForceX: -24,
    seed: 606,
    enemyPool: ['jetpack', 'drone', 'turret', 'shield_trooper'],
    hazardKind: 'steam',
    miniBossName: 'SPIRE INTERCEPTOR',
    miniBossSub: 'CLIFF WATCH GUNSHIP',
    miniBossKind: 'interceptor',
    weapons: ['H', 'S', 'R', 'L'],
  }),
  // 07
  buildHorizontalStage({
    id: 7,
    name: 'MAGMA FORGE',
    subtitle: 'SECTOR 07 // GEOTHERMAL SMELTER',
    bossName: 'PYRODRAKE MK-IX',
    bossSubtitle: 'THERMAL FORGE DRAGON',
    length: 7600,
    bgKey: 'bg_stage_2',
    bgmTrack: 'fortress',
    musicRate: 1.01,
    motif: 'foundry',
    palette: PAL_FOUNDRY,
    seed: 707,
    enemyPool: ['shield_trooper', 'turret', 'drone', 'elite_mech', 'mini_tank'],
    hazardKind: 'steam',
    pitHazard: 'magma',
    hasBridges: true,
    hasHoverbike: false,
    miniBossName: 'INFERNO INTERCEPTOR',
    miniBossSub: 'SMELTER HEAVY GUNSHIP',
    miniBossKind: 'interceptor',
    ambushSub: 'SMELTER HEAVY VANGUARD',
    weapons: ['R', 'S', 'H', 'L'],
  }),
  // 08
  buildHorizontalStage({
    id: 8,
    name: 'SYNDICATE COMPOUND',
    subtitle: 'SECTOR 08 // ENEMY TACTICAL HOUSE',
    bossName: 'ENFORCER-8 ARBITER',
    bossSubtitle: 'COMPOUND SECURITY SENTINEL',
    length: 7600,
    bgKey: 'bg_compound',
    bgmTrack: 'fortress',
    musicRate: 1.04,
    motif: 'compound',
    palette: PAL_COMPOUND,
    seed: 808,
    enemyPool: ['trooper', 'shield_trooper', 'turret', 'mini_tank', 'elite_mech'],
    hazardKind: 'laser_gate',
    pitHazard: 'none',
    hasBridges: false,
    hasHoverbike: false,
    miniBossName: 'COMPOUND WARDEN',
    miniBossSub: 'INNER HOUSE GUARD',
    miniBossKind: 'juggernaut',
    ambushSub: 'TACTICAL HOUSE STRIKE TEAM',
    weapons: ['L', 'R', 'S', 'H'],
  }),
  // 09
  buildHorizontalStage({
    id: 9,
    name: 'CRYO-REACTOR',
    subtitle: 'SECTOR 09 // SUB-ZERO COOLANT PLANT',
    bossName: 'GLACIALIS MK-III',
    bossSubtitle: 'CRYO-CARRIER GUNSHIP',
    length: 7400,
    bgKey: 'bg_stage_3',
    bgmTrack: 'stage',
    musicRate: 0.96,
    motif: 'cryo',
    palette: PAL_CRYO,
    frictionMultiplier: 0.26,
    seed: 909,
    enemyPool: ['jetpack', 'turret', 'shield_trooper', 'drone', 'elite_mech'],
    hazardKind: 'none',
    pitHazard: 'none',
    hasBridges: false,
    hasHoverbike: true,
    miniBossName: 'CRYO-VALKYRIE',
    miniBossSub: 'GLACIAL EXO COMMANDER',
    miniBossKind: 'valkyrie',
    ambushSub: 'GLACIAL CRYO STRIKE TEAM',
    weapons: ['S', 'H', 'L', 'R'],
  }),
  // 10 — VERTICAL CLIMB
  buildVerticalStage({
    id: 10,
    name: 'REACTOR SHAFT',
    subtitle: 'SECTOR 10 // VERTICAL ELEVATOR ASCENT',
    bossName: 'VOLT-CORE SENTINEL',
    bossSubtitle: 'SHAFT REACTOR GYRO-CORE',
    worldHeight: 3150,
    bgKey: 'bg_stage_1',
    bgmTrack: 'ascent',
    musicRate: 1.05,
    motif: 'elevator',
    palette: PAL_ELEVATOR,
    seed: 1010,
    enemyPool: ['drone', 'jetpack', 'turret', 'shield_trooper'],
    hazardKind: 'laser_gate',
    miniBossName: 'SHAFT GUARDIAN',
    miniBossSub: 'ELEVATOR SECURITY DRONE',
    miniBossKind: 'valkyrie',
    weapons: ['L', 'H', 'S', 'R'],
  }),
  // 11
  buildHorizontalStage({
    id: 11,
    name: 'THORNWOOD DEPOT',
    subtitle: 'SECTOR 11 // JUNGLE MUNITIONS BASE',
    bossName: 'VENOM STRIDER-11',
    bossSubtitle: 'JUNGLE HEAVY SIEGE WALKER',
    length: 7800,
    bgKey: 'bg_jungle',
    bgmTrack: 'jungle',
    musicRate: 1.04,
    motif: 'jungle',
    palette: PAL_JUNGLE,
    seed: 1111,
    enemyPool: ['acid_mutant', 'bio_pod', 'mini_tank', 'trooper', 'drone'],
    hazardKind: 'steam',
    pitHazard: 'acid',
    hasBridges: true,
    hasHoverbike: false,
    miniBossName: 'THORNWOOD MECH',
    miniBossSub: 'BIO-MUNITIONS ENFORCER',
    miniBossKind: 'juggernaut',
    ambushSub: 'CANOPY RAID SQUAD',
    weapons: ['S', 'R', 'H', 'L'],
  }),
  // 12
  buildHorizontalStage({
    id: 12,
    name: 'STORM SPIRE',
    subtitle: 'SECTOR 12 // ATMOSPHERIC ION TOWER',
    bossName: 'VOLTAIC GYRO-CORE',
    bossSubtitle: 'ELECTROMAGNETIC SENTINEL',
    length: 7800,
    bgKey: 'bg_stage_5',
    bgmTrack: 'stage',
    musicRate: 1.05,
    motif: 'storm',
    palette: PAL_STORM,
    windForceX: -32,
    seed: 1212,
    enemyPool: ['jetpack', 'turret', 'elite_mech', 'shield_trooper', 'drone'],
    hazardKind: 'laser_gate',
    pitHazard: 'none',
    hasBridges: true,
    hasHoverbike: false,
    miniBossName: 'STORMHAWK ACE',
    miniBossSub: 'ION AERIAL GUNSHIP',
    miniBossKind: 'interceptor',
    ambushSub: 'ION AERIAL STRIKE SQUAD',
    weapons: ['H', 'R', 'S', 'L'],
  }),
  // 13 — VERTICAL CLIMB
  buildVerticalStage({
    id: 13,
    name: 'TWIN FALLS CITADEL',
    subtitle: 'SECTOR 13 // WATERFALL CITADEL CLIMB',
    bossName: 'HYDRO-DRAKE MK-IV',
    bossSubtitle: 'CASCADE FORTRESS WYVERN',
    worldHeight: 3300,
    bgKey: 'bg_waterfall',
    bgmTrack: 'ascent',
    musicRate: 1.0,
    motif: 'waterfall',
    palette: PAL_WATERFALL,
    seed: 1313,
    enemyPool: ['jetpack', 'drone', 'turret', 'acid_mutant'],
    hazardKind: 'steam',
    miniBossName: 'HYDRO VALKYRIE',
    miniBossSub: 'CATARACT DEFENSE LEADER',
    miniBossKind: 'valkyrie',
    weapons: ['S', 'L', 'H', 'R'],
  }),
  // 14
  buildHorizontalStage({
    id: 14,
    name: 'CYBERNETIC VAULT',
    subtitle: 'SECTOR 14 // NEON DATA CITADEL',
    bossName: 'APEX-4 RAIL SENTINEL',
    bossSubtitle: 'SKYBRIDGE ENFORCER MECH',
    length: 7900,
    bgKey: 'bg_stage_4',
    bgmTrack: 'stage',
    musicRate: 1.02,
    motif: 'towers',
    palette: PAL_TOWERS,
    seed: 1414,
    enemyPool: ['turret', 'drone', 'shield_trooper', 'elite_mech', 'mini_tank'],
    hazardKind: 'laser_gate',
    pitHazard: 'none',
    hasBridges: true,
    hasHoverbike: false,
    miniBossName: 'VAULT WARDEN',
    miniBossSub: 'CYBER-LOCKDOWN MECH',
    miniBossKind: 'juggernaut',
    ambushSub: 'DATA VAULT LOCKDOWN UNIT',
    weapons: ['L', 'S', 'R', 'H'],
  }),
  // 15
  buildHorizontalStage({
    id: 15,
    name: 'GARRISON STRONGHOLD',
    subtitle: 'SECTOR 15 // ENEMY ARMORY HOUSE',
    bossName: 'IRON WARDEN MK-V',
    bossSubtitle: 'ARMORY COMMAND DREADNOUGHT',
    length: 8000,
    bgKey: 'bg_compound',
    bgmTrack: 'fortress',
    musicRate: 0.99,
    motif: 'compound',
    palette: PAL_COMPOUND,
    seed: 1515,
    enemyPool: ['mini_tank', 'shield_trooper', 'turret', 'elite_mech', 'trooper'],
    hazardKind: 'laser_gate',
    pitHazard: 'none',
    hasBridges: false,
    hasHoverbike: false,
    miniBossName: 'ARMORY JUGGERNAUT',
    miniBossSub: 'HEAVY BUNKER DEFENDER',
    miniBossKind: 'juggernaut',
    ambushSub: 'ARMORY SHOCK TROOPS',
    weapons: ['R', 'L', 'S', 'H'],
  }),
  // 16
  buildHorizontalStage({
    id: 16,
    name: 'ORBITAL SHIPYARD',
    subtitle: 'SECTOR 16 // STRATOSPHERE DRYDOCK',
    bossName: 'AEGIS-9 INTERCEPTOR',
    bossSubtitle: 'HEAVY ASSAULT CORVETTE',
    length: 7800,
    bgKey: 'bg_stage_6',
    bgmTrack: 'stage',
    musicRate: 1.06,
    motif: 'skytrain',
    palette: PAL_SKYTRAIN,
    windForceX: -38,
    seed: 1616,
    enemyPool: ['jetpack', 'turret', 'shield_trooper', 'drone', 'elite_mech'],
    hazardKind: 'none',
    pitHazard: 'none',
    hasBridges: false,
    hasHoverbike: true,
    miniBossName: 'SKY-VALKYRIE ACE',
    miniBossSub: 'DRYDOCK INTERCEPT WING',
    miniBossKind: 'valkyrie',
    ambushSub: 'DRYDOCK INTERCEPT WING',
    weapons: ['R', 'S', 'H', 'L'],
  }),
  // 17
  buildHorizontalStage({
    id: 17,
    name: 'OBSIDIAN FOUNDRY',
    subtitle: 'SECTOR 17 // DEEP CORE REFINERY',
    bossName: 'PYRODRAKE OMEGA',
    bossSubtitle: 'CORE SMELTER WYVERN',
    length: 8100,
    bgKey: 'bg_stage_2',
    bgmTrack: 'fortress',
    musicRate: 1.03,
    motif: 'foundry',
    palette: PAL_FOUNDRY,
    seed: 1717,
    enemyPool: ['mini_tank', 'elite_mech', 'turret', 'jetpack', 'shield_trooper'],
    hazardKind: 'steam',
    pitHazard: 'magma',
    hasBridges: true,
    hasHoverbike: false,
    miniBossName: 'CORE INTERCEPTOR',
    miniBossSub: 'MAGMA DEFENSE GUNSHIP',
    miniBossKind: 'interceptor',
    ambushSub: 'CORE FOUNDRY HEAVY GUARD',
    weapons: ['S', 'H', 'L', 'R'],
  }),
  // 18 — VERTICAL CLIMB
  buildVerticalStage({
    id: 18,
    name: 'GLACIAL TOWER',
    subtitle: 'SECTOR 18 // FROZEN SPIRE CLIMB',
    bossName: 'GLACIALIS PRIME',
    bossSubtitle: 'APEX CRYO-CARRIER',
    worldHeight: 3450,
    bgKey: 'bg_stage_3',
    bgmTrack: 'ascent',
    musicRate: 0.97,
    motif: 'cryo',
    palette: PAL_CRYO,
    frictionMultiplier: 0.25,
    windForceX: -22,
    seed: 1818,
    enemyPool: ['jetpack', 'drone', 'turret', 'shield_trooper'],
    hazardKind: 'laser_gate',
    miniBossName: 'FROST VALKYRIE',
    miniBossSub: 'SUB-ZERO TOWER WARDEN',
    miniBossKind: 'valkyrie',
    weapons: ['H', 'S', 'L', 'R'],
  }),
  // 19
  buildHorizontalStage({
    id: 19,
    name: 'QUANTUM CORE',
    subtitle: 'SECTOR 19 // SINGULARITY REACTOR',
    bossName: 'CHRONO-7 ARBITER',
    bossSubtitle: 'PHASE-SHIFT SENTINEL',
    length: 8200,
    bgKey: 'bg_stage_7',
    bgmTrack: 'stage',
    musicRate: 1.04,
    motif: 'quantum',
    palette: PAL_QUANTUM,
    seed: 1919,
    enemyPool: ['bio_pod', 'acid_mutant', 'elite_mech', 'turret', 'jetpack'],
    hazardKind: 'laser_gate',
    pitHazard: 'acid',
    hasBridges: true,
    hasHoverbike: false,
    miniBossName: 'QUANTUM VALKYRIE',
    miniBossSub: 'SINGULARITY COMMANDER',
    miniBossKind: 'valkyrie',
    ambushSub: 'BIO-CONTAINMENT BREACH',
    weapons: ['L', 'H', 'S', 'R'],
  }),
  // 20
  buildHorizontalStage({
    id: 20,
    name: 'BASTION OVERLORD',
    subtitle: 'SECTOR 20 // HEAVY SIEGE FORTRESS',
    bossName: 'FORTRESS DREADNOUGHT',
    bossSubtitle: 'HEAVY CITADEL GUNSHIP',
    length: 8300,
    bgKey: 'bg_fortress',
    bgmTrack: 'fortress',
    musicRate: 1.02,
    motif: 'fortress',
    palette: PAL_FORTRESS,
    seed: 2020,
    enemyPool: ['mini_tank', 'elite_mech', 'shield_trooper', 'turret', 'jetpack'],
    hazardKind: 'laser_gate',
    pitHazard: 'magma',
    hasBridges: true,
    hasHoverbike: false,
    miniBossName: 'SIEGE JUGGERNAUT',
    miniBossSub: 'FORTRESS GATE BREAKER',
    miniBossKind: 'juggernaut',
    ambushSub: 'OVERLORD ARTILLERY DIVISION',
    weapons: ['S', 'L', 'R', 'H'],
  }),
  // 21 — VERTICAL CLIMB
  buildVerticalStage({
    id: 21,
    name: 'CYBER SPIRE ASCENT',
    subtitle: 'SECTOR 21 // DATA TOWER VERTICAL CLIMB',
    bossName: 'SPIRE ARBITRATOR',
    bossSubtitle: 'CYBERNETIC OVERMIND CORE',
    worldHeight: 3550,
    bgKey: 'bg_stage_4',
    bgmTrack: 'ascent',
    musicRate: 1.06,
    motif: 'towers',
    palette: PAL_TOWERS,
    seed: 2121,
    enemyPool: ['drone', 'jetpack', 'turret', 'elite_mech'],
    hazardKind: 'laser_gate',
    miniBossName: 'SPIRE INTERCEPTOR',
    miniBossSub: 'CYBER TOWER PATROL',
    miniBossKind: 'interceptor',
    weapons: ['L', 'R', 'H', 'S'],
  }),
  // 22
  buildHorizontalStage({
    id: 22,
    name: 'PLASMA CONDUIT',
    subtitle: 'SECTOR 22 // HIGH-VOLTAGE GAUNTLET',
    bossName: 'STORM-TITAN MK-VIII',
    bossSubtitle: 'PLASMA CAPACITOR MECH',
    length: 8400,
    bgKey: 'bg_stage_5',
    bgmTrack: 'stage',
    musicRate: 1.07,
    motif: 'storm',
    palette: PAL_STORM,
    windForceX: -36,
    seed: 2222,
    enemyPool: ['mini_tank', 'jetpack', 'elite_mech', 'turret', 'drone'],
    hazardKind: 'steam',
    pitHazard: 'none',
    hasBridges: true,
    hasHoverbike: true,
    miniBossName: 'CONDUIT VALKYRIE',
    miniBossSub: 'HIGH-VOLTAGE ESCORT',
    miniBossKind: 'valkyrie',
    ambushSub: 'PLASMA INTERCEPT WAVE',
    weapons: ['H', 'S', 'L', 'R'],
  }),
  // 23
  buildHorizontalStage({
    id: 23,
    name: 'DARK COMPOUND X',
    subtitle: 'SECTOR 23 // SYNDICATE COMMAND HOUSE',
    bossName: 'SHADOW ENFORCER X',
    bossSubtitle: 'COMMAND HOUSE GUARDIAN',
    length: 8500,
    bgKey: 'bg_compound',
    bgmTrack: 'fortress',
    musicRate: 1.05,
    motif: 'compound',
    palette: PAL_COMPOUND,
    seed: 2323,
    enemyPool: ['mini_tank', 'elite_mech', 'shield_trooper', 'turret', 'acid_mutant'],
    hazardKind: 'laser_gate',
    pitHazard: 'none',
    hasBridges: false,
    hasHoverbike: false,
    miniBossName: 'COMMAND JUGGERNAUT',
    miniBossSub: 'INNER SANCTUM ENFORCER',
    miniBossKind: 'juggernaut',
    ambushSub: 'SYNDICATE BLACK GUARD',
    weapons: ['L', 'S', 'H', 'R'],
  }),
  // 24 — VERTICAL CLIMB
  buildVerticalStage({
    id: 24,
    name: 'NEXUS LIFT SHAFT',
    subtitle: 'SECTOR 24 // CITADEL EXPRESS ASCENT',
    bossName: 'NEXUS GUARDIAN MK-X',
    bossSubtitle: 'DREADNOUGHT ELEVATOR SENTINEL',
    worldHeight: 3700,
    bgKey: 'bg_stage_8',
    bgmTrack: 'ascent',
    musicRate: 1.08,
    motif: 'citadel',
    palette: PAL_CITADEL,
    seed: 2424,
    enemyPool: ['jetpack', 'drone', 'turret', 'elite_mech'],
    hazardKind: 'laser_gate',
    miniBossName: 'NEXUS INTERCEPTOR',
    miniBossSub: 'CITADEL LIFT DEFENSE',
    miniBossKind: 'interceptor',
    weapons: ['S', 'L', 'H', 'R'],
  }),
  // 25
  buildHorizontalStage({
    id: 25,
    name: 'DREADNOUGHT BRIDGE',
    subtitle: 'SECTOR 25 // FLEET COMMAND NEXUS',
    bossName: 'OMEGA-9 COMMAND TITAN',
    bossSubtitle: 'FLEET DREADNOUGHT OVERLORD',
    length: 8800,
    bgKey: 'bg_stage_8',
    bgmTrack: 'fortress',
    musicRate: 1.06,
    motif: 'citadel',
    palette: PAL_CITADEL,
    seed: 2525,
    enemyPool: ['mini_tank', 'elite_mech', 'shield_trooper', 'turret', 'jetpack'],
    hazardKind: 'laser_gate',
    pitHazard: 'magma',
    hasBridges: true,
    hasHoverbike: false,
    miniBossName: 'CITADEL DREADNOUGHT',
    miniBossSub: 'COMMAND DECK JUGGERNAUT',
    miniBossKind: 'juggernaut',
    ambushSub: 'COMMAND DECK ELITE GUARD',
    weapons: ['S', 'L', 'H', 'R'],
  }),
];
