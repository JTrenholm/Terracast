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
  drawBirdSprite,
  drawCompanionSprite,
  drawDeerSprite,
  drawDogSprite,
  drawEmoteSprite,
  drawFishSprite,
  drawRuinsBirdSprite,
  drawUmbrellaSprite,
  drawVillagerSprite,
} from '../engine/pixelSprites';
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
  compactPreview?: boolean;
}

const W = TERRARIUM_W; // 240
const H = TERRARIUM_H; // 156
const DRAW_STEP_MS = 1000 / 24; // Crisp, fluid retro animation cadence inside 60fps rAF loop

// 4x4 Ordered Bayer matrix (0..15) for smooth retro sky gradients, halos & smoke rings
// Never used on character silhouettes so sprites stay razor-sharp in B&W mode.
const BAYER4: readonly number[] = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

function bayerThreshold(x: number, y: number): number {
  return (BAYER4[((y & 3) << 2) | (x & 3)] + 0.5) / 16;
}

// ============================================================================
// PRE-ALLOCATED STATIC SCENE SEEDS (ZERO PER-FRAME ALLOCATION)
// ============================================================================

interface CloudSeed {
  x: number;
  y: number;
  w: number;
  h: number;
  speed: number;
}

interface FireflySeed {
  baseX: number;
  baseY: number;
  phase: number;
  blinkRate: number;
  ampX: number;
  ampY: number;
}

interface RainSeed {
  x: number;
  y: number;
  speed: number;
  len: number;
  layer: 0 | 1 | 2; // 0 = far fine, 1 = mid, 2 = bright near foreground
}

interface SnowSeed {
  x: number;
  y: number;
  speedY: number;
  phase: number;
  ampX: number;
  layer: 0 | 1 | 2;
}

interface PebbleSeed {
  x: number;
  y: number;
  w: number;
  h: number;
  tone: 0 | 1 | 2;
}

interface GrassBladeSeed {
  x: number;
  height: 2 | 3 | 4;
  phase: number;
  hasFlower: boolean;
  foreground: boolean;
}

const CLOUDS: readonly CloudSeed[] = [
  { x: 46, y: 34, w: 28, h: 6, speed: 2.3 },
  { x: 132, y: 26, w: 34, h: 7, speed: 1.7 },
  { x: 86, y: 42, w: 25, h: 5, speed: 2.8 },
  { x: 162, y: 38, w: 29, h: 6, speed: 2.1 },
  { x: 110, y: 31, w: 22, h: 5, speed: 1.5 },
];

// Multi-size stars: [x, y, phase, isCrossStar]
const STARS: ReadonlyArray<[number, number, number, boolean]> = [
  [74, 24, 0, true],
  [104, 18, 4, false],
  [142, 21, 7, true],
  [168, 32, 2, false],
  [62, 36, 5, false],
  [124, 28, 9, false],
  [184, 44, 3, true],
  [52, 48, 8, false],
  [92, 31, 6, false],
  [154, 26, 1, false],
  [116, 40, 11, false],
  [176, 54, 10, false],
  [44, 60, 12, false],
  [196, 58, 14, false],
];

const FIREFLIES: readonly FireflySeed[] = [
  { baseX: 64, baseY: 82, phase: 0.0, blinkRate: 2.6, ampX: 6.0, ampY: 4.5 },
  { baseX: 90, baseY: 70, phase: 1.4, blinkRate: 3.3, ampX: 7.0, ampY: 5.0 },
  { baseX: 122, baseY: 64, phase: 2.7, blinkRate: 2.3, ampX: 5.5, ampY: 4.0 },
  { baseX: 152, baseY: 78, phase: 3.9, blinkRate: 3.7, ampX: 7.5, ampY: 4.2 },
  { baseX: 178, baseY: 70, phase: 5.1, blinkRate: 2.9, ampX: 5.2, ampY: 4.0 },
  { baseX: 78, baseY: 58, phase: 2.1, blinkRate: 3.1, ampX: 6.2, ampY: 3.8 },
  { baseX: 138, baseY: 54, phase: 4.4, blinkRate: 2.5, ampX: 6.0, ampY: 3.8 },
  { baseX: 106, baseY: 84, phase: 0.9, blinkRate: 3.5, ampX: 5.0, ampY: 3.2 },
  { baseX: 164, baseY: 62, phase: 5.7, blinkRate: 2.8, ampX: 5.5, ampY: 3.5 },
];

// 3-Layer Depth Raindrops (far fine -> mid -> bright foreground streaks)
const RAINDROPS: readonly RainSeed[] = Array.from({ length: 64 }, (_, i) => {
  const layer = (i % 3) as 0 | 1 | 2;
  return {
    x: 34 + ((i * 29) % 172),
    y: 16 + ((i * 19) % 88),
    speed: layer === 0 ? 28 + (i % 3) * 4 : layer === 1 ? 42 + (i % 3) * 6 : 58 + (i % 3) * 8,
    len: layer === 0 ? 3 : layer === 1 ? 5 : 7,
    layer,
  };
});

// 3-Layer Depth Snowflakes & Autumn Drifters
const SNOWFLAKES: readonly SnowSeed[] = Array.from({ length: 42 }, (_, i) => {
  const layer = (i % 3) as 0 | 1 | 2;
  return {
    x: 36 + ((i * 31) % 168),
    y: 15 + ((i * 23) % 84),
    speedY: layer === 0 ? 4.0 + (i % 3) * 0.8 : layer === 1 ? 7.2 + (i % 3) * 1.1 : 10.5 + (i % 3) * 1.5,
    phase: i * 1.17,
    ampX: layer === 0 ? 1.5 : layer === 1 ? 3.2 : 4.6,
    layer,
  };
});

// Pre-baked organic irregular river pebbles in the soil cross-section (zero checkerboard!)
const PEBBLES: readonly PebbleSeed[] = (() => {
  const list: PebbleSeed[] = [];
  let s = 91823;
  const next = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 64; i += 1) {
    const x = 35 + Math.floor(next() * 168);
    const y = 114 + Math.floor(next() * 10);
    const w = next() < 0.35 ? 2 : next() < 0.78 ? 3 : 4;
    const h = next() < 0.65 ? 2 : 3;
    const tone = (i % 3) as 0 | 1 | 2;
    list.push({ x, y, w, h, tone });
  }
  return list;
})();

// Pre-baked hanging soil roots in dark topsoil band
const SOIL_ROOTS: ReadonlyArray<{ x: number; len: number; bend: -1 | 0 | 1 }> = [
  { x: 44, len: 6, bend: -1 },
  { x: 58, len: 8, bend: 1 },
  { x: 73, len: 5, bend: 0 },
  { x: 89, len: 7, bend: -1 },
  { x: 108, len: 9, bend: 1 },
  { x: 126, len: 6, bend: 0 },
  { x: 141, len: 7, bend: -1 },
  { x: 168, len: 6, bend: 1 },
  { x: 185, len: 8, bend: -1 },
  { x: 196, len: 5, bend: 0 },
];

// 32 individual swaying foreground/midground grass blades & wildflower stalks
const GRASS_BLADES: readonly GrassBladeSeed[] = [
  { x: 39, height: 3, phase: 0.2, hasFlower: false, foreground: true },
  { x: 43, height: 4, phase: 0.7, hasFlower: true, foreground: false },
  { x: 47, height: 2, phase: 1.3, hasFlower: false, foreground: true },
  { x: 52, height: 3, phase: 1.9, hasFlower: false, foreground: false },
  { x: 61, height: 3, phase: 2.5, hasFlower: true, foreground: true },
  { x: 68, height: 4, phase: 3.0, hasFlower: false, foreground: false },
  { x: 72, height: 2, phase: 3.4, hasFlower: false, foreground: true },
  { x: 83, height: 3, phase: 4.1, hasFlower: true, foreground: true },
  { x: 87, height: 4, phase: 4.6, hasFlower: false, foreground: false },
  { x: 97, height: 3, phase: 5.0, hasFlower: false, foreground: true },
  { x: 100, height: 2, phase: 5.4, hasFlower: true, foreground: false },
  { x: 105, height: 3, phase: 0.5, hasFlower: false, foreground: true },
  { x: 112, height: 2, phase: 1.1, hasFlower: false, foreground: true },
  { x: 119, height: 3, phase: 1.6, hasFlower: true, foreground: true },
  { x: 127, height: 2, phase: 2.2, hasFlower: false, foreground: true },
  { x: 134, height: 3, phase: 2.8, hasFlower: true, foreground: false },
  { x: 139, height: 4, phase: 3.3, hasFlower: false, foreground: true },
  { x: 143, height: 3, phase: 3.9, hasFlower: false, foreground: false },
  { x: 171, height: 3, phase: 4.4, hasFlower: true, foreground: true },
  { x: 175, height: 4, phase: 4.9, hasFlower: false, foreground: false },
  { x: 183, height: 3, phase: 5.3, hasFlower: true, foreground: true },
  { x: 188, height: 2, phase: 5.8, hasFlower: false, foreground: true },
  { x: 192, height: 4, phase: 0.4, hasFlower: false, foreground: false },
  { x: 196, height: 3, phase: 1.0, hasFlower: true, foreground: true },
  { x: 200, height: 3, phase: 1.7, hasFlower: false, foreground: false },
  { x: 55, height: 2, phase: 2.1, hasFlower: false, foreground: true },
  { x: 78, height: 3, phase: 2.9, hasFlower: false, foreground: true },
  { x: 91, height: 2, phase: 3.6, hasFlower: false, foreground: true },
  { x: 108, height: 3, phase: 4.2, hasFlower: true, foreground: false },
  { x: 131, height: 2, phase: 4.8, hasFlower: false, foreground: true },
  { x: 179, height: 3, phase: 5.5, hasFlower: false, foreground: false },
  { x: 190, height: 3, phase: 0.8, hasFlower: true, foreground: true },
];

// ============================================================================
// PIXEL DRAWING HELPERS
// ============================================================================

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

/**
 * Renders a breathing ordered-dithered circular light halo (plus soft warm wash)
 * strictly clipped inside the glass dome—great for campfire, windows, lanterns & beacon.
 */
function drawDitheredLightHalo(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  intensity: number,
  rgb: string
) {
  if (intensity <= 0.04 || radius <= 1) return;
  const rInt = Math.ceil(radius);
  const rSq = radius * radius;
  const icx = Math.round(cx);
  const icy = Math.round(cy);

  // Inner soft additive wash
  ctx.fillStyle = `rgba(${rgb}, ${(0.16 * intensity).toFixed(3)})`;
  for (let dy = -rInt; dy <= rInt; dy += 1) {
    const wy = icy + dy;
    const hw = getDomeHalfWidthAtY(wy);
    if (hw <= 0) continue;
    const leftClip = DOME_CX - hw + 1;
    const rightClip = DOME_CX + hw - 1;
    const rem = rSq - dy * dy;
    if (rem <= 0) continue;
    const span = Math.floor(Math.sqrt(rem));
    const x0 = Math.max(leftClip, icx - span);
    const x1 = Math.min(rightClip, icx + span);
    if (x1 >= x0) {
      // Ordered Bayer dithered circular falloff
      for (let wx = x0; wx <= x1; wx += 1) {
        const distNorm = Math.sqrt((wx - icx) * (wx - icx) + dy * dy) / radius;
        const falloff = (1 - distNorm) * intensity;
        if (falloff > bayerThreshold(wx, wy) * 0.85) {
          ctx.fillRect(wx, wy, 1, 1);
        }
      }
    }
  }
}

// ============================================================================
// ENTITY SPRITE RENDERERS (USING HANDCRAFTED MULTI-FRAME BITMAPS)
// ============================================================================

function drawVillager(
  ctx: CanvasRenderingContext2D,
  v: VillagerEntity,
  tick: number,
  windStrength: number,
  carryLantern: boolean
) {
  if (v.indoors) return;
  const x = Math.round(v.x);
  const y = Math.round(v.y);
  const isMoving =
    v.state === 'walking' ||
    v.state === 'restoring' ||
    (v.state === 'sheltering' && !v.indoors) ||
    Math.abs(v.targetX - v.x) > 1.2;

  let pose: 'idle_0' | 'idle_1' | 'walk_0' | 'walk_1' | 'walk_2' | 'walk_3' | 'work_0' | 'work_1';
  if (v.state === 'restoring' && !isMoving) {
    pose = tick % 8 < 4 ? 'work_0' : 'work_1';
  } else if (isMoving) {
    const frame = Math.floor(v.walkPhase) % 4;
    pose = frame === 0 ? 'walk_0' : frame === 1 ? 'walk_1' : frame === 2 ? 'walk_2' : 'walk_3';
  } else {
    // Periodic natural eye blink while idling/resting
    const blinkCycle = (tick + v.name.length * 7) % 34;
    pose = blinkCycle >= 32 ? 'idle_1' : 'idle_0';
  }

  const bob = pose === 'walk_1' || pose === 'walk_3' ? -1 : 0;

  // Ground contact shadow
  rect(ctx, x - 3, y, 7, 1, 'rgba(10, 14, 12, 0.55)');

  // Animated flowing 2-3px scarf trailing opposite movement/wind direction
  const trailDir = isMoving ? -v.facing : windStrength >= 0 ? 1 : -1;
  const flutter = tick % 6 < 3 ? 0 : -1;
  const scarfY = y - 7 + bob;
  px(ctx, x + trailDir * 3, scarfY, '#121614');
  px(ctx, x + trailDir * 3, scarfY + 1, v.scarfColor);
  px(ctx, x + trailDir * 4, scarfY + 1 + flutter, v.scarfColor);
  if (Math.abs(windStrength) > 0.55 || isMoving) {
    px(ctx, x + trailDir * 5, scarfY + flutter, '#FFFFFF');
  }

  // Handcrafted multi-frame villager sprite
  drawVillagerSprite(
    ctx,
    v.role,
    pose,
    v.facing,
    { hatColor: v.hatColor, coatColor: v.coatColor, scarfColor: v.scarfColor },
    x,
    y
  );

  // Wave arm accent when greeting another villager
  if (v.emote === 'wave') {
    const waveY = tick % 6 < 3 ? y - 8 + bob : y - 6 + bob;
    px(ctx, x + v.facing * 4, waveY, '#121614');
    px(ctx, x + v.facing * 4, waveY - 1, '#FFFCEB');
  }

  // Carried tiny glowing lantern in twilight/radiant/winter/keeper states
  if (carryLantern || v.role === 'keeper' || v.state === 'campfire') {
    const lx = x + v.facing * 4;
    const ly = y - 4 + bob;
    const pulse = tick % 8 < 5 ? 0.3 : 0.18;
    ctx.fillStyle = `rgba(255, 245, 198, ${pulse})`;
    ctx.fillRect(lx - 2, ly - 2, 5, 5);
    px(ctx, lx, ly - 1, '#121614');
    px(ctx, lx, ly, '#FFFFFF');
    px(ctx, lx, ly + 1, '#F6DA88');
  }

  // Pop-open curved pixel umbrella during drizzle/storm
  if (v.hasUmbrella) {
    const ux = x;
    const uy = y - 12 + bob;
    // Handle stem down to hand
    rect(ctx, x + v.facing * 2, y - 9 + bob, 1, 4, '#DDD8CC');
    drawUmbrellaSprite(ctx, v.umbrellaColor, ux, uy);
  }

  // Crisp outlined Band-4 emote glyph
  if (v.emote && v.emote !== 'wave') {
    if (v.emote === 'water') {
      const dropShift = tick % 4;
      px(ctx, x + v.facing * 4, y - 5 + dropShift, '#EBF7FF');
      px(ctx, x + v.facing * 5, y - 4 + ((dropShift + 1) % 3), '#C4E4F8');
    } else {
      const ey = (v.hasUmbrella ? y - 20 : y - 16) + bob;
      drawEmoteSprite(ctx, v.emote, x, ey, tick);
    }
  }
}

function drawAnimal(ctx: CanvasRenderingContext2D, a: AnimalEntity, tick: number) {
  const x = Math.round(a.x);
  const y = Math.round(a.y);

  if (a.kind === 'deer') {
    rect(ctx, x - 5, y, 10, 1, 'rgba(10, 14, 12, 0.5)');
    const pose =
      a.state === 'trotting'
        ? Math.floor(a.animPhase) % 2 === 0
          ? 'walk_0'
          : 'walk_1'
        : a.state === 'grazing'
          ? 'graze'
          : 'idle';
    drawDeerSprite(ctx, pose, a.facing, x, y);
  } else if (a.kind === 'camp_dog') {
    rect(ctx, x - 4, y, 9, 1, 'rgba(10, 14, 12, 0.5)');
    const pose =
      a.state === 'curled' || a.state === 'sheltering'
        ? 'curled'
        : a.state === 'trotting'
          ? Math.floor(a.animPhase) % 2 === 0
            ? 'walk_0'
            : 'walk_1'
          : 'idle';
    drawDogSprite(ctx, pose, a.facing, x, y);
  } else if (a.kind === 'fox') {
    rect(ctx, x - 4, y, 9, 1, 'rgba(10, 14, 12, 0.5)');
    const pose =
      a.state === 'curled' || a.state === 'sheltering'
        ? tick % 18 < 9
          ? 'curled_0'
          : 'curled_1'
        : Math.floor(a.animPhase) % 2 === 0
          ? 'walk_0'
          : 'walk_1';
    drawCompanionSprite(ctx, 'fox', pose, a.facing, x, y);
  } else {
    // Songbird & Gliding Bird (4-frame flapping flight + 2-frame perch hop)
    if (a.state === 'flying') {
      const fIdx = Math.floor(a.animPhase * 1.6) % 4;
      drawBirdSprite(ctx, `fly_${fIdx}`, a.facing, x, y);
    } else {
      const hop = a.state === 'perched' && tick % 20 < 3;
      drawBirdSprite(ctx, hop ? 'perch_1' : 'perch_0', a.facing, x, y);
    }
  }

  if (a.emote) {
    drawEmoteSprite(ctx, a.emote, x, y - 13, tick);
  }
}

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
  const isCurled =
    c.state === 'curled' || c.state === 'hearth_comfort' || c.state === 'ruins_nap';
  const isMoving = Math.abs(c.targetX - c.x) > 1.8 && !isCurled && c.state !== 'waiting_path';
  const isHopping = c.hopOffset < -1.5;
  const isExcited = c.affectionTimer > 0 || c.state === 'restoring_help';

  // Ground contact shadow stays anchored cleanly on terrain (shrinks slightly at hop apex)
  const shadowW = isHopping ? 7 : 10;
  rect(ctx, x - Math.floor(shadowW / 2), groundY, shadowW, 1, 'rgba(10, 14, 12, 0.62)');

  // Gentle Band-4 warm lantern aura beside companion on tough days
  if (isToughDay && c.state === 'hearth_comfort') {
    const pulse = 0.72 + Math.sin(tick * 0.3) * 0.2;
    drawDitheredLightHalo(ctx, x - c.facing * 5, groundY - 3, 9, 0.7 * pulse, '255, 240, 188');
    rect(ctx, x - c.facing * 6, groundY - 3, 2, 3, '#121614');
    px(ctx, x - c.facing * 6, groundY - 2, '#FFFFFF');
  }

  // Select species-specific multi-frame pose
  let pose = 'idle_0';
  if (c.species === 'fox') {
    if (isCurled) {
      pose = tick % 22 < 11 ? 'curled_0' : 'curled_1';
    } else if (isHopping || (isExcited && tick % 8 < 4)) {
      pose = 'hop';
    } else if (isMoving) {
      pose = Math.floor(c.animPhase) % 2 === 0 ? 'walk_0' : 'walk_1';
    } else {
      // Animated 2-frame ear twitch while idling!
      pose = tick % 24 < 3 ? 'idle_1' : 'idle_0';
    }
  } else if (c.species === 'cat') {
    if (isCurled) {
      // Rhythmic 1px chest breathing pulse
      pose = tick % 20 < 10 ? 'loaf_0' : 'loaf_1';
    } else if (c.state === 'firefly_chase' || isHopping || (isExcited && tick % 8 < 4)) {
      pose = 'bat';
    } else if (isMoving) {
      pose = Math.floor(c.animPhase) % 2 === 0 ? 'walk_0' : 'walk_1';
    } else {
      pose = tick % 14 < 7 ? 'idle_0' : 'idle_1';
    }
  } else if (c.species === 'owl') {
    const flying = Math.hypot(c.targetX - c.x, c.targetY - c.y) > 4 && !isCurled && c.state !== 'waiting_path';
    if (c.state === 'ruins_nap' || c.state === 'hearth_comfort') {
      pose = 'nap';
    } else if (flying || isHopping || (isExcited && tick % 6 < 3)) {
      const fIdx = Math.floor(c.animPhase * 1.4) % 4;
      pose = `fly_${fIdx}`;
    } else {
      // Occasional expressive 2-frame blink while perched!
      pose = tick % 30 >= 28 ? 'perch_1' : 'perch_0';
    }
  } else {
    // Moss Sprout
    if (c.state === 'ruins_nap' || c.state === 'hearth_comfort') {
      pose = 'nap';
    } else if (isHopping || (isExcited && tick % 6 < 3)) {
      pose = 'hop';
    } else if (isMoving) {
      pose = Math.floor(c.animPhase) % 2 === 0 ? 'walk_0' : 'walk_1';
    } else {
      pose = tick % 12 < 6 ? 'idle_0' : 'idle_1';
    }
  }

  drawCompanionSprite(ctx, c.species, pose, c.facing, x, y);

  // Persistent gentle ♥ beside companion on tough days, or active tap/return emote
  const activeEmote =
    c.emote ?? (isToughDay && c.state === 'hearth_comfort' && tick % 22 < 12 ? 'heart' : null);
  if (activeEmote) {
    drawEmoteSprite(ctx, activeEmote, x, y - 15, tick);
  }
}

// ============================================================================
// MAIN MULTI-LAYER 240x156 GLASS DOME DIORAMA RENDERER
// ============================================================================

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
  const tick = Math.floor(t * 12);
  const tier = sim.tier;
  const stage = evolution.botanicalStage;
  const sig = evolution.pillarSignatures;
  const season = evolution.season;
  const decay = evolution.decay;
  const blend = sim.blend;
  const wind = sim.windStrength;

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
  const campfireLit = sim.isCampfireLit(weather, decay) || (isToughDay && !isRuins);
  const daylight = evolution.daylightPhase;
  const hearthActive = blend.hearthGlow > 0.35 && !isRuins;
  const windowsLit = (!isWeathered || isRestoring) && blend.hearthGlow > 0.28;
  const lightBreath = 0.86 + Math.sin(t * 3.1) * 0.1 + Math.sin(t * 6.7) * 0.04;

  // ==========================================================================
  // 1. OUTER STUDIO BACKDROP & AMBIENT DOME BACKLIGHT HALO
  // ==========================================================================
  rect(ctx, 0, 0, W, H, '#0F1311');
  const haloRgb = isWinter
    ? '206, 226, 238'
    : isRadiant || isAutumn || daylight === 'dusk'
      ? '234, 190, 118'
      : '150, 192, 158';
  const haloStrength =
    (isRadiant ? 0.11 : daylight === 'dusk' ? 0.085 : 0.06) * (1 - decayVis * 0.45);
  for (let y = 6; y < 134; y += 2) {
    const dy = (y - 72) / 68;
    if (Math.abs(dy) >= 1) continue;
    const span = Math.floor(Math.sqrt(1 - dy * dy) * 108);
    const alpha = haloStrength * (1 - dy * dy);
    ctx.fillStyle = `rgba(${haloRgb}, ${alpha.toFixed(3)})`;
    ctx.fillRect(DOME_CX - span, y, span * 2, 2);
  }

  // ==========================================================================
  // 2. BEVELED DARK TIMBER SHELF WITH SOFT CAST CONTACT SHADOW
  // ==========================================================================
  rect(ctx, 0, 134, W, 1, '#685443'); // Top beveled highlight edge
  rect(ctx, 0, 135, W, 7, '#45362A'); // Upper shelf plane
  rect(ctx, 0, 142, W, 4, '#2F241B'); // Front chamfer bevel
  rect(ctx, 0, 146, W, 10, '#14110E'); // Deep underside shadow
  // Subtle woodgrain planks
  rect(ctx, 14, 137, 42, 1, '#544234');
  rect(ctx, 76, 139, 54, 1, '#392B21');
  rect(ctx, 146, 137, 62, 1, '#544234');
  rect(ctx, 182, 140, 34, 1, '#392B21');
  // Soft layered contact shadow beneath cloche base
  rect(ctx, DOME_CX - DOME_RX - 9, 135, (DOME_RX + 9) * 2 + 1, 2, 'rgba(8, 10, 9, 0.7)');
  rect(ctx, DOME_CX - DOME_RX - 14, 137, (DOME_RX + 14) * 2 + 1, 2, 'rgba(8, 10, 9, 0.35)');
  rect(ctx, DOME_CX - DOME_RX - 18, 139, (DOME_RX + 18) * 2 + 1, 1, 'rgba(8, 10, 9, 0.16)');

  // ==========================================================================
  // 3. LAYER 0: BAYER-DITHERED MULTI-BAND SKY GRADIENT
  // ==========================================================================
  const skyBands = isRadiant
    ? ['#101620', '#161F2D', '#202A39', '#31323A', '#473D34', '#5F4934']
    : isStorm || isRuins
      ? ['#0F1418', '#151C22', '#1C252C', '#242F36', '#2D3940', '#36434A']
      : isWinter
        ? ['#131E29', '#1A2835', '#233442', '#2E4251', '#3E5462', '#526A76']
        : weather.atmosphereMode === 'misty'
          ? ['#141A1B', '#1B2324', '#232D2E', '#2D393A', '#374546', '#435252']
          : daylight === 'night'
            ? ['#0C121B', '#121A26', '#182332', '#202E3D', '#293A48', '#334652']
            : daylight === 'dusk' || isAutumn
              ? ['#131A24', '#1B2431', '#262E3B', '#383738', '#4E4338', '#624E3B']
              : daylight === 'morning'
                ? ['#15232C', '#1D2F39', '#273D47', '#334D55', '#445F62', '#58716E']
                : ['#142028', '#1C2C35', '#243842', '#2F4650', '#3D575C', '#4D696A'];

  const skyTop = 13;
  const skySpan = 92;
  const maxBand = skyBands.length - 1;

  for (let y = skyTop; y <= DOME_BASE_Y; y += 1) {
    const hw = getDomeHalfWidthAtY(y);
    if (hw <= 0) continue;
    const xStart = DOME_CX - hw;
    const xEnd = DOME_CX + hw;
    const pos = Math.min(maxBand - 0.001, Math.max(0, ((y - skyTop) / skySpan) * maxBand));
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const c0 = skyBands[idx];
    const c1 = skyBands[Math.min(maxBand, idx + 1)];

    // Base solid scanline
    rect(ctx, xStart, y, hw * 2 + 1, 1, c0);
    // Ordered Bayer transition pixels into next sky band (no harsh flat steps)
    if (frac > 0.08 && c1 !== c0) {
      ctx.fillStyle = c1;
      for (let x = xStart; x <= xEnd; x += 1) {
        if (frac > bayerThreshold(x, y)) {
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  // Smooth sky luminance modulation
  if (blend.skyLuminance < 0.65) {
    const dimAlpha = Math.min(0.24, (0.65 - blend.skyLuminance) * 0.44);
    ctx.fillStyle = `rgba(8, 12, 16, ${dimAlpha.toFixed(3)})`;
    for (let y = skyTop; y <= 102; y += 2) {
      const hw = getDomeHalfWidthAtY(y);
      if (hw > 0) ctx.fillRect(DOME_CX - hw, y, hw * 2 + 1, 2);
    }
  }

  // Subtle storm sheet-lightning sky flash
  if (sim.sheetLightningAlpha > 0.02) {
    ctx.fillStyle = `rgba(225, 240, 255, ${(sim.sheetLightningAlpha * 0.65).toFixed(3)})`;
    for (let y = skyTop; y <= 98; y += 2) {
      const hw = getDomeHalfWidthAtY(y);
      if (hw > 0) ctx.fillRect(DOME_CX - hw, y, hw * 2 + 1, 2);
    }
  }

  // Subtle rippling Northern-Light (Aurora) ribbons on radiant clear nights!
  if (isRadiant && weather.skyCondition === 'clear' && !isRuins) {
    for (let x = 52; x <= 188; x += 2) {
      const waveY = Math.round(32 + Math.sin(x * 0.055 + t * 0.75) * 6 + Math.cos(x * 0.09 - t * 0.45) * 3);
      for (let dy = 0; dy < 12; dy += 1) {
        const ay = waveY + dy;
        if (!isInsideDome(x, ay)) continue;
        const fade = 1 - Math.abs(dy - 5) / 6;
        if (fade * 0.65 > bayerThreshold(x, ay)) {
          ctx.fillStyle =
            dy < 5
              ? `rgba(176, 236, 206, ${(fade * 0.24).toFixed(2)})`
              : `rgba(148, 206, 224, ${(fade * 0.16).toFixed(2)})`;
          ctx.fillRect(x, ay, 2, 1);
        }
      }
    }
  }

  // ==========================================================================
  // 4. CELESTIAL BODIES (MULTI-SIZE STARS, CRESCENT MOON / SUN + DITHERED HALO)
  // ==========================================================================
  if ((isRadiant || daylight === 'night') && !isStorm) {
    // Softly drifting crescent moon with subtle dithered halo
    const mx = 158 + Math.round(Math.sin(t * 0.12) * 2);
    const my = 31;
    drawDitheredLightHalo(ctx, mx, my, 12, 0.55, '252, 242, 206');
    rect(ctx, mx - 2, my - 5, 5, 1, '#FCF2CE');
    rect(ctx, mx - 4, my - 4, 5, 1, '#FCF2CE');
    rect(ctx, mx - 5, my - 3, 4, 2, '#FFFCEB');
    rect(ctx, mx - 5, my - 1, 3, 3, '#FFFCEB');
    rect(ctx, mx - 4, my + 2, 5, 1, '#FCF2CE');
    rect(ctx, mx - 2, my + 3, 5, 1, '#FCF2CE');
    rect(ctx, mx - 1, my + 4, 3, 1, '#E6D8AC');

    // Twinkling multi-size stars (1px + cross-shaped `+` bright stars)
    for (const [sx, sy, phase, isCross] of STARS) {
      if (!isInsideDome(sx, sy)) continue;
      const blink = (tick + phase) % 18;
      if (isCross && blink < 11) {
        px(ctx, sx, sy, '#FFFFFF');
        px(ctx, sx - 1, sy, '#D6E2E8');
        px(ctx, sx + 1, sy, '#D6E2E8');
        px(ctx, sx, sy - 1, '#D6E2E8');
        px(ctx, sx, sy + 1, '#D6E2E8');
      } else {
        px(ctx, sx, sy, blink < 5 ? '#FFF8DD' : '#9EB2BE');
      }
    }
  } else if (
    (weather.skyCondition === 'clear' ||
      (weather.skyCondition === 'partly_cloudy' && weather.atmosphereMode !== 'misty')) &&
    !isRuins
  ) {
    // Warm sun disc with subtle ordered-dithered halo
    const sx = daylight === 'morning' ? 78 : daylight === 'dusk' ? 168 : 156;
    const sy = daylight === 'morning' || daylight === 'dusk' ? 37 : 31;
    drawDitheredLightHalo(ctx, sx, sy, 15, 0.62, '252, 240, 198');
    rect(ctx, sx - 3, sy - 5, 7, 11, '#FBF1CE');
    rect(ctx, sx - 5, sy - 3, 11, 7, '#FBF1CE');
    rect(ctx, sx - 2, sy - 3, 5, 7, '#FFFCEB');
    rect(ctx, sx - 3, sy - 2, 7, 5, '#FFFCEB');
    rect(ctx, sx - 1, sy - 1, 3, 3, '#FFFFFF');
  } else if (!isRainy) {
    for (const [sx, sy, phase] of STARS.slice(0, 7)) {
      if (!isInsideDome(sx, sy)) continue;
      const blink = (tick + phase) % 18;
      px(ctx, sx, sy, blink < 4 ? '#EEF4F7' : '#8095A0');
    }
  }

  // Streaking Shooting Star / Meteor
  if (sim.meteor) {
    const m = sim.meteor;
    const mx = Math.round(m.x);
    const my = Math.round(m.y);
    for (let k = 0; k < 10; k += 1) {
      const tx = Math.round(mx - k * 1.4);
      const ty = Math.round(my - k * 0.45);
      if (isInsideDome(tx, ty)) {
        const a = Math.max(0.15, 1 - k * 0.1);
        ctx.fillStyle = k === 0 ? '#FFFFFF' : `rgba(255, 248, 214, ${a.toFixed(2)})`;
        ctx.fillRect(tx, ty, k < 2 ? 2 : 1, 1);
      }
    }
  }

  // Diagonal Sunbeams
  if (weather.sunbeams && !isWeathered) {
    for (let i = 0; i < 3; i += 1) {
      const startX = 64 + i * 38;
      for (let step = 0; step < 78; step += 1) {
        const bx = Math.round(startX + step * 0.46);
        const by = 20 + step;
        for (let w = 0; w < 8; w += 1) {
          if (isInsideDome(bx + w, by) && by < getGroundY(bx + w)) {
            if ((w === 3 || w === 4) || bayerThreshold(bx + w, by) < 0.45) {
              ctx.fillStyle =
                w === 3 || w === 4 ? 'rgba(250, 242, 212, 0.12)' : 'rgba(245, 236, 204, 0.06)';
              ctx.fillRect(bx + w, by, 1, 1);
            }
          }
        }
      }
    }
  }

  // Volumetric Multi-Tone Drifting Pixel Clouds
  const cloudCount = Math.max(1, Math.min(CLOUDS.length, Math.round(blend.cloudDensity * 5)));
  const cloudSpeedMult = isStorm ? 1.85 : isRainy ? 1.25 : weather.skyCondition === 'partly_cloudy' ? 0.9 : 0.55;
  const cloudBase = isStorm ? '#4C5860' : isRainy ? '#5D6D75' : '#70848D';
  const cloudMid = isStorm ? '#65747C' : isRainy ? '#7A8C95' : '#8FA4AD';
  const cloudTop = isStorm ? '#8A99A2' : isWinter ? '#E2ECF2' : '#C3D3D9';

  for (let ci = 0; ci < cloudCount; ci += 1) {
    const c = CLOUDS[ci];
    const cx =
      34 + (((c.x - 34 + t * c.speed * cloudSpeedMult + sim.cloudOffsetNudge) % 172) + 172) % 172;
    const baseX = Math.round(cx);
    for (let dx = 0; dx < c.w; dx += 1) {
      const x = baseX + dx;
      const edgeNorm = Math.abs(dx - c.w / 2) / (c.w / 2);
      const puffH = Math.max(1, Math.round((1 - edgeNorm * edgeNorm) * c.h));
      for (let dy = 0; dy < puffH; dy += 1) {
        const y = c.y - dy;
        if (!isInsideDome(x, y)) continue;
        const col = dy === 0 ? cloudBase : dy >= puffH - 1 ? cloudTop : cloudMid;
        px(ctx, x, y, col);
      }
    }
  }

  // Localized Breeze Ripple ribbon when user taps sky/trees
  if (sim.breezeRipple) {
    const br = sim.breezeRipple;
    const progress = br.age / br.maxAge;
    const leadX = Math.round(br.x + br.dir * progress * 44);
    const alpha = Math.max(0.18, 0.88 * (1 - progress));
    ctx.fillStyle = `rgba(244, 248, 250, ${alpha.toFixed(2)})`;
    for (let seg = 0; seg < 13; seg += 1) {
      const rx = leadX - br.dir * seg;
      const ry = br.y + Math.round(Math.sin((seg + progress * 10) * 0.7) * 1.6);
      if (isInsideDome(rx, ry)) ctx.fillRect(rx, ry, 1, 1);
    }
  }

  // ==========================================================================
  // 5. LAYER 1: DISTANT SILHOUETTE RIDGE, FAR PINES & ROLLING RIDGE MIST
  // ==========================================================================
  const ridgeFarColor = isWinter ? '#2A3942' : '#212D2B';
  const ridgeNearColor = isWinter ? '#364852' : '#2A3835';
  const ridgeSnowRim = '#9EB4BE';

  for (let x = DOME_CX - DOME_RX + 2; x <= DOME_CX + DOME_RX - 2; x += 1) {
    const farRidgeY = Math.round(
      82 - Math.sin((x - 24) * 0.04) * 7 - Math.cos((x - 70) * 0.07) * 3.5
    );
    const nearRidgeY = Math.round(
      89 - Math.sin((x - 45) * 0.055) * 5 - Math.cos((x - 10) * 0.085) * 2.5
    );
    const groundY = getGroundY(x);

    for (let y = farRidgeY; y < nearRidgeY; y += 1) {
      if (isInsideDome(x, y)) {
        px(ctx, x, y, isWinter && y === farRidgeY ? '#7E94A0' : ridgeFarColor);
      }
    }
    for (let y = nearRidgeY; y < groundY; y += 1) {
      if (isInsideDome(x, y)) {
        px(ctx, x, y, isWinter && y === nearRidgeY ? ridgeSnowRim : ridgeNearColor);
      }
    }
  }

  // Low-contrast distant pine tree silhouettes along far ridge
  const distantPines = [44, 53, 64, 83, 107, 134, 149, 165, 178, 192, 200];
  for (let i = 0; i < distantPines.length; i += 1) {
    const dpx = distantPines[i];
    const ridgeBase = Math.round(
      89 - Math.sin((dpx - 45) * 0.055) * 5 - Math.cos((dpx - 10) * 0.085) * 2.5
    );
    const ph = 7 + (i % 3) * 3;
    const pCol = i % 2 === 0 ? '#1C2725' : '#23312E';
    for (let dy = 0; dy < ph; dy += 1) {
      const halfW = Math.floor(((ph - dy) / ph) * 3.2);
      const py = ridgeBase - dy;
      if (isInsideDome(dpx, py)) {
        rect(ctx, dpx - halfW, py, halfW * 2 + 1, 1, isWinter && dy === ph - 1 ? '#8EA4B0' : pCol);
      }
    }
  }

  // Subtle far ridge mist band separating background ridge from midground camp
  const farMistAlpha = Math.min(0.24, 0.08 + blend.mistAlpha * 0.16);
  ctx.fillStyle = `rgba(216, 228, 224, ${farMistAlpha.toFixed(3)})`;
  const farMistShift = Math.round(t * 2.5);
  for (let y = 84; y <= 94; y += 2) {
    const hw = getDomeHalfWidthAtY(y);
    if (hw <= 0) continue;
    for (let x = DOME_CX - hw + 2; x <= DOME_CX + hw - 2; x += 2) {
      if (((x + farMistShift + y * 3) & 7) < 4 && y < getGroundY(x)) {
        ctx.fillRect(x, y, 2, 1);
      }
    }
  }

  // ==========================================================================
  // 6. LAYER 2: ORGANIC STRATIFIED SOIL CROSS-SECTION & MOSS HILLS
  // ==========================================================================
  const mossTopColor = isWinter
    ? '#DCE7EC'
    : isRuins
      ? '#647664'
      : isAutumn
        ? '#AA9E6E'
        : blend.lushness >= 0.82 || bloomsActive || isSummer
          ? '#9FD4A4'
          : isResting
            ? '#7F9E84'
            : '#8BBE92';
  const mossMidColor = isWinter
    ? '#8FA6AE'
    : isRuins
      ? '#495A4B'
      : isAutumn
        ? '#7D724E'
        : blend.lushness >= 0.82 || bloomsActive || isSummer
          ? '#70A378'
          : isResting
            ? '#5A795F'
            : '#63906A';
  const mossDeepColor = isWinter ? '#566A72' : '#3C5441';
  const mossDepth = stage === 0 ? 3 : stage === 1 ? 4 : stage === 2 ? 5 : 6;

  for (let x = DOME_CX - DOME_RX + 1; x <= DOME_CX + DOME_RX - 1; x += 1) {
    const gy = getGroundY(x);
    // Natural overhanging turf lip variation
    const lipExtra = ((x * 11) % 7 === 0) ? 2 : ((x * 5) % 4 === 0) ? 1 : 0;

    for (let y = gy; y <= DOME_BASE_Y - 1; y += 1) {
      if (!isInsideDome(x, y)) continue;
      if (y === gy) {
        const soilFleck = stage === 0 && (x * 7) % 11 === 0;
        px(ctx, x, y, soilFleck ? '#5A4738' : mossTopColor);
      } else if (y <= gy + Math.max(1, mossDepth - 2)) {
        px(ctx, x, y, mossMidColor);
      } else if (y <= gy + mossDepth + lipExtra) {
        px(ctx, x, y, mossDeepColor);
      } else if (y <= 114) {
        // Rich dark stratified topsoil
        const h = (x * 41 + y * 19) % 17;
        px(ctx, x, y, h === 0 ? '#382A20' : h === 6 ? '#1A130F' : h === 11 ? '#2F231B' : '#251C16');
      } else if (y <= 123) {
        // Sandy loam pebble matrix base (pebbles stamped cleanly on top below)
        const h = (x * 23 + y * 31) % 13;
        px(ctx, x, y, h === 0 ? '#312822' : h === 5 ? '#1B1612' : '#241E19');
      } else {
        // Deep charcoal drainage gravel base with mineral flecks
        const g = (x * 17 + y * 37) % 11;
        px(ctx, x, y, g === 0 ? '#504E4A' : g === 4 ? '#353432' : g === 8 ? '#181818' : '#222221');
      }
    }
  }

  // Tiny hanging organic roots in topsoil layer
  for (const root of SOIL_ROOTS) {
    const startY = getGroundY(root.x) + mossDepth + 1;
    for (let dy = 0; dy < root.len; dy += 1) {
      const rx = root.x + (dy > 2 ? root.bend : 0);
      const ry = startY + dy;
      if (ry < 115 && isInsideDome(rx, ry)) {
        px(ctx, rx, ry, dy < 3 ? '#5E4836' : '#453427');
      }
    }
  }

  // Organic scattered river pebbles (irregular sizes, rounded highlight & underside shadow)
  for (const pb of PEBBLES) {
    if (!isInsideDome(pb.x, pb.y) || !isInsideDome(pb.x + pb.w, pb.y + pb.h)) continue;
    const topCol = pb.tone === 0 ? '#A49F96' : pb.tone === 1 ? '#87837B' : '#737069';
    const midCol = pb.tone === 0 ? '#79756D' : pb.tone === 1 ? '#615E58' : '#4E4C48';
    const botCol = '#2E2C29';
    rect(ctx, pb.x, pb.y, pb.w, pb.h, midCol);
    rect(ctx, pb.x, pb.y, Math.max(1, pb.w - 1), 1, topCol);
    rect(ctx, pb.x + 1, pb.y + pb.h - 1, Math.max(1, pb.w - 1), 1, botCol);
  }

  // ==========================================================================
  // 7. DYNAMIC RAIN POOLS & REFLECTIVE WOODLAND POND
  // ==========================================================================
  if (moisture >= 0.35) {
    for (const basin of PUDDLE_BASINS) {
      const hw = getPuddleHalfWidth(basin, moisture);
      if (hw <= 0) continue;
      const py = getGroundY(basin.x);
      rect(ctx, basin.x - hw - 1, py, (hw + 1) * 2 + 1, 1, '#293539');
      rect(ctx, basin.x - hw, py, hw * 2 + 1, 1, '#6898B5');
      if (moisture >= 0.55) {
        rect(ctx, basin.x - hw + 1, py + 1, Math.max(2, hw * 2 - 1), 1, '#446B82');
      }
      // Mirror flickering warm campfire/window light directly above puddle
      const warmReflect = (windowsLit && (isRadiant || lanternPulse || hearthActive)) || campfireLit;
      const glintX = basin.x - hw + 1 + ((tick + basin.x) % Math.max(2, hw * 2 - 1));
      px(ctx, glintX, py, warmReflect ? '#FFF4C8' : '#F2FAFF');
      if (warmReflect && hw >= 4) {
        px(ctx, basin.x + ((tick >> 1) % 3) - 1, py + 1, '#E8C97E');
      }
    }
  }

  // Post-Rain Ecological Payoff: Bright Band-4 Pixel Mushrooms & Wildflower Clusters
  if (bloomsActive && !isWinter) {
    const mushroomXs = [56, 69, 98, 108, 130, 140];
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
        px(ctx, mx, my - 2, '#FFFCEB');
      }
    }
  }

  // Miniature Woodland Pond (Tier 2+) with Dynamic Warm Reflections & Ripples
  if (tier >= 2) {
    const pondY = getGroundY(LANDMARKS.pondCenterX);
    for (let x = 142; x <= 172; x += 1) {
      const dist = Math.abs(x - LANDMARKS.pondCenterX);
      const wDepth = dist < 8 ? 5 : dist < 12 ? 4 : 2;
      for (let dy = 0; dy < wDepth; dy += 1) {
        const col =
          dy === 0
            ? isWinter
              ? '#95B9CC'
              : '#6A9DBB'
            : dy <= 2
              ? isWinter
                ? '#64869A'
                : '#47708B'
              : '#2E4D61';
        px(ctx, x, pondY + dy, col);
      }
    }
    // Pond shoreline bank rocks
    rect(ctx, 141, pondY, 2, 1, '#7D7A72');
    rect(ctx, 172, pondY, 2, 1, '#7D7A72');

    // Animated horizontal shimmer bars mirroring sky/campfire/window light directly above pond
    const warmMirror = windowsLit && (isRadiant || lanternPulse || hearthActive);
    const shimCol1 = warmMirror ? '#FFE9A6' : '#EAF6FC';
    const shimCol2 = warmMirror ? '#D9BA74' : '#BBD9E8';
    const sShift = Math.round(Math.sin(t * 2.4) * 2);
    rect(ctx, 148 + sShift, pondY, 4, 1, shimCol1);
    rect(ctx, 159 - sShift, pondY + 1, 5, 1, shimCol2);
    rect(ctx, 152 + Math.round(Math.cos(t * 3.1)), pondY + 2, 3, 1, shimCol2);
    if (warmMirror) {
      rect(ctx, 154 + (tick % 3) - 1, pondY, 3, 1, '#FFFFFF');
    }

    // Expanding concentric 3-frame pixel ripple rings
    for (const r of sim.pondRipples) {
      const frac = r.age / r.maxAge;
      const maxR = r.maxRadius ?? 5;
      const rad = Math.max(1, Math.round(frac * maxR));
      const col = frac < 0.4 ? '#FFFFFF' : frac < 0.75 ? '#DCEEF8' : 'rgba(220, 238, 248, 0.55)';
      px(ctx, r.x - rad, r.y, col);
      px(ctx, r.x + rad, r.y, col);
      if (rad >= 3) {
        px(ctx, r.x - rad + 1, r.y + 1, col);
        px(ctx, r.x + rad - 1, r.y + 1, col);
      }
      if (frac < 0.32) px(ctx, r.x, r.y, '#FFFCEB');
    }

    // 3-frame pixel splash crown animations
    for (const cr of sim.splashCrowns) {
      const f = cr.age / cr.maxAge;
      if (f < 0.34) {
        px(ctx, cr.x, cr.y - 2, '#FFFFFF');
        px(ctx, cr.x - 1, cr.y - 1, '#EAF6FF');
        px(ctx, cr.x + 1, cr.y - 1, '#EAF6FF');
      } else if (f < 0.68) {
        px(ctx, cr.x - 2, cr.y - 3, '#FFFFFF');
        px(ctx, cr.x, cr.y - 4, '#FFFFFF');
        px(ctx, cr.x + 2, cr.y - 3, '#FFFFFF');
        px(ctx, cr.x - 1, cr.y - 1, '#C8E4F4');
        px(ctx, cr.x + 1, cr.y - 1, '#C8E4F4');
      } else {
        px(ctx, cr.x - 3, cr.y - 2, '#DCEEF8');
        px(ctx, cr.x + 3, cr.y - 2, '#DCEEF8');
        px(ctx, cr.x - 2, cr.y, '#FFFFFF');
        px(ctx, cr.x + 2, cr.y, '#FFFFFF');
      }
    }

    // Leaping handcrafted silver pond fish
    for (const fish of sim.leapingFish) {
      const fx = Math.round(fish.x);
      const fy = Math.round(fish.y);
      drawFishSprite(ctx, fish.vy < 0, fish.vx >= 0 ? 1 : -1, fx, fy);
    }
  }

  // ==========================================================================
  // 8. SWAYING PINE & ORCHARD CANOPIES (UPPER TIERS SWAY ON LIVE WIND)
  // ==========================================================================
  const getLocalWindOffset = (worldX: number, phase: number): number => {
    let localWind = wind + Math.sin(t * 2.4 + phase) * 0.25;
    if (sim.windGustWave) {
      const dist = Math.abs(worldX - sim.windGustWave.x);
      if (dist < 28) {
        localWind += sim.windGustWave.dir * (1 - dist / 28) * 1.6;
      }
    }
    if (localWind > 0.65) return localWind > 1.3 ? 2 : 1;
    if (localWind < -0.65) return localWind < -1.3 ? -2 : -1;
    return 0;
  };

  // Evergreen Rank 2+: Blooming Hillside Orchard Trees
  if (tier >= 5 && evergreenRank >= 2) {
    const drawOrchardTree = (ox: number, phase: number) => {
      const oy = getGroundY(ox);
      const swayX = getLocalWindOffset(ox, phase);
      rect(ctx, ox, oy - 7, 3, 7, '#583F2E');
      px(ctx, ox, oy - 6, '#71533E');
      const crownDark = isAutumn ? '#7B5A3A' : '#436E4C';
      const crownMid = isAutumn ? '#A37748' : '#61936A';
      const crownLight = isAutumn ? '#C49A62' : '#86BE8F';
      rect(ctx, ox - 5 + swayX, oy - 13, 13, 6, crownDark);
      rect(ctx, ox - 4 + swayX, oy - 16, 11, 5, crownMid);
      rect(ctx, ox - 2 + swayX, oy - 18, 7, 3, crownLight);
      if (isWinter) {
        rect(ctx, ox - 2 + swayX, oy - 18, 7, 1, '#F2F8FC');
        rect(ctx, ox - 4 + swayX, oy - 16, 4, 1, '#DCEAF2');
      } else if (!isRuins) {
        px(ctx, ox - 2 + swayX, oy - 14, '#FFFCEB');
        px(ctx, ox + 3 + swayX, oy - 16, '#FFFFFF');
        px(ctx, ox + 1 + swayX, oy - 11, '#FFF4C8');
      }
    };
    drawOrchardTree(54, 0.5);
    drawOrchardTree(186, 2.2);
  }

  // Detailed Multi-Tier Pine Trees
  const drawPine = (tx: number, baseScale: number, phase: number) => {
    const base = getGroundY(tx);
    const swayTop = getLocalWindOffset(tx, phase);
    const swayMid = Math.trunc(swayTop * 0.5);

    const tiers =
      stage === 0 ? 2 : stage === 1 ? 3 : stage === 2 ? Math.max(3, baseScale) : Math.max(4, baseScale + 1);

    const dark = isAutumn ? '#5C543A' : '#385840';
    const mid = isAutumn ? '#8A7B52' : isSummer ? '#63966C' : '#588662';
    const light = isWinter ? '#EDF5FA' : isAutumn ? '#B8A26A' : '#8EC296';

    // Trunk
    rect(ctx, tx, base - 4, 3, 4, '#4B3628');
    px(ctx, tx, base - 3, '#634A37');

    // Bottom foliage tier (anchored)
    rect(ctx, tx - 5, base - 7, 13, 3, dark);
    rect(ctx, tx - 4, base - 9, 11, 2, mid);
    if (isWinter) {
      rect(ctx, tx - 4, base - 8, 3, 1, '#E4EFF5');
      rect(ctx, tx + 4, base - 8, 3, 1, '#E4EFF5');
    }

    if (tiers >= 2) {
      rect(ctx, tx - 4 + swayMid, base - 12, 11, 3, dark);
      rect(ctx, tx - 3 + swayMid, base - 14, 9, 2, mid);
      if (isWinter) rect(ctx, tx - 3 + swayMid, base - 14, 9, 1, '#E8F2F8');
    }
    if (tiers >= 3) {
      rect(ctx, tx - 3 + swayMid, base - 17, 9, 3, dark);
      rect(ctx, tx - 2 + swayTop, base - 19, 7, 2, mid);
      if (isSpring && !isWeathered) px(ctx, tx - 1 + swayTop, base - 18, '#FFFCEB');
    }
    if (tiers >= 4) {
      rect(ctx, tx - 2 + swayTop, base - 22, 7, 3, dark);
      rect(ctx, tx - 1 + swayTop, base - 24, 5, 2, mid);
      rect(ctx, tx + swayTop, base - 26, 3, 2, light);
      px(ctx, tx + 1 + swayTop, base - 27, light);
    } else {
      const capY = tiers === 2 ? base - 16 : base - 21;
      rect(ctx, tx + swayTop, capY, 3, 2, light);
    }
  };

  drawPine(41, 3, 0.2);
  drawPine(196, 3, 1.8);
  if (tier >= 2 || stage >= 2) {
    drawPine(47, 4, 0.9);
    drawPine(98, 3, 2.4);
    drawPine(189, 4, 3.1);
  }

  // ==========================================================================
  // 9. DETAILED MULTI-TONE PIXEL ARCHITECTURE (TIERS 0-5 + EVERGREEN I-IV)
  // ==========================================================================

  // Evergreen Rank 3+: Ancient Mossy Stone Archway
  if (tier >= 5 && evergreenRank >= 3) {
    const ax = 82;
    const ay = getGroundY(ax);
    rect(ctx, ax - 5, ay - 14, 3, 14, '#737A75');
    rect(ctx, ax + 4, ay - 14, 3, 14, '#737A75');
    rect(ctx, ax - 4, ay - 14, 1, 14, '#929A94');
    rect(ctx, ax - 5, ay - 17, 12, 3, '#8D958F');
    rect(ctx, ax - 4, ay - 18, 10, 1, isWinter ? '#EDF5FA' : '#8AC092');
    px(ctx, ax - 5, ay - 9, '#6BA175');
    px(ctx, ax + 6, ay - 6, '#6BA175');
    if (windowsLit) {
      drawDitheredLightHalo(ctx, ax + 1, ay - 15, 6, 0.55 * lightBreath, '255, 244, 194');
      px(ctx, ax + 1, ay - 15, '#FFFFFF');
    }
  }

  // Tier 4+: Stone Watchtower / Observatory (+ Evergreen Rank 4+ Rotating Armillary Ring!)
  if (tier >= 4) {
    const wx = 90;
    const wy = getGroundY(wx + 5);
    // Stone shaft with masonry shading
    rect(ctx, wx, wy - 30, 12, 30, '#58605E');
    rect(ctx, wx + 1, wy - 30, 3, 30, '#747E7B');
    rect(ctx, wx + 9, wy - 30, 3, 30, '#39403E');
    // Subtle stone courses
    for (let sy = wy - 26; sy < wy - 2; sy += 5) {
      rect(ctx, wx + 1, sy, 10, 1, '#444C4A');
    }
    // Timber lookout deck & railing
    rect(ctx, wx - 2, wy - 36, 16, 6, '#2D231B');
    rect(ctx, wx - 2, wy - 31, 16, 1, '#5E4836');
    rect(ctx, wx - 1, wy - 36, 1, 5, '#4A3829');
    rect(ctx, wx + 12, wy - 36, 1, 5, '#4A3829');

    // Watchtower Beacon Lantern + Breathing Dithered Halo
    if (windowsLit) {
      const beaconBright = isRadiant || indoorsCount > 0 || lanternPulse || tick % 12 < 6;
      const haloR = lanternPulse ? 16 : isRadiant ? 13 : 9;
      drawDitheredLightHalo(
        ctx,
        wx + 6,
        wy - 34,
        haloR,
        (beaconBright ? 0.85 : 0.52) * lightBreath,
        '255, 242, 186'
      );
      rect(ctx, wx + 3, wy - 35, 6, 3, beaconBright ? '#FFFFFF' : '#F2CF78');
    } else {
      rect(ctx, wx + 3, wy - 35, 6, 3, '#1E2422');
    }

    // Conical timber shingle roof
    rect(ctx, wx - 2, wy - 37, 16, 1, '#261A14');
    rect(ctx, wx, wy - 39, 12, 2, '#7D4E38');
    rect(ctx, wx + 2, wy - 41, 8, 2, '#925D44');
    rect(ctx, wx + 4, wy - 43, 4, 2, isWinter ? '#EDF5FA' : '#A87054');
    if (isWinter) rect(ctx, wx, wy - 39, 12, 1, '#E6F2F8');

    // Weathered ivy & Ruins notches
    if (isWeathered) {
      rect(ctx, wx + 1, wy - 10, 2, 5, '#344F39');
      rect(ctx, wx + 2, wy - 16, 2, 4, '#47684D');
      rect(ctx, wx + 9, wy - 22, 2, 5, '#344F39');
    }
    if (isRuins) {
      px(ctx, wx + 3, wy - 41, '#1B2226');
      rect(ctx, wx + 7, wy - 18, 2, 2, '#1E2528');
    }

    // Evergreen Rank 4+: Rotating Astronomical Armillary Ring atop Watchtower
    if (tier >= 5 && evergreenRank >= 4) {
      const rx = wx + 6;
      const ry = wy - 49;
      const phase = t * 1.5;
      rect(ctx, rx, wy - 46, 1, 3, '#CBD5D0');
      for (let i = 0; i < 8; i += 1) {
        const ang = phase + (i * Math.PI) / 4;
        const pxX = Math.round(rx + Math.cos(ang) * 6);
        const pxY = Math.round(ry + Math.sin(ang) * 3);
        if (isInsideDome(pxX, pxY)) {
          px(ctx, pxX, pxY, i % 2 === 0 ? '#FFFFFF' : '#F3DC98');
        }
      }
      px(ctx, rx, ry, '#FFFCEB');
    }
  }

  // Tier 5: Background Hillside Cottage
  if (tier >= 5) {
    const cx = 142;
    const cy = getGroundY(cx + 8) - 4;
    rect(ctx, cx, cy - 12, 17, 12, '#6A5341');
    rect(ctx, cx + 1, cy - 12, 2, 12, '#4E3C2E');
    rect(ctx, cx + 14, cy - 12, 2, 12, '#4E3C2E');
    rect(ctx, cx - 1, cy - 13, 19, 1, '#261A14');
    rect(ctx, cx, cy - 16, 17, 3, '#8F5B42');
    rect(ctx, cx + 3, cy - 18, 11, 2, isWinter ? '#F0F7FB' : '#A66D52');
    if (windowsLit) {
      drawDitheredLightHalo(ctx, cx + 8, cy - 7, 8, 0.5 * lightBreath, '255, 240, 180');
      rect(ctx, cx + 6, cy - 9, 5, 4, '#FFF6CE');
      rect(ctx, cx + 8, cy - 9, 1, 4, '#594232');
      px(ctx, cx + 7, cy - 8, '#FFFFFF');
    } else {
      rect(ctx, cx + 6, cy - 9, 5, 4, '#24201C');
    }
  }

  // Tier 1+ or Stage 2+: Cobblestone Path & Pendulum-Swaying Path Lanterns
  if (tier >= 1 || stage >= 2) {
    const stones =
      sig.physical >= 1 || stage >= 2
        ? [58, 66, 74, 82, 90, 98, 106, 114, 122, 130, 138, 172, 180]
        : [68, 76, 84, 92, 100, 108, 116, 124, 132, 139];
    for (let i = 0; i < stones.length; i += 1) {
      const sx = stones[i];
      const sy = getGroundY(sx);
      const mossyStone = isRuins && i % 2 === 1;
      rect(ctx, sx, sy, 4, 1, mossyStone ? '#57735B' : i % 2 === 0 ? '#B5B1A7' : '#8F8B82');
      if (mossyStone) px(ctx, sx + 1, sy - 1, '#68856B');
    }

    if (tier >= 1) {
      const lanternXs = tier >= 3 ? [80, 101, 139] : [101, 139];
      for (let i = 0; i < lanternXs.length; i += 1) {
        const lx = lanternXs[i];
        const ly = getGroundY(lx);
        // Post + overhanging iron arm
        rect(ctx, lx, ly - 8, 1, 8, '#3B3834');
        rect(ctx, lx, ly - 8, 3, 1, '#4C4843');
        // Pendulum-swaying hanging lantern driven by live windStrength
        const pendSway = Math.round(Math.sin(t * 2.6 + i * 1.4) * Math.min(1.3, 0.4 + Math.abs(wind) * 0.7));
        const hangX = lx + 2 + pendSway;
        const hangY = ly - 6;
        px(ctx, hangX, hangY - 1, '#262422');
        if (!windowsLit) {
          rect(ctx, hangX, hangY, 2, 2, '#444A46');
        } else {
          const strong = isRadiant || lanternPulse || isWinter || isRestoring;
          drawDitheredLightHalo(
            ctx,
            hangX,
            hangY + 1,
            strong ? 8 : 5,
            (strong ? 0.68 : 0.4) * lightBreath,
            '255, 242, 186'
          );
          px(ctx, hangX, hangY, '#FFFFFF');
          px(ctx, hangX, hangY + 1, '#F6DA88');
        }
      }
    }
  }

  // Per-Pillar Signature Landmark: Spiritual (Stone Shrine + Swaying Wind Chime)
  if (sig.spiritual >= 1) {
    const cx = 85;
    const cy = getGroundY(cx);
    rect(ctx, cx - 2, cy - 3, 5, 3, '#737A75');
    rect(ctx, cx - 2, cy - 6, 5, 3, '#909892');
    rect(ctx, cx - 1, cy - 5, 3, 2, !windowsLit ? '#3A413D' : '#FFF8DC');
    rect(ctx, cx - 2, cy - 7, 5, 1, isWinter ? '#ECF4F9' : '#8CB892');

    const wx = 64;
    const wy = getGroundY(wx);
    rect(ctx, wx, wy - 9, 1, 9, '#5A4434');
    rect(ctx, wx, wy - 9, 4, 1, '#7D614B');
    const chimeShift = Math.round(Math.sin(t * 3.4) * Math.min(1.4, 0.4 + Math.abs(wind)));
    px(ctx, wx + 3 + chimeShift, wy - 8, '#FFFCEB');
    px(ctx, wx + 3 + chimeShift, wy - 7, '#D6DDD4');
    px(ctx, wx + 3, wy - 6, '#FFF4C8');
  }

  // Tier 0+: Crafted Lantern Tent
  {
    const tx = 66;
    const ty = getGroundY(tx + 9);
    // Guy ropes
    px(ctx, tx - 1, ty - 1, '#585046');
    px(ctx, tx + 20, ty - 1, '#585046');
    // Layered canvas pyramid
    rect(ctx, tx, ty - 3, 20, 3, '#B2A68D');
    rect(ctx, tx + 2, ty - 6, 16, 3, '#C7BBA3');
    rect(ctx, tx + 4, ty - 9, 12, 3, '#B5A990');
    rect(ctx, tx + 6, ty - 12, 8, 3, isWinter ? '#EDF5FA' : '#9E927B');
    rect(ctx, tx + 8, ty - 14, 4, 2, isWinter ? '#FFFFFF' : '#877C67');
    // Canvas center ridge seam
    rect(ctx, tx + 9, ty - 13, 2, 7, '#8E826B');

    if (isWeathered && !isRestoring) {
      rect(ctx, tx + 1, ty - 4, 2, 4, '#36533B');
      px(ctx, tx + 3, ty - 6, '#4B6B50');
    }

    if (windowsLit) {
      const tentGlow = indoorsCount > 0 || isResting || isRadiant || lanternPulse || isWinter || isRestoring;
      drawDitheredLightHalo(
        ctx,
        tx + 10,
        ty - 4,
        tentGlow ? 12 : 8,
        (tentGlow ? 0.65 : 0.4) * lightBreath,
        '255, 232, 164'
      );
      rect(ctx, tx + 7, ty - 6, 6, 6, tentGlow ? '#FBE098' : '#F3CD7C');
      rect(ctx, tx + 8, ty - 5, 4, 4, tentGlow ? '#FFFFFF' : '#FFF6D4');
    } else {
      rect(ctx, tx + 7, ty - 6, 6, 6, '#26211C');
      rect(ctx, tx + 8, ty - 5, 4, 4, '#181512');
    }
  }

  // ==========================================================================
  // 10. CENTRAL CAMPFIRE (4-FRAME FLAME CORE + BREATHING DITHERED LIGHT POOL)
  // ==========================================================================
  {
    const fx = LANDMARKS.campfireX;
    const fy = getGroundY(fx);
    if (isRuins) {
      // Cold ash ring (Band-2/3 ash, zero flame)
      rect(ctx, fx - 4, fy, 9, 1, '#4C504E');
      rect(ctx, fx - 3, fy - 1, 7, 1, '#787E7C');
      rect(ctx, fx - 1, fy - 2, 3, 1, '#9BA29F');
    } else {
      // Stone hearth ring & crossed logs
      rect(ctx, fx - 4, fy, 9, 1, '#6E6B64');
      px(ctx, fx - 4, fy - 1, '#8A867E');
      px(ctx, fx + 4, fy - 1, '#8A867E');
      rect(ctx, fx - 3, fy - 1, 7, 1, '#4A3324');

      if (campfireLit || sim.hearthSparks.length > 0 || isRestoring) {
        // Breathing circular ordered-dithered light pool illuminating ground, snow & companion!
        const poolRadius = isRadiant || isRestoring ? 24 : 18;
        drawDitheredLightHalo(
          ctx,
          fx,
          fy - 3,
          poolRadius,
          (isRadiant || isRestoring ? 0.92 : 0.68) * lightBreath,
          '255, 224, 146'
        );

        // Lively 4-frame flickering pixel flame core
        const fFrame = tick % 4;
        rect(ctx, fx - 2, fy - 2, 5, 2, '#E89542');
        rect(ctx, fx - 1, fy - 3, 3, 2, '#F7C968');
        px(ctx, fx, fy - 2, '#FFFFFF');
        if (fFrame === 0) {
          px(ctx, fx, fy - 4, '#FFFCEB');
          px(ctx, fx - 1, fy - 5, '#F7C968');
        } else if (fFrame === 1) {
          px(ctx, fx + 1, fy - 4, '#FFFFFF');
          px(ctx, fx + 1, fy - 5, '#FFF4C8');
        } else if (fFrame === 2) {
          px(ctx, fx - 1, fy - 4, '#FFFCEB');
          px(ctx, fx, fy - 5, '#FFFFFF');
          px(ctx, fx, fy - 6, '#F7C968');
        } else {
          px(ctx, fx, fy - 4, '#FFFFFF');
          px(ctx, fx + 1, fy - 5, '#E89542');
        }

        // Ambient curling embers rising along wind currents
        if (isRadiant || isRestoring) {
          for (let s = 0; s < 4; s += 1) {
            const sparkAge = (tick + s * 6) % 24;
            const spY = fy - 5 - Math.floor(sparkAge * 0.85);
            const spX =
              fx + Math.round(Math.sin((sparkAge + s * 2) * 0.45) * 2.4 + sparkAge * wind * 0.25);
            if (isInsideDome(spX, spY)) {
              px(ctx, spX, spY, sparkAge < 11 ? '#FFFFFF' : '#F4D588');
            }
          }
        }
      } else if (!isStorm) {
        // Warm glowing banked embers
        px(ctx, fx, fy - 1, isOvergrown ? '#6E5A46' : tick % 10 < 5 ? '#F0B862' : '#966A44');
        px(ctx, fx - 1, fy - 1, '#6E4A30');
      }
    }

    // Tapped campfire ember burst
    for (const sp of sim.hearthSparks) {
      const sx = Math.round(sp.x);
      const sy = Math.round(sp.y);
      if (isInsideDome(sx, sy)) {
        px(ctx, sx, sy, sp.age < sp.maxAge * 0.45 ? '#FFFFFF' : '#F6DC8C');
      }
    }
  }

  // ==========================================================================
  // 11. TIER 2+: ARCHED GLASS GREENHOUSE
  // ==========================================================================
  if (tier >= 2) {
    const gx = 46;
    const gy = getGroundY(gx + 10);
    // Stone foundation wall
    rect(ctx, gx, gy - 4, 21, 4, '#5A4A3E');
    rect(ctx, gx + 1, gy - 4, 19, 1, '#7D6A5C');

    // Arched glass body & warm interior glow
    rect(ctx, gx + 1, gy - 12, 19, 8, 'rgba(148, 196, 218, 0.30)');
    rect(ctx, gx + 3, gy - 14, 15, 2, 'rgba(164, 210, 232, 0.34)');
    if (windowsLit) {
      const strong = indoorsCount > 0 || lanternPulse || isWinter;
      drawDitheredLightHalo(
        ctx,
        gx + 10,
        gy - 8,
        strong ? 14 : 10,
        (strong ? 0.6 : 0.38) * lightBreath,
        '255, 238, 178'
      );
      rect(
        ctx,
        gx + 2,
        gy - 11,
        17,
        7,
        strong ? 'rgba(255, 240, 180, 0.52)' : 'rgba(246, 214, 134, 0.32)'
      );
    } else {
      rect(ctx, gx + 2, gy - 11, 17, 7, 'rgba(42, 54, 52, 0.4)');
    }

    // Miniature potted plants visible inside glass panes
    rect(ctx, gx + 4, gy - 6, 2, 2, '#7EBA86');
    rect(ctx, gx + 9, gy - 7, 3, 3, '#98D49E');
    rect(ctx, gx + 15, gy - 6, 2, 2, '#7EBA86');

    // Arched iron mullion ribs & snow cap
    rect(ctx, gx, gy - 12, 1, 12, '#8EB5C8');
    rect(ctx, gx + 7, gy - 14, 1, 10, '#8EB5C8');
    rect(ctx, gx + 13, gy - 14, 1, 10, '#8EB5C8');
    rect(ctx, gx + 20, gy - 12, 1, 12, '#8EB5C8');
    rect(ctx, gx + 1, gy - 13, 19, 1, isWinter ? '#EDF5FA' : '#A9CDE0');
    rect(ctx, gx + 4, gy - 15, 13, 1, isWinter ? '#FFFFFF' : '#CDE5F2');

    if (stage >= 2 || isWeathered) {
      const v1 = isWeathered ? '#2C4631' : '#7EC088';
      const v2 = isWeathered ? '#3E5E44' : '#9FD8A6';
      rect(ctx, gx + 1, gy - 9, 2, 5, v1);
      px(ctx, gx + 2, gy - 11, v2);
      if (isWeathered) {
        rect(ctx, gx + 17, gy - 12, 2, 5, v1);
        px(ctx, gx + 16, gy - 8, v2);
      }
    }
  }

  // ==========================================================================
  // 12. TIER 1+: CRAFTED TIMBER CABIN (SHINGLES, CHIMNEY, AWNING, PANED WINDOWS)
  // ==========================================================================
  if (tier >= 1) {
    const bx = 106;
    const by = getGroundY(bx + 15);

    // Stone Hearth Chimney (back-right)
    rect(ctx, bx + 22, by - 29, 5, 13, '#615E59');
    rect(ctx, bx + 23, by - 29, 2, 13, '#7C7872');
    rect(ctx, bx + 21, by - 30, 7, 1, isWinter ? '#EDF5FA' : '#8F8B84');

    // Billowing Multi-Puff Chimney Smoke (1px -> 2px -> 3px dithered ring -> fade)
    for (const puff of sim.chimneyPuffs) {
      const px0 = Math.round(puff.x);
      const py0 = Math.round(puff.y);
      const frac = puff.age / puff.maxAge;
      const alpha = Math.max(0.14, 0.88 * (1 - frac));
      ctx.fillStyle = `rgba(244, 246, 240, ${alpha.toFixed(2)})`;
      if (frac < 0.25) {
        if (isInsideDome(px0, py0)) ctx.fillRect(px0, py0, 2, 2);
      } else if (frac < 0.58) {
        if (isInsideDome(px0 - 1, py0 - 1)) ctx.fillRect(px0 - 1, py0 - 1, 3, 2);
        if (isInsideDome(px0, py0 + 1)) ctx.fillRect(px0, py0 + 1, 2, 1);
      } else {
        // Expanded 3px dithered smoke ring before fading cleanly
        for (let dy = -2; dy <= 2; dy += 1) {
          for (let dx = -2; dx <= 2; dx += 1) {
            const d2 = dx * dx + dy * dy;
            if (d2 >= 2 && d2 <= 5 && isInsideDome(px0 + dx, py0 + dy)) {
              if (((px0 + dx + py0 + dy) & 1) === 0 || puff.isRing) {
                ctx.fillRect(px0 + dx, py0 + dy, 1, 1);
              }
            }
          }
        }
      }
    }

    // Timber-Framed Cabin Walls
    rect(ctx, bx + 2, by - 15, 28, 15, '#6B523E');
    // Dark vertical timber framing beams & horizontal sill
    rect(ctx, bx + 2, by - 15, 2, 15, '#3E2D21');
    rect(ctx, bx + 11, by - 15, 1, 15, '#4A3628');
    rect(ctx, bx + 20, by - 15, 1, 15, '#4A3628');
    rect(ctx, bx + 28, by - 15, 2, 15, '#3E2D21');
    rect(ctx, bx + 2, by - 1, 28, 1, '#3A2A1F'); // Stone/timber base sill
    // Under-eave shadow
    rect(ctx, bx + 2, by - 15, 28, 2, '#281D16');

    // Porch Awning over front entrance
    rect(ctx, bx + 11, by - 10, 10, 1, '#261A13');
    rect(ctx, bx + 12, by - 11, 8, 1, isWinter ? '#E8F2F8' : '#9E6548');

    // Pitched Shingled Roof (individual staggered pixel shingles!)
    rect(ctx, bx - 1, by - 16, 34, 2, '#2B1D16'); // Dark eave trim
    for (let row = 0; row < 8; row += 1) {
      const inset = row * 2;
      const rw = 30 - inset * 2;
      if (rw <= 2) break;
      const ry = by - 17 - row;
      const rx = bx + 1 + inset;
      const baseRoof = isWinter && row >= 4 ? '#E2EFF6' : row % 2 === 0 ? '#8C563D' : '#9E6448';
      rect(ctx, rx, ry, rw, 1, baseRoof);
      // Staggered shingle notches
      const shingleShade = isWinter && row >= 4 ? '#C4D9E6' : '#6A3E2A';
      for (let sx = rx + (row % 2 === 0 ? 1 : 3); sx < rx + rw - 1; sx += 4) {
        px(ctx, sx, ry, shingleShade);
      }
    }
    rect(ctx, bx + 13, by - 25, 6, 1, isWinter ? '#FFFFFF' : '#BA7E60');
    if (isWinter) {
      rect(ctx, bx + 1, by - 17, 30, 1, '#EEF6FA');
    }

    // Ruins roof damage notches (reversible!)
    if (isRuins) {
      rect(ctx, bx + 8, by - 22, 2, 2, '#1B2328');
      rect(ctx, bx + 19, by - 19, 3, 2, '#1B2328');
    }

    // Mental Level 2: Domed Observatory Roof Window
    if (sig.mental >= 2) {
      rect(ctx, bx + 11, by - 27, 10, 3, '#8AB0C4');
      rect(ctx, bx + 13, by - 28, 6, 1, '#DCF0FA');
      px(ctx, bx + 14, by - 27, '#FFFFFF');
    }

    // Mental Level 1+: Warm Glowing Study Bay on left wall
    if (sig.mental >= 1) {
      rect(ctx, bx - 3, by - 10, 5, 8, '#4E3B2D');
      rect(ctx, bx - 4, by - 11, 7, 1, '#2D1E17');
      rect(ctx, bx - 2, by - 9, 3, 5, windowsLit ? '#FFF6CC' : '#26211C');
      if (windowsLit) px(ctx, bx - 1, by - 8, '#FFFFFF');
    }

    // Recessed Timber Door with brass knob
    rect(ctx, bx + 13, by - 9, 6, 9, '#32241A');
    rect(ctx, bx + 14, by - 8, 4, 8, '#453224');
    px(ctx, bx + 17, by - 5, '#FAF0C8');

    // Glowing Paned Cabin Windows + Breathing Dithered Light Pools
    const activeHearth =
      hearthActive && (indoorsCount > 0 || isResting || isRainy || lanternPulse || isWinter || isAutumn || isRestoring);
    if (windowsLit) {
      const winR = activeHearth || isWinter ? 12 : 8;
      const winIntensity = (activeHearth || isWinter ? 0.72 : 0.44) * lightBreath;
      drawDitheredLightHalo(ctx, bx + 7, by - 8, winR, winIntensity, '255, 238, 178');
      drawDitheredLightHalo(ctx, bx + 25, by - 8, winR, winIntensity, '255, 238, 178');

      // Left paned window
      rect(ctx, bx + 4, by - 11, 6, 6, '#36271C');
      rect(ctx, bx + 5, by - 10, 4, 4, activeHearth || isWinter ? '#FFF7CE' : '#F6D684');
      px(ctx, bx + 6, by - 9, '#FFFFFF');
      px(ctx, bx + 7, by - 10, '#6A4E3A'); // Mullion bar
      // Right paned window
      rect(ctx, bx + 22, by - 11, 6, 6, '#36271C');
      rect(ctx, bx + 23, by - 10, 4, 4, activeHearth || isWinter ? '#FFF7CE' : '#F6D684');
      px(ctx, bx + 24, by - 9, '#FFFFFF');
      px(ctx, bx + 25, by - 10, '#6A4E3A');
    } else {
      // Closed dark shutters in weathered/ruins
      rect(ctx, bx + 4, by - 11, 6, 6, '#231E1A');
      rect(ctx, bx + 6, by - 10, 2, 4, '#38302A');
      rect(ctx, bx + 22, by - 11, 6, 6, '#231E1A');
      rect(ctx, bx + 24, by - 10, 2, 4, '#38302A');
    }

    // Creeping Jagged Pixel Vines (Stage 2+ ivy or heavy dangling vines in Weathered/Ruins)
    if (stage >= 2 || isWeathered) {
      const iv1 = isWeathered ? '#2B4630' : '#76B280';
      const iv2 = isWeathered ? '#3D5F43' : '#98CF9F';
      rect(ctx, bx + 27, by - 14, 2, 10, iv1);
      px(ctx, bx + 28, by - 11, iv2);
      px(ctx, bx + 26, by - 6, iv2);
      if (isWeathered) {
        // Dangling vines hanging visibly from roof eaves!
        rect(ctx, bx + 1, by - 15, 2, 7, iv1);
        px(ctx, bx + 2, by - 9, iv2);
        px(ctx, bx + 1, by - 7, iv1);
        rect(ctx, bx + 10, by - 15, 1, 5, iv1);
        px(ctx, bx + 11, by - 11, iv2);
        rect(ctx, bx + 21, by - 15, 2, 6, iv1);
        px(ctx, bx + 22, by - 10, iv2);
      }
    }

    // Physical Level 1+: Stacked Firewood Rack beside cabin
    if (sig.physical >= 1) {
      const fwx = bx + 31;
      const fwy = getGroundY(fwx + 2);
      rect(ctx, fwx, fwy - 5, 6, 5, '#4A3425');
      px(ctx, fwx + 1, fwy - 4, '#DFCFAF');
      px(ctx, fwx + 3, fwy - 4, '#EFE3C8');
      px(ctx, fwx + 2, fwy - 2, '#DFCFAF');
      px(ctx, fwx + 4, fwy - 2, '#EFE3C8');
    }
  }

  // Ruins Lone Perched Silhouetted Crow/Owl (turns head & blinks on roofline!)
  if (isRuins) {
    const ox = tier >= 1 ? 110 : 75;
    const oy = tier >= 1 ? getGroundY(121) - 18 : getGroundY(76) - 14;
    const cycle = tick % 48;
    const pose: 'look' | 'blink' | 'turn' = cycle >= 44 ? 'blink' : cycle >= 28 && cycle < 38 ? 'turn' : 'look';
    drawRuinsBirdSprite(ctx, pose, ox, oy);
  }

  // Physical Level 2: Timber Outpost / Workshop Frame
  if (sig.physical >= 2) {
    const ox = 186;
    const oy = getGroundY(ox + 5);
    rect(ctx, ox, oy - 11, 2, 11, '#5A4332');
    rect(ctx, ox + 9, oy - 11, 2, 11, '#5A4332');
    rect(ctx, ox - 1, oy - 13, 13, 2, '#302018');
    rect(ctx, ox, oy - 14, 11, 1, isWinter ? '#EDF5FA' : '#9A6449');
    rect(ctx, ox + 2, oy - 3, 7, 3, '#7A5D46');
    if (windowsLit) {
      px(ctx, ox + 5, oy - 9, isRadiant || lanternPulse ? '#FFFFFF' : '#F7DF94');
    }
  }

  // ==========================================================================
  // 13. TIER 3+: ARCHED STONE BRIDGE & SPINNING 4-BLADE STONE WINDMILL
  // ==========================================================================
  if (tier >= 3) {
    const brY = getGroundY(LANDMARKS.pondCenterX);
    // Masonry bridge piers & arched span
    rect(ctx, 145, brY - 2, 5, 4, '#7E7A72');
    rect(ctx, 165, brY - 2, 5, 4, '#7E7A72');
    rect(ctx, 148, brY - 4, 19, 2, '#9E9990');
    rect(ctx, 151, brY - 5, 13, 2, '#B2ADA4');
    // Bridge top parapet handrail
    rect(ctx, 149, brY - 6, 17, 1, isWinter ? '#EDF5FA' : '#CAC5BA');
    // Dark stone arch underside cutout
    rect(ctx, 152, brY - 2, 11, 2, '#2B404C');

    if (isRuins) {
      px(ctx, 155, brY - 6, '#2D3A3E');
      rect(ctx, 158, brY - 5, 2, 2, '#4A684F');
    }

    // Bridge lanterns (pendulum sway!)
    if (stage >= 3 || evergreenRank >= 1) {
      for (let i = 0; i < 2; i += 1) {
        const lx = i === 0 ? 148 : 166;
        rect(ctx, lx, brY - 10, 1, 5, '#3B3632');
        const pSway = Math.round(Math.sin(t * 2.8 + i) * Math.min(1, 0.35 + Math.abs(wind) * 0.6));
        if (windowsLit) {
          drawDitheredLightHalo(ctx, lx + pSway, brY - 10, 7, 0.55 * lightBreath, '255, 244, 194');
          px(ctx, lx + pSway, brY - 10, '#FFFFFF');
        }
      }
    }

    // Evergreen Rank 1+: Hanging Festival Lanterns draped across bridge
    if (tier >= 5 && evergreenRank >= 1) {
      const festoon: ReadonlyArray<[number, number]> = [
        [141, brY - 10],
        [146, brY - 9],
        [152, brY - 8],
        [157, brY - 7],
        [162, brY - 8],
        [168, brY - 9],
        [173, brY - 10],
      ];
      for (let i = 0; i < festoon.length; i += 1) {
        const [fx, fy] = festoon[i];
        px(ctx, fx, fy - 1, '#2D302E');
        if (windowsLit) {
          const glow = (tick + i * 3) % 10 < 6 || lanternPulse;
          px(ctx, fx, fy, glow ? '#FFFFFF' : '#F6DA88');
        }
      }
    }

    // Tapered Stone Windmill Tower
    const mx = 173;
    const my = getGroundY(mx + 7);
    rect(ctx, mx + 1, my - 18, 13, 18, '#65645D');
    rect(ctx, mx + 2, my - 18, 3, 18, '#7F7D75');
    rect(ctx, mx + 11, my - 18, 3, 18, '#464540');
    rect(ctx, mx + 2, my - 24, 11, 6, '#75736B');
    // Conical roof cap
    rect(ctx, mx + 1, my - 26, 13, 2, '#302018');
    rect(ctx, mx + 3, my - 28, 9, 2, '#8F5A41');
    rect(ctx, mx + 5, my - 30, 5, 2, isWinter ? '#EDF5FA' : '#A86E52');
    // Warm arched windmill window
    rect(ctx, mx + 5, my - 9, 5, 5, windowsLit ? '#F6D684' : '#24221E');
    if (windowsLit) {
      drawDitheredLightHalo(ctx, mx + 7, my - 7, 8, 0.42 * lightBreath, '255, 236, 174');
      px(ctx, mx + 7, my - 7, '#FFFFFF');
    }

    if (isWeathered) {
      rect(ctx, mx + 2, my - 7, 2, 5, '#345039');
      px(ctx, mx + 3, my - 12, '#46664B');
    }

    // Smooth Rotating 4-Blade Lattice Windmill Sails (speed driven by live windStrength!)
    const hubX = mx + 7;
    const hubY = my - 21;
    const angle = sim.windmillAngle;
    for (let blade = 0; blade < 4; blade += 1) {
      const a = angle + (blade * Math.PI) / 2;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      for (let r = 1; r <= 14; r += 1) {
        const sx = Math.round(hubX + cos * r);
        const sy = Math.round(hubY + sin * r);
        if (isInsideDome(sx, sy)) {
          px(ctx, sx, sy, r > 4 ? '#EFEAE0' : '#584231');
          if (r >= 5 && r <= 13) {
            const ox1 = Math.round(sx - sin * 1.4);
            const oy1 = Math.round(sy + cos * 1.4);
            const ox2 = Math.round(sx - sin * 2.4);
            const oy2 = Math.round(sy + cos * 2.4);
            if (isInsideDome(ox1, oy1)) px(ctx, ox1, oy1, '#D4CCBC');
            if (r % 2 === 1 && isInsideDome(ox2, oy2)) px(ctx, ox2, oy2, '#B6AE9E');
          }
        }
      }
    }
    rect(ctx, hubX - 1, hubY - 1, 3, 3, '#2B1F17');
    px(ctx, hubX, hubY, '#D9CBB2');
  }

  // Tier 5: Band-4 Twinkling String Lights across the camp
  if (tier >= 5 && windowsLit) {
    const points: ReadonlyArray<[number, number]> = [
      [102, 71],
      [109, 75],
      [117, 77],
      [125, 76],
      [134, 75],
      [144, 77],
      [154, 79],
      [164, 77],
      [172, 73],
    ];
    for (let i = 0; i < points.length; i += 1) {
      const [lx, ly] = points[i];
      const bright = (tick + i * 2) % 10 < 5 || lanternPulse;
      px(ctx, lx, ly - 1, 'rgba(34, 38, 36, 0.7)');
      px(ctx, lx, ly, bright ? '#FFFFFF' : '#F4CF78');
    }
  }

  // ==========================================================================
  // 14. SWAYING MIDGROUND GRASS BLADES & WILDFLOWERS (WIND WAVE)
  // ==========================================================================
  const drawGrassPass = (foregroundOnly: boolean) => {
    for (let i = 0; i < GRASS_BLADES.length; i += 1) {
      const b = GRASS_BLADES[i];
      if (b.foreground !== foregroundOnly) continue;
      if (stage === 0 && i % 2 === 1 && !isOvergrown) continue;
      const baseY = getGroundY(b.x);
      const tipBend = getLocalWindOffset(b.x, b.phase);
      const totalH = isOvergrown && !isRestoring ? b.height + 1 : b.height;

      for (let seg = 1; seg <= totalH; seg += 1) {
        const bend = seg >= totalH ? tipBend : seg >= totalH - 1 ? Math.trunc(tipBend * 0.5) : 0;
        const bx = b.x + bend;
        const by = baseY - seg;
        if (!isInsideDome(bx, by)) continue;
        const col = seg === 1 ? mossMidColor : mossTopColor;
        px(ctx, bx, by, col);
      }

      // Seasonal blossom or thriving wildflower tip
      if (b.hasFlower && !isWinter && !isWeathered) {
        const fx = b.x + tipBend;
        const fy = baseY - totalH - 1;
        if (isInsideDome(fx, fy)) {
          if (isSpring) {
            px(ctx, fx, fy, i % 2 === 0 ? '#FFFFFF' : '#FFF4C8');
          } else if (isThriving || stage >= 3 || bloomsActive) {
            px(ctx, fx, fy, i % 2 === 0 ? '#FAF2D2' : '#B2E4B2');
          }
        }
      }
    }
  };

  drawGrassPass(false);

  // ==========================================================================
  // 15. AUTONOMOUS LIVING RESIDENTS, WILDLIFE & NAMED COMPANION HERO
  // ==========================================================================
  const carryLanterns = isRadiant || daylight === 'night' || isWinter || isRestoring;
  for (const v of sim.villagers) {
    drawVillager(ctx, v, tick, wind, carryLanterns);
  }
  for (const a of sim.animals) {
    drawAnimal(ctx, a, tick);
  }
  drawCompanion(ctx, sim.companion, tick, isToughDay);

  // Foreground swaying grass blades overlapping feet subtly for depth
  drawGrassPass(true);

  // Fluttering Band-4 Butterflies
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
      const flap = (tick + i * 2) % 6 < 3;
      px(ctx, bx, by, '#121614');
      px(ctx, bx - 1, by - (flap ? 1 : 0), '#FFFFFF');
      px(ctx, bx + 1, by - (flap ? 1 : 0), '#FFFFFF');
      if (flap) {
        px(ctx, bx - 2, by - 1, '#F7DF94');
        px(ctx, bx + 2, by - 1, '#F7DF94');
      }
    }
  }

  // Active Restoration Sparkles & Sweeping Dust Bursts (Band 4!)
  for (const rs of sim.repairSparks) {
    const rx = Math.round(rs.x);
    const ry = Math.round(rs.y);
    if (!isInsideDome(rx, ry)) continue;
    px(ctx, rx, ry, rs.age < rs.maxAge * 0.5 ? '#FFFFFF' : '#F6E2A0');
    if (rs.age < rs.maxAge * 0.35 && isInsideDome(rx + 1, ry)) {
      px(ctx, rx + 1, ry, '#FFFCEB');
    }
  }

  // Celebratory Check-In Pulse Light Particles
  for (const cs of sim.checkInSparks) {
    const sx = Math.round(cs.x);
    const sy = Math.round(cs.y);
    if (!isInsideDome(sx, sy)) continue;
    const fresh = cs.age < cs.maxAge * 0.45;
    px(ctx, sx, sy, fresh ? '#FFFFFF' : '#F8E39A');
    if (fresh && isInsideDome(sx, sy - 1)) px(ctx, sx, sy - 1, '#FFFCEB');
    if (fresh && isInsideDome(sx - 1, sy)) px(ctx, sx - 1, sy, 'rgba(255, 252, 230, 0.55)');
  }

  // Cozy Resting Wisps
  for (const w of sim.restingWisps) {
    const lift = Math.floor(w.age * 6.5);
    const wx = Math.round(w.x + Math.sin(w.age * 3) * 2.2);
    const wy = Math.round(w.y - lift);
    if (!isInsideDome(wx, wy)) continue;
    const alpha = Math.max(0.25, 1 - w.age / w.maxAge);
    ctx.fillStyle = `rgba(255, 250, 232, ${alpha.toFixed(2)})`;
    if (w.kind === 'zzz') {
      ctx.fillRect(wx, wy, 3, 1);
      ctx.fillRect(wx + 1, wy + 1, 1, 1);
      ctx.fillRect(wx, wy + 2, 3, 1);
    } else {
      ctx.fillRect(wx, wy, 1, 2);
      ctx.fillRect(wx + 1, wy - 1, 1, 2);
    }
  }

  // ==========================================================================
  // 16. ROLLING GROUND MIST BANKS & 3-LAYER WEATHER VFX
  // ==========================================================================
  if (blend.mistAlpha > 0.08) {
    const mistDrift = Math.round(t * 4.5);
    for (const bandY of [82, 89, 95, 100]) {
      const baseAlpha = bandY >= 95 ? 0.26 : 0.15;
      const alpha = Math.min(0.36, baseAlpha * blend.mistAlpha);
      ctx.fillStyle = `rgba(220, 232, 228, ${alpha.toFixed(3)})`;
      const hw = getDomeHalfWidthAtY(bandY);
      if (hw <= 0) continue;
      for (let x = DOME_CX - hw + 2; x <= DOME_CX + hw - 2; x += 1) {
        const dash = ((x + mistDrift + bandY * 2) % 22) < 13;
        if (dash && ((x + bandY) & 1) === 0) {
          ctx.fillRect(x, bandY, 1, 1);
        }
      }
    }
  }

  // 3-Layer Depth Rain / Storm Streaks
  if (isRainy) {
    const count = Math.max(8, Math.round(RAINDROPS.length * blend.rainIntensity));
    const speedMult = 0.8 + blend.rainIntensity * 0.65;
    const windShift = 8 + blend.rainIntensity * 16 + wind * 8;
    for (let i = 0; i < count; i += 1) {
      const d = RAINDROPS[i];
      const dy = 15 + ((d.y - 15 + t * d.speed * speedMult) % 88);
      const dx = 34 + (((d.x - 34 - t * windShift) % 172) + 172) % 172;
      const layerAlpha =
        d.layer === 0
          ? 0.24 * blend.rainIntensity
          : d.layer === 1
            ? 0.52 * blend.rainIntensity
            : Math.min(0.92, 0.5 + blend.rainIntensity * 0.45);
      const dropColor = `rgba(236, 247, 255, ${layerAlpha.toFixed(2)})`;
      const slant = d.layer === 2 ? 0.42 : 0.3;
      for (let seg = 0; seg < d.len; seg += 1) {
        const rx = Math.round(dx - seg * slant);
        const ry = Math.round(dy + seg);
        if (isInsideDome(rx, ry) && ry < getGroundY(rx)) {
          px(ctx, rx, ry, dropColor);
        }
      }
    }
  }

  // 3-Layer Depth Winter Snow Flurries
  if (isWinter && !isRainy) {
    for (let i = 0; i < SNOWFLAKES.length; i += 1) {
      const s = SNOWFLAKES[i];
      const sy = 15 + ((s.y - 15 + t * s.speedY) % 86);
      const sx =
        36 +
        (((s.x - 36 + Math.sin(t * 1.4 + s.phase) * s.ampX + t * wind * (s.layer + 1) * 1.5) %
          168) +
          168) %
          168;
      const rx = Math.round(sx);
      const ry = Math.round(sy);
      if (isInsideDome(rx, ry) && ry < getGroundY(rx)) {
        if (s.layer === 0) {
          px(ctx, rx, ry, 'rgba(218, 232, 240, 0.5)');
        } else if (s.layer === 1) {
          px(ctx, rx, ry, '#DCEBF4');
        } else {
          px(ctx, rx, ry, '#FFFFFF');
          if (i % 4 === 0 && isInsideDome(rx + 1, ry)) px(ctx, rx + 1, ry, '#E6F2FA');
        }
      }
    }
  } else if (isAutumn && !isStorm) {
    // Tumbling 2-frame flipping Autumn leaves drifting diagonally down
    for (let i = 0; i < 20; i += 1) {
      const s = SNOWFLAKES[i];
      const sy = 18 + ((s.y - 15 + t * (s.speedY * 0.85)) % 82);
      const sx =
        36 +
        (((s.x - 36 + Math.sin(t * 1.9 + s.phase) * (s.ampX + 2.0) + t * wind * 4.5) % 168) +
          168) %
          168;
      const rx = Math.round(sx);
      const ry = Math.round(sy);
      if (isInsideDome(rx, ry) && ry < getGroundY(rx)) {
        const flip = (tick + i * 3) % 8 < 4;
        const c1 = i % 2 === 0 ? '#E8B268' : '#D68952';
        px(ctx, rx, ry, c1);
        if (flip && isInsideDome(rx + 1, ry)) {
          px(ctx, rx + 1, ry, '#F7DBA4');
        } else if (!flip && isInsideDome(rx, ry + 1)) {
          px(ctx, rx, ry + 1, '#C47744');
        }
      }
    }
  }

  // Shaken/Wind-Shed Foliage (Leaves / Petals / Snow Puffs tumbling & resting briefly on moss)
  for (const lf of sim.shedFoliage) {
    const lx = Math.round(lf.x);
    const ly = Math.round(lf.y);
    if (!isInsideDome(lx, ly)) continue;
    const flip = (tick + Math.floor(lf.phase * 10)) % 6 < 3;
    const fade = Math.min(1, (lf.maxAge - lf.age) * 1.4);
    if (lf.kind === 'snow') {
      ctx.fillStyle = `rgba(242, 248, 255, ${fade.toFixed(2)})`;
      ctx.fillRect(lx, ly, flip ? 2 : 1, 1);
    } else if (lf.kind === 'petal') {
      ctx.fillStyle = `rgba(255, 250, 232, ${fade.toFixed(2)})`;
      ctx.fillRect(lx, ly, flip ? 2 : 1, 1);
    } else {
      ctx.fillStyle = `rgba(232, 170, 96, ${fade.toFixed(2)})`;
      ctx.fillRect(lx, ly, 1, 1);
      if (flip && isInsideDome(lx + 1, ly)) {
        ctx.fillStyle = `rgba(248, 218, 152, ${fade.toFixed(2)})`;
        ctx.fillRect(lx + 1, ly, 1, 1);
      }
    }
  }

  // Ground & Footstep Rain Splashes
  for (const sp of sim.splashes) {
    const frame2 = sp.age > sp.maxAge * 0.5;
    if (sp.isFootstep) {
      if (!frame2) {
        px(ctx, sp.x - 1, sp.y - 2, '#FFFFFF');
        px(ctx, sp.x + 1, sp.y - 3, '#E8F7FF');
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

  // Radiant Twilight Fireflies (out-of-sync blink cycles + 3x3 dithered glow halos)
  if (blend.fireflyActivity > 0.1) {
    const attract = sim.fireflyAttract;
    const pullStrength = attract
      ? Math.sin((attract.timer / attract.maxTimer) * Math.PI) * 0.65
      : 0;
    const count = Math.max(2, Math.round(FIREFLIES.length * blend.fireflyActivity));
    for (let i = 0; i < count; i += 1) {
      const f = FIREFLIES[i];
      let fx = f.baseX + Math.sin(t * 1.3 + f.phase) * f.ampX;
      let fy = f.baseY + Math.cos(t * 1.6 + f.phase) * f.ampY - ((t * 1.4 + f.phase) % 7);
      if (attract && pullStrength > 0) {
        fx += (attract.x - fx) * pullStrength;
        fy += (attract.y - fy) * pullStrength;
      }
      const rx = Math.round(fx);
      const ry = Math.round(fy);
      if (!isInsideDome(rx, ry)) continue;
      const pulse = Math.sin(t * f.blinkRate + f.phase * 1.7);
      if (pulse > -0.25 || attract) {
        const haloA = (0.34 * blend.fireflyActivity * Math.max(0.4, (pulse + 1) * 0.5)).toFixed(2);
        ctx.fillStyle = `rgba(250, 232, 164, ${haloA})`;
        // 3x3 cross-dithered glow halo
        ctx.fillRect(rx - 1, ry, 3, 1);
        ctx.fillRect(rx, ry - 1, 1, 3);
        px(ctx, rx, ry, pulse > 0.35 || attract ? '#FFFFFF' : '#FAE196');
      }
    }
  }

  // Tap-to-Interact Expanding Pixel Ripples
  for (const eff of sim.tapEffects) {
    const p = eff.age / eff.maxAge;
    const rad = Math.max(1, Math.round(p * 9));
    const alpha = Math.max(0.15, 1 - p);
    ctx.fillStyle = `rgba(255, 252, 235, ${alpha.toFixed(2)})`;
    const pts: ReadonlyArray<[number, number]> = [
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

  // ==========================================================================
  // 17. CREEPING RUINS GLASS-EDGE VINES + INNER GLASS CONDENSATION DROPLETS
  // ==========================================================================
  if (isWeathered && !isRestoring) {
    // Jagged dark pixel vines climbing inside left & right glass edges
    const vineMaxY = isRuins ? 56 : 74;
    for (let y = DOME_BASE_Y - 2; y >= vineMaxY; y -= 2) {
      const hw = getDomeHalfWidthAtY(y);
      if (hw < 12) continue;
      const lx = DOME_CX - hw + 1 + ((y >> 1) % 3);
      const rx = DOME_CX + hw - 2 - (((y >> 1) + 1) % 3);
      px(ctx, lx, y, '#2B442F');
      px(ctx, lx + 1, y - 1, '#3D5D42');
      if (isRuins || y > 82) {
        px(ctx, rx, y, '#2B442F');
        px(ctx, rx - 1, y - 1, '#3D5D42');
      }
    }
  }

  // 2-4 Translucent Condensation / Rain Droplets slowly trickling down inner glass dome wall!
  for (const drop of sim.glassDrops) {
    if (!drop.active) continue;
    const dy = Math.round(drop.y);
    const hw = getDomeHalfWidthAtY(dy);
    if (hw < 10) continue;
    const dx = drop.side === -1 ? DOME_CX - hw + 4 : DOME_CX + hw - 5;
    // Faint vertical wet trail behind droplet
    for (let tr = 1; tr <= 4; tr += 1) {
      const ty = dy - tr;
      const thw = getDomeHalfWidthAtY(ty);
      if (thw >= 10) {
        const tx = drop.side === -1 ? DOME_CX - thw + 4 : DOME_CX + thw - 5;
        px(ctx, tx, ty, 'rgba(220, 238, 248, 0.18)');
      }
    }
    // Translucent glass bead + bright Band-4 top specular glint
    px(ctx, dx, dy, 'rgba(180, 214, 232, 0.55)');
    px(ctx, dx, dy + 1, 'rgba(244, 250, 255, 0.85)');
  }

  // ==========================================================================
  // 18. LAYERED GLASS CLOCHE DOME, INNER VIGNETTE, SPECULAR STREAKS & FINIAL
  // ==========================================================================

  // Crafted Cork & Brass Knob Finial at crown (y = 3..13)
  rect(ctx, DOME_CX - 10, 11, 20, 2, '#4A3828'); // Base collar
  rect(ctx, DOME_CX - 9, 10, 18, 1, '#B89B6E'); // Brass ring gleam
  rect(ctx, DOME_CX - 8, 5, 16, 5, '#7D6046'); // Cork body
  rect(ctx, DOME_CX - 7, 4, 14, 1, '#A68769'); // Cork top bevel
  rect(ctx, DOME_CX - 5, 3, 10, 1, '#C4A685'); // Top highlight
  rect(ctx, DOME_CX - 6, 6, 3, 3, '#96775A'); // Left cork light catch
  rect(ctx, DOME_CX + 4, 6, 3, 3, '#5C4532'); // Right cork shadow

  // Glass Dome Rim + Subtle Interior Curved Rim Vignette
  for (let y = 13; y <= DOME_BASE_Y; y += 1) {
    const hw = getDomeHalfWidthAtY(y);
    if (hw < 0) continue;
    const leftX = DOME_CX - hw;
    const rightX = DOME_CX + hw;

    // Subtle dark interior rim vignette (2px inset)
    if (hw > 6) {
      px(ctx, leftX + 2, y, 'rgba(10, 14, 14, 0.22)');
      px(ctx, rightX - 2, y, 'rgba(10, 14, 14, 0.26)');
    }
    // Crisp layered glass wall thickness
    px(ctx, leftX, y, 'rgba(198, 218, 226, 0.72)');
    px(ctx, leftX + 1, y, 'rgba(248, 246, 240, 0.22)');
    px(ctx, rightX, y, 'rgba(196, 216, 224, 0.56)');
    px(ctx, rightX - 1, y, 'rgba(242, 244, 240, 0.12)');
    if (y <= 15) {
      rect(ctx, leftX, y, hw * 2 + 1, 1, 'rgba(198, 218, 226, 0.58)');
    }
  }

  // Curved Specular Reflection Streaks along Left & Right Glass Walls
  for (let y = 22; y <= 76; y += 1) {
    const hw = getDomeHalfWidthAtY(y);
    if (hw < 14) continue;
    const sx = DOME_CX - hw + 6;
    if (y >= 24 && y <= 34) {
      px(ctx, sx + 1, y, 'rgba(250, 248, 242, 0.66)');
      px(ctx, sx + 2, y, 'rgba(250, 248, 242, 0.30)');
    } else if (y >= 40 && y <= 66) {
      px(ctx, sx, y, 'rgba(250, 248, 242, 0.44)');
      px(ctx, sx + 1, y, 'rgba(250, 248, 242, 0.18)');
    } else if (y >= 70 && y <= 75) {
      px(ctx, sx, y, 'rgba(250, 248, 242, 0.22)');
    }
  }
  for (let y = 32; y <= 84; y += 1) {
    const hw = getDomeHalfWidthAtY(y);
    if (hw < 14) continue;
    if ((y >= 34 && y <= 50) || (y >= 56 && y <= 80 && y % 2 === 0)) {
      px(ctx, DOME_CX + hw - 5, y, 'rgba(245, 244, 238, 0.22)');
    }
  }

  // Crafted Cloche Base Collar seated cleanly on the beveled dark timber shelf
  rect(ctx, DOME_CX - DOME_RX - 2, DOME_BASE_Y, (DOME_RX + 2) * 2 + 1, 1, '#9E8268');
  rect(ctx, DOME_CX - DOME_RX - 3, DOME_BASE_Y + 1, (DOME_RX + 3) * 2 + 1, 2, '#6E5540');
  rect(ctx, DOME_CX - DOME_RX - 5, DOME_BASE_Y + 3, (DOME_RX + 5) * 2 + 1, 2, '#4A3729');
}

// ============================================================================
// REACT COMPONENT & ZERO-BATTERY-DRAIN VISIBILITY-PAUSED LOOP
// ============================================================================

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
  compactPreview = false,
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
      sim.triggerCheckInPulse(checkInPulse.pillar, checkInPulse.slot);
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
    let isIntersecting = true;
    let isDocVisible = typeof document === 'undefined' ? true : !document.hidden;

    const stopLoop = () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const frame = (now: number) => {
      if (!isIntersecting || !isDocVisible) {
        rafId = 0;
        return;
      }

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

    const startLoop = () => {
      if (rafId !== 0 || !isIntersecting || !isDocVisible) return;
      lastNow = performance.now();
      drawAccum = 0;
      rafId = window.requestAnimationFrame(frame);
    };

    const handleVisibility = () => {
      isDocVisible = !document.hidden;
      if (isDocVisible && isIntersecting) {
        startLoop();
      } else {
        stopLoop();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          isIntersecting = entry ? entry.isIntersecting : true;
          if (isIntersecting && isDocVisible) {
            startLoop();
          } else {
            stopLoop();
          }
        },
        { threshold: 0.01 }
      );
      observer.observe(canvas);
    }

    startLoop();

    return () => {
      stopLoop();
      document.removeEventListener('visibilitychange', handleVisibility);
      observer?.disconnect();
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
      className="relative overflow-hidden rounded-3xl border border-white/[0.06] bg-[#161B18]"
    >
      {/* Tiny corner Camp Keepsake Album button */}
      {onOpenKeepsakes && !compactPreview && (
        <button
          type="button"
          onClick={onOpenKeepsakes}
          aria-label={`Open Camp Keepsake Album (${keepsakeCount} collected)`}
          title="Camp Keepsake Album"
          data-testid="open-keepsakes-btn"
          className={`absolute top-3 right-3 z-10 inline-flex h-8 items-center gap-1.5 rounded-full px-3 font-mono text-[11px] font-semibold transition-colors touch-manipulation ${
            unviewedTodayKeepsake
              ? 'bg-[#EFECE4] text-[#111412]'
              : 'bg-[#0E1110]/75 text-[#EFECE4] backdrop-blur-xs hover:bg-[#0E1110]'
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
        className="block w-full aspect-[240/156] pixel-canvas cursor-pointer select-none touch-manipulation"
      />

      {/* Unified Camp Dispatch & Tier Progress Strip — quiet top hairline, zero nested box */}
      <div className="border-t border-white/[0.06] bg-[#161B18] px-4 py-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p
            data-testid="terrarium-camp-heading"
            className="text-[13px] font-semibold tracking-tight text-[#EFECE4] truncate"
          >
            {campName ? `${campName} · ` : ''}Tier {growth.tier} ·{' '}
            {evergreenLabel ?? growth.tierName}
          </p>
          <span className="font-mono text-[11px] tabular-nums text-neutral-400 whitespace-nowrap shrink-0">
            {growth.isMaxTier && growth.nextEvergreenPoints
              ? `${growth.totalPoints} / ${growth.nextEvergreenPoints} pts`
              : `${growth.totalPoints} / ${growth.nextTierPoints ?? growth.totalPoints} pts`}
          </span>
        </div>

        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]"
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

        <div className="flex items-start gap-2">
          <span className="mt-0.5 shrink-0">
            <WeatherGlyph weather={weather} season={evolution.season} />
          </span>
          <p
            className="text-xs leading-relaxed text-neutral-300 line-clamp-2"
            data-testid="terrarium-caption"
          >
            {dispatchLine}
          </p>
        </div>

        {/* Single subtle high-contrast pill when a new daily keepsake was found today (clears once viewed) */}
        {unviewedTodayKeepsake && onViewTodayKeepsake && !compactPreview && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => onViewTodayKeepsake(unviewedTodayKeepsake)}
              data-testid="today-keepsake-pill"
              className="w-full inline-flex min-h-[38px] items-center justify-between gap-2 rounded-2xl bg-[#EFECE4] px-3.5 py-1.5 text-xs font-semibold text-[#111412] hover:bg-white active:scale-[0.99] transition-all touch-manipulation"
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

        {!compactPreview && (
          <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2">
            <span
              className="font-mono text-[10.5px] tracking-wide text-neutral-400 tabular-nums truncate"
              data-testid="terrarium-population"
            >
              {residentLabel} · {formatSeasonLabel(evolution.season)}
              {decayBadge ? ` · ${decayBadge}` : ` · ${evolution.botanicalLabel}`}
            </span>
            <span className="text-[11px] text-neutral-500 whitespace-nowrap shrink-0">
              Tap {companion.name}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
