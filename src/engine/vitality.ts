import type {
  AtmosphereLevel,
  AtmosphereMode,
  BotanicalMaturityStage,
  CampVitalityMode,
  CheckInSlot,
  CityGrowth,
  CityTierInfo,
  CompanionProfile,
  DailyCheckInSlot,
  DailyLog,
  DaylightPhase,
  DecayState,
  Habit,
  JournalEntry,
  LushnessLevel,
  MonthlyGoal,
  Pillar,
  PillarSignatureLevels,
  PrecipitationLevel,
  RollingVitality,
  Season,
  SkyCondition,
  TerrariumEvolution,
  WeatherState,
} from '../types/models';
import { addCalendarDays, compareDateKeys, getLastNCalendarDays, parseLocalDateKey } from '../utils/dates';

export const RECENCY_WEIGHTS = [1.0, 0.85, 0.72, 0.6, 0.5, 0.42, 0.35] as const;

export const DAILY_GROWTH_CAP = 6.0;
export const MONTHLY_GOAL_GROWTH_CAP = 15.0;
export const EVERGREEN_BASE_POINTS = 700;
export const EVERGREEN_STEP_POINTS = 250;

export const CITY_TIERS: readonly CityTierInfo[] = [
  { tier: 0, name: 'Lantern Camp', minPoints: 0 },
  { tier: 1, name: 'Timber Cabin & Path', minPoints: 25 },
  { tier: 2, name: 'Glass Greenhouse', minPoints: 90 },
  { tier: 3, name: 'Stone Bridge & Windmill', minPoints: 220 },
  { tier: 4, name: 'Watchtower & Terraced Garden', minPoints: 420 },
  { tier: 5, name: 'Thriving Terrarium Village', minPoints: 700 },
] as const;

export const PRISTINE_DECAY_STATE: DecayState = {
  stage: 'pristine',
  decayLevel: 0,
  isRestoring: false,
  daysAway: 0,
  returnStreakDays: 0,
};

/**
 * Validates whether a pillar score is a real logged rating between 1 and 5.
 * Unlogged (null/undefined/NaN/out-of-range) values are strictly excluded.
 */
export function isValidPillarScore(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 5;
}

/**
 * Checks whether a single AM or PM check-in slot has at least one valid pillar rating (1..5).
 */
export function hasSlotAnyPillarLogged(slot?: DailyCheckInSlot | null): boolean {
  if (!slot) return false;
  return (
    isValidPillarScore(slot.physical) ||
    isValidPillarScore(slot.mental) ||
    isValidPillarScore(slot.spiritual)
  );
}

/**
 * Pure helper that keeps top-level `physical`, `mental`, and `spiritual` daily averages
 * continuously in sync with optional `am` and `pm` check-in slots:
 * - Both `am[p]` and `pm[p]` present -> `(am[p] + pm[p]) / 2` rounded to 1 decimal (e.g. `3.5`)
 * - Only `am[p]` present -> `am[p]`
 * - Only `pm[p]` present -> `pm[p]`
 * - Neither present (legacy single-entry log) -> preserve existing top-level `log[p]` untouched (`null` stays `null`)
 */
export function deriveDailyPillarScores(
  log: Pick<DailyLog, 'physical' | 'mental' | 'spiritual' | 'am' | 'pm'>
): {
  physical: number | null;
  mental: number | null;
  spiritual: number | null;
} {
  const resolvePillar = (pillar: Pillar): number | null => {
    const amVal = isValidPillarScore(log.am?.[pillar]) ? (log.am![pillar] as number) : null;
    const pmVal = isValidPillarScore(log.pm?.[pillar]) ? (log.pm![pillar] as number) : null;

    if (amVal !== null && pmVal !== null) {
      return round1((amVal + pmVal) / 2);
    }
    if (amVal !== null) return amVal;
    if (pmVal !== null) return pmVal;
    return isValidPillarScore(log[pillar]) ? log[pillar] : null;
  };

  return {
    physical: resolvePillar('physical'),
    mental: resolvePillar('mental'),
    spiritual: resolvePillar('spiritual'),
  };
}

/**
 * Pure helper that writes a single pillar score into the selected AM/PM slot
 * and recomputes top-level daily scores while preserving untouched legacy pillars.
 */
export function applySlotScoreToDailyLog(
  log: DailyLog,
  slot: CheckInSlot,
  pillar: Pillar,
  score: number | null,
  nowMs = Date.now()
): DailyLog {
  const otherSlot: CheckInSlot = slot === 'am' ? 'pm' : 'am';
  const nextSlotRecord: DailyCheckInSlot = {
    ...(log[slot] ?? {}),
    [pillar]: score,
    updatedAt: nowMs,
  };

  const otherHasPillar = isValidPillarScore(log[otherSlot]?.[pillar]);
  const candidate: DailyLog = {
    ...log,
    // If clearing a legacy single-entry score where neither slot holds a value, clear top-level too
    [pillar]: score === null && !otherHasPillar ? null : log[pillar],
    [slot]: nextSlotRecord,
    updatedAt: nowMs,
  };

  const derived = deriveDailyPillarScores(candidate);
  return {
    ...candidate,
    physical: derived.physical,
    mental: derived.mental,
    spiritual: derived.spiritual,
  };
}

/**
 * Parses a local "HH:MM" (24h) string into minutes since midnight (0..1439).
 */
export function parseTimeToMinutes(raw: string | number | null | undefined): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
}

/**
 * Formats minutes since midnight (supports wrapped values >= 1440) as "HH:MM".
 */
export function formatMinutesToHHMM(mins: number): string {
  if (!Number.isFinite(mins)) return '00:00';
  const normalized = ((Math.round(mins) % 1440) + 1440) % 1440;
  const hh = Math.floor(normalized / 60);
  const mm = normalized % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Formats minutes since midnight (supports wrapped values >= 1440) as "9:30 AM" / "10:15 PM".
 */
export function formatMinutesToTime12(mins: number): string {
  if (!Number.isFinite(mins)) return '';
  const normalized = ((Math.round(mins) % 1440) + 1440) % 1440;
  const hh24 = Math.floor(normalized / 60);
  const mm = normalized % 60;
  const suffix = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = hh24 % 12 === 0 ? 12 : hh24 % 12;
  return `${hh12}:${String(mm).padStart(2, '0')} ${suffix}`;
}

/**
 * Evaluates whether a logged numeric or time tracker value satisfies the habit's target
 * (or counts as completed when any valid value is logged and no target is configured).
 */
export function doesTrackerMeetTarget(
  habit: Pick<Habit, 'inputType' | 'targetValue' | 'targetDirection'>,
  rawValue: number | string | null | undefined
): boolean {
  const inputType = habit.inputType ?? 'check';
  if (rawValue === null || rawValue === undefined || rawValue === '') return false;

  if (inputType === 'number') {
    const val = typeof rawValue === 'number' ? rawValue : Number(rawValue);
    if (!Number.isFinite(val)) return false;
    const hasTarget =
      habit.targetValue !== undefined &&
      habit.targetValue !== null &&
      habit.targetValue !== '' &&
      Number.isFinite(Number(habit.targetValue));
    if (!hasTarget) return val > 0;
    const target = Number(habit.targetValue);
    const direction = habit.targetDirection ?? 'at_least';
    return direction === 'at_most' ? val <= target : val >= target;
  }

  if (inputType === 'time') {
    const mins = parseTimeToMinutes(rawValue);
    if (mins === null) return false;
    const targetMins =
      typeof habit.targetValue === 'string' ? parseTimeToMinutes(habit.targetValue) : null;
    if (targetMins === null) return true;
    const direction = habit.targetDirection ?? 'at_most';
    // Handle late-night wrap (e.g. bedtime target 23:00 vs logged 00:30)
    const adjustForNight = (m: number): number =>
      targetMins >= 18 * 60 && m < 4 * 60 ? m + 1440 : m;
    const cmpVal = adjustForNight(mins);
    const cmpTarget = targetMins;
    return direction === 'at_least' ? cmpVal >= cmpTarget : cmpVal <= cmpTarget;
  }

  return Boolean(rawValue);
}

/**
 * Pure helper that updates `log.trackerValues[habit.id]` and keeps `log.completedHabitIds`
 * automatically synced based on `doesTrackerMeetTarget`.
 */
export function applyTrackerValueToDailyLog(
  log: DailyLog,
  habit: Habit,
  value: number | string | null,
  nowMs = Date.now()
): DailyLog {
  const nextTrackerValues: Record<string, number | string> = {
    ...(log.trackerValues ?? {}),
  };

  if (value === null || value === '' || (typeof value === 'number' && !Number.isFinite(value))) {
    delete nextTrackerValues[habit.id];
  } else {
    nextTrackerValues[habit.id] = value;
  }

  const meetsTarget = doesTrackerMeetTarget(habit, nextTrackerValues[habit.id]);
  const exists = log.completedHabitIds.includes(habit.id);
  let nextCompleted = log.completedHabitIds;
  if (meetsTarget && !exists) {
    nextCompleted = [...log.completedHabitIds, habit.id];
  } else if (!meetsTarget && exists) {
    nextCompleted = log.completedHabitIds.filter((id) => id !== habit.id);
  }

  const hasAnyTrackerValues = Object.keys(nextTrackerValues).length > 0;
  return {
    ...log,
    completedHabitIds: nextCompleted,
    ...(hasAnyTrackerValues ? { trackerValues: nextTrackerValues } : { trackerValues: undefined }),
    updatedAt: nowMs,
  };
}

/**
 * Returns true if the user logged at least one AM pillar today, OR logged a legacy
 * pre-v1.0.4 single-entry score (no explicit AM/PM slot yet).
 */
export function hasAmPillarLogged(log?: DailyLog | null): boolean {
  if (!log) return false;
  if (hasSlotAnyPillarLogged(log.am)) return true;
  if (!hasSlotAnyPillarLogged(log.pm) && hasAnyPillarLogged(log)) return true;
  return false;
}

/**
 * Returns true ONLY if the user logged at least one PM pillar today.
 */
export function hasPmPillarLogged(log?: DailyLog | null): boolean {
  if (!log) return false;
  return hasSlotAnyPillarLogged(log.pm);
}

/**
 * Returns true when both AM and PM slots contain at least one logged pillar score.
 */
export function hasBothAmPmLogged(log?: DailyLog | null): boolean {
  if (!log) return false;
  return hasSlotAnyPillarLogged(log.am) && hasSlotAnyPillarLogged(log.pm);
}

/**
 * Computes a 7-day exponentially weighted rolling vitality average ending on `anchorDate`.
 * Unlogged days are never treated as 0 — weights are normalized strictly over present days.
 */
export function computeRollingVitality(
  logsByDate: Map<string, DailyLog>,
  anchorDate: string
): RollingVitality {
  const pillars: Pillar[] = ['physical', 'mental', 'spiritual'];
  const weightedSums: Record<Pillar, number> = { physical: 0, mental: 0, spiritual: 0 };
  const weightTotals: Record<Pillar, number> = { physical: 0, mental: 0, spiritual: 0 };
  let loggedDaysCount = 0;

  for (let lag = 0; lag < RECENCY_WEIGHTS.length; lag += 1) {
    const dateKey = addCalendarDays(anchorDate, -lag);
    const log = logsByDate.get(dateKey);
    if (!log) continue;

    const weight = RECENCY_WEIGHTS[lag];
    let hasAnyPillar = false;

    for (const pillar of pillars) {
      const score = log[pillar];
      if (isValidPillarScore(score)) {
        weightedSums[pillar] += score * weight;
        weightTotals[pillar] += weight;
        hasAnyPillar = true;
      }
    }

    if (hasAnyPillar) {
      loggedDaysCount += 1;
    }
  }

  const physical =
    weightTotals.physical > 0 ? round1(weightedSums.physical / weightTotals.physical) : null;
  const mental =
    weightTotals.mental > 0 ? round1(weightedSums.mental / weightTotals.mental) : null;
  const spiritual =
    weightTotals.spiritual > 0 ? round1(weightedSums.spiritual / weightTotals.spiritual) : null;

  const presentScores = [physical, mental, spiritual].filter(
    (s): s is number => s !== null
  );
  const overall =
    presentScores.length > 0
      ? round1(presentScores.reduce((acc, s) => acc + s, 0) / presentScores.length)
      : null;

  return {
    physical,
    mental,
    spiritual,
    overall,
    loggedDaysCount,
  };
}

/**
 * Checks whether a journal entry has any non-empty reflection text.
 */
export function hasJournalContent(entry: JournalEntry): boolean {
  return (
    entry.win.trim().length > 0 ||
    entry.leak.trim().length > 0 ||
    entry.lever.trim().length > 0 ||
    entry.freeText.trim().length > 0
  );
}

/**
 * Checks whether a DailyLog has at least one valid pillar rating (1..5).
 */
export function hasAnyPillarLogged(log: DailyLog): boolean {
  return (
    isValidPillarScore(log.physical) ||
    isValidPillarScore(log.mental) ||
    isValidPillarScore(log.spiritual)
  );
}

/**
 * Returns true if the user logged any pillar <= 2 today, signaling a tough/heavy day
 * where the companion offers quiet warmth rather than pressure.
 */
export function isToughDayLog(log?: DailyLog | null): boolean {
  if (!log) return false;
  return (
    (isValidPillarScore(log.physical) && log.physical <= 2) ||
    (isValidPillarScore(log.mental) && log.mental <= 2) ||
    (isValidPillarScore(log.spiritual) && log.spiritual <= 2)
  );
}

/**
 * Returns true if the user had any meaningful engagement on that calendar day.
 */
export function isEngagedDay(log?: DailyLog, journal?: JournalEntry): boolean {
  if (log) {
    if (hasAnyPillarLogged(log)) return true;
    if (log.completedHabitIds.length > 0) return true;
    if (Number.isFinite(log.unstickWins) && log.unstickWins > 0) return true;
  }
  if (journal && hasJournalContent(journal)) return true;
  return false;
}

/**
 * Computes signed local calendar day difference (newer - older), DST-safe via local noon.
 */
export function calendarDaysBetween(olderDateKey: string, newerDateKey: string): number {
  const older = parseLocalDateKey(olderDateKey);
  const newer = parseLocalDateKey(newerDateKey);
  return Math.round((newer.getTime() - older.getTime()) / 86_400_000);
}

/**
 * Maps a local YYYY-MM-DD date key to a real calendar season (Northern meteorological).
 */
export function deriveSeason(dateKey: string): Season {
  const parts = dateKey.split('-');
  const month = parts.length >= 2 ? Number(parts[1]) : new Date().getMonth() + 1;
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  if (month >= 9 && month <= 11) return 'autumn';
  return 'winter';
}

/**
 * Multi-year, anti-spam, permanent terrarium city growth calculation.
 * Never decreases when days are missed or goals are archived.
 *
 * Per-calendar-day cap (max +6.0 pts/day):
 * - >=1 pillar logged: +2.0
 * - Habit completions: +0.5 each (capped at +2.0/day)
 * - Non-empty journal entry: +1.0
 * - >=1 unstickWin: +1.0
 *
 * Monthly goal reps bonus:
 * - +0.5 per rep, capped at +15.0 pts per calendar month (`goal.month`).
 *
 * Beyond Tier 5 (700 pts): Evergreen Mastery advances every +250 pts.
 */
export function computeCityGrowth(
  allLogs: DailyLog[],
  allJournals: JournalEntry[],
  allGoals: MonthlyGoal[] = []
): CityGrowth {
  const logsMap = new Map<string, DailyLog>();
  for (const log of allLogs) {
    logsMap.set(log.date, log);
  }

  const journalsMap = new Map<string, JournalEntry>();
  for (const journal of allJournals) {
    journalsMap.set(journal.date, journal);
  }

  const allDates = new Set<string>([...logsMap.keys(), ...journalsMap.keys()]);
  let rawTotal = 0;

  for (const dateKey of allDates) {
    const log = logsMap.get(dateKey);
    const journal = journalsMap.get(dateKey);

    let dayPts = 0;
    if (log) {
      if (hasAnyPillarLogged(log)) {
        dayPts += 2.0;
      }
      if (hasBothAmPmLogged(log)) {
        dayPts += 0.5;
      }
      const habitCount = Math.max(0, log.completedHabitIds.length);
      dayPts += Math.min(2.0, habitCount * 0.5);

      if (Number.isFinite(log.unstickWins) && log.unstickWins >= 1) {
        dayPts += 1.0;
      }
    }

    if (journal && hasJournalContent(journal)) {
      dayPts += 1.0;
    }

    rawTotal += Math.min(DAILY_GROWTH_CAP, dayPts);
  }

  const goalPtsByMonth = new Map<string, number>();
  for (const goal of allGoals) {
    const reps = Number.isFinite(goal.currentReps) ? Math.max(0, Math.floor(goal.currentReps)) : 0;
    const monthKey = goal.month || 'unknown';
    goalPtsByMonth.set(monthKey, (goalPtsByMonth.get(monthKey) ?? 0) + reps * 0.5);
  }

  for (const monthPts of goalPtsByMonth.values()) {
    rawTotal += Math.min(MONTHLY_GOAL_GROWTH_CAP, monthPts);
  }

  const totalPoints = round1(rawTotal);

  let currentTier = CITY_TIERS[0];
  let nextTier: CityTierInfo | null = null;

  for (let i = 0; i < CITY_TIERS.length; i += 1) {
    if (totalPoints >= CITY_TIERS[i].minPoints) {
      currentTier = CITY_TIERS[i];
      nextTier = CITY_TIERS[i + 1] ?? null;
    }
  }

  const isMaxTier = nextTier === null;
  let progressRatio = 1;
  if (nextTier !== null) {
    const span = nextTier.minPoints - currentTier.minPoints;
    progressRatio =
      span > 0 ? Math.min(1, Math.max(0, (totalPoints - currentTier.minPoints) / span)) : 1;
  }

  let evergreenRank = 0;
  let nextMilestoneProgress = progressRatio;
  let nextEvergreenPoints: number | null = null;

  if (totalPoints >= EVERGREEN_BASE_POINTS) {
    const excess = totalPoints - EVERGREEN_BASE_POINTS;
    evergreenRank = Math.floor(excess / EVERGREEN_STEP_POINTS);
    const remainder = excess - evergreenRank * EVERGREEN_STEP_POINTS;
    nextMilestoneProgress = Math.min(1, Math.max(0, remainder / EVERGREEN_STEP_POINTS));
    nextEvergreenPoints = EVERGREEN_BASE_POINTS + (evergreenRank + 1) * EVERGREEN_STEP_POINTS;
  }

  return {
    totalPoints,
    tier: currentTier.tier,
    tierName: currentTier.name,
    currentTierMinPoints: currentTier.minPoints,
    nextTierPoints: nextTier ? nextTier.minPoints : null,
    nextTierName: nextTier ? nextTier.name : null,
    progressRatio,
    isMaxTier,
    evergreenRank,
    nextMilestoneProgress,
    nextEvergreenPoints,
  };
}

/**
 * Formats an Evergreen mastery rank as Roman numerals (I, II, III, IV...) for compact badges.
 */
export function formatRomanRank(rank: number): string {
  const n = Math.max(1, Math.floor(rank));
  const numerals: ReadonlyArray<[number, string]> = [
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  const maxIterations = 400;
  let iterations = 0;
  let rem = n;
  let out = '';
  for (const [val, sym] of numerals) {
    while (rem >= val && iterations < maxIterations) {
      out += sym;
      rem -= val;
      iterations += 1;
    }
  }
  return out;
}

/**
 * Computes reversible visual neglect & gradual 3-day restoration state from activity history.
 * Permanent cityTier is NEVER erased; returning restores the camp smoothly across 3 active days.
 */
export function computeDecayAndRestoration(
  logsByDate: Map<string, DailyLog>,
  journalsByDate: Map<string, JournalEntry>,
  anchorDate: string
): DecayState {
  const candidateDates = new Set<string>([...logsByDate.keys(), ...journalsByDate.keys()]);
  const activeDates: string[] = [];

  for (const dateKey of candidateDates) {
    if (compareDateKeys(dateKey, anchorDate) > 0) continue;
    if (isEngagedDay(logsByDate.get(dateKey), journalsByDate.get(dateKey))) {
      activeDates.push(dateKey);
    }
  }

  if (activeDates.length === 0) {
    return { ...PRISTINE_DECAY_STATE };
  }

  activeDates.sort(compareDateKeys);

  const earliestActive = activeDates[0];
  const latestActive = activeDates[activeDates.length - 1];
  const accountAgeDays = Math.max(0, calendarDaysBetween(earliestActive, anchorDate));
  const daysSinceLastActivity = Math.max(0, calendarDaysBetween(latestActive, anchorDate));

  // New-User Guard: brand-new users (< 3 engaged days or Day 1-3) never see decay
  if (activeDates.length < 3 || (accountAgeDays < 4 && daysSinceLastActivity <= 2)) {
    return {
      stage: 'pristine',
      decayLevel: 0,
      isRestoring: false,
      daysAway: 0,
      returnStreakDays: activeDates.length,
    };
  }

  // Active Neglect Progression
  if (daysSinceLastActivity >= 7) {
    return {
      stage: 'ruins',
      decayLevel: 1.0,
      isRestoring: false,
      daysAway: daysSinceLastActivity,
      returnStreakDays: 0,
    };
  }

  if (daysSinceLastActivity >= 4) {
    return {
      stage: 'weathered',
      decayLevel: 0.7,
      isRestoring: false,
      daysAway: daysSinceLastActivity,
      returnStreakDays: 0,
    };
  }

  if (daysSinceLastActivity >= 2) {
    return {
      stage: 'quiet_overgrowth',
      decayLevel: 0.35,
      isRestoring: false,
      daysAway: daysSinceLastActivity,
      returnStreakDays: 0,
    };
  }

  // User is currently active (daysSinceLastActivity <= 1): evaluate 3-Day Restoration Arc
  const maxIterations = 400;
  let iterations = 0;
  let streakStartIdx = activeDates.length - 1;
  while (streakStartIdx > 0 && iterations < maxIterations) {
    iterations += 1;
    const gap = calendarDaysBetween(activeDates[streakStartIdx - 1], activeDates[streakStartIdx]);
    if (gap === 1) {
      streakStartIdx -= 1;
    } else {
      break;
    }
  }

  const returnStreakDays = activeDates.length - streakStartIdx;
  const priorGapDays =
    streakStartIdx > 0
      ? calendarDaysBetween(activeDates[streakStartIdx - 1], activeDates[streakStartIdx])
      : 0;

  if (priorGapDays >= 4 && returnStreakDays === 1) {
    return {
      stage: 'restoring',
      decayLevel: 0.55,
      isRestoring: true,
      daysAway: priorGapDays,
      returnStreakDays: 1,
    };
  }

  if (priorGapDays >= 4 && returnStreakDays === 2) {
    return {
      stage: 'restoring',
      decayLevel: 0.25,
      isRestoring: true,
      daysAway: priorGapDays,
      returnStreakDays: 2,
    };
  }

  return {
    stage: 'pristine',
    decayLevel: 0.0,
    isRestoring: false,
    daysAway: 0,
    returnStreakDays,
  };
}

/**
 * Builds a live 1-line Camp Dispatch summarizing what the miniature residents
 * are actually doing right now based on decay/restoration, weather, season, and tier.
 */
export function buildCampDispatch(
  skyCondition: SkyCondition,
  campVitalityMode: CampVitalityMode,
  atmosphereMode: AtmosphereMode,
  cityTier: number,
  isRestDay: boolean,
  decay?: DecayState,
  season?: Season,
  evergreenRank = 0,
  companion?: Pick<CompanionProfile, 'name' | 'species'>,
  isToughDay = false
): string {
  const cName = companion?.name?.trim() || 'Pip';

  // Reversible Ruins & Restoration dispatches take gentle narrative priority
  if (decay) {
    if (decay.isRestoring) {
      return decay.returnStreakDays >= 2
        ? `Welcome back—${cName} is helping clear the last moss while camp lanterns glow warm again.`
        : `Welcome back—${cName} leaped up with bright sparks to help clear vines as the hearth relights.`;
    }
    if (decay.stage === 'ruins') {
      return `Wild vines reclaimed camp while ${cName} napped by the cold ash pit—one check-in wakes the hearth.`;
    }
    if (decay.stage === 'weathered') {
      return `Ivy crept over the eaves while ${cName} sat quietly at the path edge, watching for you.`;
    }
    if (decay.stage === 'quiet_overgrowth') {
      return `${cName} is sitting patiently at the edge of the cobblestone path, waiting whenever you’re ready.`;
    }
  }

  // Tough day empathy (any logged pillar <= 2 today): warmth over guilt
  if (isToughDay) {
    if (skyCondition === 'storm' || skyCondition === 'drizzle') {
      return `Heavy skies today. ${cName} curled up by the lantern to keep you company—just do one small thing.`;
    }
    return `Taking it gentle today. ${cName} curled up beside the warm hearth with you—one small step is plenty.`;
  }

  if (isRestDay) {
    if (cityTier === 0) {
      return `Quiet rest day by the lantern tent—${cName} is curled on the moss until you check in.`;
    }
    return `Calm rest day across camp—${cName} is resting near the path until you tune the sky.`;
  }

  // 1. Storm / heavy rain takes top visual priority
  if (skyCondition === 'storm') {
    if (cityTier === 0) {
      return `Rainstorm passing—${cName} tucked under the lantern tent glow while puddles ripple outside.`;
    }
    if (cityTier <= 2) {
      return `Rainstorm rolled in—residents popped bright umbrellas while ${cName} stayed cozy by the hearth.`;
    }
    return `Rainstorm across the dome—villagers raised umbrellas while ${cName} watched the rain from the warm eaves.`;
  }

  // 2. Light drizzle
  if (skyCondition === 'drizzle') {
    if (cityTier === 0) {
      return `Light drizzle—the camper popped an umbrella while ${cName} splashed near the rain pools.`;
    }
    if (cityTier === 1) {
      return `Drizzle rolled in—villagers opened umbrellas while ${cName} trotted beside the puddles.`;
    }
    return `Drizzle rolled in—villagers popped bright umbrellas while ${cName} splashed through the rain pools.`;
  }

  // 3. Low Physical resting/recovery mood (warm, never gloomy)
  if (campVitalityMode === 'resting') {
    if (cityTier === 0) {
      return `Camp is recharging—${cName} is resting warmly beside the lantern tent with you.`;
    }
    return `Camp is recharging—${cName} curled up by the cabin glow while cozy hearth steam rises above the roof.`;
  }

  // 4. Radiant Spiritual twilight + campfire + fireflies (or Evergreen meteor / winter snow glow)
  if (atmosphereMode === 'radiant') {
    if (evergreenRank >= 3 && skyCondition === 'clear') {
      return `Radiant skies above the mossy archway—${cName} watched shooting stars cross the glowing dome.`;
    }
    if (season === 'winter') {
      return `Crisp winter twilight—soft snow flurries drift past glowing hearth windows while ${cName} watches.`;
    }
    if (cityTier === 0) {
      return `Golden twilight & crackling fire—${cName} is chasing drifting fireflies beside the lantern tent.`;
    }
    if (cityTier >= 3) {
      return skyCondition === 'clear'
        ? `Clear skies & crackling fire—${cName} chased fireflies past the clearing while lanterns glowed.`
        : `Golden twilight & crackling fire—${cName} lingered by the warm firelight under drifting clouds.`;
    }
    return `Golden twilight & crackling campfire—${cName} hopped after fireflies beside the glowing hearth.`;
  }

  // 5. Clear & Thriving peak outdoor buzz
  if (skyCondition === 'clear' && campVitalityMode === 'thriving') {
    if (evergreenRank >= 4) {
      return `Clear skies over the Evergreen village—${cName} and a woodland deer wandered past the observatory ring.`;
    }
    if (season === 'winter') {
      return `Bright winter snow flurries—roofs are dusted white while ${cName} bounds past glowing windows.`;
    }
    if (season === 'autumn') {
      return `Crisp autumn air—falling leaves drift across the mossy path while ${cName} explores the clearing.`;
    }
    if (cityTier === 0) {
      return `Crisp clear skies—wildflowers are blooming while ${cName} explores the mossy ridge.`;
    }
    if (cityTier === 1) {
      return `Clear skies & thriving moss—${cName} is trotting the cobblestones while songbirds glide overhead.`;
    }
    if (cityTier === 2) {
      return `Clear skies & thriving moss—${cName} is poking around greenhouse sprouts while birds swoop past.`;
    }
    return `Clear skies & thriving camp—${cName} trotted across the stone bridge while birds glided overhead.`;
  }

  // 6. Misty Spiritual atmosphere
  if (atmosphereMode === 'misty') {
    return `Low ground mist drifting across the moss—${cName} is pacing gently along the quiet paths.`;
  }

  // 7. Clear steady or partly cloudy steady
  if (skyCondition === 'clear') {
    if (season === 'winter') {
      return `Crisp winter skies—light snow caps the pines while ${cName} strolls past glowing hearths.`;
    }
    return cityTier >= 3
      ? `Crisp sky over the village—windmill turning smoothly while ${cName} trots over the stone bridge.`
      : `Crisp clear sky—${cName} is out exploring the mossy paths under warm light.`;
  }

  return cityTier >= 2
    ? `Soft drifting clouds—${cName} is trotting calmly between the greenhouse and cobblestone path.`
    : `Soft drifting clouds—${cName} is wandering the mossy path at a calm pace.`;
}

/**
 * Derives terrarium micro-climate, ecosystem modes, lighting, and a live 1-line
 * Camp Dispatch from the rolling 7-day vitality state (never penalizing missed days).
 */
export function deriveWeatherState(
  vitality: RollingVitality,
  todayLog?: DailyLog | null,
  cityTier = 0,
  decay?: DecayState,
  season?: Season,
  evergreenRank = 0,
  companion?: Pick<CompanionProfile, 'name' | 'species'>
): WeatherState {
  const isToughDay = isToughDayLog(todayLog);

  // No check-ins in the 7-day window -> calm neutral resting state
  if (vitality.loggedDaysCount === 0 || vitality.overall === null) {
    const skyCondition: SkyCondition = 'partly_cloudy';
    const campVitalityMode: CampVitalityMode = 'steady';
    const atmosphereMode: AtmosphereMode = 'calm';
    const campDispatch = buildCampDispatch(
      skyCondition,
      campVitalityMode,
      atmosphereMode,
      cityTier,
      true,
      decay,
      season,
      evergreenRank,
      companion,
      isToughDay
    );

    return {
      skyCondition,
      campVitalityMode,
      atmosphereMode,
      campDispatch,
      lushness: 'neutral',
      warmth: 0.45,
      precipitation: 'calm',
      atmosphere: 'misty_overcast',
      fireflies: false,
      sunbeams: false,
      caption: 'Soft mist · Rest day, check in to tune the sky',
    };
  }

  // Resolve effective pillar readings without ever substituting 0 for null
  const phys = vitality.physical ?? (todayLog && isValidPillarScore(todayLog.physical) ? todayLog.physical : null);
  const ment = vitality.mental ?? (todayLog && isValidPillarScore(todayLog.mental) ? todayLog.mental : null);
  const spir = vitality.spiritual ?? (todayLog && isValidPillarScore(todayLog.spiritual) ? todayLog.spiritual : null);

  // 1. skyCondition (Mental average; null defaults to 'partly_cloudy')
  let skyCondition: SkyCondition = 'partly_cloudy';
  let precipitation: PrecipitationLevel = 'breeze';
  if (ment !== null) {
    if (ment >= 3.8) {
      skyCondition = 'clear';
      precipitation = 'calm';
    } else if (ment >= 2.8) {
      skyCondition = 'partly_cloudy';
      precipitation = 'breeze';
    } else if (ment >= 2.0) {
      skyCondition = 'drizzle';
      precipitation = 'light_drizzle';
    } else {
      skyCondition = 'storm';
      precipitation = 'rain';
    }
  } else {
    skyCondition = 'partly_cloudy';
    precipitation = 'calm';
  }

  // 2. campVitalityMode (Physical average; null defaults to 'steady')
  let campVitalityMode: CampVitalityMode = 'steady';
  let lushness: LushnessLevel = 'steady';
  let warmth = 0.55;
  if (phys !== null) {
    warmth = Math.min(1, Math.max(0.2, (phys - 1) / 4));
    if (phys >= 3.8) {
      campVitalityMode = 'thriving';
      lushness = 'vibrant';
    } else if (phys >= 2.6) {
      campVitalityMode = 'steady';
      lushness = 'steady';
    } else {
      campVitalityMode = 'resting';
      lushness = 'dormant';
    }
  } else {
    lushness = 'neutral';
  }

  // 3. atmosphereMode (Spiritual average; null defaults to 'calm')
  let atmosphereMode: AtmosphereMode = 'calm';
  let atmosphere: AtmosphereLevel = 'soft_daylight';
  let fireflies = false;
  if (spir !== null) {
    if (spir >= 3.8) {
      atmosphereMode = 'radiant';
      atmosphere = 'golden_twilight';
      fireflies = skyCondition !== 'storm';
    } else if (spir >= 2.6) {
      atmosphereMode = 'calm';
      atmosphere = 'soft_daylight';
    } else {
      atmosphereMode = 'misty';
      atmosphere = 'misty_overcast';
    }
  }

  const sunbeams =
    skyCondition === 'clear' &&
    atmosphereMode !== 'misty' &&
    (vitality.overall >= 3.6 || campVitalityMode === 'thriving');

  const campDispatch = buildCampDispatch(
    skyCondition,
    campVitalityMode,
    atmosphereMode,
    cityTier,
    false,
    decay,
    season,
    evergreenRank,
    companion,
    isToughDay
  );

  const atmospherePhrase =
    atmosphereMode === 'radiant'
      ? 'Warm twilight'
      : atmosphereMode === 'calm'
        ? 'Soft daylight'
        : 'Quiet mist';

  const bodyPhrase =
    campVitalityMode === 'thriving'
      ? 'thriving energy'
      : campVitalityMode === 'steady'
        ? 'steady energy'
        : 'recharging pace';

  const mindPhrase =
    skyCondition === 'clear'
      ? 'clear sky'
      : skyCondition === 'partly_cloudy'
        ? 'drifting clouds'
        : skyCondition === 'drizzle'
          ? 'passing drizzle'
          : 'sheltering storm';

  const bodyCapitalized = bodyPhrase.charAt(0).toUpperCase() + bodyPhrase.slice(1);
  const caption = `${atmospherePhrase} · ${bodyCapitalized}, ${mindPhrase}`;

  return {
    skyCondition,
    campVitalityMode,
    atmosphereMode,
    campDispatch,
    lushness,
    warmth,
    precipitation,
    atmosphere,
    fireflies,
    sunbeams,
    caption,
  };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Derives subtle local-clock daylight ambiance phase from local hour (0..23).
 */
export function deriveDaylightPhase(hour: number): DaylightPhase {
  const normalized = ((Math.floor(hour) % 24) + 24) % 24;
  if (normalized >= 5 && normalized <= 10) return 'morning';
  if (normalized >= 11 && normalized <= 16) return 'afternoon';
  if (normalized >= 17 && normalized <= 20) return 'dusk';
  return 'night';
}

/**
 * Computes baseline ground moisture (0.0..1.0) from the last 3 calendar days of
 * Mental weather plus the current active skyCondition.
 * Missing days never count as storm or dry punishment.
 */
export function computeBaselineMoisture(
  logsByDate: Map<string, DailyLog>,
  anchorDate: string,
  currentSky: SkyCondition
): number {
  const windowDates = getLastNCalendarDays(anchorDate, 3); // [oldest, middle, anchor]
  const weights = [0.45, 0.72, 1.0];
  let moisture = 0.12;

  for (let i = 0; i < windowDates.length; i += 1) {
    const log = logsByDate.get(windowDates[i]);
    if (!log || !isValidPillarScore(log.mental)) continue;
    const w = weights[i];
    if (log.mental < 2.0) {
      moisture += 0.56 * w;
    } else if (log.mental < 2.8) {
      moisture += 0.36 * w;
    } else if (log.mental >= 3.8) {
      moisture -= 0.05 * w;
    }
  }

  if (currentSky === 'storm') {
    moisture = Math.max(moisture, 0.74);
  } else if (currentSky === 'drizzle') {
    moisture = Math.max(moisture, 0.48);
  }

  return Math.round(Math.min(1, Math.max(0, moisture)) * 100) / 100;
}

function signatureTier(points: number): 0 | 1 | 2 {
  if (points >= 18) return 2;
  if (points >= 6) return 1;
  return 0;
}

/**
 * Computes long-term continuous botanical maturity, per-pillar signature landmarks,
 * 3-day hydrological ground moisture, local-clock daylight phase, calendar season,
 * and reversible decay/restoration state.
 */
export function computeTerrariumEvolution(
  allLogs: DailyLog[],
  habits: Habit[],
  logsByDate: Map<string, DailyLog>,
  anchorDate: string,
  weather: WeatherState,
  localHour?: number,
  journalsByDate?: Map<string, JournalEntry>
): TerrariumEvolution {
  let totalLoggedDays = 0;
  const pillarInvestments: Record<Pillar, number> = {
    physical: 0,
    mental: 0,
    spiritual: 0,
  };

  const habitPillarById = new Map<string, Pillar>();
  for (const h of habits) {
    habitPillarById.set(h.id, h.pillar);
  }

  for (const log of allLogs) {
    if (hasAnyPillarLogged(log)) {
      totalLoggedDays += 1;
    }
    if (isValidPillarScore(log.physical)) pillarInvestments.physical += 1;
    if (isValidPillarScore(log.mental)) pillarInvestments.mental += 1;
    if (isValidPillarScore(log.spiritual)) pillarInvestments.spiritual += 1;

    for (const hid of log.completedHabitIds) {
      const pillar = habitPillarById.get(hid);
      if (pillar) {
        pillarInvestments[pillar] += 1;
      }
    }
  }

  let botanicalStage: BotanicalMaturityStage = 0;
  let botanicalLabel = 'Seedlings';
  if (totalLoggedDays >= 30) {
    botanicalStage = 3;
    botanicalLabel = 'Mature Grove';
  } else if (totalLoggedDays >= 14) {
    botanicalStage = 2;
    botanicalLabel = 'Canopy & Ivy';
  } else if (totalLoggedDays >= 4) {
    botanicalStage = 1;
    botanicalLabel = 'Saplings';
  }

  const pillarSignatures: PillarSignatureLevels = {
    physical: signatureTier(pillarInvestments.physical),
    mental: signatureTier(pillarInvestments.mental),
    spiritual: signatureTier(pillarInvestments.spiritual),
  };

  const baselineMoisture = computeBaselineMoisture(
    logsByDate,
    anchorDate,
    weather.skyCondition
  );
  const hour =
    typeof localHour === 'number' && Number.isFinite(localHour)
      ? localHour
      : new Date().getHours();
  const daylightPhase = deriveDaylightPhase(hour);
  const season = deriveSeason(anchorDate);
  const decay = computeDecayAndRestoration(
    logsByDate,
    journalsByDate ?? new Map<string, JournalEntry>(),
    anchorDate
  );

  return {
    totalLoggedDays,
    botanicalStage,
    botanicalLabel,
    pillarSignatures,
    pillarInvestments,
    baselineMoisture,
    daylightPhase,
    season,
    decay,
  };
}
