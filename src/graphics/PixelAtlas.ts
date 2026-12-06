import Phaser from 'phaser';
import { STAGES } from '../data/stages';
import { getThemedStagePalette, THEME_ORDER, VISUAL_THEMES } from '../data/themes';
import { ThemeId } from '../types';

function makeCanvas(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;
  const ctx = tex.getContext();
  draw(ctx);
  tex.refresh();
}

function hex(num: number): string {
  return `#${(num & 0xffffff).toString(16).padStart(6, '0')}`;
}

export function ensureThemeStageTextures(scene: Phaser.Scene, themeId: ThemeId): void {
  const theme = VISUAL_THEMES[themeId];
  STAGES.forEach((stage) => {
    const p = getThemedStagePalette(stage, themeId);
    const suffix = themeId === 'neon_cyber' ? '' : `_${themeId}`;
    const groundKey = `tile_ground_${stage.id}${suffix}`;
    const platKey = `tile_plat_${stage.id}${suffix}`;
    const hazKey = `tile_hazard_${stage.id}${suffix}`;
    const bridgeKey = `bridge_seg_${stage.id}${suffix}`;

    makeCanvas(scene, groundKey, 32, 32, (ctx) => {
      ctx.fillStyle = hex(p.groundFill);
      ctx.fillRect(0, 0, 32, 32);

      if (themeId === 'solaris_desert') {
        // Sun-baked sandstone & bronze tactical decking with drifted desert sand cap
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(0, 0, 32, 3);
        ctx.fillStyle = hex(p.groundTop);
        ctx.fillRect(0, 3, 32, 4);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(0, 7, 32, 2);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(2, 11, 28, 17);
        // Diagonal desert chevron + brass rivets
        ctx.fillStyle = hex(p.accent);
        ctx.fillRect(5, 14, 8, 3);
        ctx.fillRect(19, 14, 8, 3);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(4, 23, 3, 3);
        ctx.fillRect(25, 23, 3, 3);
      } else if (themeId === 'cryo_void') {
        // Thick glacial frost crust over crystalline cobalt steel
        ctx.fillStyle = '#f0f9ff';
        ctx.fillRect(0, 0, 32, 5);
        ctx.fillStyle = '#7dd3fc';
        ctx.fillRect(0, 5, 32, 3);
        ctx.fillStyle = '#0c4a6e';
        ctx.fillRect(1, 9, 30, 20);
        // Crystalline diagonal ice facets
        ctx.fillStyle = 'rgba(186, 230, 253, 0.32)';
        ctx.beginPath();
        ctx.moveTo(2, 10);
        ctx.lineTo(14, 10);
        ctx.lineTo(7, 27);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(18, 10);
        ctx.lineTo(29, 10);
        ctx.lineTo(23, 27);
        ctx.fill();
        ctx.fillStyle = '#bae6fd';
        ctx.fillRect(13, 18, 6, 3);
      } else if (themeId === 'crimson_foundry') {
        // Heavy dark-iron industrial plate with hazard warning stripes & ember vents
        ctx.fillStyle = hex(p.groundTop);
        ctx.fillRect(0, 0, 32, 5);
        ctx.fillStyle = '#18181b';
        ctx.fillRect(0, 5, 32, 4);
        // Caution hazard dashes
        ctx.fillStyle = '#f97316';
        ctx.fillRect(2, 5, 6, 3);
        ctx.fillRect(13, 5, 6, 3);
        ctx.fillRect(24, 5, 6, 3);
        ctx.fillStyle = '#27272a';
        ctx.fillRect(2, 11, 28, 17);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(6, 15, 20, 3);
        ctx.fillStyle = '#fb923c';
        ctx.fillRect(10, 22, 12, 2);
      } else if (stage.motif === 'elevator') {
        ctx.fillStyle = hex(p.groundTop);
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = hex(p.accent);
        ctx.fillRect(0, 4, 32, 2);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(2, 9, 28, 19);
        ctx.fillStyle = hex(p.platformColor);
        ctx.fillRect(6, 13, 8, 3);
        ctx.fillRect(18, 13, 8, 3);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(4, 23, 4, 3);
        ctx.fillRect(24, 23, 4, 3);
      } else if (stage.motif === 'foundry') {
        ctx.fillStyle = hex(p.groundTop);
        ctx.fillRect(0, 0, 32, 6);
        ctx.fillStyle = hex(p.accent);
        ctx.fillRect(0, 0, 32, 2);
        ctx.fillStyle = '#451a03';
        ctx.fillRect(0, 6, 32, 2);
        ctx.fillStyle = '#57534e';
        ctx.fillRect(2, 10, 28, 18);
        ctx.fillStyle = '#78716c';
        ctx.fillRect(4, 12, 3, 3);
        ctx.fillRect(25, 12, 3, 3);
        ctx.fillRect(4, 23, 3, 3);
        ctx.fillRect(25, 23, 3, 3);
      } else if (stage.motif === 'cryo') {
        ctx.fillStyle = hex(p.groundTop);
        ctx.fillRect(0, 0, 32, 6);
        ctx.fillStyle = hex(p.accent);
        ctx.fillRect(0, 6, 32, 3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(4, 1, 10, 2);
        ctx.fillRect(20, 2, 8, 2);
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.moveTo(4, 10);
        ctx.lineTo(14, 10);
        ctx.lineTo(8, 26);
        ctx.fill();
      } else if (stage.motif === 'towers') {
        ctx.fillStyle = hex(p.groundTop);
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = hex(p.platformColor);
        ctx.fillRect(0, 4, 32, 2);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(2, 10, 28, 20);
        ctx.fillStyle = '#334155';
        ctx.fillRect(6, 14, 20, 4);
        ctx.fillStyle = hex(p.accent);
        ctx.fillRect(10, 22, 12, 2);
      } else if (stage.motif === 'storm') {
        ctx.fillStyle = hex(p.groundTop);
        ctx.fillRect(0, 0, 32, 5);
        ctx.fillStyle = hex(p.platformColor);
        ctx.fillRect(0, 0, 32, 2);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(2, 9, 28, 20);
        ctx.fillStyle = hex(p.accent);
        ctx.fillRect(5, 13, 6, 2);
        ctx.fillRect(11, 15, 10, 2);
        ctx.fillRect(21, 13, 6, 2);
      } else if (stage.motif === 'skytrain') {
        ctx.fillStyle = hex(p.groundTop);
        ctx.fillRect(0, 0, 32, 5);
        ctx.fillStyle = hex(p.platformColor);
        ctx.fillRect(0, 0, 32, 2);
        ctx.fillStyle = '#312e81';
        ctx.fillRect(0, 5, 32, 27);
        ctx.fillStyle = '#4338ca';
        ctx.fillRect(2, 8, 28, 10);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(4, 11, 3, 3);
        ctx.fillRect(25, 11, 3, 3);
      } else if (stage.motif === 'quantum') {
        ctx.fillStyle = hex(p.groundTop);
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = hex(p.platformColor);
        ctx.fillRect(0, 4, 32, 2);
        ctx.fillStyle = '#1e1b4b';
        ctx.fillRect(2, 10, 28, 18);
        ctx.fillStyle = hex(p.accent);
        ctx.fillRect(6, 15, 20, 3);
        ctx.fillStyle = hex(p.platformColor);
        ctx.fillRect(13, 12, 6, 9);
      } else if (stage.motif === 'jungle') {
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = '#15803d';
        ctx.fillRect(0, 4, 32, 3);
        ctx.fillStyle = '#3f2e21';
        ctx.fillRect(0, 7, 32, 25);
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(3, 1, 6, 2);
        ctx.fillRect(18, 1, 8, 2);
        ctx.fillStyle = '#5c4033';
        ctx.fillRect(4, 12, 10, 8);
        ctx.fillRect(18, 16, 10, 8);
      } else if (stage.motif === 'waterfall') {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = '#bae6fd';
        ctx.fillRect(4, 1, 9, 2);
        ctx.fillRect(20, 1, 7, 2);
        ctx.fillStyle = '#1e3a5f';
        ctx.fillRect(0, 4, 32, 28);
        ctx.fillStyle = '#334155';
        ctx.fillRect(2, 8, 13, 11);
        ctx.fillRect(17, 10, 13, 11);
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(8, 24, 16, 2);
      } else if (stage.motif === 'highlands') {
        ctx.fillStyle = '#d97706';
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(0, 4, 32, 3);
        ctx.fillStyle = '#292524';
        ctx.fillRect(0, 7, 32, 25);
        ctx.fillStyle = '#57534e';
        ctx.fillRect(2, 10, 12, 9);
        ctx.fillRect(17, 12, 12, 9);
        ctx.fillStyle = '#78716c';
        ctx.fillRect(8, 22, 16, 6);
      } else if (stage.motif === 'fortress') {
        ctx.fillStyle = hex(p.groundTop);
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(0, 4, 32, 28);
        ctx.fillStyle = '#374151';
        ctx.fillRect(2, 7, 28, 11);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(4, 21, 5, 3);
        ctx.fillRect(14, 21, 5, 3);
        ctx.fillRect(24, 21, 5, 3);
      } else if (stage.motif === 'compound') {
        ctx.fillStyle = hex(p.groundTop);
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = '#18181b';
        ctx.fillRect(0, 4, 32, 28);
        ctx.fillStyle = '#27272a';
        ctx.fillRect(3, 8, 26, 18);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(6, 14, 20, 3);
        ctx.fillStyle = '#eab308';
        ctx.fillRect(4, 23, 8, 2);
        ctx.fillRect(20, 23, 8, 2);
      } else {
        ctx.fillStyle = hex(p.groundTop);
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = '#27272a';
        ctx.fillRect(0, 4, 32, 28);
        ctx.fillStyle = '#3f3f46';
        ctx.fillRect(2, 7, 12, 10);
        ctx.fillRect(18, 7, 12, 10);
        ctx.fillStyle = hex(p.accent);
        ctx.fillRect(0, 20, 32, 2);
      }
    });

    makeCanvas(scene, platKey, 32, 16, (ctx) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, 32, 16);

      if (themeId === 'solaris_desert') {
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(0, 0, 32, 3);
        ctx.fillStyle = hex(p.platformColor);
        ctx.fillRect(0, 3, 32, 3);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(0, 6, 32, 10);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(4, 9, 8, 3);
        ctx.fillRect(20, 9, 8, 3);
      } else if (themeId === 'cryo_void') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = '#7dd3fc';
        ctx.fillRect(0, 4, 32, 4);
        ctx.fillStyle = '#0c4a6e';
        ctx.fillRect(0, 8, 32, 8);
        ctx.fillStyle = '#bae6fd';
        ctx.fillRect(4, 12, 4, 4);
        ctx.fillRect(15, 12, 5, 4);
        ctx.fillRect(25, 12, 4, 4);
      } else if (themeId === 'crimson_foundry') {
        ctx.fillStyle = '#f87171';
        ctx.fillRect(0, 0, 32, 3);
        ctx.fillStyle = '#27272a';
        ctx.fillRect(0, 3, 32, 13);
        ctx.fillStyle = '#f97316';
        ctx.fillRect(3, 7, 6, 4);
        ctx.fillRect(13, 7, 6, 4);
        ctx.fillRect(23, 7, 6, 4);
      } else if (stage.motif === 'elevator') {
        ctx.fillStyle = hex(p.groundTop);
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = '#334155';
        ctx.fillRect(0, 4, 32, 12);
        ctx.fillStyle = hex(p.accent);
        ctx.fillRect(4, 8, 24, 3);
      } else if (stage.motif === 'foundry') {
        ctx.fillStyle = hex(p.groundTop);
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = '#44403c';
        ctx.fillRect(0, 4, 32, 12);
        ctx.fillStyle = '#1c1917';
        for (let x = 3; x < 30; x += 6) {
          ctx.fillRect(x, 6, 3, 7);
        }
      } else if (stage.motif === 'cryo') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = hex(p.accent);
        ctx.fillRect(0, 4, 32, 4);
        ctx.fillStyle = hex(p.groundFill);
        ctx.fillRect(0, 8, 32, 8);
        ctx.fillStyle = '#bae6fd';
        ctx.fillRect(4, 12, 4, 4);
        ctx.fillRect(18, 12, 5, 4);
      } else if (stage.motif === 'towers') {
        ctx.fillStyle = hex(p.groundTop);
        ctx.fillRect(0, 0, 32, 3);
        ctx.fillStyle = '#1e1b4b';
        ctx.fillRect(0, 3, 32, 10);
        ctx.fillStyle = hex(p.platformColor);
        ctx.fillRect(0, 13, 32, 3);
        ctx.fillStyle = '#a5f3fc';
        ctx.fillRect(4, 6, 24, 3);
      } else if (stage.motif === 'storm') {
        ctx.fillStyle = hex(p.platformColor);
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(0, 4, 32, 12);
        ctx.fillStyle = hex(p.accent);
        ctx.fillRect(5, 8, 22, 3);
      } else if (stage.motif === 'skytrain') {
        ctx.fillStyle = hex(p.platformColor);
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = '#312e81';
        ctx.fillRect(0, 4, 32, 12);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(4, 8, 3, 3);
        ctx.fillRect(15, 8, 3, 3);
        ctx.fillRect(26, 8, 3, 3);
      } else if (stage.motif === 'quantum') {
        ctx.fillStyle = hex(p.platformColor);
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = '#2e1065';
        ctx.fillRect(0, 4, 32, 12);
        ctx.fillStyle = hex(p.accent);
        ctx.fillRect(4, 8, 24, 3);
      } else if (stage.motif === 'jungle') {
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(0, 0, 32, 3);
        ctx.fillStyle = '#4d3b27';
        ctx.fillRect(0, 3, 32, 13);
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(4, 7, 10, 3);
        ctx.fillRect(18, 7, 10, 3);
      } else if (stage.motif === 'waterfall') {
        ctx.fillStyle = '#67e8f9';
        ctx.fillRect(0, 0, 32, 3);
        ctx.fillStyle = '#1e3a5f';
        ctx.fillRect(0, 3, 32, 13);
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(4, 8, 24, 3);
      } else if (stage.motif === 'highlands') {
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(0, 0, 32, 3);
        ctx.fillStyle = '#44403c';
        ctx.fillRect(0, 3, 32, 13);
        ctx.fillStyle = '#78716c';
        ctx.fillRect(4, 7, 10, 5);
        ctx.fillRect(18, 7, 10, 5);
      } else if (stage.motif === 'fortress') {
        ctx.fillStyle = hex(p.platformColor);
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = '#374151';
        ctx.fillRect(0, 4, 32, 12);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(4, 8, 8, 3);
        ctx.fillRect(20, 8, 8, 3);
      } else if (stage.motif === 'compound') {
        ctx.fillStyle = hex(p.platformColor);
        ctx.fillRect(0, 0, 32, 3);
        ctx.fillStyle = '#27272a';
        ctx.fillRect(0, 3, 32, 13);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(6, 8, 20, 3);
      } else {
        ctx.fillStyle = hex(p.platformColor);
        ctx.fillRect(0, 0, 32, 4);
        ctx.fillStyle = '#27272a';
        ctx.fillRect(0, 4, 32, 12);
        ctx.fillStyle = hex(p.accent);
        ctx.fillRect(6, 8, 20, 3);
      }
    });

    makeCanvas(scene, hazKey, 32, 32, (ctx) => {
      ctx.fillStyle = hex(p.hazardColor);
      ctx.fillRect(0, 4, 32, 28);
      ctx.fillStyle = hex(theme.projectileCore);
      ctx.globalAlpha = 0.55;
      ctx.fillRect(2, 4, 10, 4);
      ctx.fillRect(18, 6, 10, 4);
      ctx.globalAlpha = 1;
    });

    makeCanvas(scene, bridgeKey, 64, 16, (ctx) => {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 64, 16);
      ctx.fillStyle = hex(p.platformColor);
      ctx.fillRect(1, 0, 62, 4);
      ctx.fillStyle = hex(p.accent);
      ctx.fillRect(1, 0, 8, 4);
      ctx.fillRect(55, 0, 8, 4);
      ctx.fillStyle = themeId === 'solaris_desert' ? '#78350f' : themeId === 'cryo_void' ? '#0c4a6e' : themeId === 'crimson_foundry' ? '#27272a' : '#334155';
      ctx.fillRect(2, 5, 60, 8);
      ctx.fillStyle = '#1e293b';
      for (let x = 6; x < 58; x += 12) {
        ctx.fillRect(x, 6, 6, 6);
      }
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(4, 13, 4, 2);
      ctx.fillRect(30, 13, 4, 2);
      ctx.fillRect(56, 13, 4, 2);
    });
  });
}

export function buildAllProceduralTextures(scene: Phaser.Scene): void {
  // Per-theme HUD Helmet Icons & Shield Aura Rings
  THEME_ORDER.forEach((tid) => {
    const t = VISUAL_THEMES[tid];
    const suffix = tid === 'neon_cyber' ? '' : `_${tid}`;

    makeCanvas(scene, `strikeforce_helmet${suffix}`, 32, 32, (ctx) => {
      ctx.fillStyle = '#09111e';
      ctx.fillRect(4, 3, 24, 24);
      ctx.fillStyle = t.helmetShell;
      ctx.fillRect(6, 5, 18, 8);
      ctx.fillStyle = t.helmetHeadband;
      ctx.fillRect(5, 9, 20, 5);
      if (tid === 'neon_cyber' || tid === 'solaris_desert') {
        ctx.fillRect(2, 11, 4, 7);
      }
      ctx.fillStyle = t.helmetVisor;
      ctx.fillRect(9, 14, 17, 5);
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.7;
      ctx.fillRect(11, 15, 13, 2);
      ctx.globalAlpha = 1;
      ctx.fillStyle = tid === 'cryo_void' || tid === 'crimson_foundry' ? t.helmetShell : '#d99b78';
      ctx.fillRect(8, 19, 15, 6);
      ctx.fillStyle = '#334155';
      ctx.fillRect(6, 24, 19, 4);
    });

    makeCanvas(scene, `strikeforce_shield${suffix}`, 64, 64, (ctx) => {
      ctx.strokeStyle = t.accentHex;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(32, 32, 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = hex(t.secondary);
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(32, 32, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    });

    // Theme-styled Player Projectiles (keep weapon distinction + theme energy styling)
    makeCanvas(scene, `proj_pulse${suffix}`, 16, 8, (ctx) => {
      ctx.fillStyle = tid === 'neon_cyber' ? '#0284c7' : hex(t.projectileRim);
      ctx.fillRect(0, 1, 16, 6);
      ctx.fillStyle = tid === 'neon_cyber' ? '#38bdf8' : t.accentHex;
      ctx.fillRect(2, 2, 13, 4);
      ctx.fillStyle = tid === 'neon_cyber' ? '#ffffff' : hex(t.projectileCore);
      ctx.fillRect(4, 3, 9, 2);
    });
    makeCanvas(scene, `proj_rapid${suffix}`, 16, 8, (ctx) => {
      ctx.fillStyle = tid === 'neon_cyber' ? '#06b6d4' : hex(t.secondary);
      ctx.fillRect(0, 1, 16, 6);
      ctx.fillStyle = tid === 'neon_cyber' ? '#ecfeff' : hex(t.projectileCore);
      ctx.fillRect(3, 3, 11, 2);
    });
    makeCanvas(scene, `proj_spread${suffix}`, 16, 16, (ctx) => {
      ctx.fillStyle = tid === 'neon_cyber' ? '#ea580c' : hex(t.projectileRim);
      ctx.beginPath();
      ctx.arc(8, 8, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = tid === 'neon_cyber' ? '#fde047' : hex(t.projectileCore);
      ctx.beginPath();
      ctx.arc(8, 8, 3.5, 0, Math.PI * 2);
      ctx.fill();
    });
    makeCanvas(scene, `proj_laser${suffix}`, 32, 8, (ctx) => {
      ctx.fillStyle = tid === 'neon_cyber' ? '#c026d3' : hex(t.projectileRim);
      ctx.fillRect(0, 0, 32, 8);
      ctx.fillStyle = tid === 'neon_cyber' ? '#e879f9' : t.accentHex;
      ctx.fillRect(0, 1, 32, 6);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 3, 32, 2);
    });
    makeCanvas(scene, `proj_homing${suffix}`, 16, 16, (ctx) => {
      ctx.fillStyle = tid === 'neon_cyber' ? '#4d7c0f' : hex(t.projectileRim);
      ctx.fillRect(1, 4, 12, 8);
      ctx.fillStyle = tid === 'neon_cyber' ? '#a3e635' : t.accentHex;
      ctx.fillRect(4, 5, 10, 6);
      ctx.fillStyle = hex(t.projectileCore);
      ctx.fillRect(0, 6, 4, 4);
    });
  });

  // Power-up capsules [R, S, L, H, B, M] (32x32 POT)
  const puColors: Record<string, string> = {
    R: '#22d3ee',
    S: '#f97316',
    L: '#e879f9',
    H: '#a3e635',
    B: '#38bdf8',
    M: '#ef4444',
  };
  Object.entries(puColors).forEach(([code, col]) => {
    makeCanvas(scene, `powerup_${code}`, 32, 32, (ctx) => {
      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.roundRect(2, 2, 28, 28, 6);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.roundRect(4, 4, 24, 24, 4);
      ctx.fill();
      ctx.fillStyle = '#0b1324';
      ctx.beginPath();
      ctx.roundRect(7, 7, 18, 18, 3);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(code, 16, 17);
    });
  });

  // Enemy Projectiles
  makeCanvas(scene, 'proj_enemy', 16, 16, (ctx) => {
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(8, 8, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(8, 8, 3, 0, Math.PI * 2);
    ctx.fill();
  });
  makeCanvas(scene, 'proj_enemy_big', 16, 16, (ctx) => {
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.arc(8, 8, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.arc(8, 8, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.arc(8, 8, 2.5, 0, Math.PI * 2);
    ctx.fill();
  });
  makeCanvas(scene, 'proj_acid', 16, 16, (ctx) => {
    ctx.fillStyle = '#6d28d9';
    ctx.beginPath();
    ctx.arc(8, 8, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.arc(8, 8, 3.5, 0, Math.PI * 2);
    ctx.fill();
  });
  makeCanvas(scene, 'proj_dragon_flame', 32, 16, (ctx) => {
    ctx.fillStyle = '#991b1b';
    ctx.beginPath();
    ctx.ellipse(14, 8, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.ellipse(17, 8, 10, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.ellipse(20, 8, 6, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  makeCanvas(scene, 'proj_dragon_fireball', 16, 16, (ctx) => {
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.arc(8, 8, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(8, 8, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(8, 8, 3, 0, Math.PI * 2);
    ctx.fill();
  });
  makeCanvas(scene, 'dragon_floor_fire_0', 32, 32, (ctx) => {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(2, 22, 28, 10);
    ctx.fillRect(5, 14, 7, 10);
    ctx.fillRect(13, 8, 7, 16);
    ctx.fillRect(22, 16, 6, 8);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(5, 22, 22, 8);
    ctx.fillRect(14, 12, 5, 12);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(8, 24, 16, 6);
  });
  makeCanvas(scene, 'dragon_floor_fire_1', 32, 32, (ctx) => {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(2, 22, 28, 10);
    ctx.fillRect(4, 16, 6, 8);
    ctx.fillRect(11, 10, 6, 14);
    ctx.fillRect(19, 8, 7, 16);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(5, 22, 22, 8);
    ctx.fillRect(20, 12, 5, 12);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(7, 24, 18, 6);
  });

  ensureThemeStageTextures(scene, 'neon_cyber');

  // Hidden landmine mound (32x16 POT, flush with ground surface)
  makeCanvas(scene, 'landmine_hidden', 32, 16, (ctx) => {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(4, 16);
    ctx.lineTo(9, 10);
    ctx.lineTo(23, 10);
    ctx.lineTo(28, 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.fillRect(10, 11, 12, 3);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(13, 9, 6, 2);
  });

  // Landmine subtle sensor glint LED (16x16 POT)
  makeCanvas(scene, 'landmine_led', 16, 16, (ctx) => {
    const grad = ctx.createRadialGradient(8, 8, 1, 8, 8, 7);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.35, '#ef4444');
    grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 16);
  });

  // Plasma Mega-Bomb thrown projectile (32x32 POT)
  makeCanvas(scene, 'proj_bomb', 32, 32, (ctx) => {
    const glow = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
    glow.addColorStop(0.55, 'rgba(239, 68, 68, 0.55)');
    glow.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 32, 32);

    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(16, 17, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(16, 17, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(14, 5, 4, 5);
  });

  // Boss-thrown arcing demolition bomb (32x32 POT)
  makeCanvas(scene, 'proj_boss_bomb', 32, 32, (ctx) => {
    const glow = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
    glow.addColorStop(0.5, 'rgba(239, 68, 68, 0.65)');
    glow.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 32, 32);

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(16, 16, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(16, 16, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(16, 16, 2.2, 0, Math.PI * 2);
    ctx.fill();
  });

  // High-Speed StrikeForce Hoverbike Chassis (64x32 POT)
  makeCanvas(scene, 'hoverbike_chassis', 64, 32, (ctx) => {
    // Rear thruster glow
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(2, 13, 10, 8);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(4, 15, 7, 4);

    // Armored chassis body
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(10, 22);
    ctx.lineTo(14, 11);
    ctx.lineTo(44, 9);
    ctx.lineTo(60, 16);
    ctx.lineTo(56, 24);
    ctx.lineTo(14, 25);
    ctx.closePath();
    ctx.fill();

    // Metallic hull trim & cyan energy rail
    ctx.fillStyle = '#334155';
    ctx.fillRect(16, 12, 30, 5);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(15, 18, 39, 3);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(46, 12, 10, 4);

    // Front headlight cone
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(57, 15, 5, 4);

    // Hover repulsor pads underneath
    ctx.fillStyle = '#67e8f9';
    ctx.fillRect(16, 26, 12, 3);
    ctx.fillRect(40, 26, 12, 3);
  });

  // High-Velocity Sniper Rail Bolt (24x8)
  makeCanvas(scene, 'proj_sniper', 24, 8, (ctx) => {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.42)';
    ctx.fillRect(0, 1, 22, 6);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(2, 2, 18, 4);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(8, 3, 14, 2);
  });

  // Crumbling Weathered Stone/Timber Platform (32x16)
  makeCanvas(scene, 'prop_crumbling_plat', 32, 16, (ctx) => {
    ctx.fillStyle = '#57534e';
    ctx.fillRect(0, 0, 32, 16);
    ctx.fillStyle = '#a8a29e';
    ctx.fillRect(0, 0, 32, 3);
    ctx.fillStyle = '#78716c';
    ctx.fillRect(2, 3, 12, 9);
    ctx.fillRect(16, 4, 14, 8);
    // Deep fracture cracks & warning amber flecks
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(13, 7);
    ctx.lineTo(9, 15);
    ctx.moveTo(22, 1);
    ctx.lineTo(19, 9);
    ctx.lineTo(24, 15);
    ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(4, 1, 3, 2);
    ctx.fillRect(25, 1, 3, 2);
  });

  // Explosive Fuel Drum / Hazard Barrel (24x32)
  makeCanvas(scene, 'prop_barrel_explosive', 24, 32, (ctx) => {
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(3, 2, 18, 28);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(4, 3, 14, 26);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(6, 4, 6, 24);
    // Steel ribs
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(2, 2, 20, 3);
    ctx.fillRect(2, 11, 20, 2);
    ctx.fillRect(2, 19, 20, 2);
    ctx.fillRect(2, 28, 20, 3);
    // Yellow hazard band & flame diamond
    ctx.fillStyle = '#facc15';
    ctx.fillRect(4, 13, 16, 6);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(10, 14, 4, 4);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(11, 15, 2, 2);
  });

  // Stacked Canvas Sandbag Barricade (48x20)
  makeCanvas(scene, 'prop_sandbags', 48, 20, (ctx) => {
    const drawBag = (x: number, y: number, w: number, h: number, light: string, dark: string) => {
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
      ctx.fillStyle = dark;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = light;
      ctx.fillRect(x + 1, y + 1, w - 2, Math.max(2, h - 3));
    };
    drawBag(2, 11, 15, 8, '#c2a679', '#8c724c');
    drawBag(17, 11, 15, 8, '#b89a6e', '#856b45');
    drawBag(32, 11, 14, 8, '#c2a679', '#8c724c');
    drawBag(9, 4, 15, 8, '#d4b88c', '#967b52');
    drawBag(24, 4, 15, 8, '#cbb083', '#8c724c');
  });

  // Weathered Wooden Supply Crate (28x28)
  makeCanvas(scene, 'prop_crate_wood', 28, 28, (ctx) => {
    ctx.fillStyle = '#291b10';
    ctx.fillRect(0, 0, 28, 28);
    ctx.fillStyle = '#7c4a26';
    ctx.fillRect(2, 2, 24, 24);
    ctx.fillStyle = '#9a6136';
    ctx.fillRect(4, 4, 20, 6);
    ctx.fillRect(4, 11, 20, 6);
    ctx.fillRect(4, 18, 20, 6);
    // Diagonal brace & metal corner brackets
    ctx.strokeStyle = '#5c3418';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(4, 24);
    ctx.lineTo(24, 4);
    ctx.stroke();
    ctx.fillStyle = '#64748b';
    ctx.fillRect(1, 1, 5, 5);
    ctx.fillRect(22, 1, 5, 5);
    ctx.fillRect(1, 22, 5, 5);
    ctx.fillRect(22, 22, 5, 5);
  });

  // Lived-in Field Campfire / Stone Brazier (32x28)
  makeCanvas(scene, 'prop_campfire', 32, 28, (ctx) => {
    // Crossed logs
    ctx.fillStyle = '#451a03';
    ctx.fillRect(6, 20, 20, 4);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(8, 18, 16, 3);
    // Stone ring
    ctx.fillStyle = '#57534e';
    ctx.fillRect(4, 22, 6, 5);
    ctx.fillRect(13, 23, 6, 4);
    ctx.fillRect(22, 22, 6, 5);
    // Layered warm flames
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.moveTo(8, 20);
    ctx.lineTo(16, 3);
    ctx.lineTo(24, 20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(11, 20);
    ctx.lineTo(16, 8);
    ctx.lineTo(21, 20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(14, 14, 4, 5);
  });

  // Warm Hanging Field Lantern (16x28)
  makeCanvas(scene, 'prop_lantern', 16, 28, (ctx) => {
    ctx.fillStyle = '#475569';
    ctx.fillRect(7, 0, 2, 8);
    ctx.fillStyle = '#334155';
    ctx.fillRect(3, 8, 10, 3);
    ctx.fillRect(3, 21, 10, 3);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(4, 11, 8, 10);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(6, 13, 4, 6);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(3, 11, 1, 10);
    ctx.fillRect(12, 11, 1, 10);
  });

  // Weathered Cloth Outpost Banner (20x44)
  makeCanvas(scene, 'prop_banner', 20, 44, (ctx) => {
    ctx.fillStyle = '#475569';
    ctx.fillRect(1, 0, 18, 3);
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(3, 3);
    ctx.lineTo(17, 3);
    ctx.lineTo(17, 36);
    ctx.lineTo(13, 31);
    ctx.lineTo(10, 42);
    ctx.lineTo(6, 33);
    ctx.lineTo(3, 39);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.fillRect(5, 8, 10, 3);
    ctx.fillRect(7, 15, 6, 10);
  });

  // Mossy Ancient Stone Ruin Pillar (36x80)
  makeCanvas(scene, 'prop_ruin_pillar', 36, 80, (ctx) => {
    ctx.fillStyle = '#292524';
    ctx.fillRect(4, 8, 28, 72);
    ctx.fillStyle = '#57534e';
    ctx.fillRect(6, 10, 24, 68);
    ctx.fillStyle = '#78716c';
    ctx.fillRect(8, 12, 8, 64);
    // Cracked top capital
    ctx.fillStyle = '#44403c';
    ctx.fillRect(2, 4, 18, 8);
    ctx.fillRect(22, 8, 12, 6);
    // Hanging moss patches
    ctx.fillStyle = '#166534';
    ctx.fillRect(5, 8, 12, 8);
    ctx.fillRect(18, 28, 12, 10);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(7, 9, 8, 4);
    ctx.fillRect(20, 30, 8, 4);
  });

  // Lush Hanging Jungle Vine Cluster (36x96)
  makeCanvas(scene, 'prop_vines_cluster', 36, 96, (ctx) => {
    const drawVine = (vx: number, len: number, col: string, leafCol: string) => {
      ctx.fillStyle = col;
      ctx.fillRect(vx, 0, 3, len);
      ctx.fillStyle = leafCol;
      for (let y = 10; y < len - 6; y += 14) {
        const side = (y / 14) % 2 === 0 ? -5 : 3;
        ctx.fillRect(vx + side, y, 5, 4);
      }
    };
    drawVine(8, 86, '#14532d', '#22c55e');
    drawVine(18, 94, '#166534', '#4ade80');
    drawVine(27, 68, '#14532d', '#16a34a');
  });

  // Mossy Organic Ledge Cap (32x14)
  makeCanvas(scene, 'prop_moss_ledge', 32, 14, (ctx) => {
    ctx.fillStyle = '#15803d';
    ctx.fillRect(0, 0, 32, 4);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(2, 0, 8, 3);
    ctx.fillRect(14, 0, 10, 3);
    ctx.fillStyle = '#166534';
    ctx.fillRect(4, 4, 4, 7);
    ctx.fillRect(16, 4, 5, 9);
    ctx.fillRect(25, 4, 4, 6);
  });

  // Weathered Outpost Signpost (28x36)
  makeCanvas(scene, 'prop_signpost', 28, 36, (ctx) => {
    ctx.fillStyle = '#475569';
    ctx.fillRect(12, 12, 4, 24);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(2, 4, 24, 12);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(4, 6, 20, 8);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(6, 8, 12, 2);
    ctx.fillRect(6, 11, 16, 1);
  });
}
