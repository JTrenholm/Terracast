/**
 * Handcrafted multi-frame pixel-art sprite bitmap system for Terracast.
 *
 * Design rules:
 * - Zero per-frame allocation: every sprite matrix + palette combination is
 *   compiled once into compact horizontal color-merged pixel runs.
 * - 100% Monochrome / B&W legibility: every sprite uses solid Band-1 dark
 *   outlines (#121614) and Band-4 bright accents (#FFFFFF / #FFFCEB / #EFECE4)
 *   with ZERO dithering on character silhouettes.
 */

import type { CompanionSpecies } from '../types/models';
import type { EmoteKind, VillagerRole } from './terrariumSim';

export interface SpriteRun {
  x: number;
  y: number;
  w: number;
  color: string;
}

export interface CompiledSprite {
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
  runs: SpriteRun[];
}

export interface SpriteSpec {
  rows: readonly string[];
  anchorX: number;
  anchorY: number;
}

type PaletteMap = Record<string, string>;

const compiledCache = new Map<string, CompiledSprite>();

function compileSprite(
  spec: SpriteSpec,
  palette: PaletteMap,
  flipX: boolean
): CompiledSprite {
  const h = spec.rows.length;
  const w = h > 0 ? spec.rows[0].length : 0;
  const runs: SpriteRun[] = [];

  for (let y = 0; y < h; y += 1) {
    const row = spec.rows[y];
    let runStart = -1;
    let runColor = '';

    for (let x = 0; x < w; x += 1) {
      const srcX = flipX ? w - 1 - x : x;
      const ch = row[srcX];
      const color = ch === '.' || ch === ' ' ? '' : palette[ch] ?? '';

      if (color !== runColor) {
        if (runColor && runStart >= 0) {
          runs.push({ x: runStart, y, w: x - runStart, color: runColor });
        }
        runStart = color ? x : -1;
        runColor = color;
      }
    }
    if (runColor && runStart >= 0) {
      runs.push({ x: runStart, y, w: w - runStart, color: runColor });
    }
  }

  return {
    w,
    h,
    anchorX: flipX ? w - 1 - spec.anchorX : spec.anchorX,
    anchorY: spec.anchorY,
    runs,
  };
}

function getCompiled(
  cacheKey: string,
  spec: SpriteSpec,
  palette: PaletteMap,
  flipX: boolean
): CompiledSprite {
  const fullKey = `${cacheKey}|${flipX ? 'L' : 'R'}`;
  const existing = compiledCache.get(fullKey);
  if (existing) return existing;
  const compiled = compileSprite(spec, palette, flipX);
  compiledCache.set(fullKey, compiled);
  return compiled;
}

export function blitSprite(
  ctx: CanvasRenderingContext2D,
  sprite: CompiledSprite,
  worldX: number,
  worldY: number
): void {
  const ox = Math.round(worldX) - sprite.anchorX;
  const oy = Math.round(worldY) - sprite.anchorY;
  const runs = sprite.runs;
  let lastColor = '';
  for (let i = 0; i < runs.length; i += 1) {
    const r = runs[i];
    if (r.color !== lastColor) {
      ctx.fillStyle = r.color;
      lastColor = r.color;
    }
    ctx.fillRect(ox + r.x, oy + r.y, r.w, 1);
  }
}

// ============================================================================
// 1. EXPRESSIVE COMPANIONS (11-14px sprites, 4-6 animation frames each)
// ============================================================================
// Legend:
// K = Band-1 dark outline (#121614)
// W = Band-4 pure bright white (#FFFFFF)
// H = Band-4 warm highlight (#FFFCEB)
// C = Band-4 cream scarf/accent (#EFECE4)
// Primary/Secondary/Shadow colors are species-specific.

const FOX_PALETTE: PaletteMap = {
  K: '#121614',
  O: '#E59454', // warm russet mid
  L: '#F2AE6D', // lit russet crown
  D: '#A85D2F', // shaded russet
  W: '#FFFFFF', // pure bright Band-4 tail tip / eye glint
  H: '#FFFCEB', // warm Band-4 cheek / chest
  C: '#EFECE4', // cream scarf
};

const FOX_FRAMES: Record<string, SpriteSpec> = {
  // Facing right (+1), anchor at bottom-center ground contact
  idle_0: {
    anchorX: 7,
    anchorY: 10,
    rows: [
      '.......K..K...',
      '......KOKOK...',
      '......KLLLK...',
      '..KK..KOOHWK..',
      '.KWWK.KOOOKK..',
      'KWWHKKKCCK....',
      'KWHOKOOOOOK...',
      '.KKDKOOOOOK...',
      '...KKODDOOK...',
      '.....KK..KK...',
      '.....K....K...',
    ],
  },
  idle_1: {
    anchorX: 7,
    anchorY: 10,
    rows: [
      '......K...K...',
      '......KOKOK...',
      '......KLLLK...',
      '.KK...KOOHWK..',
      'KWWK..KOOOKK..',
      'KWWHKKKCCK....',
      '.KWHKOOOOOK...',
      '..KKKOOOOOK...',
      '...KKODDOOK...',
      '.....KK..KK...',
      '.....K....K...',
    ],
  },
  walk_0: {
    anchorX: 7,
    anchorY: 10,
    rows: [
      '........K..K..',
      '.......KOKOK..',
      '.......KLLLK..',
      '.......KOOHWK.',
      'KKK....KOOOKK.',
      'KWWKK.KCCCK...',
      'KWHOKKOOOOOK..',
      '.KKDKOOOOOOK..',
      '...KKOODDOK...',
      '....KK...KK...',
      '...K.......K..',
    ],
  },
  walk_1: {
    anchorX: 7,
    anchorY: 10,
    rows: [
      '..............',
      '........K..K..',
      '.......KOKOK..',
      '.KK....KLLLK..',
      'KWWK...KOOHWK.',
      'KWHOKKKKOOOKK.',
      '.KKOKKCCCK....',
      '...KKOOOOOOK..',
      '....KKODDOK...',
      '.....KK.KK....',
      '......K..K....',
    ],
  },
  hop: {
    anchorX: 7,
    anchorY: 10,
    rows: [
      '........K..K..',
      '.......KOKOK..',
      '.......KLLLK..',
      '.......KOOHWK.',
      'KK.....KOOOKK.',
      'KWWK..KCCCK...',
      'KWHOKKOOOOOK..',
      '.KKDKOOOOOK...',
      '...KKOODDK....',
      '....K....KK...',
      '...........K..',
    ],
  },
  curled_0: {
    anchorX: 6,
    anchorY: 8,
    rows: [
      '..............',
      '..............',
      '....K..K......',
      '...KOKOK......',
      '..KLLLOLKK....',
      '.KOOHWOOOWK...',
      '.KOOCCOOOWWK..',
      '.KDOOOOOOWWK..',
      '..KKKKKKKKK...',
    ],
  },
  curled_1: {
    anchorX: 6,
    anchorY: 8,
    rows: [
      '..............',
      '....K..K......',
      '...KOKOK......',
      '..KLLLOLKK....',
      '.KOOHWOOOWK...',
      '.KOOCCOOOWWK..',
      '.KDOOOOOOWWK..',
      '.KDDDOOOWWWK..',
      '..KKKKKKKKK...',
    ],
  },
};

const CAT_PALETTE: PaletteMap = {
  K: '#121614',
  G: '#73827E', // slate coat
  L: '#95A5A0', // lit fur
  D: '#4B5754', // shadow fur
  W: '#FFFFFF', // pure bright Band-4 eyes & tail tip
  H: '#FFFCEB', // bright warm collar/scarf
  P: '#E6B8AE', // soft nose/inner ear
};

const CAT_FRAMES: Record<string, SpriteSpec> = {
  idle_0: {
    anchorX: 6,
    anchorY: 11,
    rows: [
      '..KK.........',
      '.KWWK..K..K..',
      '.KWGK..KGKGK.',
      '..KGK..KLLGK.',
      '..KGK..KGWPK.',
      '..KGK.KKHHKK.',
      '..KGKKGGGGGK.',
      '...KKGGGGGGK.',
      '...KGDGGGGGK.',
      '....KKGDDGK..',
      '.....KK..KK..',
      '.....K....K..',
    ],
  },
  idle_1: {
    anchorX: 6,
    anchorY: 11,
    rows: [
      '...KK........',
      '..KWWK.K..K..',
      '..KWGK.KGKGK.',
      '..KGK..KLLGK.',
      '..KGK..KGWPK.',
      '..KGK.KKHHKK.',
      '..KGKKGGGGGK.',
      '...KKGGGGGGK.',
      '...KGDGGGGGK.',
      '....KKGDDGK..',
      '.....KK..KK..',
      '.....K....K..',
    ],
  },
  walk_0: {
    anchorX: 6,
    anchorY: 11,
    rows: [
      '.KK..........',
      'KWWK....K..K.',
      '.KWGK...KGKGK',
      '..KGK...KLLGK',
      '..KGK...KGWPK',
      '..KGKK.KKHHKK',
      '...KKGGGGGGK.',
      '....KGGGGGGK.',
      '....KKGDDGK..',
      '....KK...KK..',
      '...K......K..',
      '.............',
    ],
  },
  walk_1: {
    anchorX: 6,
    anchorY: 11,
    rows: [
      '..KK.........',
      '.KWWK........',
      '..KWGK..K..K.',
      '..KGK...KGKGK',
      '..KGK...KLLGK',
      '..KGKK..KGWPK',
      '...KKGKKHHKK.',
      '....KGGGGGGK.',
      '....KKGDDGK..',
      '.....KK.KK...',
      '......K..K...',
      '.............',
    ],
  },
  loaf_0: {
    anchorX: 6,
    anchorY: 8,
    rows: [
      '.............',
      '.............',
      '....K..K.....',
      '...KGKGK.....',
      '..KLLGGPKK...',
      '.KGGHHGGGWK..',
      '.KGGGGGGWWK..',
      '.KDDGGGGWWK..',
      '..KKKKKKKK...',
    ],
  },
  loaf_1: {
    anchorX: 6,
    anchorY: 8,
    rows: [
      '.............',
      '....K..K.....',
      '...KGKGK.....',
      '..KLLGGPKK...',
      '.KGGHHGGGWK..',
      '.KGGGGGGWWK..',
      '.KGGGGGGWWK..',
      '.KDDGGGGWWK..',
      '..KKKKKKKK...',
    ],
  },
  bat: {
    anchorX: 6,
    anchorY: 11,
    rows: [
      '..KK.........',
      '.KWWK..K..K..',
      '.KWGK..KGKGK.',
      '..KGK..KLLGK.',
      '..KGK..KGWPKW',
      '..KGK.KKHHKKW',
      '..KGKKGGGGGK.',
      '...KKGGGGGGK.',
      '....KKGDDGK..',
      '.....KK..K...',
      '.....K.......',
      '.............',
    ],
  },
};

const OWL_PALETTE: PaletteMap = {
  K: '#121614',
  B: '#7A6C5E', // warm brown feathers
  L: '#9D8E7E', // lit wing/crown
  D: '#50463C', // shadow feathers
  W: '#FFFFFF', // pure bright Band-4 eye ring / wing tips
  H: '#FFFCEB', // bright pale speckled chest
  Y: '#F4CA6C', // beak & talons
};

const OWL_FRAMES: Record<string, SpriteSpec> = {
  perch_0: {
    anchorX: 6,
    anchorY: 11,
    rows: [
      '...KK...KK...',
      '..KBBKKKBBK..',
      '..KLLLLLLLK..',
      '.KBWWBKBWWBK.',
      '.KBWKBYBKWBK.',
      '.KBBHHHHHBBK.',
      '.KDBHWHWHBDK.',
      '.KDBHHHHHBDK.',
      '..KDBHHHBDK..',
      '...KKBBBKK...',
      '....KY.YK....',
      '....K...K....',
    ],
  },
  perch_1: {
    anchorX: 6,
    anchorY: 11,
    rows: [
      '...KK...KK...',
      '..KBBKKKBBK..',
      '..KLLLLLLLK..',
      '.KBBBBKBBBBK.',
      '.KBKKBYBKKBK.',
      '.KBBHHHHHBBK.',
      '.KDBHWHWHBDK.',
      '.KDBHHHHHBDK.',
      '..KDBHHHBDK..',
      '...KKBBBKK...',
      '....KY.YK....',
      '....K...K....',
    ],
  },
  nap: {
    anchorX: 6,
    anchorY: 10,
    rows: [
      '.............',
      '...KK...KK...',
      '..KBBKKKBBK..',
      '.KLLLLLLLLLK.',
      '.KBKKBYBKKBK.',
      '.KDBHHHHHBDK.',
      '.KDBHWHWHBDK.',
      '.KDBHHHHHBDK.',
      '..KDBBBBBKK..',
      '...KKY.YKK...',
      '....KKKKK....',
    ],
  },
  fly_0: {
    anchorX: 6,
    anchorY: 10,
    rows: [
      'KK.........KK',
      'KWWK.K.K.KWWK',
      '.KLLKLLLKLLK.',
      '..KBBWWBWWBK.',
      '...KBKBYBKBK.',
      '...KHHHHHHK..',
      '....KHHHHK...',
      '....KKBBKK...',
      '.....K..K....',
      '.............',
      '.............',
    ],
  },
  fly_1: {
    anchorX: 6,
    anchorY: 10,
    rows: [
      '.............',
      '....KK.KK....',
      'KK.KLLLLLK.KK',
      'KWWKWWBWWKWWK',
      '.KLLBKBYBKLLK',
      '..KKHHHHHHKK.',
      '....KHHHHK...',
      '....KKBBKK...',
      '.....K..K....',
      '.............',
      '.............',
    ],
  },
  fly_2: {
    anchorX: 6,
    anchorY: 10,
    rows: [
      '.............',
      '....KK.KK....',
      '...KLLLLLK...',
      '..KBWWBWWBK..',
      '.KLLBKBYBKLLK',
      'KWWKHHHHHHKWW',
      'KK..KHHHHK.KK',
      '....KKBBKK...',
      '.....K..K....',
      '.............',
      '.............',
    ],
  },
  fly_3: {
    anchorX: 6,
    anchorY: 10,
    rows: [
      '.............',
      '....KK.KK....',
      '...KLLLLLK...',
      '..KBWWBWWBK..',
      '..KBBKBYBKBK.',
      '.KLLHHHHHHLLK',
      'KWWKKHHHHKWWK',
      'KK..KKBBKK.KK',
      '.....K..K....',
      '.............',
      '.............',
    ],
  },
};

const SPROUT_PALETTE: PaletteMap = {
  K: '#121614',
  G: '#6EA877', // moss spirit body
  L: '#9AD4A0', // lit crown
  D: '#497350', // shaded base
  W: '#FFFFFF', // dew glint / pure bright Band-4 eyes & leaf highlights
  H: '#FFFCEB', // cream feet & leaf tip
};

const SPROUT_FRAMES: Record<string, SpriteSpec> = {
  idle_0: {
    anchorX: 5,
    anchorY: 11,
    rows: [
      '..KK...KK..',
      '.KWWK.KHHK.',
      '.KLWK.KHLK.',
      '..KKGKGKK..',
      '...KKLKK...',
      '..KLLLLLK..',
      '.KLGGGGGLK.',
      '.KGWGGGWGGK',
      '.KGGGGGGGGK',
      '.KDGGGGGGDK',
      '..KKDDDDKK.',
      '...KH..HK..',
    ],
  },
  idle_1: {
    anchorX: 5,
    anchorY: 11,
    rows: [
      '...KK.KK...',
      '..KWWKHHK..',
      '..KLWKHLK..',
      '...KKGKK...',
      '...KKLKK...',
      '..KLLLLLK..',
      '.KLGGGGGLK.',
      '.KGWGGGWGGK',
      '.KGGGGGGGGK',
      '.KDGGGGGGDK',
      '..KKDDDDKK.',
      '...KH..HK..',
    ],
  },
  walk_0: {
    anchorX: 5,
    anchorY: 11,
    rows: [
      '.KK....KK..',
      'KWWK..KHHK.',
      '.KLWKKHLK..',
      '...KKGKK...',
      '..KLLLLLK..',
      '.KLGGGGGLK.',
      '.KGWGGGWGGK',
      '.KGGGGGGGGK',
      '.KDGGGGGGDK',
      '..KKDDDDKK.',
      '..KH....HK.',
      '...........',
    ],
  },
  walk_1: {
    anchorX: 5,
    anchorY: 11,
    rows: [
      '..KK....KK.',
      '.KWWK..KHHK',
      '..KLWKKHLK.',
      '...KKGKK...',
      '...KKLKK...',
      '..KLLLLLK..',
      '.KLGGGGGLK.',
      '.KGWGGGWGGK',
      '.KGGGGGGGGK',
      '..KKDDDDKK.',
      '....KH.HK..',
      '...........',
    ],
  },
  hop: {
    anchorX: 5,
    anchorY: 11,
    rows: [
      '.KK.....KK.',
      'KWWK...KWWK',
      '.KLWKKKWLK.',
      '...KKLKK...',
      '..KLLLLLK..',
      '.KLWGGGWLK.',
      '.KGGGGGGGGK',
      '.KDGGGGGGDK',
      '..KKDDDDKK.',
      '..KH....HK.',
      '...........',
      '...........',
    ],
  },
  nap: {
    anchorX: 5,
    anchorY: 10,
    rows: [
      '...........',
      '..KK...KK..',
      '.KHHK.KHHK.',
      '..KKGKGKK..',
      '..KLLLLLK..',
      '.KLGGGGGLK.',
      '.KGKGGGKGGK',
      '.KGGGGGGGGK',
      '.KDGGGGGGDK',
      '..KKDDDDKK.',
      '...KKKKKK..',
    ],
  },
};

export function drawCompanionSprite(
  ctx: CanvasRenderingContext2D,
  species: CompanionSpecies,
  pose: string,
  facing: 1 | -1,
  worldX: number,
  worldY: number
): void {
  const flipX = facing === -1;
  if (species === 'cat') {
    const spec = CAT_FRAMES[pose] ?? CAT_FRAMES.idle_0;
    const spr = getCompiled(`cat:${pose}`, spec, CAT_PALETTE, flipX);
    blitSprite(ctx, spr, worldX, worldY);
    return;
  }
  if (species === 'owl') {
    const spec = OWL_FRAMES[pose] ?? OWL_FRAMES.perch_0;
    const spr = getCompiled(`owl:${pose}`, spec, OWL_PALETTE, flipX);
    blitSprite(ctx, spr, worldX, worldY);
    return;
  }
  if (species === 'sprout') {
    const spec = SPROUT_FRAMES[pose] ?? SPROUT_FRAMES.idle_0;
    const spr = getCompiled(`sprout:${pose}`, spec, SPROUT_PALETTE, flipX);
    blitSprite(ctx, spr, worldX, worldY);
    return;
  }
  const spec = FOX_FRAMES[pose] ?? FOX_FRAMES.idle_0;
  const spr = getCompiled(`fox:${pose}`, spec, FOX_PALETTE, flipX);
  blitSprite(ctx, spr, worldX, worldY);
}

// ============================================================================
// 2. READABLE VILLAGERS (11x13, distinct headwear silhouettes, 4-frame walk)
// ============================================================================
// Legend:
// K = dark Band-1 outline (#121614)
// H = hat main (Band-4 bright)
// W = hat highlight (#FFFFFF)
// F = face/skin (#F0DEC4)
// E = eye (#121614)
// S = scarf (Band-4 bright)
// C = coat main (Band-1/2 rich dark)
// L = coat highlight / trim
// T = tool/broom highlight (#FFFCEB)

const VILLAGER_HEADS: Record<VillagerRole, readonly string[]> = {
  // Explorer: peaked hood silhouette
  explorer: [
    '....KKK....',
    '...KWWWK...',
    '..KHHHHHK..',
  ],
  // Builder: structured flat cap with visor
  builder: [
    '...KKKKK...',
    '..KWWWWWK..',
    '..KHHHHHKK.',
  ],
  // Gardener: wide-brimmed sun hat
  gardener: [
    '....KKK....',
    '..KKWWWKK..',
    '.KHHHHHHHK.',
  ],
  // Stroller: rounded knit cap with pom
  stroller: [
    '....KWK....',
    '...KWWWK...',
    '..KHHHHHK..',
  ],
  // Keeper: tall lantern-keeper hood/cloak
  keeper: [
    '....KWK....',
    '...KWHWK...',
    '..KHHHHHK..',
  ],
};

function buildVillagerSpec(
  role: VillagerRole,
  pose: 'idle_0' | 'idle_1' | 'walk_0' | 'walk_1' | 'walk_2' | 'walk_3' | 'work_0' | 'work_1'
): SpriteSpec {
  const head = VILLAGER_HEADS[role] ?? VILLAGER_HEADS.explorer;
  const isBlink = pose === 'idle_1';
  const faceRow = isBlink ? '...KFFFK...' : '...KFFEK...';
  const bob = pose === 'walk_1' || pose === 'walk_3';

  let lower: string[];
  if (pose === 'walk_0') {
    lower = [
      '...KSSSK...',
      '..KCCCCCK..',
      '..KCLCLCK..',
      '..KCCCCCK..',
      '...KK.KK...',
      '..KK...KK..',
      '..K.....K..',
    ];
  } else if (pose === 'walk_1') {
    lower = [
      '...KSSSK...',
      '..KCCCCCK..',
      '..KCLCLCK..',
      '..KCCCCCK..',
      '...KKKKK...',
      '....K.K....',
      '....K.K....',
    ];
  } else if (pose === 'walk_2') {
    lower = [
      '...KSSSK...',
      '..KCCCCCK..',
      '..KCLCLCK..',
      '..KCCCCCK..',
      '...KK.KK...',
      '...KK.KK...',
      '..K....K...',
    ];
  } else if (pose === 'walk_3') {
    lower = [
      '...KSSSK...',
      '..KCCCCCK..',
      '..KCLCLCK..',
      '..KCCCCCK..',
      '...KKKKK...',
      '...K...K...',
      '....K.K....',
    ];
  } else if (pose === 'work_0') {
    lower = [
      '...KSSSK...',
      '..KCCCCCKT.',
      '..KCLCLCKT.',
      '..KCCCCCKTT',
      '...KK.KK.K.',
      '...K...K...',
      '...K...K...',
    ];
  } else if (pose === 'work_1') {
    lower = [
      '...KSSSK.T.',
      '..KCCCCCKT.',
      '..KCLCLCKT.',
      '..KCCCCCK..',
      '...KK.KK...',
      '...K...K...',
      '...K...K...',
    ];
  } else {
    lower = [
      '...KSSSK...',
      '..KCCCCCK..',
      '..KCLCLCK..',
      '..KCCCCCK..',
      '...KK.KK...',
      '...K...K...',
      '...K...K...',
    ];
  }

  const rows = bob
    ? [...head, faceRow, ...lower, '...........']
    : ['...........', ...head, faceRow, ...lower];

  return {
    anchorX: 5,
    anchorY: 11,
    rows,
  };
}

const villagerSpecCache = new Map<string, SpriteSpec>();

export function drawVillagerSprite(
  ctx: CanvasRenderingContext2D,
  role: VillagerRole,
  pose: 'idle_0' | 'idle_1' | 'walk_0' | 'walk_1' | 'walk_2' | 'walk_3' | 'work_0' | 'work_1',
  facing: 1 | -1,
  colors: { hatColor: string; coatColor: string; scarfColor: string },
  worldX: number,
  worldY: number
): void {
  const specKey = `${role}:${pose}`;
  let spec = villagerSpecCache.get(specKey);
  if (!spec) {
    spec = buildVillagerSpec(role, pose);
    villagerSpecCache.set(specKey, spec);
  }
  const palette: PaletteMap = {
    K: '#121614',
    W: '#FFFFFF',
    H: colors.hatColor,
    F: '#F0DEC4',
    E: '#121614',
    S: colors.scarfColor,
    C: colors.coatColor,
    L: '#424E4A',
    T: '#FFFCEB',
  };
  const cacheKey = `vil:${specKey}:${colors.hatColor}:${colors.coatColor}:${colors.scarfColor}`;
  const spr = getCompiled(cacheKey, spec, palette, facing === -1);
  blitSprite(ctx, spr, worldX, worldY);
}

// Curved pixel umbrella canopy sprite (13x6)
const UMBRELLA_SPEC: SpriteSpec = {
  anchorX: 6,
  anchorY: 5,
  rows: [
    '....KKKKK....',
    '..KKWWWWWKK..',
    '.KWWUUUUUWWK.',
    'KUUUUUUUUUUUK',
    'KKKKKKKKKKKKK',
    '......S......',
  ],
};

export function drawUmbrellaSprite(
  ctx: CanvasRenderingContext2D,
  umbrellaColor: string,
  worldX: number,
  worldY: number
): void {
  const palette: PaletteMap = {
    K: '#121614',
    W: '#FFFFFF',
    U: umbrellaColor,
    S: '#DDD8CC',
  };
  const spr = getCompiled(`umb:${umbrellaColor}`, UMBRELLA_SPEC, palette, false);
  blitSprite(ctx, spr, worldX, worldY);
}

// ============================================================================
// 3. AMBIENT WILDLIFE (Songbird, Camp Dog, Woodland Deer, Fish, Ruins Crow)
// ============================================================================

const BIRD_PALETTE: PaletteMap = {
  K: '#121614',
  W: '#FFFFFF',
  H: '#FFFCEB',
  B: '#D8C89E',
  D: '#6E7A76',
  Y: '#F4C977',
};

const BIRD_FRAMES: Record<string, SpriteSpec> = {
  perch_0: {
    anchorX: 4,
    anchorY: 6,
    rows: [
      '....KK...',
      '...KWWK..',
      '..KWHWKY.',
      '.KDBHHHK.',
      'KKDBBKK..',
      '..K..K...',
      '.........',
    ],
  },
  perch_1: {
    anchorX: 4,
    anchorY: 6,
    rows: [
      '.........',
      '....KK...',
      '...KWWK..',
      '..KWHWKY.',
      '.KDBHHHK.',
      'KKDBBKK..',
      '...K.K...',
    ],
  },
  fly_0: {
    anchorX: 4,
    anchorY: 4,
    rows: [
      '..KK.....',
      '.KWWK....',
      '..KBBKK..',
      'KKDBHWWKY',
      '..KKHHKK.',
      '.........',
    ],
  },
  fly_1: {
    anchorX: 4,
    anchorY: 4,
    rows: [
      '.........',
      '.KKK.....',
      'KWWBBKK..',
      'KKDBHWWKY',
      '..KKHHKK.',
      '.........',
    ],
  },
  fly_2: {
    anchorX: 4,
    anchorY: 4,
    rows: [
      '.........',
      '.........',
      'KKDBHWWKY',
      '.KKBBHHK.',
      '..KWWK...',
      '...KK....',
    ],
  },
  fly_3: {
    anchorX: 4,
    anchorY: 4,
    rows: [
      '.........',
      '....KK...',
      'KKDBHWWKY',
      '..KWWBKK.',
      '...KK....',
      '.........',
    ],
  },
};

export function drawBirdSprite(
  ctx: CanvasRenderingContext2D,
  pose: string,
  facing: 1 | -1,
  worldX: number,
  worldY: number
): void {
  const spec = BIRD_FRAMES[pose] ?? BIRD_FRAMES.perch_0;
  const spr = getCompiled(`bird:${pose}`, spec, BIRD_PALETTE, facing === -1);
  blitSprite(ctx, spr, worldX, worldY);
}

const DOG_PALETTE: PaletteMap = {
  K: '#121614',
  W: '#FFFFFF',
  H: '#F7F1E1',
  C: '#D8CEBA',
  D: '#8D8272',
  S: '#C87848',
};

const DOG_FRAMES: Record<string, SpriteSpec> = {
  idle: {
    anchorX: 6,
    anchorY: 8,
    rows: [
      '.......KK...',
      '......KHHK..',
      '.KW...KHWKK.',
      'KWWK.KKHHHK.',
      '.KCKKSSCCK..',
      '..KCCCCCCK..',
      '..KCDDDCCK..',
      '..KK....KK..',
      '..K......K..',
    ],
  },
  walk_0: {
    anchorX: 6,
    anchorY: 8,
    rows: [
      '.......KK...',
      '......KHHK..',
      'KW....KHWKK.',
      '.KCK.KKHHHK.',
      '..KKKSSCCK..',
      '..KCCCCCCK..',
      '..KCDDDCCK..',
      '.KK......KK.',
      '.K........K.',
    ],
  },
  walk_1: {
    anchorX: 6,
    anchorY: 8,
    rows: [
      '............',
      '.......KK...',
      '.KW...KHHK..',
      'KWWK..KHWKK.',
      '.KCKKKSSCCK.',
      '..KCCCCCCK..',
      '..KCDDDCCK..',
      '...KK..KK...',
      '....K..K....',
    ],
  },
  curled: {
    anchorX: 6,
    anchorY: 6,
    rows: [
      '............',
      '....KK......',
      '...KHHKK....',
      '..KHHSSCKK..',
      '.KCCCCCCWWK.',
      '.KDDDCCCWWK.',
      '..KKKKKKKK..',
    ],
  },
};

export function drawDogSprite(
  ctx: CanvasRenderingContext2D,
  pose: string,
  facing: 1 | -1,
  worldX: number,
  worldY: number
): void {
  const spec = DOG_FRAMES[pose] ?? DOG_FRAMES.idle;
  const spr = getCompiled(`dog:${pose}`, spec, DOG_PALETTE, facing === -1);
  blitSprite(ctx, spr, worldX, worldY);
}

const DEER_PALETTE: PaletteMap = {
  K: '#121614',
  W: '#FFFFFF',
  H: '#FFFCEB',
  B: '#C29468',
  L: '#DEC09E',
  D: '#8A6340',
};

const DEER_FRAMES: Record<string, SpriteSpec> = {
  idle: {
    anchorX: 7,
    anchorY: 12,
    rows: [
      '........W.W...',
      '.......WKWKW..',
      '........KWK...',
      '........KLLK..',
      '........KBBWK.',
      '.......KBBKK..',
      '.KW....KBBK...',
      'KWWKKKKBBBK...',
      '.KKBBBBBBBK...',
      '..KBBLLBBBK...',
      '..KDDKKDDK....',
      '..KK....KK....',
      '..K......K....',
    ],
  },
  walk_0: {
    anchorX: 7,
    anchorY: 12,
    rows: [
      '........W.W...',
      '.......WKWKW..',
      '........KWK...',
      '........KLLK..',
      '........KBBWK.',
      '.......KBBKK..',
      '.KW....KBBK...',
      'KWWKKKKBBBK...',
      '.KKBBBBBBBK...',
      '..KBBLLBBBK...',
      '..KDDKKDDK....',
      '.KK......KK...',
      '.K........K...',
    ],
  },
  walk_1: {
    anchorX: 7,
    anchorY: 12,
    rows: [
      '..............',
      '........W.W...',
      '.......WKWKW..',
      '........KWK...',
      '........KLLK..',
      '........KBBWK.',
      '.KW....KBBKK..',
      'KWWKKKKBBBK...',
      '.KKBBBBBBBK...',
      '..KBBLLBBBK...',
      '...KDDKDDK....',
      '...KK..KK.....',
      '....K..K......',
    ],
  },
  graze: {
    anchorX: 7,
    anchorY: 12,
    rows: [
      '..............',
      '..............',
      '..............',
      '..............',
      '..............',
      '.KW...........',
      'KWWKKKKKK.....',
      '.KKBBBBBBKK.W.',
      '..KBBLLBBBBKWK',
      '..KDDKKDBBBLLK',
      '..KK....KKBBWK',
      '..K......KKK..',
      '..............',
    ],
  },
};

export function drawDeerSprite(
  ctx: CanvasRenderingContext2D,
  pose: string,
  facing: 1 | -1,
  worldX: number,
  worldY: number
): void {
  const spec = DEER_FRAMES[pose] ?? DEER_FRAMES.idle;
  const spr = getCompiled(`deer:${pose}`, spec, DEER_PALETTE, facing === -1);
  blitSprite(ctx, spr, worldX, worldY);
}

// Silhouetted perched crow/owl on ruins roofline (dark Band-1 silhouette + Band-4 blinking eyes)
const RUINS_PERCH_PALETTE: PaletteMap = {
  K: '#121618',
  D: '#242B2E',
  W: '#FFFCEB',
};

const RUINS_PERCH_FRAMES: Record<string, SpriteSpec> = {
  look: {
    anchorX: 4,
    anchorY: 8,
    rows: [
      '..K...K..',
      '..KKKKK..',
      '.KKDKKDK.',
      '.KKWKKWK.',
      '.KKKKKKK.',
      '.KKDDDKK.',
      '..KKKKK..',
      '...K.K...',
      '.........',
    ],
  },
  blink: {
    anchorX: 4,
    anchorY: 8,
    rows: [
      '..K...K..',
      '..KKKKK..',
      '.KKDKKDK.',
      '.KKKKKKK.',
      '.KKKKKKK.',
      '.KKDDDKK.',
      '..KKKKK..',
      '...K.K...',
      '.........',
    ],
  },
  turn: {
    anchorX: 4,
    anchorY: 8,
    rows: [
      '...K..K..',
      '..KKKKK..',
      '.KKDDKKK.',
      '.KKKWWKK.',
      '.KKKKKKK.',
      '.KKDDDKK.',
      '..KKKKK..',
      '...K.K...',
      '.........',
    ],
  },
};

export function drawRuinsBirdSprite(
  ctx: CanvasRenderingContext2D,
  pose: 'look' | 'blink' | 'turn',
  worldX: number,
  worldY: number
): void {
  const spec = RUINS_PERCH_FRAMES[pose] ?? RUINS_PERCH_FRAMES.look;
  const spr = getCompiled(`ruinsbird:${pose}`, spec, RUINS_PERCH_PALETTE, false);
  blitSprite(ctx, spr, worldX, worldY);
}

// Leaping silver pond fish (7x5)
const FISH_PALETTE: PaletteMap = {
  K: '#121614',
  W: '#FFFFFF',
  S: '#DCEEF8',
  B: '#89B8D0',
};

const FISH_UP_SPEC: SpriteSpec = {
  anchorX: 3,
  anchorY: 2,
  rows: [
    '...KK..',
    '..KWWK.',
    'KKWSWWK',
    'KBBBSK.',
    '..KKK..',
  ],
};

const FISH_DOWN_SPEC: SpriteSpec = {
  anchorX: 3,
  anchorY: 2,
  rows: [
    '..KKK..',
    'KBBBSK.',
    'KKWSWWK',
    '..KWWK.',
    '...KK..',
  ],
};

export function drawFishSprite(
  ctx: CanvasRenderingContext2D,
  ascending: boolean,
  facing: 1 | -1,
  worldX: number,
  worldY: number
): void {
  const spec = ascending ? FISH_UP_SPEC : FISH_DOWN_SPEC;
  const spr = getCompiled(`fish:${ascending ? 'up' : 'dn'}`, spec, FISH_PALETTE, facing === -1);
  blitSprite(ctx, spr, worldX, worldY);
}

// ============================================================================
// 4. CRISP OUTLINED BAND-4 EMOTE GLYPHS (7x7)
// ============================================================================
const EMOTE_PALETTE: PaletteMap = {
  K: '#121614',
  W: '#FFFFFF',
  H: '#FFF4D2',
  B: '#D8F0FF',
};

const EMOTE_SPECS: Partial<Record<EmoteKind, SpriteSpec>> = {
  heart: {
    anchorX: 3,
    anchorY: 3,
    rows: [
      '.KK.KK.',
      'KWWKWWK',
      'KWHWWHK',
      '.KWWWK.',
      '..KWK..',
      '...K...',
    ],
  },
  sparkle: {
    anchorX: 3,
    anchorY: 3,
    rows: [
      '...K...',
      '..KWK..',
      'KKWWWKK',
      '..KWK..',
      '...K...',
    ],
  },
  note: {
    anchorX: 3,
    anchorY: 3,
    rows: [
      '...KKK.',
      '...KWKK',
      '...KWK.',
      '.KKKWK.',
      'KWWWK..',
      '.KKK...',
    ],
  },
  exclaim: {
    anchorX: 2,
    anchorY: 3,
    rows: [
      '.KKK.',
      '.KWK.',
      '.KWK.',
      '.KKK.',
      '.KWK.',
      '.KKK.',
    ],
  },
  zzz: {
    anchorX: 3,
    anchorY: 3,
    rows: [
      'KKKK...',
      'KWWK...',
      '.KKWKK.',
      '..KWWK.',
      '..KKKK.',
    ],
  },
  tea: {
    anchorX: 3,
    anchorY: 3,
    rows: [
      '..W..W.',
      '.W..W..',
      '.KKKKK.',
      '.KWWWK.',
      '..KKK..',
    ],
  },
};

export function drawEmoteSprite(
  ctx: CanvasRenderingContext2D,
  emote: EmoteKind,
  worldX: number,
  worldY: number,
  tick: number
): void {
  const spec = EMOTE_SPECS[emote];
  if (!spec) return;
  const bob = tick % 8 < 4 ? 0 : -1;
  const spr = getCompiled(`emote:${emote}`, spec, EMOTE_PALETTE, false);
  blitSprite(ctx, spr, worldX, worldY + bob);
}
