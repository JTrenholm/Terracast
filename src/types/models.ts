export type Pillar = 'physical' | 'mental' | 'spiritual';

export type CheckInSlot = 'am' | 'pm';

export interface DailyCheckInSlot {
  physical?: number | null;
  mental?: number | null;
  spiritual?: number | null;
  updatedAt?: number;
}

export type TabId = 'today' | 'journal' | 'compass' | 'lab';

export type HabitInputType = 'check' | 'number' | 'time';
export type HabitTargetDirection = 'at_least' | 'at_most';

export interface HabitTrackerConfig {
  inputType?: HabitInputType;
  unit?: string;
  targetValue?: number | string;
  targetDirection?: HabitTargetDirection;
}

export interface DailyLog {
  date: string; // Local YYYY-MM-DD
  physical: number | null; // 1..5 or null (auto-derived from am/pm when present)
  mental: number | null; // 1..5 or null
  spiritual: number | null; // 1..5 or null
  am?: DailyCheckInSlot;
  pm?: DailyCheckInSlot;
  completedHabitIds: string[];
  trackerValues?: Record<string, number | string>;
  contextTags: string[];
  unstickWins: number;
  updatedAt: number;
  isDemo?: boolean;
}

export interface Habit {
  id: string;
  label: string;
  pillar: Pillar;
  active: boolean;
  createdAt: number;
  inputType?: HabitInputType;
  unit?: string;
  targetValue?: number | string;
  targetDirection?: HabitTargetDirection;
}

export interface JournalEntry {
  date: string; // Local YYYY-MM-DD
  win: string;
  leak: string;
  lever: string;
  freeText: string;
  updatedAt: number;
  isDemo?: boolean;
}

export interface MonthlyGoal {
  id: string;
  month: string; // YYYY-MM
  title: string;
  pillar: Pillar;
  targetReps: number;
  currentReps: number;
  completedDates?: string[]; // Unique sorted local YYYY-MM-DD keys
  sparkActions: string[];
  active: boolean;
  createdAt: number;
  isDemo?: boolean;
}

export type ExperimentTemplate = 'baseline_intervention' | 'ab_switchback' | 'two_factor';
export type ExperimentScheduleValue = 'A' | 'B' | 'AB' | 'none';
export type ExperimentStatus = 'active' | 'completed' | 'archived';

export interface Experiment {
  id: string;
  title: string;
  hypothesis: string;
  template: ExperimentTemplate;
  targetPillar: Pillar;
  startDate: string; // YYYY-MM-DD
  durationDays: number;
  schedule: Record<string, ExperimentScheduleValue>;
  adherence: Record<string, boolean>;
  status: ExperimentStatus;
  leverALabel?: string;
  leverBLabel?: string;
  createdAt: number;
  isDemo?: boolean;
}

export interface RollingVitality {
  physical: number | null;
  mental: number | null;
  spiritual: number | null;
  overall: number | null;
  loggedDaysCount: number;
}

export interface CityTierInfo {
  tier: number;
  name: string;
  minPoints: number;
}

export interface CityGrowth {
  totalPoints: number;
  tier: number;
  tierName: string;
  currentTierMinPoints: number;
  nextTierPoints: number | null;
  nextTierName: string | null;
  progressRatio: number; // 0..1
  isMaxTier: boolean;
  evergreenRank: number;
  nextMilestoneProgress: number; // 0..1 progress to next Tier or next Evergreen Rank
  nextEvergreenPoints: number | null;
}

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export type DecayStage = 'pristine' | 'quiet_overgrowth' | 'weathered' | 'ruins' | 'restoring';

export interface DecayState {
  stage: DecayStage;
  decayLevel: number; // 0.0..1.0
  isRestoring: boolean;
  daysAway: number;
  returnStreakDays: number;
}

export type LushnessLevel = 'vibrant' | 'steady' | 'dormant' | 'neutral';
export type PrecipitationLevel = 'calm' | 'breeze' | 'light_drizzle' | 'rain';
export type AtmosphereLevel = 'golden_twilight' | 'soft_daylight' | 'misty_overcast';

export type SkyCondition = 'clear' | 'partly_cloudy' | 'drizzle' | 'storm';
export type CampVitalityMode = 'thriving' | 'steady' | 'resting';
export type AtmosphereMode = 'radiant' | 'calm' | 'misty';

export interface WeatherState {
  // Pass 3 living ecosystem states
  skyCondition: SkyCondition;
  campVitalityMode: CampVitalityMode;
  atmosphereMode: AtmosphereMode;
  campDispatch: string;
  // Backwards-compatible derived fields
  lushness: LushnessLevel;
  warmth: number; // 0..1
  precipitation: PrecipitationLevel;
  atmosphere: AtmosphereLevel;
  fireflies: boolean;
  sunbeams: boolean;
  caption: string;
}

export type BotanicalMaturityStage = 0 | 1 | 2 | 3;
export type DaylightPhase = 'morning' | 'afternoon' | 'dusk' | 'night';

export interface PillarSignatureLevels {
  physical: 0 | 1 | 2;
  mental: 0 | 1 | 2;
  spiritual: 0 | 1 | 2;
}

export interface TerrariumEvolution {
  totalLoggedDays: number;
  botanicalStage: BotanicalMaturityStage;
  botanicalLabel: string;
  pillarSignatures: PillarSignatureLevels;
  pillarInvestments: Record<Pillar, number>;
  baselineMoisture: number; // 0..1 derived from last 3 calendar days + current sky
  daylightPhase: DaylightPhase;
  season: Season;
  decay: DecayState;
}

export interface CheckInPulseSignal {
  pillar: Pillar;
  seq: number;
  slot?: CheckInSlot;
}

export type SandboxTierPreset = 'tier0' | 'tier2' | 'tier4' | 'tier5' | 'evergreen3';
export type SandboxDecayPreset = 'pristine' | 'overgrown' | 'weathered' | 'ruins' | 'restoring';
export type SandboxSeasonOverride = 'auto' | Season;
export type SandboxWeatherPreset = 'clear' | 'drizzle' | 'storm' | 'radiant_night';

export interface TerrariumSandboxConfig {
  enabled: boolean;
  tierPreset: SandboxTierPreset;
  decayPreset: SandboxDecayPreset;
  seasonOverride: SandboxSeasonOverride;
  weatherPreset: SandboxWeatherPreset;
}

export type CompanionSpecies = 'fox' | 'cat' | 'owl' | 'sprout';

export interface CompanionProfile {
  name: string;
  species: CompanionSpecies;
  bondPoints: number;
}

export type CompanionBondTierId =
  | 'shy_visitor'
  | 'camp_buddy'
  | 'loyal_keeper'
  | 'kindred_spirit';

export interface CompanionBondTierInfo {
  id: CompanionBondTierId;
  label: string;
  minPoints: number;
  nextPoints: number | null;
  progressRatio: number;
  description: string;
}
