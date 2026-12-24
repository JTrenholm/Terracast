import type {
  CompanionBondTierId,
  CompanionProfile,
  DailyLog,
  DecayState,
  JournalEntry,
  WeatherState,
} from '../types/models';
import { getCompanionBondTier } from './profileStore';

export const KEEPSAKES_STORAGE_KEY = 'terracast_keepsakes_v1';

export type KeepsakeIconId =
  | 'river_stone'
  | 'relit_ember'
  | 'jar_firefly'
  | 'pocket_compass'
  | 'pine_needle'
  | 'mossy_acorn'
  | 'driftwood'
  | 'fern_frond'
  | 'rain_pebble'
  | 'tea_leaf'
  | 'cedar_cone'
  | 'feather'
  | 'quartz_chip'
  | 'birch_bark'
  | 'shell_button'
  | 'clover_leaf'
  | 'lantern_wick'
  | 'dew_bead'
  | 'lichen_twig'
  | 'moon_moth'
  | 'hearth_ash'
  | 'star_seed';

export type KeepsakeTriggerKind =
  | 'rainy_checkin'
  | 'return_after_absence'
  | 'radiant_evening'
  | 'unstick_breakthrough'
  | 'thriving_habits'
  | 'steady_moment';

export interface KeepsakeCatalogItem {
  catalogId: string;
  title: string;
  icon: KeepsakeIconId;
  preferredTrigger: KeepsakeTriggerKind;
  noteTemplate: string; // Supports {name} placeholder
}

export interface KeepsakeRecord {
  id: string;
  date: string; // Local YYYY-MM-DD (max 1 keepsake per day)
  catalogId: string;
  title: string;
  icon: KeepsakeIconId;
  note: string;
  weatherSummary: string;
  trigger: KeepsakeTriggerKind;
  companionName: string;
  companionSpecies: CompanionProfile['species'];
  viewed: boolean;
  earnedAt: number;
}

export const KEEPSAKE_CATALOG: readonly KeepsakeCatalogItem[] = [
  // Dedicated real-life moment keepsakes
  {
    catalogId: 'smooth-river-stone',
    title: 'Smooth River Stone',
    icon: 'river_stone',
    preferredTrigger: 'rainy_checkin',
    noteTemplate: '{name} found this by the wet bridge while you weathered a noisy day.',
  },
  {
    catalogId: 'slate-rain-pebble',
    title: 'Slate Rain Pebble',
    icon: 'rain_pebble',
    preferredTrigger: 'rainy_checkin',
    noteTemplate: 'Pulled from a rain pool near the greenhouse. {name} kept it warm by the hearth.',
  },
  {
    catalogId: 'relit-ember',
    title: 'Relit Ember',
    icon: 'relit_ember',
    preferredTrigger: 'return_after_absence',
    noteTemplate: 'You came back and cleared the first vines. {name} stayed right by the hearth.',
  },
  {
    catalogId: 'warm-hearth-ash',
    title: 'Warm Hearth Charcoal',
    icon: 'hearth_ash',
    preferredTrigger: 'return_after_absence',
    noteTemplate: 'From the first spark back in camp. {name} tucked it beside the doorstep.',
  },
  {
    catalogId: 'glass-jar-firefly',
    title: 'Glass Jar Firefly',
    icon: 'jar_firefly',
    preferredTrigger: 'radiant_evening',
    noteTemplate: 'A quiet evening. Lanterns stayed warm along the path while {name} watched.',
  },
  {
    catalogId: 'pale-moon-moth',
    title: 'Pale Moon Moth Wing',
    icon: 'moon_moth',
    preferredTrigger: 'radiant_evening',
    noteTemplate: '{name} spotted this drifting near the tower lamp in the golden twilight.',
  },
  {
    catalogId: 'pocket-compass',
    title: 'Pocket Compass',
    icon: 'pocket_compass',
    preferredTrigger: 'unstick_breakthrough',
    noteTemplate: 'You broke inertia when starting felt heavy. {name} left this on the trail.',
  },
  {
    catalogId: 'woven-lantern-wick',
    title: 'Woven Lantern Wick',
    icon: 'lantern_wick',
    preferredTrigger: 'unstick_breakthrough',
    noteTemplate: 'Proof that one tiny two-minute spark is enough. {name} nudged it over.',
  },

  // Varied non-repeating catalog of cozy thriving & steady finds (14 more -> 22 total)
  {
    catalogId: 'pressed-pine-needle',
    title: 'Pressed Pine Needle',
    icon: 'pine_needle',
    preferredTrigger: 'thriving_habits',
    noteTemplate: 'Crisp scent of the ridge pines. {name} carried it back after your steady run.',
  },
  {
    catalogId: 'mossy-acorn',
    title: 'Mossy Acorn',
    icon: 'mossy_acorn',
    preferredTrigger: 'thriving_habits',
    noteTemplate: 'Small, solid, and rooted. {name} rolled it right up to the cabin porch.',
  },
  {
    catalogId: 'dry-driftwood',
    title: 'Dry Driftwood',
    icon: 'driftwood',
    preferredTrigger: 'thriving_habits',
    noteTemplate: 'Sun-bleached along the pond bank. {name} saved it for the evening fire.',
  },
  {
    catalogId: 'curled-fern-frond',
    title: 'Curled Fern Frond',
    icon: 'fern_frond',
    preferredTrigger: 'thriving_habits',
    noteTemplate: 'Unfurling right beside the greenhouse glass. {name} waited for you to see it.',
  },
  {
    catalogId: 'steeped-tea-leaf',
    title: 'Wild Mint Leaf',
    icon: 'tea_leaf',
    preferredTrigger: 'steady_moment',
    noteTemplate: 'Picked near the quiet stones. {name} thought a slow cup of tea sounded right.',
  },
  {
    catalogId: 'small-cedar-cone',
    title: 'Small Cedar Cone',
    icon: 'cedar_cone',
    preferredTrigger: 'thriving_habits',
    noteTemplate: 'Dropped from the tall canopy during a clear stretch. {name} set it on the shelf.',
  },
  {
    catalogId: 'downy-wing-feather',
    title: 'Songbird Feather',
    icon: 'feather',
    preferredTrigger: 'steady_moment',
    noteTemplate: 'Left on the stone bridge at dusk. {name} kept it dry under the eaves.',
  },
  {
    catalogId: 'milky-quartz-chip',
    title: 'Milky Quartz Chip',
    icon: 'quartz_chip',
    preferredTrigger: 'thriving_habits',
    noteTemplate: 'Caught a clean glint of sun along the cobblestones. {name} dug it out for you.',
  },
  {
    catalogId: 'paper-birch-bark',
    title: 'Curled Birch Bark',
    icon: 'birch_bark',
    preferredTrigger: 'steady_moment',
    noteTemplate: 'Soft enough to write a one-line intention on. {name} tucked it by the tent.',
  },
  {
    catalogId: 'carved-shell-button',
    title: 'Pond Shell Button',
    icon: 'shell_button',
    preferredTrigger: 'steady_moment',
    noteTemplate: 'Shining pale at the water’s edge. {name} brought it back with muddy paws.',
  },
  {
    catalogId: 'four-leaf-clover',
    title: 'Pressed Clover',
    icon: 'clover_leaf',
    preferredTrigger: 'thriving_habits',
    noteTemplate: 'Growing right where the moss is thickest. {name} circled it twice before picking it.',
  },
  {
    catalogId: 'morning-dew-bead',
    title: 'Glass Dew Marble',
    icon: 'dew_bead',
    preferredTrigger: 'steady_moment',
    noteTemplate: 'Clear as an unhurried morning. {name} spotted it beneath the observatory glass.',
  },
  {
    catalogId: 'silver-lichen-twig',
    title: 'Silver Lichen Twig',
    icon: 'lichen_twig',
    preferredTrigger: 'steady_moment',
    noteTemplate: 'Slow growth takes quiet time. {name} laid this neatly across the stepping stone.',
  },
  {
    catalogId: 'tiny-star-seed',
    title: 'Lantern Star Seed',
    icon: 'star_seed',
    preferredTrigger: 'radiant_evening',
    noteTemplate: 'Glows faintly under the dome glass. {name} saved it from a clear night watch.',
  },
] as const;

const VALID_ICONS = new Set<KeepsakeIconId>(KEEPSAKE_CATALOG.map((item) => item.icon));

function sanitizeKeepsakeRecord(raw: unknown): KeepsakeRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || typeof obj.date !== 'string' || typeof obj.title !== 'string') {
    return null;
  }
  const icon =
    typeof obj.icon === 'string' && VALID_ICONS.has(obj.icon as KeepsakeIconId)
      ? (obj.icon as KeepsakeIconId)
      : 'river_stone';
  const species =
    obj.companionSpecies === 'fox' ||
    obj.companionSpecies === 'cat' ||
    obj.companionSpecies === 'owl' ||
    obj.companionSpecies === 'sprout'
      ? obj.companionSpecies
      : 'fox';
  const trigger: KeepsakeTriggerKind =
    obj.trigger === 'rainy_checkin' ||
    obj.trigger === 'return_after_absence' ||
    obj.trigger === 'radiant_evening' ||
    obj.trigger === 'unstick_breakthrough' ||
    obj.trigger === 'thriving_habits' ||
    obj.trigger === 'steady_moment'
      ? obj.trigger
      : 'steady_moment';

  return {
    id: obj.id,
    date: obj.date,
    catalogId: typeof obj.catalogId === 'string' ? obj.catalogId : obj.id,
    title: obj.title.slice(0, 64),
    icon,
    note: typeof obj.note === 'string' ? obj.note.slice(0, 260) : '',
    weatherSummary: typeof obj.weatherSummary === 'string' ? obj.weatherSummary.slice(0, 80) : '',
    trigger,
    companionName: typeof obj.companionName === 'string' && obj.companionName.trim() ? obj.companionName.trim() : 'Pip',
    companionSpecies: species,
    viewed: Boolean(obj.viewed),
    earnedAt: typeof obj.earnedAt === 'number' && Number.isFinite(obj.earnedAt) ? obj.earnedAt : Date.now(),
  };
}

export function loadKeepsakes(): KeepsakeRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEEPSAKES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seenDates = new Set<string>();
    const list: KeepsakeRecord[] = [];
    for (const item of parsed) {
      const clean = sanitizeKeepsakeRecord(item);
      if (clean && !seenDates.has(clean.date)) {
        seenDates.add(clean.date);
        list.push(clean);
      }
    }
    return list.sort((a, b) => b.date.localeCompare(a.date));
  } catch {
    return [];
  }
}

export function saveKeepsakes(records: KeepsakeRecord[]): KeepsakeRecord[] {
  const sorted = [...records].sort((a, b) => b.date.localeCompare(a.date));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(KEEPSAKES_STORAGE_KEY, JSON.stringify(sorted));
    } catch {
      // Ignore storage quota errors
    }
  }
  return sorted;
}

function buildBondPostscript(bondTier: CompanionBondTierId, name: string): string {
  if (bondTier === 'kindred_spirit') {
    return ` ${name} stayed right beside your boots the whole evening.`;
  }
  if (bondTier === 'loyal_keeper') {
    return ` ${name} tucked it carefully in your favorite corner.`;
  }
  return '';
}

function formatWeatherSummary(weather: WeatherState): string {
  const sky =
    weather.skyCondition === 'clear'
      ? 'Clear sky'
      : weather.skyCondition === 'partly_cloudy'
        ? 'Drifting clouds'
        : weather.skyCondition === 'drizzle'
          ? 'Passing drizzle'
          : 'Rainstorm';
  const atmo =
    weather.atmosphereMode === 'radiant'
      ? 'Warm twilight'
      : weather.atmosphereMode === 'misty'
        ? 'Quiet mist'
        : 'Soft daylight';
  return `${sky} · ${atmo}`;
}

function hasAnyValidPillar(log: DailyLog): boolean {
  return (
    (typeof log.physical === 'number' && log.physical >= 1 && log.physical <= 5) ||
    (typeof log.mental === 'number' && log.mental >= 1 && log.mental <= 5) ||
    (typeof log.spiritual === 'number' && log.spiritual >= 1 && log.spiritual <= 5)
  );
}

function hasAllThreePillars(log: DailyLog): boolean {
  return (
    typeof log.physical === 'number' &&
    log.physical >= 1 &&
    typeof log.mental === 'number' &&
    log.mental >= 1 &&
    typeof log.spiritual === 'number' &&
    log.spiritual >= 1
  );
}

function hasJournalText(journal?: JournalEntry | null): boolean {
  if (!journal) return false;
  return (
    journal.win.trim().length > 0 ||
    journal.leak.trim().length > 0 ||
    journal.lever.trim().length > 0 ||
    journal.freeText.trim().length > 0
  );
}

export interface EvaluateKeepsakeInput {
  dateKey: string;
  existingKeepsakes: KeepsakeRecord[];
  log: DailyLog;
  journal?: JournalEntry | null;
  weather: WeatherState;
  decay: DecayState;
  companion: CompanionProfile;
  triggerHint?: 'checkin' | 'habit' | 'journal' | 'unstick';
}

/**
 * Evaluates whether the user's current real-life action unlocks today's single daily keepsake.
 * Enforces max 1 keepsake per calendar day (local YYYY-MM-DD) and prefers non-repeating catalog finds.
 */
export function evaluateKeepsakeUnlock(input: EvaluateKeepsakeInput): KeepsakeRecord | null {
  const { dateKey, existingKeepsakes, log, journal, weather, decay, companion, triggerHint } = input;

  // Hard cap: max 1 keepsake per calendar day
  if (existingKeepsakes.some((k) => k.date === dateKey)) {
    return null;
  }

  const engaged = hasAnyValidPillar(log) || log.completedHabitIds.length > 0 || log.unstickWins > 0 || hasJournalText(journal);
  if (!engaged) return null;

  let matchedTrigger: KeepsakeTriggerKind | null = null;

  // 1. First return day after a 3+ day absence
  if (decay.isRestoring || (decay.daysAway >= 3 && engaged)) {
    matchedTrigger = 'return_after_absence';
  }
  // 2. Breaking starting paralysis via the Stuck / Off? Helper
  else if (triggerHint === 'unstick' || log.unstickWins >= 1) {
    matchedTrigger = 'unstick_breakthrough';
  }
  // 3. Completing a check-in on a rainy or low-Mental day
  else if (
    hasAnyValidPillar(log) &&
    (weather.skyCondition === 'drizzle' ||
      weather.skyCondition === 'storm' ||
      (typeof log.mental === 'number' && log.mental <= 2))
  ) {
    matchedTrigger = 'rainy_checkin';
  }
  // 4. High Spiritual / radiant evening
  else if (
    (weather.atmosphereMode === 'radiant' ||
      (typeof log.spiritual === 'number' && log.spiritual >= 4)) &&
    (hasAnyValidPillar(log) || hasJournalText(journal))
  ) {
    matchedTrigger = 'radiant_evening';
  }
  // 5. Logging 3+ habits on a clear / thriving day
  else if (
    log.completedHabitIds.length >= 3 &&
    (weather.skyCondition === 'clear' || weather.campVitalityMode === 'thriving')
  ) {
    matchedTrigger = 'thriving_habits';
  }
  // 6. Quiet steady day (all 3 pillars logged, or journal + check-in/habits)
  else if (
    hasAllThreePillars(log) ||
    (hasJournalText(journal) && (hasAnyValidPillar(log) || log.completedHabitIds.length >= 1))
  ) {
    matchedTrigger = 'steady_moment';
  }

  if (!matchedTrigger) return null;

  const collectedIds = new Set(existingKeepsakes.map((k) => k.catalogId));

  // Prefer an uncollected item for the exact trigger, then any uncollected general find, then cycle cleanly
  const matchingTriggerItems = KEEPSAKE_CATALOG.filter(
    (item) => item.preferredTrigger === matchedTrigger
  );
  let chosen = matchingTriggerItems.find((item) => !collectedIds.has(item.catalogId));

  if (!chosen && (matchedTrigger === 'thriving_habits' || matchedTrigger === 'steady_moment')) {
    chosen = KEEPSAKE_CATALOG.find(
      (item) =>
        (item.preferredTrigger === 'thriving_habits' || item.preferredTrigger === 'steady_moment') &&
        !collectedIds.has(item.catalogId)
    );
  }

  if (!chosen) {
    chosen = KEEPSAKE_CATALOG.find((item) => !collectedIds.has(item.catalogId));
  }

  if (!chosen) {
    // All 22 unique finds collected -> pick deterministically by date hash from trigger matches or full catalog
    const pool = matchingTriggerItems.length > 0 ? matchingTriggerItems : KEEPSAKE_CATALOG;
    const hash = dateKey.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7);
    chosen = pool[Math.abs(hash) % pool.length];
  }

  const bondTier = getCompanionBondTier(companion.bondPoints);
  const baseNote = chosen.noteTemplate.replace(/\{name\}/g, companion.name);
  const fullNote = `${baseNote}${buildBondPostscript(bondTier.id, companion.name)}`;

  return {
    id: `keepsake-${dateKey}-${chosen.catalogId}`,
    date: dateKey,
    catalogId: chosen.catalogId,
    title: chosen.title,
    icon: chosen.icon,
    note: fullNote,
    weatherSummary: formatWeatherSummary(weather),
    trigger: matchedTrigger,
    companionName: companion.name,
    companionSpecies: companion.species,
    viewed: false,
    earnedAt: Date.now(),
  };
}
