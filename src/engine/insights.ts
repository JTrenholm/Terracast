import type { DailyLog, ExperimentTemplate, Habit, JournalEntry, Pillar } from '../types/models';
import {
  addCalendarDays,
  compareDateKeys,
  getLastNCalendarDays,
  getLocalDateKey,
  parseLocalDateKey,
} from '../utils/dates';
import {
  computeAllTrackerThresholds,
  computeFullHabitROIMatrix,
  computeNextDayLagSignals,
  computeWithinDayShiftInsights,
  getLogMetricScore,
  mean,
  welchTwoSampleTest,
  type HabitLagFinding,
  type HabitROIRecord,
  type OptimalThresholdResult,
  type PillarLagFinding,
  type SignalTier,
  type TargetMetric,
  type WithinDayShiftInsights,
} from './analytics';
import { mineJournalAndContextSignals, type TextMiningResult } from './textMiner';
import { hasAnyPillarLogged, isValidPillarScore } from './vitality';

export type PlaybookCategory =
  | 'Lag Risk'
  | 'High-ROI Lever'
  | 'Threshold'
  | 'Weekly Dip'
  | 'Synergy'
  | 'Journal Drainer'
  | 'Day Rescue'
  | 'Trajectory'
  | 'Morning Recovery';

export interface TrialPrefillConfig {
  title: string;
  hypothesis: string;
  targetPillar: Pillar;
  durationDays: 10 | 14 | 16;
  template: ExperimentTemplate;
  leverALabel?: string;
  leverBLabel?: string;
  nonce: number;
}

export type PlaybookAction =
  | {
      type: 'launch_trial';
      label: string;
      prefill: Omit<TrialPrefillConfig, 'nonce'>;
    }
  | {
      type: 'add_spark';
      label: string;
      sparkLabel: string;
      pillar: Pillar;
    }
  | {
      type: 'open_sleep_settings';
      label: string;
    }
  | {
      type: 'inspect_evidence';
      label: string;
      signalToken: string;
    };

export interface PlaybookActionCard {
  id: string;
  category: PlaybookCategory;
  confidence: 'Clear Signal' | 'Early Pattern';
  sampleLabel: string;
  headline: string;
  nextMove: string;
  leverageScore: number;
  subjectKey: string;
  action: PlaybookAction;
}

export interface LiveForecastAlert {
  id: string;
  severity: 'watch' | 'caution';
  headline: string;
  detail: string;
  concreteAction: string;
  sampleLabel: string;
  confidence: 'Clear Signal' | 'Early Pattern';
  action: PlaybookAction;
}

export interface WeekdayRhythmBucket {
  dayIndex: number; // JS getDay(): 0=Sun, 1=Mon..6=Sat
  shortLabel: string; // Mon, Tue, ..., Sun
  fullLabel: string; // Monday, Tuesday, ...
  n: number;
  overall: number | null;
  physical: number | null;
  mental: number | null;
  spiritual: number | null;
}

export interface DayOfWeekRhythmResult {
  /** Ordered Monday (1) -> Sunday (0) for natural weekly rhythm scanning */
  days: WeekdayRhythmBucket[];
  overallMeans: Record<TargetMetric, number | null>;
  qualifyingWeekdayCount: number;
  hasMeaningfulSpread: boolean;
  peakDay: WeekdayRhythmBucket | null;
  dipDay: WeekdayRhythmBucket | null;
  spread: number;
}

export interface HabitSynergyFinding {
  id: string;
  habitAId: string;
  habitALabel: string;
  habitAPillar: Pillar;
  habitBId: string;
  habitBLabel: string;
  habitBPillar: Pillar;
  comboDelta: number;
  singleMaxDelta: number;
  synergyBonus: number;
  meanBoth: number;
  meanNeither: number;
  nBoth: number;
  nNeither: number;
  signalTier: SignalTier;
  summary: string;
}

export interface ActionPlaybookResult {
  calibrated: boolean;
  loggedDays: number;
  requiredDays: number;
  day14Unlocked: boolean;
  liveForecast: LiveForecastAlert | null;
  dayOfWeekRhythm: DayOfWeekRhythmResult;
  synergies: HabitSynergyFinding[];
  trackerThresholds: OptimalThresholdResult[];
  cards: PlaybookActionCard[];
}

const ALL_PILLARS: readonly Pillar[] = ['physical', 'mental', 'spiritual'];

const WEEKDAY_DISPLAY_ORDER: ReadonlyArray<{
  dayIndex: number;
  shortLabel: string;
  fullLabel: string;
}> = [
  { dayIndex: 1, shortLabel: 'Mon', fullLabel: 'Monday' },
  { dayIndex: 2, shortLabel: 'Tue', fullLabel: 'Tuesday' },
  { dayIndex: 3, shortLabel: 'Wed', fullLabel: 'Wednesday' },
  { dayIndex: 4, shortLabel: 'Thu', fullLabel: 'Thursday' },
  { dayIndex: 5, shortLabel: 'Fri', fullLabel: 'Friday' },
  { dayIndex: 6, shortLabel: 'Sat', fullLabel: 'Saturday' },
  { dayIndex: 0, shortLabel: 'Sun', fullLabel: 'Sunday' },
];

function finiteRound(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function pillarDisplayName(pillar: TargetMetric): string {
  if (pillar === 'overall') return 'Overall vitality';
  return pillar.charAt(0).toUpperCase() + pillar.slice(1);
}

function isSleepOrPhoneRelated(text: string): boolean {
  return /(sleep|rest|late\s*night|wind.?down|phone|screen|scroll|bedtime|drift)/i.test(text);
}

function formatConfidence(tier: SignalTier): 'Clear Signal' | 'Early Pattern' {
  return tier === 'clear_signal' ? 'Clear Signal' : 'Early Pattern';
}

// ---------------------------------------------------------------------------
// DETECTOR A — Live Tomorrow/Today Early-Warning Forecast
// ---------------------------------------------------------------------------

export function computeLiveForecast(
  logsByDate: Map<string, DailyLog>,
  habits: readonly Habit[],
  anchorDate: string,
  precomputedLags?: {
    habitLags: HabitLagFinding[];
    pillarLags: PillarLagFinding[];
  }
): LiveForecastAlert | null {
  const yesterdayKey = addCalendarDays(anchorDate, -1);
  const twoDaysAgoKey = addCalendarDays(anchorDate, -2);
  const yesterdayLog = logsByDate.get(yesterdayKey);
  const twoDaysAgoLog = logsByDate.get(twoDaysAgoKey);

  const lags = precomputedLags ?? computeNextDayLagSignals(logsByDate, habits);

  // 1. Check verified Lag +1 habit findings against yesterday's actual log
  if (yesterdayLog && hasAnyPillarLogged(yesterdayLog)) {
    const activeHabitIds = new Set(habits.filter((h) => h.active).map((h) => h.id));
    const qualifyingHabitLags = lags.habitLags.filter(
      (f) =>
        activeHabitIds.has(f.habitId) &&
        f.delta >= 0.45 &&
        (f.signalTier === 'clear_signal' || (f.signalTier === 'early_pattern' && f.delta >= 0.6))
    );

    for (const finding of qualifyingHabitLags) {
      const doneYesterday = yesterdayLog.completedHabitIds.includes(finding.habitId);
      if (!doneYesterday) {
        const dropVal = finiteRound(finding.delta, 1);
        const targetLabel = pillarDisplayName(finding.targetPillar);
        const sleepRelated = isSleepOrPhoneRelated(finding.habitLabel);
        return {
          id: `forecast-lag-${finding.habitId}-${finding.targetPillar}`,
          severity: finding.signalTier === 'clear_signal' ? 'caution' : 'watch',
          headline: `Heads-up for today: ${finding.habitLabel} was skipped yesterday.`,
          detail: `Historically, skipping it drops your ${targetLabel} score by -${dropVal.toFixed(1)} pts today (${finding.pairs} pairs).`,
          concreteAction: sleepRelated
            ? "Lower today's bar early—pick one small Spark win and protect tonight's wind-down."
            : `Keep today light—lock in ${finding.habitLabel} early so tomorrow rebounds cleanly.`,
          sampleLabel: `${finding.pairs} pairs`,
          confidence: formatConfidence(finding.signalTier),
          action: sleepRelated
            ? {
                type: 'open_sleep_settings',
                label: 'Tune Wind-Down Cutoff',
              }
            : {
                type: 'add_spark',
                label: 'Pick a 2-Min Spark',
                sparkLabel: `Light recovery step for ${finding.habitLabel}`,
                pillar: finding.targetPillar,
              },
        };
      }
    }

    // 2. Check strong Lag +1 pillar-to-pillar carryover when yesterday's source pillar dipped <= 2
    const qualifyingPillarLags = lags.pillarLags.filter(
      (f) =>
        f.r >= 0.35 &&
        (f.signalTier === 'clear_signal' || (f.signalTier === 'early_pattern' && f.r >= 0.42))
    );
    for (const pl of qualifyingPillarLags) {
      const srcVal = yesterdayLog[pl.sourcePillar];
      if (isValidPillarScore(srcVal) && srcVal <= 2) {
        const srcName = pillarDisplayName(pl.sourcePillar);
        const tgtName = pillarDisplayName(pl.targetPillar);
        return {
          id: `forecast-plag-${pl.sourcePillar}-${pl.targetPillar}`,
          severity: 'watch',
          headline: `Carryover watch: ${srcName} ran low yesterday (${srcVal}/5).`,
          detail: `Your ${srcName} score carries into next-day ${tgtName} (r=+${pl.r.toFixed(2)} across ${pl.pairs} pairs).`,
          concreteAction:
            pl.sourcePillar === 'physical'
              ? 'Trim non-essentials today, hydrate early, and guard tonight’s sleep window.'
              : `Give ${tgtName} extra buffer today and stick to one small, doable win.`,
          sampleLabel: `${pl.pairs} pairs`,
          confidence: formatConfidence(pl.signalTier),
          action:
            pl.sourcePillar === 'physical'
              ? { type: 'open_sleep_settings', label: 'Guard Tonight’s Sleep' }
              : {
                  type: 'add_spark',
                  label: 'Open Compass Sparks',
                  sparkLabel: `Gentle reset for ${tgtName}`,
                  pillar: pl.targetPillar,
                },
        };
      }
    }
  }

  // 3. Check 2-day momentum dip (e.g., Physical or Mental <= 2.5 two consecutive days)
  if (yesterdayLog && twoDaysAgoLog) {
    for (const pillar of ALL_PILLARS) {
      const v1 = yesterdayLog[pillar];
      const v2 = twoDaysAgoLog[pillar];
      if (isValidPillarScore(v1) && isValidPillarScore(v2) && v1 <= 2.5 && v2 <= 2.5) {
        const avg2 = finiteRound((v1 + v2) / 2, 1);
        const pName = pillarDisplayName(pillar);
        return {
          id: `forecast-dip-2d-${pillar}`,
          severity: 'caution',
          headline: `2-day ${pName} dip detected (avg ${avg2.toFixed(1)}/5).`,
          detail: `${pName} has stayed at ${v2} and ${v1} across the last two calendar days.`,
          concreteAction:
            pillar === 'physical'
              ? 'Treat today as a recovery day—protect tonight’s sleep cutoff and skip perfection.'
              : `Keep today’s scope small: finish one 2-minute Spark and pause before adding new tasks.`,
          sampleLabel: '2-day trend',
          confidence: 'Early Pattern',
          action:
            pillar === 'physical'
              ? { type: 'open_sleep_settings', label: 'Adjust Sleep Cutoff' }
              : {
                  type: 'add_spark',
                  label: 'Add a 2-Min Spark',
                  sparkLabel: `2-min reset for ${pName}`,
                  pillar,
                },
        };
      }
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// DETECTOR B — Day-of-Week Rhythm Analyzer
// ---------------------------------------------------------------------------

export function getWeekdayPeakDip(
  rhythm: DayOfWeekRhythmResult,
  metric: TargetMetric
): {
  qualifyingCount: number;
  hasMeaningfulSpread: boolean;
  peakDay: WeekdayRhythmBucket | null;
  dipDay: WeekdayRhythmBucket | null;
  spread: number;
} {
  const qualifying = rhythm.days.filter((d) => d.n >= 2 && d[metric] !== null);
  if (qualifying.length < 5) {
    return {
      qualifyingCount: qualifying.length,
      hasMeaningfulSpread: false,
      peakDay: null,
      dipDay: null,
      spread: 0,
    };
  }

  const sorted = [...qualifying].sort(
    (a, b) => (b[metric] as number) - (a[metric] as number)
  );
  const peakDay = sorted[0];
  const dipDay = sorted[sorted.length - 1];
  const spread = finiteRound((peakDay[metric] as number) - (dipDay[metric] as number), 2);
  const hasMeaningfulSpread = spread >= 0.5;

  return {
    qualifyingCount: qualifying.length,
    hasMeaningfulSpread,
    peakDay: hasMeaningfulSpread ? peakDay : null,
    dipDay: hasMeaningfulSpread ? dipDay : null,
    spread,
  };
}

export function computeDayOfWeekRhythm(allLogs: readonly DailyLog[]): DayOfWeekRhythmResult {
  const buckets = new Map<
    number,
    {
      overall: number[];
      physical: number[];
      mental: number[];
      spiritual: number[];
      days: number;
    }
  >();

  for (let d = 0; d < 7; d += 1) {
    buckets.set(d, { overall: [], physical: [], mental: [], spiritual: [], days: 0 });
  }

  const allOverall: number[] = [];
  const allPhysical: number[] = [];
  const allMental: number[] = [];
  const allSpiritual: number[] = [];

  for (const log of allLogs) {
    if (!hasAnyPillarLogged(log)) continue;

    let dow: number;
    try {
      dow = parseLocalDateKey(log.date).getDay();
    } catch {
      continue;
    }
    const b = buckets.get(dow);
    if (!b) continue;

    b.days += 1;
    const ov = getLogMetricScore(log, 'overall');
    if (ov !== null) {
      b.overall.push(ov);
      allOverall.push(ov);
    }
    if (isValidPillarScore(log.physical)) {
      b.physical.push(log.physical);
      allPhysical.push(log.physical);
    }
    if (isValidPillarScore(log.mental)) {
      b.mental.push(log.mental);
      allMental.push(log.mental);
    }
    if (isValidPillarScore(log.spiritual)) {
      b.spiritual.push(log.spiritual);
      allSpiritual.push(log.spiritual);
    }
  }

  const days: WeekdayRhythmBucket[] = WEEKDAY_DISPLAY_ORDER.map((meta) => {
    const b = buckets.get(meta.dayIndex)!;
    return {
      dayIndex: meta.dayIndex,
      shortLabel: meta.shortLabel,
      fullLabel: meta.fullLabel,
      n: b.days,
      overall: b.overall.length > 0 ? finiteRound(mean(b.overall), 2) : null,
      physical: b.physical.length > 0 ? finiteRound(mean(b.physical), 2) : null,
      mental: b.mental.length > 0 ? finiteRound(mean(b.mental), 2) : null,
      spiritual: b.spiritual.length > 0 ? finiteRound(mean(b.spiritual), 2) : null,
    };
  });

  const overallMeans: Record<TargetMetric, number | null> = {
    overall: allOverall.length > 0 ? finiteRound(mean(allOverall), 2) : null,
    physical: allPhysical.length > 0 ? finiteRound(mean(allPhysical), 2) : null,
    mental: allMental.length > 0 ? finiteRound(mean(allMental), 2) : null,
    spiritual: allSpiritual.length > 0 ? finiteRound(mean(allSpiritual), 2) : null,
  };

  const baseResult: DayOfWeekRhythmResult = {
    days,
    overallMeans,
    qualifyingWeekdayCount: 0,
    hasMeaningfulSpread: false,
    peakDay: null,
    dipDay: null,
    spread: 0,
  };

  const overallSpread = getWeekdayPeakDip(baseResult, 'overall');

  return {
    ...baseResult,
    qualifyingWeekdayCount: overallSpread.qualifyingCount,
    hasMeaningfulSpread: overallSpread.hasMeaningfulSpread,
    peakDay: overallSpread.peakDay,
    dipDay: overallSpread.dipDay,
    spread: overallSpread.spread,
  };
}

// ---------------------------------------------------------------------------
// DETECTOR C — Habit Synergy / Combo Finder
// ---------------------------------------------------------------------------

export function computeHabitSynergies(
  allLogs: readonly DailyLog[],
  habits: readonly Habit[]
): HabitSynergyFinding[] {
  const activeHabits = habits.filter((h) => h.active);
  if (activeHabits.length < 2) return [];

  const hasDemoLogs = allLogs.some((l) => l.isDemo === true);
  const scoredLogs = allLogs
    .map((log) => ({ log, score: getLogMetricScore(log, 'overall') }))
    .filter((item): item is { log: DailyLog; score: number } => item.score !== null);

  if (scoredLogs.length < 6) return [];

  // Precompute single-habit overall deltas so we only surface true compounding synergies
  const singleDeltaByHabit = new Map<string, number>();
  const createdByHabit = new Map<string, string>();
  for (const h of activeHabits) {
    const createdDate = getLocalDateKey(new Date(h.createdAt));
    createdByHabit.set(h.id, createdDate);
    const done: number[] = [];
    const skipped: number[] = [];
    for (const { log, score } of scoredLogs) {
      if (log.completedHabitIds.includes(h.id)) {
        done.push(score);
      } else if (hasDemoLogs || log.isDemo || compareDateKeys(log.date, createdDate) >= 0) {
        skipped.push(score);
      }
    }
    const res = welchTwoSampleTest(done, skipped);
    singleDeltaByHabit.set(h.id, res.status === 'ok' ? res.delta : 0);
  }

  const synergies: HabitSynergyFinding[] = [];

  for (let i = 0; i < activeHabits.length; i += 1) {
    for (let j = i + 1; j < activeHabits.length; j += 1) {
      const h1 = activeHabits[i];
      const h2 = activeHabits[j];
      const c1 = createdByHabit.get(h1.id)!;
      const c2 = createdByHabit.get(h2.id)!;
      const bothScores: number[] = [];
      const neitherScores: number[] = [];

      for (const { log, score } of scoredLogs) {
        const d1 = log.completedHabitIds.includes(h1.id);
        const d2 = log.completedHabitIds.includes(h2.id);
        if (d1 && d2) {
          bothScores.push(score);
        } else if (!d1 && !d2) {
          const validAge =
            hasDemoLogs ||
            log.isDemo ||
            (compareDateKeys(log.date, c1) >= 0 && compareDateKeys(log.date, c2) >= 0);
          if (validAge) {
            neitherScores.push(score);
          }
        }
      }

      if (bothScores.length < 3 || neitherScores.length < 3) continue;

      const welch = welchTwoSampleTest(bothScores, neitherScores);
      if (welch.status !== 'ok' || welch.signalTier === 'noise_or_flat') continue;

      const singleMax = Math.max(
        singleDeltaByHabit.get(h1.id) ?? 0,
        singleDeltaByHabit.get(h2.id) ?? 0
      );
      const synergyBonus = finiteRound(welch.delta - singleMax, 2);

      if (welch.delta > singleMax + 0.25 && welch.delta >= 0.5) {
        synergies.push({
          id: `synergy-${h1.id}-${h2.id}`,
          habitAId: h1.id,
          habitALabel: h1.label,
          habitAPillar: h1.pillar,
          habitBId: h2.id,
          habitBLabel: h2.label,
          habitBPillar: h2.pillar,
          comboDelta: welch.delta,
          singleMaxDelta: finiteRound(singleMax, 2),
          synergyBonus,
          meanBoth: welch.meanA,
          meanNeither: welch.meanB,
          nBoth: welch.nA,
          nNeither: welch.nB,
          signalTier: welch.signalTier,
          summary: `${h1.label} + ${h2.label} together lift your day +${welch.delta.toFixed(2)} pts — stronger than either alone.`,
        });
      }
    }
  }

  synergies.sort((a, b) => {
    if (b.comboDelta !== a.comboDelta) return b.comboDelta - a.comboDelta;
    return b.synergyBonus - a.synergyBonus;
  });

  return synergies.slice(0, 2);
}

// ---------------------------------------------------------------------------
// DETECTOR D — Ranked Action Playbook
// ---------------------------------------------------------------------------

export interface BuildActionPlaybookInput {
  todayKey: string;
  allLogs: readonly DailyLog[];
  logsByDate: Map<string, DailyLog>;
  journalsByDate: Map<string, JournalEntry>;
  habits: readonly Habit[];
  minedSignals?: TextMiningResult;
}

export function buildActionPlaybook(input: BuildActionPlaybookInput): ActionPlaybookResult {
  const { todayKey, allLogs, logsByDate, journalsByDate, habits } = input;
  const loggedDays = allLogs.filter(hasAnyPillarLogged).length;
  const dayOfWeekRhythm = computeDayOfWeekRhythm(allLogs);

  // Honest Cold-Start Guard: strictly require 7 logged days before generating playbook moves
  if (loggedDays < 7) {
    return {
      calibrated: false,
      loggedDays,
      requiredDays: 7,
      day14Unlocked: false,
      liveForecast: null,
      dayOfWeekRhythm,
      synergies: [],
      trackerThresholds: [],
      cards: [],
    };
  }

  const lagSignals = computeNextDayLagSignals(logsByDate, habits);
  const liveForecast = computeLiveForecast(logsByDate, habits, todayKey, lagSignals);
  const synergies = computeHabitSynergies(allLogs, habits);
  const trackerThresholds = computeAllTrackerThresholds(allLogs, habits);
  const mined = input.minedSignals ?? mineJournalAndContextSignals(allLogs, journalsByDate);
  const roiMatrix = computeFullHabitROIMatrix(allLogs, habits);
  const withinDayShifts: WithinDayShiftInsights = computeWithinDayShiftInsights(
    allLogs,
    habits,
    Array.from(journalsByDate.values())
  );

  // Compute 7-day compliance rate per habit for room_to_improve weighting
  const last7Dates = getLastNCalendarDays(todayKey, 7);
  let logged7d = 0;
  const done7dMap = new Map<string, number>();
  for (const d of last7Dates) {
    const l = logsByDate.get(d);
    if (!l || !hasAnyPillarLogged(l)) continue;
    logged7d += 1;
    for (const hid of l.completedHabitIds) {
      done7dMap.set(hid, (done7dMap.get(hid) ?? 0) + 1);
    }
  }

  const roomToImproveForHabit = (habitId: string): { room: number; ratePct: number; done7d: number } => {
    const denom = Math.max(1, logged7d);
    const done7d = done7dMap.get(habitId) ?? 0;
    const rate = Math.min(1, done7d / denom);
    // Keep at least 0.25 headroom even for strong habits so top anchors stay discoverable
    const room = Math.max(0.25, 1.15 - rate);
    return { room, ratePct: Math.round(rate * 100), done7d };
  };

  const tierMultiplier = (tier: SignalTier): number =>
    tier === 'clear_signal' ? 1.35 : tier === 'early_pattern' ? 1.0 : 0.4;

  const candidates: PlaybookActionCard[] = [];

  // 1. Lag Risk Candidate (highest-leverage Lag +1 habit driver)
  const topLag = lagSignals.habitLags.find(
    (f) => f.delta >= 0.4 && f.signalTier !== 'noise_or_flat'
  );
  if (topLag) {
    const { room, ratePct } = roomToImproveForHabit(topLag.habitId);
    const sleepRelated = isSleepOrPhoneRelated(topLag.habitLabel);
    const targetName = pillarDisplayName(topLag.targetPillar);
    const leverageScore = finiteRound(topLag.delta * room * tierMultiplier(topLag.signalTier) * 1.2, 3);
    candidates.push({
      id: `playbook-lag-${topLag.habitId}`,
      category: 'Lag Risk',
      confidence: formatConfidence(topLag.signalTier),
      sampleLabel: `${topLag.pairs} pairs`,
      headline: `Skipping ${topLag.habitLabel} costs you -${topLag.delta.toFixed(1)} ${targetName} pts the very next day.`,
      nextMove: sleepRelated
        ? `Protect tonight's wind-down cutoff (${ratePct}% hit rate this week) before tomorrow starts on the back foot.`
        : `Anchor ${topLag.habitLabel} earlier in your evening routine so tomorrow's ${targetName} stays steady.`,
      leverageScore,
      subjectKey: `habit:${topLag.habitId}`,
      action: sleepRelated
        ? {
            type: 'open_sleep_settings',
            label: 'Set Sleep Cutoff',
          }
        : {
            type: 'launch_trial',
            label: 'Test in 14d Trial',
            prefill: {
              title: `${topLag.habitLabel} Consistency`,
              hypothesis: `Keeping ${topLag.habitLabel} consistent lifts next-day ${targetName} by ~+${topLag.delta.toFixed(1)} pts.`,
              targetPillar: topLag.targetPillar,
              durationDays: 14,
              template: 'ab_switchback',
            },
          },
    });
  }

  // 2. High-ROI Lever Candidate (best same-day habit lift × room to improve)
  const positiveRois = roiMatrix
    .filter((r) => r.delta >= 0.35 && r.signalTier !== 'noise_or_flat')
    .map((r) => {
      const { room, ratePct, done7d } = roomToImproveForHabit(r.habitId);
      const score = r.delta * room * tierMultiplier(r.signalTier);
      return { r, room, ratePct, done7d, score };
    })
    .sort((a, b) => b.score - a.score);

  // Pick best ROI habit (and keep a runner-up in case topLag uses the #1 habit)
  const seenRoiHabits = new Set<string>();
  const topRoiPicks: Array<{ r: HabitROIRecord; ratePct: number; score: number }> = [];
  for (const item of positiveRois) {
    if (seenRoiHabits.has(item.r.habitId)) continue;
    seenRoiHabits.add(item.r.habitId);
    topRoiPicks.push({ r: item.r, ratePct: item.ratePct, score: item.score });
    if (topRoiPicks.length >= 2) break;
  }

  for (const pick of topRoiPicks) {
    const targetName = pillarDisplayName(pick.r.targetPillar);
    const targetPillar: Pillar =
      pick.r.targetPillar === 'overall' ? pick.r.pillar : pick.r.targetPillar;
    candidates.push({
      id: `playbook-roi-${pick.r.habitId}`,
      category: 'High-ROI Lever',
      confidence: formatConfidence(pick.r.signalTier),
      sampleLabel: `${pick.r.nDone}d vs ${pick.r.nSkipped}d`,
      headline: `${pick.r.habitLabel} lifts ${targetName} by +${pick.r.delta.toFixed(2)} pts on days you follow through.`,
      nextMove:
        pick.ratePct < 70
          ? `You hit it ${pick.ratePct}% of days this week—test a lighter version for 14 days to lock in the gain.`
          : `It is already a strong anchor (${pick.ratePct}% this week)—run a quick A/B trial if you want to verify causality.`,
      leverageScore: finiteRound(pick.score, 3),
      subjectKey: `habit:${pick.r.habitId}`,
      action: {
        type: 'launch_trial',
        label: 'Run 14d A/B Trial',
        prefill: {
          title: `${pick.r.habitLabel} Check`,
          hypothesis: `Doing ${pick.r.habitLabel} on B-days lifts ${targetName} compared to baseline A-days.`,
          targetPillar,
          durationDays: 14,
          template: 'ab_switchback',
        },
      },
    });
  }

  // 3. Habit Synergy Candidate
  const topSynergy = synergies[0];
  if (topSynergy) {
    const rA = roomToImproveForHabit(topSynergy.habitAId).room;
    const rB = roomToImproveForHabit(topSynergy.habitBId).room;
    const comboRoom = Math.max(rA, rB);
    candidates.push({
      id: `playbook-synergy-${topSynergy.habitAId}-${topSynergy.habitBId}`,
      category: 'Synergy',
      confidence: formatConfidence(topSynergy.signalTier),
      sampleLabel: `${topSynergy.nBoth}d both vs ${topSynergy.nNeither}d none`,
      headline: topSynergy.summary,
      nextMove: `Pair ${topSynergy.habitALabel} right alongside ${topSynergy.habitBLabel} as one bundled routine instead of two separate decisions.`,
      leverageScore: finiteRound(
        topSynergy.comboDelta * comboRoom * tierMultiplier(topSynergy.signalTier) * 0.95,
        3
      ),
      subjectKey: `synergy:${topSynergy.habitAId}:${topSynergy.habitBId}`,
      action: {
        type: 'launch_trial',
        label: 'Test Combo Trial',
        prefill: {
          title: `${topSynergy.habitALabel} + ${topSynergy.habitBLabel}`,
          hypothesis: `Stacking ${topSynergy.habitALabel} and ${topSynergy.habitBLabel} compounds overall vitality above either alone.`,
          targetPillar: topSynergy.habitAPillar,
          durationDays: 14,
          template: 'ab_switchback',
          leverALabel: topSynergy.habitALabel,
          leverBLabel: topSynergy.habitBLabel,
        },
      },
    });
  }

  // 4. Day-of-Week Dip Candidate
  if (dayOfWeekRhythm.hasMeaningfulSpread && dayOfWeekRhythm.dipDay && dayOfWeekRhythm.peakDay) {
    const dip = dayOfWeekRhythm.dipDay;
    const peak = dayOfWeekRhythm.peakDay;
    const dipMean = dip.overall ?? 0;
    const peakMean = peak.overall ?? 0;
    const quietestPillarOnDip: Pillar = (['physical', 'mental', 'spiritual'] as const).reduce(
      (best, p) => {
        const curVal = dip[p] ?? 5;
        const bestVal = dip[best] ?? 5;
        return curVal < bestVal ? p : best;
      },
      'mental' as Pillar
    );

    candidates.push({
      id: `playbook-weekly-dip-${dip.dayIndex}`,
      category: 'Weekly Dip',
      confidence: dip.n >= 4 && dayOfWeekRhythm.spread >= 0.75 ? 'Clear Signal' : 'Early Pattern',
      sampleLabel: `n=${dip.n} ${dip.shortLabel}s`,
      headline: `${dip.fullLabel}s are your quietest day (${dipMean.toFixed(1)} avg vs ${peak.shortLabel} ${peakMean.toFixed(1)}).`,
      nextMove: `Pre-plan a lighter ${dip.fullLabel} schedule and queue one effortless 2-minute Spark before midday.`,
      leverageScore: finiteRound(dayOfWeekRhythm.spread * 1.1, 3),
      subjectKey: `weekday:${dip.dayIndex}`,
      action: {
        type: 'add_spark',
        label: `Add ${dip.shortLabel} Spark`,
        sparkLabel: `${dip.fullLabel} 2-min reset Spark`,
        pillar: quietestPillarOnDip,
      },
    });
  }

  // 5. Journal Drainer Candidate
  const topDrainer = mined.drainers[0];
  if (topDrainer && topDrainer.delta <= -0.35) {
    candidates.push({
      id: `playbook-drainer-${topDrainer.token}`,
      category: 'Journal Drainer',
      confidence: formatConfidence(topDrainer.signalTier),
      sampleLabel: `${topDrainer.nPresent}d logged`,
      headline: `"${topDrainer.label}" shows up on days that average ${topDrainer.delta.toFixed(2)} pts lower.`,
      nextMove: isSleepOrPhoneRelated(topDrainer.label)
        ? `Audit the exact journal days below, then tighten your evening phone-off cutoff to break the repeat loop.`
        : `Review the exact journal notes below to spot the earliest trigger before it snowballs.`,
      leverageScore: finiteRound(
        Math.abs(topDrainer.delta) * tierMultiplier(topDrainer.signalTier) * 0.9,
        3
      ),
      subjectKey: `signal:${topDrainer.token}`,
      action: {
        type: 'inspect_evidence',
        label: 'Inspect Journal Days',
        signalToken: topDrainer.token,
      },
    });
  }

  // 6. Within-Day Shift Candidates (only when >= 4 paired AM/PM days exist)
  if (withinDayShifts.unlocked) {
    // 6a. Rough-Morning Rescue Finder
    const topRescue = withinDayShifts.roughMorningRescues[0];
    if (topRescue) {
      const rescueConfidence: 'Clear Signal' | 'Early Pattern' =
        topRescue.nRoughPresent >= 4 && topRescue.meanRescueShift >= 1.0
          ? 'Clear Signal'
          : 'Early Pattern';
      const rescueAction: PlaybookAction =
        topRescue.kind === 'habit' && topRescue.pillar
          ? {
              type: 'launch_trial',
              label: 'Test Rescue Habit',
              prefill: {
                title: `${topRescue.label} Rescue`,
                hypothesis: `Using ${topRescue.label} on rough mornings lifts PM scores by +${topRescue.meanRescueShift.toFixed(1)} pts.`,
                targetPillar: topRescue.pillar,
                durationDays: 14,
                template: 'ab_switchback',
              },
            }
          : {
              type: 'inspect_evidence',
              label: 'Inspect Rescue Days',
              signalToken: topRescue.signalToken ?? topRescue.label.toLowerCase(),
            };

      candidates.push({
        id: `playbook-rescue-${topRescue.id}`,
        category: 'Day Rescue',
        confidence: rescueConfidence,
        sampleLabel: `${topRescue.nRoughPresent} rough AMs`,
        headline: topRescue.summary,
        nextMove:
          topRescue.kind === 'habit'
            ? `Next time morning check-in starts at 2 or below, reach for ${topRescue.label} early to turn the day around.`
            : `Keep "${topRescue.label}" in your back pocket whenever a morning starts low.`,
        leverageScore: finiteRound(
          topRescue.meanRescueShift * (rescueConfidence === 'Clear Signal' ? 1.25 : 0.95),
          3
        ),
        subjectKey:
          topRescue.kind === 'habit' && topRescue.habitId
            ? `rescue:${topRescue.habitId}`
            : `rescue-tag:${topRescue.signalToken ?? topRescue.id}`,
        action: rescueAction,
      });
    }

    // 6b. Top Habit Trajectory Lift (PM - AM shift)
    const topTrajectory = withinDayShifts.habitTrajectoryLifters[0];
    if (topTrajectory && topTrajectory.signalTier !== 'noise_or_flat') {
      const { room } = roomToImproveForHabit(topTrajectory.habitId);
      candidates.push({
        id: `playbook-trajectory-${topTrajectory.habitId}`,
        category: 'Trajectory',
        confidence: formatConfidence(topTrajectory.signalTier),
        sampleLabel: `${topTrajectory.nDone}d vs ${topTrajectory.nSkipped}d paired`,
        headline: `${topTrajectory.habitLabel} shifts your day ▲ +${topTrajectory.deltaShift.toFixed(1)} pts from morning to evening.`,
        nextMove: `Days with ${topTrajectory.habitLabel} average ${topTrajectory.meanShiftDone >= 0 ? '+' : ''}${topTrajectory.meanShiftDone.toFixed(1)} AM→PM vs ${topTrajectory.meanShiftSkipped >= 0 ? '+' : ''}${topTrajectory.meanShiftSkipped.toFixed(1)} when skipped.`,
        leverageScore: finiteRound(
          topTrajectory.deltaShift * room * tierMultiplier(topTrajectory.signalTier) * 1.05,
          3
        ),
        subjectKey: `trajectory:${topTrajectory.habitId}`,
        action: {
          type: 'launch_trial',
          label: 'Run 14d Shift Trial',
          prefill: {
            title: `${topTrajectory.habitLabel} Shift`,
            hypothesis: `Doing ${topTrajectory.habitLabel} improves within-day AM→PM trajectory by ~+${topTrajectory.deltaShift.toFixed(1)} pts.`,
            targetPillar: topTrajectory.pillar,
            durationDays: 14,
            template: 'ab_switchback',
          },
        },
      });
    }

    // 6c. Pure Sleep-to-Morning Baseline (Lag +1 AM)
    const topMorning = withinDayShifts.sleepToMorningBaselines.find(
      (b) => b.signalTier !== 'noise_or_flat'
    );
    if (topMorning) {
      const sleepRelated = isSleepOrPhoneRelated(topMorning.label);
      const morningAction: PlaybookAction = sleepRelated
        ? {
            type: 'open_sleep_settings',
            label: 'Adjust Sleep Cutoff',
          }
        : topMorning.kind === 'habit'
          ? {
              type: 'launch_trial',
              label: 'Test Morning Lift',
              prefill: {
                title: `${topMorning.label} → AM`,
                hypothesis: `${topMorning.label} changes next-day morning ${topMorning.targetPillar} baseline.`,
                targetPillar: topMorning.targetPillar,
                durationDays: 14,
                template: 'ab_switchback',
              },
            }
          : {
              type: 'inspect_evidence',
              label: 'Inspect Morning Days',
              signalToken: topMorning.signalToken ?? topMorning.label.toLowerCase(),
            };

      candidates.push({
        id: `playbook-morning-${topMorning.id}`,
        category: 'Morning Recovery',
        confidence: formatConfidence(topMorning.signalTier),
        sampleLabel: `${topMorning.pairs} AM pairs`,
        headline: topMorning.summary,
        nextMove: sleepRelated
          ? 'Guard tonight’s wind-down window—your morning baseline captures recovery cleanly before daytime noise kicks in.'
          : `Track "${topMorning.label}" alongside morning check-ins to protect tomorrow’s baseline.`,
        leverageScore: finiteRound(
          Math.abs(topMorning.delta) * tierMultiplier(topMorning.signalTier) * 1.05,
          3
        ),
        subjectKey: `morning:${topMorning.habitId ?? topMorning.signalToken ?? topMorning.id}`,
        action: morningAction,
      });
    }
  }

  // 7. Automatic Threshold Discovery Candidates (for Number & Time trackers)
  const topThreshold = trackerThresholds[0];
  if (topThreshold) {
    const targetPillar: Pillar =
      topThreshold.targetMetric === 'overall'
        ? topThreshold.trackerPillar
        : topThreshold.targetMetric;
    const sleepRelated = isSleepOrPhoneRelated(topThreshold.trackerLabel);
    const dirLabel =
      topThreshold.inputType === 'time'
        ? topThreshold.betterSide === 'below'
          ? `before ${topThreshold.thresholdLabel}`
          : `at/after ${topThreshold.thresholdLabel}`
        : topThreshold.betterSide === 'above'
          ? `at least ${topThreshold.thresholdLabel}`
          : `under ${topThreshold.thresholdLabel}`;

    candidates.push({
      id: `playbook-threshold-${topThreshold.trackerId}`,
      category: 'Threshold',
      confidence: formatConfidence(topThreshold.signalTier),
      sampleLabel: `n=${topThreshold.nAbove} vs ${topThreshold.nBelow}`,
      headline: topThreshold.summary,
      nextMove: `Aim to keep ${topThreshold.trackerLabel} ${dirLabel} for two weeks to verify this tipping point.`,
      leverageScore: finiteRound(
        topThreshold.delta * tierMultiplier(topThreshold.signalTier) * 1.18,
        3
      ),
      subjectKey: `threshold:${topThreshold.trackerId}`,
      action: sleepRelated
        ? {
            type: 'open_sleep_settings',
            label: 'Tune Wind-Down Cutoff',
          }
        : {
            type: 'launch_trial',
            label: 'Test Cutoff Trial',
            prefill: {
              title: `${topThreshold.trackerLabel} ${topThreshold.thresholdLabel}`,
              hypothesis: `Keeping ${topThreshold.trackerLabel} ${dirLabel} lifts ${pillarDisplayName(topThreshold.targetMetric)} by ~+${topThreshold.delta.toFixed(1)} pts.`,
              targetPillar,
              durationDays: 14,
              template: 'ab_switchback',
            },
          },
    });
  }

  // Sort by practical leverage descending, deduplicate by subjectKey, and take up to 4 cards
  candidates.sort((a, b) => b.leverageScore - a.leverageScore);

  const deduped: PlaybookActionCard[] = [];
  const usedSubjects = new Set<string>();
  const usedCategories = new Set<PlaybookCategory>();

  // First pass: prefer distinct categories & distinct subjects for a balanced, high-clarity playbook
  for (const card of candidates) {
    if (deduped.length >= 4) break;
    if (usedSubjects.has(card.subjectKey)) continue;
    if (usedCategories.has(card.category)) continue;
    deduped.push(card);
    usedSubjects.add(card.subjectKey);
    usedCategories.add(card.category);
  }

  // Second pass: fill remaining slots (up to 4) if fewer than 4 distinct categories qualified
  for (const card of candidates) {
    if (deduped.length >= 4) break;
    if (usedSubjects.has(card.subjectKey)) continue;
    deduped.push(card);
    usedSubjects.add(card.subjectKey);
  }

  return {
    calibrated: true,
    loggedDays,
    requiredDays: 7,
    day14Unlocked: loggedDays >= 14,
    liveForecast,
    dayOfWeekRhythm,
    synergies,
    trackerThresholds,
    cards: deduped,
  };
}
