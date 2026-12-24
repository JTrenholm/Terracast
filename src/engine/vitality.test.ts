import test from 'node:test';
import assert from 'node:assert/strict';
import type { DailyLog, JournalEntry } from '../types/models';
import {
  computeCityGrowth,
  computeRollingVitality,
  deriveWeatherState,
  RECENCY_WEIGHTS,
} from './vitality';

function makeLog(date: string, overrides: Partial<DailyLog> = {}): DailyLog {
  return {
    date,
    physical: null,
    mental: null,
    spiritual: null,
    completedHabitIds: [],
    contextTags: [],
    unstickWins: 0,
    updatedAt: 1000,
    ...overrides,
  };
}

function makeJournal(date: string, overrides: Partial<JournalEntry> = {}): JournalEntry {
  return {
    date,
    win: '',
    leak: '',
    lever: '',
    freeText: '',
    updatedAt: 1000,
    ...overrides,
  };
}

test('computeRollingVitality never treats unlogged days as zero', () => {
  const logs = new Map<string, DailyLog>();
  logs.set('2026-12-22', makeLog('2026-12-22', { physical: 4, mental: null, spiritual: 5 }));

  const result = computeRollingVitality(logs, '2026-12-22');
  assert.equal(result.physical, 4.0);
  assert.equal(result.mental, null);
  assert.equal(result.spiritual, 5.0);
  assert.equal(result.overall, 4.5);
  assert.equal(result.loggedDaysCount, 1);
});

test('computeRollingVitality applies exponential recency weights only over present days', () => {
  const logs = new Map<string, DailyLog>();
  // Lag 0 (weight 1.0): physical 5
  logs.set('2026-12-22', makeLog('2026-12-22', { physical: 5, mental: 3 }));
  // Lag 1 skipped (unlogged)
  // Lag 2 (weight 0.72): physical 2
  logs.set('2026-12-20', makeLog('2026-12-20', { physical: 2 }));
  // Lag 7 (outside 7-day window): should be ignored
  logs.set('2026-12-15', makeLog('2026-12-15', { physical: 1, mental: 1, spiritual: 1 }));

  const result = computeRollingVitality(logs, '2026-12-22');
  const expectedPhys = Math.round(((5 * RECENCY_WEIGHTS[0] + 2 * RECENCY_WEIGHTS[2]) / (RECENCY_WEIGHTS[0] + RECENCY_WEIGHTS[2])) * 10) / 10;
  assert.equal(result.physical, expectedPhys);
  assert.equal(result.mental, 3.0);
  assert.equal(result.spiritual, null);
  assert.equal(result.loggedDaysCount, 2);
});

test('computeCityGrowth enforces strict 6.0/day anti-spam cap and maps multi-year tiers cleanly', () => {
  const logs: DailyLog[] = [
    makeLog('2026-12-20', {
      physical: 4,
      mental: 5,
      spiritual: 5,
      completedHabitIds: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8'], // capped at +2.0 (4 habits)
      unstickWins: 5, // capped at +1.0 (>=1 win)
    }),
    makeLog('2026-12-21', {
      // No pillars logged, no habits -> +0, never subtracts
      completedHabitIds: [],
    }),
  ];
  const journals: JournalEntry[] = [
    makeJournal('2026-12-20', { win: 'Slept before 11pm' }), // +1.0
    makeJournal('2026-12-21', { win: '   ', freeText: '' }), // empty -> +0
  ];

  // Expected points: +2.0 (pillar) + 2.0 (capped habits) + 1.0 (unstickWins) + 1.0 (journal) = 6.0 -> Tier 0 (< 25)
  const growth = computeCityGrowth(logs, journals);
  assert.equal(growth.totalPoints, 6);
  assert.equal(growth.tier, 0);
  assert.equal(growth.tierName, 'Lantern Camp');
  assert.equal(growth.isMaxTier, false);
  assert.equal(growth.nextTierPoints, 25);
  assert.equal(growth.evergreenRank, 0);
});

test('computeCityGrowth scales across months and enters Evergreen Mastery past 700 points', async () => {
  const { addCalendarDays } = await import('../utils/dates');
  const buildSteadyDays = (days: number) => {
    const logs: DailyLog[] = [];
    const journals: JournalEntry[] = [];
    for (let i = 0; i < days; i += 1) {
      const date = addCalendarDays('2026-01-01', i);
      logs.push(
        makeLog(date, {
          physical: 4,
          completedHabitIds: ['1', '2', '3', '4'], // +2.0
        })
      );
      journals.push(makeJournal(date, { win: 'Steady progress' })); // +1.0 -> 5.0/day
    }
    return computeCityGrowth(logs, journals);
  };

  // 6 days * 5.0 = 30 pts -> Tier 1 (>= 25)
  const week1 = buildSteadyDays(6);
  assert.equal(week1.totalPoints, 30);
  assert.equal(week1.tier, 1);
  assert.equal(week1.tierName, 'Timber Cabin & Path');

  // 145 days * 5.0 = 725 pts -> Tier 5 (>= 700), Evergreen Rank 0, next Evergreen at 950
  const halfYear = buildSteadyDays(145);
  assert.equal(halfYear.totalPoints, 725);
  assert.equal(halfYear.tier, 5);
  assert.equal(halfYear.tierName, 'Thriving Terrarium Village');
  assert.equal(halfYear.isMaxTier, true);
  assert.equal(halfYear.evergreenRank, 0);
  assert.equal(halfYear.nextEvergreenPoints, 950);

  // 200 days * 5.0 = 1000 pts -> Tier 5, Evergreen Rank 1 (950..1199), next Evergreen at 1200
  const evergreen = buildSteadyDays(200);
  assert.equal(evergreen.totalPoints, 1000);
  assert.equal(evergreen.tier, 5);
  assert.equal(evergreen.evergreenRank, 1);
  assert.equal(evergreen.nextEvergreenPoints, 1200);
  assert.ok(evergreen.nextMilestoneProgress > 0 && evergreen.nextMilestoneProgress < 1);
});

test('deriveWeatherState maps rest day, vibrant twilight, drizzle, resting, and stormy states without penalizing nulls', () => {
  const empty = deriveWeatherState(
    {
      physical: null,
      mental: null,
      spiritual: null,
      overall: null,
      loggedDaysCount: 0,
    },
    null,
    0
  );
  assert.equal(empty.skyCondition, 'partly_cloudy');
  assert.equal(empty.campVitalityMode, 'steady');
  assert.equal(empty.atmosphereMode, 'calm');
  assert.equal(empty.fireflies, false);
  assert.match(empty.caption, /Rest day/i);
  assert.match(empty.campDispatch, /rest day/i);

  const thriving = deriveWeatherState(
    {
      physical: 4.5,
      mental: 4.4,
      spiritual: 4.6,
      overall: 4.5,
      loggedDaysCount: 4,
    },
    null,
    3
  );
  assert.equal(thriving.skyCondition, 'clear');
  assert.equal(thriving.campVitalityMode, 'thriving');
  assert.equal(thriving.atmosphereMode, 'radiant');
  assert.equal(thriving.atmosphere, 'golden_twilight');
  assert.equal(thriving.precipitation, 'calm');
  assert.equal(thriving.lushness, 'vibrant');
  assert.equal(thriving.fireflies, true);
  assert.equal(thriving.sunbeams, true);
  assert.match(thriving.campDispatch, /fire|fireflies/i);

  const drizzle = deriveWeatherState(
    {
      physical: 3.2,
      mental: 2.3,
      spiritual: 3.1,
      overall: 2.9,
      loggedDaysCount: 2,
    },
    null,
    2
  );
  assert.equal(drizzle.skyCondition, 'drizzle');
  assert.equal(drizzle.campVitalityMode, 'steady');
  assert.equal(drizzle.atmosphereMode, 'calm');
  assert.match(drizzle.campDispatch, /umbrella/i);

  const stormy = deriveWeatherState(
    {
      physical: 2.0,
      mental: 1.5,
      spiritual: 2.0,
      overall: 1.8,
      loggedDaysCount: 2,
    },
    null,
    1
  );
  assert.equal(stormy.skyCondition, 'storm');
  assert.equal(stormy.campVitalityMode, 'resting');
  assert.equal(stormy.atmosphereMode, 'misty');
  assert.equal(stormy.precipitation, 'rain');
  assert.equal(stormy.lushness, 'dormant');
  assert.equal(stormy.atmosphere, 'misty_overcast');
  assert.equal(stormy.sunbeams, false);
  assert.match(stormy.campDispatch, /storm|umbrella|hearth/i);

  // Null mental pillar never causes storm (defaults safely to partly_cloudy)
  const partialNull = deriveWeatherState(
    {
      physical: 4.0,
      mental: null,
      spiritual: 3.5,
      overall: 3.8,
      loggedDaysCount: 1,
    },
    null,
    1
  );
  assert.equal(partialNull.skyCondition, 'partly_cloudy');
  assert.equal(partialNull.campVitalityMode, 'thriving');
  assert.equal(partialNull.atmosphereMode, 'calm');
});

test('computeCityGrowth awards +0.5 permanent points per monthly goal rep capped at +15/month including archived goals', () => {
  const growth = computeCityGrowth(
    [makeLog('2026-12-22', { physical: 4 })], // +2.0
    [],
    [
      {
        id: 'g1',
        month: '2026-12',
        title: 'Write daily',
        pillar: 'mental',
        targetReps: 40,
        currentReps: 40, // 40 * 0.5 = 20 -> capped at +15.0 for 2026-12
        sparkActions: ['Write 2 lines'],
        active: true,
        createdAt: 1,
      },
      {
        id: 'g2',
        month: '2026-11',
        title: 'Walk outside',
        pillar: 'physical',
        targetReps: 20,
        currentReps: 20, // 20 * 0.5 = +10.0 for 2026-11 (archived still counts!)
        sparkActions: ['Step onto porch'],
        active: false,
        createdAt: 2,
      },
    ]
  );
  // 2.0 + 15.0 (Dec capped) + 10.0 (Nov) = 27.0 -> Tier 1 (>= 25)
  assert.equal(growth.totalPoints, 27);
  assert.equal(growth.tier, 1);
});

test('deriveSeason maps calendar months accurately across the year', async () => {
  const { deriveSeason } = await import('./vitality');
  assert.equal(deriveSeason('2026-03-15'), 'spring');
  assert.equal(deriveSeason('2026-05-30'), 'spring');
  assert.equal(deriveSeason('2026-06-01'), 'summer');
  assert.equal(deriveSeason('2026-08-20'), 'summer');
  assert.equal(deriveSeason('2026-09-10'), 'autumn');
  assert.equal(deriveSeason('2026-11-28'), 'autumn');
  assert.equal(deriveSeason('2026-12-23'), 'winter');
  assert.equal(deriveSeason('2026-02-14'), 'winter');
});

test('computeDecayAndRestoration enforces New-User Guard, 3 neglect stages, and 3-day restoration arc', async () => {
  const { computeDecayAndRestoration } = await import('./vitality');
  const { addCalendarDays } = await import('../utils/dates');
  const emptyJ = new Map<string, JournalEntry>();

  // New-User Guard: 0 days or < 3 total logged days stays pristine even after long gaps
  const newUserLogs = new Map<string, DailyLog>([
    ['2026-04-01', makeLog('2026-04-01', { physical: 4 })],
    ['2026-04-02', makeLog('2026-04-02', { physical: 4 })],
  ]);
  const guarded = computeDecayAndRestoration(newUserLogs, emptyJ, '2026-04-20');
  assert.equal(guarded.stage, 'pristine');
  assert.equal(guarded.decayLevel, 0);

  // Established user (>= 3 logged days)
  const estLogs = new Map<string, DailyLog>();
  for (let i = 0; i < 6; i += 1) {
    const d = addCalendarDays('2026-05-01', i); // May 1..6
    estLogs.set(d, makeLog(d, { physical: 4 }));
  }

  assert.equal(computeDecayAndRestoration(estLogs, emptyJ, '2026-05-07').stage, 'pristine'); // 1d away
  const overgrown = computeDecayAndRestoration(estLogs, emptyJ, '2026-05-09'); // 3d away
  assert.equal(overgrown.stage, 'quiet_overgrowth');
  assert.equal(overgrown.decayLevel, 0.35);

  const weathered = computeDecayAndRestoration(estLogs, emptyJ, '2026-05-11'); // 5d away
  assert.equal(weathered.stage, 'weathered');
  assert.equal(weathered.decayLevel, 0.7);

  const ruins = computeDecayAndRestoration(estLogs, emptyJ, '2026-05-14'); // 8d away
  assert.equal(ruins.stage, 'ruins');
  assert.equal(ruins.decayLevel, 1.0);

  // Return after 8-day gap -> gradual 3-day restoration arc
  estLogs.set('2026-05-14', makeLog('2026-05-14', { physical: 4 }));
  const day1 = computeDecayAndRestoration(estLogs, emptyJ, '2026-05-14');
  assert.equal(day1.stage, 'restoring');
  assert.equal(day1.decayLevel, 0.55);
  assert.equal(day1.isRestoring, true);

  estLogs.set('2026-05-15', makeLog('2026-05-15', { physical: 4 }));
  const day2 = computeDecayAndRestoration(estLogs, emptyJ, '2026-05-15');
  assert.equal(day2.stage, 'restoring');
  assert.equal(day2.decayLevel, 0.25);
  assert.equal(day2.isRestoring, true);

  estLogs.set('2026-05-16', makeLog('2026-05-16', { physical: 4 }));
  const day3 = computeDecayAndRestoration(estLogs, emptyJ, '2026-05-16');
  assert.equal(day3.stage, 'pristine');
  assert.equal(day3.decayLevel, 0.0);
  assert.equal(day3.isRestoring, false);
});

test('computeTerrariumEvolution tracks botanical maturity, pillar landmarks, 3-day moisture, season, decay, and daylight phase', async () => {
  const { computeTerrariumEvolution, deriveDaylightPhase } = await import('./vitality');
  const habits = [
    { id: 'hp1', label: 'Move', pillar: 'physical' as const, active: true, createdAt: 1 },
    { id: 'hm1', label: 'Focus', pillar: 'mental' as const, active: true, createdAt: 1 },
    { id: 'hs1', label: 'Stillness', pillar: 'spiritual' as const, active: true, createdAt: 1 },
  ];

  // Build 15 logged days (Stage 2: Canopy & Ivy) with heavy Physical & Mental investment
  const allLogs: DailyLog[] = [];
  const logsByDate = new Map<string, DailyLog>();
  for (let i = 0; i < 15; i += 1) {
    const day = String(1 + i).padStart(2, '0');
    const date = `2026-12-${day}`;
    const log = makeLog(date, {
      physical: 4,
      mental: i === 13 ? 1 : 4, // yesterday (Dec 14) had a storm, today (Dec 15) cleared!
      spiritual: i < 4 ? 4 : null,
      completedHabitIds: ['hp1', 'hm1'],
    });
    allLogs.push(log);
    logsByDate.set(date, log);
  }

  const clearToday = deriveWeatherState(
    { physical: 4.0, mental: 4.0, spiritual: 4.0, overall: 4.0, loggedDaysCount: 3 },
    logsByDate.get('2026-12-15'),
    3
  );

  const evo = computeTerrariumEvolution(allLogs, habits, logsByDate, '2026-12-15', clearToday, 18);
  assert.equal(evo.totalLoggedDays, 15);
  assert.equal(evo.botanicalStage, 2);
  assert.equal(evo.botanicalLabel, 'Canopy & Ivy');
  assert.equal(evo.pillarSignatures.physical, 2); // 15 check-ins + 15 habits = 30 >= 18
  assert.equal(evo.pillarSignatures.mental, 2);
  assert.equal(evo.pillarSignatures.spiritual, 0); // 4 < 6
  assert.ok(evo.baselineMoisture >= 0.35, `Expected post-rain moisture >= 0.35, got ${evo.baselineMoisture}`);
  assert.equal(evo.daylightPhase, 'dusk');
  assert.equal(evo.season, 'winter');
  assert.equal(evo.decay.stage, 'pristine');

  assert.equal(deriveDaylightPhase(7), 'morning');
  assert.equal(deriveDaylightPhase(13), 'afternoon');
  assert.equal(deriveDaylightPhase(19), 'dusk');
  assert.equal(deriveDaylightPhase(23), 'night');
});
