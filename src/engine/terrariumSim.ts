import type {
  CompanionProfile,
  CompanionSpecies,
  DecayState,
  Pillar,
  Season,
  TerrariumEvolution,
  WeatherState,
} from '../types/models';

export const TERRARIUM_W = 160;
export const TERRARIUM_H = 104;

// Glass dome geometry inside the 160x104 logical pixel grid
export const DOME_CX = 80;
export const DOME_RX = 57;
export const DOME_ARCH_CY = 46;
export const DOME_ARCH_RY = 37;
export const DOME_BASE_Y = 85;

// Landmark anchors in logical pixel coordinates
export const LANDMARKS = {
  walkMinX: 33,
  walkMaxX: 126,
  greenhouseDoorX: 37,
  tentFlapX: 50,
  campfireX: 60,
  watchtowerX: 62,
  cabinAwningX: 73,
  cabinDoorX: 79,
  cabinRightAwningX: 85,
  bridgeStartX: 96,
  bridgeEndX: 110,
  pondCenterX: 103,
  windmillX: 118,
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
  { id: 'puddle-greenhouse', x: 42, maxHalfW: 4, label: 'by the greenhouse' },
  { id: 'puddle-clearing', x: 67, maxHalfW: 4, label: 'along the cobblestone path' },
  { id: 'puddle-cabin', x: 88, maxHalfW: 4, label: 'past the cabin' },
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
 * Terrain surface contour inside the glass jar (y coordinate of top moss pixel).
 */
export function getGroundY(x: number): number {
  const norm = (x - DOME_CX) / DOME_RX;
  const leftHill = Math.exp(-Math.pow((x - 42) / 22, 2)) * 3.5;
  const centerHill = Math.exp(-Math.pow((x - 76) / 20, 2)) * 4.5;
  const pondDip = Math.exp(-Math.pow((x - 103) / 10, 2)) * -2.2;
  const rightHill = Math.exp(-Math.pow((x - 122) / 16, 2)) * 3.8;
  const edgeCurve = Math.min(2, norm * norm * 1.8);
  return Math.round(70 - leftHill - centerHill - pondDip - rightHill + edgeCurve);
}

/**
 * Walkable surface Y coordinate accounting for the Tier 3+ arched stone bridge
 * spanning over the pond (x = 96..110).
 */
export function getWalkSurfaceY(x: number, tier: number): number {
  if (tier >= 3 && x >= LANDMARKS.bridgeStartX && x <= LANDMARKS.bridgeEndX) {
    const pondY = getGroundY(LANDMARKS.pondCenterX);
    if (x >= 99 && x <= 107) {
      return pondY - 2;
    }
    return pondY - 1;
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
export type AnimalState = 'trotting' | 'curled' | 'perched' | 'flying' | 'sheltering';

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

const MAX_DT_SECONDS = 0.05;
const BLEND_RATE = 2.2;
const CAMPFIRE_SLOTS = [55, 64, 67, 52, 71] as const;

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
  public tapEffects: TapEffect[] = [];
  public restingWisps: RestingWisp[] = [];
  public butterflies: ButterflyEntity[] = [];
  public leapingFish: LeapingFish[] = [];
  public chimneyPuffs: ChimneyPuff[] = [];
  public hearthSparks: HearthSpark[] = [];
  public checkInSparks: CheckInSpark[] = [];
  public repairSparks: RepairSpark[] = [];
  public meteor: MeteorStreak | null = null;
  public breezeRipple: BreezeRipple | null = null;
  public fireflyAttract: FireflyAttract | null = null;

  private rng: () => number;
  private splashTimer = 0;
  private pondRippleTimer = 1.2;
  private wispTimer = 1.6;
  private repairSparkTimer = 0.5;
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
    const startX = 56;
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
      { baseX: 40, baseY: 56, x: 40, y: 56, phase: 0.4 },
      { baseX: 88, baseY: 54, x: 88, y: 54, phase: 2.3 },
      { baseX: 124, baseY: 58, x: 124, y: 58, phase: 4.1 },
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
      this.companion.hopVel = -16;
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
        startX: 54,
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
        startX: 77,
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
        startX: 39,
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
        startX: 102,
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
        ? getGroundY(LANDMARKS.watchtowerX) - 21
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
        x: 78,
        y: getGroundY(80) - 16,
      });
    }
    if (clamped >= 3) {
      desiredAnimals.push({
        id: 'a-gliding-bird',
        kind: 'gliding_bird',
        name: 'Swift',
        x: 112,
        y: 30,
      });
    }
    if (clamped >= 4) {
      desiredAnimals.push({
        id: 'a-camp-dog',
        kind: 'camp_dog',
        name: 'Camp Dog',
        x: 88,
        y: getGroundY(88),
      });
    }
    // Evergreen Rank 2+: extra gliding orchard songbird
    if (clamped >= 5 && clampedRank >= 2) {
      desiredAnimals.push({
        id: 'a-orchard-bird',
        kind: 'gliding_bird',
        name: 'Orchard Finch',
        x: 44,
        y: 26,
      });
    }
    // Evergreen Rank 4+: rare wandering woodland deer visitor
    if (clamped >= 5 && clampedRank >= 4) {
      desiredAnimals.push({
        id: 'a-woodland-deer',
        kind: 'deer',
        name: 'Woodland Deer',
        x: 116,
        y: getGroundY(116),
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
        puddleSplashCooldown: 0,
        emote: null,
        emoteTimer: 0,
      };
    });
  }

  public getPopulationSummary(): { residents: number; animals: number } {
    return {
      residents: this.villagers.length,
      animals: this.animals.length + 1, // Includes the named Terrarium Companion
    };
  }

  public getIndoorsCount(): number {
    return this.villagers.filter((v) => v.indoors).length;
  }

  public getUmbrellaCount(): number {
    return this.villagers.filter((v) => v.hasUmbrella && !v.indoors).length;
  }

  public isCampfireLit(weather: WeatherState, decay?: DecayState): boolean {
    if (decay && decay.isRestoring) return true;
    if (decay && decay.decayLevel >= 0.85) return false;
    if (weather.skyCondition === 'storm') return false;
    return weather.atmosphereMode === 'radiant' || weather.campVitalityMode === 'resting';
  }

  /**
   * Emits a crisp rising sparkle/ember burst from the matching landmark zone
   * when the user logs a pillar score or completes a habit on the Today tab,
   * and perks up a nearby outdoor resident.
   */
  public triggerCheckInPulse(pillar: Pillar): void {
    let originX: number = LANDMARKS.campfireX;
    let originY: number = getGroundY(LANDMARKS.campfireX) - 3;

    if (pillar === 'physical') {
      originX = this.tier >= 1 ? LANDMARKS.cabinDoorX : LANDMARKS.tentFlapX;
      originY = getGroundY(originX) - (this.tier >= 1 ? 10 : 7);
    } else if (pillar === 'mental') {
      originX =
        this.tier >= 2
          ? LANDMARKS.greenhouseDoorX
          : this.tier >= 1
            ? LANDMARKS.cabinDoorX - 4
            : LANDMARKS.tentFlapX;
      originY = getGroundY(originX) - 8;
    } else {
      originX = LANDMARKS.campfireX;
      originY = getGroundY(originX) - 3;
    }

    for (let i = 0; i < 9; i += 1) {
      const spread = (i - 4) * 1.15;
      this.checkInSparks.push({
        x: originX + spread * 0.7 + (this.rng() - 0.5) * 2,
        y: originY + (this.rng() - 0.5) * 2,
        vx: spread * 1.4 + (this.rng() - 0.5) * 4,
        vy: -13 - this.rng() * 11,
        age: 0,
        maxAge: 0.85 + this.rng() * 0.45,
        pillar,
      });
    }
    if (this.checkInSparks.length > 24) {
      this.checkInSparks = this.checkInSparks.slice(-24);
    }

    this.lanternPulseTimer = Math.max(this.lanternPulseTimer, 1.6);

    // Perk up nearest outdoor villager with a happy sparkle emote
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
      nearest.emoteTimer = 1.8;
    }

    // Companion reacts warmly to every check-in / habit pulse
    this.triggerCompanionCheckInReaction(false);
  }

  /**
   * Companion responds immediately to user check-ins or return-from-ruins restoration.
   */
  public triggerCompanionCheckInReaction(isToughDay: boolean): void {
    const c = this.companion;
    if (isToughDay) {
      c.state = 'hearth_comfort';
      c.targetX = this.tier >= 1 ? LANDMARKS.campfireX + 5 : LANDMARKS.campfireX + 3;
      c.targetY = getWalkSurfaceY(c.targetX, this.tier);
      c.emote = 'heart';
      c.emoteTimer = 2.8;
      c.affectionTimer = 1.4;
      return;
    }

    c.hopVel = -22;
    c.affectionTimer = 1.6;
    c.emote = 'heart';
    c.emoteTimer = 2.0;
    this.spawnCompanionSparkles(c.x, c.y - 4, 5);
  }

  public triggerCompanionReturnBurst(): void {
    const c = this.companion;
    c.state = 'restoring_help';
    c.hopVel = -26;
    c.affectionTimer = 2.4;
    c.emote = 'sparkle';
    c.emoteTimer = 3.0;
    c.targetX = this.pickRepairTarget();
    c.targetY = getWalkSurfaceY(c.targetX, this.tier);
    this.spawnCompanionSparkles(c.x, c.y - 4, 9);
    this.lanternPulseTimer = Math.max(this.lanternPulseTimer, 2.2);
  }

  private spawnCompanionSparkles(cx: number, cy: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      this.repairSparks.push({
        x: cx + (this.rng() - 0.5) * 4,
        y: cy + (this.rng() - 0.5) * 2,
        vx: (this.rng() - 0.5) * 14,
        vy: -11 - this.rng() * 10,
        age: 0,
        maxAge: 0.75 + this.rng() * 0.4,
      });
    }
    if (this.repairSparks.length > 24) {
      this.repairSparks = this.repairSparks.slice(-24);
    }
  }

  /**
   * Post-rain ecological payoff: fresh mushrooms, ferns/clover, and wildflowers
   * sprout near puddles & moss banks when soil is moist and skies brighten.
   */
  public hasPostRainBlooms(weather: WeatherState, decay?: DecayState): boolean {
    if (decay && !decay.isRestoring && decay.decayLevel >= 0.55) return false;
    return (
      this.groundMoisture >= 0.4 &&
      (weather.skyCondition === 'clear' || weather.skyCondition === 'partly_cloudy')
    );
  }

  /**
   * Syncs baseline moisture from 3-day weather logs without jarring jumps.
   */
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
      this.cloudOffsetNudge += this.breezeRipple.dir * 8 * dt;
      if (this.breezeRipple.age >= this.breezeRipple.maxAge) {
        this.breezeRipple = null;
      }
    }

    if (this.fireflyAttract) {
      this.fireflyAttract.timer -= dt;
      if (this.fireflyAttract.timer <= 0) {
        this.fireflyAttract = null;
      }
    }

    this.stepCompanion(dt, weather, evolution?.decay, isToughDay);
    this.stepVillagers(dt, weather, evolution?.decay);
    this.stepAnimals(dt, weather, evolution?.decay);
    this.stepParticles(dt, weather, evolution);
  }

  /**
   * Exact logical-grid (160x104) zone hit detection for responsive terrarium taps.
   */
  public handleTap(
    rawX: number,
    rawY: number,
    weather: WeatherState,
    decay?: DecayState,
    evolution?: TerrariumEvolution,
    isToughDay = false
  ): TapReactionResult {
    const lx = Math.max(24, Math.min(136, Math.round(rawX)));
    const ly = Math.max(12, Math.min(DOME_BASE_Y - 1, Math.round(rawY)));

    this.tapEffects.push({ x: lx, y: ly, age: 0, maxAge: 0.7 });
    if (this.tapEffects.length > 6) this.tapEffects.shift();

    const bloomsActive = this.hasPostRainBlooms(weather, decay);

    // 0. Named Companion direct hit (generous 11px tap radius so mobile taps feel effortless)
    const c = this.companion;
    const compDist = Math.hypot(c.x - lx, c.y - 3 + c.hopOffset - ly);
    if (compDist <= 11) {
      c.affectionTimer = 2.4;
      c.hopVel = c.state === 'ruins_nap' ? -14 : -22;
      c.emote = 'heart';
      c.emoteTimer = 2.6;
      this.spawnCompanionSparkles(c.x, c.y - 4, 5);
      return {
        hitZone: 'companion',
        hitEntity: 'companion',
        reactionNote: this.buildCompanionGreeting(weather, decay, evolution, isToughDay),
      };
    }

    // 1. Villager direct hit (radius 8.5px around sprite center)
    const outdoorVillagers = this.villagers.filter((v) => !v.indoors);
    let hitVillager: VillagerEntity | null = null;
    let bestVDist = 8.5;
    for (const v of outdoorVillagers) {
      const dist = Math.hypot(v.x - lx, v.y - 3 - ly);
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
      hitVillager.emoteTimer = 2.2;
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

    // 2. Animal direct hit (radius 8.5px)
    let hitAnimal: AnimalEntity | null = null;
    let bestADist = 8.5;
    for (const a of this.animals) {
      const dist = Math.hypot(a.x - lx, a.y - 2 - ly);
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
      hitAnimal.emoteTimer = 2.1;
      if (isBird && weather.skyCondition !== 'storm' && weather.skyCondition !== 'drizzle') {
        hitAnimal.state = 'flying';
        hitAnimal.targetX = Math.max(
          38,
          Math.min(122, hitAnimal.x + (hitAnimal.x > 80 ? -32 : 32))
        );
        hitAnimal.targetY = 20 + Math.round(this.rng() * 14);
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

    // 3. Main Pond hit (Tier 2+, x: 93..113, y near water surface) -> leaping pixel fish + ripples!
    if (this.tier >= 2) {
      const pondY = getGroundY(LANDMARKS.pondCenterX);
      if (lx >= 93 && lx <= 113 && ly >= pondY - 5 && ly <= pondY + 6) {
        const fishX = Math.max(97, Math.min(109, lx));
        this.pondRipples.push({ x: fishX, y: pondY, age: 0, maxAge: 1.0, maxRadius: 4 });
        this.leapingFish.push({
          x: fishX,
          y: pondY,
          startY: pondY,
          vx: fishX > LANDMARKS.pondCenterX ? -8 : 8,
          vy: -26,
          age: 0,
          maxAge: 0.72,
          landed: false,
        });
        if (this.leapingFish.length > 3) this.leapingFish.shift();
        this.splashes.push({ x: fishX, y: pondY, age: 0, maxAge: 0.4, isPond: true });
        return {
          hitZone: 'pond',
          hitEntity: 'environment',
          reactionNote: 'A tiny silver fish leaped from the pond with a bright splash!',
        };
      }
    }

    // 4. Campfire hit (x: 56..64, y near ground) -> hearth spark burst + lantern pulse
    const campfireY = getGroundY(LANDMARKS.campfireX);
    if (Math.abs(lx - LANDMARKS.campfireX) <= 4 && ly >= campfireY - 7 && ly <= campfireY + 4) {
      this.spawnHearthSparks(LANDMARKS.campfireX, campfireY - 2);
      this.lanternPulseTimer = 2.0;
      return {
        hitZone: 'campfire',
        hitEntity: 'environment',
        reactionNote:
          decay && !decay.isRestoring && decay.decayLevel >= 0.85
            ? 'A tiny ember stirred inside the cold ash ring—check in to relight the fire.'
            : 'The clearing campfire crackled—warm sparks spiraled upward.',
      };
    }

    // 5. Active Rain Puddle hit (groundMoisture >= 0.35)
    for (const basin of PUDDLE_BASINS) {
      const hw = getPuddleHalfWidth(basin, this.groundMoisture);
      if (hw <= 0) continue;
      const py = getGroundY(basin.x);
      if (Math.abs(lx - basin.x) <= hw + 1 && Math.abs(ly - py) <= 4) {
        this.pondRipples.push({ x: basin.x, y: py, age: 0, maxAge: 0.85, maxRadius: hw + 1 });
        this.splashes.push({ x: lx, y: py, age: 0, maxAge: 0.38, isPond: false, isFootstep: true });
        return {
          hitZone: 'puddle',
          hitEntity: 'environment',
          reactionNote: `Bright ripples danced across the rain pool ${basin.label}.`,
        };
      }
    }

    // 6. Buildings / Chimney / Tent / Watchtower / Windmill hit
    if (this.tier >= 1 && lx >= 69 && lx <= 90 && ly >= getGroundY(80) - 21 && ly <= getGroundY(80) + 1) {
      const by = getGroundY(80);
      this.chimneyPuffs.push({ x: 85, y: by - 20, age: 0, maxAge: 1.8 });
      if (this.chimneyPuffs.length > 5) this.chimneyPuffs.shift();
      this.lanternPulseTimer = 1.8;
      return {
        hitZone: 'building',
        hitEntity: 'environment',
        reactionNote: 'A cozy ring of hearth smoke puffed from the timber cabin chimney.',
      };
    }

    if (this.tier >= 2 && lx >= 31 && lx <= 44 && ly >= getGroundY(38) - 11 && ly <= getGroundY(38) + 1) {
      this.lanternPulseTimer = 1.8;
      return {
        hitZone: 'building',
        hitEntity: 'environment',
        reactionNote: 'Warm glass lamps pulsed gently inside the greenhouse.',
      };
    }

    if (this.tier >= 4 && lx >= 57 && lx <= 67 && ly >= getGroundY(61) - 30 && ly <= getGroundY(61) - 4) {
      this.lanternPulseTimer = 2.2;
      return {
        hitZone: 'building',
        hitEntity: 'environment',
        reactionNote: 'The watchtower beacon flared brightly across the dome.',
      };
    }

    if (this.tier >= 3 && lx >= 113 && lx <= 125 && ly >= getGroundY(118) - 22 && ly <= getGroundY(118) + 1) {
      this.breezeRipple = { x: 118, y: getGroundY(118) - 14, age: 0, maxAge: 1.3, dir: 1 };
      return {
        hitZone: 'building',
        hitEntity: 'environment',
        reactionNote: 'A crisp gust spun the stone windmill sails smoothly.',
      };
    }

    if (lx >= 43 && lx <= 56 && ly >= getGroundY(49) - 10 && ly <= getGroundY(49) + 1) {
      this.lanternPulseTimer = 1.8;
      return {
        hitZone: 'building',
        hitEntity: 'environment',
        reactionNote: 'The lantern tent glowed warmer along the mossy ridge.',
      };
    }

    // 7. Open Sky / Glass Dome hit
    if (weather.atmosphereMode === 'radiant' && weather.fireflies) {
      this.fireflyAttract = { x: lx, y: ly, timer: 2.0, maxTimer: 2.0 };
      return {
        hitZone: 'sky',
        hitEntity: 'environment',
        reactionNote: 'Twilight fireflies drifted gently toward your tap beneath the glass.',
      };
    }

    this.breezeRipple = {
      x: lx,
      y: ly,
      age: 0,
      maxAge: 1.25,
      dir: lx < DOME_CX ? 1 : -1,
    };
    return {
      hitZone: 'sky',
      hitEntity: 'environment',
      reactionNote: 'A gentle breeze rippled through the pine tops and drifting clouds.',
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
            ? 'did a happy hop and wiggled its dew leaf'
            : 'wagged its bright tail happily';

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
    if (v.role === 'stroller' && this.tier >= 3 && Math.abs(v.x - LANDMARKS.pondCenterX) <= 12) {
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
      return 'The Woodland Deer tilted its bright antlers calmly in the clearing.';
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

  private spawnHearthSparks(cx: number, cy: number): void {
    for (let i = 0; i < 6; i += 1) {
      this.hearthSparks.push({
        x: cx + (this.rng() - 0.5) * 3,
        y: cy,
        vx: (this.rng() - 0.5) * 9,
        vy: -12 - this.rng() * 10,
        age: 0,
        maxAge: 0.75 + this.rng() * 0.45,
      });
    }
    if (this.hearthSparks.length > 16) {
      this.hearthSparks = this.hearthSparks.slice(-16);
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
          maxAge: 0.34,
          isPond: false,
          isFootstep: true,
        });
        if (this.splashes.length > 18) this.splashes.shift();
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
    // Reversible ruins: villagers quiet down indoors (except active restoration!)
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
    const spots: number[] = [LANDMARKS.tentFlapX + 3, LANDMARKS.campfireX];
    if (this.tier >= 1) spots.push(LANDMARKS.cabinDoorX);
    if (this.tier >= 2) spots.push(LANDMARKS.greenhouseDoorX + 2);
    if (this.tier >= 3) spots.push(LANDMARKS.pondCenterX, LANDMARKS.windmillX - 2);
    return spots[Math.floor(this.rng() * spots.length)];
  }

  private onWeatherShift(weather: WeatherState, decay?: DecayState, isToughDay = false): void {
    const isRainy = weather.skyCondition === 'drizzle' || weather.skyCondition === 'storm';
    const isRestoring = decay?.isRestoring ?? false;
    const isRadiantCampfire =
      weather.atmosphereMode === 'radiant' && !isRainy && weather.campVitalityMode !== 'resting';

    // Align companion mood smoothly with real emotional/environmental state
    const c = this.companion;
    if (isRestoring) {
      c.state = 'restoring_help';
      c.targetX = this.pickRepairTarget();
      c.targetY = getWalkSurfaceY(c.targetX, this.tier);
      c.stateTimer = 2.0;
    } else if (decay && decay.stage === 'ruins') {
      c.state = 'ruins_nap';
      c.targetX = LANDMARKS.campfireX - 4;
      c.targetY = getWalkSurfaceY(c.targetX, this.tier);
      c.stateTimer = 4.0;
    } else if (decay && (decay.stage === 'quiet_overgrowth' || decay.stage === 'weathered')) {
      c.state = 'waiting_path';
      c.targetX = 50;
      c.targetY = getWalkSurfaceY(c.targetX, this.tier);
      c.stateTimer = 4.0;
    } else if (isToughDay) {
      c.state = 'hearth_comfort';
      c.targetX = this.tier >= 1 ? LANDMARKS.campfireX + 5 : LANDMARKS.campfireX + 3;
      c.targetY = getWalkSurfaceY(c.targetX, this.tier);
      c.emote = 'heart';
      c.emoteTimer = 3.0;
      c.stateTimer = 5.0;
    } else if (weather.atmosphereMode === 'radiant' && !isRainy) {
      c.state = 'firefly_chase';
      c.targetX = 58 + Math.round((this.rng() - 0.5) * 20);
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

      // Active Restoration: 2 villagers walk between structures sweeping moss & relighting!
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
        v.y = getGroundY(LANDMARKS.watchtowerX) - 21;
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
        v.targetX = idx === 0 ? LANDMARKS.tentFlapX + 5 : LANDMARKS.cabinDoorX - 4;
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
          a.targetX = this.tier >= 1 ? LANDMARKS.cabinAwningX : LANDMARKS.tentFlapX - 1;
          a.targetY = getGroundY(a.targetX);
        } else if (a.kind === 'camp_dog' || a.kind === 'deer') {
          a.targetX = LANDMARKS.cabinRightAwningX;
          a.targetY = getGroundY(a.targetX);
        } else if (a.kind === 'songbird') {
          a.targetX = this.tier >= 1 ? 71 : 47;
          a.targetY = this.tier >= 1 ? getGroundY(80) - 10 : getGroundY(49) - 5;
        } else {
          a.targetX = this.tier >= 3 ? 115 : 86;
          a.targetY = this.tier >= 3 ? getGroundY(118) - 14 : getGroundY(80) - 10;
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
      return 38 + Math.round(r * 34);
    }
    switch (role) {
      case 'gardener':
        return this.tier >= 2 ? 33 + Math.round(r * 24) : 42 + Math.round(r * 40);
      case 'stroller':
        return this.tier >= 3 ? 84 + Math.round(r * 38) : 60 + Math.round(r * 40);
      case 'builder':
        return 56 + Math.round(r * 38);
      case 'keeper':
        return 54 + Math.round(r * 30);
      case 'explorer':
      default: {
        const maxX = this.tier >= 3 ? LANDMARKS.walkMaxX - 4 : 92;
        return 38 + Math.round(r * (maxX - 38));
      }
    }
  }

  private pickCompanionExploreX(): number {
    const r = this.rng();
    if (this.tier >= 3) {
      // Cross bridge, visit cabin, garden, or clearing
      return 38 + Math.round(r * 76);
    }
    if (this.tier >= 1) {
      return 40 + Math.round(r * 52);
    }
    return 40 + Math.round(r * 34);
  }

  private stepCompanion(
    dt: number,
    weather: WeatherState,
    decay?: DecayState,
    isToughDay = false
  ): void {
    const c = this.companion;
    c.animPhase += dt * 6.5;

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

    // Simple snappy pixel hop physics
    if (c.hopOffset < 0 || c.hopVel !== 0) {
      c.hopOffset += c.hopVel * dt;
      c.hopVel += 88 * dt;
      if (c.hopOffset >= 0) {
        c.hopOffset = 0;
        c.hopVel = 0;
      }
    }

    const isRestoring = decay?.isRestoring ?? false;
    const isRuins = decay ? !isRestoring && decay.stage === 'ruins' : false;
    const isWaitingAway =
      decay ? !isRestoring && (decay.stage === 'quiet_overgrowth' || decay.stage === 'weathered') : false;

    // 1. Ruins (Away 7+ days): curled asleep beside cold ash pit
    if (isRuins) {
      c.state = 'ruins_nap';
      c.targetX = LANDMARKS.campfireX - 4;
      const dx = c.targetX - c.x;
      if (Math.abs(dx) > 0.8) {
        c.facing = dx > 0 ? 1 : -1;
        c.x += Math.sign(dx) * Math.min(Math.abs(dx), 7 * dt);
      } else {
        c.x = c.targetX;
        c.facing = 1;
        c.stateTimer -= dt;
        if (c.stateTimer <= 0) {
          c.emote = 'zzz';
          c.emoteTimer = 1.8;
          c.stateTimer = 5.5 + this.rng() * 3.0;
        }
      }
      c.y = getWalkSurfaceY(Math.round(c.x), this.tier);
      return;
    }

    // 2. First return restoration: joyfully helping clear vines with sparkle bursts!
    if (isRestoring) {
      c.state = 'restoring_help';
      const dx = c.targetX - c.x;
      if (Math.abs(dx) > 1.2) {
        c.facing = dx > 0 ? 1 : -1;
        c.x += Math.sign(dx) * Math.min(Math.abs(dx), 14 * dt);
        if (c.hopOffset === 0 && this.rng() < dt * 1.4) {
          c.hopVel = -16;
        }
      } else {
        c.stateTimer -= dt;
        if (this.rng() < dt * 2.2) {
          this.spawnCompanionSparkles(c.x, c.y - 3, 2);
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

    // 3. Away 2–6 days (Overgrowth / Weathered): sitting quietly at front edge of cobblestone path looking outward
    if (isWaitingAway) {
      c.state = 'waiting_path';
      c.targetX = 50;
      const dx = c.targetX - c.x;
      if (Math.abs(dx) > 0.8) {
        c.facing = dx > 0 ? 1 : -1;
        c.x += Math.sign(dx) * Math.min(Math.abs(dx), 8 * dt);
      } else {
        c.x = c.targetX;
        c.facing = 1;
      }
      c.y = getWalkSurfaceY(Math.round(c.x), this.tier);
      return;
    }

    // 4. Tough Day (any logged pillar <= 2 today): curls up right beside lit hearth or cabin glow with ♥
    if (isToughDay) {
      c.state = 'hearth_comfort';
      const comfortX = this.tier >= 1 ? LANDMARKS.campfireX + 5 : LANDMARKS.campfireX + 3;
      const dx = comfortX - c.x;
      if (Math.abs(dx) > 0.9) {
        c.facing = dx > 0 ? 1 : -1;
        c.x += Math.sign(dx) * Math.min(Math.abs(dx), 10.5 * dt);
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

    // 5. Storm sheltering (not tough day): stays cozy near cabin awning or tent flap
    if (weather.skyCondition === 'storm') {
      const shelterX = this.tier >= 1 ? LANDMARKS.cabinAwningX : LANDMARKS.tentFlapX;
      const dx = shelterX - c.x;
      if (Math.abs(dx) > 1.0) {
        c.facing = dx > 0 ? 1 : -1;
        c.x += Math.sign(dx) * Math.min(Math.abs(dx), 14 * dt);
      } else {
        c.x = shelterX;
        c.state = 'curled';
      }
      c.y = getWalkSurfaceY(Math.round(c.x), this.tier);
      return;
    }

    // 6. Active joyful / steady camp life: chase fireflies, splash puddles, owl glide, or trot bridge/garden
    const speed =
      c.state === 'firefly_chase'
        ? 13.5
        : weather.campVitalityMode === 'thriving'
          ? 12.5
          : weather.campVitalityMode === 'resting'
            ? 7.5
            : 10.2;

    if (c.state === 'curled' || c.state === 'perched') {
      c.stateTimer -= dt;
      if (c.stateTimer <= 0) {
        if (weather.atmosphereMode === 'radiant' && weather.fireflies && this.rng() < 0.7) {
          c.state = 'firefly_chase';
          c.targetX = 48 + Math.round(this.rng() * 52);
          c.stateTimer = 3.2 + this.rng() * 2.0;
        } else if (this.groundMoisture >= 0.35 && this.rng() < 0.65) {
          const basin = PUDDLE_BASINS[Math.floor(this.rng() * PUDDLE_BASINS.length)];
          c.state = 'puddle_splash';
          c.targetX = basin.x + Math.round((this.rng() - 0.5) * 4);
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
    if (Math.abs(dx) <= 1.1) {
      c.x = c.targetX;
      if (c.state === 'firefly_chase') {
        if (c.hopOffset === 0) c.hopVel = -19;
        c.emote = 'sparkle';
        c.emoteTimer = 1.2;
        c.targetX = 44 + Math.round(this.rng() * 58);
        c.stateTimer -= 1.2;
        if (c.stateTimer <= 0) {
          c.state = 'curled';
          c.stateTimer = 2.2 + this.rng() * 2.0;
        }
      } else if (c.state === 'puddle_splash') {
        if (c.hopOffset === 0) c.hopVel = -17;
        this.maybeSpawnFootstepPuddleSplash(c.x, c.y);
        c.state = 'trotting';
        c.targetX = this.pickCompanionExploreX();
        c.stateTimer = 2.4 + this.rng() * 2.0;
      } else {
        c.state = c.species === 'owl' ? 'perched' : 'curled';
        c.stateTimer = 2.2 + this.rng() * 2.8;
      }
    } else {
      c.facing = dx > 0 ? 1 : -1;
      c.x = Math.max(
        LANDMARKS.walkMinX,
        Math.min(LANDMARKS.walkMaxX, c.x + Math.sign(dx) * Math.min(Math.abs(dx), speed * dt))
      );
      if (c.species === 'sprout' && c.hopOffset === 0 && this.rng() < dt * 2.4) {
        c.hopVel = -14;
      }
      if (c.puddleSplashCooldown === 0 && this.maybeSpawnFootstepPuddleSplash(c.x, c.y)) {
        c.puddleSplashCooldown = 0.45;
      }
    }

    // Owls float slightly higher while gliding between spots
    const surfaceY = getWalkSurfaceY(Math.round(c.x), this.tier);
    if (c.species === 'owl' && Math.abs(c.targetX - c.x) > 4) {
      c.y = surfaceY - 5 + Math.sin(this.elapsedTime * 6) * 1.2;
    } else {
      c.y = surfaceY;
    }
  }

  private stepVillagers(dt: number, weather: WeatherState, decay?: DecayState): void {
    const isRainy = weather.skyCondition === 'drizzle' || weather.skyCondition === 'storm';
    const isRadiantCampfire =
      weather.atmosphereMode === 'radiant' && !isRainy && weather.campVitalityMode !== 'resting';
    const isRestoring = decay?.isRestoring ?? false;

    const baseSpeed =
      weather.campVitalityMode === 'thriving' || isRestoring
        ? 11.5
        : weather.campVitalityMode === 'resting'
          ? 5.2
          : 8.5;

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
        if (Math.abs(dx) > 1.2) {
          v.facing = dx > 0 ? 1 : -1;
          v.x += Math.sign(dx) * Math.min(Math.abs(dx), baseSpeed * dt);
          v.walkPhase += dt * 7;
        } else {
          v.stateTimer -= dt;
          if (v.emote === null && this.rng() < dt * 1.4) {
            v.emote = 'sparkle';
            v.emoteTimer = 1.1;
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
        if (Math.abs(dx) <= 1.2) {
          v.x = v.targetX;
          v.indoors = true;
          v.hasUmbrella = false;
        } else {
          v.facing = dx > 0 ? 1 : -1;
          v.x += Math.sign(dx) * Math.min(Math.abs(dx), speed * dt);
          v.walkPhase += dt * 9;
          if (v.puddleSplashCooldown === 0 && this.maybeSpawnFootstepPuddleSplash(v.x, v.y)) {
            v.puddleSplashCooldown = 0.55;
          }
        }
        v.y = getWalkSurfaceY(Math.round(v.x), this.tier);
        continue;
      }

      if (v.onTowerDeck && this.tier >= 4) {
        v.stateTimer -= dt;
        const deckMin = LANDMARKS.watchtowerX - 2;
        const deckMax = LANDMARKS.watchtowerX + 2;
        if (v.stateTimer <= 0) {
          v.targetX = this.rng() < 0.5 ? deckMin : deckMax;
          v.stateTimer = 2.5 + this.rng() * 3;
        }
        const dx = v.targetX - v.x;
        if (Math.abs(dx) > 0.3) {
          v.facing = dx > 0 ? 1 : -1;
          v.x += Math.sign(dx) * Math.min(Math.abs(dx), 4 * dt);
          v.walkPhase += dt * 4;
        }
        v.y = getGroundY(LANDMARKS.watchtowerX) - 21;
        continue;
      }

      if (v.state === 'campfire') {
        const dx = v.targetX - v.x;
        if (Math.abs(dx) > 0.9) {
          v.facing = dx > 0 ? 1 : -1;
          v.x += Math.sign(dx) * Math.min(Math.abs(dx), baseSpeed * dt);
          v.walkPhase += dt * 6;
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
        if (Math.abs(dx) > 1.0) {
          v.facing = dx > 0 ? 1 : -1;
          v.x += Math.sign(dx) * Math.min(Math.abs(dx), baseSpeed * dt);
          v.walkPhase += dt * 4;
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
        if (Math.abs(dx) > 1.0) {
          v.facing = dx > 0 ? 1 : -1;
          v.x += Math.sign(dx) * Math.min(Math.abs(dx), baseSpeed * dt);
          v.walkPhase += dt * 6;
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
        if (Math.abs(dx) <= 1.0) {
          v.x = v.targetX;
          v.state = 'idling';
          v.stateTimer = isRainy ? 0.6 + this.rng() * 0.9 : 1.5 + this.rng() * 2.4;
        } else {
          v.facing = dx > 0 ? 1 : -1;
          v.x = Math.max(
            LANDMARKS.walkMinX,
            Math.min(LANDMARKS.walkMaxX, v.x + Math.sign(dx) * Math.min(Math.abs(dx), speed * dt))
          );
          v.walkPhase += dt * (v.hasUmbrella ? 8.5 : 6.2);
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
            v.targetX = LANDMARKS.greenhouseDoorX + Math.round((this.rng() - 0.5) * 6);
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
        if (Math.abs(a.x - b.x) < 5.5) {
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
      a.animPhase += dt * 6;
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
          if (Math.abs(dx) > 0.9) {
            a.facing = dx > 0 ? 1 : -1;
            a.x += Math.sign(dx) * Math.min(Math.abs(dx), 15 * dt);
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
          const speed = a.kind === 'deer' ? 6.5 : isThriving ? 13 : 9.5;
          const dx = a.targetX - a.x;
          if (Math.abs(dx) <= 1.0) {
            a.x = a.targetX;
            a.state = 'curled';
            a.stateTimer = 2.6 + this.rng() * 3.5;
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
            a.state = 'trotting';
            const minX = a.kind === 'fox' ? 36 : a.kind === 'deer' ? 88 : 62;
            const maxX = a.kind === 'fox' ? (this.tier >= 1 ? 86 : 68) : a.kind === 'deer' ? 124 : 120;
            a.targetX = minX + Math.round(this.rng() * (maxX - minX));
          }
        }
        a.y = getWalkSurfaceY(Math.round(a.x), this.tier);
        continue;
      }

      if (a.state === 'sheltering') {
        const dx = a.targetX - a.x;
        const dy = a.targetY - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1.2) {
          a.facing = dx >= 0 ? 1 : -1;
          const stepDist = Math.min(dist, 24 * dt);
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
        const flySpeed = isThriving ? 23 : 17;
        if (dist <= 1.6) {
          a.x = a.targetX;
          a.y = a.targetY;
          if (a.kind === 'gliding_bird' && !isRainy && this.rng() < 0.65) {
            a.targetX = a.x > 80 ? 38 + Math.round(this.rng() * 24) : 96 + Math.round(this.rng() * 26);
            a.targetY = 18 + Math.round(this.rng() * 14);
          } else {
            a.state = 'perched';
            a.stateTimer = 2.0 + this.rng() * 3.0;
          }
        } else {
          a.facing = dx >= 0 ? 1 : -1;
          const stepDist = Math.min(dist, flySpeed * dt);
          a.x += (dx / dist) * stepDist;
          a.y += (dy / dist) * stepDist + Math.sin(this.elapsedTime * 5 + a.animPhase) * 0.08;
        }
      } else {
        a.stateTimer -= dt;
        if (a.stateTimer <= 0 && !isRainy && !isRuins) {
          const flyChance = isThriving ? 0.78 : weather.campVitalityMode === 'resting' ? 0.25 : 0.55;
          if (this.rng() < flyChance) {
            a.state = 'flying';
            if (this.rng() < 0.55) {
              a.targetX = a.x > 80 ? 40 + Math.round(this.rng() * 26) : 94 + Math.round(this.rng() * 26);
              a.targetY = 20 + Math.round(this.rng() * 14);
            } else {
              const perches = this.getRoofPerches();
              const chosen = perches[Math.floor(this.rng() * perches.length)];
              a.targetX = chosen[0];
              a.targetY = chosen[1];
            }
          } else {
            a.facing = a.facing === 1 ? -1 : 1;
            a.stateTimer = 1.6 + this.rng() * 2.2;
          }
        }
      }
    }
  }

  private getRoofPerches(): Array<[number, number]> {
    const perches: Array<[number, number]> = [[50, getGroundY(50) - 9]];
    if (this.tier >= 1) perches.push([79, getGroundY(80) - 16]);
    if (this.tier >= 2) perches.push([37, getGroundY(38) - 9]);
    if (this.tier >= 3) perches.push([118, getGroundY(118) - 19]);
    if (this.tier >= 4) perches.push([62, getGroundY(62) - 29]);
    return perches;
  }

  private stepParticles(dt: number, weather: WeatherState, evolution?: TerrariumEvolution): void {
    const isRainy = weather.skyCondition === 'drizzle' || weather.skyCondition === 'storm';
    const decay = evolution?.decay;
    const season = evolution?.season;

    // 1. Raindrop puddle & pond splashes
    if (isRainy) {
      this.splashTimer -= dt;
      const interval = weather.skyCondition === 'storm' ? 0.12 : 0.28;
      if (this.splashTimer <= 0) {
        this.splashTimer = interval * (0.7 + this.rng() * 0.6);
        const roll = this.rng();
        if (this.groundMoisture >= 0.35 && roll < 0.48) {
          const basin = PUDDLE_BASINS[Math.floor(this.rng() * PUDDLE_BASINS.length)];
          const hw = getPuddleHalfWidth(basin, this.groundMoisture);
          const sx = basin.x + Math.round((this.rng() - 0.5) * Math.max(2, hw * 2));
          const sy = getGroundY(basin.x);
          this.splashes.push({ x: sx, y: sy, age: 0, maxAge: 0.38, isPond: false });
        } else if (this.tier >= 2 && roll < 0.8) {
          const sx = 95 + Math.round(this.rng() * 16);
          const sy = getGroundY(LANDMARKS.pondCenterX);
          this.splashes.push({ x: sx, y: sy, age: 0, maxAge: 0.38, isPond: true });
        } else {
          const sx = 36 + Math.round(this.rng() * 86);
          this.splashes.push({ x: sx, y: getGroundY(sx), age: 0, maxAge: 0.34, isPond: false });
        }
        if (this.splashes.length > 18) this.splashes.shift();
      }
    }
    this.splashes = this.splashes
      .map((s) => ({ ...s, age: s.age + dt }))
      .filter((s) => s.age < s.maxAge);

    // 2. Pond & puddle ripples
    if (this.tier >= 2) {
      this.pondRippleTimer -= dt;
      if (this.pondRippleTimer <= 0) {
        this.pondRippleTimer = 1.8 + this.rng() * 2.2;
        const rx = 97 + Math.round(this.rng() * 12);
        const ry = getGroundY(LANDMARKS.pondCenterX) + (this.rng() < 0.5 ? 0 : 1);
        this.pondRipples.push({ x: rx, y: ry, age: 0, maxAge: 0.9, maxRadius: 2 });
        if (this.pondRipples.length > 6) this.pondRipples.shift();
      }
    }
    this.pondRipples = this.pondRipples
      .map((r) => ({ ...r, age: r.age + dt }))
      .filter((r) => r.age < r.maxAge);

    // 3. Leaping pond fish parabola + landing splash
    const nextFish: LeapingFish[] = [];
    for (const f of this.leapingFish) {
      const nextAge = f.age + dt;
      const nextVy = f.vy + 74 * dt;
      const nextX = f.x + f.vx * dt;
      const nextY = f.y + f.vy * dt;
      let landed = f.landed;
      if (!landed && nextVy > 0 && nextY >= f.startY) {
        landed = true;
        this.splashes.push({ x: Math.round(nextX), y: f.startY, age: 0, maxAge: 0.4, isPond: true });
        this.pondRipples.push({ x: Math.round(nextX), y: f.startY, age: 0, maxAge: 0.9, maxRadius: 4 });
      }
      if (nextAge < f.maxAge && !landed) {
        nextFish.push({ ...f, x: nextX, y: nextY, vy: nextVy, age: nextAge, landed });
      }
    }
    this.leapingFish = nextFish;

    // 4. Cozy tapped chimney smoke rings
    this.chimneyPuffs = this.chimneyPuffs
      .map((p) => ({ ...p, age: p.age + dt, y: p.y - 6.5 * dt, x: p.x + Math.sin(p.age * 3) * 2 * dt }))
      .filter((p) => p.age < p.maxAge);

    // 5. Tapped hearth spark burst
    this.hearthSparks = this.hearthSparks
      .map((s) => ({
        ...s,
        age: s.age + dt,
        x: s.x + s.vx * dt,
        y: s.y + s.vy * dt,
        vy: s.vy + 14 * dt,
      }))
      .filter((s) => s.age < s.maxAge);

    // 6. Tactile check-in pulse sparks
    this.checkInSparks = this.checkInSparks
      .map((s) => ({
        ...s,
        age: s.age + dt,
        x: s.x + s.vx * dt,
        y: s.y + s.vy * dt,
        vy: s.vy + 12 * dt,
      }))
      .filter((s) => s.age < s.maxAge);

    // 7. Active restoration sweeping/repair sparkle pixels
    if (decay?.isRestoring) {
      this.repairSparkTimer -= dt;
      if (this.repairSparkTimer <= 0) {
        this.repairSparkTimer = 0.24 + this.rng() * 0.22;
        const restorers = this.villagers.filter((v) => v.state === 'restoring' && !v.indoors);
        const actor = restorers.length > 0 ? restorers[Math.floor(this.rng() * restorers.length)] : null;
        if (actor) {
          this.repairSparks.push({
            x: actor.x + actor.facing * 2 + (this.rng() - 0.5) * 2,
            y: actor.y - 2 - this.rng() * 3,
            vx: (this.rng() - 0.5) * 8,
            vy: -8 - this.rng() * 7,
            age: 0,
            maxAge: 0.65 + this.rng() * 0.35,
          });
          if (this.repairSparks.length > 14) this.repairSparks.shift();
        }
      }
    }
    this.repairSparks = this.repairSparks
      .map((s) => ({ ...s, age: s.age + dt, x: s.x + s.vx * dt, y: s.y + s.vy * dt }))
      .filter((s) => s.age < s.maxAge);

    // 8. Evergreen Rank 3+ occasional shooting star / meteor streak in clear skies
    if (this.tier >= 5 && this.evergreenRank >= 3 && weather.skyCondition === 'clear') {
      if (this.meteor) {
        this.meteor.age += dt;
        this.meteor.x += this.meteor.vx * dt;
        this.meteor.y += this.meteor.vy * dt;
        if (this.meteor.age >= this.meteor.maxAge) {
          this.meteor = null;
          this.meteorCooldown = 5.5 + this.rng() * 5.0;
        }
      } else {
        this.meteorCooldown -= dt;
        if (this.meteorCooldown <= 0) {
          this.meteor = {
            x: 42 + this.rng() * 34,
            y: 13 + this.rng() * 8,
            vx: 38 + this.rng() * 14,
            vy: 12 + this.rng() * 6,
            age: 0,
            maxAge: 0.85,
          };
        }
      }
    } else {
      this.meteor = null;
    }

    // 9. Cozy resting wisps
    if (weather.campVitalityMode === 'resting' && (!decay || decay.decayLevel < 0.85)) {
      this.wispTimer -= dt;
      if (this.wispTimer <= 0) {
        this.wispTimer = 1.9 + this.rng() * 1.4;
        const baseX = this.tier >= 1 ? 80 + Math.round((this.rng() - 0.5) * 6) : 50;
        const baseY = this.tier >= 1 ? getGroundY(80) - 17 : getGroundY(50) - 10;
        this.restingWisps.push({
          x: baseX,
          y: baseY,
          age: 0,
          maxAge: 2.2,
          kind: this.rng() < 0.5 ? 'zzz' : 'tea',
        });
        if (this.restingWisps.length > 5) this.restingWisps.shift();
      }
    }
    this.restingWisps = this.restingWisps
      .map((w) => ({ ...w, age: w.age + dt }))
      .filter((w) => w.age < w.maxAge);

    // 10. Tap-to-interact ripples
    this.tapEffects = this.tapEffects
      .map((e) => ({ ...e, age: e.age + dt }))
      .filter((e) => e.age < e.maxAge);

    // 11. Butterflies fluttering over flowers when thriving & clear, post-rain blooms, or spring
    const butterfliesActive =
      (!decay || decay.isRestoring || decay.decayLevel < 0.55) &&
      weather.skyCondition !== 'storm' &&
      ((weather.campVitalityMode === 'thriving' && weather.skyCondition === 'clear') ||
        this.hasPostRainBlooms(weather, decay) ||
        (season === 'spring' && weather.skyCondition === 'clear'));
    if (butterfliesActive) {
      for (const b of this.butterflies) {
        b.phase += dt * 3.6;
        b.x = b.baseX + Math.sin(b.phase * 0.7) * 8;
        b.y = b.baseY + Math.cos(b.phase * 1.1) * 4;
      }
    }
  }
}
