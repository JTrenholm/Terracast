import type { CheckInSlot, DailyLog, Habit, JournalEntry, Pillar } from '../types/models';
import {
  addCalendarDays,
  compareDateKeys,
  getLastNCalendarDays,
  getLocalDateKey,
  parseLocalDateKey,
} from '../utils/dates';
import {
  buildUnifiedJournalText,
  extractTokensFromText,
  formatSignalLabel,
  normalizeContextTagToken,
  type TextSignal,
} from './textMiner';
import {
  formatMinutesToHHMM,
  formatMinutesToTime12,
  isValidPillarScore,
  parseTimeToMinutes,
} from './vitality';

export type TargetMetric = Pillar | 'overall';

export type SignalTier = 'clear_signal' | 'early_pattern' | 'noise_or_flat';

export type StatGuardResult<T> =
  | ({ status: 'ok' } & T)
  | { status: 'insufficient_n'; reason: string; currentN: number; requiredN: number }
  | { status: 'zero_variance'; reason: string };

export interface PearsonResult {
  r: number;
  n: number;
  signalTier: SignalTier;
}

export interface WelchResult {
  delta: number;
  meanA: number;
  meanB: number;
  stdA: number;
  stdB: number;
  nA: number;
  nB: number;
  se: number;
  t: number;
  df: number;
  cohensD: number;
  signalTier: SignalTier;
}

export interface HabitROIRecord {
  habitId: string;
  habitLabel: string;
  pillar: Pillar;
  targetPillar: TargetMetric;
  delta: number;
  meanDone: number;
  meanSkipped: number;
  nDone: number;
  nSkipped: number;
  effectSizeD: number;
  tStat: number;
  signalTier: SignalTier;
}

export type HabitROIOutcome =
  | { status: 'ok'; record: HabitROIRecord }
  | {
      status: 'insufficient_n';
      habitId: string;
      habitLabel: string;
      pillar: Pillar;
      targetPillar: TargetMetric;
      nDone: number;
      nSkipped: number;
      currentN: number;
      requiredN: number;
      reason: string;
    };

export interface HabitLagFinding {
  kind: 'habit_to_pillar';
  habitId: string;
  habitLabel: string;
  habitPillar: Pillar;
  targetPillar: Pillar;
  delta: number;
  meanDone: number;
  meanSkipped: number;
  nDone: number;
  nSkipped: number;
  pairs: number;
  effectSizeD: number;
  tStat: number;
  signalTier: SignalTier;
}

export interface PillarLagFinding {
  kind: 'pillar_to_pillar';
  sourcePillar: Pillar;
  targetPillar: Pillar;
  r: number;
  pairs: number;
  signalTier: SignalTier;
}

export type LagFinding = HabitLagFinding | PillarLagFinding;

export interface OneLeverSuggestion {
  habitId: string;
  habitLabel: string;
  habitPillar: Pillar;
  targetPillar: TargetMetric;
  isNextDayLag: boolean;
  delta: number;
  completionRate7d: number; // 0..1
  completed7d: number;
  logged7d: number;
  signalTier: SignalTier;
  rationale: string;
}

export interface WeeklyBrief {
  anchorDate: string;
  loggedDays7d: number;
  totalLoggedDays: number;
  means7d: Record<Pillar, number | null>;
  overall7d: number | null;
  unstickWins7d: number;
  strongestPillar: Pillar | null;
  quietestPillar: Pillar | null;
  unlocked: boolean;
  lockedReason: string | null;
  oneLever: OneLeverSuggestion | null;
}

const ALL_PILLARS: readonly Pillar[] = ['physical', 'mental', 'spiritual'];

function finiteRound(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Exact arithmetic mean of finite numbers. Returns 0 for empty arrays (callers should guard n).
 */
export function mean(xs: readonly number[]): number {
  const clean = xs.filter((x) => Number.isFinite(x));
  if (clean.length === 0) return 0;
  let sum = 0;
  for (const x of clean) sum += x;
  return sum / clean.length;
}

/**
 * Unbiased sample standard deviation using (n - 1) denominator.
 * Returns 0 cleanly if n < 2.
 */
export function sampleStd(xs: readonly number[]): number {
  const clean = xs.filter((x) => Number.isFinite(x));
  const n = clean.length;
  if (n < 2) return 0;
  const m = mean(clean);
  let sqDiff = 0;
  for (const x of clean) {
    const d = x - m;
    sqDiff += d * d;
  }
  const variance = sqDiff / (n - 1);
  return variance > 0 ? Math.sqrt(variance) : 0;
}

/**
 * Guarded Pearson product-moment correlation.
 * Requires n >= 6 valid finite pairs and non-zero variance in both xs and ys.
 */
export function pearsonCorrelation(
  xs: readonly number[],
  ys: readonly number[]
): StatGuardResult<PearsonResult> {
  const len = Math.min(xs.length, ys.length);
  const cleanX: number[] = [];
  const cleanY: number[] = [];

  for (let i = 0; i < len; i += 1) {
    if (Number.isFinite(xs[i]) && Number.isFinite(ys[i])) {
      cleanX.push(xs[i]);
      cleanY.push(ys[i]);
    }
  }

  const n = cleanX.length;
  if (n < 6) {
    return {
      status: 'insufficient_n',
      reason: `Need at least 6 valid pairs (currently ${n}).`,
      currentN: n,
      requiredN: 6,
    };
  }

  const meanX = mean(cleanX);
  const meanY = mean(cleanY);
  let num = 0;
  let denX = 0;
  let denY = 0;

  for (let i = 0; i < n; i += 1) {
    const dx = cleanX[i] - meanX;
    const dy = cleanY[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }

  if (denX <= 1e-12 || denY <= 1e-12) {
    return {
      status: 'zero_variance',
      reason: 'One or both series have zero variance.',
    };
  }

  const rawR = num / Math.sqrt(denX * denY);
  const clampedR = Math.max(-1, Math.min(1, Number.isFinite(rawR) ? rawR : 0));
  const absR = Math.abs(clampedR);

  let signalTier: SignalTier = 'noise_or_flat';
  if (n >= 10 && absR >= 0.42) {
    signalTier = 'clear_signal';
  } else if (n >= 6 && absR >= 0.28) {
    signalTier = 'early_pattern';
  }

  return {
    status: 'ok',
    r: finiteRound(clampedR, 2),
    n,
    signalTier,
  };
}

/**
 * Guarded Welch's two-sample t-test + Cohen's d + transparent signal tier.
 * Requires nA >= 3 and nB >= 3. Never divides by zero or emits NaN/Infinity.
 */
export function welchTStatAndConfidence(
  groupA: readonly number[],
  groupB: readonly number[]
): StatGuardResult<WelchResult> {
  const cleanA = groupA.filter((x) => Number.isFinite(x));
  const cleanB = groupB.filter((x) => Number.isFinite(x));
  const nA = cleanA.length;
  const nB = cleanB.length;

  if (nA < 3 || nB < 3) {
    return {
      status: 'insufficient_n',
      reason: `Need at least 3 days in each group (currently ${nA} vs ${nB}).`,
      currentN: Math.min(nA, nB),
      requiredN: 3,
    };
  }

  const meanA = mean(cleanA);
  const meanB = mean(cleanB);
  const delta = meanA - meanB;
  const stdA = sampleStd(cleanA);
  const stdB = sampleStd(cleanB);
  const varA = stdA * stdA;
  const varB = stdB * stdB;

  const seSq = varA / nA + varB / nB;
  const se = seSq > 0 ? Math.sqrt(seSq) : 0;

  let t = 0;
  let df = nA + nB - 2;

  if (se > 1e-12) {
    t = delta / se;
    const termA = varA / nA;
    const termB = varB / nB;
    const denomDf =
      (termA * termA) / Math.max(1, nA - 1) + (termB * termB) / Math.max(1, nB - 1);
    if (denomDf > 1e-12) {
      df = (seSq * seSq) / denomDf;
    }
  } else if (Math.abs(delta) > 1e-9) {
    // Both groups are completely constant at different values -> unambiguous finite t
    t = Math.sign(delta) * 10;
  }

  // Pooled sample std for Cohen's d
  const pooledVar =
    ((nA - 1) * varA + (nB - 1) * varB) / Math.max(1, nA + nB - 2);
  const pooledStd = pooledVar > 0 ? Math.sqrt(pooledVar) : 0;
  const cohensD =
    pooledStd > 1e-12
      ? delta / pooledStd
      : Math.abs(delta) > 1e-9
        ? Math.sign(delta) * 2
        : 0;

  let signalTier: SignalTier = 'noise_or_flat';
  if (nA >= 5 && nB >= 5 && Math.abs(t) >= 2.05 && Math.abs(delta) >= 0.35) {
    signalTier = 'clear_signal';
  } else if (nA >= 3 && nB >= 3 && Math.abs(delta) >= 0.3) {
    signalTier = 'early_pattern';
  }

  return {
    status: 'ok',
    delta: finiteRound(delta, 2),
    meanA: finiteRound(meanA, 2),
    meanB: finiteRound(meanB, 2),
    stdA: finiteRound(stdA, 2),
    stdB: finiteRound(stdB, 2),
    nA,
    nB,
    se: finiteRound(se, 3),
    t: finiteRound(t, 2),
    df: finiteRound(df, 1),
    cohensD: finiteRound(cohensD, 2),
    signalTier,
  };
}

/**
 * Extracts a single day's valid score for a target pillar or composite overall mean of logged pillars.
 * Never treats missing (null) pillars as 0.
 */
export function getLogMetricScore(log: DailyLog, target: TargetMetric): number | null {
  if (target !== 'overall') {
    const val = log[target];
    return isValidPillarScore(val) ? val : null;
  }
  const present: number[] = [];
  for (const p of ALL_PILLARS) {
    const val = log[p];
    if (isValidPillarScore(val)) present.push(val);
  }
  if (present.length === 0) return null;
  return mean(present);
}

/**
 * Module A — Habit ROI (Same-Day True Lift).
 * Evaluates each active habit against its requested target metric (defaulting to each habit's
 * native pillar or an explicit targetPillar across physical/mental/spiritual/overall).
 */
export function computeHabitROI(
  allLogs: readonly DailyLog[],
  habits: readonly Habit[],
  targetFilter: TargetMetric | 'native' = 'native'
): {
  ready: HabitROIRecord[];
  insufficient: Extract<HabitROIOutcome, { status: 'insufficient_n' }>[];
  allMatrix: HabitROIOutcome[];
} {
  const activeHabits = habits.filter((h) => h.active);
  const hasDemoLogs = allLogs.some((l) => l.isDemo === true);

  const ready: HabitROIRecord[] = [];
  const insufficient: Extract<HabitROIOutcome, { status: 'insufficient_n' }>[] = [];
  const allMatrix: HabitROIOutcome[] = [];

  for (const habit of activeHabits) {
    const habitCreatedDate = getLocalDateKey(new Date(habit.createdAt));
    const targetPillar: TargetMetric =
      targetFilter === 'native' ? habit.pillar : targetFilter;

    const doneScores: number[] = [];
    const skippedScores: number[] = [];

    for (const log of allLogs) {
      const score = getLogMetricScore(log, targetPillar);
      if (score === null) continue;

      const isDone = log.completedHabitIds.includes(habit.id);
      if (isDone) {
        doneScores.push(score);
      } else {
        // Only count as skipped if demo dataset is active OR day is on/after habit creation
        if (hasDemoLogs || log.isDemo || compareDateKeys(log.date, habitCreatedDate) >= 0) {
          skippedScores.push(score);
        }
      }
    }

    const welch = welchTStatAndConfidence(doneScores, skippedScores);
    if (welch.status === 'ok') {
      const rec: HabitROIRecord = {
        habitId: habit.id,
        habitLabel: habit.label,
        pillar: habit.pillar,
        targetPillar,
        delta: welch.delta,
        meanDone: welch.meanA,
        meanSkipped: welch.meanB,
        nDone: welch.nA,
        nSkipped: welch.nB,
        effectSizeD: welch.cohensD,
        tStat: welch.t,
        signalTier: welch.signalTier,
      };
      ready.push(rec);
      allMatrix.push({ status: 'ok', record: rec });
    } else if (welch.status === 'insufficient_n') {
      const item: Extract<HabitROIOutcome, { status: 'insufficient_n' }> = {
        status: 'insufficient_n',
        habitId: habit.id,
        habitLabel: habit.label,
        pillar: habit.pillar,
        targetPillar,
        nDone: doneScores.length,
        nSkipped: skippedScores.length,
        currentN: welch.currentN,
        requiredN: welch.requiredN,
        reason: welch.reason,
      };
      insufficient.push(item);
      allMatrix.push(item);
    }
  }

  // Sort ready ROI records by signed lift descending, tie-breaking by |delta|
  ready.sort((a, b) => {
    if (b.delta !== a.delta) return b.delta - a.delta;
    return Math.abs(b.effectSizeD) - Math.abs(a.effectSizeD);
  });

  return { ready, insufficient, allMatrix };
}

/**
 * Evaluates full Habit ROI across all 4 targets (physical, mental, spiritual, overall)
 * for internal cross-pillar discovery (e.g. One-Lever selection).
 */
export function computeFullHabitROIMatrix(
  allLogs: readonly DailyLog[],
  habits: readonly Habit[]
): HabitROIRecord[] {
  const targets: TargetMetric[] = ['physical', 'mental', 'spiritual', 'overall'];
  const allReady: HabitROIRecord[] = [];
  for (const target of targets) {
    const { ready } = computeHabitROI(allLogs, habits, target);
    allReady.push(...ready);
  }
  return allReady;
}

/**
 * Module B — Calendar-Adjacent Next-Day Lag Engine (Day t -> Day t+1).
 * Strictly resolves nextDate = addCalendarDays(date, 1) and looks up logsByDate.get(nextDate).
 * Never pairs non-adjacent dates across calendar gaps.
 */
export function computeNextDayLagSignals(
  logsByDate: Map<string, DailyLog>,
  habits: readonly Habit[]
): {
  habitLags: HabitLagFinding[];
  pillarLags: PillarLagFinding[];
  topFindings: LagFinding[];
  adjacentPairCount: number;
} {
  const activeHabits = habits.filter((h) => h.active);
  const allLogs = Array.from(logsByDate.values());
  const hasDemoLogs = allLogs.some((l) => l.isDemo === true);

  // Build strict calendar-adjacent (Day t, Day t+1) pairs
  const adjacentPairs: Array<{ dayT: DailyLog; dayNext: DailyLog }> = [];
  for (const dayT of allLogs) {
    const nextDate = addCalendarDays(dayT.date, 1);
    const dayNext = logsByDate.get(nextDate);
    if (!dayNext) continue;
    adjacentPairs.push({ dayT, dayNext });
  }

  // 1. Habit(t) -> Pillar(t+1) Lift
  const habitLags: HabitLagFinding[] = [];
  for (const habit of activeHabits) {
    const habitCreatedDate = getLocalDateKey(new Date(habit.createdAt));

    for (const targetPillar of ALL_PILLARS) {
      const doneNextScores: number[] = [];
      const skippedNextScores: number[] = [];

      for (const { dayT, dayNext } of adjacentPairs) {
        const nextScore = dayNext[targetPillar];
        if (!isValidPillarScore(nextScore)) continue;

        const doneOnT = dayT.completedHabitIds.includes(habit.id);
        if (doneOnT) {
          doneNextScores.push(nextScore);
        } else if (
          hasDemoLogs ||
          dayT.isDemo ||
          compareDateKeys(dayT.date, habitCreatedDate) >= 0
        ) {
          skippedNextScores.push(nextScore);
        }
      }

      const welch = welchTStatAndConfidence(doneNextScores, skippedNextScores);
      if (welch.status === 'ok' && welch.signalTier !== 'noise_or_flat') {
        habitLags.push({
          kind: 'habit_to_pillar',
          habitId: habit.id,
          habitLabel: habit.label,
          habitPillar: habit.pillar,
          targetPillar,
          delta: welch.delta,
          meanDone: welch.meanA,
          meanSkipped: welch.meanB,
          nDone: welch.nA,
          nSkipped: welch.nB,
          pairs: welch.nA + welch.nB,
          effectSizeD: welch.cohensD,
          tStat: welch.t,
          signalTier: welch.signalTier,
        });
      }
    }
  }

  habitLags.sort((a, b) => {
    const tierScore = (t: SignalTier) => (t === 'clear_signal' ? 2 : t === 'early_pattern' ? 1 : 0);
    if (tierScore(b.signalTier) !== tierScore(a.signalTier)) {
      return tierScore(b.signalTier) - tierScore(a.signalTier);
    }
    return Math.abs(b.delta) - Math.abs(a.delta);
  });

  // 2. Pillar(t) -> Pillar(t+1) Pearson Correlation
  const pillarLags: PillarLagFinding[] = [];
  for (const sourcePillar of ALL_PILLARS) {
    for (const targetPillar of ALL_PILLARS) {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const { dayT, dayNext } of adjacentPairs) {
        const x = dayT[sourcePillar];
        const y = dayNext[targetPillar];
        if (isValidPillarScore(x) && isValidPillarScore(y)) {
          xs.push(x);
          ys.push(y);
        }
      }
      const corr = pearsonCorrelation(xs, ys);
      if (corr.status === 'ok' && corr.signalTier !== 'noise_or_flat') {
        pillarLags.push({
          kind: 'pillar_to_pillar',
          sourcePillar,
          targetPillar,
          r: corr.r,
          pairs: corr.n,
          signalTier: corr.signalTier,
        });
      }
    }
  }

  pillarLags.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));

  // Combine top non-flat findings, prioritizing clear habit lags first then strong pillar lags
  const topFindings: LagFinding[] = [
    ...habitLags.slice(0, 4),
    ...pillarLags.slice(0, 3),
  ];

  return {
    habitLags,
    pillarLags,
    topFindings,
    adjacentPairCount: adjacentPairs.length,
  };
}

/**
 * Module C — Weekly "One-Lever" Brief.
 * Inspects the last 7 calendar days ending on `anchorDate` and selects strictly ONE
 * highest-leverage optional 7-day tweak based on real computed Habit ROI or Lag Lift
 * (favoring high positive lift + < 70% completion over the last 7 days).
 */
export function computeWeeklyBrief(
  logsByDate: Map<string, DailyLog>,
  habits: readonly Habit[],
  anchorDate: string
): WeeklyBrief {
  const windowDates = getLastNCalendarDays(anchorDate, 7);
  const scores7d: Record<Pillar, number[]> = { physical: [], mental: [], spiritual: [] };
  let loggedDays7d = 0;
  let unstickWins7d = 0;
  const completedCount7d = new Map<string, number>();

  for (const dateKey of windowDates) {
    const log = logsByDate.get(dateKey);
    if (!log) continue;

    let anyPillar = false;
    for (const p of ALL_PILLARS) {
      const val = log[p];
      if (isValidPillarScore(val)) {
        scores7d[p].push(val);
        anyPillar = true;
      }
    }
    if (anyPillar) {
      loggedDays7d += 1;
    }

    if (Number.isFinite(log.unstickWins) && log.unstickWins > 0) {
      unstickWins7d += Math.floor(log.unstickWins);
    }

    for (const hid of log.completedHabitIds) {
      completedCount7d.set(hid, (completedCount7d.get(hid) ?? 0) + 1);
    }
  }

  const means7d: Record<Pillar, number | null> = {
    physical: scores7d.physical.length > 0 ? finiteRound(mean(scores7d.physical), 2) : null,
    mental: scores7d.mental.length > 0 ? finiteRound(mean(scores7d.mental), 2) : null,
    spiritual: scores7d.spiritual.length > 0 ? finiteRound(mean(scores7d.spiritual), 2) : null,
  };

  const validMeans = ALL_PILLARS.filter((p) => means7d[p] !== null).map((p) => ({
    pillar: p,
    val: means7d[p] as number,
  }));

  const overall7d =
    validMeans.length > 0
      ? finiteRound(mean(validMeans.map((m) => m.val)), 2)
      : null;

  let strongestPillar: Pillar | null = null;
  let quietestPillar: Pillar | null = null;
  if (validMeans.length > 0) {
    const sorted = [...validMeans].sort((a, b) => b.val - a.val);
    strongestPillar = sorted[0].pillar;
    quietestPillar = sorted[sorted.length - 1].pillar;
  }

  const allLogs = Array.from(logsByDate.values());
  const totalLoggedDays = allLogs.filter(
    (l) =>
      isValidPillarScore(l.physical) ||
      isValidPillarScore(l.mental) ||
      isValidPillarScore(l.spiritual)
  ).length;

  if (totalLoggedDays < 7) {
    return {
      anchorDate,
      loggedDays7d,
      totalLoggedDays,
      means7d,
      overall7d,
      unstickWins7d,
      strongestPillar,
      quietestPillar,
      unlocked: false,
      lockedReason:
        'Keep logging lightly for a few more days—your One-Lever Brief unlocks once we have real contrast to compare.',
      oneLever: null,
    };
  }

  // Gather candidate positive levers from Same-Day Habit ROI and Next-Day Lag Lift
  const roiMatrix = computeFullHabitROIMatrix(allLogs, habits);
  const { habitLags } = computeNextDayLagSignals(logsByDate, habits);

  interface Candidate {
    habitId: string;
    habitLabel: string;
    habitPillar: Pillar;
    targetPillar: TargetMetric;
    isNextDayLag: boolean;
    delta: number;
    signalTier: SignalTier;
    completionRate7d: number;
    completed7d: number;
    score: number;
  }

  const denom7d = Math.max(1, loggedDays7d);
  const candidates: Candidate[] = [];

  for (const r of roiMatrix) {
    if (r.delta < 0.3 || r.signalTier === 'noise_or_flat') continue;
    const completed7d = completedCount7d.get(r.habitId) ?? 0;
    const completionRate7d = Math.min(1, completed7d / denom7d);
    const tierBonus = r.signalTier === 'clear_signal' ? 1.35 : 1.0;
    const headroomBonus = completionRate7d < 0.7 ? 1.5 : 0.7;
    const quietBoost = quietestPillar && r.targetPillar === quietestPillar ? 1.15 : 1.0;
    candidates.push({
      habitId: r.habitId,
      habitLabel: r.habitLabel,
      habitPillar: r.pillar,
      targetPillar: r.targetPillar,
      isNextDayLag: false,
      delta: r.delta,
      signalTier: r.signalTier,
      completionRate7d,
      completed7d,
      score: r.delta * tierBonus * headroomBonus * quietBoost,
    });
  }

  for (const lag of habitLags) {
    if (lag.delta < 0.3 || lag.signalTier === 'noise_or_flat') continue;
    const completed7d = completedCount7d.get(lag.habitId) ?? 0;
    const completionRate7d = Math.min(1, completed7d / denom7d);
    const tierBonus = lag.signalTier === 'clear_signal' ? 1.4 : 1.05;
    const headroomBonus = completionRate7d < 0.7 ? 1.55 : 0.75;
    const quietBoost = quietestPillar && lag.targetPillar === quietestPillar ? 1.2 : 1.0;
    candidates.push({
      habitId: lag.habitId,
      habitLabel: lag.habitLabel,
      habitPillar: lag.habitPillar,
      targetPillar: lag.targetPillar,
      isNextDayLag: true,
      delta: lag.delta,
      signalTier: lag.signalTier,
      completionRate7d,
      completed7d,
      score: lag.delta * tierBonus * headroomBonus * quietBoost,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  const top = candidates[0] ?? null;

  const targetName = (t: TargetMetric): string =>
    t === 'overall' ? 'Overall vitality' : t.charAt(0).toUpperCase() + t.slice(1);

  const oneLever: OneLeverSuggestion | null = top
    ? {
        habitId: top.habitId,
        habitLabel: top.habitLabel,
        habitPillar: top.habitPillar,
        targetPillar: top.targetPillar,
        isNextDayLag: top.isNextDayLag,
        delta: top.delta,
        completionRate7d: finiteRound(top.completionRate7d, 2),
        completed7d: top.completed7d,
        logged7d: loggedDays7d,
        signalTier: top.signalTier,
        rationale: top.isNextDayLag
          ? `Completing ${top.habitLabel} precedes a +${top.delta.toFixed(2)} next-day lift in ${targetName(top.targetPillar)} (logged ${top.completed7d}/${loggedDays7d} days this week).`
          : `Days with ${top.habitLabel} average +${top.delta.toFixed(2)} higher ${targetName(top.targetPillar)} (logged ${top.completed7d}/${loggedDays7d} days this week).`,
      }
    : null;

  return {
    anchorDate,
    loggedDays7d,
    totalLoggedDays,
    means7d,
    overall7d,
    unstickWins7d,
    strongestPillar,
    quietestPillar,
    unlocked: true,
    lockedReason: null,
    oneLever,
  };
}

// ---------------------------------------------------------------------------
// PASS 5 EXPANDED STATISTICAL ENGINE
// ---------------------------------------------------------------------------

export interface QuantileSummary {
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  iqr: number;
}

/**
 * Exact linear-interpolation quantiles (R type 7 / Excel INC).
 * Safe on empty or single-element arrays (never emits NaN).
 */
export function quantiles(xs: readonly number[]): QuantileSummary | null {
  const sorted = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) return null;

  const atProb = (p: number): number => {
    if (n === 1) return sorted[0];
    const h = (n - 1) * p;
    const lo = Math.floor(h);
    const hi = Math.min(n - 1, Math.ceil(h));
    const frac = h - lo;
    return sorted[lo] + frac * (sorted[hi] - sorted[lo]);
  };

  const min = finiteRound(sorted[0], 2);
  const q1 = finiteRound(atProb(0.25), 2);
  const median = finiteRound(atProb(0.5), 2);
  const q3 = finiteRound(atProb(0.75), 2);
  const max = finiteRound(sorted[n - 1], 2);
  const iqr = finiteRound(q3 - q1, 2);

  return { min, q1, median, q3, max, iqr };
}

/**
 * Lanczos approximation of ln(Gamma(z)) for accurate regularized incomplete beta computation.
 */
function logGamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm1 = z - 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i += 1) {
    x += p[i] / (zm1 + i);
  }
  const t = zm1 + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm1 + 0.5) * Math.log(t) - t + Math.log(x);
}

/**
 * Continued fraction for regularized incomplete beta I_x(a, b) via Modified Lentz's algorithm.
 */
function betacf(a: number, b: number, x: number): number {
  const MAX_ITER = 200;
  const EPS = 3e-10;
  const FPMIN = 1e-30;

  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;

  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= MAX_ITER; m += 1) {
    const m2 = 2 * m;
    // Even step
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;

    // Odd step
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }

  return h;
}

function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) -
      logGamma(a) -
      logGamma(b) +
      a * Math.log(x) +
      b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/**
 * Accurate two-tailed Student-t p-value from |t| and Welch-Satterthwaite df > 0.
 * Two-tailed p = I_{df / (df + t^2)}(df / 2, 1 / 2).
 */
export function studentTTwoTailedPValue(tAbs: number, df: number): number {
  if (!Number.isFinite(tAbs) || !Number.isFinite(df) || df <= 0) return 1;
  if (tAbs <= 0) return 1;
  const x = df / (df + tAbs * tAbs);
  const p = regularizedIncompleteBeta(x, df / 2, 0.5);
  return Math.max(0, Math.min(1, Number.isFinite(p) ? p : 1));
}

export interface WelchTwoSampleResult {
  nA: number;
  nB: number;
  meanA: number;
  meanB: number;
  delta: number;
  sdA: number;
  sdB: number;
  tStat: number;
  df: number;
  pValueApprox: number;
  cohensD: number;
  signalTier: SignalTier;
}

/**
 * Full Pass 5 Welch's two-sample t-test with accurate two-tailed p-value approximation,
 * Welch-Satterthwaite df, Cohen's d, and strict zero-NaN guards.
 */
export function welchTwoSampleTest(
  groupA: readonly number[],
  groupB: readonly number[]
): StatGuardResult<WelchTwoSampleResult> {
  const cleanA = groupA.filter((x) => Number.isFinite(x));
  const cleanB = groupB.filter((x) => Number.isFinite(x));
  const nA = cleanA.length;
  const nB = cleanB.length;

  if (nA < 3 || nB < 3) {
    return {
      status: 'insufficient_n',
      reason: `Need at least 3 days in each group (currently ${nA} vs ${nB}).`,
      currentN: Math.min(nA, nB),
      requiredN: 3,
    };
  }

  const meanA = mean(cleanA);
  const meanB = mean(cleanB);
  const delta = meanA - meanB;
  const sdA = sampleStd(cleanA);
  const sdB = sampleStd(cleanB);
  const varA = sdA * sdA;
  const varB = sdB * sdB;

  if (varA <= 1e-12 && varB <= 1e-12 && Math.abs(delta) <= 1e-12) {
    return {
      status: 'zero_variance',
      reason: 'Both groups are identical with zero variance.',
    };
  }

  const seSq = varA / nA + varB / nB;
  const se = seSq > 0 ? Math.sqrt(seSq) : 0;

  let tStat = 0;
  let df = Math.max(1, nA + nB - 2);
  let pValueApprox = 1;

  if (se > 1e-12) {
    tStat = delta / se;
    const termA = varA / nA;
    const termB = varB / nB;
    const denomDf =
      (termA * termA) / Math.max(1, nA - 1) + (termB * termB) / Math.max(1, nB - 1);
    if (denomDf > 1e-12) {
      df = (seSq * seSq) / denomDf;
    }
    pValueApprox = studentTTwoTailedPValue(Math.abs(tStat), df);
  } else if (Math.abs(delta) > 1e-9) {
    // Both groups constant at distinct values -> unmistakable difference
    tStat = Math.sign(delta) * 12;
    pValueApprox = 0.0001;
  }

  const pooledVar = ((nA - 1) * varA + (nB - 1) * varB) / Math.max(1, nA + nB - 2);
  const pooledStd = pooledVar > 0 ? Math.sqrt(pooledVar) : 0;
  const cohensD =
    pooledStd > 1e-12
      ? delta / pooledStd
      : Math.abs(delta) > 1e-9
        ? Math.sign(delta) * 2
        : 0;

  let signalTier: SignalTier = 'noise_or_flat';
  if (nA >= 5 && nB >= 5 && pValueApprox < 0.05 && Math.abs(delta) >= 0.35) {
    signalTier = 'clear_signal';
  } else if (nA >= 3 && nB >= 3 && Math.abs(delta) >= 0.3) {
    signalTier = 'early_pattern';
  }

  return {
    status: 'ok',
    nA,
    nB,
    meanA: finiteRound(meanA, 2),
    meanB: finiteRound(meanB, 2),
    delta: finiteRound(delta, 2),
    sdA: finiteRound(sdA, 2),
    sdB: finiteRound(sdB, 2),
    tStat: finiteRound(tStat, 2),
    df: finiteRound(df, 1),
    pValueApprox: finiteRound(pValueApprox, 4),
    cohensD: finiteRound(cohensD, 2),
    signalTier,
  };
}

export interface RegressionPoint {
  x: number;
  y: number;
  date: string;
}

export interface OLSResult {
  slope: number;
  intercept: number;
  r: number;
  rSquared: number;
  n: number;
}

/**
 * Guarded Ordinary Least Squares linear regression (y = intercept + slope * x).
 * Requires n >= 6 valid finite pairs and non-zero variance in both x and y.
 */
export function ordinaryLeastSquares(
  points: readonly RegressionPoint[]
): StatGuardResult<OLSResult> {
  const clean = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const n = clean.length;
  if (n < 6) {
    return {
      status: 'insufficient_n',
      reason: `Need at least 6 paired days for regression (currently ${n}).`,
      currentN: n,
      requiredN: 6,
    };
  }

  const xs = clean.map((p) => p.x);
  const ys = clean.map((p) => p.y);
  const meanX = mean(xs);
  const meanY = mean(ys);

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }

  if (sxx <= 1e-12 || syy <= 1e-12) {
    return {
      status: 'zero_variance',
      reason: 'Selected X or Y series has zero variance.',
    };
  }

  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  const rRaw = sxy / Math.sqrt(sxx * syy);
  const r = Math.max(-1, Math.min(1, Number.isFinite(rRaw) ? rRaw : 0));
  const rSquared = r * r;

  return {
    status: 'ok',
    slope: finiteRound(slope, 3),
    intercept: finiteRound(intercept, 3),
    r: finiteRound(r, 2),
    rSquared: finiteRound(rSquared, 2),
    n,
  };
}

export interface CorrelationMatrixCell {
  rowId: string;
  rowLabel: string;
  rowKind: 'habit' | 'signal';
  pillar: Pillar;
  result: StatGuardResult<WelchTwoSampleResult>;
}

export interface CorrelationMatrixRow {
  id: string;
  label: string;
  kind: 'habit' | 'signal';
  habitPillar?: Pillar;
  cells: Record<Pillar, CorrelationMatrixCell>;
}

/**
 * Builds the Habit + Top Signal x Pillar lift matrix for Same-Day (lagDays = 0)
 * or strict calendar-adjacent Next-Day (lagDays = 1 via addCalendarDays(date, 1)).
 */
export function buildCorrelationMatrix(
  logs: readonly DailyLog[],
  habits: readonly Habit[],
  topSignals: readonly TextSignal[],
  journalsByDate: Map<string, JournalEntry>,
  lagDays: 0 | 1
): CorrelationMatrixRow[] {
  const logsByDate = new Map<string, DailyLog>(logs.map((l) => [l.date, l]));
  const activeHabits = habits.filter((h) => h.active);
  const hasDemoLogs = logs.some((l) => l.isDemo === true);

  // Precompute per-day token sets for top signals
  const dayTokensByDate = new Map<string, Set<string>>();
  for (const log of logs) {
    const entry = journalsByDate.get(log.date);
    const { tokens } = extractTokensFromText(buildUnifiedJournalText(entry));
    for (const rawTag of log.contextTags) {
      const normalized = normalizeContextTagToken(rawTag);
      if (normalized) tokens.add(normalized);
    }
    dayTokensByDate.set(log.date, tokens);
  }

  const rows: CorrelationMatrixRow[] = [];

  const getOutcomeScore = (sourceDate: string, pillar: Pillar): number | null => {
    const targetDate = lagDays === 0 ? sourceDate : addCalendarDays(sourceDate, 1);
    const targetLog = logsByDate.get(targetDate);
    if (!targetLog) return null;
    const val = targetLog[pillar];
    return isValidPillarScore(val) ? val : null;
  };

  // Habit rows
  for (const habit of activeHabits) {
    const createdDate = getLocalDateKey(new Date(habit.createdAt));
    const cells = {} as Record<Pillar, CorrelationMatrixCell>;

    for (const pillar of ALL_PILLARS) {
      const groupA: number[] = [];
      const groupB: number[] = [];

      for (const log of logs) {
        const outcome = getOutcomeScore(log.date, pillar);
        if (outcome === null) continue;

        if (log.completedHabitIds.includes(habit.id)) {
          groupA.push(outcome);
        } else if (hasDemoLogs || log.isDemo || compareDateKeys(log.date, createdDate) >= 0) {
          groupB.push(outcome);
        }
      }

      cells[pillar] = {
        rowId: habit.id,
        rowLabel: habit.label,
        rowKind: 'habit',
        pillar,
        result: welchTwoSampleTest(groupA, groupB),
      };
    }

    rows.push({
      id: habit.id,
      label: habit.label,
      kind: 'habit',
      habitPillar: habit.pillar,
      cells,
    });
  }

  // Top 4 journal/context signals
  for (const sig of topSignals.slice(0, 4)) {
    const cells = {} as Record<Pillar, CorrelationMatrixCell>;
    for (const pillar of ALL_PILLARS) {
      const groupA: number[] = [];
      const groupB: number[] = [];
      for (const log of logs) {
        const outcome = getOutcomeScore(log.date, pillar);
        if (outcome === null) continue;
        const tokSet = dayTokensByDate.get(log.date);
        if (tokSet?.has(sig.token)) {
          groupA.push(outcome);
        } else {
          groupB.push(outcome);
        }
      }

      cells[pillar] = {
        rowId: sig.token,
        rowLabel: sig.label,
        rowKind: 'signal',
        pillar,
        result: welchTwoSampleTest(groupA, groupB),
      };
    }

    rows.push({
      id: sig.token,
      label: sig.label,
      kind: 'signal',
      cells,
    });
  }

  return rows;
}

export type RetroSliceType = 'habit' | 'tag_or_signal' | 'keyword' | 'calendar' | 'period';
export type RetroOutcomeType =
  | Pillar
  | 'overall'
  | 'unstickWins'
  | 'withinDayShift'
  | 'nextDayAmBaseline';
export type RetroLagDays = 0 | 1 | 3;

export interface RetroSliceConfig {
  sliceType: RetroSliceType;
  habitId?: string;
  trackerCutoff?: number | string; // Optional numeric or "HH:MM" cutoff for Number/Time trackers
  signalToken?: string;
  keyword?: string;
  splitDate?: string; // Optional YYYY-MM-DD for period split; defaults to chronological midpoint
  outcome: RetroOutcomeType;
  lagDays: RetroLagDays;
}

export interface SliceDayPoint {
  date: string; // Source date t
  outcomeDateLabel: string;
  value: number;
  physical: number | null;
  mental: number | null;
  spiritual: number | null;
  snippet: string;
}

export interface RetroSliceResult {
  groupALabel: string;
  groupBLabel: string;
  stats: StatGuardResult<WelchTwoSampleResult>;
  quantilesA: QuantileSummary | null;
  quantilesB: QuantileSummary | null;
  pointsA: SliceDayPoint[];
  pointsB: SliceDayPoint[];
}

export function getSlotPillarScore(
  log: DailyLog | undefined,
  slot: CheckInSlot,
  pillar: Pillar
): number | null {
  if (!log) return null;
  const val = log[slot]?.[pillar];
  return isValidPillarScore(val) ? val : null;
}

export function getSlotOverallScore(log: DailyLog | undefined, slot: CheckInSlot): number | null {
  if (!log) return null;
  const vals: number[] = [];
  for (const pillar of ALL_PILLARS) {
    const v = getSlotPillarScore(log, slot, pillar);
    if (v !== null) vals.push(v);
  }
  if (vals.length === 0) return null;
  return finiteRound(mean(vals), 2);
}

/**
 * Computes paired within-day shift (PM - AM) for a single pillar or overall mean
 * across pillars that have BOTH valid AM and valid PM scores on that date.
 * Returns null whenever paired AM+PM values are missing; never returns NaN.
 */
export function getWithinDayShift(
  log: DailyLog | undefined,
  target: TargetMetric = 'overall'
): number | null {
  if (!log) return null;
  if (target !== 'overall') {
    const amVal = getSlotPillarScore(log, 'am', target);
    const pmVal = getSlotPillarScore(log, 'pm', target);
    if (amVal === null || pmVal === null) return null;
    return finiteRound(pmVal - amVal, 2);
  }

  const diffs: number[] = [];
  for (const pillar of ALL_PILLARS) {
    const amVal = getSlotPillarScore(log, 'am', pillar);
    const pmVal = getSlotPillarScore(log, 'pm', pillar);
    if (amVal !== null && pmVal !== null) {
      diffs.push(pmVal - amVal);
    }
  }
  if (diffs.length === 0) return null;
  return finiteRound(mean(diffs), 2);
}

export interface HabitTrajectoryShiftFinding {
  habitId: string;
  habitLabel: string;
  pillar: Pillar;
  deltaShift: number;
  meanShiftDone: number;
  meanShiftSkipped: number;
  nDone: number;
  nSkipped: number;
  cohensD: number;
  signalTier: SignalTier;
}

export interface RoughMorningRescueFinding {
  id: string;
  kind: 'habit' | 'tag';
  label: string;
  habitId?: string;
  pillar?: Pillar;
  signalToken?: string;
  meanRescueShift: number;
  baselineRoughShift: number | null;
  deltaOverBaseline: number | null;
  nRoughPresent: number;
  nRoughAbsent: number;
  summary: string;
}

export interface SleepToMorningBaselineFinding {
  id: string;
  kind: 'habit' | 'tag';
  label: string;
  habitId?: string;
  signalToken?: string;
  targetPillar: 'physical' | 'mental';
  delta: number;
  meanPresent: number;
  meanAbsent: number;
  nPresent: number;
  nAbsent: number;
  pairs: number;
  signalTier: SignalTier;
  summary: string;
}

export interface WithinDayShiftInsights {
  pairedDaysCount: number;
  unlocked: boolean;
  avgOverallShift: number | null;
  avgAmOverall: number | null;
  avgPmOverall: number | null;
  roughMorningCount: number;
  habitTrajectoryLifters: HabitTrajectoryShiftFinding[];
  habitTrajectoryDrainers: HabitTrajectoryShiftFinding[];
  allHabitShifts: HabitTrajectoryShiftFinding[];
  roughMorningRescues: RoughMorningRescueFinding[];
  sleepToMorningBaselines: SleepToMorningBaselineFinding[];
}

/**
 * Pure, NaN-safe Within-Day Shift & Next-Day Morning Baseline engine.
 * - Habit Trajectory Lift: compares (PM - AM) shift on paired Done vs Skipped days.
 * - Rough-Morning Rescue Finder: identifies habits/tags that reliably rebound low mornings (AM <= 2).
 * - Pure Sleep-to-Morning Baseline: pairs day t habits/tags with day t+1 AM Physical & Mental scores.
 */
export function computeWithinDayShiftInsights(
  logs: readonly DailyLog[],
  habits: readonly Habit[],
  _journals: readonly JournalEntry[] = []
): WithinDayShiftInsights {
  const sortedLogs = [...logs].sort((a, b) => compareDateKeys(a.date, b.date));
  const logsByDate = new Map<string, DailyLog>(sortedLogs.map((l) => [l.date, l]));
  const activeHabits = habits.filter((h) => h.active);
  const hasDemoLogs = sortedLogs.some((l) => l.isDemo === true);

  const pairedEntries: Array<{
    log: DailyLog;
    shift: number;
    amOverall: number | null;
    pmOverall: number | null;
    isRoughMorning: boolean;
    tagTokens: Set<string>;
    tagLabels: Map<string, string>;
  }> = [];

  for (const log of sortedLogs) {
    const shift = getWithinDayShift(log, 'overall');
    if (shift === null) continue;
    const amOverall = getSlotOverallScore(log, 'am');
    const pmOverall = getSlotOverallScore(log, 'pm');

    const amPhys = getSlotPillarScore(log, 'am', 'physical');
    const amMent = getSlotPillarScore(log, 'am', 'mental');
    const amSpir = getSlotPillarScore(log, 'am', 'spiritual');
    const isRoughMorning =
      (amPhys !== null && amPhys <= 2) ||
      (amMent !== null && amMent <= 2) ||
      (amSpir !== null && amSpir <= 2) ||
      (amOverall !== null && amOverall <= 2.5);

    const tagTokens = new Set<string>();
    const tagLabels = new Map<string, string>();
    for (const rawTag of log.contextTags) {
      const trimmed = rawTag.trim();
      const norm = normalizeContextTagToken(trimmed);
      if (norm) {
        tagTokens.add(norm);
        if (!tagLabels.has(norm)) tagLabels.set(norm, trimmed);
      }
    }

    pairedEntries.push({
      log,
      shift,
      amOverall,
      pmOverall,
      isRoughMorning,
      tagTokens,
      tagLabels,
    });
  }

  const pairedDaysCount = pairedEntries.length;
  const unlocked = pairedDaysCount >= 4;
  const avgOverallShift =
    pairedDaysCount > 0 ? finiteRound(mean(pairedEntries.map((e) => e.shift)), 2) : null;
  const amOveralls = pairedEntries
    .map((e) => e.amOverall)
    .filter((v): v is number => v !== null);
  const pmOveralls = pairedEntries
    .map((e) => e.pmOverall)
    .filter((v): v is number => v !== null);
  const avgAmOverall = amOveralls.length > 0 ? finiteRound(mean(amOveralls), 2) : null;
  const avgPmOverall = pmOveralls.length > 0 ? finiteRound(mean(pmOveralls), 2) : null;

  const roughEntries = pairedEntries.filter((e) => e.isRoughMorning);
  const roughMorningCount = roughEntries.length;

  // 1. Habit Trajectory Lift (Done vs Skipped PM - AM shift)
  const allHabitShifts: HabitTrajectoryShiftFinding[] = [];
  if (unlocked) {
    for (const habit of activeHabits) {
      const createdDate = getLocalDateKey(new Date(habit.createdAt));
      const doneShifts: number[] = [];
      const skippedShifts: number[] = [];

      for (const entry of pairedEntries) {
        if (entry.log.completedHabitIds.includes(habit.id)) {
          doneShifts.push(entry.shift);
        } else if (
          hasDemoLogs ||
          entry.log.isDemo ||
          compareDateKeys(entry.log.date, createdDate) >= 0
        ) {
          skippedShifts.push(entry.shift);
        }
      }

      const stat = welchTwoSampleTest(doneShifts, skippedShifts);
      if (stat.status !== 'ok') continue;

      allHabitShifts.push({
        habitId: habit.id,
        habitLabel: habit.label,
        pillar: habit.pillar,
        deltaShift: stat.delta,
        meanShiftDone: stat.meanA,
        meanShiftSkipped: stat.meanB,
        nDone: stat.nA,
        nSkipped: stat.nB,
        cohensD: stat.cohensD,
        signalTier: stat.signalTier,
      });
    }
  }

  allHabitShifts.sort((a, b) => Math.abs(b.deltaShift) - Math.abs(a.deltaShift));

  const habitTrajectoryLifters = allHabitShifts
    .filter((f) => f.deltaShift >= 0.3)
    .sort((a, b) => b.deltaShift - a.deltaShift);

  const habitTrajectoryDrainers = allHabitShifts
    .filter((f) => f.deltaShift <= -0.3)
    .sort((a, b) => a.deltaShift - b.deltaShift);

  // 2. Rough-Morning Rescue Finder (AM <= 2 -> reliable positive PM rebound)
  const roughMorningRescues: RoughMorningRescueFinding[] = [];
  if (unlocked && roughMorningCount >= 3) {
    for (const habit of activeHabits) {
      const presentShifts: number[] = [];
      const absentShifts: number[] = [];
      for (const entry of roughEntries) {
        if (entry.log.completedHabitIds.includes(habit.id)) {
          presentShifts.push(entry.shift);
        } else {
          absentShifts.push(entry.shift);
        }
      }
      if (presentShifts.length < 3) continue;
      const meanRescue = finiteRound(mean(presentShifts), 2);
      if (meanRescue < 0.7) continue;

      const baseline = absentShifts.length >= 2 ? finiteRound(mean(absentShifts), 2) : null;
      const deltaOver = baseline !== null ? finiteRound(meanRescue - baseline, 2) : null;
      if (deltaOver !== null && deltaOver < 0.25) continue;

      roughMorningRescues.push({
        id: `rescue-habit-${habit.id}`,
        kind: 'habit',
        label: habit.label,
        habitId: habit.id,
        pillar: habit.pillar,
        meanRescueShift: meanRescue,
        baselineRoughShift: baseline,
        deltaOverBaseline: deltaOver,
        nRoughPresent: presentShifts.length,
        nRoughAbsent: absentShifts.length,
        summary: `On rough mornings, ${habit.label} lifted your day by +${meanRescue.toFixed(1)} pts by evening (${presentShifts.length} rough mornings).`,
      });
    }

    // Context tags on rough mornings
    const allRoughTagTokens = new Map<string, string>();
    for (const entry of roughEntries) {
      for (const [tok, lbl] of entry.tagLabels.entries()) {
        if (!allRoughTagTokens.has(tok)) allRoughTagTokens.set(tok, lbl);
      }
    }

    for (const [token, rawLabel] of allRoughTagTokens.entries()) {
      const presentShifts: number[] = [];
      const absentShifts: number[] = [];
      for (const entry of roughEntries) {
        if (entry.tagTokens.has(token)) {
          presentShifts.push(entry.shift);
        } else {
          absentShifts.push(entry.shift);
        }
      }
      if (presentShifts.length < 3) continue;
      const meanRescue = finiteRound(mean(presentShifts), 2);
      if (meanRescue < 0.75) continue;

      const baseline = absentShifts.length >= 2 ? finiteRound(mean(absentShifts), 2) : null;
      const deltaOver = baseline !== null ? finiteRound(meanRescue - baseline, 2) : null;
      if (deltaOver !== null && deltaOver < 0.25) continue;

      const displayLabel = rawLabel || formatSignalLabel(token);
      roughMorningRescues.push({
        id: `rescue-tag-${token}`,
        kind: 'tag',
        label: displayLabel,
        signalToken: token,
        meanRescueShift: meanRescue,
        baselineRoughShift: baseline,
        deltaOverBaseline: deltaOver,
        nRoughPresent: presentShifts.length,
        nRoughAbsent: absentShifts.length,
        summary: `On rough mornings tagged "${displayLabel}", your day rebounded +${meanRescue.toFixed(1)} pts by evening (${presentShifts.length} days).`,
      });
    }

    roughMorningRescues.sort((a, b) => {
      const scoreA = a.meanRescueShift + (a.deltaOverBaseline ?? 0) * 0.5;
      const scoreB = b.meanRescueShift + (b.deltaOverBaseline ?? 0) * 0.5;
      return scoreB - scoreA;
    });
  }

  // 3. Pure Sleep-to-Morning Baseline (Day t -> Day t+1 AM Physical & Mental)
  const sleepToMorningBaselines: SleepToMorningBaselineFinding[] = [];
  const nextDayAmTargets: ReadonlyArray<'physical' | 'mental'> = ['physical', 'mental'];

  // Collect calendar-adjacent (dayT -> dayT+1) pairs where dayT+1 has an AM score
  const lagAmPairs: Array<{
    prevLog: DailyLog;
    nextAmPhysical: number | null;
    nextAmMental: number | null;
    prevTagTokens: Set<string>;
    prevTagLabels: Map<string, string>;
  }> = [];

  for (const prevLog of sortedLogs) {
    const nextDate = addCalendarDays(prevLog.date, 1);
    const nextLog = logsByDate.get(nextDate);
    if (!nextLog) continue;
    const nextAmPhysical = getSlotPillarScore(nextLog, 'am', 'physical');
    const nextAmMental = getSlotPillarScore(nextLog, 'am', 'mental');
    if (nextAmPhysical === null && nextAmMental === null) continue;

    const prevTagTokens = new Set<string>();
    const prevTagLabels = new Map<string, string>();
    for (const rawTag of prevLog.contextTags) {
      const trimmed = rawTag.trim();
      const norm = normalizeContextTagToken(trimmed);
      if (norm) {
        prevTagTokens.add(norm);
        if (!prevTagLabels.has(norm)) prevTagLabels.set(norm, trimmed);
      }
    }

    lagAmPairs.push({
      prevLog,
      nextAmPhysical,
      nextAmMental,
      prevTagTokens,
      prevTagLabels,
    });
  }

  if (lagAmPairs.length >= 6) {
    // Habits on day t -> day t+1 AM Physical/Mental
    for (const habit of activeHabits) {
      const createdDate = getLocalDateKey(new Date(habit.createdAt));
      for (const targetPillar of nextDayAmTargets) {
        const doneVals: number[] = [];
        const skippedVals: number[] = [];

        for (const pair of lagAmPairs) {
          const outcome = targetPillar === 'physical' ? pair.nextAmPhysical : pair.nextAmMental;
          if (outcome === null) continue;
          if (pair.prevLog.completedHabitIds.includes(habit.id)) {
            doneVals.push(outcome);
          } else if (
            hasDemoLogs ||
            pair.prevLog.isDemo ||
            compareDateKeys(pair.prevLog.date, createdDate) >= 0
          ) {
            skippedVals.push(outcome);
          }
        }

        const stat = welchTwoSampleTest(doneVals, skippedVals);
        if (stat.status !== 'ok' || Math.abs(stat.delta) < 0.35) continue;

        const targetName = targetPillar === 'physical' ? 'Physical' : 'Mental';
        const direction =
          stat.delta > 0
            ? `raises next-day morning ${targetName} by +${stat.delta.toFixed(1)} pts`
            : `lowers next-day morning ${targetName} by ${stat.delta.toFixed(1)} pts`;

        sleepToMorningBaselines.push({
          id: `am-lag-habit-${habit.id}-${targetPillar}`,
          kind: 'habit',
          label: habit.label,
          habitId: habit.id,
          targetPillar,
          delta: stat.delta,
          meanPresent: stat.meanA,
          meanAbsent: stat.meanB,
          nPresent: stat.nA,
          nAbsent: stat.nB,
          pairs: stat.nA + stat.nB,
          signalTier: stat.signalTier,
          summary: `${habit.label} ${direction} (${stat.nA + stat.nB} next-morning pairs).`,
        });
      }
    }

    // Previous-day context tags (e.g., Poor Sleep, Late Night) -> day t+1 AM Physical/Mental
    const allPrevTags = new Map<string, string>();
    for (const pair of lagAmPairs) {
      for (const [tok, lbl] of pair.prevTagLabels.entries()) {
        if (!allPrevTags.has(tok)) allPrevTags.set(tok, lbl);
      }
    }

    for (const [token, rawLabel] of allPrevTags.entries()) {
      for (const targetPillar of nextDayAmTargets) {
        const presentVals: number[] = [];
        const absentVals: number[] = [];

        for (const pair of lagAmPairs) {
          const outcome = targetPillar === 'physical' ? pair.nextAmPhysical : pair.nextAmMental;
          if (outcome === null) continue;
          if (pair.prevTagTokens.has(token)) {
            presentVals.push(outcome);
          } else {
            absentVals.push(outcome);
          }
        }

        const stat = welchTwoSampleTest(presentVals, absentVals);
        if (stat.status !== 'ok' || Math.abs(stat.delta) < 0.35) continue;

        const targetName = targetPillar === 'physical' ? 'Physical' : 'Mental';
        const displayLabel = rawLabel || formatSignalLabel(token);
        const direction =
          stat.delta < 0
            ? `drops next-morning ${targetName} by ${stat.delta.toFixed(1)} pts`
            : `lifts next-morning ${targetName} by +${stat.delta.toFixed(1)} pts`;

        sleepToMorningBaselines.push({
          id: `am-lag-tag-${token}-${targetPillar}`,
          kind: 'tag',
          label: displayLabel,
          signalToken: token,
          targetPillar,
          delta: stat.delta,
          meanPresent: stat.meanA,
          meanAbsent: stat.meanB,
          nPresent: stat.nA,
          nAbsent: stat.nB,
          pairs: stat.nA + stat.nB,
          signalTier: stat.signalTier,
          summary: `"${displayLabel}" ${direction} (${stat.nA + stat.nB} next-morning pairs).`,
        });
      }
    }

    sleepToMorningBaselines.sort((a, b) => {
      const aSleepBoost = /(sleep|wind|night|rest|phone|screen)/i.test(a.label) ? 0.2 : 0;
      const bSleepBoost = /(sleep|wind|night|rest|phone|screen)/i.test(b.label) ? 0.2 : 0;
      return Math.abs(b.delta) + bSleepBoost - (Math.abs(a.delta) + aSleepBoost);
    });
  }

  return {
    pairedDaysCount,
    unlocked,
    avgOverallShift,
    avgAmOverall,
    avgPmOverall,
    roughMorningCount,
    habitTrajectoryLifters,
    habitTrajectoryDrainers,
    allHabitShifts,
    roughMorningRescues,
    sleepToMorningBaselines,
  };
}

function getLogRetroOutcome(log: DailyLog, outcome: RetroOutcomeType): number | null {
  if (outcome === 'unstickWins') {
    return Number.isFinite(log.unstickWins) ? Math.max(0, Math.floor(log.unstickWins)) : 0;
  }
  if (outcome === 'withinDayShift') {
    return getWithinDayShift(log, 'overall');
  }
  if (outcome === 'nextDayAmBaseline') {
    return getSlotOverallScore(log, 'am');
  }
  return getLogMetricScore(log, outcome);
}

/**
 * Evaluates a Retrospective Past-Data Slice (Group A vs Group B) across calendar-safe dates,
 * supporting Same-Day (0), Calendar Next-Day (1), or 3-Day Forward Mean (t+1..t+3 over logged days).
 */
export function runRetrospectiveSlice(
  logs: readonly DailyLog[],
  journals: readonly JournalEntry[],
  habits: readonly Habit[],
  config: RetroSliceConfig
): RetroSliceResult {
  const sortedLogs = [...logs].sort((a, b) => compareDateKeys(a.date, b.date));
  const logsByDate = new Map<string, DailyLog>(sortedLogs.map((l) => [l.date, l]));
  const journalsByDate = new Map<string, JournalEntry>(journals.map((j) => [j.date, j]));

  const selectedHabit =
    config.sliceType === 'habit' && config.habitId
      ? habits.find((item) => item.id === config.habitId) ?? null
      : null;

  const isTypedTrackerHabit =
    selectedHabit !== null &&
    (selectedHabit.inputType === 'number' || selectedHabit.inputType === 'time');

  // Resolve numeric/time cutoff and late-night wrap for typed trackers
  let typedCutoffNum: number | null = null;
  let typedLateNightWrap = false;
  let typedValuesByDate: Map<string, number> | null = null;

  if (isTypedTrackerHabit && selectedHabit) {
    const extracted = extractTrackerNumericSeries(sortedLogs, selectedHabit);
    if (extracted.points.length >= 2) {
      typedLateNightWrap = extracted.hasLateNightWrap;
      typedValuesByDate = new Map(extracted.points.map((p) => [p.log.date, p.x]));
      const rawCutoff =
        config.trackerCutoff !== undefined && config.trackerCutoff !== ''
          ? config.trackerCutoff
          : selectedHabit.targetValue;

      if (selectedHabit.inputType === 'number') {
        const parsed =
          rawCutoff !== undefined && rawCutoff !== '' && Number.isFinite(Number(rawCutoff))
            ? Number(rawCutoff)
            : null;
        if (parsed !== null) {
          typedCutoffNum = parsed;
        } else {
          const q = quantiles(extracted.points.map((p) => p.x));
          typedCutoffNum = q ? q.median : null;
        }
      } else {
        const parsedMins =
          typeof rawCutoff === 'string' ? parseTimeToMinutes(rawCutoff) : null;
        if (parsedMins !== null) {
          typedCutoffNum =
            typedLateNightWrap && parsedMins < 4 * 60 ? parsedMins + 1440 : parsedMins;
        } else {
          const q = quantiles(extracted.points.map((p) => p.x));
          typedCutoffNum = q ? q.median : null;
        }
      }
    }
  }

  let groupALabel = 'Group A';
  let groupBLabel = 'Group B';

  if (config.sliceType === 'habit') {
    if (isTypedTrackerHabit && selectedHabit && typedCutoffNum !== null) {
      const cutoffStr =
        selectedHabit.inputType === 'time'
          ? formatMinutesToTime12(typedCutoffNum)
          : `${finiteRound(typedCutoffNum, 2)}${selectedHabit.unit ? ` ${selectedHabit.unit}` : ''}`;
      groupALabel =
        selectedHabit.inputType === 'time'
          ? `${selectedHabit.label} · At/After ${cutoffStr}`
          : `${selectedHabit.label} · ≥ ${cutoffStr}`;
      groupBLabel =
        selectedHabit.inputType === 'time'
          ? `${selectedHabit.label} · Before ${cutoffStr}`
          : `${selectedHabit.label} · < ${cutoffStr}`;
    } else {
      groupALabel = selectedHabit ? `${selectedHabit.label} · Done` : 'Habit Done';
      groupBLabel = selectedHabit ? `${selectedHabit.label} · Skipped` : 'Habit Skipped';
    }
  } else if (config.sliceType === 'tag_or_signal') {
    const lbl = config.signalToken ? formatSignalLabel(config.signalToken) : 'Signal';
    groupALabel = `${lbl} · Present`;
    groupBLabel = `${lbl} · Absent`;
  } else if (config.sliceType === 'keyword') {
    const kw = (config.keyword ?? '').trim();
    groupALabel = kw ? `"${kw}" · Present` : 'Keyword Present';
    groupBLabel = kw ? `"${kw}" · Absent` : 'Keyword Absent';
  } else if (config.sliceType === 'calendar') {
    groupALabel = 'Weekdays (Mon–Fri)';
    groupBLabel = 'Weekends (Sat–Sun)';
  } else if (config.sliceType === 'period') {
    groupALabel = 'Recent Period';
    groupBLabel = 'Earlier Period';
  }

  // Determine chronological split date for `period` slice
  let effectiveSplitDate = config.splitDate?.trim() || '';
  if (config.sliceType === 'period' && !effectiveSplitDate && sortedLogs.length >= 2) {
    effectiveSplitDate = sortedLogs[Math.floor(sortedLogs.length / 2)].date;
  }

  const normalizedKeyword = (config.keyword ?? '').trim().toLowerCase();
  const pointsA: SliceDayPoint[] = [];
  const pointsB: SliceDayPoint[] = [];

  for (const log of sortedLogs) {
    // 1. Resolve calendar-safe outcome at requested lag
    let outcomeValue: number | null = null;
    let outcomeDateLabel = log.date;

    if (config.outcome === 'nextDayAmBaseline') {
      if (config.lagDays === 3) {
        const forwardVals: number[] = [];
        for (let d = 1; d <= 3; d += 1) {
          const fwdLog = logsByDate.get(addCalendarDays(log.date, d));
          if (!fwdLog) continue;
          const v = getSlotOverallScore(fwdLog, 'am');
          if (v !== null) forwardVals.push(v);
        }
        if (forwardVals.length > 0) {
          outcomeValue = finiteRound(mean(forwardVals), 2);
          outcomeDateLabel = `${log.date} (AM +1..3d)`;
        }
      } else {
        // Next-Day AM Baseline (t+1) strictly inspects calendar day t+1's AM baseline
        const nextDate = addCalendarDays(log.date, 1);
        const nextLog = logsByDate.get(nextDate);
        if (nextLog) {
          outcomeValue = getSlotOverallScore(nextLog, 'am');
          outcomeDateLabel = `${nextDate} (AM)`;
        }
      }
    } else if (config.lagDays === 0) {
      outcomeValue = getLogRetroOutcome(log, config.outcome);
    } else if (config.lagDays === 1) {
      const nextDate = addCalendarDays(log.date, 1);
      const nextLog = logsByDate.get(nextDate);
      if (nextLog) {
        outcomeValue = getLogRetroOutcome(nextLog, config.outcome);
        outcomeDateLabel = nextDate;
      }
    } else {
      // 3-Day Forward Mean strictly over logged calendar days t+1..t+3
      const forwardVals: number[] = [];
      for (let d = 1; d <= 3; d += 1) {
        const fwdLog = logsByDate.get(addCalendarDays(log.date, d));
        if (!fwdLog) continue;
        const v = getLogRetroOutcome(fwdLog, config.outcome);
        if (v !== null) forwardVals.push(v);
      }
      if (forwardVals.length > 0) {
        outcomeValue = finiteRound(mean(forwardVals), 2);
        outcomeDateLabel = `${log.date} (+1..3d)`;
      }
    }

    if (outcomeValue === null) continue;

    // 2. Classify into Group A vs Group B
    const journalText = buildUnifiedJournalText(journalsByDate.get(log.date));
    let inGroupA = false;

    if (config.sliceType === 'habit') {
      if (!config.habitId) continue;
      if (isTypedTrackerHabit && typedCutoffNum !== null && typedValuesByDate) {
        const val = typedValuesByDate.get(log.date);
        if (val === undefined) continue;
        inGroupA = val >= typedCutoffNum;
      } else {
        inGroupA = log.completedHabitIds.includes(config.habitId);
      }
    } else if (config.sliceType === 'tag_or_signal') {
      if (!config.signalToken) continue;
      const { tokens } = extractTokensFromText(journalText);
      for (const rawTag of log.contextTags) {
        const norm = normalizeContextTagToken(rawTag);
        if (norm) tokens.add(norm);
      }
      inGroupA = tokens.has(config.signalToken);
    } else if (config.sliceType === 'keyword') {
      if (!normalizedKeyword) continue;
      const combined = `${journalText} ${log.contextTags.join(' ')}`.toLowerCase();
      inGroupA = combined.includes(normalizedKeyword);
    } else if (config.sliceType === 'calendar') {
      const dow = parseLocalDateKey(log.date).getDay();
      inGroupA = dow >= 1 && dow <= 5;
    } else if (config.sliceType === 'period') {
      if (!effectiveSplitDate) continue;
      inGroupA = compareDateKeys(log.date, effectiveSplitDate) >= 0;
    }

    const snippet =
      journalText.length > 135
        ? `${journalText.slice(0, 132).trim()}…`
        : journalText || (log.contextTags.length > 0 ? `Tags: ${log.contextTags.join(', ')}` : 'No journal note');

    const pt: SliceDayPoint = {
      date: log.date,
      outcomeDateLabel,
      value: finiteRound(outcomeValue, 2),
      physical: log.physical,
      mental: log.mental,
      spiritual: log.spiritual,
      snippet,
    };

    if (inGroupA) {
      pointsA.push(pt);
    } else {
      pointsB.push(pt);
    }
  }

  // Newest first for drill-through inspection
  pointsA.sort((a, b) => compareDateKeys(b.date, a.date));
  pointsB.sort((a, b) => compareDateKeys(b.date, a.date));

  const valsA = pointsA.map((p) => p.value);
  const valsB = pointsB.map((p) => p.value);

  return {
    groupALabel,
    groupBLabel,
    stats: welchTwoSampleTest(valsA, valsB),
    quantilesA: quantiles(valsA),
    quantilesB: quantiles(valsB),
    pointsA,
    pointsB,
  };
}

// ---------------------------------------------------------------------------
// V1.1.0 AUTOMATIC THRESHOLD DISCOVERY FOR NUMBER & TIME TRACKERS
// ---------------------------------------------------------------------------

export interface OptimalThresholdResult {
  trackerId: string;
  trackerLabel: string;
  trackerPillar: Pillar;
  inputType: 'number' | 'time';
  unit?: string;
  targetMetric: TargetMetric;
  lagDays: 0 | 1;
  thresholdNumeric: number;
  thresholdRaw: number | string;
  thresholdLabel: string;
  betterSide: 'above' | 'below';
  /** Signed difference: mean(above) - mean(below) */
  signedDelta: number;
  /** Positive magnitude of the discovered lift */
  delta: number;
  aboveMean: number;
  belowMean: number;
  nAbove: number;
  nBelow: number;
  pValueApprox: number;
  cohensD: number;
  signalTier: SignalTier;
  summary: string;
}

/**
 * Extracts finite numeric values from a Number or Time tracker across logs.
 * Automatically wraps post-midnight times (< 04:00 AM) by +1440 minutes whenever
 * observed entries also include evening values (>= 18:00), keeping late-night trackers ordered.
 */
export function extractTrackerNumericSeries(
  logs: readonly DailyLog[],
  tracker: Pick<Habit, 'id' | 'inputType'>
): {
  points: Array<{ log: DailyLog; x: number }>;
  hasLateNightWrap: boolean;
} {
  const inputType = tracker.inputType ?? 'check';
  if (inputType !== 'number' && inputType !== 'time') {
    return { points: [], hasLateNightWrap: false };
  }

  if (inputType === 'number') {
    const points: Array<{ log: DailyLog; x: number }> = [];
    for (const log of logs) {
      const raw = log.trackerValues?.[tracker.id];
      if (raw === undefined || raw === null || raw === '') continue;
      const val = typeof raw === 'number' ? raw : Number(raw);
      if (Number.isFinite(val)) {
        points.push({ log, x: val });
      }
    }
    return { points, hasLateNightWrap: false };
  }

  const rawTimePoints: Array<{ log: DailyLog; mins: number }> = [];
  let hasEvening = false;
  let hasEarlyMorning = false;

  for (const log of logs) {
    const raw = log.trackerValues?.[tracker.id];
    const mins = parseTimeToMinutes(raw);
    if (mins === null) continue;
    if (mins >= 18 * 60) hasEvening = true;
    if (mins < 4 * 60) hasEarlyMorning = true;
    rawTimePoints.push({ log, mins });
  }

  const hasLateNightWrap = hasEvening && hasEarlyMorning;
  const points = rawTimePoints.map(({ log, mins }) => ({
    log,
    x: hasLateNightWrap && mins < 4 * 60 ? mins + 1440 : mins,
  }));

  return { points, hasLateNightWrap };
}

/**
 * Evaluates candidate split thresholds for a Number or Time tracker against a vitality pillar
 * (same-day lagDays=0 or next-day lagDays=1), keeping only splits where both sides have n >= 4
 * and returning the strongest statistically valid threshold lift (zero NaN).
 */
export function findOptimalThreshold(
  logs: readonly DailyLog[],
  tracker: Habit,
  pillar: TargetMetric,
  lagDays: 0 | 1 = 0
): OptimalThresholdResult | null {
  const inputType = tracker.inputType ?? 'check';
  if (inputType !== 'number' && inputType !== 'time') return null;

  const sortedLogs = [...logs].sort((a, b) => compareDateKeys(a.date, b.date));
  const logsByDate = new Map<string, DailyLog>(sortedLogs.map((l) => [l.date, l]));
  const { points } = extractTrackerNumericSeries(sortedLogs, tracker);

  const pairs: Array<{ x: number; y: number }> = [];
  for (const pt of points) {
    const targetLog =
      lagDays === 0 ? pt.log : logsByDate.get(addCalendarDays(pt.log.date, 1));
    if (!targetLog) continue;
    const y = getLogMetricScore(targetLog, pillar);
    if (y !== null && Number.isFinite(y)) {
      pairs.push({ x: pt.x, y });
    }
  }

  if (pairs.length < 8) return null;

  const uniqueXs = Array.from(new Set(pairs.map((p) => p.x))).sort((a, b) => a - b);
  if (uniqueXs.length < 2) return null;

  let best: {
    threshold: number;
    stat: WelchTwoSampleResult;
    rankScore: number;
  } | null = null;

  for (let i = 1; i < uniqueXs.length; i += 1) {
    const split = uniqueXs[i];
    const belowYs: number[] = [];
    const aboveYs: number[] = [];
    for (const pair of pairs) {
      if (pair.x < split) belowYs.push(pair.y);
      else aboveYs.push(pair.y);
    }

    if (belowYs.length < 4 || aboveYs.length < 4) continue;

    const stat = welchTwoSampleTest(aboveYs, belowYs);
    if (stat.status !== 'ok') continue;
    if (!Number.isFinite(stat.delta) || Math.abs(stat.delta) < 0.35) continue;

    const tierWeight =
      stat.signalTier === 'clear_signal'
        ? 1.3
        : stat.signalTier === 'early_pattern'
          ? 1.0
          : 0.55;
    const balanceWeight = Math.min(1.15, 0.85 + Math.min(stat.nA, stat.nB) / 20);
    const rankScore = Math.abs(stat.delta) * tierWeight * balanceWeight;

    if (!best || rankScore > best.rankScore) {
      best = { threshold: split, stat, rankScore };
    }
  }

  if (!best) return null;

  const { threshold, stat } = best;
  const betterSide: 'above' | 'below' = stat.delta >= 0 ? 'above' : 'below';
  const absDelta = finiteRound(Math.abs(stat.delta), 2);
  const unitClean = tracker.unit?.trim() || undefined;
  const thresholdRaw: number | string =
    inputType === 'time' ? formatMinutesToHHMM(threshold) : finiteRound(threshold, 2);
  const thresholdLabel =
    inputType === 'time'
      ? formatMinutesToTime12(threshold)
      : `${finiteRound(threshold, 2)}${unitClean ? ` ${unitClean}` : ''}`;

  const metricName =
    pillar === 'overall' ? 'Overall vitality' : pillar.charAt(0).toUpperCase() + pillar.slice(1);
  const lagPrefix = lagDays === 1 ? 'next-day ' : '';
  const tierLabel =
    stat.signalTier === 'clear_signal'
      ? 'Clear Signal'
      : stat.signalTier === 'early_pattern'
        ? 'Early Pattern'
        : 'Mild Trend';

  let conditionPhrase: string;
  if (inputType === 'time') {
    conditionPhrase =
      betterSide === 'below'
        ? `${tracker.label} before ${thresholdLabel}`
        : `${tracker.label} at/after ${thresholdLabel}`;
  } else {
    conditionPhrase =
      betterSide === 'above'
        ? `${tracker.label} ≥ ${thresholdLabel}`
        : `${tracker.label} < ${thresholdLabel}`;
  }

  const nBetter = betterSide === 'above' ? stat.nA : stat.nB;
  const nOther = betterSide === 'above' ? stat.nB : stat.nA;

  const summary = `${conditionPhrase} averages +${absDelta.toFixed(1)} higher ${lagPrefix}${metricName} (n=${nBetter} vs ${nOther} · ${tierLabel})`;

  return {
    trackerId: tracker.id,
    trackerLabel: tracker.label,
    trackerPillar: tracker.pillar,
    inputType,
    ...(unitClean ? { unit: unitClean } : {}),
    targetMetric: pillar,
    lagDays,
    thresholdNumeric: threshold,
    thresholdRaw,
    thresholdLabel,
    betterSide,
    signedDelta: finiteRound(stat.delta, 2),
    delta: absDelta,
    aboveMean: finiteRound(stat.meanA, 2),
    belowMean: finiteRound(stat.meanB, 2),
    nAbove: stat.nA,
    nBelow: stat.nB,
    pValueApprox: stat.pValueApprox,
    cohensD: stat.cohensD,
    signalTier: stat.signalTier,
    summary,
  };
}

/**
 * Scans all active Number and Time trackers for statistically valid optimal thresholds
 * across same-day and next-day vitality outcomes, returning the strongest finding per tracker.
 */
export function computeAllTrackerThresholds(
  logs: readonly DailyLog[],
  habits: readonly Habit[]
): OptimalThresholdResult[] {
  const typedHabits = habits.filter(
    (h) => h.active && (h.inputType === 'number' || h.inputType === 'time')
  );
  if (typedHabits.length === 0) return [];

  const metrics: readonly TargetMetric[] = ['physical', 'mental', 'spiritual', 'overall'];
  const results: OptimalThresholdResult[] = [];

  for (const tracker of typedHabits) {
    let bestForTracker: { res: OptimalThresholdResult; score: number } | null = null;
    for (const metric of metrics) {
      for (const lagDays of [0, 1] as const) {
        const res = findOptimalThreshold(logs, tracker, metric, lagDays);
        if (!res || res.signalTier === 'noise_or_flat') continue;
        const tierMult = res.signalTier === 'clear_signal' ? 1.35 : 1.0;
        const nativeBoost =
          metric === tracker.pillar ? 1.12 : metric === 'overall' ? 1.06 : 1.0;
        const score = res.delta * tierMult * nativeBoost;
        if (!bestForTracker || score > bestForTracker.score) {
          bestForTracker = { res, score };
        }
      }
    }
    if (bestForTracker) {
      results.push(bestForTracker.res);
    }
  }

  return results.sort((a, b) => b.delta - a.delta);
}


