import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CloudDrizzle,
  CloudFog,
  CloudRain,
  CloudSun,
  Snowflake,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { KeepsakeRecord } from '../db/keepsakes';
import { formatRomanRank } from '../engine/vitality';
import type {
  CheckInPulseSignal,
  CityGrowth,
  CompanionProfile,
  TerrariumEvolution,
  WeatherState,
} from '../types/models';
import {
  DOME_BASE_Y,
  DOME_CX,
  DOME_RX,
  getDomeHalfWidthAtY,
  getGroundY,
  getPuddleHalfWidth,
  isInsideDome,
  LANDMARKS,
  PUDDLE_BASINS,
  TERRARIUM_H,
  TERRARIUM_W,
  TerrariumSim,
  type AnimalEntity,
  type CompanionEntity,
  type EmoteKind,
  type TapZone,
  type VillagerEntity,
} from '../engine/terrariumSim';

interface TerrariumCanvasProps {
  campName?: string;
  companion: CompanionProfile;
  isToughDay?: boolean;
  growth: CityGrowth;
  weather: WeatherState;
  evolution: TerrariumEvolution;
  checkInPulse?: CheckInPulseSignal | null;
  keepsakeCount?: number;
  unviewedTodayKeepsake?: KeepsakeRecord | null;
  onCompanionTap?: () => void;
  onOpenKeepsakes?: () => void;
  onViewTodayKeepsake?: (keepsake: KeepsakeRecord) => void;
}

const W = TERRARIUM_W;
const H = TERRARIUM_H;
const DRAW_STEP_MS = 1000 / 15; // Crisp stepped pixel-art cadence inside 60fps rAF loop

interface CloudSeed {
  x: number;
  y: number;
  w: number;
  speed: number;
}

interface FireflySeed {
  baseX: number;
  baseY: number;
  phase: number;
  ampX: number;
  ampY: number;
}

interface RainSeed {
  x: number;
  y: number;
  speed: number;
  len: number;
}

interface DriftSeed {
  x: number;
  y: number;
  speedY: number;
  phase: number;
  ampX: number;
}

const CLOUDS: CloudSeed[] = [
  { x: 34, y: 24, w: 19, speed: 1.9 },
  { x: 90, y: 19, w: 23, speed: 1.4 },
  { x: 60, y: 29, w: 17, speed: 2.3 },
  { x: 108, y: 26, w: 19, speed: 1.8 },
];

const STARS: Array<[number, number, number]> = [
  [54, 15, 0],
  [72, 12, 3],
  [96, 14, 6],
  [109, 22, 2],
  [44, 23, 5],
  [84, 18, 8],
  [117, 30, 4],
  [36, 32, 7],
];

const FIREFLIES: FireflySeed[] = [
  { baseX: 44, baseY: 54, phase: 0.0, ampX: 3.5, ampY: 3.0 },
  { baseX: 62, baseY: 46, phase: 1.4, ampX: 4.0, ampY: 3.5 },
  { baseX: 83, baseY: 42, phase: 2.7, ampX: 3.2, ampY: 2.5 },
  { baseX: 102, baseY: 52, phase: 3.9, ampX: 4.5, ampY: 2.8 },
  { baseX: 118, baseY: 46, phase: 5.1, ampX: 3.0, ampY: 2.5 },
  { baseX: 52, baseY: 37, phase: 2.1, ampX: 3.5, ampY: 2.4 },
  { baseX: 93, baseY: 35, phase: 4.4, ampX: 3.5, ampY: 2.4 },
];

const RAINDROPS: RainSeed[] = Array.from({ length: 34 }, (_, i) => ({
  x: 26 + ((i * 19) % 108),
  y: 12 + ((i * 13) % 58),
  speed: 22 + (i % 3) * 6,
  len: 3 + (i % 2),
}));

const SEASON_DRIFTERS: DriftSeed[] = Array.from({ length: 18 }, (_, i) => ({
  x: 28 + ((i * 23) % 104),
  y: 12 + ((i * 17) % 54),
  speedY: 4.2 + (i % 4) * 1.3,
  phase: i * 1.1,
  ampX: 2.2 + (i % 3) * 0.9,
}));

function px(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
}

function rect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawEmoteGlyph(
  ctx: CanvasRenderingContext2D,
  x: number,
  ey: number,
  emote: EmoteKind,
  tick: number
) {
  if (emote === 'heart') {
    px(ctx, x - 1, ey - 1, '#FFF4E4');
    px(ctx, x + 1, ey - 1, '#FFF4E4');
    rect(ctx, x - 1, ey, 3, 1, '#FFE8D4');
    px(ctx, x, ey + 1, '#FFF4E4');
  } else if (emote === 'note') {
    const bounce = tick % 4 < 2 ? 0 : -1;
    px(ctx, x - 1, ey + 1 + bounce, '#FFFCEB');
    px(ctx, x, ey + 1 + bounce, '#FFFCEB');
    rect(ctx, x, ey - 2 + bounce, 1, 3, '#FFFCEB');
    px(ctx, x + 1, ey - 2 + bounce, '#FFFCEB');
    px(ctx, x + 2, ey - 1 + bounce, '#F4DF9E');
  } else if (emote === 'exclaim') {
    rect(ctx, x, ey - 2, 1, 2, '#FFFFFF');
    px(ctx, x, ey + 1, '#FFF4C8');
  } else if (emote === 'sparkle') {
    px(ctx, x, ey - 1, '#FFFCEB');
    rect(ctx, x - 1, ey, 3, 1, '#FFFCEB');
    px(ctx, x, ey + 1, '#FFFCEB');
  } else if (emote === 'tea') {
    const steamShift = tick % 4 < 2 ? 0 : 1;
    px(ctx, x + steamShift, ey, '#F5F2E6');
    px(ctx, x + 1 - steamShift, ey - 2, '#FFFFFF');
  } else if (emote === 'zzz') {
    const lift = tick % 4 < 2 ? 0 : -1;
    rect(ctx, x - 1, ey + lift, 2, 1, '#FFFCEB');
    px(ctx, x, ey + 1 + lift, '#D8E2DC');
    rect(ctx, x - 1, ey + 2 + lift, 2, 1, '#FFFCEB');
    px(ctx, x + 2, ey - 1 + lift, '#EFECE4');
  }
}

function drawVillager(ctx: CanvasRenderingContext2D, v: VillagerEntity, tick: number) {
  if (v.indoors) return;
  const x = Math.round(v.x);
  const y = Math.round(v.y);
  const isMoving =
    v.state === 'walking' ||
    v.state === 'restoring' ||
    (v.state === 'sheltering' && !v.indoors) ||
    Math.abs(v.targetX - v.x) > 1.0;
  const strideFrame = isMoving ? Math.floor(v.walkPhase) % 2 : 0;
  const bob = isMoving && strideFrame === 1 ? -1 : 0;

  rect(ctx, x - 1, y, 3, 1, 'rgba(14, 18, 16, 0.55)');

  if (v.state === 'resting' || v.state === 'campfire' || strideFrame === 0) {
    px(ctx, x - 1, y - 1, '#141917');
    px(ctx, x + 1, y - 1, '#141917');
  } else {
    px(ctx, x, y - 1, '#141917');
    px(ctx, x + v.facing, y - 1, '#26302B');
  }

  rect(ctx, x - 1, y - 3 + bob, 3, 2, v.coatColor);
  px(ctx, x + (v.facing === 1 ? 1 : -1), y - 3 + bob, v.scarfColor);

  if (v.emote === 'wave') {
    const waveY = tick % 4 < 2 ? y - 4 + bob : y - 3 + bob;
    px(ctx, x + v.facing * 2, waveY, '#FFF8DF');
  }

  // Sweeping broom/tool silhouette during active restoration
  if (v.state === 'restoring') {
    const sweep = tick % 4 < 2 ? 0 : 1;
    px(ctx, x + v.facing * 2, y - 3 + bob, '#D6C6A5');
    px(ctx, x + v.facing * 2 + sweep * v.facing, y - 2, '#FFF8DF');
  }

  px(ctx, x, y - 4 + bob, '#EAD7BC');
  rect(ctx, x - 1, y - 5 + bob, 3, 1, v.hatColor);
  px(ctx, x, y - 6 + bob, v.hatColor);

  if (v.role === 'keeper' || v.state === 'campfire') {
    const lx = x + v.facing * 2;
    const ly = y - 2 + bob;
    if (tick % 6 < 4) {
      ctx.fillStyle = 'rgba(255, 245, 200, 0.25)';
      ctx.fillRect(lx - 1, ly - 1, 3, 3);
    }
    px(ctx, lx, ly, '#FFFCE6');
  }

  if (v.hasUmbrella) {
    const ux = x;
    const uy = y - 8 + bob;
    px(ctx, ux + v.facing, y - 4 + bob, '#D6D2C6');
    px(ctx, ux + v.facing, y - 5 + bob, '#D6D2C6');
    px(ctx, ux, uy + 2, '#D6D2C6');
    rect(ctx, ux - 2, uy + 1, 5, 1, '#1A211F');
    rect(ctx, ux - 2, uy, 5, 1, v.umbrellaColor);
    rect(ctx, ux - 1, uy - 1, 3, 1, '#FFFFFF');
  }

  if (v.emote && v.emote !== 'wave') {
    if (v.emote === 'water') {
      const dropShift = tick % 3;
      px(ctx, x + v.facing * 2, y - 3 + dropShift, '#EBF7FF');
      px(ctx, x + v.facing * 3, y - 2 + ((dropShift + 1) % 2), '#C4E4F8');
    } else {
      const ey = (v.hasUmbrella ? y - 12 : y - 9) + bob;
      drawEmoteGlyph(ctx, x, ey, v.emote, tick);
    }
  }
}

function drawAnimal(ctx: CanvasRenderingContext2D, a: AnimalEntity, tick: number) {
  const x = Math.round(a.x);
  const y = Math.round(a.y);

  if (a.kind === 'deer') {
    // Graceful Evergreen Rank 4+ woodland deer (dark silhouette + Band 4 bright antlers & tail glint)
    rect(ctx, x - 2, y, 6, 1, 'rgba(14, 18, 16, 0.5)');
    const step = a.state === 'trotting' ? Math.floor(a.animPhase) % 2 : 0;
    px(ctx, x - 2, y - 1, '#1A1714');
    px(ctx, x - 1, y - 2, '#1A1714');
    px(ctx, x + 1, y - 1 - step, '#1A1714');
    px(ctx, x + 2, y - 2, '#1A1714');
    rect(ctx, x - 2, y - 4, 5, 2, '#B98C62');
    px(ctx, x - a.facing * 2, y - 4, '#FFF9E8'); // Bright white tail glint
    px(ctx, x + a.facing * 2, y - 5, '#D2A679');
    px(ctx, x + a.facing * 3, y - 5, '#EAD4B8');
    // Crisp Band 4 antlers
    px(ctx, x + a.facing * 2, y - 6, '#FFFCEB');
    px(ctx, x + a.facing * 1, y - 7, '#FFFCEB');
    px(ctx, x + a.facing * 3, y - 7, '#F5E4B8');
  } else if (a.kind === 'fox') {
    rect(ctx, x - 2, y, 5, 1, 'rgba(14, 18, 16, 0.5)');
    if (a.state === 'curled' || a.state === 'sheltering') {
      rect(ctx, x - 1, y - 2, 3, 2, '#D9894C');
      px(ctx, x - 1, y - 3, '#1D1814');
      px(ctx, x + 1, y - 2, '#FFF7E4');
      if (tick % 10 < 3) px(ctx, x + 2, y - 2, '#FFFCEB');
    } else {
      const step = Math.floor(a.animPhase) % 2;
      px(ctx, x - 1, y - 1, '#1A1613');
      px(ctx, x + 1, y - 1, step === 0 ? '#1A1613' : '#2E2620');
      rect(ctx, x - 1, y - 2, 3, 1, '#DF9052');
      px(ctx, x + a.facing, y - 3, '#DF9052');
      px(ctx, x + a.facing, y - 4, '#1A1613');
      px(ctx, x - a.facing * 2, y - 2 - step, '#FFF7E4');
    }
  } else if (a.kind === 'camp_dog') {
    rect(ctx, x - 2, y, 5, 1, 'rgba(14, 18, 16, 0.5)');
    const step = a.state === 'trotting' ? Math.floor(a.animPhase) % 2 : 0;
    px(ctx, x - 1, y - 1, '#1A1B1E');
    px(ctx, x + 1, y - 1, '#1A1B1E');
    rect(ctx, x - 1, y - 3, 3, 2, '#DED6C4');
    px(ctx, x + a.facing, y - 4, '#F7F1E1');
    px(ctx, x + a.facing * 2, y - 3, '#1A1B1E');
    px(ctx, x, y - 3, '#262B2E');
    px(ctx, x - a.facing * 2, y - 3 - (tick % 6 < 3 ? 1 : step), '#FFF9E8');
  } else {
    if (a.state === 'flying') {
      const wingUp = Math.floor(a.animPhase * 1.4) % 2 === 0;
      px(ctx, x, y, '#FFF9E2');
      px(ctx, x + a.facing, y, '#F5E4B8');
      if (wingUp) {
        px(ctx, x - a.facing, y - 1, '#1A201E');
        px(ctx, x, y - 1, '#FFFCEB');
      } else {
        px(ctx, x - a.facing, y + 1, '#1A201E');
        px(ctx, x, y + 1, '#D8DFD9');
      }
    } else {
      const hop = a.state === 'perched' && tick % 18 === 0 ? -1 : 0;
      px(ctx, x, y - 1 + hop, '#FFF9E2');
      px(ctx, x - a.facing, y - 1 + hop, '#1D2422');
      px(ctx, x + a.facing, y - 1 + hop, '#F4C977');
    }
  }

  if (a.emote) {
    drawEmoteGlyph(ctx, x, y - 6, a.emote, tick);
  }
}

/**
 * Renders the named Terrarium Companion as an unmistakable emotional focal point
 * with Band 1 dark outlines (#121614) and Band 4 bright highlights (#FFFFFF / #FFFCEB)
 * so every species pops cleanly in both warm color and pure B&W grayscale.
 */
function drawCompanion(
  ctx: CanvasRenderingContext2D,
  c: CompanionEntity,
  tick: number,
  isToughDay: boolean
) {
  const x = Math.round(c.x);
  const groundY = Math.round(c.y);
  const hopY = Math.round(c.hopOffset);
  const y = groundY + hopY;
  const f = c.facing;
  const isCurled =
    c.state === 'curled' || c.state === 'hearth_comfort' || c.state === 'ruins_nap';
  const isWaiting = c.state === 'waiting_path';
  const isExcited = c.affectionTimer > 0 || c.state === 'restoring_help';
  const wag = isExcited ? (tick % 4 < 2 ? -1 : 0) : tick % 10 < 3 ? -1 : 0;
  const step = Math.abs(c.targetX - c.x) > 1.2 ? Math.floor(c.animPhase) % 2 : 0;

  // Ground contact shadow stays anchored on terrain during hops
  rect(ctx, x - 3, groundY, 7, 1, 'rgba(10, 14, 12, 0.65)');

  // Subtle Band 4 warm lantern aura beside companion on tough days
  if (isToughDay && c.state === 'hearth_comfort') {
    const pulseAlpha = tick % 8 < 4 ? 0.24 : 0.14;
    ctx.fillStyle = `rgba(255, 246, 206, ${pulseAlpha})`;
    ctx.fillRect(x - 4, y - 5, 9, 6);
    // Tiny warm lantern pixel tucked beside companion
    px(ctx, x - f * 3, groundY - 1, '#FFFCEB');
    px(ctx, x - f * 3, groundY - 2, '#141816');
  }

  if (c.species === 'cat') {
    if (isCurled) {
      // Dark Band 1 base outline + curled cat silhouette + Band 4 collar & bright tail tip
      rect(ctx, x - 2, y - 3, 5, 3, '#141816');
      rect(ctx, x - 2, y - 2, 4, 2, '#6A7572');
      px(ctx, x - 1, y - 3, '#141816'); // Ears
      px(ctx, x + 1, y - 3, '#141816');
      px(ctx, x - 1, y - 2, '#FFFFFF'); // Bright inner ear/scarf glint
      rect(ctx, x, y - 2, 2, 1, '#FFFDF6'); // Band 4 scarf
      px(ctx, x + 2, y - 2 + wag, '#FFFFFF'); // Bright wagging tail tip
    } else {
      // Sitting/trotting cat with crisp upright bright-tipped tail
      px(ctx, x - 1, y - 1, '#121614');
      px(ctx, x + 1, y - 1 - step, '#121614');
      rect(ctx, x - 2, y - 4, 5, 3, '#121614'); // Dark outline
      rect(ctx, x - 1, y - 3, 3, 2, '#73807C'); // Body
      rect(ctx, x - 1, y - 3, 3, 1, '#FFFDF6'); // Crisp Band 4 scarf
      // Head + pointed ears
      rect(ctx, x + f - 1, y - 5, 3, 2, '#7D8B87');
      px(ctx, x + f - 1, y - 6, '#121614');
      px(ctx, x + f + 1, y - 6, '#121614');
      px(ctx, x + f + (f > 0 ? 1 : -1), y - 5, '#FFFFFF'); // Bright eye glint
      // Upright curved tail with Band 4 bright tip
      px(ctx, x - f * 2, y - 3, '#5C6663');
      px(ctx, x - f * 2, y - 4 + wag, '#FFFFFF');
      px(ctx, x - f * 3, y - 5 + wag, '#FFFCEB');
    }
  } else if (c.species === 'owl') {
    const flying = Math.abs(c.targetX - c.x) > 4 && !isCurled && !isWaiting;
    const flutter = isExcited || flying ? (tick % 4 < 2 ? -1 : 1) : 0;
    if (c.state === 'ruins_nap') {
      // Tucked sleeping owl beside ash pit
      rect(ctx, x - 2, y - 4, 5, 4, '#141816');
      rect(ctx, x - 1, y - 3, 3, 3, '#695E54');
      rect(ctx, x - 1, y - 2, 3, 1, '#FFFDF6'); // Pale chest band
      px(ctx, x - 1, y - 4, '#141816');
      px(ctx, x + 1, y - 4, '#141816');
    } else {
      // Round owl with dark Band 1 silhouette, Band 4 bright eyes & chest, animated wings
      rect(ctx, x - 2, y - 5, 5, 4, '#141816');
      rect(ctx, x - 1, y - 5, 3, 4, '#73675B');
      rect(ctx, x - 1, y - 3, 3, 2, '#FFFDF6'); // Crisp Band 4 pale chest
      // Ear tufts
      px(ctx, x - 2, y - 6, '#141816');
      px(ctx, x + 2, y - 6, '#141816');
      // Big bright Band 4 eyes
      px(ctx, x - 1, y - 4, '#FFFFFF');
      px(ctx, x + 1, y - 4, '#FFFFFF');
      px(ctx, x, y - 3, '#F2C86B'); // Beak
      // Wings (flutter on tap or glide)
      px(ctx, x - 3, y - 4 + flutter, '#141816');
      px(ctx, x - 3, y - 3 + flutter, '#FFFCEB');
      px(ctx, x + 3, y - 4 + flutter, '#141816');
      px(ctx, x + 3, y - 3 + flutter, '#FFFCEB');
      if (!flying) {
        px(ctx, x - 1, y - 1, '#F2C86B');
        px(ctx, x + 1, y - 1, '#F2C86B');
      }
    }
  } else if (c.species === 'sprout') {
    const leafBob = isExcited ? (tick % 4 < 2 ? -1 : 0) : tick % 8 < 4 ? 0 : -1;
    // Moss Sprout: dark Band 1 outlined round spirit + glowing Band 4 twin-leaf crown!
    rect(ctx, x - 2, y - 4, 5, 4, '#121614'); // Outline
    rect(ctx, x - 2, y - 3, 5, 2, '#6BA374'); // Moss body
    rect(ctx, x - 1, y - 4, 3, 3, '#88C490'); // Lit crown
    // Bright Band 4 expressive eyes
    if (c.state === 'ruins_nap') {
      px(ctx, x - 1, y - 2, '#121614');
      px(ctx, x + 1, y - 2, '#121614');
    } else {
      px(ctx, x - 1, y - 3, '#FFFFFF');
      px(ctx, x + 1, y - 3, '#FFFFFF');
    }
    // Crisp Band 4 twin sprout leaves & dew pixel on top
    px(ctx, x, y - 5 + leafBob, '#9AD4A1');
    px(ctx, x - 1, y - 6 + leafBob, '#FFFFFF');
    px(ctx, x + 1, y - 6 + leafBob, '#FFFCEB');
    px(ctx, x - 2, y - 6 + leafBob, '#121614');
    // Tiny stepping feet
    px(ctx, x - 1, y - 1, '#FFFDF6');
    px(ctx, x + 1, y - 1 - step, '#FFFDF6');
  } else {
    // Fox (default): crisp Band 1 dark ears/legs + russet body + unmistakable Band 4 scarf & bright fluffy tail!
    if (isCurled) {
      rect(ctx, x - 2, y - 3, 6, 3, '#141816'); // Dark outline
      rect(ctx, x - 2, y - 2, 4, 2, '#DF8F52'); // Curled russet body
      px(ctx, x - 2, y - 3, '#141816'); // Dark ear tip
      px(ctx, x, y - 3, '#141816');
      px(ctx, x - 1, y - 2, '#FFFDF6'); // Bright scarf/cheek
      rect(ctx, x + 1, y - 2 + wag, 2, 1, '#FFFFFF'); // Band 4 bright tail tip
      px(ctx, x + 2, y - 3 + wag, '#FFFCEB');
    } else {
      // Alert sitting (waiting_path) or trotting fox
      px(ctx, x - 1, y - 1, '#121614');
      px(ctx, x + 1, y - 1 - step, '#121614');
      rect(ctx, x - 2, y - 4, 5, 3, '#121614'); // Dark outline
      rect(ctx, x - 1, y - 3, 3, 2, '#E29254'); // Body
      rect(ctx, x + (f > 0 ? 0 : -1), y - 3, 2, 1, '#FFFDF6'); // Band 4 chest scarf
      // Head + sharp dark-tipped ears with Band 4 inner highlight
      rect(ctx, x + f - 1, y - 5, 3, 2, '#E89B5D');
      px(ctx, x + f - 1, y - 6, '#121614');
      px(ctx, x + f + 1, y - 6, '#121614');
      px(ctx, x + f, y - 5, '#FFFDF6'); // Bright snout/cheek accent
      px(ctx, x + f * 2, y - 4, '#121614'); // Nose tip
      // Fluffy Band 4 white-tipped tail
      px(ctx, x - f * 2, y - 3, '#DF8F52');
      rect(ctx, x - f * 3, y - 4 + wag, 2, 2, '#FFFFFF');
      px(ctx, x - f * 3, y - 3 + wag, '#121614');
    }
  }

  // Persistent gentle ♥ beside companion on tough days, or active tap/return emote
  const activeEmote =
    c.emote ?? (isToughDay && c.state === 'hearth_comfort' && tick % 18 < 10 ? 'heart' : null);
  if (activeEmote) {
    drawEmoteGlyph(ctx, x, y - 9, activeEmote, tick);
  }
}

function drawTerrariumScene(
  ctx: CanvasRenderingContext2D,
  sim: TerrariumSim,
  weather: WeatherState,
  evolution: TerrariumEvolution,
  evergreenRank: number,
  isToughDay: boolean
) {
  ctx.imageSmoothingEnabled = false;
  const t = sim.elapsedTime;
  const tick = Math.floor(t * 10);
  const tier = sim.tier;
  const stage = evolution.botanicalStage;
  const sig = evolution.pillarSignatures;
  const season = evolution.season;
  const decay = evolution.decay;
  const blend = sim.blend;

  const decayVis = blend.decayVisual;
  const isOvergrown = decayVis > 0.2;
  const isWeathered = decayVis > 0.55;
  const isRuins = decayVis >= 0.85 && !decay.isRestoring;
  const isRestoring = decay.isRestoring;
  const isWinter = season === 'winter';
  const isAutumn = season === 'autumn';
  const isSpring = season === 'spring';
  const isSummer = season === 'summer';

  const moisture = blend.puddleLevel;
  const bloomsActive = sim.hasPostRainBlooms(weather, decay);
  const indoorsCount = sim.getIndoorsCount();
  const lanternPulse = sim.lanternPulseTimer > 0;
  const isRainy = blend.rainIntensity > 0.08;
  const isStorm = weather.skyCondition === 'storm';
  const isRadiant = weather.atmosphereMode === 'radiant';
  const isThriving = weather.campVitalityMode === 'thriving';
  const isResting = weather.campVitalityMode === 'resting';
  const campfireLit = sim.isCampfireLit(weather, decay);
  const daylight = evolution.daylightPhase;
  const hearthActive = blend.hearthGlow > 0.35 && !isRuins;
  const windowsLit = (!isWeathered || isRestoring) && blend.hearthGlow > 0.28;

  // 1. Band 1: Deep backdrop with subtle ambient halo
  rect(ctx, 0, 0, W, H, '#111513');
  const haloRgb =
    isWinter
      ? '216, 232, 240'
      : isRadiant || isAutumn || daylight === 'dusk'
        ? '234, 190, 118'
        : '155, 195, 160';
  const haloStrength =
    (isRadiant ? 0.095 : daylight === 'dusk' ? 0.075 : 0.055) * (1 - decayVis * 0.45);
  for (let y = 4; y < 88; y += 2) {
    const dy = (y - 50) / 44;
    if (Math.abs(dy) >= 1) continue;
    const span = Math.floor(Math.sqrt(1 - dy * dy) * 72);
    const alpha = haloStrength * (1 - dy * dy);
    ctx.fillStyle = `rgba(${haloRgb}, ${alpha.toFixed(3)})`;
    ctx.fillRect(DOME_CX - span, y, span * 2, 2);
  }

  // 2. Band 2: Wooden shelf at bottom
  rect(ctx, 0, 88, W, 1, '#7A6350');
  rect(ctx, 0, 89, W, 5, '#544133');
  rect(ctx, 0, 94, W, 3, '#3D2E24');
  rect(ctx, 0, 97, W, 7, '#191410');
  rect(ctx, 8, 90, 26, 1, '#665040');
  rect(ctx, 48, 92, 34, 1, '#443428');
  rect(ctx, 98, 90, 42, 1, '#665040');
  rect(ctx, 118, 92, 24, 1, '#443428');
  rect(ctx, 18, 89, 124, 2, 'rgba(12, 14, 13, 0.65)');

  // 3. Band 1 -> Band 2 Sky inside dome (blends weather, season & local daylight)
  const skyBands = isRadiant
    ? ['#131A24', '#1A2330', '#252E3A', '#3B3430', '#534131']
    : isStorm || isRuins
      ? ['#12171B', '#171E24', '#1E272D', '#263137', '#2E3A40']
      : isWinter
        ? ['#15202A', '#1C2B36', '#263844', '#334854', '#465D68']
        : weather.atmosphereMode === 'misty'
          ? ['#151B1C', '#1C2425', '#242E2F', '#2E3A3B', '#384646']
          : daylight === 'night'
            ? ['#0F151E', '#151E2A', '#1C2734', '#24313E', '#2D3C47']
            : daylight === 'dusk' || isAutumn
              ? ['#151C26', '#1E2733', '#2A313C', '#3D3835', '#524438']
              : daylight === 'morning'
                ? ['#17242C', '#1F3038', '#293E46', '#374E54', '#4A5F60']
                : ['#162229', '#1D2D35', '#263A43', '#324951', '#40585B'];

  for (let y = 9; y <= DOME_BASE_Y; y += 1) {
    const hw = getDomeHalfWidthAtY(y);
    if (hw <= 0) continue;
    const ratio = Math.min(0.999, Math.max(0, (y - 9) / 62));
    const bandIdx = Math.min(skyBands.length - 1, Math.floor(ratio * skyBands.length));
    rect(ctx, DOME_CX - hw, y, hw * 2 + 1, 1, skyBands[bandIdx]);
  }

  // Smooth luminance overlay modulated by continuous blend.skyLuminance
  if (blend.skyLuminance < 0.65) {
    const dimAlpha = Math.min(0.24, (0.65 - blend.skyLuminance) * 0.45);
    ctx.fillStyle = `rgba(10, 14, 18, ${dimAlpha.toFixed(3)})`;
    for (let y = 9; y <= 68; y += 2) {
      const hw = getDomeHalfWidthAtY(y);
      if (hw > 0) ctx.fillRect(DOME_CX - hw, y, hw * 2 + 1, 2);
    }
  }

  // 4. Band 4 Celestial Geometry (moon/stars vs crisp sun disc + Evergreen Rank 3+ meteor streak)
  if ((isRadiant || daylight === 'night') && !isStorm) {
    const mx = 104;
    const my = 20;
    rect(ctx, mx - 1, my - 3, 4, 1, '#FCF2CE');
    rect(ctx, mx - 2, my - 2, 3, 1, '#FCF2CE');
    rect(ctx, mx - 3, my - 1, 3, 3, '#FCF2CE');
    rect(ctx, mx - 2, my + 2, 3, 1, '#FCF2CE');
    rect(ctx, mx - 1, my + 3, 4, 1, '#FCF2CE');
    for (const [sx, sy, phase] of STARS) {
      if (!isInsideDome(sx, sy)) continue;
      const blink = (tick + phase) % 14;
      px(ctx, sx, sy, blink < 4 ? '#FFF6D6' : '#B8C6D0');
    }
  } else if (
    (weather.skyCondition === 'clear' ||
      (weather.skyCondition === 'partly_cloudy' && weather.atmosphereMode !== 'misty')) &&
    !isRuins
  ) {
    const sx = daylight === 'morning' ? 54 : daylight === 'dusk' ? 112 : 103;
    const sy = daylight === 'morning' || daylight === 'dusk' ? 24 : 21;
    ctx.fillStyle = 'rgba(250, 240, 200, 0.17)';
    ctx.fillRect(sx - 5, sy - 5, 11, 11);
    rect(ctx, sx - 2, sy - 3, 5, 7, '#FBF1CE');
    rect(ctx, sx - 3, sy - 2, 7, 5, '#FBF1CE');
    rect(ctx, sx - 1, sy - 1, 3, 3, '#FFFBE8');
  } else if (!isRainy) {
    for (const [sx, sy, phase] of STARS.slice(0, 5)) {
      if (!isInsideDome(sx, sy)) continue;
      const blink = (tick + phase) % 16;
      px(ctx, sx, sy, blink < 3 ? '#EEF4F7' : '#8FA3AE');
    }
  }

  // Evergreen Rank 3+: Occasional bright Band 4 shooting star / meteor streak in clear skies
  if (sim.meteor) {
    const m = sim.meteor;
    const mx = Math.round(m.x);
    const my = Math.round(m.y);
    if (isInsideDome(mx, my)) {
      px(ctx, mx, my, '#FFFFFF');
      if (isInsideDome(mx - 2, my - 1)) px(ctx, mx - 2, my - 1, '#FFF6D4');
      if (isInsideDome(mx - 4, my - 1)) px(ctx, mx - 4, my - 1, 'rgba(248, 240, 205, 0.7)');
      if (isInsideDome(mx - 6, my - 2)) px(ctx, mx - 6, my - 2, 'rgba(235, 228, 200, 0.35)');
    }
  }

  // 5. Band 4 Diagonal Sunbeams
  if (weather.sunbeams && !isWeathered) {
    for (let i = 0; i < 3; i += 1) {
      const startX = 44 + i * 24;
      for (let step = 0; step < 52; step += 1) {
        const bx = Math.round(startX + step * 0.45);
        const by = 14 + step;
        for (let w = 0; w < 5; w += 1) {
          if (isInsideDome(bx + w, by) && by < getGroundY(bx + w)) {
            ctx.fillStyle =
              w === 2 ? 'rgba(250, 242, 212, 0.15)' : 'rgba(245, 236, 204, 0.08)';
            ctx.fillRect(bx + w, by, 1, 1);
          }
        }
      }
    }
  }

  // 6. Band 3 Drifting Pixel Clouds (count & density smoothly governed by blend.cloudDensity)
  const cloudCount = Math.max(1, Math.min(CLOUDS.length, Math.round(blend.cloudDensity * 4)));
  const cloudSpeedMult =
    weather.skyCondition === 'storm'
      ? 1.9
      : weather.skyCondition === 'drizzle'
        ? 1.25
        : weather.skyCondition === 'partly_cloudy'
          ? 0.9
          : 0.55;
  const cloudFill = isStorm ? '#627078' : isRainy ? '#74848C' : '#869AA2';
  const cloudHighlight = isStorm ? '#8D9CA4' : isWinter ? '#DCE6EC' : '#B7C7CD';

  for (const c of CLOUDS.slice(0, cloudCount)) {
    const cx =
      24 +
      (((c.x - 24 + t * c.speed * cloudSpeedMult + sim.cloudOffsetNudge) % 112) + 112) % 112;
    const baseX = Math.round(cx);
    for (let dx = 0; dx < c.w; dx += 1) {
      const x = baseX + dx;
      const isMiddle = dx > 2 && dx < c.w - 3;
      if (isInsideDome(x, c.y)) px(ctx, x, c.y, cloudFill);
      if (isInsideDome(x, c.y + 1)) px(ctx, x, c.y + 1, cloudFill);
      if (isMiddle && isInsideDome(x, c.y - 1)) px(ctx, x, c.y - 1, cloudHighlight);
      if (dx > 4 && dx < c.w - 5 && isInsideDome(x, c.y - 2)) px(ctx, x, c.y - 2, cloudHighlight);
    }
  }

  // Localized Breeze Ripple ribbon when user taps open sky
  if (sim.breezeRipple) {
    const br = sim.breezeRipple;
    const progress = br.age / br.maxAge;
    const leadX = Math.round(br.x + br.dir * progress * 24);
    const alpha = Math.max(0.18, 0.85 * (1 - progress));
    ctx.fillStyle = `rgba(244, 248, 250, ${alpha.toFixed(2)})`;
    for (let seg = 0; seg < 7; seg += 1) {
      const rx = leadX - br.dir * seg;
      const ry = br.y + Math.round(Math.sin((seg + progress * 8) * 0.9));
      if (isInsideDome(rx, ry)) ctx.fillRect(rx, ry, 1, 1);
    }
  }

  // 7. Band 2 Distant hills inside dome
  for (let x = DOME_CX - DOME_RX + 2; x <= DOME_CX + DOME_RX - 2; x += 1) {
    const hillTop = Math.round(
      62 - Math.sin((x - 20) * 0.055) * 4 - Math.cos((x - 50) * 0.09) * 2
    );
    const groundY = getGroundY(x);
    for (let y = hillTop; y < groundY; y += 1) {
      if (isInsideDome(x, y)) {
        px(ctx, x, y, isWinter && y === hillTop ? '#9CB0BA' : '#323E3B');
      }
    }
  }

  // 8. Layered Soil (Band 1), Pebbles (Band 2/3), and Seasonal + Lushness Moss Depth
  const mossTopColor = isWinter
    ? '#CFDCE0'
    : isRuins
      ? '#647664'
      : isAutumn
        ? '#A49B6E'
        : blend.lushness >= 0.82 || bloomsActive || isSummer
          ? '#9ACC9F'
          : isResting
            ? '#7F9C83'
            : '#88B68F';
  const mossMidColor = isWinter
    ? '#879EA6'
    : isRuins
      ? '#495A4B'
      : isAutumn
        ? '#776D4D'
        : blend.lushness >= 0.82 || bloomsActive || isSummer
          ? '#6E9F76'
          : isResting
            ? '#5B785F'
            : '#618C68';
  const mossDeepColor = '#3C5441';
  const mossDepth = stage === 0 ? 2 : stage === 1 ? 3 : stage === 2 ? 4 : 5;

  for (let x = DOME_CX - DOME_RX + 1; x <= DOME_CX + DOME_RX - 1; x += 1) {
    const gy = getGroundY(x);
    for (let y = gy; y <= DOME_BASE_Y - 1; y += 1) {
      if (!isInsideDome(x, y)) continue;
      if (y === gy) {
        const soilFleck = stage === 0 && (x * 7) % 9 === 0;
        px(ctx, x, y, soilFleck ? '#5A4738' : mossTopColor);
      } else if (y <= gy + Math.max(1, mossDepth - 2)) {
        px(ctx, x, y, mossMidColor);
      } else if (y <= gy + mossDepth) {
        px(ctx, x, y, mossDeepColor);
      } else if (y <= 79) {
        const hash = (x * 37 + y * 17) % 11;
        px(ctx, x, y, hash === 0 ? '#362920' : hash === 5 ? '#1C1510' : '#261D17');
      } else {
        const pebble = (x * 13 + y * 29) % 5;
        const pebbleColor =
          pebble === 0
            ? '#8E8A82'
            : pebble === 1
              ? '#58544E'
              : pebble === 2
                ? '#A29D94'
                : '#3D3A36';
        px(ctx, x, y, pebbleColor);
      }
    }
  }

  // Swaying grass blades, spring blossoms, wilted stems (weathered), & ragged overgrowth (decay > 0.2)
  const breezeBoost = sim.breezeRipple ? sim.breezeRipple.dir : 0;
  const windFreq = isStorm ? 6.5 : isRainy ? 4.0 : 2.2;
  const sway =
    breezeBoost !== 0
      ? breezeBoost
      : isStorm
        ? Math.round(Math.sin(t * windFreq))
        : isRainy || isThriving
          ? Math.round(Math.sin(t * windFreq) * 0.75)
          : 0;

  const grassSpots =
    stage >= 3 || isOvergrown
      ? [30, 34, 40, 46, 56, 65, 68, 88, 92, 118, 124, 128, 132]
      : [32, 40, 56, 65, 68, 88, 92, 124, 128];
  for (let i = 0; i < grassSpots.length; i += 1) {
    const fx = grassSpots[i];
    const fy = getGroundY(fx) - 1;
    const tipShift = sway !== 0 && (tick + i) % 6 < 3 ? sway : 0;
    px(ctx, fx, fy, mossTopColor);
    if (isOvergrown && !isRestoring) {
      // Taller ragged overgrown grass tufts
      px(ctx, fx, fy - 1, mossMidColor);
      px(ctx, fx + (i % 2 === 0 ? -1 : 1), fy - 2, mossTopColor);
      if (isWeathered && i % 3 === 0) {
        // Wilted drooping flower stem
        px(ctx, fx + 1, fy - 1, '#5D665C');
        px(ctx, fx + 2, fy, '#444C45');
      }
    } else if (isSpring && !isWeathered) {
      // Spring fresh bright pixel blossoms
      px(ctx, fx + tipShift, fy - 1, i % 2 === 0 ? '#FFFFFF' : '#FFF4C8');
    } else if ((isThriving || stage >= 3) && !isWinter) {
      px(ctx, fx + tipShift, fy - 1, i % 2 === 0 ? '#FAF2D2' : '#A8DBA8');
    } else if (i % 2 === 0) {
      px(ctx, fx + tipShift, fy - 1, mossTopColor);
    }
  }

  // Dynamic Rain Pools (driven by smooth blend.puddleLevel)
  if (moisture >= 0.35) {
    for (const basin of PUDDLE_BASINS) {
      const hw = getPuddleHalfWidth(basin, moisture);
      if (hw <= 0) continue;
      const py = getGroundY(basin.x);
      rect(ctx, basin.x - hw - 1, py, (hw + 1) * 2 + 1, 1, '#2D3A3E');
      rect(ctx, basin.x - hw, py, hw * 2 + 1, 1, '#6898B5');
      if (moisture >= 0.65) {
        rect(ctx, basin.x - hw + 1, py + 1, Math.max(2, hw * 2 - 1), 1, '#446B82');
      }
      const glintX = basin.x - hw + 1 + ((tick + basin.x) % Math.max(2, hw * 2 - 1));
      px(ctx, glintX, py, isRadiant || lanternPulse ? '#FFF8DA' : '#F4FBFF');
    }
  }

  // Post-Rain Ecological Payoff: Bright Band 4 Pixel Mushrooms, Fresh Ferns/Clover & Wildflowers
  if (bloomsActive && !isWinter) {
    const mushroomXs = [38, 46, 63, 71, 84, 92];
    for (let i = 0; i < mushroomXs.length; i += 1) {
      const mx = mushroomXs[i];
      const my = getGroundY(mx);
      if (i % 2 === 0) {
        px(ctx, mx, my - 1, '#EFECE4');
        rect(ctx, mx - 1, my - 2, 3, 1, '#FFF8DF');
        px(ctx, mx, my - 3, '#FFFFFF');
      } else {
        px(ctx, mx - 1, my - 1, '#98D49E');
        px(ctx, mx + 1, my - 1, '#98D49E');
        px(ctx, mx, my - 2, '#FFFBE8');
      }
    }
  }

  // 9. Miniature Woodland Pond (Tier 2+)
  if (tier >= 2) {
    const pondY = getGroundY(LANDMARKS.pondCenterX);
    const shimmerOffset = Math.floor(tick / 4) % 3;
    for (let x = 94; x <= 112; x += 1) {
      const wDepth = Math.abs(x - LANDMARKS.pondCenterX) < 6 ? 3 : 2;
      for (let dy = 0; dy < wDepth; dy += 1) {
        px(ctx, x, pondY + dy, dy === 0 ? (isWinter ? '#89AEC2' : '#689AB8') : '#40657D');
      }
    }
    px(ctx, 98 + shimmerOffset, pondY, '#EAF4FA');
    px(ctx, 106 - shimmerOffset, pondY + 1, '#BFD9E8');

    for (const r of sim.pondRipples) {
      const stageFrac = r.age / r.maxAge;
      const maxR = r.maxRadius ?? 2;
      const rad = Math.max(1, Math.round(stageFrac * maxR));
      px(ctx, r.x - rad, r.y, '#FFFFFF');
      px(ctx, r.x + rad, r.y, '#FFFFFF');
      if (stageFrac < 0.35) px(ctx, r.x, r.y, '#FFFCEB');
    }

    for (const fish of sim.leapingFish) {
      const fx = Math.round(fish.x);
      const fy = Math.round(fish.y);
      const dir = fish.vx >= 0 ? 1 : -1;
      px(ctx, fx, fy, '#FFFFFF');
      px(ctx, fx + dir, fy, '#EAF6FF');
      px(ctx, fx - dir, fy + (fish.vy < 0 ? 1 : -1), '#C8E4F4');
    }
  }

  // Evergreen Rank 2+: Blooming Hillside Orchard Trees (distinct round crowns + Band 4 blossoms)
  if (tier >= 5 && evergreenRank >= 2) {
    const drawOrchardTree = (ox: number) => {
      const oy = getGroundY(ox);
      rect(ctx, ox, oy - 4, 2, 4, '#5A4130');
      const crownDark = isAutumn ? '#7B5A3A' : '#4E7B57';
      const crownLight = isAutumn ? '#B38856' : '#7DB386';
      rect(ctx, ox - 3, oy - 8, 8, 4, crownDark);
      rect(ctx, ox - 2, oy - 10, 6, 3, crownLight);
      if (isWinter) {
        rect(ctx, ox - 2, oy - 10, 6, 1, '#F2F8FC');
      } else if (!isRuins) {
        // Bright Band 4 orchard blossom / fruit glints
        px(ctx, ox - 1, oy - 8, '#FFFCEB');
        px(ctx, ox + 2, oy - 9, '#FFFFFF');
        px(ctx, ox + 1, oy - 6, '#FFF4C8');
      }
    };
    drawOrchardTree(36);
    drawOrchardTree(122);
  }

  // Continuous Botanical Maturity Pine Trees (+ Winter Snow Caps + Summer Dense Highlights)
  const drawPine = (tx: number, baseHeight: number, offsetPhase = 0) => {
    const base = getGroundY(tx);
    const nearBreeze = sim.breezeRipple && Math.abs(sim.breezeRipple.x - tx) < 34;
    const tipShift =
      nearBreeze && sim.breezeRipple
        ? sim.breezeRipple.dir
        : sway !== 0 && (tick + offsetPhase) % 6 < 3
          ? sway
          : 0;

    const height =
      stage === 0
        ? Math.min(6, baseHeight)
        : stage === 1
          ? Math.min(9, baseHeight)
          : stage === 2
            ? Math.max(10, baseHeight)
            : Math.max(13, baseHeight + 2);

    const dark = isAutumn ? '#5C543A' : '#46684E';
    const mid = isAutumn ? '#8A7B52' : isSummer ? '#78AB81' : '#6B9973';
    const light = isWinter ? '#EDF5FA' : isAutumn ? '#B8A26A' : '#95C49D';

    if (height <= 6) {
      px(ctx, tx, base - 1, '#543D2E');
      rect(ctx, tx - 1, base - 3, 3, 2, mid);
      px(ctx, tx + tipShift, base - 4, light);
      return;
    }

    rect(ctx, tx, base - 3, 2, 3, '#543D2E');
    rect(ctx, tx - 3, base - 5, 8, 2, dark);
    rect(ctx, tx - 2, base - 7, 6, 2, mid);
    if (isWinter) {
      px(ctx, tx - 2, base - 5, '#E4EFF5');
      px(ctx, tx + 3, base - 5, '#E4EFF5');
    }
    if (height >= 10) {
      rect(ctx, tx - 2 + tipShift, base - 9, 6, 2, dark);
      rect(ctx, tx - 1 + tipShift, base - 11, 4, 2, mid);
      if (height >= 13) {
        rect(ctx, tx - 1 + tipShift, base - 13, 4, 2, dark);
        rect(ctx, tx + tipShift, base - 15, 2, 2, light);
      } else {
        rect(ctx, tx + tipShift, base - 13, 2, 2, light);
      }
      if (isSpring && !isWeathered) {
        px(ctx, tx - 1, base - 7, '#FFFCEB');
      }
    } else {
      rect(ctx, tx - 1 + tipShift, base - 9, 4, 2, light);
    }
  };

  drawPine(27, 8, 0);
  drawPine(130, 8, 2);
  if (tier >= 2 || stage >= 2) {
    drawPine(31, 13, 1);
    drawPine(64, 11, 3);
    drawPine(126, 13, 2);
  }

  // Evergreen Rank 3+: Ancient Mossy Stone Archway framing the clearing
  if (tier >= 5 && evergreenRank >= 3) {
    const ax = 54;
    const ay = getGroundY(ax);
    rect(ctx, ax - 3, ay - 9, 2, 9, '#7B827D');
    rect(ctx, ax + 3, ay - 9, 2, 9, '#7B827D');
    rect(ctx, ax - 3, ay - 11, 8, 2, '#99A19B');
    rect(ctx, ax - 2, ay - 12, 6, 1, isWinter ? '#EDF5FA' : '#8CC295'); // Moss or snow crown
    px(ctx, ax - 3, ay - 6, '#6EA378');
    px(ctx, ax + 4, ay - 4, '#6EA378');
    if (windowsLit) {
      px(ctx, ax, ay - 10, '#FFFCEB'); // Tiny archway keystone lantern
    }
  }

  // Tier 4+: Watchtower / Observatory (+ Evergreen Rank 4+ Rotating Astronomical Ring!)
  if (tier >= 4) {
    const wx = 58;
    const wy = getGroundY(wx + 3);
    rect(ctx, wx, wy - 20, 8, 20, '#5E6664');
    rect(ctx, wx + 1, wy - 20, 2, 20, '#78827F');
    rect(ctx, wx + 6, wy - 20, 2, 20, '#3D4442');
    rect(ctx, wx - 1, wy - 24, 10, 4, '#2E241C');

    if (windowsLit) {
      const beaconBright = isRadiant || indoorsCount > 0 || lanternPulse || tick % 10 < 5;
      if (lanternPulse) {
        ctx.fillStyle = 'rgba(255, 250, 220, 0.36)';
        ctx.fillRect(wx, wy - 25, 8, 6);
      }
      rect(ctx, wx + 2, wy - 23, 4, 2, beaconBright ? '#FFFFFF' : '#E8C572');
    } else {
      // Dimmed/shuttered tower window in weathered/ruins
      rect(ctx, wx + 2, wy - 23, 4, 2, '#222826');
    }

    rect(ctx, wx - 1, wy - 25, 10, 1, '#2D1E17');
    rect(ctx, wx + 1, wy - 27, 6, 2, '#7D4E38');
    rect(ctx, wx + 3, wy - 29, 2, 2, isWinter ? '#EDF5FA' : '#99644A');

    // Weathered ivy & Ruins stone cracks on watchtower
    if (isWeathered) {
      px(ctx, wx + 1, wy - 6, '#39523E');
      px(ctx, wx + 2, wy - 10, '#4E6B53');
      px(ctx, wx + 6, wy - 14, '#39523E');
    }
    if (isRuins) {
      px(ctx, wx + 2, wy - 27, '#1B2226'); // Roof notch
      px(ctx, wx + 5, wy - 12, '#1E2528'); // Stone crack
    }

    // Evergreen Rank 4+: Rotating Band 4 Astronomical Ring atop watchtower!
    if (tier >= 5 && evergreenRank >= 4) {
      const rx = wx + 4;
      const ry = wy - 33;
      const phase = t * 1.6;
      rect(ctx, rx, wy - 31, 1, 2, '#CBD5D0');
      for (let i = 0; i < 6; i += 1) {
        const ang = phase + (i * Math.PI) / 3;
        const pxX = Math.round(rx + Math.cos(ang) * 4);
        const pxY = Math.round(ry + Math.sin(ang) * 2);
        if (isInsideDome(pxX, pxY)) {
          px(ctx, pxX, pxY, i % 2 === 0 ? '#FFFFFF' : '#F3DC98');
        }
      }
      px(ctx, rx, ry, '#FFFCEB');
    }

    const gx = 37;
    const gy = getGroundY(gx + 6);
    rect(ctx, gx, gy - 1, 10, 2, '#5E4838');
    px(ctx, gx + 1, gy - 2, '#95C49D');
    px(ctx, gx + 3, gy - 2, isRuins ? '#5A635B' : '#FAF2D2');
    px(ctx, gx + 5, gy - 2, '#95C49D');
    px(ctx, gx + 7, gy - 2, isRuins ? '#5A635B' : '#FAF2D2');
    px(ctx, gx + 9, gy - 2, '#95C49D');
  }

  // Tier 5: Background cottage
  if (tier >= 5) {
    const cx = 94;
    const cy = getGroundY(cx + 5) - 2;
    rect(ctx, cx, cy - 8, 11, 8, '#6B5442');
    rect(ctx, cx - 1, cy - 9, 13, 1, '#2B1D16');
    rect(ctx, cx, cy - 11, 11, 2, '#8F5B42');
    rect(ctx, cx + 2, cy - 12, 7, 1, isWinter ? '#F0F7FB' : '#A66D52');
    if (windowsLit) {
      rect(
        ctx,
        cx + 4,
        cy - 6,
        3,
        3,
        isWinter || indoorsCount > 0 || lanternPulse ? '#FFF7D6' : '#FCEBB2'
      );
      px(ctx, cx + 5, cy - 5, '#FFFFFF');
    } else {
      rect(ctx, cx + 4, cy - 6, 3, 3, '#28231E');
    }
  }

  // Tier 1+ or Stage 2+: Cobblestone Path, Stepping Stones & Path Lanterns
  if (tier >= 1 || stage >= 2) {
    const stones =
      sig.physical >= 1 || stage >= 2
        ? [40, 46, 51, 56, 62, 68, 74, 80, 86, 91, 114, 120]
        : [46, 51, 56, 62, 68, 74, 80, 86, 91];
    for (let i = 0; i < stones.length; i += 1) {
      const sx = stones[i];
      const sy = getGroundY(sx);
      // In ruins, moss creeps across alternating cobblestones
      const mossyStone = isRuins && i % 2 === 1;
      rect(ctx, sx, sy, 3, 1, mossyStone ? '#57735B' : i % 2 === 0 ? '#B5B1A7' : '#8F8B82');
      if (mossyStone) {
        px(ctx, sx + 1, sy - 1, '#68856B');
      }
    }

    if (tier >= 1) {
      const lanternXs = tier >= 3 ? [53, 66, 91] : [66, 91];
      for (const lx of lanternXs) {
        const ly = getGroundY(lx);
        rect(ctx, lx, ly - 4, 1, 4, '#3D3A36');
        if (!windowsLit) {
          px(ctx, lx, ly - 5, '#4A504C');
        } else if (isRadiant || lanternPulse || isWinter || isRestoring) {
          ctx.fillStyle = lanternPulse
            ? 'rgba(255, 250, 218, 0.42)'
            : 'rgba(255, 244, 195, 0.28)';
          ctx.fillRect(lx - 1, ly - 6, 3, 3);
          px(ctx, lx, ly - 5, '#FFFFFF');
        } else if (weather.atmosphereMode === 'misty') {
          px(ctx, lx, ly - 5, '#6A6E6B');
        } else {
          px(ctx, lx, ly - 5, '#F2D68A');
        }
      }
    }
  }

  // Per-Pillar Signature Landmark: Spiritual
  if (sig.spiritual >= 1) {
    const cx = 56;
    const cy = getGroundY(cx);
    rect(ctx, cx - 1, cy - 2, 3, 2, '#7A807C');
    rect(ctx, cx - 1, cy - 4, 3, 2, '#969C97');
    px(ctx, cx, cy - 3, !windowsLit ? '#3E4541' : isRadiant || lanternPulse ? '#FFFFFF' : '#F6DE92');
    px(ctx, cx, cy - 5, isWinter ? '#ECF4F9' : '#8CB892');

    const wx = 42;
    const wy = getGroundY(wx);
    rect(ctx, wx, wy - 6, 1, 6, '#5A4434');
    rect(ctx, wx, wy - 6, 3, 1, '#7D614B');
    const chimeShift = sway !== 0 ? sway : tick % 10 < 5 ? 0 : 1;
    px(ctx, wx + 2 + (chimeShift > 0 ? 1 : 0), wy - 5, '#FFF8DF');
    px(ctx, wx + 2, wy - 4, '#D6DDD4');
  }
  if (sig.spiritual >= 2) {
    const fx = LANDMARKS.campfireX;
    for (const ox of [-4, -2, 2, 4]) {
      const sx = fx + ox;
      const sy = getGroundY(sx);
      px(ctx, sx, sy, windowsLit && (isRadiant || lanternPulse) ? '#FFF6D8' : '#C8C4B8');
    }
  }

  // Tier 0+: Lantern Tent
  {
    const tx = 44;
    const ty = getGroundY(tx + 5);
    rect(ctx, tx, ty - 2, 12, 2, '#B6AA92');
    rect(ctx, tx + 1, ty - 4, 10, 2, '#C7BBA4');
    rect(ctx, tx + 2, ty - 6, 8, 2, '#B6AA92');
    rect(ctx, tx + 4, ty - 8, 4, 2, isWinter ? '#EDF5FA' : '#9E927B');
    rect(ctx, tx + 5, ty - 9, 2, 1, isWinter ? '#FFFFFF' : '#857A66');
    if (isWeathered && !isRestoring) {
      // Creeping vine on tent edge
      px(ctx, tx + 1, ty - 2, '#3C5941');
      px(ctx, tx + 2, ty - 4, '#4F7054');
    }
    if (windowsLit) {
      const tentGlow = indoorsCount > 0 || isResting || isRadiant || lanternPulse || isWinter || isRestoring;
      rect(ctx, tx + 4, ty - 4, 4, 4, tentGlow ? '#FBE098' : '#F5D282');
      rect(ctx, tx + 5, ty - 3, 2, 2, tentGlow ? '#FFFFFF' : '#FFF6D4');
    } else {
      rect(ctx, tx + 4, ty - 4, 4, 4, '#29241E');
      rect(ctx, tx + 5, ty - 3, 2, 2, '#1A1714');
    }
  }

  // Central Clearing Campfire (Cold Ash Ring in Ruins vs Crackling Fire & Sparks)
  {
    const fx = LANDMARKS.campfireX;
    const fy = getGroundY(fx);
    if (isRuins) {
      // Cold ash campfire ring (Band 2/3 muted ash, zero flame)
      rect(ctx, fx - 2, fy, 5, 1, '#4C504E');
      rect(ctx, fx - 1, fy - 1, 3, 1, '#7A807E');
      px(ctx, fx, fy - 1, '#9BA29F');
    } else {
      rect(ctx, fx - 2, fy, 5, 1, '#4A3425');
      if (campfireLit || sim.hearthSparks.length > 0 || isRestoring) {
        const flicker = tick % 4;
        ctx.fillStyle =
          isRadiant || sim.hearthSparks.length > 0 || isRestoring
            ? 'rgba(255, 236, 168, 0.28)'
            : 'rgba(255, 224, 148, 0.16)';
        ctx.fillRect(fx - 3, fy - 4, 7, 5);
        rect(ctx, fx - 1, fy - 1, 3, 1, '#F2B85C');
        px(ctx, fx, fy - 2, flicker < 2 ? '#FFFFFF' : '#F8DC8E');
        if (isRadiant || isRestoring || flicker % 2 === 0) {
          px(ctx, fx + (flicker === 1 ? 1 : -1), fy - 3, '#FFF8D8');
        }
        if (isRadiant || isRestoring) {
          for (let s = 0; s < 3; s += 1) {
            const sparkAge = (tick + s * 5) % 15;
            const spY = fy - 3 - Math.floor(sparkAge * 0.7);
            const spX = fx + Math.round(Math.sin((sparkAge + s * 2) * 0.6) * 1.6);
            if (isInsideDome(spX, spY)) {
              px(ctx, spX, spY, sparkAge < 8 ? '#FFFCEB' : '#E8D59C');
            }
          }
        }
      } else if (!isStorm) {
        // Lowered embers when quiet_overgrowth or steady day
        px(
          ctx,
          fx,
          fy - 1,
          isOvergrown ? '#6E5A46' : tick % 8 < 4 ? '#E8B86A' : '#8A6444'
        );
      }
    }

    for (const sp of sim.hearthSparks) {
      const sx = Math.round(sp.x);
      const sy = Math.round(sp.y);
      if (isInsideDome(sx, sy)) {
        px(ctx, sx, sy, sp.age < sp.maxAge * 0.5 ? '#FFFFFF' : '#F6DC8C');
      }
    }
  }

  // Tier 2+: Glass Greenhouse (+ Winter Snow Cap + Weathered Dark Vines)
  if (tier >= 2) {
    const gx = 32;
    const gy = getGroundY(gx + 6);
    rect(ctx, gx, gy - 2, 11, 2, '#5E4B3E');
    rect(ctx, gx, gy - 7, 11, 5, 'rgba(148, 192, 212, 0.34)');
    rect(
      ctx,
      gx + 1,
      gy - 6,
      9,
      4,
      !windowsLit
        ? 'rgba(52, 66, 62, 0.38)'
        : indoorsCount > 0 || lanternPulse || isWinter
          ? 'rgba(255, 240, 180, 0.56)'
          : 'rgba(246, 214, 134, 0.34)'
    );
    px(ctx, gx + 2, gy - 3, '#95C49D');
    px(ctx, gx + 5, gy - 4, '#95C49D');
    px(ctx, gx + 8, gy - 3, '#95C49D');
    rect(ctx, gx + 1, gy - 8, 9, 1, isWinter ? '#EDF5FA' : '#A4C8DB');
    rect(ctx, gx + 3, gy - 9, 5, 1, isWinter ? '#FFFFFF' : '#C5DFED');
    rect(ctx, gx, gy - 7, 1, 7, '#90B5C7');
    rect(ctx, gx + 5, gy - 8, 1, 6, '#90B5C7');
    rect(ctx, gx + 10, gy - 7, 1, 7, '#90B5C7');

    if (stage >= 2 || isWeathered) {
      const vineCol = isWeathered ? '#2F4834' : '#88C490';
      px(ctx, gx + 1, gy - 3, vineCol);
      px(ctx, gx + 1, gy - 5, isWeathered ? '#405D45' : '#A4D8AA');
      px(ctx, gx + 2, gy - 7, vineCol);
      if (isWeathered) {
        px(ctx, gx + 8, gy - 6, '#2F4834');
        px(ctx, gx + 9, gy - 4, '#405D45');
      }
    }
  }

  // Tier 1+: Timber Cabin (+ Winter Snow Roof + Decay Ivy/Shutters/Cracks + Perched Owl in Ruins!)
  if (tier >= 1) {
    const bx = 70;
    const by = getGroundY(bx + 10);
    rect(ctx, bx + 14, by - 18, 3, 7, '#64625D');
    rect(ctx, bx + 13, by - 19, 5, 1, isWinter ? '#EDF5FA' : '#85827B');

    const activeHearth =
      hearthActive && (indoorsCount > 0 || isResting || isRainy || lanternPulse || isWinter || isAutumn || isRestoring);
    if (!isRuins && (activeHearth || !isWeathered)) {
      const smokeCount = activeHearth ? 5 : 3;
      const smokeSpeed = activeHearth ? 1.45 : 1.0;
      for (let s = 0; s < smokeCount; s += 1) {
        const age = (Math.floor(tick * smokeSpeed) + s * 4) % 18;
        const sy = by - 20 - Math.floor(age * 0.7);
        const sx = bx + 15 + Math.round(Math.sin((age + s) * 0.45) * 1.8) + (sway > 0 ? 1 : 0);
        if (isInsideDome(sx, sy)) {
          const alpha = Math.max(0.28, (activeHearth ? 0.9 : 0.72) - age * 0.032);
          ctx.fillStyle = `rgba(236, 240, 236, ${alpha.toFixed(2)})`;
          ctx.fillRect(sx, sy, age > 6 && activeHearth ? 2 : 1, activeHearth && age > 10 ? 2 : 1);
        }
      }
      if (tick % 6 < 3 || activeHearth) {
        px(ctx, bx + 15, by - 20 - (tick % 3), '#FFF6CE');
      }
    }

    for (const puff of sim.chimneyPuffs) {
      const px0 = Math.round(puff.x);
      const py0 = Math.round(puff.y);
      const alpha = Math.max(0.2, 0.92 * (1 - puff.age / puff.maxAge));
      ctx.fillStyle = `rgba(252, 252, 246, ${alpha.toFixed(2)})`;
      if (puff.age < 0.5) {
        ctx.fillRect(px0 - 1, py0, 3, 2);
      } else {
        if (isInsideDome(px0 - 1, py0 - 1)) ctx.fillRect(px0 - 1, py0 - 1, 3, 1);
        if (isInsideDome(px0 - 1, py0 + 1)) ctx.fillRect(px0 - 1, py0 + 1, 3, 1);
        if (isInsideDome(px0 - 2, py0)) ctx.fillRect(px0 - 2, py0, 1, 1);
        if (isInsideDome(px0 + 2, py0)) ctx.fillRect(px0 + 2, py0, 1, 1);
      }
    }

    // Cabin walls + roof
    rect(ctx, bx + 1, by - 10, 18, 10, '#6A513E');
    rect(ctx, bx + 1, by - 10, 18, 1, '#261C15');
    rect(ctx, bx - 1, by - 11, 22, 2, '#332219');
    rect(ctx, bx + 1, by - 13, 18, 2, '#8F593F');
    rect(ctx, bx + 3, by - 15, 14, 2, isWinter ? '#DCE9F0' : '#A3684C');
    rect(ctx, bx + 6, by - 16, 8, 1, isWinter ? '#FFFFFF' : '#B87B5E');

    if (isWinter) {
      rect(ctx, bx + 1, by - 13, 18, 1, '#EDF5FA');
    }

    // Ruins cracked roof notches (reversible!)
    if (isRuins) {
      px(ctx, bx + 5, by - 15, '#1B2328');
      px(ctx, bx + 12, by - 13, '#1B2328');
      px(ctx, bx + 13, by - 14, '#1B2328');
    }

    // Mental Level 2: Domed Observatory Roof Window
    if (sig.mental >= 2) {
      rect(ctx, bx + 7, by - 18, 6, 2, '#92B6C8');
      rect(ctx, bx + 8, by - 19, 4, 1, '#DDF0FA');
      px(ctx, bx + 9, by - 18, '#FFFFFF');
    }

    // Mental Level 1+: Warm Glowing Study Bay on left wall
    if (sig.mental >= 1) {
      rect(ctx, bx - 2, by - 7, 3, 5, '#4E3B2D');
      rect(ctx, bx - 2, by - 8, 4, 1, '#332219');
      rect(ctx, bx - 1, by - 6, 2, 3, windowsLit ? '#FFF6CC' : '#26211C');
      if (windowsLit) px(ctx, bx - 1, by - 5, '#FFFFFF');
    }

    // Door & Windows (Extra bright in Winter; Dimmed with closed shutters when Weathered/Ruins!)
    rect(ctx, bx + 8, by - 6, 4, 6, '#36271C');
    px(ctx, bx + 11, by - 3, '#FAF0C8');

    if (windowsLit) {
      if (activeHearth || isWinter) {
        ctx.fillStyle = isWinter
          ? 'rgba(255, 250, 218, 0.36)'
          : 'rgba(255, 246, 204, 0.25)';
        ctx.fillRect(bx + 2, by - 8, 5, 5);
        ctx.fillRect(bx + 13, by - 8, 5, 5);
      }
      rect(ctx, bx + 3, by - 7, 3, 3, activeHearth || isWinter ? '#FFF7CE' : '#F6D684');
      px(ctx, bx + 4, by - 6, '#FFFFFF');
      rect(ctx, bx + 14, by - 7, 3, 3, activeHearth || isWinter ? '#FFF7CE' : '#F6D684');
      px(ctx, bx + 15, by - 6, '#FFFFFF');
    } else {
      // Closed dark shutters + muted panes
      rect(ctx, bx + 3, by - 7, 3, 3, '#25211D');
      px(ctx, bx + 4, by - 7, '#3D352E');
      px(ctx, bx + 4, by - 5, '#3D352E');
      rect(ctx, bx + 14, by - 7, 3, 3, '#25211D');
      px(ctx, bx + 15, by - 7, '#3D352E');
      px(ctx, bx + 15, by - 5, '#3D352E');
    }

    // Creeping Ivy (botanical Stage 2+ or heavy dark vines in Weathered/Ruins)
    if (stage >= 2 || isWeathered) {
      const iv1 = isWeathered ? '#2F4B35' : '#7AB584';
      const iv2 = isWeathered ? '#426649' : '#98CF9F';
      px(ctx, bx + 17, by - 2, iv1);
      px(ctx, bx + 18, by - 4, iv2);
      px(ctx, bx + 17, by - 6, iv1);
      px(ctx, bx + 18, by - 8, iv2);
      if (isWeathered) {
        rect(ctx, bx + 2, by - 10, 2, 4, iv1);
        px(ctx, bx + 3, by - 12, iv2);
        px(ctx, bx + 16, by - 10, iv1);
        px(ctx, bx + 15, by - 12, iv2);
      }
    }

    // Physical Level 1+: Stacked Firewood Rack beside cabin
    if (sig.physical >= 1) {
      const fx = bx + 20;
      const fy = getGroundY(fx + 1);
      rect(ctx, fx, fy - 3, 4, 3, '#4E3828');
      px(ctx, fx, fy - 3, '#DFCFAF');
      px(ctx, fx + 2, fy - 3, '#EFE3C8');
      px(ctx, fx + 1, fy - 2, '#DFCFAF');
      px(ctx, fx + 3, fy - 2, '#EFE3C8');
    }
  }

  // Ruins Lone Perched Silhouetted Owl (Band 1 dark silhouette + crisp Band 4 blinking eyes!)
  if (isRuins) {
    const ox = tier >= 1 ? 72 : 49;
    const oy = tier >= 1 ? getGroundY(80) - 14 : getGroundY(49) - 9;
    rect(ctx, ox - 1, oy - 3, 3, 3, '#121618'); // Dark body silhouette
    px(ctx, ox - 1, oy - 4, '#121618'); // Left ear tuft
    px(ctx, ox + 1, oy - 4, '#121618'); // Right ear tuft
    if (tick % 24 < 21) {
      px(ctx, ox - 1, oy - 2, '#FFFCEB'); // Crisp Band 4 bright owl eyes
      px(ctx, ox + 1, oy - 2, '#FFFCEB');
    }
  }

  // Physical Level 2: Timber Outpost / Workshop Frame
  if (sig.physical >= 2) {
    const ox = 123;
    const oy = getGroundY(ox + 3);
    rect(ctx, ox, oy - 7, 1, 7, '#5E4634');
    rect(ctx, ox + 6, oy - 7, 1, 7, '#5E4634');
    rect(ctx, ox - 1, oy - 8, 9, 2, '#332219');
    rect(ctx, ox, oy - 9, 7, 1, isWinter ? '#EDF5FA' : '#9A6449');
    rect(ctx, ox + 1, oy - 2, 5, 2, '#7A5D46');
    px(
      ctx,
      ox + 3,
      oy - 6,
      !windowsLit ? '#3D423E' : isRadiant || lanternPulse ? '#FFFFFF' : '#F7DF94'
    );
  }

  // Tier 3+: Arched Stone Bridge & Windmill
  if (tier >= 3) {
    const brY = getGroundY(LANDMARKS.pondCenterX);
    rect(ctx, 96, brY - 1, 3, 2, '#8A867E');
    rect(ctx, 99, brY - 2, 8, 2, '#A8A39A');
    rect(ctx, 107, brY - 1, 3, 2, '#8A867E');
    rect(ctx, 99, brY - 3, 8, 1, isWinter ? '#EDF5FA' : '#C4BFB4');

    if (isRuins) {
      px(ctx, 102, brY - 3, '#2D3A3E'); // Stone notch
      px(ctx, 104, brY - 2, '#4A684F'); // Moss patch on bridge
    }

    if (stage >= 3 || evergreenRank >= 1) {
      for (const lx of [98, 107]) {
        rect(ctx, lx, brY - 6, 1, 4, '#3B3632');
        if (windowsLit) {
          if (isRadiant || lanternPulse || evergreenRank >= 1) {
            ctx.fillStyle = 'rgba(255, 246, 200, 0.34)';
            ctx.fillRect(lx - 1, brY - 7, 3, 3);
          }
          px(ctx, lx, brY - 6, '#FFFCEB');
        }
      }
    }

    // Evergreen Rank 1+: Hanging Festival Lanterns draped across bridge & path!
    if (tier >= 5 && evergreenRank >= 1) {
      const festoon: Array<[number, number]> = [
        [93, brY - 6],
        [96, brY - 5],
        [100, brY - 5],
        [103, brY - 4],
        [106, brY - 5],
        [110, brY - 5],
        [113, brY - 6],
      ];
      for (let i = 0; i < festoon.length; i += 1) {
        const [fx, fy] = festoon[i];
        px(ctx, fx, fy - 1, '#2D302E'); // Dark hanging cord
        if (windowsLit) {
          const glow = (tick + i * 3) % 8 < 5 || lanternPulse;
          px(ctx, fx, fy, glow ? '#FFFFFF' : '#F6DA88');
        }
      }
    }

    const mx = 114;
    const my = getGroundY(mx + 4);
    rect(ctx, mx, my - 13, 9, 13, '#686760');
    rect(ctx, mx + 1, my - 16, 7, 3, '#7C7A72');
    rect(ctx, mx, my - 18, 9, 2, '#332219');
    rect(ctx, mx + 2, my - 19, 5, 1, isWinter ? '#EDF5FA' : '#996045');
    rect(ctx, mx + 3, my - 6, 3, 3, windowsLit ? '#F6D684' : '#262420');
    if (windowsLit) px(ctx, mx + 4, my - 5, '#FFF9E2');

    if (isWeathered) {
      px(ctx, mx + 1, my - 4, '#36523B');
      px(ctx, mx + 2, my - 8, '#46664B');
    }

    const hubX = mx + 4;
    const hubY = my - 14;
    const sailSpeed = isRuins
      ? 0.15
      : sim.breezeRipple
        ? 3.2
        : isStorm
          ? 2.4
          : isThriving
            ? 1.55
            : isResting
              ? 0.6
              : 1.1;
    const angle = (t * sailSpeed) % (Math.PI * 2);
    for (let blade = 0; blade < 4; blade += 1) {
      const a = angle + (blade * Math.PI) / 2;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      for (let r = 1; r <= 9; r += 1) {
        const sx = Math.round(hubX + cos * r);
        const sy = Math.round(hubY + sin * r);
        if (isInsideDome(sx, sy)) {
          px(ctx, sx, sy, r > 3 ? '#ECE6D8' : '#5E4735');
          if (r >= 4 && r <= 8) {
            const ox = Math.round(sx - sin);
            const oy = Math.round(sy + cos);
            if (isInsideDome(ox, oy)) px(ctx, ox, oy, '#C8C0B0');
          }
        }
      }
    }
    px(ctx, hubX, hubY, '#2E2118');
  }

  // Tier 5: Band 4 twinkling string lights
  if (tier >= 5 && windowsLit) {
    const points: Array<[number, number]> = [
      [66, 48],
      [71, 51],
      [77, 52],
      [83, 51],
      [89, 50],
      [96, 52],
      [103, 53],
      [110, 51],
      [114, 49],
    ];
    for (let i = 0; i < points.length; i += 1) {
      const [lx, ly] = points[i];
      const bright = (tick + i * 2) % 8 < 4 || lanternPulse;
      px(ctx, lx, ly, bright ? '#FFF9DF' : '#F2CB74');
    }
  }

  // 10. Autonomous Living Residents, Wildlife & Named Companion Hero
  for (const v of sim.villagers) {
    drawVillager(ctx, v, tick);
  }
  for (const a of sim.animals) {
    drawAnimal(ctx, a, tick);
  }
  drawCompanion(ctx, sim.companion, tick, isToughDay);

  // Fluttering Band 4 butterflies (thriving clear, post-rain blooms, or Spring!)
  const showButterflies =
    !isWeathered &&
    !isStorm &&
    ((isThriving && weather.skyCondition === 'clear') ||
      bloomsActive ||
      (isSpring && weather.skyCondition === 'clear'));
  if (showButterflies) {
    for (let i = 0; i < sim.butterflies.length; i += 1) {
      const b = sim.butterflies[i];
      const bx = Math.round(b.x);
      const by = Math.round(b.y);
      if (!isInsideDome(bx, by)) continue;
      const flap = (tick + i) % 4 < 2;
      px(ctx, bx, by, '#FFFBE8');
      px(ctx, bx - 1, by - (flap ? 1 : 0), '#F7DF94');
      px(ctx, bx + 1, by - (flap ? 1 : 0), '#F7DF94');
    }
  }

  // Active Restoration Repair Sparkles / Sweeping Dust Pixels (Band 4!)
  for (const rs of sim.repairSparks) {
    const rx = Math.round(rs.x);
    const ry = Math.round(rs.y);
    if (!isInsideDome(rx, ry)) continue;
    px(ctx, rx, ry, rs.age < rs.maxAge * 0.5 ? '#FFFFFF' : '#F6E2A0');
    if (rs.age < rs.maxAge * 0.35 && isInsideDome(rx + 1, ry)) {
      px(ctx, rx + 1, ry, '#FFFCEB');
    }
  }

  // Tactile Check-In Sparkle Bursts (Band 4!)
  for (const cs of sim.checkInSparks) {
    const sx = Math.round(cs.x);
    const sy = Math.round(cs.y);
    if (!isInsideDome(sx, sy)) continue;
    const fresh = cs.age < cs.maxAge * 0.45;
    px(ctx, sx, sy, fresh ? '#FFFFFF' : '#F8E39A');
    if (fresh && isInsideDome(sx, sy - 1)) {
      px(ctx, sx, sy - 1, '#FFFCEB');
    }
  }

  // Cozy resting wisps
  for (const w of sim.restingWisps) {
    const lift = Math.floor(w.age * 4.5);
    const wx = Math.round(w.x + Math.sin(w.age * 3) * 1.5);
    const wy = Math.round(w.y - lift);
    if (!isInsideDome(wx, wy)) continue;
    const alpha = Math.max(0.25, 1 - w.age / w.maxAge);
    ctx.fillStyle = `rgba(255, 250, 232, ${alpha.toFixed(2)})`;
    if (w.kind === 'zzz') {
      ctx.fillRect(wx, wy, 2, 1);
      ctx.fillRect(wx + 1, wy + 1, 1, 1);
      ctx.fillRect(wx, wy + 2, 2, 1);
    } else {
      ctx.fillRect(wx, wy, 1, 2);
      ctx.fillRect(wx + 1, wy - 1, 1, 1);
    }
  }

  // 11. Low Ground Mist Bands (modulated continuously by blend.mistAlpha)
  if (blend.mistAlpha > 0.08) {
    const mistDrift = Math.round(Math.sin(t * 1.1) * 5);
    for (const bandY of [52, 59, 64]) {
      const baseAlpha = bandY === 64 ? 0.28 : 0.16;
      const alpha = Math.min(0.36, baseAlpha * blend.mistAlpha);
      ctx.fillStyle = `rgba(220, 230, 226, ${alpha.toFixed(3)})`;
      for (let x = 26; x <= 134; x += 1) {
        const dash = ((x + mistDrift + bandY) % 14) < 9;
        if (dash && isInsideDome(x, bandY)) {
          ctx.fillRect(x, bandY, 1, 1);
        }
      }
    }
  }

  // 12. Rain / Drizzle Streaks (smoothly modulated by blend.rainIntensity)
  if (isRainy) {
    const count = Math.max(4, Math.round(RAINDROPS.length * blend.rainIntensity));
    const alpha = Math.min(0.9, 0.35 + blend.rainIntensity * 0.55);
    const dropColor = `rgba(238, 247, 255, ${alpha.toFixed(2)})`;
    const speedMult = 0.8 + blend.rainIntensity * 0.6;
    const windShift = 4 + blend.rainIntensity * 9;
    for (let i = 0; i < count; i += 1) {
      const d = RAINDROPS[i];
      const dy = 12 + ((d.y - 12 + t * d.speed * speedMult) % 58);
      const dx = 25 + (((d.x - 25 - t * windShift) % 110) + 110) % 110;
      for (let seg = 0; seg < d.len; seg += 1) {
        const rx = Math.round(dx - seg * 0.35);
        const ry = Math.round(dy + seg);
        if (isInsideDome(rx, ry) && ry < getGroundY(rx)) {
          px(ctx, rx, ry, dropColor);
        }
      }
    }
  }

  // Seasonal Drift: Winter Pixel Snow Flurries (clear/cloudy) & Autumn Falling Leaves!
  if (isWinter && !isRainy) {
    for (let i = 0; i < SEASON_DRIFTERS.length; i += 1) {
      const s = SEASON_DRIFTERS[i];
      const sy = 12 + ((s.y - 12 + t * s.speedY) % 56);
      const sx = s.x + Math.sin(t * 1.4 + s.phase) * s.ampX;
      const rx = Math.round(sx);
      const ry = Math.round(sy);
      if (isInsideDome(rx, ry) && ry < getGroundY(rx)) {
        px(ctx, rx, ry, i % 3 === 0 ? '#FFFFFF' : '#E2EEF5');
      }
    }
  } else if (isAutumn && !isStorm) {
    for (let i = 0; i < 12; i += 1) {
      const s = SEASON_DRIFTERS[i];
      const sy = 16 + ((s.y - 12 + t * (s.speedY * 0.85)) % 52);
      const sx = s.x + Math.sin(t * 1.8 + s.phase) * (s.ampX + 1.4);
      const rx = Math.round(sx);
      const ry = Math.round(sy);
      if (isInsideDome(rx, ry) && ry < getGroundY(rx)) {
        px(ctx, rx, ry, i % 2 === 0 ? '#E8B268' : '#D68952');
        if (i % 3 === 0 && isInsideDome(rx + 1, ry)) {
          px(ctx, rx + 1, ry, '#F5D69E');
        }
      }
    }
  }

  // Draw all active splashes
  for (const sp of sim.splashes) {
    const frame2 = sp.age > sp.maxAge * 0.5;
    if (sp.isFootstep) {
      if (!frame2) {
        px(ctx, sp.x - 1, sp.y - 1, '#FFFFFF');
        px(ctx, sp.x + 1, sp.y - 2, '#E8F7FF');
      } else {
        px(ctx, sp.x - 2, sp.y - 2, '#F2FAFF');
        px(ctx, sp.x + 2, sp.y - 1, '#FFFFFF');
      }
    } else if (!frame2) {
      px(ctx, sp.x, sp.y - 1, '#FFFFFF');
    } else {
      px(ctx, sp.x - 1, sp.y - (sp.isPond ? 0 : 1), '#F2FAFF');
      px(ctx, sp.x + 1, sp.y - (sp.isPond ? 0 : 1), '#F2FAFF');
    }
  }

  // 13. Band 4 Floating Bright Fireflies (smoothly modulated by blend.fireflyActivity)
  if (blend.fireflyActivity > 0.1) {
    const attract = sim.fireflyAttract;
    const pullStrength = attract
      ? Math.sin((attract.timer / attract.maxTimer) * Math.PI) * 0.65
      : 0;
    const count = Math.max(2, Math.round(FIREFLIES.length * blend.fireflyActivity));
    for (const f of FIREFLIES.slice(0, count)) {
      let fx = f.baseX + Math.sin(t * 1.4 + f.phase) * f.ampX;
      let fy = f.baseY + Math.cos(t * 1.7 + f.phase) * f.ampY - ((t * 1.2 + f.phase) % 5);
      if (attract && pullStrength > 0) {
        fx = fx + (attract.x - fx) * pullStrength;
        fy = fy + (attract.y - fy) * pullStrength;
      }
      const rx = Math.round(fx);
      const ry = Math.round(fy);
      if (!isInsideDome(rx, ry)) continue;
      const pulse = Math.sin(t * 3.1 + f.phase);
      if (pulse > -0.3 || attract) {
        const haloAlpha = (0.34 * blend.fireflyActivity).toFixed(2);
        ctx.fillStyle = `rgba(250, 232, 164, ${haloAlpha})`;
        ctx.fillRect(rx - 1, ry - 1, 3, 3);
        px(ctx, rx, ry, pulse > 0.35 || attract ? '#FFFFFF' : '#FAE196');
      }
    }
  }

  // 14. Tap-to-Interact Expanding Pixel Ripples
  for (const eff of sim.tapEffects) {
    const p = eff.age / eff.maxAge;
    const rad = Math.max(1, Math.round(p * 6));
    const alpha = Math.max(0.15, 1 - p);
    ctx.fillStyle = `rgba(255, 252, 235, ${alpha.toFixed(2)})`;
    const pts: Array<[number, number]> = [
      [eff.x - rad, eff.y],
      [eff.x + rad, eff.y],
      [eff.x, eff.y - rad],
      [eff.x, eff.y + rad],
    ];
    for (const [rx, ry] of pts) {
      if (isInsideDome(rx, ry)) ctx.fillRect(rx, ry, 1, 1);
    }
    if (p < 0.45 && isInsideDome(eff.x, eff.y)) {
      px(ctx, eff.x, eff.y, '#FFFFFF');
    }
  }

  // 15. Glass Dome Outline, Cork Finial & Band 4 Specular Highlights
  rect(ctx, DOME_CX - 6, 4, 12, 4, '#7D6046');
  rect(ctx, DOME_CX - 5, 3, 10, 1, '#A68769');
  rect(ctx, DOME_CX - 7, 8, 14, 2, '#543F2D');

  for (let y = 9; y <= DOME_BASE_Y; y += 1) {
    const hw = getDomeHalfWidthAtY(y);
    if (hw < 0) continue;
    const leftX = DOME_CX - hw;
    const rightX = DOME_CX + hw;
    px(ctx, leftX, y, 'rgba(196, 216, 224, 0.65)');
    px(ctx, leftX + 1, y, 'rgba(245, 243, 236, 0.16)');
    px(ctx, rightX, y, 'rgba(196, 216, 224, 0.52)');
    if (y <= 11) {
      rect(ctx, leftX, y, hw * 2 + 1, 1, 'rgba(196, 216, 224, 0.58)');
    }
  }

  for (let y = 17; y <= 46; y += 1) {
    const hw = getDomeHalfWidthAtY(y);
    if (hw < 8) continue;
    const sx = DOME_CX - hw + 5;
    if (y >= 19 && y <= 24) {
      px(ctx, sx + 1, y, 'rgba(248, 246, 240, 0.62)');
      px(ctx, sx + 2, y, 'rgba(248, 246, 240, 0.28)');
    } else if (y >= 28 && y <= 44) {
      px(ctx, sx, y, 'rgba(248, 246, 240, 0.48)');
      px(ctx, sx + 1, y, 'rgba(248, 246, 240, 0.2)');
    }
  }
  for (let y = 26; y <= 54; y += 2) {
    const hw = getDomeHalfWidthAtY(y);
    if (hw < 8) continue;
    px(ctx, DOME_CX + hw - 4, y, 'rgba(245, 243, 236, 0.22)');
  }

  rect(ctx, DOME_CX - DOME_RX - 2, DOME_BASE_Y, (DOME_RX + 2) * 2 + 1, 2, '#735944');
  rect(ctx, DOME_CX - DOME_RX - 4, DOME_BASE_Y + 2, (DOME_RX + 4) * 2 + 1, 2, '#523E2F');
  rect(ctx, DOME_CX - DOME_RX - 1, DOME_BASE_Y, (DOME_RX + 1) * 2 + 1, 1, '#9E8168');
}

function WeatherGlyph({ weather, season }: { weather: WeatherState; season: TerrariumEvolution['season'] }) {
  if (weather.skyCondition === 'storm') {
    return <CloudRain className="w-3.5 h-3.5 shrink-0 text-[#EFECE4]" aria-hidden="true" />;
  }
  if (weather.skyCondition === 'drizzle') {
    return <CloudDrizzle className="w-3.5 h-3.5 shrink-0 text-[#EFECE4]" aria-hidden="true" />;
  }
  if (season === 'winter') {
    return <Snowflake className="w-3.5 h-3.5 shrink-0 text-[#EFECE4]" aria-hidden="true" />;
  }
  if (weather.atmosphereMode === 'radiant') {
    return <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#EFECE4]" aria-hidden="true" />;
  }
  if (weather.atmosphereMode === 'misty') {
    return <CloudFog className="w-3.5 h-3.5 shrink-0 text-[#CBD3C9]" aria-hidden="true" />;
  }
  if (weather.skyCondition === 'clear') {
    return <Sun className="w-3.5 h-3.5 shrink-0 text-[#EFECE4]" aria-hidden="true" />;
  }
  return <CloudSun className="w-3.5 h-3.5 shrink-0 text-[#CBD3C9]" aria-hidden="true" />;
}

function formatSeasonLabel(season: TerrariumEvolution['season']): string {
  return season.charAt(0).toUpperCase() + season.slice(1);
}

function formatDecayBadge(decay: TerrariumEvolution['decay']): string | null {
  if (decay.isRestoring) return `Restoring (${decay.returnStreakDays}/3)`;
  if (decay.stage === 'ruins') return 'Overgrown Ruins';
  if (decay.stage === 'weathered') return 'Weathered';
  if (decay.stage === 'quiet_overgrowth') return 'Quiet Growth';
  return null;
}

export function TerrariumCanvas({
  campName,
  companion,
  isToughDay = false,
  growth,
  weather,
  evolution,
  checkInPulse,
  keepsakeCount = 0,
  unviewedTodayKeepsake = null,
  onCompanionTap,
  onOpenKeepsakes,
  onViewTodayKeepsake,
}: TerrariumCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<TerrariumSim | null>(null);
  if (!simRef.current) {
    simRef.current = new TerrariumSim(
      growth.tier,
      42073,
      evolution.baselineMoisture,
      growth.evergreenRank,
      companion
    );
  }

  const stateRef = useRef({
    tier: growth.tier,
    evergreenRank: growth.evergreenRank,
    weather,
    evolution,
    isToughDay,
  });
  stateRef.current = {
    tier: growth.tier,
    evergreenRank: growth.evergreenRank,
    weather,
    evolution,
    isToughDay,
  };

  const lastPulseSeqRef = useRef<number>(0);
  const [tapFeedback, setTapFeedback] = useState<{ note: string; zone: TapZone } | null>(null);
  const tapResetRef = useRef<number | null>(null);

  simRef.current.syncTier(growth.tier, growth.evergreenRank);
  simRef.current.syncBaselineMoisture(evolution.baselineMoisture);
  simRef.current.syncCompanion(companion);
  const population = simRef.current.getPopulationSummary();

  useEffect(() => {
    if (!checkInPulse || checkInPulse.seq === lastPulseSeqRef.current) return;
    lastPulseSeqRef.current = checkInPulse.seq;
    const sim = simRef.current;
    if (sim) {
      sim.triggerCheckInPulse(checkInPulse.pillar);
      if (stateRef.current.isToughDay) {
        sim.triggerCompanionCheckInReaction(true);
      }
    }
  }, [checkInPulse]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const sim = simRef.current;
    if (!canvas || !sim) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    sim.step(
      0.016,
      stateRef.current.weather,
      stateRef.current.tier,
      stateRef.current.evolution,
      stateRef.current.evergreenRank,
      stateRef.current.isToughDay
    );
    drawTerrariumScene(
      ctx,
      sim,
      stateRef.current.weather,
      stateRef.current.evolution,
      stateRef.current.evergreenRank,
      stateRef.current.isToughDay
    );

    if (prefersReducedMotion) {
      return;
    }

    let rafId = 0;
    let lastNow = performance.now();
    let drawAccum = 0;

    const frame = (now: number) => {
      const rawDtMs = Math.max(0, now - lastNow);
      lastNow = now;

      sim.step(
        rawDtMs / 1000,
        stateRef.current.weather,
        stateRef.current.tier,
        stateRef.current.evolution,
        stateRef.current.evergreenRank,
        stateRef.current.isToughDay
      );

      drawAccum += rawDtMs;
      if (drawAccum >= DRAW_STEP_MS) {
        drawAccum = drawAccum % DRAW_STEP_MS;
        drawTerrariumScene(
          ctx,
          sim,
          stateRef.current.weather,
          stateRef.current.evolution,
          stateRef.current.evergreenRank,
          stateRef.current.isToughDay
        );
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const sim = simRef.current;
    if (!canvas || !sim) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    sim.syncCompanion(companion);
    sim.step(0.016, weather, growth.tier, evolution, growth.evergreenRank, isToughDay);
    drawTerrariumScene(ctx, sim, weather, evolution, growth.evergreenRank, isToughDay);
  }, [growth.tier, growth.evergreenRank, weather, evolution, companion, isToughDay]);

  useEffect(() => {
    return () => {
      if (tapResetRef.current !== null) {
        window.clearTimeout(tapResetRef.current);
      }
    };
  }, []);

  const handleCanvasTap = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const sim = simRef.current;
    if (!canvas || !sim) return;
    const rectBounds = canvas.getBoundingClientRect();
    if (rectBounds.width <= 0 || rectBounds.height <= 0) return;

    const lx = ((e.clientX - rectBounds.left) / rectBounds.width) * W;
    const ly = ((e.clientY - rectBounds.top) / rectBounds.height) * H;
    const reaction = sim.handleTap(
      lx,
      ly,
      stateRef.current.weather,
      stateRef.current.evolution.decay,
      stateRef.current.evolution,
      stateRef.current.isToughDay
    );

    if (reaction.hitZone === 'companion' && onCompanionTap) {
      onCompanionTap();
    }

    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawTerrariumScene(
        ctx,
        sim,
        stateRef.current.weather,
        stateRef.current.evolution,
        stateRef.current.evergreenRank,
        stateRef.current.isToughDay
      );
    }

    setTapFeedback({ note: reaction.reactionNote, zone: reaction.hitZone });
    if (tapResetRef.current !== null) {
      window.clearTimeout(tapResetRef.current);
    }
    tapResetRef.current = window.setTimeout(() => {
      setTapFeedback(null);
      tapResetRef.current = null;
    }, 4200);
  };

  const progressPercent = Math.round(growth.nextMilestoneProgress * 100);
  const dispatchLine = tapFeedback?.note ?? weather.campDispatch;
  const residentLabel = `${population.residents} ${population.residents === 1 ? 'resident' : 'residents'} · ${companion.name}`;
  const bloomsActive = simRef.current.hasPostRainBlooms(weather, evolution.decay);
  const decayBadge = formatDecayBadge(evolution.decay);
  const evergreenLabel =
    growth.evergreenRank >= 1 ? `Evergreen ${formatRomanRank(growth.evergreenRank)}` : null;

  return (
    <section
      aria-label="Terrarium diorama"
      data-testid="terrarium-card"
      data-tour="terrarium-card"
      data-tier={growth.tier}
      data-evergreen-rank={growth.evergreenRank}
      data-season={evolution.season}
      data-decay-stage={evolution.decay.stage}
      data-sky={weather.skyCondition}
      data-vitality={weather.campVitalityMode}
      data-atmosphere={weather.atmosphereMode}
      data-precipitation={weather.precipitation}
      data-moisture={simRef.current.groundMoisture.toFixed(2)}
      data-blooms={bloomsActive ? 'on' : 'off'}
      data-botanical-stage={evolution.botanicalStage}
      data-companion-species={companion.species}
      data-tap-zone={tapFeedback?.zone ?? ''}
      className="relative overflow-hidden rounded-2xl border border-[#2D3831] bg-[#111513]"
    >
      {/* Tiny corner Camp Keepsake Album button */}
      {onOpenKeepsakes && (
        <button
          type="button"
          onClick={onOpenKeepsakes}
          aria-label={`Open Camp Keepsake Album (${keepsakeCount} collected)`}
          title="Camp Keepsake Album"
          data-testid="open-keepsakes-btn"
          className={`absolute top-2.5 right-2.5 z-10 inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 font-mono text-[10px] font-bold transition-colors ${
            unviewedTodayKeepsake
              ? 'border-2 border-[#EFECE4] bg-[#EFECE4] text-[#131715]'
              : 'border-[#39473E] bg-[#131715]/88 text-[#EFECE4] hover:border-[#EFECE4]'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="tabular-nums">{keepsakeCount}</span>
        </button>
      )}

      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        onClick={handleCanvasTap}
        data-testid="terrarium-canvas"
        aria-label={`Terrarium Tier ${growth.tier}: ${growth.tierName}. ${weather.campDispatch}. Tap ${companion.name} or any zone to interact.`}
        className="block w-full aspect-[160/104] pixel-canvas cursor-pointer select-none touch-manipulation"
      />

      {/* Compact Camp Dispatch & Tier Progress Bar inside the bottom of the terrarium frame */}
      <div className="px-3 pb-3 pt-1 bg-gradient-to-t from-[#111513] via-[#111513]/92 to-transparent">
        <div className="rounded-xl border border-[#323E37] bg-[#161C19]/96 px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <p
              data-testid="terrarium-camp-heading"
              className="text-xs font-semibold text-[#EFECE4] truncate"
            >
              {campName ? `${campName} · ` : ''}Tier {growth.tier} ·{' '}
              {evergreenLabel ?? growth.tierName}
            </p>
            <span className="font-mono text-[11px] tabular-nums text-[#CBD3C9] whitespace-nowrap shrink-0">
              {growth.isMaxTier && growth.nextEvergreenPoints
                ? `${growth.totalPoints} / ${growth.nextEvergreenPoints} pts`
                : `${growth.totalPoints} / ${growth.nextTierPoints ?? growth.totalPoints} pts`}
            </span>
          </div>

          <div
            className="mt-2 h-2 w-full overflow-hidden rounded-full border border-[#323E37] bg-[#111513]"
            role="progressbar"
            aria-label="Progress toward next terrarium milestone"
            aria-valuenow={progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-[#EFECE4] transition-all duration-300"
              style={{ width: `${Math.max(growth.totalPoints > 0 ? 5 : 0, progressPercent)}%` }}
            />
          </div>

          <div className="mt-2 flex items-start gap-2">
            <span className="mt-0.5 shrink-0">
              <WeatherGlyph weather={weather} season={evolution.season} />
            </span>
            <p
              className="text-xs leading-snug text-[#D6DDD4] line-clamp-2"
              data-testid="terrarium-caption"
            >
              {dispatchLine}
            </p>
          </div>

          {/* Single subtle high-contrast pill when a new daily keepsake was found today (clears once viewed) */}
          {unviewedTodayKeepsake && onViewTodayKeepsake && (
            <div className="mt-2 pt-2 border-t border-[#252F29]">
              <button
                type="button"
                onClick={() => onViewTodayKeepsake(unviewedTodayKeepsake)}
                data-testid="today-keepsake-pill"
                className="w-full inline-flex min-h-[34px] items-center justify-between gap-2 rounded-lg border-2 border-[#EFECE4] bg-[#EFECE4] px-3 py-1 text-xs font-semibold text-[#131715] hover:bg-white active:scale-[0.99] transition-all"
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {companion.name} brought you a keepsake
                  </span>
                </span>
                <span className="font-mono text-[11px] font-bold uppercase tracking-wide shrink-0">
                  View →
                </span>
              </button>
            </div>
          )}

          <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-[#252F29] pt-1.5">
            <span
              className="font-mono text-[10px] tracking-wide text-[#A8B0A6] tabular-nums truncate"
              data-testid="terrarium-population"
            >
              {residentLabel} · {formatSeasonLabel(evolution.season)}
              {decayBadge ? ` · ${decayBadge}` : ` · ${evolution.botanicalLabel}`}
            </span>
            <span className="text-[10px] text-[#7E8A80] whitespace-nowrap shrink-0">
              Tap {companion.name}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
