import type {
  CompanionProfile,
  CompanionSpecies,
  DecayState,
  Pillar,
  Season,
  TerrariumEvolution,
  WeatherState,
} from '../types/models';

export const TERRARIUM_W = 240;
export const TERRARIUM_H = 156;

// Glass cloche dome geometry inside the 240x156 logical pixel grid
export const DOME_CX = 120;
export const DOME_RX = 88;
export const DOME_ARCH_CY = 66;
export const DOME_ARCH_RY = 53; // Top of dome arch at y = 13; finial sits y = 3..13
export const DOME_BASE_Y = 130; // Beveled dark timber shelf sits y = 130..155

// Landmark anchors in 240x156 logical pixel coordinates
export const LANDMARKS = {
  walkMinX: 46,
  walkMaxX: 194,
  greenhouseDoorX: 56,
  tentFlapX: 76,
  campfireX: 93,
  watchtowerX: 96,
  cabinAwningX: 111,
  cabinDoorX: 121,
  cabinRightAwningX: 133,
  bridgeStartX: 145,
  bridgeEndX: 169,
  pondCenterX: 157,
  windmillX: 180,
} as const;

export interface PuddleBasin {
  id: string;
  x: number;
  maxHalfW: number;
  label: string;
}

/**
 * Terrain depressions along the greenhouse bank and cobblestone path that fill
 * with standing water as groundMoisture rises and shrink as it dries.
 */
export const PUDDLE_BASINS: readonly PuddleBasin[] = [
  { id: 'puddle-greenhouse', x: 64, maxHalfW: 6, label: 'by the greenhouse' },
  { id: 'puddle-clearing', x: 102, maxHalfW: 7, label: 'along the cobblestone path' },
  { id: 'puddle-cabin', x: 136, maxHalfW: 6, label: 'past the cabin' },
] as const;

export function getPuddleHalfWidth(basin: PuddleBasin, moisture: number): number {
  if (moisture < 0.35) return 0;
  if (moisture >= 0.65) return basin.maxHalfW;
  const t = (moisture - 0.35) / 0.3;
  return Math.max(2, Math.round(2 + t * (basin.maxHalfW - 2)));
}

export function isInsideDome(x: number, y: number): boolean {
  if (y > DOME_BASE_Y || y < DOME_ARCH_CY - DOME_ARCH_RY) return false;
  if (y >= DOME_ARCH_CY) {
    return Math.abs(x - DOME_CX) <= DOME_RX;
  }
  const nx = (x - DOME_CX) / DOME_RX;
  const ny = (y - DOME_ARCH_CY) / DOME_ARCH_RY;
  return nx * nx + ny * ny <= 1;
}

export function getDomeHalfWidthAtY(y: number): number {
  if (y > DOME_BASE_Y || y < DOME_ARCH_CY - DOME_ARCH_RY) return -1;
  if (y >= DOME_ARCH_CY) return DOME_RX;
  const ny = (y - DOME_ARCH_CY) / DOME_ARCH_RY;
  const rem = 1 - ny * ny;
  if (rem < 0) return -1;
  return Math.floor(Math.sqrt(rem) * DOME_RX);
}

/**
 * Terrain surface contour inside the glass dome (y coordinate of top moss pixel).
 * Raised to ~64% down the 156px canvas (y ≈ 95..104) so the living camp fills
 * the heart of the cloche while leaving rich stratified soil & pebbles below.
 */
export function getGroundY(x: number): number {
  const norm = (x - DOME_CX) / DOME_RX;
  const leftHill = Math.exp(-Math.pow((x - 62) / 30, 2)) * 4.8;
  const centerHill = Math.exp(-Math.pow((x - 115) / 28, 2)) * 5.8;
  const pondDip = Math.exp(-Math.pow((x - 157) / 14, 2)) * -3.4;
  const rightHill = Math.exp(-Math.pow((x - 183) / 22, 2)) * 5.2;
  const edgeCurve = Math.min(3.5, norm * norm * 3.2);
  return Math.round(101 - leftHill - centerHill - pondDip - rightHill + edgeCurve);
}

/**
 * Walkable surface Y coordinate accounting for the Tier 3+ arched stone bridge
 * spanning over the pond (x = 145..169).
 */
export function getWalkSurfaceY(x: number, tier: number): number {
  if (tier >= 3 && x >= LANDMARKS.bridgeStartX && x <= LANDMARKS.bridgeEndX) {
    const pondY = getGroundY(LANDMARKS.pondCenterX);
    const distFromCenter = Math.abs(x - LANDMARKS.pondCenterX);
    if (distFromCenter <= 5) return pondY - 5;
    if (distFromCenter <= 9) return pondY - 4;
    return pondY - 2;
  }
  return getGroundY(x);
}

export interface VisualBlendState {
  rainIntensity: number; // 0..1
  cloudDensity: number; // 0..1
  mistAlpha: number; // 0..1
  skyLuminance: number; // 0..1
  hearthGlow: number; // 0..1
  fireflyActivity: number; // 0..1
  puddleLevel: number; // 0..1
  decayVisual: number; // 0..1
  lushness: number; // 0..1
}

export type VillagerRole = 'explorer' | 'builder' | 'gardener' | 'stroller' | 'keeper';
export type VillagerState =
  | 'walking'
  | 'idling'
  | 'working'
  | 'sheltering'
  | 'campfire'
  | 'resting'
  | 'restoring';

export type EmoteKind =
  | 'wave'
  | 'heart'
  | 'sparkle'
  | 'water'
  | 'zzz'
  | 'tea'
  | 'note'
  | 'exclaim';

export interface VillagerEntity {
  id: string;
  role: VillagerRole;
  name: string;
  x: number;
  y: number;
  targetX: number;
  facing: 1 | -1;
  state: VillagerState;
  stateTimer: number;
  walkPhase: number;
  waveCooldown: number;
  puddleSplashCooldown: number;
  hasUmbrella: boolean;
  indoors: boolean;
  onTowerDeck: boolean;
  emote: EmoteKind | null;
  emoteTimer: number;
  hatColor: string;
  coatColor: string;
  scarfColor: string;
  umbrellaColor: string;
}

export type AnimalKind = 'fox' | 'songbird' | 'gliding_bird' | 'camp_dog' | 'deer';
export type AnimalState = 'trotting' | 'curled' | 'perched' | 'flying' | 'sheltering' | 'grazing';

export interface AnimalEntity {
  id: string;
  kind: AnimalKind;
  name: string;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  facing: 1 | -1;
  state: AnimalState;
  stateTimer: number;
  animPhase: number;
  perchHopsLeft: number;
  puddleSplashCooldown: number;
  emote: 'heart' | 'sparkle' | 'note' | 'exclaim' | 'zzz' | null;
  emoteTimer: number;
}

export type CompanionMoodState =
  | 'hearth_comfort'
  | 'waiting_path'
  | 'ruins_nap'
  | 'restoring_help'
  | 'joyful_hop'
  | 'firefly_chase'
  | 'puddle_splash'
  | 'trotting'
  | 'perched'
  | 'curled';

export interface CompanionEntity {
  name: string;
  species: CompanionSpecies;
  bondPoints: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  facing: 1 | -1;
  state: CompanionMoodState;
  stateTimer: number;
  animPhase: number;
  hopOffset: number;
  hopVel: number;
  affectionTimer: number;
  puddleSplashCooldown: number;
  emote: 'heart' | 'sparkle' | 'zzz' | 'note' | null;
  emoteTimer: number;
}

export interface ParticleSplash {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  isPond: boolean;
  isFootstep?: boolean;
}

export interface PondRipple {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  maxRadius?: number;
}

export interface SplashCrown {
  x: number;
  y: number;
  age: number;
  maxAge: number;
}

export interface TapEffect {
  x: number;
  y: number;
  age: number;
  maxAge: number;
}

export interface RestingWisp {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  kind: 'zzz' | 'tea';
}

export interface ButterflyEntity {
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  phase: number;
}

export interface LeapingFish {
  x: number;
  y: number;
  startY: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  landed: boolean;
}

export interface ChimneyPuff {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  isRing?: boolean;
}

export interface HearthSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
}

export interface CheckInSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  pillar: Pillar;
}

export interface RepairSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
}

export interface ShedFoliage {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  restTimer: number;
  settled: boolean;
  kind: 'leaf' | 'petal' | 'snow';
  phase: number;
}

export interface GlassDrop {
  side: -1 | 1;
  y: number;
  speed: number;
  active: boolean;
  cooldown: number;
}

export interface MeteorStreak {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
}

export interface BreezeRipple {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  dir: 1 | -1;
}

export interface WindGustWave {
  x: number;
  dir: 1 | -1;
  age: number;
  maxAge: number;
}

export interface FireflyAttract {
  x: number;
  y: number;
  timer: number;
  maxTimer: number;
}

export type TapZone =
  | 'companion'
  | 'villager'
  | 'animal'
  | 'pond'
  | 'puddle'
  | 'campfire'
  | 'building'
  | 'sky';

export interface TapReactionResult {
  hitZone: TapZone;
  hitEntity: 'companion' | 'villager' | 'animal' | 'environment';
  reactionNote: string;
}

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * In-place zero-allocation compaction for particle pools so we never allocate
 * temporary arrays via .map().filter() on every frame.
 */
function compactAged<T extends { age: number; maxAge: number }>(arr: T[]): void {
  let write = 0;
  for (let i = 0; i < arr.length; i += 1) {
    const item = arr[i];
    if (item.age < item.maxAge) {
      arr[write] = item;
      write += 1;
    }
  }
  arr.length = write;
}

const MAX_DT_SECONDS = 0.05;
const BLEND_RATE = 1.9; // Smooth ~1.5s visual weather transitions
const CAMPFIRE_SLOTS = [85, 99, 104, 80, 108] as const;

export function computeTargetVisualBlend(
  weather: WeatherState,
  groundMoisture: number,
  decay?: DecayState,
  season?: Season
): VisualBlendState {
  const decayLevel = decay ? Math.min(1, Math.max(0, decay.decayLevel)) : 0;
  const isRuins = decay ? !decay.isRestoring && decayLevel >= 0.85 : false;
  const isRestoring = decay?.isRestoring ?? false;

  const rainIntensity =
    weather.skyCondition === 'storm' ? 1.0 : weather.skyCondition === 'drizzle' ? 0.45 : 0.0;

  const cloudDensity =
    weather.skyCondition === 'storm'
      ? 1.0
      : weather.skyCondition === 'drizzle'
        ? 0.78
        : weather.skyCondition === 'partly_cloudy'
          ? 0.5
          : 0.22;

  const mistAlpha = Math.min(
    1,
    (weather.atmosphereMode === 'misty' ? 0.82 : 0) +
      (decayLevel > 0.55 && !isRestoring ? 0.45 : decayLevel > 0.2 ? 0.14 : 0)
  );

  const skyLuminance =
    weather.skyCondition === 'storm'
      ? 0.28
      : weather.atmosphereMode === 'radiant'
        ? 0.48
        : weather.skyCondition === 'drizzle'
          ? 0.5
          : weather.skyCondition === 'clear'
            ? 0.92
            : 0.72;

  const hearthGlow = isRuins
    ? 0.0
    : isRestoring
      ? 0.95
      : decayLevel > 0.55
        ? 0.22
        : weather.atmosphereMode === 'radiant' || weather.campVitalityMode === 'resting'
          ? 1.0
          : season === 'winter' || season === 'autumn'
            ? 0.88
            : 0.65;

  const fireflyActivity =
    isRuins || weather.skyCondition === 'storm'
      ? 0.0
      : weather.fireflies
        ? season === 'summer'
          ? 1.0
          : 0.85
        : season === 'summer' && weather.skyCondition === 'clear'
          ? 0.35
          : 0.0;

  const lushness = Math.max(
    0.1,
    Math.min(
      1,
      (weather.campVitalityMode === 'thriving'
        ? 0.95
        : weather.campVitalityMode === 'resting'
          ? 0.42
          : 0.7) -
        decayLevel * 0.45 +
        (season === 'spring' || season === 'summer' ? 0.1 : season === 'winter' ? -0.15 : 0)
    )
  );

  return {
    rainIntensity,
    cloudDensity,
    mistAlpha,
    skyLuminance,
    hearthGlow,
    fireflyActivity,
    puddleLevel: Math.min(1, Math.max(0, groundMoisture)),
    decayVisual: decayLevel,
    lushness,
  };
}

export class TerrariumSim {
  public tier = 0;
  public evergreenRank = 0;
  public elapsedTime = 0;
  public groundMoisture = 0.12;
  public cloudOffsetNudge = 0;
  public lanternPulseTimer = 0;

  // Global Wind Gust Oscillator & Storm Lighting
  public windStrength = 0.25;
  public windImpulse = 0;
  public windmillAngle = 0;
  public sheetLightningAlpha = 0;

  public blend: VisualBlendState = {
    rainIntensity: 0,
    cloudDensity: 0.5,
    mistAlpha: 0,
    skyLuminance: 0.72,
    hearthGlow: 0.65,
    fireflyActivity: 0,
    puddleLevel: 0.12,
    decayVisual: 0,
    lushness: 0.7,
  };

  public companion: CompanionEntity;
  public villagers: VillagerEntity[] = [];
  public animals: AnimalEntity[] = [];
  public splashes: ParticleSplash[] = [];
  public pondRipples: PondRipple[] = [];
  public splashCrowns: SplashCrown[] = [];
  public tapEffects: TapEffect[] = [];
  public restingWisps: RestingWisp[] = [];
  public butterflies: ButterflyEntity[] = [];
  public leapingFish: LeapingFish[] = [];
  public chimneyPuffs: ChimneyPuff[] = [];
  public hearthSparks: HearthSpark[] = [];
  public checkInSparks: CheckInSpark[] = [];
  public repairSparks: RepairSpark[] = [];
  public shedFoliage: ShedFoliage[] = [];
  public glassDrops: GlassDrop[] = [];
  public meteor: MeteorStreak | null = null;
  public breezeRipple: BreezeRipple | null = null;
  public windGustWave: WindGustWave | null = null;
  public fireflyAttract: FireflyAttract | null = null;

  private rng: () => number;
  private splashTimer = 0;
  private pondRippleTimer = 1.2;
  private wispTimer = 1.6;
  private repairSparkTimer = 0.5;
  private chimneyAmbientTimer = 0.35;
  private foliageAmbientTimer = 1.8;
  private lightningCooldown = 5.0;
  private meteorCooldown = 4.5;
  private lastWeatherSignature = '';
  private lastBaselineMoisture: number | null = null;
  private blendInitialized = false;
  private lastDecayStage: DecayState['stage'] | null = null;

  constructor(
    initialTier = 0,
    seed = 42073,
    initialMoisture = 0.12,
    initialEvergreenRank = 0,
    initialCompanion: CompanionProfile = { name: 'Pip', species: 'fox', bondPoints: 0 }
  ) {
    this.rng = createRng(seed);
    this.groundMoisture = Math.min(1, Math.max(0, initialMoisture));
    this.blend.puddleLevel = this.groundMoisture;

    const startX = 86;
    const startY = getWalkSurfaceY(startX, initialTier);
    this.companion = {
      name: initialCompanion.name || 'Pip',
      species: initialCompanion.species || 'fox',
      bondPoints: Math.max(0, Math.floor(initialCompanion.bondPoints || 0)),
      x: startX,
      y: startY,
      targetX: startX,
      targetY: startY,
      facing: 1,
      state: 'curled',
      stateTimer: 1.6,
      animPhase: 0,
      hopOffset: 0,
      hopVel: 0,
      affectionTimer: 0,
      puddleSplashCooldown: 0,
      emote: null,
      emoteTimer: 0,
    };

    this.butterflies = [
      { baseX: 60, baseY: 82, x: 60, y: 82, phase: 0.4 },
      { baseX: 132, baseY: 78, x: 132, y: 78, phase: 2.3 },
      { baseX: 186, baseY: 84, x: 186, y: 84, phase: 4.1 },
    ];

    // Pre-allocate 4 curved glass condensation/rain droplets (zero runtime allocation)
    this.glassDrops = [
      { side: -1, y: 34, speed: 5.5, active: false, cooldown: 0.6 },
      { side: 1, y: 42, speed: 6.2, active: false, cooldown: 1.9 },
      { side: -1, y: 58, speed: 4.8, active: false, cooldown: 3.1 },
      { side: 1, y: 30, speed: 5.9, active: false, cooldown: 4.4 },
    ];

    this.syncTier(initialTier, initialEvergreenRank);
  }

  public syncCompanion(profile: CompanionProfile): void {
    const cleanName = profile.name.trim() || 'Pip';
    const prevSpecies = this.companion.species;
    this.companion.name = cleanName;
    this.companion.species = profile.species;
    this.companion.bondPoints = Math.max(0, Math.floor(profile.bondPoints || 0));
    if (prevSpecies !== profile.species) {
      this.companion.hopVel = -26;
      this.companion.emote = 'sparkle';
      this.companion.emoteTimer = 1.6;
    }
  }

  public syncTier(nextTier: number, nextEvergreenRank = this.evergreenRank): void {
    const clamped = Math.max(0, Math.min(5, Math.floor(nextTier)));
    const clampedRank = Math.max(0, Math.floor(nextEvergreenRank));
    if (
      clamped === this.tier &&
      clampedRank === this.evergreenRank &&
      this.villagers.length > 0
    ) {
      return;
    }
    this.tier = clamped;
    this.evergreenRank = clampedRank;

    const desiredVillagers: Array<{
      id: string;
      role: VillagerRole;
      name: string;
      startX: number;
      hatColor: string;
      coatColor: string;
      scarfColor: string;
      umbrellaColor: string;
    }> = [
      {
        id: 'v-explorer',
        role: 'explorer',
        name: 'Explorer',
        startX: 82,
        hatColor: '#FCF4D6',
        coatColor: '#1E2522',
        scarfColor: '#F3D28A',
        umbrellaColor: '#F8F4E6',
      },
    ];

    if (clamped >= 1) {
      desiredVillagers.push({
        id: 'v-builder',
        role: 'builder',
        name: 'Cabin Builder',
        startX: 118,
        hatColor: '#F6E8C6',
        coatColor: '#1C2024',
        scarfColor: '#EFECE4',
        umbrellaColor: '#EFECE4',
      });
    }
    if (clamped >= 2) {
      desiredVillagers.push({
        id: 'v-gardener',
        role: 'gardener',
        name: 'Gardener',
        startX: 59,
        hatColor: '#FFF9E2',
        coatColor: '#1D2921',
        scarfColor: '#DDF2DF',
        umbrellaColor: '#F5FAF6',
      });
    }
    if (clamped >= 3) {
      desiredVillagers.push({
        id: 'v-stroller',
        role: 'stroller',
        name: 'Bridge Stroller',
        startX: 156,
        hatColor: '#F2F6FA',
        coatColor: '#1A2229',
        scarfColor: '#DCEBF5',
        umbrellaColor: '#F0F7FC',
      });
    }
    if (clamped >= 4) {
      desiredVillagers.push({
        id: 'v-keeper',
        role: 'keeper',
        name: 'Lantern Keeper',
        startX: LANDMARKS.watchtowerX,
        hatColor: '#FFF7D6',
        coatColor: '#1D1E22',
        scarfColor: '#F7D88B',
        umbrellaColor: '#FAF2D8',
      });
    }

    const existingVillagersById = new Map(this.villagers.map((v) => [v.id, v]));
    this.villagers = desiredVillagers.map((spec) => {
      const prev = existingVillagersById.get(spec.id);
      if (prev) return prev;
      const onDeck = spec.role === 'keeper' && clamped >= 4;
      const startY = onDeck
        ? getGroundY(LANDMARKS.watchtowerX) - 31
        : getWalkSurfaceY(spec.startX, clamped);
      return {
        id: spec.id,
        role: spec.role,
        name: spec.name,
        x: spec.startX,
        y: startY,
        targetX: spec.startX,
        facing: 1,
        state: 'idling',
        stateTimer: 1.0 + this.rng() * 1.5,
        walkPhase: this.rng() * 4,
        waveCooldown: 0,
        puddleSplashCooldown: 0,
        hasUmbrella: false,
        indoors: false,
        onTowerDeck: onDeck,
        emote: null,
        emoteTimer: 0,
        hatColor: spec.hatColor,
        coatColor: spec.coatColor,
        scarfColor: spec.scarfColor,
        umbrellaColor: spec.umbrellaColor,
      };
    });

    const desiredAnimals: Array<{ id: string; kind: AnimalKind; name: string; x: number; y: number }> = [];
    if (clamped >= 1) {
      desiredAnimals.push({
        id: 'a-songbird',
        kind: 'songbird',
        name: 'Songbird',
        x: 118,
        y: getGroundY(121) - 25,
      });
    }
    if (clamped >= 3) {
      desiredAnimals.push({
        id: 'a-gliding-bird',
        kind: 'gliding_bird',
        name: 'Swift',
        x: 168,
        y: 44,
      });
    }
    if (clamped >= 4) {
      desiredAnimals.push({
        id: 'a-camp-dog',
        kind: 'camp_dog',
        name: 'Camp Dog',
        x: 135,
        y: getGroundY(135),
      });
    }
    if (clamped >= 5 && clampedRank >= 2) {
      desiredAnimals.push({
        id: 'a-orchard-bird',
        kind: 'gliding_bird',
        name: 'Orchard Finch',
        x: 66,
        y: 38,
      });
    }
    if (clamped >= 5 && clampedRank >= 4) {
      desiredAnimals.push({
        id: 'a-woodland-deer',
        kind: 'deer',
        name: 'Woodland Deer',
        x: 176,
        y: getGroundY(176),
      });
    }

    const existingAnimalsById = new Map(this.animals.map((a) => [a.id, a]));
    this.animals = desiredAnimals.map((spec) => {
      const prev = existingAnimalsById.get(spec.id);
      if (prev) return prev;
      const isBird = spec.kind === 'songbird' || spec.kind === 'gliding_bird';
      return {
        id: spec.id,
        kind: spec.kind,
        name: spec.name,
        x: spec.x,
        y: spec.y,
        targetX: spec.x,
        targetY: spec.y,
        facing: 1,
        state: isBird ? 'perched' : 'curled',
        stateTimer: 1.5 + this.rng() * 2,
        animPhase: this.rng() * 6,
        perchHopsLeft: isBird ? 2 : 0,
        puddleSplashCooldown: 0,
        emote: null,
        emoteTimer: 0,
      };
    });
  }

  public getPopulationSummary(): { residents: number; animals: number } {
    return {
      residents: this.villagers.length,
      animals: this.animals.length + 1,
    };
  }

  public getIndoorsCount(): number {
    let count = 0;
    for (let i = 0; i < this.villagers.length; i += 1) {
      if (this.villagers[i].indoors) count += 1;
    }
    return count;
  }

  public getUmbrellaCount(): number {
    let count = 0;
    for (let i = 0; i < this.villagers.length; i += 1) {
      const v = this.villagers[i];
      if (v.hasUmbrella && !v.indoors) count += 1;
    }
    return count;
  }

  public isCampfireLit(weather: WeatherState, decay?: DecayState): boolean {
    if (decay && decay.isRestoring) return true;
    if (decay && decay.decayLevel >= 0.85) return false;
    if (weather.skyCondition === 'storm') return false;
    return weather.atmosphereMode === 'radiant' || weather.campVitalityMode === 'resting';
  }

  /**
   * Emits a celebratory rising sparkle burst from the matching landmark zone
   * straight up into the dome when logging a pillar score or completing a habit.
   */
  public triggerCheckInPulse(pillar: Pillar, slot?: 'am' | 'pm'): void {
    let originX: number = LANDMARKS.campfireX;
    let originY: number = getGroundY(LANDMARKS.campfireX) - 5;

    if (pillar === 'physical') {
      originX = this.tier >= 1 ? LANDMARKS.cabinDoorX : LANDMARKS.tentFlapX;
      originY = getGroundY(originX) - (this.tier >= 1 ? 15 : 10);
    } else if (pillar === 'mental') {
      originX =
        this.tier >= 2
          ? LANDMARKS.greenhouseDoorX
          : this.tier >= 1
            ? LANDMARKS.cabinDoorX - 6
            : LANDMARKS.tentFlapX;
      originY = getGroundY(originX) - 12;
    } else {
      originX = LANDMARKS.campfireX;
      originY = getGroundY(originX) - 5;
    }

    const sparkLift = slot === 'am' ? 28 : 24;
    for (let i = 0; i < 14; i += 1) {
      const spread = (i - 6.5) * 1.4;
      this.checkInSparks.push({
        x: originX + spread * 0.85 + (this.rng() - 0.5) * 3,
        y: originY + (this.rng() - 0.5) * 3,
        vx: spread * 1.9 + (this.rng() - 0.5) * 6,
        vy: -sparkLift - this.rng() * 20,
        age: 0,
        maxAge: 0.95 + this.rng() * 0.55,
        pillar,
      });
    }
    if (this.checkInSparks.length > 36) {
      this.checkInSparks.splice(0, this.checkInSparks.length - 36);
    }

    if (slot === 'pm') {
      // Evening check-in warms cabin lanterns & hearth glow without overriding real weather
      this.lanternPulseTimer = Math.max(this.lanternPulseTimer, 3.1);
      this.blend.hearthGlow = Math.min(1, Math.max(this.blend.hearthGlow, 0.78));
    } else if (slot === 'am') {
      // Morning check-in sends a crisp waking breeze across the canopy
      this.lanternPulseTimer = Math.max(this.lanternPulseTimer, 1.5);
      this.breezeRipple = { x: 64, y: 42, dir: 1, age: 0, maxAge: 1.4 };
    } else {
      this.lanternPulseTimer = Math.max(this.lanternPulseTimer, 1.8);
    }

    let nearest: VillagerEntity | null = null;
    let bestDist = Infinity;
    for (const v of this.villagers) {
      if (v.indoors) continue;
      const dist = Math.abs(v.x - originX);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = v;
      }
    }
    if (nearest) {
      nearest.emote = 'sparkle';
      nearest.emoteTimer = 1.9;
    }

    this.triggerCompanionCheckInReaction(false);
  }

  public triggerCompanionCheckInReaction(isToughDay: boolean): void {
    const c = this.companion;
    if (isToughDay) {
      c.state = 'hearth_comfort';
      c.targetX = this.tier >= 1 ? LANDMARKS.campfireX + 8 : LANDMARKS.campfireX + 6;
      c.targetY = getWalkSurfaceY(c.targetX, this.tier);
      c.emote = 'heart';
      c.emoteTimer = 2.8;
      c.affectionTimer = 1.6;
      return;
    }

    c.hopVel = -36;
    c.affectionTimer = 1.8;
    c.emote = 'heart';
    c.emoteTimer = 2.2;
    this.spawnCompanionSparkles(c.x, c.y - 6, 7);
  }

  public triggerCompanionReturnBurst(): void {
    const c = this.companion;
    c.state = 'restoring_help';
    c.hopVel = -42;
    c.affectionTimer = 2.6;
    c.emote = 'sparkle';
    c.emoteTimer = 3.0;
    c.targetX = this.pickRepairTarget();
    c.targetY = getWalkSurfaceY(c.targetX, this.tier);
    this.spawnCompanionSparkles(c.x, c.y - 6, 11);
    this.lanternPulseTimer = Math.max(this.lanternPulseTimer, 2.4);
  }

  private spawnCompanionSparkles(cx: number, cy: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      this.repairSparks.push({
        x: cx + (this.rng() - 0.5) * 6,
        y: cy + (this.rng() - 0.5) * 3,
        vx: (this.rng() - 0.5) * 20,
        vy: -16 - this.rng() * 14,
        age: 0,
        maxAge: 0.75 + this.rng() * 0.45,
      });
    }
    if (this.repairSparks.length > 32) {
      this.repairSparks.splice(0, this.repairSparks.length - 32);
    }
  }

  public hasPostRainBlooms(weather: WeatherState, decay?: DecayState): boolean {
    if (decay && !decay.isRestoring && decay.decayLevel >= 0.55) return false;
    return (
      this.groundMoisture >= 0.4 &&
      (weather.skyCondition === 'clear' || weather.skyCondition === 'partly_cloudy')
    );
  }

  public syncBaselineMoisture(baselineMoisture: number): void {
    const clamped = Math.min(1, Math.max(0, baselineMoisture));
    if (this.lastBaselineMoisture === null) {
      this.groundMoisture = clamped;
      this.blend.puddleLevel = clamped;
      this.lastBaselineMoisture = clamped;
      return;
    }
    if (Math.abs(clamped - this.lastBaselineMoisture) >= 0.05) {
      if (clamped > this.groundMoisture) {
        this.groundMoisture = Math.min(1, this.groundMoisture * 0.35 + clamped * 0.65);
      }
      this.lastBaselineMoisture = clamped;
    }
  }

  private spawnFoliageShower(originX: number, originY: number, season: Season | undefined, count: number): void {
    const kind: ShedFoliage['kind'] =
      season === 'winter' ? 'snow' : season === 'spring' ? 'petal' : 'leaf';
    for (let i = 0; i < count; i += 1) {
      this.shedFoliage.push({
        x: originX + (this.rng() - 0.5) * 18,
        y: originY + (this.rng() - 0.5) * 10,
        vx: (this.windStrength >= 0 ? 1 : -1) * (6 + this.rng() * 10),
        vy: 5 + this.rng() * 7,
        age: 0,
        maxAge: 3.4 + this.rng() * 1.4,
        restTimer: 1.1 + this.rng() * 0.9,
        settled: false,
        kind,
        phase: this.rng() * 6.28,
      });
    }
    if (this.shedFoliage.length > 36) {
      this.shedFoliage.splice(0, this.shedFoliage.length - 36);
    }
  }

  private startlePerchedBirds(weather: WeatherState): void {
    if (weather.skyCondition === 'storm' || weather.skyCondition === 'drizzle') return;
    for (const a of this.animals) {
      if ((a.kind === 'songbird' || a.kind === 'gliding_bird') && a.state === 'perched') {
        a.state = 'flying';
        a.emote = 'note';
        a.emoteTimer = 1.6;
        a.targetX = a.x > DOME_CX ? 56 + Math.round(this.rng() * 36) : 148 + Math.round(this.rng() * 38);
        a.targetY = 28 + Math.round(this.rng() * 20);
      }
    }
  }

  public step(
    rawDtSeconds: number,
    weather: WeatherState,
    tier: number,
    evolution?: TerrariumEvolution,
    evergreenRank = 0,
    isToughDay = false
  ): void {
    const dt = Math.min(MAX_DT_SECONDS, Math.max(0, rawDtSeconds));
    if (dt === 0) return;

    this.syncTier(tier, evergreenRank);
    if (evolution) {
      this.syncBaselineMoisture(evolution.baselineMoisture);
    }

    this.elapsedTime += dt;

    // 0. Global Wind Gust Oscillator (smooth weather base + dual sine gusts + tap impulse)
    const baseWind =
      weather.skyCondition === 'storm'
        ? 1.18
        : weather.skyCondition === 'drizzle'
          ? 0.56
          : weather.campVitalityMode === 'thriving'
            ? 0.34
            : 0.2;
    const osc =
      Math.sin(this.elapsedTime * 0.65) * 0.32 +
      Math.sin(this.elapsedTime * 1.47 + 1.1) * 0.18;
    if (Math.abs(this.windImpulse) > 0.005) {
      this.windImpulse *= Math.exp(-dt * 2.1);
    } else {
      this.windImpulse = 0;
    }
    const targetWind = baseWind + osc + this.windImpulse;
    this.windStrength += (targetWind - this.windStrength) * (1 - Math.exp(-dt * 4.0));

    // Smooth windmill blade angle integration driven by live windStrength
    const isRuins = evolution?.decay ? !evolution.decay.isRestoring && evolution.decay.decayLevel >= 0.85 : false;
    const sailRate = isRuins ? 0.14 : Math.max(0.45, 0.75 + Math.abs(this.windStrength) * 1.45);
    this.windmillAngle = (this.windmillAngle + dt * sailRate) % (Math.PI * 2);

    // 1. Update smooth persistent groundMoisture hydrology
    if (weather.skyCondition === 'storm') {
      this.groundMoisture = Math.min(1, this.groundMoisture + 0.065 * dt);
    } else if (weather.skyCondition === 'drizzle') {
      const target = 0.76;
      if (this.groundMoisture < target) {
        this.groundMoisture = Math.min(target, this.groundMoisture + 0.032 * dt);
      }
    } else if (weather.skyCondition === 'clear') {
      const minFloor = evolution && evolution.baselineMoisture >= 0.4 ? 0.38 : 0.05;
      this.groundMoisture = Math.max(minFloor, this.groundMoisture - 0.012 * dt);
    } else {
      const target = evolution ? evolution.baselineMoisture : 0.2;
      const diff = target - this.groundMoisture;
      this.groundMoisture += Math.sign(diff) * Math.min(Math.abs(diff), 0.008 * dt);
    }

    // 2. Smooth continuous frame-rate-independent exponential interpolation of visual channels
    const targetBlend = computeTargetVisualBlend(
      weather,
      this.groundMoisture,
      evolution?.decay,
      evolution?.season
    );
    if (!this.blendInitialized) {
      this.blend = { ...targetBlend };
      this.blendInitialized = true;
    } else {
      const alpha = 1 - Math.exp(-dt * BLEND_RATE);
      this.blend.rainIntensity += (targetBlend.rainIntensity - this.blend.rainIntensity) * alpha;
      this.blend.cloudDensity += (targetBlend.cloudDensity - this.blend.cloudDensity) * alpha;
      this.blend.mistAlpha += (targetBlend.mistAlpha - this.blend.mistAlpha) * alpha;
      this.blend.skyLuminance += (targetBlend.skyLuminance - this.blend.skyLuminance) * alpha;
      this.blend.hearthGlow += (targetBlend.hearthGlow - this.blend.hearthGlow) * alpha;
      this.blend.fireflyActivity += (targetBlend.fireflyActivity - this.blend.fireflyActivity) * alpha;
      this.blend.puddleLevel += (targetBlend.puddleLevel - this.blend.puddleLevel) * alpha;
      this.blend.decayVisual += (targetBlend.decayVisual - this.blend.decayVisual) * alpha;
      this.blend.lushness += (targetBlend.lushness - this.blend.lushness) * alpha;
    }

    const decayStage = evolution?.decay.stage ?? 'pristine';
    if (
      this.lastDecayStage !== null &&
      this.lastDecayStage !== 'restoring' &&
      decayStage === 'restoring'
    ) {
      this.triggerCompanionReturnBurst();
    }
    this.lastDecayStage = decayStage;

    const sig = `${weather.skyCondition}|${weather.campVitalityMode}|${weather.atmosphereMode}|${this.tier}|${decayStage}|${isToughDay ? 'tough' : 'ok'}`;
    if (sig !== this.lastWeatherSignature) {
      this.lastWeatherSignature = sig;
      this.onWeatherShift(weather, evolution?.decay, isToughDay);
    }

    if (this.lanternPulseTimer > 0) {
      this.lanternPulseTimer = Math.max(0, this.lanternPulseTimer - dt);
    }

    if (this.breezeRipple) {
      this.breezeRipple.age += dt;
      this.cloudOffsetNudge += this.breezeRipple.dir * 12 * dt;
      if (this.breezeRipple.age >= this.breezeRipple.maxAge) {
        this.breezeRipple = null;
      }
    }

    if (this.windGustWave) {
      this.windGustWave.age += dt;
      this.windGustWave.x += this.windGustWave.dir * 125 * dt;
      if (this.windGustWave.age >= this.windGustWave.maxAge) {
        this.windGustWave = null;
      }
    }

    if (this.fireflyAttract) {
      this.fireflyAttract.timer -= dt;
      if (this.fireflyAttract.timer <= 0) {
        this.fireflyAttract = null;
      }
    }

    // Subtle occasional sky sheet-lightning flash during heavy storms
    if (weather.skyCondition === 'storm') {
      if (this.sheetLightningAlpha > 0) {
        this.sheetLightningAlpha = Math.max(0, this.sheetLightningAlpha - dt * 2.8);
      } else {
        this.lightningCooldown -= dt;
        if (this.lightningCooldown <= 0) {
          this.sheetLightningAlpha = 0.28 + this.rng() * 0.14;
          this.lightningCooldown = 6.5 + this.rng() * 7.5;
        }
      }
    } else {
      this.sheetLightningAlpha = Math.max(0, this.sheetLightningAlpha - dt * 4);
    }

    this.stepCompanion(dt, weather, evolution?.decay, isToughDay);
    this.stepVillagers(dt, weather, evolution?.decay);
    this.stepAnimals(dt, weather, evolution?.decay);
    this.stepParticles(dt, weather, evolution);
  }

  /**
   * Exact logical-grid (240x156) zone hit detection for juicy terrarium taps.
   */
  public handleTap(
    rawX: number,
    rawY: number,
    weather: WeatherState,
    decay?: DecayState,
    evolution?: TerrariumEvolution,
    isToughDay = false
  ): TapReactionResult {
    const lx = Math.max(36, Math.min(204, Math.round(rawX)));
    const ly = Math.max(16, Math.min(DOME_BASE_Y - 1, Math.round(rawY)));

    this.tapEffects.push({ x: lx, y: ly, age: 0, maxAge: 0.72 });
    if (this.tapEffects.length > 8) this.tapEffects.shift();

    const bloomsActive = this.hasPostRainBlooms(weather, decay);

    // 0. Named Companion direct hit (generous 16px tap radius on 240x156 grid)
    const c = this.companion;
    const compDist = Math.hypot(c.x - lx, c.y - 5 + c.hopOffset - ly);
    if (compDist <= 16) {
      c.affectionTimer = 2.6;
      c.hopVel = c.state === 'ruins_nap' ? -22 : -36;
      c.emote = this.rng() < 0.72 ? 'heart' : 'note';
      c.emoteTimer = 2.6;
      this.spawnCompanionSparkles(c.x, c.y - 6, 7);
      return {
        hitZone: 'companion',
        hitEntity: 'companion',
        reactionNote: this.buildCompanionGreeting(weather, decay, evolution, isToughDay),
      };
    }

    // 1. Villager direct hit (radius 12px around sprite center)
    let hitVillager: VillagerEntity | null = null;
    let bestVDist = 12;
    for (const v of this.villagers) {
      if (v.indoors) continue;
      const dist = Math.hypot(v.x - lx, v.y - 5 - ly);
      if (dist <= bestVDist) {
        bestVDist = dist;
        hitVillager = v;
      }
    }
    if (hitVillager) {
      const emoteChoice: EmoteKind =
        hitVillager.state === 'restoring'
          ? 'sparkle'
          : hitVillager.state === 'resting'
            ? 'zzz'
            : hitVillager.hasUmbrella
              ? 'exclaim'
              : hitVillager.state === 'campfire' || bloomsActive
                ? 'heart'
                : 'note';
      hitVillager.emote = emoteChoice;
      hitVillager.emoteTimer = 2.3;
      if (hitVillager.state === 'walking') {
        hitVillager.state = 'idling';
        hitVillager.stateTimer = 1.6;
      }
      return {
        hitZone: 'villager',
        hitEntity: 'villager',
        reactionNote: this.describeVillagerState(hitVillager, weather, bloomsActive),
      };
    }

    // 2. Animal direct hit (radius 12px)
    let hitAnimal: AnimalEntity | null = null;
    let bestADist = 12;
    for (const a of this.animals) {
      const dist = Math.hypot(a.x - lx, a.y - 4 - ly);
      if (dist <= bestADist) {
        bestADist = dist;
        hitAnimal = a;
      }
    }
    if (hitAnimal) {
      const isBird = hitAnimal.kind === 'songbird' || hitAnimal.kind === 'gliding_bird';
      hitAnimal.emote =
        hitAnimal.state === 'curled' || hitAnimal.state === 'sheltering'
          ? 'zzz'
          : isBird
            ? 'note'
            : 'heart';
      hitAnimal.emoteTimer = 2.2;
      if (isBird && weather.skyCondition !== 'storm' && weather.skyCondition !== 'drizzle') {
        hitAnimal.state = 'flying';
        hitAnimal.targetX = Math.max(
          54,
          Math.min(186, hitAnimal.x + (hitAnimal.x > DOME_CX ? -48 : 48))
        );
        hitAnimal.targetY = 30 + Math.round(this.rng() * 20);
      } else if (hitAnimal.kind === 'deer' && hitAnimal.state === 'grazing') {
        hitAnimal.state = 'curled';
        hitAnimal.stateTimer = 2.0;
      } else if (!isBird && hitAnimal.state === 'trotting') {
        hitAnimal.state = 'curled';
        hitAnimal.stateTimer = 1.6;
      }
      return {
        hitZone: 'animal',
        hitEntity: 'animal',
        reactionNote: this.describeAnimalState(hitAnimal, weather),
      };
    }

    // 3. Main Pond hit (Tier 2+, x: 141..173) -> multi-ring ripples + leaping fish + splash crown!
    if (this.tier >= 2) {
      const pondY = getGroundY(LANDMARKS.pondCenterX);
      if (lx >= 141 && lx <= 173 && ly >= pondY - 8 && ly <= pondY + 10) {
        const fishX = Math.max(147, Math.min(167, lx));
        this.pondRipples.push({ x: fishX, y: pondY, age: 0, maxAge: 1.05, maxRadius: 7 });
        this.pondRipples.push({ x: fishX, y: pondY + 1, age: 0.18, maxAge: 1.15, maxRadius: 5 });
        this.splashCrowns.push({ x: fishX, y: pondY, age: 0, maxAge: 0.42 });
        this.leapingFish.push({
          x: fishX,
          y: pondY,
          startY: pondY,
          vx: fishX > LANDMARKS.pondCenterX ? -13 : 13,
          vy: -42,
          age: 0,
          maxAge: 0.84,
          landed: false,
        });
        if (this.leapingFish.length > 3) this.leapingFish.shift();
        this.splashes.push({ x: fishX, y: pondY, age: 0, maxAge: 0.45, isPond: true });
        return {
          hitZone: 'pond',
          hitEntity: 'environment',
          reactionNote: 'A silver fish arced cleanly out of the pond in a bright splash crown!',
        };
      }
    }

    // 4. Campfire hit (x: 86..100) -> festive swirling glowing ember burst + lantern pulse
    const campfireY = getGroundY(LANDMARKS.campfireX);
    if (Math.abs(lx - LANDMARKS.campfireX) <= 8 && ly >= campfireY - 12 && ly <= campfireY + 6) {
      this.spawnHearthSparks(LANDMARKS.campfireX, campfireY - 3, 12);
      this.lanternPulseTimer = 2.2;
      return {
        hitZone: 'campfire',
        hitEntity: 'environment',
        reactionNote:
          decay && !decay.isRestoring && decay.decayLevel >= 0.85
            ? 'A tiny ember stirred inside the cold ash ring—check in to relight the fire.'
            : 'The clearing campfire crackled—swirling warm embers spiraled upward.',
      };
    }

    // 5. Active Rain Puddle hit (groundMoisture >= 0.35)
    for (const basin of PUDDLE_BASINS) {
      const hw = getPuddleHalfWidth(basin, this.groundMoisture);
      if (hw <= 0) continue;
      const py = getGroundY(basin.x);
      if (Math.abs(lx - basin.x) <= hw + 3 && Math.abs(ly - py) <= 6) {
        this.pondRipples.push({ x: basin.x, y: py, age: 0, maxAge: 0.9, maxRadius: hw + 2 });
        this.splashCrowns.push({ x: lx, y: py, age: 0, maxAge: 0.36 });
        this.splashes.push({ x: lx, y: py, age: 0, maxAge: 0.42, isPond: false, isFootstep: true });
        return {
          hitZone: 'puddle',
          hitEntity: 'environment',
          reactionNote: `Bright concentric ripples danced across the rain pool ${basin.label}.`,
        };
      }
    }

    // 6. Buildings / Chimney / Tent / Watchtower / Windmill hit
    if (this.tier >= 1 && lx >= 105 && lx <= 139 && ly >= getGroundY(121) - 34 && ly <= getGroundY(121) + 2) {
      const by = getGroundY(121);
      this.chimneyPuffs.push({ x: 130, y: by - 30, age: 0, maxAge: 2.1, isRing: true });
      this.chimneyPuffs.push({ x: 131, y: by - 32, age: 0.2, maxAge: 2.2, isRing: true });
      this.spawnHearthSparks(130, by - 30, 5);
      if (this.chimneyPuffs.length > 16) this.chimneyPuffs.splice(0, this.chimneyPuffs.length - 16);
      this.lanternPulseTimer = 2.0;
      return {
        hitZone: 'building',
        hitEntity: 'environment',
        reactionNote: 'Warm smoke rings and bright embers curled out of the cabin chimney.',
      };
    }

    if (this.tier >= 2 && lx >= 46 && lx <= 69 && ly >= getGroundY(57) - 19 && ly <= getGroundY(57) + 2) {
      this.lanternPulseTimer = 2.0;
      return {
        hitZone: 'building',
        hitEntity: 'environment',
        reactionNote: 'Warm glass lamps pulsed gently inside the arched greenhouse.',
      };
    }

    if (this.tier >= 4 && lx >= 88 && lx <= 105 && ly >= getGroundY(96) - 48 && ly <= getGroundY(96) - 6) {
      this.lanternPulseTimer = 2.4;
      return {
        hitZone: 'building',
        hitEntity: 'environment',
        reactionNote: 'The watchtower beacon flared brightly across the glass dome.',
      };
    }

    if (this.tier >= 3 && lx >= 170 && lx <= 193 && ly >= getGroundY(180) - 38 && ly <= getGroundY(180) + 2) {
      this.windImpulse = 1.45;
      this.breezeRipple = { x: 180, y: getGroundY(180) - 22, age: 0, maxAge: 1.4, dir: 1 };
      this.windGustWave = { x: 170, dir: 1, age: 0, maxAge: 1.1 };
      return {
        hitZone: 'building',
        hitEntity: 'environment',
        reactionNote: 'A crisp gust spun the stone windmill sails smoothly.',
      };
    }

    if (lx >= 65 && lx <= 87 && ly >= getGroundY(76) - 16 && ly <= getGroundY(76) + 2) {
      this.lanternPulseTimer = 2.0;
      return {
        hitZone: 'building',
        hitEntity: 'environment',
        reactionNote: 'The lantern tent glowed warmer along the mossy ridge.',
      };
    }

    // 7. Trees / Open Sky / Glass Dome hit -> Wind gust wave + foliage shower + startle perched birds!
    if (weather.atmosphereMode === 'radiant' && weather.fireflies && ly < 78) {
      this.fireflyAttract = { x: lx, y: ly, timer: 2.2, maxTimer: 2.2 };
      this.windImpulse = (lx < DOME_CX ? 1 : -1) * 0.65;
      return {
        hitZone: 'sky',
        hitEntity: 'environment',
        reactionNote: 'Twilight fireflies drifted warmly toward your tap beneath the glass.',
      };
    }

    const dir: 1 | -1 = lx < DOME_CX ? 1 : -1;
    this.windImpulse = dir * 1.25;
    this.breezeRipple = {
      x: lx,
      y: Math.min(ly, 82),
      age: 0,
      maxAge: 1.35,
      dir,
    };
    this.windGustWave = {
      x: lx,
      dir,
      age: 0,
      maxAge: 1.4,
    };

    const season = evolution?.season;
    const showerX = lx < 85 ? 48 : lx > 160 ? 192 : lx;
    const showerY = Math.min(getGroundY(showerX) - 18, Math.max(46, ly));
    this.spawnFoliageShower(showerX, showerY, season, 8);
    this.startlePerchedBirds(weather);

    const showerWord =
      season === 'winter'
        ? 'soft snow puffs'
        : season === 'autumn'
          ? 'tumbling autumn leaves'
          : season === 'spring'
            ? 'bright spring petals'
            : 'rustling pine needles';

    return {
      hitZone: 'sky',
      hitEntity: 'environment',
      reactionNote: `A fresh wind gust rippled across the grass, shaking loose ${showerWord}.`,
    };
  }

  private buildCompanionGreeting(
    weather: WeatherState,
    decay?: DecayState,
    evolution?: TerrariumEvolution,
    isToughDay = false
  ): string {
    const c = this.companion;
    const action =
      c.species === 'owl'
        ? 'fluttered its bright wings'
        : c.species === 'cat'
          ? 'purred softly and nudged the lantern'
          : c.species === 'sprout'
            ? 'did a happy spin-hop and wiggled its dew leaves'
            : 'pounced happily and wagged its bright tail';

    const daylight = evolution?.daylightPhase ?? 'afternoon';
    const timePhrase =
      daylight === 'morning'
        ? 'Quiet morning'
        : daylight === 'afternoon'
          ? 'Steady afternoon'
          : daylight === 'dusk'
            ? 'Warm dusk'
            : 'Still night';

    if (decay?.isRestoring) {
      return `${c.name} ${action}—glad you’re back to relight the camp together.`;
    }
    if (decay?.stage === 'ruins') {
      return `${c.name} blinked awake by the ash pit and ${action}—one check-in sparks the fire.`;
    }
    if (decay?.stage === 'weathered' || decay?.stage === 'quiet_overgrowth') {
      return `${c.name} ${action} from the cobblestone path—no rush, just glad to see you.`;
    }
    if (isToughDay) {
      return `${c.name} ${action} beside the lantern—take it slow, one small thing is enough today.`;
    }
    if (weather.skyCondition === 'storm' || weather.skyCondition === 'drizzle') {
      return `${timePhrase} in the rain—${c.name} ${action} and stayed close by your hearth.`;
    }
    if (weather.atmosphereMode === 'radiant') {
      return `${timePhrase} under glowing lanterns—${c.name} ${action} while fireflies drifted past.`;
    }
    if (c.bondPoints >= 50) {
      return `${timePhrase} at camp—${c.name} ${action}, right in step with your rhythm.`;
    }
    return `${timePhrase} under ${weather.skyCondition === 'clear' ? 'clear skies' : 'soft clouds'}—${c.name} ${action}!`;
  }

  private describeVillagerState(
    v: VillagerEntity,
    weather: WeatherState,
    bloomsActive: boolean
  ): string {
    if (v.state === 'restoring') {
      return `The ${v.name} is sweeping moss off the stones and relighting the camp.`;
    }
    if (v.role === 'gardener' && bloomsActive) {
      return 'The Gardener is checking fresh post-rain sprouts and mushrooms.';
    }
    if (v.hasUmbrella) {
      return `The ${v.name} is hurrying along the cobblestones under a bright umbrella.`;
    }
    if (v.state === 'campfire') {
      return `The ${v.name} is warming hands beside the crackling clearing fire.`;
    }
    if (v.state === 'resting') {
      return `The ${v.name} is taking a slow, cozy recharge break by the hearth.`;
    }
    if (v.onTowerDeck) {
      return 'The Lantern Keeper is watching the horizon from the tower deck.';
    }
    if (v.role === 'stroller' && this.tier >= 3 && Math.abs(v.x - LANDMARKS.pondCenterX) <= 18) {
      return 'The Bridge Stroller paused on the stone arch to watch the pond.';
    }
    if (bloomsActive) {
      return `The ${v.name} smiled at the wildflowers blooming after the rain.`;
    }
    if (weather.campVitalityMode === 'thriving') {
      return `The ${v.name} waved warmly while exploring the thriving moss paths.`;
    }
    return `The ${v.name} waved back along the terrarium trail.`;
  }

  private describeAnimalState(a: AnimalEntity, weather: WeatherState): string {
    if (a.kind === 'deer') {
      return 'The Woodland Deer lifted its bright antlers calmly in the clearing.';
    }
    if (a.kind === 'fox') {
      if (a.state === 'sheltering') {
        return this.tier >= 1
          ? 'The Fox is curled up dry beneath the cabin awning.'
          : 'The Fox tucked snugly beneath the lantern tent flap.';
      }
      if (a.state === 'curled') {
        return 'The Fox wagged its bright tail tip while napping on the moss.';
      }
      return 'The Fox is trotting playfully along the mossy ridge.';
    }
    if (a.kind === 'camp_dog') {
      if (a.state === 'sheltering') {
        return 'The Camp Dog is resting dry beneath the cabin eaves.';
      }
      return 'The Camp Dog trotted happily over with a wagging tail.';
    }
    if (a.state === 'sheltering') {
      return `The ${a.name} tucked safely under the roof eaves out of the rain.`;
    }
    if (weather.skyCondition === 'clear') {
      return `The ${a.name} trilled a bright note and swooped across the clear glass dome.`;
    }
    return `The ${a.name} hopped on the roof and chirped cheerfully.`;
  }

  private spawnHearthSparks(cx: number, cy: number, count = 8): void {
    for (let i = 0; i < count; i += 1) {
      this.hearthSparks.push({
        x: cx + (this.rng() - 0.5) * 5,
        y: cy,
        vx: (this.rng() - 0.5) * 14 + this.windStrength * 5,
        vy: -18 - this.rng() * 16,
        age: 0,
        maxAge: 0.8 + this.rng() * 0.55,
      });
    }
    if (this.hearthSparks.length > 26) {
      this.hearthSparks.splice(0, this.hearthSparks.length - 26);
    }
  }

  private maybeSpawnFootstepPuddleSplash(x: number, y: number): boolean {
    if (this.groundMoisture < 0.35) return false;
    for (const basin of PUDDLE_BASINS) {
      const hw = getPuddleHalfWidth(basin, this.groundMoisture);
      if (hw <= 0) continue;
      if (Math.abs(x - basin.x) <= hw) {
        this.splashes.push({
          x: Math.round(x),
          y: Math.round(y),
          age: 0,
          maxAge: 0.36,
          isPond: false,
          isFootstep: true,
        });
        this.pondRipples.push({
          x: Math.round(x),
          y: Math.round(y),
          age: 0,
          maxAge: 0.72,
          maxRadius: Math.min(5, hw),
        });
        if (this.splashes.length > 24) this.splashes.shift();
        if (this.pondRipples.length > 10) this.pondRipples.shift();
        return true;
      }
    }
    return false;
  }

  private getShelterX(role: VillagerRole): number {
    if (this.tier === 0) return LANDMARKS.tentFlapX;
    if (role === 'gardener' && this.tier >= 2) return LANDMARKS.greenhouseDoorX;
    if (role === 'keeper' && this.tier >= 4) return LANDMARKS.watchtowerX;
    if (role === 'explorer') return LANDMARKS.tentFlapX;
    return LANDMARKS.cabinDoorX;
  }

  private shouldUseUmbrella(role: VillagerRole, weather: WeatherState): boolean {
    if (weather.skyCondition === 'drizzle') {
      return role === 'explorer' || role === 'stroller' || role === 'gardener';
    }
    if (weather.skyCondition === 'storm') {
      return role === 'stroller' || (this.tier === 0 && role === 'explorer');
    }
    return false;
  }

  private shouldGoIndoors(
    role: VillagerRole,
    weather: WeatherState,
    decay?: DecayState,
    idx = 0
  ): boolean {
    if (decay && !decay.isRestoring) {
      if (decay.decayLevel >= 0.85) return true;
      if (decay.decayLevel >= 0.55) return idx > 0;
      if (decay.decayLevel >= 0.2 && idx > 1) return true;
    }

    if (weather.skyCondition === 'storm') {
      if (this.tier === 0) return false;
      return role === 'builder' || role === 'gardener' || role === 'keeper' || role === 'explorer';
    }
    if (weather.skyCondition === 'drizzle') {
      return role === 'builder' || role === 'keeper';
    }
    if (weather.campVitalityMode === 'resting') {
      if (this.tier === 0) return false;
      return role === 'builder' || role === 'gardener' || role === 'stroller';
    }
    return false;
  }

  private pickRepairTarget(): number {
    const spots: number[] = [LANDMARKS.tentFlapX + 4, LANDMARKS.campfireX];
    if (this.tier >= 1) spots.push(LANDMARKS.cabinDoorX);
    if (this.tier >= 2) spots.push(LANDMARKS.greenhouseDoorX + 3);
    if (this.tier >= 3) spots.push(LANDMARKS.pondCenterX, LANDMARKS.windmillX - 3);
    return spots[Math.floor(this.rng() * spots.length)];
  }

  private onWeatherShift(weather: WeatherState, decay?: DecayState, isToughDay = false): void {
    const isRainy = weather.skyCondition === 'drizzle' || weather.skyCondition === 'storm';
    const isRestoring = decay?.isRestoring ?? false;
    const isRadiantCampfire =
      weather.atmosphereMode === 'radiant' && !isRainy && weather.campVitalityMode !== 'resting';

    const c = this.companion;
    if (isRestoring) {
      c.state = 'restoring_help';
      c.targetX = this.pickRepairTarget();
      c.targetY = getWalkSurfaceY(c.targetX, this.tier);
      c.stateTimer = 2.0;
    } else if (decay && decay.stage === 'ruins') {
      c.state = 'ruins_nap';
      c.targetX = LANDMARKS.campfireX - 7;
      c.targetY = getWalkSurfaceY(c.targetX, this.tier);
      c.stateTimer = 4.0;
    } else if (decay && (decay.stage === 'quiet_overgrowth' || decay.stage === 'weathered')) {
      c.state = 'waiting_path';
      c.targetX = 76;
      c.targetY = getWalkSurfaceY(c.targetX, this.tier);
      c.stateTimer = 4.0;
    } else if (isToughDay) {
      c.state = 'hearth_comfort';
      c.targetX = this.tier >= 1 ? LANDMARKS.campfireX + 8 : LANDMARKS.campfireX + 6;
      c.targetY = getWalkSurfaceY(c.targetX, this.tier);
      c.emote = 'heart';
      c.emoteTimer = 3.0;
      c.stateTimer = 5.0;
    } else if (weather.atmosphereMode === 'radiant' && !isRainy) {
      c.state = 'firefly_chase';
      c.targetX = 90 + Math.round((this.rng() - 0.5) * 32);
      c.targetY = getWalkSurfaceY(c.targetX, this.tier);
      c.stateTimer = 3.0;
    } else if (this.groundMoisture >= 0.35 && weather.skyCondition !== 'storm') {
      const basin = PUDDLE_BASINS[Math.floor(this.rng() * PUDDLE_BASINS.length)];
      c.state = 'puddle_splash';
      c.targetX = basin.x;
      c.targetY = getWalkSurfaceY(basin.x, this.tier);
      c.stateTimer = 3.0;
    } else {
      c.state = 'trotting';
      c.targetX = this.pickCompanionExploreX();
      c.targetY = getWalkSurfaceY(c.targetX, this.tier);
      c.stateTimer = 2.4;
    }

    this.villagers.forEach((v, idx) => {
      v.hasUmbrella = this.shouldUseUmbrella(v.role, weather);

      if (isRestoring && idx < 2 && weather.skyCondition !== 'storm') {
        v.indoors = false;
        v.onTowerDeck = false;
        v.state = 'restoring';
        v.targetX = this.pickRepairTarget();
        v.stateTimer = 2.5 + this.rng() * 2;
        return;
      }

      if (this.shouldGoIndoors(v.role, weather, decay, idx)) {
        v.onTowerDeck = false;
        if (!v.indoors) {
          v.state = 'sheltering';
          v.targetX = this.getShelterX(v.role);
          v.stateTimer = 4;
        }
        return;
      }

      if (v.indoors) {
        v.indoors = false;
        v.x = this.getShelterX(v.role);
      }

      if (v.role === 'keeper' && this.tier >= 4 && !isRainy) {
        v.onTowerDeck = true;
        v.x = LANDMARKS.watchtowerX;
        v.y = getGroundY(LANDMARKS.watchtowerX) - 31;
        v.state = weather.campVitalityMode === 'resting' ? 'resting' : 'working';
        v.stateTimer = 3;
        return;
      }

      v.onTowerDeck = false;

      if (isRadiantCampfire && idx < 3) {
        v.state = 'campfire';
        v.targetX = CAMPFIRE_SLOTS[idx % CAMPFIRE_SLOTS.length];
        v.stateTimer = 6 + this.rng() * 4;
      } else if (weather.campVitalityMode === 'resting' && !isRainy) {
        v.state = 'resting';
        v.targetX = idx === 0 ? LANDMARKS.tentFlapX + 8 : LANDMARKS.cabinDoorX - 6;
        v.stateTimer = 5 + this.rng() * 4;
      } else {
        v.state = 'walking';
        v.targetX = this.pickWalkTarget(v.role);
        v.stateTimer = 2 + this.rng() * 3;
      }
    });

    for (const a of this.animals) {
      if (isRainy) {
        a.state = 'sheltering';
        if (a.kind === 'fox') {
          a.targetX = this.tier >= 1 ? LANDMARKS.cabinAwningX : LANDMARKS.tentFlapX - 2;
          a.targetY = getGroundY(a.targetX);
        } else if (a.kind === 'camp_dog' || a.kind === 'deer') {
          a.targetX = LANDMARKS.cabinRightAwningX;
          a.targetY = getGroundY(a.targetX);
        } else if (a.kind === 'songbird') {
          a.targetX = this.tier >= 1 ? 109 : 72;
          a.targetY = this.tier >= 1 ? getGroundY(121) - 16 : getGroundY(76) - 8;
        } else {
          a.targetX = this.tier >= 3 ? 174 : 132;
          a.targetY = this.tier >= 3 ? getGroundY(180) - 22 : getGroundY(121) - 16;
        }
        a.stateTimer = 4;
      } else if (a.state === 'sheltering') {
        a.state =
          a.kind === 'fox' || a.kind === 'camp_dog' || a.kind === 'deer' ? 'trotting' : 'perched';
        a.stateTimer = 1.2 + this.rng() * 2;
      }
    }
  }

  private pickWalkTarget(role: VillagerRole): number {
    const r = this.rng();
    if (this.tier === 0) {
      return 56 + Math.round(r * 54);
    }
    switch (role) {
      case 'gardener':
        return this.tier >= 2 ? 48 + Math.round(r * 38) : 64 + Math.round(r * 62);
      case 'stroller':
        return this.tier >= 3 ? 128 + Math.round(r * 58) : 92 + Math.round(r * 58);
      case 'builder':
        return 86 + Math.round(r * 56);
      case 'keeper':
        return 82 + Math.round(r * 46);
      case 'explorer':
      default: {
        const maxX = this.tier >= 3 ? LANDMARKS.walkMaxX - 6 : 142;
        return 56 + Math.round(r * (maxX - 56));
      }
    }
  }

  private pickCompanionExploreX(): number {
    const r = this.rng();
    if (this.tier >= 3) {
      return 56 + Math.round(r * 116);
    }
    if (this.tier >= 1) {
      return 60 + Math.round(r * 80);
    }
    return 60 + Math.round(r * 52);
  }

  private getOwlPerches(): Array<[number, number]> {
    const perches: Array<[number, number]> = [
      [48, getGroundY(48) - 21],
      [76, getGroundY(76) - 14],
    ];
    if (this.tier >= 1) perches.push([121, getGroundY(121) - 25]);
    if (this.tier >= 2) perches.push([56, getGroundY(56) - 16]);
    if (this.tier >= 3) perches.push([180, getGroundY(180) - 29]);
    if (this.tier >= 4) perches.push([96, getGroundY(96) - 44]);
    return perches;
  }

  private stepCompanion(
    dt: number,
    weather: WeatherState,
    decay?: DecayState,
    isToughDay = false
  ): void {
    const c = this.companion;
    c.animPhase += dt * 7.2;

    if (c.emoteTimer > 0) {
      c.emoteTimer = Math.max(0, c.emoteTimer - dt);
      if (c.emoteTimer === 0) c.emote = null;
    }
    if (c.affectionTimer > 0) {
      c.affectionTimer = Math.max(0, c.affectionTimer - dt);
    }
    if (c.puddleSplashCooldown > 0) {
      c.puddleSplashCooldown = Math.max(0, c.puddleSplashCooldown - dt);
    }

    // Snappy squash-and-stretch hop physics scaled for 240x156
    if (c.hopOffset < 0 || c.hopVel !== 0) {
      c.hopOffset += c.hopVel * dt;
      c.hopVel += 135 * dt;
      if (c.hopOffset >= 0) {
        c.hopOffset = 0;
        c.hopVel = 0;
      }
    }

    const isRestoring = decay?.isRestoring ?? false;
    const isRuins = decay ? !isRestoring && decay.stage === 'ruins' : false;
    const isWaitingAway =
      decay ? !isRestoring && (decay.stage === 'quiet_overgrowth' || decay.stage === 'weathered') : false;

    if (isRuins) {
      c.state = 'ruins_nap';
      c.targetX = LANDMARKS.campfireX - 7;
      const dx = c.targetX - c.x;
      if (Math.abs(dx) > 1.0) {
        c.facing = dx > 0 ? 1 : -1;
        c.x += Math.sign(dx) * Math.min(Math.abs(dx), 11 * dt);
      } else {
        c.x = c.targetX;
        c.facing = 1;
        c.stateTimer -= dt;
        if (c.stateTimer <= 0) {
          c.emote = 'zzz';
          c.emoteTimer = 1.9;
          c.stateTimer = 5.5 + this.rng() * 3.0;
        }
      }
      c.y = getWalkSurfaceY(Math.round(c.x), this.tier);
      return;
    }

    if (isRestoring) {
      c.state = 'restoring_help';
      const dx = c.targetX - c.x;
      if (Math.abs(dx) > 1.6) {
        c.facing = dx > 0 ? 1 : -1;
        c.x += Math.sign(dx) * Math.min(Math.abs(dx), 21 * dt);
        if (c.hopOffset === 0 && this.rng() < dt * 1.4) {
          c.hopVel = -26;
        }
      } else {
        c.stateTimer -= dt;
        if (this.rng() < dt * 2.2) {
          this.spawnCompanionSparkles(c.x, c.y - 5, 2);
        }
        if (c.emote === null && this.rng() < dt * 1.6) {
          c.emote = 'sparkle';
          c.emoteTimer = 1.4;
        }
        if (c.stateTimer <= 0) {
          c.targetX = this.pickRepairTarget();
          c.stateTimer = 2.0 + this.rng() * 1.5;
        }
      }
      c.y = getWalkSurfaceY(Math.round(c.x), this.tier);
      return;
    }

    if (isWaitingAway) {
      c.state = 'waiting_path';
      c.targetX = 76;
      const dx = c.targetX - c.x;
      if (Math.abs(dx) > 1.0) {
        c.facing = dx > 0 ? 1 : -1;
        c.x += Math.sign(dx) * Math.min(Math.abs(dx), 12 * dt);
      } else {
        c.x = c.targetX;
        c.facing = 1;
      }
      c.y = getWalkSurfaceY(Math.round(c.x), this.tier);
      return;
    }

    if (isToughDay) {
      c.state = 'hearth_comfort';
      const comfortX = this.tier >= 1 ? LANDMARKS.campfireX + 8 : LANDMARKS.campfireX + 6;
      const dx = comfortX - c.x;
      if (Math.abs(dx) > 1.2) {
        c.facing = dx > 0 ? 1 : -1;
        c.x += Math.sign(dx) * Math.min(Math.abs(dx), 16 * dt);
      } else {
        c.x = comfortX;
        c.facing = -1;
        c.stateTimer -= dt;
        if (c.stateTimer <= 0) {
          c.emote = 'heart';
          c.emoteTimer = 2.4;
          c.stateTimer = 5.0 + this.rng() * 3.0;
        }
      }
      c.y = getWalkSurfaceY(Math.round(c.x), this.tier);
      return;
    }

    if (weather.skyCondition === 'storm') {
      const shelterX = this.tier >= 1 ? LANDMARKS.cabinAwningX : LANDMARKS.tentFlapX;
      const dx = shelterX - c.x;
      if (Math.abs(dx) > 1.2) {
        c.facing = dx > 0 ? 1 : -1;
        c.x += Math.sign(dx) * Math.min(Math.abs(dx), 21 * dt);
      } else {
        c.x = shelterX;
        c.state = 'curled';
      }
      c.y = getWalkSurfaceY(Math.round(c.x), this.tier);
      return;
    }

    // Owl swooping gracefully between tree branches & cabin roofs when exploring
    if (c.species === 'owl') {
      if (c.state === 'perched' || c.state === 'curled') {
        c.stateTimer -= dt;
        if (c.stateTimer <= 0) {
          const perches = this.getOwlPerches();
          const chosen = perches[Math.floor(this.rng() * perches.length)];
          c.state = 'trotting';
          c.targetX = chosen[0];
          c.targetY = chosen[1];
          c.stateTimer = 3.5;
        }
        return;
      }
      const dx = c.targetX - c.x;
      const dy = c.targetY - c.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 2.2) {
        c.x = c.targetX;
        c.y = c.targetY;
        c.state = 'perched';
        c.stateTimer = 2.8 + this.rng() * 2.8;
      } else {
        c.facing = dx >= 0 ? 1 : -1;
        const speed = weather.campVitalityMode === 'thriving' ? 28 : 22;
        const stepDist = Math.min(dist, speed * dt);
        c.x += (dx / dist) * stepDist;
        c.y += (dy / dist) * stepDist - Math.sin((dist / 80) * Math.PI) * 0.25;
      }
      return;
    }

    const speed =
      c.state === 'firefly_chase'
        ? 20.5
        : weather.campVitalityMode === 'thriving'
          ? 18.5
          : weather.campVitalityMode === 'resting'
            ? 11.5
            : 15.5;

    if (c.state === 'curled' || c.state === 'perched') {
      c.stateTimer -= dt;
      if (c.stateTimer <= 0) {
        if (weather.atmosphereMode === 'radiant' && weather.fireflies && this.rng() < 0.7) {
          c.state = 'firefly_chase';
          c.targetX = 72 + Math.round(this.rng() * 82);
          c.stateTimer = 3.2 + this.rng() * 2.0;
        } else if (this.groundMoisture >= 0.35 && this.rng() < 0.65) {
          const basin = PUDDLE_BASINS[Math.floor(this.rng() * PUDDLE_BASINS.length)];
          c.state = 'puddle_splash';
          c.targetX = basin.x + Math.round((this.rng() - 0.5) * 6);
          c.stateTimer = 3.0 + this.rng() * 2.0;
        } else {
          c.state = 'trotting';
          c.targetX = this.pickCompanionExploreX();
          c.stateTimer = 2.8 + this.rng() * 2.4;
        }
      }
      c.y = getWalkSurfaceY(Math.round(c.x), this.tier);
      return;
    }

    const dx = c.targetX - c.x;
    if (Math.abs(dx) <= 1.5) {
      c.x = c.targetX;
      if (c.state === 'firefly_chase') {
        if (c.hopOffset === 0) c.hopVel = -29;
        c.emote = 'sparkle';
        c.emoteTimer = 1.3;
        c.targetX = 68 + Math.round(this.rng() * 88);
        c.stateTimer -= 1.2;
        if (c.stateTimer <= 0) {
          c.state = 'curled';
          c.stateTimer = 2.2 + this.rng() * 2.0;
        }
      } else if (c.state === 'puddle_splash') {
        if (c.hopOffset === 0) c.hopVel = -26;
        this.maybeSpawnFootstepPuddleSplash(c.x, c.y);
        c.state = 'trotting';
        c.targetX = this.pickCompanionExploreX();
        c.stateTimer = 2.4 + this.rng() * 2.0;
      } else {
        c.state = 'curled';
        c.stateTimer = 2.4 + this.rng() * 2.8;
      }
    } else {
      c.facing = dx > 0 ? 1 : -1;
      c.x = Math.max(
        LANDMARKS.walkMinX,
        Math.min(LANDMARKS.walkMaxX, c.x + Math.sign(dx) * Math.min(Math.abs(dx), speed * dt))
      );
      if (c.species === 'sprout' && c.hopOffset === 0 && this.rng() < dt * 2.4) {
        c.hopVel = -22;
      }
      if (c.puddleSplashCooldown === 0 && this.maybeSpawnFootstepPuddleSplash(c.x, c.y)) {
        c.puddleSplashCooldown = 0.45;
      }
    }

    c.y = getWalkSurfaceY(Math.round(c.x), this.tier);
  }

  private stepVillagers(dt: number, weather: WeatherState, decay?: DecayState): void {
    const isRainy = weather.skyCondition === 'drizzle' || weather.skyCondition === 'storm';
    const isRadiantCampfire =
      weather.atmosphereMode === 'radiant' && !isRainy && weather.campVitalityMode !== 'resting';
    const isRestoring = decay?.isRestoring ?? false;

    const baseSpeed =
      weather.campVitalityMode === 'thriving' || isRestoring
        ? 17.5
        : weather.campVitalityMode === 'resting'
          ? 8.0
          : 13.0;

    for (let i = 0; i < this.villagers.length; i += 1) {
      const v = this.villagers[i];
      if (v.emoteTimer > 0) {
        v.emoteTimer = Math.max(0, v.emoteTimer - dt);
        if (v.emoteTimer === 0) v.emote = null;
      }
      if (v.waveCooldown > 0) v.waveCooldown = Math.max(0, v.waveCooldown - dt);
      if (v.puddleSplashCooldown > 0) {
        v.puddleSplashCooldown = Math.max(0, v.puddleSplashCooldown - dt);
      }

      if (v.state === 'restoring') {
        const dx = v.targetX - v.x;
        if (Math.abs(dx) > 1.8) {
          v.facing = dx > 0 ? 1 : -1;
          v.x += Math.sign(dx) * Math.min(Math.abs(dx), baseSpeed * dt);
          v.walkPhase += dt * 7.5;
        } else {
          v.stateTimer -= dt;
          if (v.emote === null && this.rng() < dt * 1.4) {
            v.emote = 'sparkle';
            v.emoteTimer = 1.2;
          }
          if (v.stateTimer <= 0) {
            v.targetX = this.pickRepairTarget();
            v.stateTimer = 2.2 + this.rng() * 1.8;
          }
        }
        v.y = getWalkSurfaceY(Math.round(v.x), this.tier);
        continue;
      }

      if (v.state === 'sheltering') {
        if (v.indoors) continue;
        const speed = baseSpeed * 1.45;
        const dx = v.targetX - v.x;
        if (Math.abs(dx) <= 1.8) {
          v.x = v.targetX;
          v.indoors = true;
          v.hasUmbrella = false;
        } else {
          v.facing = dx > 0 ? 1 : -1;
          v.x += Math.sign(dx) * Math.min(Math.abs(dx), speed * dt);
          v.walkPhase += dt * 9.5;
          if (v.puddleSplashCooldown === 0 && this.maybeSpawnFootstepPuddleSplash(v.x, v.y)) {
            v.puddleSplashCooldown = 0.55;
          }
        }
        v.y = getWalkSurfaceY(Math.round(v.x), this.tier);
        continue;
      }

      if (v.onTowerDeck && this.tier >= 4) {
        v.stateTimer -= dt;
        const deckMin = LANDMARKS.watchtowerX - 3;
        const deckMax = LANDMARKS.watchtowerX + 3;
        if (v.stateTimer <= 0) {
          v.targetX = this.rng() < 0.5 ? deckMin : deckMax;
          v.stateTimer = 2.5 + this.rng() * 3;
        }
        const dx = v.targetX - v.x;
        if (Math.abs(dx) > 0.4) {
          v.facing = dx > 0 ? 1 : -1;
          v.x += Math.sign(dx) * Math.min(Math.abs(dx), 5.5 * dt);
          v.walkPhase += dt * 4.5;
        }
        v.y = getGroundY(LANDMARKS.watchtowerX) - 31;
        continue;
      }

      if (v.state === 'campfire') {
        const dx = v.targetX - v.x;
        if (Math.abs(dx) > 1.4) {
          v.facing = dx > 0 ? 1 : -1;
          v.x += Math.sign(dx) * Math.min(Math.abs(dx), baseSpeed * dt);
          v.walkPhase += dt * 6.5;
        } else {
          v.facing = LANDMARKS.campfireX >= v.x ? 1 : -1;
          v.stateTimer -= dt;
          if (v.stateTimer <= 0) {
            if (isRadiantCampfire && this.rng() < 0.72) {
              v.emote = 'sparkle';
              v.emoteTimer = 1.2;
              v.stateTimer = 4 + this.rng() * 4;
            } else {
              v.state = 'walking';
              v.targetX = this.pickWalkTarget(v.role);
              v.stateTimer = 2.5 + this.rng() * 2;
            }
          }
        }
        v.y = getWalkSurfaceY(Math.round(v.x), this.tier);
        continue;
      }

      if (v.state === 'resting') {
        const dx = v.targetX - v.x;
        if (Math.abs(dx) > 1.5) {
          v.facing = dx > 0 ? 1 : -1;
          v.x += Math.sign(dx) * Math.min(Math.abs(dx), baseSpeed * dt);
          v.walkPhase += dt * 4.5;
        } else {
          v.stateTimer -= dt;
          if (v.stateTimer <= 0) {
            v.emote = this.rng() < 0.5 ? 'tea' : 'zzz';
            v.emoteTimer = 1.8;
            v.stateTimer = 4.5 + this.rng() * 3.5;
          }
        }
        v.y = getWalkSurfaceY(Math.round(v.x), this.tier);
        continue;
      }

      if (v.state === 'working') {
        const dx = v.targetX - v.x;
        if (Math.abs(dx) > 1.5) {
          v.facing = dx > 0 ? 1 : -1;
          v.x += Math.sign(dx) * Math.min(Math.abs(dx), baseSpeed * dt);
          v.walkPhase += dt * 6.5;
        } else {
          v.stateTimer -= dt;
          if (v.emote === null && this.rng() < dt * 0.9) {
            v.emote = 'water';
            v.emoteTimer = 1.2;
          }
          if (v.stateTimer <= 0) {
            v.state = 'walking';
            v.targetX = this.pickWalkTarget(v.role);
            v.stateTimer = 2 + this.rng() * 2.5;
          }
        }
        v.y = getWalkSurfaceY(Math.round(v.x), this.tier);
        continue;
      }

      if (v.state === 'walking') {
        const speed = v.hasUmbrella ? baseSpeed * 1.35 : baseSpeed;
        const dx = v.targetX - v.x;
        if (Math.abs(dx) <= 1.5) {
          v.x = v.targetX;
          v.state = 'idling';
          v.stateTimer = isRainy ? 0.6 + this.rng() * 0.9 : 1.5 + this.rng() * 2.4;
        } else {
          v.facing = dx > 0 ? 1 : -1;
          v.x = Math.max(
            LANDMARKS.walkMinX,
            Math.min(LANDMARKS.walkMaxX, v.x + Math.sign(dx) * Math.min(Math.abs(dx), speed * dt))
          );
          v.walkPhase += dt * (v.hasUmbrella ? 9.0 : 6.8);
          if (v.puddleSplashCooldown === 0 && this.maybeSpawnFootstepPuddleSplash(v.x, v.y)) {
            v.puddleSplashCooldown = 0.6;
          }
        }
      } else {
        v.stateTimer -= dt;
        if (v.stateTimer <= 0) {
          if (isRadiantCampfire && i < 3 && this.rng() < 0.55) {
            v.state = 'campfire';
            v.targetX = CAMPFIRE_SLOTS[i % CAMPFIRE_SLOTS.length];
            v.stateTimer = 5 + this.rng() * 4;
          } else if (v.role === 'gardener' && this.tier >= 2 && !isRainy && this.rng() < 0.5) {
            v.state = 'working';
            v.targetX = LANDMARKS.greenhouseDoorX + Math.round((this.rng() - 0.5) * 10);
            v.stateTimer = 3.2 + this.rng() * 2.2;
          } else {
            v.state = 'walking';
            v.targetX = this.pickWalkTarget(v.role);
            v.stateTimer = 2 + this.rng() * 2.5;
          }
        }
      }

      v.y = getWalkSurfaceY(Math.round(v.x), this.tier);
    }

    for (let i = 0; i < this.villagers.length; i += 1) {
      const a = this.villagers[i];
      if (a.indoors || a.onTowerDeck || a.waveCooldown > 0) continue;
      for (let j = i + 1; j < this.villagers.length; j += 1) {
        const b = this.villagers[j];
        if (b.indoors || b.onTowerDeck || b.waveCooldown > 0) continue;
        if (Math.abs(a.x - b.x) < 8.5) {
          a.emote = 'wave';
          a.emoteTimer = 1.2;
          a.waveCooldown = 12;
          b.emote = 'wave';
          b.emoteTimer = 1.2;
          b.waveCooldown = 12;
        }
      }
    }
  }

  private stepAnimals(dt: number, weather: WeatherState, decay?: DecayState): void {
    const isRainy = weather.skyCondition === 'drizzle' || weather.skyCondition === 'storm';
    const isThriving = weather.campVitalityMode === 'thriving';
    const isRuins = decay ? !decay.isRestoring && decay.decayLevel >= 0.85 : false;

    for (const a of this.animals) {
      a.animPhase += dt * 7;
      if (a.emoteTimer > 0) {
        a.emoteTimer = Math.max(0, a.emoteTimer - dt);
        if (a.emoteTimer === 0) a.emote = null;
      }
      if (a.puddleSplashCooldown > 0) {
        a.puddleSplashCooldown = Math.max(0, a.puddleSplashCooldown - dt);
      }

      if (a.kind === 'fox' || a.kind === 'camp_dog' || a.kind === 'deer') {
        if (a.state === 'sheltering') {
          const dx = a.targetX - a.x;
          if (Math.abs(dx) > 1.4) {
            a.facing = dx > 0 ? 1 : -1;
            a.x += Math.sign(dx) * Math.min(Math.abs(dx), 22 * dt);
            if (a.puddleSplashCooldown === 0 && this.maybeSpawnFootstepPuddleSplash(a.x, a.y)) {
              a.puddleSplashCooldown = 0.5;
            }
          } else {
            a.x = a.targetX;
          }
          a.y = getWalkSurfaceY(Math.round(a.x), this.tier);
          continue;
        }

        if (a.state === 'trotting') {
          const speed = a.kind === 'deer' ? 10 : isThriving ? 19 : 14;
          const dx = a.targetX - a.x;
          if (Math.abs(dx) <= 1.5) {
            a.x = a.targetX;
            a.state = a.kind === 'deer' && this.rng() < 0.65 ? 'grazing' : 'curled';
            a.stateTimer = 2.8 + this.rng() * 3.5;
          } else {
            a.facing = dx > 0 ? 1 : -1;
            a.x += Math.sign(dx) * Math.min(Math.abs(dx), speed * dt);
            if (a.puddleSplashCooldown === 0 && this.maybeSpawnFootstepPuddleSplash(a.x, a.y)) {
              a.puddleSplashCooldown = 0.55;
            }
          }
        } else {
          a.stateTimer -= dt;
          if (a.stateTimer <= 0 && weather.campVitalityMode !== 'resting' && !isRuins) {
            if (a.kind === 'deer' && a.state === 'curled' && this.rng() < 0.45) {
              a.state = 'grazing';
              a.stateTimer = 2.6 + this.rng() * 2.2;
            } else {
              a.state = 'trotting';
              const minX = a.kind === 'fox' ? 54 : a.kind === 'deer' ? 132 : 94;
              const maxX =
                a.kind === 'fox' ? (this.tier >= 1 ? 130 : 102) : a.kind === 'deer' ? 188 : 182;
              a.targetX = minX + Math.round(this.rng() * (maxX - minX));
            }
          }
        }
        a.y = getWalkSurfaceY(Math.round(a.x), this.tier);
        continue;
      }

      if (a.state === 'sheltering') {
        const dx = a.targetX - a.x;
        const dy = a.targetY - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1.8) {
          a.facing = dx >= 0 ? 1 : -1;
          const stepDist = Math.min(dist, 34 * dt);
          a.x += (dx / dist) * stepDist;
          a.y += (dy / dist) * stepDist;
        } else {
          a.x = a.targetX;
          a.y = a.targetY;
        }
        continue;
      }

      if (a.state === 'flying') {
        const dx = a.targetX - a.x;
        const dy = a.targetY - a.y;
        const dist = Math.hypot(dx, dy);
        const flySpeed = isThriving ? 34 : 26;
        if (dist <= 2.4) {
          a.x = a.targetX;
          a.y = a.targetY;
          if (a.kind === 'gliding_bird' && !isRainy && this.rng() < 0.65) {
            a.targetX =
              a.x > DOME_CX ? 56 + Math.round(this.rng() * 36) : 144 + Math.round(this.rng() * 40);
            a.targetY = 26 + Math.round(this.rng() * 22);
          } else {
            a.state = 'perched';
            a.perchHopsLeft = 2;
            a.stateTimer = 1.2 + this.rng() * 1.4;
          }
        } else {
          a.facing = dx >= 0 ? 1 : -1;
          const stepDist = Math.min(dist, flySpeed * dt);
          a.x += (dx / dist) * stepDist;
          a.y += (dy / dist) * stepDist + Math.sin(this.elapsedTime * 5.5 + a.animPhase) * 0.14;
        }
      } else {
        a.stateTimer -= dt;
        if (a.stateTimer <= 0 && !isRainy && !isRuins) {
          // Songbirds hop twice while perched before launching cleanly into arched flight
          if (a.perchHopsLeft > 0) {
            a.perchHopsLeft -= 1;
            a.facing = a.facing === 1 ? -1 : 1;
            a.stateTimer = 0.75 + this.rng() * 0.7;
          } else {
            const flyChance = isThriving ? 0.8 : weather.campVitalityMode === 'resting' ? 0.25 : 0.58;
            if (this.rng() < flyChance) {
              a.state = 'flying';
              if (this.rng() < 0.55) {
                a.targetX =
                  a.x > DOME_CX
                    ? 60 + Math.round(this.rng() * 38)
                    : 142 + Math.round(this.rng() * 38);
                a.targetY = 28 + Math.round(this.rng() * 20);
              } else {
                const perches = this.getRoofPerches();
                const chosen = perches[Math.floor(this.rng() * perches.length)];
                a.targetX = chosen[0];
                a.targetY = chosen[1];
              }
            } else {
              a.perchHopsLeft = 2;
              a.stateTimer = 1.4 + this.rng() * 1.8;
            }
          }
        }
      }
    }
  }

  private getRoofPerches(): Array<[number, number]> {
    const perches: Array<[number, number]> = [[76, getGroundY(76) - 14]];
    if (this.tier >= 1) perches.push([121, getGroundY(121) - 25]);
    if (this.tier >= 2) perches.push([56, getGroundY(56) - 16]);
    if (this.tier >= 3) perches.push([180, getGroundY(180) - 29]);
    if (this.tier >= 4) perches.push([96, getGroundY(96) - 44]);
    return perches;
  }

  private stepParticles(dt: number, weather: WeatherState, evolution?: TerrariumEvolution): void {
    const isRainy = weather.skyCondition === 'drizzle' || weather.skyCondition === 'storm';
    const decay = evolution?.decay;
    const season = evolution?.season;
    const isRuins = decay ? !decay.isRestoring && decay.decayLevel >= 0.85 : false;
    const isWeathered = decay ? !decay.isRestoring && decay.decayLevel >= 0.55 : false;

    // 1. Raindrop puddle & pond splashes
    if (isRainy) {
      this.splashTimer -= dt;
      const interval = weather.skyCondition === 'storm' ? 0.1 : 0.24;
      if (this.splashTimer <= 0) {
        this.splashTimer = interval * (0.7 + this.rng() * 0.6);
        const roll = this.rng();
        if (this.groundMoisture >= 0.35 && roll < 0.48) {
          const basin = PUDDLE_BASINS[Math.floor(this.rng() * PUDDLE_BASINS.length)];
          const hw = getPuddleHalfWidth(basin, this.groundMoisture);
          const sx = basin.x + Math.round((this.rng() - 0.5) * Math.max(3, hw * 2));
          const sy = getGroundY(basin.x);
          this.splashes.push({ x: sx, y: sy, age: 0, maxAge: 0.38, isPond: false });
          this.pondRipples.push({ x: sx, y: sy, age: 0, maxAge: 0.65, maxRadius: Math.min(4, hw) });
        } else if (this.tier >= 2 && roll < 0.82) {
          const sx = 144 + Math.round(this.rng() * 25);
          const sy = getGroundY(LANDMARKS.pondCenterX);
          this.splashes.push({ x: sx, y: sy, age: 0, maxAge: 0.38, isPond: true });
          this.pondRipples.push({ x: sx, y: sy, age: 0, maxAge: 0.72, maxRadius: 4 });
        } else {
          const sx = 52 + Math.round(this.rng() * 134);
          this.splashes.push({ x: sx, y: getGroundY(sx), age: 0, maxAge: 0.34, isPond: false });
        }
        if (this.splashes.length > 26) this.splashes.shift();
        if (this.pondRipples.length > 12) this.pondRipples.shift();
      }
    }
    for (let i = 0; i < this.splashes.length; i += 1) this.splashes[i].age += dt;
    compactAged(this.splashes);

    // 2. Pond & puddle ripples + splash crowns
    if (this.tier >= 2) {
      this.pondRippleTimer -= dt;
      if (this.pondRippleTimer <= 0) {
        this.pondRippleTimer = 1.6 + this.rng() * 2.0;
        const rx = 146 + Math.round(this.rng() * 22);
        const ry = getGroundY(LANDMARKS.pondCenterX) + (this.rng() < 0.5 ? 0 : 1);
        this.pondRipples.push({ x: rx, y: ry, age: 0, maxAge: 0.95, maxRadius: 4 });
        if (this.pondRipples.length > 12) this.pondRipples.shift();
      }
    }
    for (let i = 0; i < this.pondRipples.length; i += 1) this.pondRipples[i].age += dt;
    compactAged(this.pondRipples);

    for (let i = 0; i < this.splashCrowns.length; i += 1) this.splashCrowns[i].age += dt;
    compactAged(this.splashCrowns);

    // 3. Leaping pond fish parabola + landing splash crown
    let fishWrite = 0;
    for (let i = 0; i < this.leapingFish.length; i += 1) {
      const f = this.leapingFish[i];
      f.age += dt;
      f.vy += 112 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (!f.landed && f.vy > 0 && f.y >= f.startY) {
        f.landed = true;
        this.splashes.push({ x: Math.round(f.x), y: f.startY, age: 0, maxAge: 0.42, isPond: true });
        this.splashCrowns.push({ x: Math.round(f.x), y: f.startY, age: 0, maxAge: 0.42 });
        this.pondRipples.push({ x: Math.round(f.x), y: f.startY, age: 0, maxAge: 1.0, maxRadius: 7 });
      }
      if (f.age < f.maxAge && !f.landed) {
        this.leapingFish[fishWrite] = f;
        fishWrite += 1;
      }
    }
    this.leapingFish.length = fishWrite;

    // 4. Billowing multi-puff chimney smoke (continuous ambient + tapped rings, drifted by windStrength)
    if (this.tier >= 1 && !isRuins && (!isWeathered || decay?.isRestoring)) {
      const activeHearth =
        this.blend.hearthGlow > 0.35 &&
        (this.getIndoorsCount() > 0 ||
          weather.campVitalityMode === 'resting' ||
          isRainy ||
          this.lanternPulseTimer > 0 ||
          season === 'winter' ||
          season === 'autumn' ||
          Boolean(decay?.isRestoring));
      this.chimneyAmbientTimer -= dt;
      if (this.chimneyAmbientTimer <= 0) {
        this.chimneyAmbientTimer = activeHearth ? 0.36 + this.rng() * 0.22 : 0.72 + this.rng() * 0.35;
        const by = getGroundY(121);
        this.chimneyPuffs.push({
          x: 130 + (this.rng() - 0.5) * 1.2,
          y: by - 31,
          age: 0,
          maxAge: activeHearth ? 2.4 : 1.9,
          isRing: false,
        });
        if (this.chimneyPuffs.length > 18) this.chimneyPuffs.shift();
      }
    }
    for (let i = 0; i < this.chimneyPuffs.length; i += 1) {
      const p = this.chimneyPuffs[i];
      p.age += dt;
      p.y -= (p.isRing ? 10.5 : 8.2) * dt;
      p.x += (this.windStrength * 8.5 + Math.sin(p.age * 3.4) * 2.2) * dt;
    }
    compactAged(this.chimneyPuffs);

    // 5. Hearth embers/sparks rising along wind currents
    for (let i = 0; i < this.hearthSparks.length; i += 1) {
      const s = this.hearthSparks[i];
      s.age += dt;
      s.x += (s.vx + this.windStrength * 7) * dt;
      s.y += s.vy * dt;
      s.vy += 18 * dt;
    }
    compactAged(this.hearthSparks);

    // 6. Tactile check-in pulse sparks
    for (let i = 0; i < this.checkInSparks.length; i += 1) {
      const s = this.checkInSparks[i];
      s.age += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 15 * dt;
    }
    compactAged(this.checkInSparks);

    // 7. Active restoration sweeping/repair sparkle pixels
    if (decay?.isRestoring) {
      this.repairSparkTimer -= dt;
      if (this.repairSparkTimer <= 0) {
        this.repairSparkTimer = 0.2 + this.rng() * 0.2;
        let actor: VillagerEntity | null = null;
        for (const v of this.villagers) {
          if (v.state === 'restoring' && !v.indoors) {
            actor = v;
            if (this.rng() < 0.5) break;
          }
        }
        if (actor) {
          this.repairSparks.push({
            x: actor.x + actor.facing * 4 + (this.rng() - 0.5) * 3,
            y: actor.y - 4 - this.rng() * 5,
            vx: (this.rng() - 0.5) * 12,
            vy: -12 - this.rng() * 10,
            age: 0,
            maxAge: 0.7 + this.rng() * 0.4,
          });
          if (this.repairSparks.length > 26) this.repairSparks.shift();
        }
      }
    }
    for (let i = 0; i < this.repairSparks.length; i += 1) {
      const s = this.repairSparks[i];
      s.age += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
    compactAged(this.repairSparks);

    // 8. Ambient canopy-shed leaves (Autumn) / snow puffs (Winter) / petals (Spring) on wind gusts
    if (
      !isRuins &&
      (season === 'autumn' || season === 'winter' || season === 'spring') &&
      Math.abs(this.windStrength) > 0.42
    ) {
      this.foliageAmbientTimer -= dt;
      if (this.foliageAmbientTimer <= 0) {
        this.foliageAmbientTimer = 1.4 + this.rng() * 1.8;
        const treeXs = [44, 52, 98, 190, 198];
        const tx = treeXs[Math.floor(this.rng() * treeXs.length)];
        this.spawnFoliageShower(tx, getGroundY(tx) - 18, season, 2);
      }
    }
    for (let i = 0; i < this.shedFoliage.length; i += 1) {
      const lf = this.shedFoliage[i];
      lf.age += dt;
      if (!lf.settled) {
        lf.x += (lf.vx + this.windStrength * 9 + Math.sin(this.elapsedTime * 3.5 + lf.phase) * 4.5) * dt;
        lf.y += lf.vy * dt;
        const gy = getGroundY(Math.round(lf.x));
        if (lf.y >= gy - 1) {
          lf.y = gy - 1;
          lf.settled = true;
          lf.age = Math.max(lf.age, lf.maxAge - lf.restTimer);
        }
      }
    }
    compactAged(this.shedFoliage);

    // 9. Glass Dome Inner Condensation / Rain Droplets (2-4 droplets trickling down glass curve)
    for (let i = 0; i < this.glassDrops.length; i += 1) {
      const d = this.glassDrops[i];
      if (!isRainy) {
        d.active = false;
        continue;
      }
      if (!d.active) {
        d.cooldown -= dt;
        if (d.cooldown <= 0) {
          d.active = true;
          d.y = 26 + this.rng() * 24;
          d.speed = 4.5 + this.rng() * 3.5 + this.blend.rainIntensity * 3.0;
        }
      } else {
        d.y += d.speed * dt;
        if (d.y >= DOME_BASE_Y - 4) {
          d.active = false;
          d.cooldown = 0.8 + this.rng() * 2.4;
        }
      }
    }

    // 10. Evergreen Rank 3+ or radiant clear night occasional shooting star
    if (
      ((this.tier >= 5 && this.evergreenRank >= 3) || weather.atmosphereMode === 'radiant') &&
      weather.skyCondition === 'clear'
    ) {
      if (this.meteor) {
        this.meteor.age += dt;
        this.meteor.x += this.meteor.vx * dt;
        this.meteor.y += this.meteor.vy * dt;
        if (this.meteor.age >= this.meteor.maxAge) {
          this.meteor = null;
          this.meteorCooldown = 6.0 + this.rng() * 6.5;
        }
      } else {
        this.meteorCooldown -= dt;
        if (this.meteorCooldown <= 0) {
          this.meteor = {
            x: 58 + this.rng() * 54,
            y: 19 + this.rng() * 14,
            vx: 58 + this.rng() * 22,
            vy: 18 + this.rng() * 10,
            age: 0,
            maxAge: 0.85,
          };
        }
      }
    } else {
      this.meteor = null;
    }

    // 11. Cozy resting wisps
    if (weather.campVitalityMode === 'resting' && !isRuins) {
      this.wispTimer -= dt;
      if (this.wispTimer <= 0) {
        this.wispTimer = 1.9 + this.rng() * 1.4;
        const baseX = this.tier >= 1 ? 121 + Math.round((this.rng() - 0.5) * 10) : 76;
        const baseY = this.tier >= 1 ? getGroundY(121) - 27 : getGroundY(76) - 16;
        this.restingWisps.push({
          x: baseX,
          y: baseY,
          age: 0,
          maxAge: 2.2,
          kind: this.rng() < 0.5 ? 'zzz' : 'tea',
        });
        if (this.restingWisps.length > 6) this.restingWisps.shift();
      }
    }
    for (let i = 0; i < this.restingWisps.length; i += 1) this.restingWisps[i].age += dt;
    compactAged(this.restingWisps);

    // 12. Tap-to-interact ripples
    for (let i = 0; i < this.tapEffects.length; i += 1) this.tapEffects[i].age += dt;
    compactAged(this.tapEffects);

    // 13. Butterflies fluttering over flowers
    const butterfliesActive =
      (!decay || decay.isRestoring || decay.decayLevel < 0.55) &&
      weather.skyCondition !== 'storm' &&
      ((weather.campVitalityMode === 'thriving' && weather.skyCondition === 'clear') ||
        this.hasPostRainBlooms(weather, decay) ||
        (season === 'spring' && weather.skyCondition === 'clear'));
    if (butterfliesActive) {
      for (const b of this.butterflies) {
        b.phase += dt * 3.8;
        b.x = b.baseX + Math.sin(b.phase * 0.7) * 12;
        b.y = b.baseY + Math.cos(b.phase * 1.1) * 6;
      }
    }
  }
}
