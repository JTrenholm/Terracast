import {
  CAMP_NAME_PLACEHOLDERS,
  createDefaultUserProfile,
  STARTER_CONTEXT_CHIPS,
} from '../db/profileStore';
import { STARTER_HABITS } from '../db/store';
import type {
  CityGrowth,
  DailyLog,
  DecayState,
  Habit,
  JournalEntry,
  RollingVitality,
  Season,
  TerrariumEvolution,
  TerrariumSandboxConfig,
  WeatherState,
} from '../types/models';
import { addCalendarDays } from '../utils/dates';
import {
  computeHabitROI,
  computeWithinDayShiftInsights,
  findOptimalThreshold,
  getWithinDayShift,
  pearsonCorrelation,
  welchTStatAndConfidence,
} from './analytics';
import { buildActionPlaybook, computeDayOfWeekRhythm } from './insights';
import { generateDemoDataset } from './seeder';
import { extractTokensFromText } from './textMiner';
import {
  applySlotScoreToDailyLog,
  applyTrackerValueToDailyLog,
  CITY_TIERS,
  computeCityGrowth,
  computeDecayAndRestoration,
  DAILY_GROWTH_CAP,
  deriveDailyPillarScores,
  deriveSeason,
  deriveWeatherState,
  doesTrackerMeetTarget,
  EVERGREEN_BASE_POINTS,
  EVERGREEN_STEP_POINTS,
  PRISTINE_DECAY_STATE,
} from './vitality';

export interface DiagnosticCheckResult {
  id: string;
  name: string;
  passed: boolean;
  summary: string;
}

export interface DiagnosticsReport {
  ranAt: number;
  passedCount: number;
  totalCount: number;
  allPassed: boolean;
  checks: DiagnosticCheckResult[];
}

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

function makeJournal(date: string, text: string): JournalEntry {
  return {
    date,
    win: text,
    leak: '',
    lever: '',
    freeText: '',
    updatedAt: 1000,
  };
}

/**
 * Runs 10 pure, isolated, non-destructive verification checks covering calendars,
 * multi-year pacing caps, reversible decay/restoration, sparse analytics guards,
 * negation-aware text mining, public-release privacy hygiene, Action Playbook
 * calibration/synthesis, and timezone-safe Day-of-Week rhythm mapping.
 */
export function runSelfDiagnostics(): DiagnosticsReport {
  const checks: DiagnosticCheckResult[] = [];

  // 1. Date & Calendar Adjacency
  try {
    const yearRoll = addCalendarDays('2026-12-31', 1);
    const leapFwd = addCalendarDays('2024-02-28', 1);
    const leapAfter = addCalendarDays('2024-02-29', 1);
    const monthBack = addCalendarDays('2026-03-01', -1);
    const ok =
      yearRoll === '2027-01-01' &&
      leapFwd === '2024-02-29' &&
      leapAfter === '2024-03-01' &&
      monthBack === '2026-02-28';
    checks.push({
      id: 'date-adjacency',
      name: 'Date & Calendar Adjacency',
      passed: ok,
      summary: ok
        ? 'Year rollover (2026-12-31 + 1 = 2027-01-01), leap year, and month boundaries exact.'
        : `Mismatch: yearRoll=${yearRoll}, leapFwd=${leapFwd}, leapAfter=${leapAfter}, monthBack=${monthBack}`,
    });
  } catch (err) {
    checks.push({
      id: 'date-adjacency',
      name: 'Date & Calendar Adjacency',
      passed: false,
      summary: err instanceof Error ? err.message : 'Unexpected date error',
    });
  }

  // 2. Anti-Spam Daily Growth Cap
  try {
    const heavyLog = makeLog('2026-06-10', {
      physical: 5,
      mental: 5,
      spiritual: 5,
      completedHabitIds: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8', 'h9', 'h10'],
      unstickWins: 7,
    });
    const heavyJournal = makeJournal('2026-06-10', 'Logged everything heavily in one day.');
    const g = computeCityGrowth([heavyLog], [heavyJournal], []);
    const ok = g.totalPoints <= DAILY_GROWTH_CAP && g.totalPoints === DAILY_GROWTH_CAP;
    checks.push({
      id: 'daily-growth-cap',
      name: 'Anti-Spam Daily Growth Cap',
      passed: ok,
      summary: ok
        ? `Heavily loaded single day capped cleanly at ${g.totalPoints.toFixed(1)} pts (<= ${DAILY_GROWTH_CAP.toFixed(1)}).`
        : `Expected ${DAILY_GROWTH_CAP}, received ${g.totalPoints}`,
    });
  } catch (err) {
    checks.push({
      id: 'daily-growth-cap',
      name: 'Anti-Spam Daily Growth Cap',
      passed: false,
      summary: err instanceof Error ? err.message : 'Unexpected growth cap error',
    });
  }

  // 3. Multi-Month Pacing Curve
  try {
    const buildSteady = (days: number) => {
      const logs: DailyLog[] = [];
      const journals: JournalEntry[] = [];
      for (let i = 0; i < days; i += 1) {
        const d = addCalendarDays('2026-01-01', i);
        logs.push(
          makeLog(d, {
            physical: 4,
            mental: 4,
            spiritual: 4,
            completedHabitIds: ['h1', 'h2', 'h3'], // +1.5
          })
        );
        journals.push(makeJournal(d, 'Steady reflection.')); // +1.0 -> total 4.5/day
      }
      return computeCityGrowth(logs, journals, []);
    };

    const g14 = buildSteady(14); // 63 pts -> Tier 1 (25..89)
    const g180 = buildSteady(180); // 810 pts -> Tier 5 (>= 700)
    const g260 = buildSteady(260); // 1170 pts -> Tier 5, Evergreen Rank 1 (>= 950)
    const ok =
      g14.tier >= 1 &&
      g14.tier <= 2 &&
      g180.tier === 5 &&
      g260.tier === 5 &&
      g260.evergreenRank >= 1;
    checks.push({
      id: 'multi-month-pacing',
      name: 'Multi-Month Pacing Curve',
      passed: ok,
      summary: ok
        ? `14d -> Tier ${g14.tier} (${g14.totalPoints}p), 180d -> Tier ${g180.tier} (${g180.totalPoints}p), 260d -> Evergreen ${g260.evergreenRank}.`
        : `Unexpected pacing: 14d=T${g14.tier}, 180d=T${g180.tier}, 260d=T${g260.tier}/EG${g260.evergreenRank}`,
    });
  } catch (err) {
    checks.push({
      id: 'multi-month-pacing',
      name: 'Multi-Month Pacing Curve',
      passed: false,
      summary: err instanceof Error ? err.message : 'Unexpected pacing error',
    });
  }

  // 4. Decay & New-User Guard
  try {
    const emptyJ = new Map<string, JournalEntry>();
    // Day 1 brand-new user
    const day1Logs = new Map<string, DailyLog>([['2026-05-01', makeLog('2026-05-01', { physical: 4 })]]);
    const day1Decay = computeDecayAndRestoration(day1Logs, emptyJ, '2026-05-01');

    // Established user (active May 1..May 10 -> 10d history, >= Tier 1)
    const estLogs = new Map<string, DailyLog>();
    for (let i = 0; i < 10; i += 1) {
      const d = addCalendarDays('2026-05-01', i);
      estLogs.set(d, makeLog(d, { physical: 4, completedHabitIds: ['h1', 'h2', 'h3', 'h4'] }));
    }
    const growthBefore = computeCityGrowth(Array.from(estLogs.values()), [], []);
    const missed3 = computeDecayAndRestoration(estLogs, emptyJ, '2026-05-13'); // 3d since May 10
    const missed5 = computeDecayAndRestoration(estLogs, emptyJ, '2026-05-15'); // 5d since May 10
    const missed8 = computeDecayAndRestoration(estLogs, emptyJ, '2026-05-18'); // 8d since May 10
    const growthAfter = computeCityGrowth(Array.from(estLogs.values()), [], []);

    const ok =
      day1Decay.stage === 'pristine' &&
      day1Decay.decayLevel === 0 &&
      missed3.stage === 'quiet_overgrowth' &&
      missed3.decayLevel === 0.35 &&
      missed5.stage === 'weathered' &&
      missed5.decayLevel === 0.7 &&
      missed8.stage === 'ruins' &&
      missed8.decayLevel === 1.0 &&
      growthAfter.tier === growthBefore.tier &&
      growthAfter.tier >= 1;
    checks.push({
      id: 'decay-new-user-guard',
      name: 'Decay & New-User Guard',
      passed: ok,
      summary: ok
        ? `Day 1 pristine (0.0); 3d overgrown (0.35), 5d weathered (0.70), 8d ruins (1.0); Tier ${growthAfter.tier} preserved.`
        : `Mismatch: d1=${day1Decay.stage}, 3d=${missed3.stage}, 5d=${missed5.stage}, 8d=${missed8.stage}`,
    });
  } catch (err) {
    checks.push({
      id: 'decay-new-user-guard',
      name: 'Decay & New-User Guard',
      passed: false,
      summary: err instanceof Error ? err.message : 'Unexpected decay check error',
    });
  }

  // 5. 3-Day Restoration Arc
  try {
    const emptyJ = new Map<string, JournalEntry>();
    const logs = new Map<string, DailyLog>();
    for (let i = 0; i < 6; i += 1) {
      const d = addCalendarDays('2026-05-01', i); // May 1..6
      logs.set(d, makeLog(d, { physical: 4 }));
    }
    // 8-day gap -> returns on May 14, 15, 16
    logs.set('2026-05-14', makeLog('2026-05-14', { physical: 4 }));
    const ret1 = computeDecayAndRestoration(logs, emptyJ, '2026-05-14');

    logs.set('2026-05-15', makeLog('2026-05-15', { physical: 4 }));
    const ret2 = computeDecayAndRestoration(logs, emptyJ, '2026-05-15');

    logs.set('2026-05-16', makeLog('2026-05-16', { physical: 4 }));
    const ret3 = computeDecayAndRestoration(logs, emptyJ, '2026-05-16');

    const ok =
      ret1.stage === 'restoring' &&
      ret1.decayLevel === 0.55 &&
      ret1.isRestoring === true &&
      ret2.stage === 'restoring' &&
      ret2.decayLevel === 0.25 &&
      ret2.isRestoring === true &&
      ret3.stage === 'pristine' &&
      ret3.decayLevel === 0.0 &&
      ret3.isRestoring === false;
    checks.push({
      id: 'restoration-arc',
      name: '3-Day Restoration Arc',
      passed: ok,
      summary: ok
        ? 'After 8d gap: Day 1 restoring (0.55) -> Day 2 restoring (0.25) -> Day 3 pristine (0.0).'
        : `Mismatch: d1=${ret1.stage}(${ret1.decayLevel}), d2=${ret2.stage}(${ret2.decayLevel}), d3=${ret3.stage}(${ret3.decayLevel})`,
    });
  } catch (err) {
    checks.push({
      id: 'restoration-arc',
      name: '3-Day Restoration Arc',
      passed: false,
      summary: err instanceof Error ? err.message : 'Unexpected restoration check error',
    });
  }

  // 6. Analytics Zero-NaN & Sparse Guards
  try {
    const habit: Habit = {
      id: 'diag-h1',
      label: 'Test Habit',
      pillar: 'physical',
      active: true,
      createdAt: 1,
    };
    const emptyRoi = computeHabitROI([], [habit], 'overall');
    const oneDayRoi = computeHabitROI(
      [makeLog('2026-05-01', { physical: 4, completedHabitIds: ['diag-h1'] })],
      [habit],
      'overall'
    );
    const constLogs: DailyLog[] = [];
    for (let i = 0; i < 10; i += 1) {
      constLogs.push(
        makeLog(addCalendarDays('2026-05-01', i), {
          physical: 4,
          mental: 4,
          spiritual: 4,
          completedHabitIds: ['diag-h1'], // 100% done -> zero variance
        })
      );
    }
    const zeroVarRoi = computeHabitROI(constLogs, [habit], 'overall');
    const zeroVarPearson = pearsonCorrelation([4, 4, 4, 4, 4, 4, 4], [1, 2, 3, 4, 5, 4, 3]);
    const sparseWelch = welchTStatAndConfidence([4], [3]);

    const ok =
      emptyRoi.ready.length === 0 &&
      emptyRoi.insufficient.length === 1 &&
      oneDayRoi.ready.length === 0 &&
      oneDayRoi.insufficient.length === 1 &&
      zeroVarRoi.ready.length === 0 &&
      zeroVarRoi.insufficient.length === 1 &&
      zeroVarPearson.status === 'zero_variance' &&
      sparseWelch.status === 'insufficient_n' &&
      !Number.isNaN(emptyRoi.insufficient[0].nDone) &&
      !Number.isNaN(oneDayRoi.insufficient[0].nDone);
    checks.push({
      id: 'analytics-guards',
      name: 'Analytics Zero-NaN & Sparse Guards',
      passed: ok,
      summary: ok
        ? 'Empty, 1-day, and zero-variance inputs returned safe insufficient_n / zero_variance guards (0 NaN).'
        : `Unexpected guard results: emptyReady=${emptyRoi.ready.length}, 1dReady=${oneDayRoi.ready.length}, pearson=${zeroVarPearson.status}`,
    });
  } catch (err) {
    checks.push({
      id: 'analytics-guards',
      name: 'Analytics Zero-NaN & Sparse Guards',
      passed: false,
      summary: err instanceof Error ? err.message : 'Unexpected analytics check error',
    });
  }

  // 7. Text Miner Negation & Clause Isolation
  try {
    const res1 = extractTokensFromText("Didn't sleep well, not well rested");
    const res2 = extractTokensFromText('No coffee today, but slept great outside');
    const ok1 =
      res1.tokens.has('not_sleep') &&
      !res1.tokens.has('sleep') &&
      res1.tokens.has('not_well_rested') &&
      !res1.tokens.has('well_rested');
    const ok2 =
      res2.tokens.has('not_caffeine') &&
      res2.tokens.has('sleep') &&
      res2.tokens.has('outside') &&
      !res2.tokens.has('not_sleep') &&
      !res2.tokens.has('not_outside');
    const ok = ok1 && ok2;
    checks.push({
      id: 'text-miner-negation',
      name: 'Text Miner Negation & Clause Isolation',
      passed: ok,
      summary: ok
        ? 'Negated sleep/rested isolated cleanly; "No coffee, but slept great outside" preserved positive sleep & outside.'
        : `Tokens1=[${Array.from(res1.tokens).join(',')}], Tokens2=[${Array.from(res2.tokens).join(',')}]`,
    });
  } catch (err) {
    checks.push({
      id: 'text-miner-negation',
      name: 'Text Miner Negation & Clause Isolation',
      passed: false,
      summary: err instanceof Error ? err.message : 'Unexpected text miner error',
    });
  }

  // 8. Public Privacy Scrub Check
  try {
    const defaultProfile = createDefaultUserProfile();
    const corpus = [
      defaultProfile.campName,
      ...CAMP_NAME_PLACEHOLDERS,
      ...STARTER_CONTEXT_CHIPS,
      ...STARTER_HABITS.map((h) => h.label),
      ...CITY_TIERS.map((t) => t.name),
    ].join(' ');
    const possessivePersonalPattern = /\b([a-z]+'s\s+(camp|village|cabin)|guitar|date\s+night)\b/i;
    const hasPersonalLeak = possessivePersonalPattern.test(corpus);
    const hasUniversalPlaceholders =
      CAMP_NAME_PLACEHOLDERS.includes('Pine Hollow') &&
      CAMP_NAME_PLACEHOLDERS.includes('Cedar Camp') &&
      CAMP_NAME_PLACEHOLDERS.includes('Mossy Cove');
    const ok = !hasPersonalLeak && defaultProfile.campName === '' && hasUniversalPlaceholders;
    checks.push({
      id: 'privacy-scrub',
      name: 'Public Privacy Scrub Check',
      passed: ok,
      summary: ok
        ? 'Default profile blank; camp placeholders (Pine Hollow, Cedar Camp, Mossy Cove) & starter habits clean.'
        : 'Found unexpected personal string or invalid default camp placeholder.',
    });
  } catch (err) {
    checks.push({
      id: 'privacy-scrub',
      name: 'Public Privacy Scrub Check',
      passed: false,
      summary: err instanceof Error ? err.message : 'Unexpected privacy scrub error',
    });
  }

  // 9. Action Playbook Cold-Start & Zero-NaN Synthesis
  try {
    const anchor = '2026-06-15';
    const diagHabits: Habit[] = STARTER_HABITS.map((h) => ({
      ...h,
      active: true,
      createdAt: 1,
    }));
    const coldLogs = [
      makeLog('2026-06-13', { physical: 4, mental: 3, spiritual: 4 }),
      makeLog('2026-06-14', { physical: 3, mental: 4, spiritual: 3 }),
      makeLog('2026-06-15', { physical: 4, mental: 4, spiritual: 4 }),
    ];
    const coldPlaybook = buildActionPlaybook({
      todayKey: anchor,
      allLogs: coldLogs,
      logsByDate: new Map(coldLogs.map((l) => [l.date, l])),
      journalsByDate: new Map(),
      habits: diagHabits,
    });

    const demo = generateDemoDataset(anchor, diagHabits);
    const demoPlaybook = buildActionPlaybook({
      todayKey: anchor,
      allLogs: demo.dailyLogs,
      logsByDate: new Map(demo.dailyLogs.map((l) => [l.date, l])),
      journalsByDate: new Map(demo.journalEntries.map((j) => [j.date, j])),
      habits: diagHabits,
    });

    const allCardsValid =
      demoPlaybook.cards.length >= 1 &&
      demoPlaybook.cards.length <= 4 &&
      demoPlaybook.cards.every(
        (c) =>
          Number.isFinite(c.leverageScore) &&
          !Number.isNaN(c.leverageScore) &&
          c.headline.trim().length > 0 &&
          c.nextMove.trim().length > 0 &&
          Boolean(c.action.type) &&
          c.action.label.trim().length > 0
      );

    const ok =
      coldPlaybook.calibrated === false &&
      coldPlaybook.loggedDays === 3 &&
      coldPlaybook.cards.length === 0 &&
      demoPlaybook.calibrated === true &&
      allCardsValid;

    checks.push({
      id: 'action-playbook',
      name: 'Action Playbook Cold-Start & Synthesis',
      passed: ok,
      summary: ok
        ? `Cold-start guarded cleanly (${coldPlaybook.loggedDays}/7d); 45-day dataset produced ${demoPlaybook.cards.length} zero-NaN ranked action cards.`
        : `Cold calibrated=${coldPlaybook.calibrated}, demo cards=${demoPlaybook.cards.length}, valid=${allCardsValid}`,
    });
  } catch (err) {
    checks.push({
      id: 'action-playbook',
      name: 'Action Playbook Cold-Start & Synthesis',
      passed: false,
      summary: err instanceof Error ? err.message : 'Unexpected playbook check error',
    });
  }

  // 10. Day-of-Week Rhythm Timezone-Safe Mapping
  try {
    // 2026-01-31 is Saturday, 2026-02-01 is Sunday, 2026-02-02 is Monday, 2026-02-03 is Tuesday
    // Span 3 weeks cleanly across Jan->Feb month boundary with clear Tuesday peak (4.8) & Sunday dip (2.2)
    const boundaryLogs: DailyLog[] = [];
    for (let i = 0; i < 21; i += 1) {
      const date = addCalendarDays('2026-01-26', i); // Starts Monday Jan 26, crosses Jan 31 -> Feb 1
      const dayOfWeekOffset = i % 7; // 0=Mon, 1=Tue, ..., 6=Sun
      const score = dayOfWeekOffset === 1 ? 5 : dayOfWeekOffset === 6 ? 2 : 3;
      boundaryLogs.push(
        makeLog(date, {
          physical: score,
          mental: score,
          spiritual: score,
        })
      );
    }

    const rhythm = computeDayOfWeekRhythm(boundaryLogs);
    const mon = rhythm.days.find((d) => d.dayIndex === 1);
    const tue = rhythm.days.find((d) => d.dayIndex === 2);
    const sat = rhythm.days.find((d) => d.dayIndex === 6);
    const sun = rhythm.days.find((d) => d.dayIndex === 0);

    const noNaN = rhythm.days.every(
      (d) =>
        Number.isFinite(d.n) &&
        (d.overall === null || Number.isFinite(d.overall)) &&
        (d.physical === null || Number.isFinite(d.physical)) &&
        (d.mental === null || Number.isFinite(d.mental)) &&
        (d.spiritual === null || Number.isFinite(d.spiritual))
    );

    const ok =
      noNaN &&
      rhythm.qualifyingWeekdayCount === 7 &&
      rhythm.hasMeaningfulSpread === true &&
      mon?.n === 3 &&
      sat?.n === 3 &&
      tue?.overall === 5 &&
      sun?.overall === 2 &&
      rhythm.peakDay?.dayIndex === 2 &&
      rhythm.dipDay?.dayIndex === 0 &&
      rhythm.spread === 3;

    checks.push({
      id: 'weekday-rhythm',
      name: 'Day-of-Week Rhythm Mapping',
      passed: ok,
      summary: ok
        ? `Cross-month weekdays exact (7/7 buckets n=3, Peak Tue 5.0 vs Dip Sun 2.0, spread 3.0, 0 NaN).`
        : `Mismatch: qual=${rhythm.qualifyingWeekdayCount}, peak=${rhythm.peakDay?.shortLabel}(${rhythm.peakDay?.overall}), dip=${rhythm.dipDay?.shortLabel}(${rhythm.dipDay?.overall})`,
    });
  } catch (err) {
    checks.push({
      id: 'weekday-rhythm',
      name: 'Day-of-Week Rhythm Mapping',
      passed: false,
      summary: err instanceof Error ? err.message : 'Unexpected weekday rhythm check error',
    });
  }

  // 11. AM/PM Dual Check-Ins, Legacy Compatibility, Anti-Spam Cap & Zero-NaN Within-Day Shift Math
  try {
    // 11a. Legacy single-entry log stays untouched
    const legacyLog = makeLog('2026-04-01', { physical: 4, mental: null, spiritual: 3 });
    const legacyDerived = deriveDailyPillarScores(legacyLog);
    const legacyOk =
      legacyDerived.physical === 4 &&
      legacyDerived.mental === null &&
      legacyDerived.spiritual === 3 &&
      getWithinDayShift(legacyLog, 'overall') === null;

    // 11b. Dual AM + PM averaging: AM=2, PM=5 -> 3.5; single slot AM=4 -> 4
    let dualLog = makeLog('2026-04-02');
    dualLog = applySlotScoreToDailyLog(dualLog, 'am', 'physical', 2);
    dualLog = applySlotScoreToDailyLog(dualLog, 'pm', 'physical', 5);
    dualLog = applySlotScoreToDailyLog(dualLog, 'am', 'mental', 4);
    const avgOk =
      dualLog.physical === 3.5 &&
      dualLog.mental === 4 &&
      dualLog.spiritual === null &&
      getWithinDayShift(dualLog, 'physical') === 3 &&
      getWithinDayShift(dualLog, 'mental') === null &&
      getWithinDayShift(dualLog, 'overall') === 3;

    // 11c. Anti-spam daily cap strictly <= 6.0 even with both AM+PM + habits + journal + unstick wins
    const heavyDualLog = makeLog('2026-04-03', {
      physical: 4,
      mental: 4,
      spiritual: 4,
      am: { physical: 3, mental: 3, spiritual: 3, updatedAt: 1000 },
      pm: { physical: 5, mental: 5, spiritual: 5, updatedAt: 2000 },
      completedHabitIds: ['h1', 'h2', 'h3', 'h4', 'h5'],
      unstickWins: 4,
    });
    const heavyJournal: JournalEntry = {
      date: '2026-04-03',
      win: 'Finished full sprint',
      leak: '',
      lever: '',
      freeText: '',
      updatedAt: 2000,
    };
    const cappedGrowth = computeCityGrowth([heavyDualLog], [heavyJournal], []);
    const capOk = cappedGrowth.totalPoints <= DAILY_GROWTH_CAP && cappedGrowth.totalPoints === DAILY_GROWTH_CAP;

    // 11d. Zero-NaN Within-Day Shift engine on both sparse logs & paired demo dataset
    const diagHabits: Habit[] = STARTER_HABITS.map((h, idx) => ({
      ...h,
      active: true,
      createdAt: 1000 + idx,
    }));
    const sparseShifts = computeWithinDayShiftInsights([legacyLog], diagHabits, []);
    const demo = generateDemoDataset('2026-04-20', diagHabits, 2026045);
    const demoShifts = computeWithinDayShiftInsights(demo.dailyLogs, diagHabits, demo.journalEntries);

    const shiftsFinite =
      sparseShifts.pairedDaysCount === 0 &&
      sparseShifts.unlocked === false &&
      sparseShifts.avgOverallShift === null &&
      demoShifts.pairedDaysCount >= 20 &&
      demoShifts.unlocked === true &&
      demoShifts.avgOverallShift !== null &&
      Number.isFinite(demoShifts.avgOverallShift) &&
      demoShifts.allHabitShifts.every(
        (h) =>
          Number.isFinite(h.deltaShift) &&
          Number.isFinite(h.meanShiftDone) &&
          Number.isFinite(h.meanShiftSkipped)
      ) &&
      demoShifts.roughMorningRescues.every((r) => Number.isFinite(r.meanRescueShift)) &&
      demoShifts.sleepToMorningBaselines.every((b) => Number.isFinite(b.delta));

    const ok = legacyOk && avgOk && capOk && shiftsFinite;
    checks.push({
      id: 'am-pm-shift-engine',
      name: 'AM/PM Dual Check-Ins & Shift Math',
      passed: ok,
      summary: ok
        ? `Legacy safe, (2+5)/2=3.5 exact, cap=${cappedGrowth.totalPoints.toFixed(1)}<=${DAILY_GROWTH_CAP}, ${demoShifts.pairedDaysCount} paired days (0 NaN).`
        : `Failed: legacy=${legacyOk}, avg=${avgOk}, cap=${capOk}(${cappedGrowth.totalPoints}), shifts=${shiftsFinite}(paired=${demoShifts.pairedDaysCount})`,
    });
  } catch (err) {
    checks.push({
      id: 'am-pm-shift-engine',
      name: 'AM/PM Dual Check-Ins & Shift Math',
      passed: false,
      summary: err instanceof Error ? err.message : 'Unexpected AM/PM shift diagnostics error',
    });
  }

  // 12. Typed Number/Time Trackers, Legacy Compatibility & Automatic Threshold Discovery
  try {
    const legacyBoolHabit: Habit = {
      id: 'h-legacy-bool',
      label: 'Legacy Walk',
      pillar: 'physical',
      active: true,
      createdAt: 1,
    };
    const sleepNumTracker: Habit = {
      id: 'h-sleep-hrs',
      label: 'Sleep Hours',
      pillar: 'physical',
      active: true,
      createdAt: 2,
      inputType: 'number',
      unit: 'hrs',
      targetValue: 7.5,
      targetDirection: 'at_least',
    };
    const wakeTimeTracker: Habit = {
      id: 'h-wake-time',
      label: 'Wake Time',
      pillar: 'mental',
      active: true,
      createdAt: 3,
      inputType: 'time',
      targetValue: '09:30',
      targetDirection: 'at_most',
    };

    // 12a. Target sync & legacy compatibility
    let syncLog = makeLog('2026-05-01', { completedHabitIds: ['h-legacy-bool'] });
    syncLog = applyTrackerValueToDailyLog(syncLog, sleepNumTracker, 8);
    syncLog = applyTrackerValueToDailyLog(syncLog, wakeTimeTracker, '08:45');
    const metBoth =
      syncLog.completedHabitIds.includes('h-legacy-bool') &&
      syncLog.completedHabitIds.includes('h-sleep-hrs') &&
      syncLog.completedHabitIds.includes('h-wake-time') &&
      syncLog.trackerValues?.['h-sleep-hrs'] === 8 &&
      syncLog.trackerValues?.['h-wake-time'] === '08:45';
    syncLog = applyTrackerValueToDailyLog(syncLog, sleepNumTracker, 6);
    const unmetCleared =
      !syncLog.completedHabitIds.includes('h-sleep-hrs') &&
      doesTrackerMeetTarget(legacyBoolHabit, 1) === true;

    // 12b. Synthetic threshold discovery (Numeric >= 7.5 hrs -> +1.6 Physical; Wake Time < 09:30 -> +1.5 Mental)
    const syntheticLogs: DailyLog[] = [];
    const sleepVals = [6, 6.5, 6, 7, 6.5, 7, 7.5, 8, 8, 8.5, 7.5, 8.5, 9, 8];
    const wakeVals = [
      '10:30',
      '10:00',
      '09:45',
      '10:15',
      '09:30',
      '10:45',
      '08:00',
      '08:30',
      '08:15',
      '07:45',
      '08:45',
      '09:00',
      '07:30',
      '08:20',
    ];
    for (let i = 0; i < sleepVals.length; i += 1) {
      const date = addCalendarDays('2026-05-01', i);
      const phys = sleepVals[i] >= 7.5 ? (i % 2 === 0 ? 5 : 4) : i % 2 === 0 ? 3 : 2;
      const ment = wakeVals[i] < '09:30' ? (i % 2 === 0 ? 5 : 4) : i % 2 === 0 ? 3 : 2;
      syntheticLogs.push(
        makeLog(date, {
          physical: phys,
          mental: ment,
          spiritual: 3,
          trackerValues: {
            'h-sleep-hrs': sleepVals[i],
            'h-wake-time': wakeVals[i],
          },
        })
      );
    }

    const numThreshold = findOptimalThreshold(syntheticLogs, sleepNumTracker, 'physical', 0);
    const timeThreshold = findOptimalThreshold(syntheticLogs, wakeTimeTracker, 'mental', 0);
    const legacyNull = findOptimalThreshold(syntheticLogs, legacyBoolHabit, 'physical', 0);

    const numOk =
      numThreshold !== null &&
      numThreshold.thresholdRaw === 7.5 &&
      numThreshold.betterSide === 'above' &&
      Number.isFinite(numThreshold.delta) &&
      numThreshold.delta >= 1.2;

    const timeOk =
      timeThreshold !== null &&
      timeThreshold.thresholdRaw === '09:30' &&
      timeThreshold.betterSide === 'below' &&
      Number.isFinite(timeThreshold.delta) &&
      timeThreshold.delta >= 1.2;

    const ok = metBoth && unmetCleared && numOk && timeOk && legacyNull === null;
    checks.push({
      id: 'typed-trackers-thresholds',
      name: 'Typed Trackers & Threshold Discovery',
      passed: ok,
      summary: ok
        ? `Target auto-sync exact; discovered Sleep ≥ ${numThreshold.thresholdLabel} (+${numThreshold.delta.toFixed(1)}) & Wake < ${timeThreshold.thresholdLabel} (+${timeThreshold.delta.toFixed(1)}, 0 NaN).`
        : `Failed: sync=${metBoth && unmetCleared}, num=${numOk}(${numThreshold?.thresholdRaw}), time=${timeOk}(${timeThreshold?.thresholdRaw})`,
    });
  } catch (err) {
    checks.push({
      id: 'typed-trackers-thresholds',
      name: 'Typed Trackers & Threshold Discovery',
      passed: false,
      summary: err instanceof Error ? err.message : 'Unexpected threshold diagnostics error',
    });
  }

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    ranAt: Date.now(),
    passedCount,
    totalCount: checks.length,
    allPassed: passedCount === checks.length,
    checks,
  };
}

export function createDefaultSandboxConfig(): TerrariumSandboxConfig {
  return {
    enabled: false,
    tierPreset: 'tier5',
    decayPreset: 'pristine',
    seasonOverride: 'auto',
    weatherPreset: 'clear',
  };
}

/**
 * Pure, non-destructive visual sandbox state builder for testing long-horizon tiers,
 * Evergreen mastery, reversible ruins, seasons, and weather without touching IndexedDB.
 */
export function buildSandboxTerrariumState(
  config: TerrariumSandboxConfig,
  anchorDate: string
): {
  growth: CityGrowth;
  weather: WeatherState;
  evolution: TerrariumEvolution;
} {
  const tierPointsMap: Record<TerrariumSandboxConfig['tierPreset'], number> = {
    tier0: 6,
    tier2: 120,
    tier4: 480,
    tier5: 760,
    evergreen3: EVERGREEN_BASE_POINTS + EVERGREEN_STEP_POINTS * 3 + 110, // 1560 pts -> Evergreen III
  };

  const totalPoints = tierPointsMap[config.tierPreset];
  let currentTier = CITY_TIERS[0];
  let nextTier = CITY_TIERS[1] ?? null;
  for (let i = 0; i < CITY_TIERS.length; i += 1) {
    if (totalPoints >= CITY_TIERS[i].minPoints) {
      currentTier = CITY_TIERS[i];
      nextTier = CITY_TIERS[i + 1] ?? null;
    }
  }
  const isMaxTier = nextTier === null;
  const progressRatio = nextTier
    ? Math.min(1, Math.max(0, (totalPoints - currentTier.minPoints) / (nextTier.minPoints - currentTier.minPoints)))
    : 1;
  const evergreenRank =
    totalPoints >= EVERGREEN_BASE_POINTS
      ? Math.floor((totalPoints - EVERGREEN_BASE_POINTS) / EVERGREEN_STEP_POINTS)
      : 0;
  const nextMilestoneProgress =
    totalPoints >= EVERGREEN_BASE_POINTS
      ? ((totalPoints - EVERGREEN_BASE_POINTS) % EVERGREEN_STEP_POINTS) / EVERGREEN_STEP_POINTS
      : progressRatio;
  const nextEvergreenPoints =
    totalPoints >= EVERGREEN_BASE_POINTS
      ? EVERGREEN_BASE_POINTS + (evergreenRank + 1) * EVERGREEN_STEP_POINTS
      : null;

  const growth: CityGrowth = {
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

  const decayMap: Record<TerrariumSandboxConfig['decayPreset'], DecayState> = {
    pristine: { ...PRISTINE_DECAY_STATE },
    overgrown: {
      stage: 'quiet_overgrowth',
      decayLevel: 0.35,
      isRestoring: false,
      daysAway: 3,
      returnStreakDays: 0,
    },
    weathered: {
      stage: 'weathered',
      decayLevel: 0.7,
      isRestoring: false,
      daysAway: 5,
      returnStreakDays: 0,
    },
    ruins: {
      stage: 'ruins',
      decayLevel: 1.0,
      isRestoring: false,
      daysAway: 8,
      returnStreakDays: 0,
    },
    restoring: {
      stage: 'restoring',
      decayLevel: 0.45,
      isRestoring: true,
      daysAway: 8,
      returnStreakDays: 1,
    },
  };
  const decay = decayMap[config.decayPreset];

  const season: Season =
    config.seasonOverride === 'auto' ? deriveSeason(anchorDate) : config.seasonOverride;

  const vitalityByWeather: Record<TerrariumSandboxConfig['weatherPreset'], RollingVitality> = {
    clear: { physical: 4.5, mental: 4.5, spiritual: 3.3, overall: 4.1, loggedDaysCount: 5 },
    drizzle: { physical: 3.3, mental: 2.3, spiritual: 3.1, overall: 2.9, loggedDaysCount: 5 },
    storm: { physical: 2.3, mental: 1.4, spiritual: 2.2, overall: 2.0, loggedDaysCount: 5 },
    radiant_night: { physical: 4.4, mental: 4.4, spiritual: 4.7, overall: 4.5, loggedDaysCount: 5 },
  };

  const weather = deriveWeatherState(
    vitalityByWeather[config.weatherPreset],
    null,
    growth.tier,
    decay,
    season,
    growth.evergreenRank
  );

  const botanicalStage =
    growth.tier === 0 ? 0 : growth.tier <= 2 ? 2 : 3;
  const botanicalLabel =
    botanicalStage === 0 ? 'Seedlings' : botanicalStage === 2 ? 'Canopy & Ivy' : 'Mature Grove';
  const sigLevel: 0 | 1 | 2 = growth.tier === 0 ? 0 : growth.tier <= 2 ? 1 : 2;

  const baselineMoisture =
    config.weatherPreset === 'storm'
      ? 0.84
      : config.weatherPreset === 'drizzle'
        ? 0.56
        : 0.2;

  const daylightPhase =
    config.weatherPreset === 'radiant_night'
      ? 'night'
      : config.weatherPreset === 'storm'
        ? 'dusk'
        : 'afternoon';

  const evolution: TerrariumEvolution = {
    totalLoggedDays: growth.tier === 0 ? 2 : growth.tier * 25,
    botanicalStage,
    botanicalLabel,
    pillarSignatures: {
      physical: sigLevel,
      mental: sigLevel,
      spiritual: sigLevel,
    },
    pillarInvestments: {
      physical: sigLevel * 12,
      mental: sigLevel * 12,
      spiritual: sigLevel * 12,
    },
    baselineMoisture,
    daylightPhase,
    season,
    decay,
  };

  return { growth, weather, evolution };
}
