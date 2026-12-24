import type {
  DailyLog,
  Experiment,
  ExperimentScheduleValue,
  ExperimentTemplate,
  Pillar,
} from '../types/models';
import { addCalendarDays, compareDateKeys, parseLocalDateKey } from '../utils/dates';
import {
  welchTwoSampleTest,
  type StatGuardResult,
  type WelchTwoSampleResult,
} from './analytics';
import { mulberry32 } from './seeder';
import { isValidPillarScore } from './vitality';

export interface StarterTrialPreset {
  id: string;
  title: string;
  hypothesis: string;
  template: ExperimentTemplate;
  targetPillar: Pillar;
  durationDays: 10 | 14 | 16;
  leverALabel?: string;
  leverBLabel?: string;
}

export const STARTER_TRIAL_PRESETS: readonly StarterTrialPreset[] = [
  {
    id: 'preset-sleep-lock',
    title: 'Sleep Window Lock',
    hypothesis: 'Screens off 45 minutes before bed lifts next-day Mental clarity and Physical energy.',
    template: 'ab_switchback',
    targetPillar: 'physical',
    durationDays: 14,
  },
  {
    id: 'preset-sunlight-phone',
    title: 'Morning Sunlight Before Phone',
    hypothesis: 'Stepping outside for 5 minutes before checking messages improves Mental focus.',
    template: 'ab_switchback',
    targetPillar: 'mental',
    durationDays: 14,
  },
  {
    id: 'preset-prebed-winddown',
    title: '10-Min Pre-Bed Wind-Down',
    hypothesis: 'A quiet 10-minute breath and gratitude wind-down deepens Spiritual groundedness.',
    template: 'baseline_intervention',
    targetPillar: 'spiritual',
    durationDays: 10,
  },
];

function deterministicShuffle<T>(items: T[], rand: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Generates an exact calendar-date schedule for all 3 sound experimental templates:
 * - baseline_intervention: first half A, second half B.
 * - ab_switchback: weekday (Mon-Fri) and weekend (Sat-Sun) separately balanced randomized A/B blocks.
 * - two_factor: balanced assignment across none, A, B, and AB blocks.
 */
export function generateExperimentSchedule(
  startDate: string,
  durationDays: number,
  template: ExperimentTemplate,
  seed = Date.now()
): Record<string, ExperimentScheduleValue> {
  const safeDuration = Math.max(4, Math.min(60, Math.floor(durationDays)));
  const dates: string[] = [];
  for (let i = 0; i < safeDuration; i += 1) {
    dates.push(addCalendarDays(startDate, i));
  }

  const schedule: Record<string, ExperimentScheduleValue> = {};

  if (template === 'baseline_intervention') {
    const split = Math.floor(safeDuration / 2);
    for (let i = 0; i < safeDuration; i += 1) {
      schedule[dates[i]] = i < split ? 'A' : 'B';
    }
    return schedule;
  }

  const rand = mulberry32(seed);

  if (template === 'ab_switchback') {
    const weekdays: string[] = [];
    const weekends: string[] = [];
    for (const d of dates) {
      const dow = parseLocalDateKey(d).getDay();
      if (dow === 0 || dow === 6) {
        weekends.push(d);
      } else {
        weekdays.push(d);
      }
    }

    const buildBalancedAB = (count: number): ExperimentScheduleValue[] => {
      const half = Math.floor(count / 2);
      const pool: ExperimentScheduleValue[] = [];
      for (let i = 0; i < half; i += 1) pool.push('A');
      for (let i = 0; i < count - half; i += 1) pool.push('B');
      return deterministicShuffle(pool, rand);
    };

    const wdAssignments = buildBalancedAB(weekdays.length);
    const weAssignments = buildBalancedAB(weekends.length);

    weekdays.forEach((d, idx) => {
      schedule[d] = wdAssignments[idx];
    });
    weekends.forEach((d, idx) => {
      schedule[d] = weAssignments[idx];
    });
    return schedule;
  }

  // two_factor: balanced across ['none', 'A', 'B', 'AB']
  const blocks: ExperimentScheduleValue[] = ['none', 'A', 'B', 'AB'];
  const pool: ExperimentScheduleValue[] = [];
  for (let i = 0; i < safeDuration; i += 1) {
    pool.push(blocks[i % blocks.length]);
  }
  const shuffled = deterministicShuffle(pool, rand);
  dates.forEach((d, idx) => {
    schedule[d] = shuffled[idx];
  });
  return schedule;
}

/**
 * Appends `extraDays` (default 7) balanced calendar days past the last scheduled date.
 */
export function extendExperimentSchedule(
  experiment: Experiment,
  extraDays = 7,
  seed = Date.now()
): Experiment {
  const existingDates = Object.keys(experiment.schedule).sort(compareDateKeys);
  const lastDate =
    existingDates.length > 0
      ? existingDates[existingDates.length - 1]
      : addCalendarDays(experiment.startDate, experiment.durationDays - 1);
  const nextStart = addCalendarDays(lastDate, 1);

  const appended = generateExperimentSchedule(
    nextStart,
    extraDays,
    experiment.template === 'baseline_intervention' ? 'ab_switchback' : experiment.template,
    seed
  );

  return {
    ...experiment,
    durationDays: experiment.durationDays + extraDays,
    schedule: {
      ...experiment.schedule,
      ...appended,
    },
    status: experiment.status === 'archived' ? 'active' : experiment.status,
  };
}

export type TrialAnalysisMode = 'itt' | 'per_protocol';

export interface TrialCalendarDay {
  date: string;
  block: ExperimentScheduleValue;
  adherent: boolean;
  score: number | null;
  isPastOrToday: boolean;
}

export interface ExperimentAnalysis {
  mode: TrialAnalysisMode;
  totalDays: number;
  elapsedDays: number;
  loggedScheduledDays: number;
  adherentDays: number;
  adherenceRate: number; // 0..1 over elapsed scheduled days
  calendarStrip: TrialCalendarDay[];
  primaryTest: StatGuardResult<WelchTwoSampleResult>;
  // Only populated for two_factor template
  factorATest?: StatGuardResult<WelchTwoSampleResult>;
  factorBTest?: StatGuardResult<WelchTwoSampleResult>;
  comboTest?: StatGuardResult<WelchTwoSampleResult>;
}

/**
 * Computes live Intent-to-Treat (all scheduled logged days) or Per-Protocol (adherent logged days only)
 * Welch two-sample analysis on the experiment's target pillar.
 */
export function analyzeExperiment(
  experiment: Experiment,
  logsByDate: Map<string, DailyLog>,
  mode: TrialAnalysisMode,
  todayKey: string
): ExperimentAnalysis {
  const sortedDates = Object.keys(experiment.schedule).sort(compareDateKeys);
  const totalDays = sortedDates.length;

  let elapsedDays = 0;
  let loggedScheduledDays = 0;
  let adherentDays = 0;

  const calendarStrip: TrialCalendarDay[] = [];

  const groupAScores: number[] = [];
  const groupBScores: number[] = [];

  // For 2-factor main effects
  const withA: number[] = [];
  const withoutA: number[] = [];
  const withB: number[] = [];
  const withoutB: number[] = [];
  const onlyAB: number[] = [];
  const onlyNone: number[] = [];

  for (const date of sortedDates) {
    const block = experiment.schedule[date];
    const adherent = experiment.adherence[date] === true;
    const isPastOrToday = compareDateKeys(date, todayKey) <= 0;
    const log = logsByDate.get(date);
    const rawScore = log ? log[experiment.targetPillar] : null;
    const score = isValidPillarScore(rawScore) ? rawScore : null;

    if (isPastOrToday) {
      elapsedDays += 1;
      if (adherent) adherentDays += 1;
    }

    if (score !== null) {
      loggedScheduledDays += 1;
    }

    calendarStrip.push({ date, block, adherent, score, isPastOrToday });

    // Include in statistical test based on ITT vs Per-Protocol
    const includeInStats = score !== null && (mode === 'itt' || adherent);
    if (!includeInStats) continue;

    if (experiment.template === 'two_factor') {
      if (block === 'A' || block === 'AB') withA.push(score);
      else withoutA.push(score);

      if (block === 'B' || block === 'AB') withB.push(score);
      else withoutB.push(score);

      if (block === 'AB') onlyAB.push(score);
      if (block === 'none') onlyNone.push(score);
    } else {
      if (block === 'B') groupBScores.push(score);
      else if (block === 'A') groupAScores.push(score);
    }
  }

  const adherenceRate = elapsedDays > 0 ? adherentDays / elapsedDays : 0;

  if (experiment.template === 'two_factor') {
    const factorATest = welchTwoSampleTest(withA, withoutA);
    const factorBTest = welchTwoSampleTest(withB, withoutB);
    const comboTest = welchTwoSampleTest(onlyAB, onlyNone);

    return {
      mode,
      totalDays,
      elapsedDays,
      loggedScheduledDays,
      adherentDays,
      adherenceRate,
      calendarStrip,
      primaryTest: comboTest.status === 'ok' ? comboTest : factorATest,
      factorATest,
      factorBTest,
      comboTest,
    };
  }

  // Standard B (Treatment) vs A (Baseline/Control)
  const primaryTest = welchTwoSampleTest(groupBScores, groupAScores);

  return {
    mode,
    totalDays,
    elapsedDays,
    loggedScheduledDays,
    adherentDays,
    adherenceRate,
    calendarStrip,
    primaryTest,
  };
}

/**
 * Formats a human-readable block badge label for Today Tab and Trials views.
 */
export function formatBlockLabel(
  block: ExperimentScheduleValue,
  experiment: Experiment
): string {
  if (experiment.template === 'two_factor') {
    const aName = experiment.leverALabel?.trim() || 'Lever A';
    const bName = experiment.leverBLabel?.trim() || 'Lever B';
    if (block === 'none') return 'Control · Neither';
    if (block === 'A') return `Block A · ${aName}`;
    if (block === 'B') return `Block B · ${bName}`;
    return `Block AB · ${aName} + ${bName}`;
  }
  if (block === 'A') {
    return experiment.template === 'baseline_intervention'
      ? 'Block A · Baseline'
      : 'Block A · Control';
  }
  if (block === 'B') {
    return 'Block B · Treatment';
  }
  return 'Rest Day';
}
