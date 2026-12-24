import type { DailyLog, Habit, MonthlyGoal, Pillar } from '../types/models';
import { getLastNCalendarDays, getLocalMonthKey } from '../utils/dates';
import { hasAnyPillarLogged, isValidPillarScore } from './vitality';

export type TriageState = 'cant_start' | 'drained' | 'restless' | 'overwhelmed';

export type DiagnosisKind =
  | 'insufficient_data'
  | 'battery_drain'
  | 'cognitive_friction'
  | 'ungrounded'
  | 'starting_inertia'
  | 'mild_drift';

export interface TriageDiagnosis {
  hasEnoughData: boolean;
  kind: DiagnosisKind;
  label: string;
  headline: string;
  loggedDays: number;
  physicalAvg: number | null;
  mentalAvg: number | null;
  spiritualAvg: number | null;
  missedHabitsByPillar: Record<Pillar, number>;
  frictionTagCount: number;
  recurringTags: string[];
  evidence: string[];
}

export type HelperCardKind = 'spark' | 'steady' | 'reset';

export interface HelperCard {
  id: string;
  kind: HelperCardKind;
  badgeLabel: string; // e.g., "SPARK · 2m"
  durationLabel: string;
  title: string;
  action: string;
  timerSeconds: number;
  recommended: boolean;
  sourceGoalId?: string;
  sourceGoalTitle?: string;
  sourceGoalPillar?: Pillar;
}

const FRICTION_TAGS = new Set(['rushed', 'scrolling', 'late-night']);
const TRACKED_SIGNAL_TAGS = new Set(['rushed', 'late-night', 'scrolling', 'low-energy']);

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function avgOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return round1(sum / values.length);
}

/**
 * Sound 72-hour calendar-day analysis ending on `anchorDate`.
 * Never treats missing days as zero, and guards against sparse data (< 2 logged days).
 */
export function analyzeLast72Hours(
  logsByDate: Map<string, DailyLog>,
  habits: Habit[],
  anchorDate: string
): TriageDiagnosis {
  const windowDays = getLastNCalendarDays(anchorDate, 3);
  const activeHabits = habits.filter((h) => h.active);

  const physicalScores: number[] = [];
  const mentalScores: number[] = [];
  const spiritualScores: number[] = [];
  let loggedDays = 0;

  const missedHabitsByPillar: Record<Pillar, number> = {
    physical: 0,
    mental: 0,
    spiritual: 0,
  };

  let frictionTagCount = 0;
  const tagCounts = new Map<string, number>();

  for (const dateKey of windowDays) {
    const log = logsByDate.get(dateKey);
    if (!log) continue;

    if (hasAnyPillarLogged(log)) {
      loggedDays += 1;
    }

    if (isValidPillarScore(log.physical)) physicalScores.push(log.physical);
    if (isValidPillarScore(log.mental)) mentalScores.push(log.mental);
    if (isValidPillarScore(log.spiritual)) spiritualScores.push(log.spiritual);

    // Count missed active habits only on days the user actually engaged with the log
    if (hasAnyPillarLogged(log) || log.completedHabitIds.length > 0) {
      const done = new Set(log.completedHabitIds);
      for (const h of activeHabits) {
        if (!done.has(h.id)) {
          missedHabitsByPillar[h.pillar] += 1;
        }
      }
    }

    for (const rawTag of log.contextTags) {
      const tag = rawTag.toLowerCase();
      if (FRICTION_TAGS.has(tag)) {
        frictionTagCount += 1;
      }
      if (TRACKED_SIGNAL_TAGS.has(tag)) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }
  }

  const physicalAvg = avgOrNull(physicalScores);
  const mentalAvg = avgOrNull(mentalScores);
  const spiritualAvg = avgOrNull(spiritualScores);

  const recurringTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tag]) => tag);

  // Sparse data guard: never invent a pattern from fewer than 2 logged days
  if (loggedDays < 2) {
    return {
      hasEnoughData: false,
      kind: 'insufficient_data',
      label: 'Fresh Slate',
      headline:
        'Not enough recent check-ins yet for a 3-day pattern—going purely off how you feel right now.',
      loggedDays,
      physicalAvg,
      mentalAvg,
      spiritualAvg,
      missedHabitsByPillar,
      frictionTagCount,
      recurringTags,
      evidence: [`Logged: ${loggedDays}/3 days`],
    };
  }

  const evidence: string[] = [];
  if (physicalAvg !== null) evidence.push(`72h P: ${physicalAvg.toFixed(1)}/5`);
  if (mentalAvg !== null) evidence.push(`72h M: ${mentalAvg.toFixed(1)}/5`);
  if (spiritualAvg !== null) evidence.push(`72h S: ${spiritualAvg.toFixed(1)}/5`);
  evidence.push(`Logged: ${loggedDays}/3 days`);
  if (frictionTagCount >= 2) {
    evidence.push(`${frictionTagCount} friction tags`);
  }

  // Priority rule 1: Battery Drain
  if (physicalAvg !== null && physicalAvg <= 2.5) {
    return {
      hasEnoughData: true,
      kind: 'battery_drain',
      label: 'Battery Drain',
      headline: `Your Physical vitality averaged ${physicalAvg.toFixed(1)} over the last 3 days. This looks like low fuel or recovery debt, not a willpower flaw.`,
      loggedDays,
      physicalAvg,
      mentalAvg,
      spiritualAvg,
      missedHabitsByPillar,
      frictionTagCount,
      recurringTags,
      evidence,
    };
  }

  // Priority rule 2: Cognitive Friction
  if ((mentalAvg !== null && mentalAvg <= 2.5) || frictionTagCount >= 2) {
    return {
      hasEnoughData: true,
      kind: 'cognitive_friction',
      label: 'Cognitive Friction',
      headline:
        'Your Mental bar or recent tags show high noise and friction. Lowering the bar to a tiny win will beat forcing a marathon.',
      loggedDays,
      physicalAvg,
      mentalAvg,
      spiritualAvg,
      missedHabitsByPillar,
      frictionTagCount,
      recurringTags,
      evidence,
    };
  }

  // Priority rule 3: Ungrounded / Autopilot
  if (spiritualAvg !== null && spiritualAvg <= 2.5) {
    return {
      hasEnoughData: true,
      kind: 'ungrounded',
      label: 'Ungrounded / Autopilot',
      headline:
        'Your Spiritual bar has been quiet lately. A 3-minute pause to reconnect matters more right now than checking boxes.',
      loggedDays,
      physicalAvg,
      mentalAvg,
      spiritualAvg,
      missedHabitsByPillar,
      frictionTagCount,
      recurringTags,
      evidence,
    };
  }

  // Priority rule 4: Pure Starting Inertia (all logged pillars >= 3.5)
  const loggedAvgs = [physicalAvg, mentalAvg, spiritualAvg].filter(
    (v): v is number => v !== null
  );
  if (loggedAvgs.length > 0 && loggedAvgs.every((v) => v >= 3.5)) {
    return {
      hasEnoughData: true,
      kind: 'starting_inertia',
      label: 'Pure Starting Inertia',
      headline:
        "Your 3-day vitals are actually solid—you're just staring at a task that feels too big. Break the seal with a 2-minute Spark.",
      loggedDays,
      physicalAvg,
      mentalAvg,
      spiritualAvg,
      missedHabitsByPillar,
      frictionTagCount,
      recurringTags,
      evidence,
    };
  }

  // Priority rule 5: Mild Drift
  return {
    hasEnoughData: true,
    kind: 'mild_drift',
    label: 'Mild Drift',
    headline:
      'Nothing is broken—your system is just hovering in neutral. One bounded 5-minute move will tilt momentum back.',
    loggedDays,
    physicalAvg,
    mentalAvg,
    spiritualAvg,
    missedHabitsByPillar,
    frictionTagCount,
    recurringTags,
    evidence,
  };
}

const FALLBACK_SPARKS: Record<TriageState, Array<{ title: string; action: string }>> = {
  cant_start: [
    {
      title: 'Open the workspace',
      action: 'Open the single file or tool you have been avoiding and type 2 imperfect lines.',
    },
    {
      title: 'Set the stage only',
      action: 'Put the exact items for your next task in front of you, then stop if you want.',
    },
    {
      title: 'Shrink step one',
      action: 'Write down the ugliest, smallest 2-minute first step on paper and do only that.',
    },
  ],
  drained: [
    {
      title: 'Water + upright posture',
      action: 'Drink a full glass of water and stand near a window for 2 minutes.',
    },
    {
      title: 'Zero-effort tidy',
      action: 'Clear 3 stray items off your desk or table so your visual field gets quieter.',
    },
    {
      title: 'One easy closure',
      action: 'Reply to one trivial message or close 5 stale tabs—nothing heavier.',
    },
  ],
  restless: [
    {
      title: 'Capture the loop',
      action: 'Dump every competing thought onto one scratch list for 2 minutes without sorting.',
    },
    {
      title: 'Single-tab commitment',
      action: 'Hide every window except one, then read just the first paragraph of what matters.',
    },
    {
      title: 'Hands on something real',
      action: 'Stand up, stretch your shoulders for 90 seconds, and pick one tiny physical action.',
    },
  ],
  overwhelmed: [
    {
      title: 'Pick just one',
      action: 'Write 3 things tugging at you, circle 1, and cross the other 2 off until tomorrow.',
    },
    {
      title: 'Two-minute foothold',
      action: 'Touch only the smallest piece of one task for 2 minutes—no finishing allowed yet.',
    },
    {
      title: 'Close the noise',
      action: 'Put your phone in another room for 2 minutes and write the single next verb.',
    },
  ],
};

const STEADY_SPRINTS: Record<TriageState, Array<{ title: string; action: string }>> = {
  cant_start: [
    {
      title: '10-minute ugly first draft',
      action: 'Set the 10-minute timer and produce a deliberately rough draft of one task—no editing.',
    },
    {
      title: 'Single-rail sprint',
      action: 'Close extra tabs and work on one concrete subtask until the bell rings, then stop.',
    },
  ],
  drained: [
    {
      title: 'Low-gear maintenance pass',
      action: 'Spend 10 gentle minutes on routine upkeep—organizing notes, prepping tomorrow, or light chores.',
    },
    {
      title: 'Guided low-friction block',
      action: 'Do 10 minutes of your easiest active habit or goal at 50% intensity.',
    },
  ],
  restless: [
    {
      title: 'Phone-away focus block',
      action: 'Put your phone out of reach and channel restless energy into one 10-minute concrete sprint.',
    },
    {
      title: 'Brisk walk + voice memo',
      action: 'Walk for 10 minutes without scrolling and talk through or mentally outline your next move.',
    },
  ],
  overwhelmed: [
    {
      title: 'One-lane triage sprint',
      action: 'Pick the single highest-relief item and spend 10 uninterrupted minutes shrinking it.',
    },
    {
      title: 'Inbox / clutter sweep',
      action: 'Spend 10 minutes clearing surface clutter so your working space matches a calmer pace.',
    },
  ],
};

const RESET_ACTIONS: Record<TriageState, Array<{ title: string; action: string }>> = {
  cant_start: [
    {
      title: 'Daylight + water reset',
      action: 'Drink water and step outside (or by an open window) for 5 minutes with zero screen.',
    },
    {
      title: 'Slow exhale cadence',
      action: 'Take 10 slow breaths (inhale 4s, exhale 6s) and ask: what is the kindest next step?',
    },
  ],
  drained: [
    {
      title: 'Eyes-closed nervous-system rest',
      action: 'Lie down or lean back with eyes closed and phone face-down for 5 full quiet minutes.',
    },
    {
      title: 'Hydrate + gentle mobility',
      action: 'Drink a glass of water, roll shoulders and neck slowly, and get 3 minutes of daylight.',
    },
  ],
  restless: [
    {
      title: '5-minute phone-down stillness',
      action: 'Place your phone in another room and sit quietly with slow exhales until the noise settles.',
    },
    {
      title: '3-line brain unload',
      action: 'Write 3 short lines: what is noisy right now, what can wait, and what actually matters today.',
    },
  ],
  overwhelmed: [
    {
      title: 'Physiological sigh + water',
      action: 'Do 5 double-inhale slow-exhale breaths, sip water, and step away from all screens for 5 minutes.',
    },
    {
      title: '3-line Quick Pulse reset',
      action: 'Take 5 quiet minutes to name one win, one leak, and one single lever—leave the rest for later.',
    },
  ],
};

function pickRecommendedKind(state: TriageState, diagnosis: TriageDiagnosis): HelperCardKind {
  if (state === 'drained' || diagnosis.kind === 'battery_drain') return 'reset';
  if (diagnosis.kind === 'ungrounded' && (state === 'restless' || state === 'overwhelmed')) {
    return 'reset';
  }
  if (state === 'cant_start') return 'spark';
  if (state === 'overwhelmed') return 'spark';
  if (state === 'restless') return diagnosis.kind === 'cognitive_friction' ? 'reset' : 'steady';
  return 'spark';
}

/**
 * Deals exactly 3 distinct, monochrome-friendly cards: SPARK (2m), STEADY (10m), RESET (5m).
 * Prioritizes Spark Pool entries from the current month's active goal with lowest completion ratio.
 */
export function dealHelperHand(
  state: TriageState,
  diagnosis: TriageDiagnosis,
  activeGoals: MonthlyGoal[],
  anchorDate: string,
  seedOffset = 0
): [HelperCard, HelperCard, HelperCard] {
  const safeOffset = Math.max(0, Math.floor(seedOffset));
  const currentMonth = getLocalMonthKey(anchorDate);
  const recommendedKind = pickRecommendedKind(state, diagnosis);

  // Build ordered pool of spark candidates from current-month active goals (lowest completion ratio first)
  const monthActiveGoals = activeGoals
    .filter((g) => g.active && g.month === currentMonth)
    .map((g) => ({
      goal: g,
      ratio: g.targetReps > 0 ? g.currentReps / g.targetReps : 1,
      sparks: g.sparkActions.map((s) => s.trim()).filter(Boolean),
    }))
    .filter((item) => item.sparks.length > 0)
    .sort((a, b) => a.ratio - b.ratio || a.goal.createdAt - b.goal.createdAt);

  // Flatten spark candidates so index 0 is always the lowest-ratio goal's first spark,
  // and Re-deal cycles cleanly across sparks and goals.
  const sparkCandidates: Array<{
    action: string;
    goalId: string;
    goalTitle: string;
    pillar: Pillar;
  }> = [];

  if (monthActiveGoals.length > 0) {
    const maxSparks = Math.max(...monthActiveGoals.map((g) => g.sparks.length));
    for (let sIdx = 0; sIdx < maxSparks; sIdx += 1) {
      for (const item of monthActiveGoals) {
        if (sIdx < item.sparks.length) {
          sparkCandidates.push({
            action: item.sparks[sIdx],
            goalId: item.goal.id,
            goalTitle: item.goal.title,
            pillar: item.goal.pillar,
          });
        }
      }
    }
  }

  let sparkCard: HelperCard;
  if (sparkCandidates.length > 0) {
    const chosen = sparkCandidates[safeOffset % sparkCandidates.length];
    sparkCard = {
      id: `spark-goal-${chosen.goalId}-${safeOffset}`,
      kind: 'spark',
      badgeLabel: 'SPARK · 2m',
      durationLabel: '2 min',
      title: `Spark for ${chosen.goalTitle}`,
      action: chosen.action,
      timerSeconds: 120,
      recommended: recommendedKind === 'spark',
      sourceGoalId: chosen.goalId,
      sourceGoalTitle: chosen.goalTitle,
      sourceGoalPillar: chosen.pillar,
    };
  } else {
    const fallbackPool = FALLBACK_SPARKS[state];
    const chosen = fallbackPool[safeOffset % fallbackPool.length];
    sparkCard = {
      id: `spark-fallback-${state}-${safeOffset}`,
      kind: 'spark',
      badgeLabel: 'SPARK · 2m',
      durationLabel: '2 min',
      title: chosen.title,
      action: chosen.action,
      timerSeconds: 120,
      recommended: recommendedKind === 'spark',
    };
  }

  const steadyPool = STEADY_SPRINTS[state];
  const steadyChosen = steadyPool[safeOffset % steadyPool.length];
  const steadyCard: HelperCard = {
    id: `steady-${state}-${safeOffset}`,
    kind: 'steady',
    badgeLabel: 'STEADY · 10m',
    durationLabel: '10 min',
    title: steadyChosen.title,
    action: steadyChosen.action,
    timerSeconds: 600,
    recommended: recommendedKind === 'steady',
  };

  // Tailor Reset pool gently toward Battery Drain / Ungrounded if diagnosed
  let resetPool = RESET_ACTIONS[state];
  if (diagnosis.kind === 'battery_drain') {
    resetPool = RESET_ACTIONS.drained;
  } else if (diagnosis.kind === 'ungrounded' && state !== 'drained') {
    resetPool = [
      {
        title: '3-minute grounding pause',
        action:
          'Put your phone away, step near daylight, take 6 slow exhales, and name one thing you value today.',
      },
      ...RESET_ACTIONS[state],
    ];
  }
  const resetChosen = resetPool[safeOffset % resetPool.length];
  const resetCard: HelperCard = {
    id: `reset-${state}-${diagnosis.kind}-${safeOffset}`,
    kind: 'reset',
    badgeLabel: 'RESET · 5m',
    durationLabel: '5 min',
    title: resetChosen.title,
    action: resetChosen.action,
    timerSeconds: 300,
    recommended: recommendedKind === 'reset',
  };

  return [sparkCard, steadyCard, resetCard];
}
