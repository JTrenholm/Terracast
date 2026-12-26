import type {
  DailyCheckInSlot,
  DailyLog,
  Experiment,
  ExperimentScheduleValue,
  Habit,
  JournalEntry,
  MonthlyGoal,
} from '../types/models';
import { addCalendarDays, getLocalMonthKey } from '../utils/dates';
import { deriveDailyPillarScores } from './vitality';

/**
 * Deterministic mulberry32 PRNG so 45-day synthetic data is 100% reproducible.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampScore(v: number): number {
  return Math.max(1, Math.min(5, Math.round(v)));
}

export interface GeneratedDemoDataset {
  dailyLogs: DailyLog[];
  journalEntries: JournalEntry[];
  monthlyGoals: MonthlyGoal[];
  experiments: Experiment[];
  gapDates: string[];
}

/**
 * Generates a surgical, 45-day synthetic dataset tagged `isDemo: true` with real baked-in signals:
 * 1. Next-Day Sleep Lag: Missing `Sleep Window` on Day t drops Day t+1 Mental by ~1.3 points.
 * 2. Same-Day Grounding Lift: Completing `Stillness / Grounding` boosts Spiritual (+1.2) & Mental (+0.8).
 * 3. Negation Proof Prose: "Didn't sleep well" / "poor sleep" ONLY appears on missed-sleep days (~38-42%),
 *    while "well rested" / "solid sleep" ONLY appears on high-sleep / high-Physical days.
 * 4. Realistic 5 unlogged gap days (`null` / absent) to verify missing-data guards.
 * 5. 1 realistic completed 14-day A/B Switchback demo trial ("Morning Grounding Before Phone").
 */
export function generateDemoDataset(
  anchorDate: string,
  habits: readonly Habit[],
  seed = 2026045
): GeneratedDemoDataset {
  const rand = mulberry32(seed);

  const sleepHabitId =
    habits.find((h) => h.id === 'habit-phys-sleep')?.id ??
    habits.find((h) => h.pillar === 'physical')?.id ??
    'habit-phys-sleep';
  const moveHabitId =
    habits.find((h) => h.id === 'habit-phys-move')?.id ??
    habits.filter((h) => h.pillar === 'physical')[1]?.id ??
    'habit-phys-move';
  const focusHabitId =
    habits.find((h) => h.id === 'habit-ment-focus')?.id ??
    habits.find((h) => h.pillar === 'mental')?.id ??
    'habit-ment-focus';
  const driftHabitId =
    habits.find((h) => h.id === 'habit-ment-drift')?.id ??
    habits.filter((h) => h.pillar === 'mental')[1]?.id ??
    'habit-ment-drift';
  const groundingHabitId =
    habits.find((h) => h.id === 'habit-spir-stillness')?.id ??
    habits.find((h) => h.pillar === 'spiritual')?.id ??
    'habit-spir-stillness';
  const gratitudeHabitId =
    habits.find((h) => h.id === 'habit-spir-gratitude')?.id ??
    habits.filter((h) => h.pillar === 'spiritual')[1]?.id ??
    'habit-spir-gratitude';

  // 5 realistic gap days spread across the 45-day window (not on the most recent 2 days)
  const gapOffsets = new Set<number>([6, 15, 24, 33, 40]);

  // Build a completed 14-day A/B switchback demo trial spanning offsets 18..5
  const trialStartDate = addCalendarDays(anchorDate, -18);
  const trialSchedule: Record<string, ExperimentScheduleValue> = {};
  const trialAdherence: Record<string, boolean> = {};
  const trialPattern: ExperimentScheduleValue[] = [
    'A', 'B', 'B', 'A', 'A', 'B', 'B',
    'A', 'B', 'A', 'B', 'A', 'B', 'A',
  ];
  for (let i = 0; i < 14; i += 1) {
    const d = addCalendarDays(trialStartDate, i);
    trialSchedule[d] = trialPattern[i];
  }

  const dailyLogs: DailyLog[] = [];
  const journalEntries: JournalEntry[] = [];
  const gapDates: string[] = [];

  let prevDaySleepDone: boolean | null = true;

  const positiveWinTemplates = [
    'Solid sleep and quiet morning walk outside, deep work felt effortless.',
    'Not stressed today, grounded and grateful after morning stillness.',
    'Woke up well rested after good sleep, protected deep work block outside in sunlight.',
    'Calm morning stillness and heavy lift at the gym, felt well rested and focused.',
    'Early wake, cold shower, and unrushed deep work before noon.',
    'Quiet morning with grounding and gratitude, then a relaxed dinner with friends.',
  ];

  const positiveFreeTemplates = [
    'Felt well rested and unrushed all afternoon, enjoyed reading and music.',
    'Staying grounded kept my mind sharp. Good sleep makes everything simpler.',
    'Morning walk outside lifted my clarity before starting work. Felt connected and thankful.',
    'Not anxious today—good boundaries kept mindless scrolling away.',
  ];

  const missedSleepLeakTemplates = [
    "Didn't sleep well and felt rushed all afternoon.",
    'Barely slept after a late night, fell into phone scroll and felt stuck.',
    "Didn't sleep enough—not well rested, felt drained and rushed.",
    'Poor sleep after a late night left heavy brain fog.',
  ];

  const nonSleepRoughTemplates = [
    'Skipped workout and felt stressed with afternoon brain fog.',
    'Rushed afternoon and too much phone scroll, felt scattered.',
    'Missed workout and felt anxious juggling deadlines.',
  ];

  const roughLeverTemplates = [
    'Dim overhead lamps 45 minutes earlier tonight.',
    'Take a quiet stillness pause before touching email.',
    'Step outside for 10 minutes before opening work.',
  ];

  const neutralTemplates = [
    'Steady ordinary day. Moved through work without big swings.',
    'Balanced routine day with a calm evening.',
    'Simple day—kept pace steady without rushing.',
  ];

  const baseNow = Date.now();

  for (let offset = 44; offset >= 0; offset -= 1) {
    const date = addCalendarDays(anchorDate, -offset);

    if (gapOffsets.has(offset)) {
      gapDates.push(date);
      prevDaySleepDone = null;
      continue;
    }

    const r1 = rand();
    const r2 = rand();
    const r3 = rand();
    const r4 = rand();

    const trialBlock = trialSchedule[date];
    const inLast7 = offset < 7;

    // Sleep Window completed on ~58-60% of days -> missed on ~40% of days (never ~90%!)
    const sleepDone = inLast7 ? offset % 2 === 0 : r1 < 0.6;
    // Align trial B days cleanly with Grounding completion so demo trial shows authentic positive Mental lift
    const groundingDone =
      trialBlock === 'B'
        ? true
        : trialBlock === 'A'
          ? false
          : inLast7
            ? offset % 3 !== 0 && offset !== 1
            : r2 < 0.54;

    if (trialBlock) {
      // ~86% realistic adherence across the 14-day demo trial
      trialAdherence[date] = offset !== 12 && offset !== 8;
    }

    const moveDone = r3 < 0.52;
    const focusDone = prevDaySleepDone === false ? r4 < 0.35 : r4 < 0.65;
    const driftDone = sleepDone && rand() < 0.65;
    const gratitudeDone = groundingDone ? rand() < 0.72 : rand() < 0.25;

    const completedHabitIds: string[] = [];
    if (sleepDone) completedHabitIds.push(sleepHabitId);
    if (moveDone) completedHabitIds.push(moveHabitId);
    if (focusDone) completedHabitIds.push(focusHabitId);
    if (driftDone) completedHabitIds.push(driftHabitId);
    if (groundingDone) completedHabitIds.push(groundingHabitId);
    if (gratitudeDone) completedHabitIds.push(gratitudeHabitId);

    const noise = () => (rand() - 0.5) * 0.7;

    // 1. Physical driven strongly by Sleep Window + Move/Train
    const rawPhysical =
      2.6 + (sleepDone ? 1.15 : -0.65) + (moveDone ? 0.75 : -0.2) + noise();

    // 2. Mental driven strongly by PREVIOUS DAY Sleep Window (Lag +1 ~ +1.35) + Same-Day Grounding (+0.85) + modest same-day sleep drag
    const lagSleepEffect =
      prevDaySleepDone === true ? 0.75 : prevDaySleepDone === false ? -0.65 : 0;
    const rawMental =
      2.8 +
      lagSleepEffect +
      (sleepDone ? 0.25 : -0.3) +
      (groundingDone ? 0.85 : -0.2) +
      (focusDone ? 0.35 : -0.1) +
      noise() * 0.65;

    // 3. Spiritual driven strongly by Same-Day Stillness / Grounding (+1.25) + Gratitude
    const rawSpiritual =
      2.55 + (groundingDone ? 1.25 : -0.3) + (gratitudeDone ? 0.45 : 0) + noise() * 0.65;

    const dayBaseTs = baseNow - offset * 86_400_000;
    // ~70% of logged demo days include paired AM & PM check-ins; ~30% stay single-entry to showcase optionality
    const isPairedDay = offset % 10 !== 2 && offset % 10 !== 6 && offset % 10 !== 9;

    let physical: number;
    let mental: number;
    let spiritual: number;
    let amSlot: DailyCheckInSlot | undefined;
    let pmSlot: DailyCheckInSlot | undefined;

    if (isPairedDay) {
      // Morning baseline reflects previous night's sleep cleanly before daytime habits happen
      const amPhys = clampScore(
        2.75 +
          (prevDaySleepDone === true ? 0.95 : prevDaySleepDone === false ? -0.95 : 0) +
          (sleepDone ? 0.45 : -0.35) +
          noise() * 0.55
      );
      const amMent = clampScore(
        2.65 +
          (prevDaySleepDone === true ? 0.9 : prevDaySleepDone === false ? -0.9 : 0) +
          (sleepDone ? 0.25 : -0.25) +
          noise() * 0.55
      );
      const amSpir = clampScore(
        2.55 +
          (prevDaySleepDone === true ? 0.45 : prevDaySleepDone === false ? -0.55 : 0) +
          noise() * 0.5
      );

      // Daytime habits (Move/Train, Stillness/Grounding, Focus) lift PM noticeably above AM (including rough-morning rescues!)
      const isRoughAm = amPhys <= 2 || amMent <= 2 || amSpir <= 2;
      const moveLift = moveDone ? (isRoughAm ? 1.35 : 0.95) : -0.35;
      const groundLift = groundingDone ? (isRoughAm ? 1.45 : 1.05) : -0.3;
      const focusLift = focusDone ? 0.45 : -0.25;

      const pmPhys = clampScore(amPhys + moveLift + (sleepDone ? 0.25 : -0.15) + noise() * 0.4);
      const pmMent = clampScore(amMent + groundLift * 0.75 + focusLift + noise() * 0.4);
      const pmSpir = clampScore(amSpir + groundLift + (gratitudeDone ? 0.4 : -0.1) + noise() * 0.4);

      amSlot = {
        physical: amPhys,
        mental: amMent,
        spiritual: amSpir,
        updatedAt: dayBaseTs - 32_400_000, // ~9h earlier in day
      };
      pmSlot = {
        physical: pmPhys,
        mental: pmMent,
        spiritual: pmSpir,
        updatedAt: dayBaseTs,
      };

      const derived = deriveDailyPillarScores({
        physical: null,
        mental: null,
        spiritual: null,
        am: amSlot,
        pm: pmSlot,
      });
      physical = derived.physical ?? clampScore(rawPhysical);
      mental = derived.mental ?? clampScore(rawMental);
      spiritual = derived.spiritual ?? clampScore(rawSpiritual);
    } else {
      // Single-entry legacy-style day (~30%)
      physical = clampScore(rawPhysical);
      mental = clampScore(rawMental);
      spiritual = clampScore(rawSpiritual);
    }

    // STRICT tag hygiene:
    // - 'Poor Sleep' & 'Late Night' ONLY on missed-sleep days (!sleepDone)
    // - 'Well Rested' ONLY on high-sleep & high-Physical days (sleepDone && physical >= 4)
    const contextTags: string[] = [];
    if (!sleepDone) {
      contextTags.push('Poor Sleep');
      if (rand() < 0.65) contextTags.push('Late Night');
    } else if (physical >= 4) {
      contextTags.push('Well Rested');
      if (moveDone && rand() < 0.75) contextTags.push('Outdoors');
    }

    if (mental <= 2 && rand() < 0.7) {
      contextTags.push('High Stress');
    } else if (focusDone && mental >= 4 && rand() < 0.6) {
      contextTags.push('Deep Work');
    }

    const unstickWins = mental <= 3 && rand() < 0.35 ? 1 : 0;

    dailyLogs.push({
      date,
      physical,
      mental,
      spiritual,
      ...(amSlot ? { am: amSlot } : {}),
      ...(pmSlot ? { pm: pmSlot } : {}),
      completedHabitIds,
      contextTags,
      unstickWins,
      updatedAt: dayBaseTs,
      isDemo: true,
    });

    // Write natural negation-rich journal entries on ~86% of logged days
    if (rand() < 0.86) {
      const avg = (physical + mental + spiritual) / 3;
      let win = '';
      let leak = '';
      let lever = '';
      let freeText = '';

      if (!sleepDone) {
        // Missed-sleep days (~40%): explicit negation of sleep
        leak = missedSleepLeakTemplates[offset % missedSleepLeakTemplates.length];
        lever = roughLeverTemplates[offset % roughLeverTemplates.length];
        freeText =
          !moveDone
            ? 'Skipped workout too, felt tired from late night.'
            : 'Pushed through brain fog after bad sleep.';
      } else if (avg >= 3.85 && physical >= 4) {
        // High-sleep, high-vitality days: well rested + positive sleep/grounding/outside
        win = positiveWinTemplates[offset % positiveWinTemplates.length];
        freeText = positiveFreeTemplates[offset % positiveFreeTemplates.length];
      } else if (avg <= 3.0) {
        // Non-sleep rough day (never blames sleep!)
        leak = nonSleepRoughTemplates[offset % nonSleepRoughTemplates.length];
        lever = roughLeverTemplates[offset % roughLeverTemplates.length];
      } else {
        freeText = neutralTemplates[offset % neutralTemplates.length];
        if (groundingDone) {
          win = 'Took five minutes for grounding and gratitude.';
        }
      }

      journalEntries.push({
        date,
        win,
        leak,
        lever,
        freeText,
        updatedAt: baseNow - offset * 86_400_000 + 1000,
        isDemo: true,
      });
    }

    prevDaySleepDone = sleepDone;
  }

  const currentMonth = getLocalMonthKey(anchorDate);
  const [anchorYearStr, anchorMonthStr, anchorDayStr] = anchorDate.split('-');
  const anchorYear = Number(anchorYearStr);
  const anchorMonthNum = Number(anchorMonthStr);
  const anchorDayNum = Math.max(1, Number(anchorDayStr) || 1);

  const buildDemoCompletedDates = (skipPredicate: (day: number) => boolean, maxDays: number): string[] => {
    const picked: string[] = [];
    for (let day = 1; day <= anchorDayNum; day++) {
      if (skipPredicate(day)) continue;
      const key = `${anchorYear}-${String(anchorMonthNum).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      picked.push(key);
      if (picked.length >= maxDays) break;
    }
    if (picked.length === 0 && anchorDayNum >= 1 && maxDays > 0) {
      picked.push(`${anchorYear}-${String(anchorMonthNum).padStart(2, '0')}-01`);
    }
    return picked;
  };

  const sleepCompletedDates = buildDemoCompletedDates((d) => d % 3 === 0, 13);
  const deepWorkCompletedDates = buildDemoCompletedDates((d) => d % 2 === 0 && d % 6 !== 0, 10);
  const stillnessCompletedDates = buildDemoCompletedDates((d) => d % 4 === 0, 14);

  const monthlyGoals: MonthlyGoal[] = [
    {
      id: 'demo-goal-sleep-rhythm',
      month: currentMonth,
      title: 'Protect 10:30 PM Sleep Wind-Down',
      pillar: 'physical',
      targetReps: 20,
      currentReps: sleepCompletedDates.length,
      completedDates: sleepCompletedDates,
      sparkActions: [
        'Plug phone in across the room for 2 minutes',
        'Dim overhead lights and brew herbal tea',
        'Set tomorrow morning shoes by the door',
      ],
      active: true,
      createdAt: baseNow - 30 * 86_400_000,
      isDemo: true,
    },
    {
      id: 'demo-goal-deep-blocks',
      month: currentMonth,
      title: '16 Distraction-Free Deep Work Blocks',
      pillar: 'mental',
      targetReps: 16,
      currentReps: deepWorkCompletedDates.length,
      completedDates: deepWorkCompletedDates,
      sparkActions: [
        'Write the single next 5-minute deliverable on paper',
        'Close extra browser tabs and start a 10-minute timer',
      ],
      active: true,
      createdAt: baseNow - 29 * 86_400_000,
      isDemo: true,
    },
    {
      id: 'demo-goal-quiet-stillness',
      month: currentMonth,
      title: '22 Morning Stillness & Grounding Check-Ins',
      pillar: 'spiritual',
      targetReps: 22,
      currentReps: stillnessCompletedDates.length,
      completedDates: stillnessCompletedDates,
      sparkActions: [
        'Step onto the porch for 5 slow breaths',
        'Write one honest sentence of gratitude',
      ],
      active: true,
      createdAt: baseNow - 28 * 86_400_000,
      isDemo: true,
    },
  ];

  const demoTrial: Experiment = {
    id: 'demo-trial-morning-grounding',
    title: 'Morning Grounding Before Phone',
    hypothesis:
      'Taking 5 minutes of quiet stillness before touching my phone boosts daytime Mental clarity.',
    template: 'ab_switchback',
    targetPillar: 'mental',
    startDate: trialStartDate,
    durationDays: 14,
    schedule: trialSchedule,
    adherence: trialAdherence,
    status: 'completed',
    createdAt: baseNow - 19 * 86_400_000,
    isDemo: true,
  };

  return {
    dailyLogs,
    journalEntries,
    monthlyGoals,
    experiments: [demoTrial],
    gapDates,
  };
}
