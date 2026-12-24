import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeHabitROI,
  computeNextDayLagSignals,
  computeWeeklyBrief,
  mean,
  pearsonCorrelation,
  sampleStd,
  welchTStatAndConfidence,
} from './analytics';
import { generateDemoDataset } from './seeder';
import type { DailyLog, Habit } from '../types/models';

const STARTER_HABITS: Habit[] = [
  { id: 'habit-phys-sleep', label: 'Sleep Window', pillar: 'physical', active: true, createdAt: 1000 },
  { id: 'habit-phys-move', label: 'Move / Train', pillar: 'physical', active: true, createdAt: 1001 },
  { id: 'habit-ment-focus', label: 'Deep Focus Block', pillar: 'mental', active: true, createdAt: 1002 },
  { id: 'habit-ment-drift', label: 'Low Mindless Drift', pillar: 'mental', active: true, createdAt: 1003 },
  { id: 'habit-spir-stillness', label: 'Stillness / Grounding', pillar: 'spiritual', active: true, createdAt: 1004 },
  { id: 'habit-spir-gratitude', label: 'Gratitude / Values Check', pillar: 'spiritual', active: true, createdAt: 1005 },
];

test('mean and sampleStd handle empty, single, and normal arrays with zero NaN', () => {
  assert.equal(mean([]), 0);
  assert.equal(mean([2, 4, 6]), 4);
  assert.equal(sampleStd([]), 0);
  assert.equal(sampleStd([5]), 0);
  // [2, 4, 4, 4, 5, 5, 7, 9]: mean=5, sumSq=32, n-1=7 -> sqrt(32/7) ~ 2.1380899
  const s = sampleStd([2, 4, 4, 4, 5, 5, 7, 9]);
  assert.ok(Math.abs(s - Math.sqrt(32 / 7)) < 1e-9);
});

test('pearsonCorrelation enforces n >= 6 and non-zero variance guards', () => {
  const short = pearsonCorrelation([1, 2, 3, 4, 5], [1, 2, 3, 4, 5]);
  assert.equal(short.status, 'insufficient_n');

  const flat = pearsonCorrelation([3, 3, 3, 3, 3, 3], [1, 2, 3, 4, 5, 5]);
  assert.equal(flat.status, 'zero_variance');

  const exactPos = pearsonCorrelation([1, 2, 3, 4, 5, 6], [2, 4, 6, 8, 10, 12]);
  assert.equal(exactPos.status, 'ok');
  if (exactPos.status === 'ok') {
    assert.equal(exactPos.r, 1);
    assert.equal(exactPos.n, 6);
  }
});

test('welchTStatAndConfidence classifies clear_signal, early_pattern, noise_or_flat, and guards n < 3', () => {
  const guard = welchTStatAndConfidence([4, 5], [2, 2, 3]);
  assert.equal(guard.status, 'insufficient_n');

  const clear = welchTStatAndConfidence([5, 4, 5, 5, 4, 5], [2, 3, 2, 2, 3, 2]);
  assert.equal(clear.status, 'ok');
  if (clear.status === 'ok') {
    assert.equal(clear.signalTier, 'clear_signal');
    assert.ok(clear.delta > 2);
    assert.ok(Number.isFinite(clear.t) && Number.isFinite(clear.df) && Number.isFinite(clear.cohensD));
  }

  const early = welchTStatAndConfidence([4, 4, 5], [3, 3, 4]);
  assert.equal(early.status, 'ok');
  if (early.status === 'ok') {
    assert.equal(early.signalTier, 'early_pattern');
  }

  const flat = welchTStatAndConfidence([3, 3, 3, 3, 3], [3, 3, 3, 3, 3]);
  assert.equal(flat.status, 'ok');
  if (flat.status === 'ok') {
    assert.equal(flat.signalTier, 'noise_or_flat');
    assert.equal(flat.t, 0);
    assert.equal(flat.cohensD, 0);
  }
});

test('computeNextDayLagSignals strictly skips non-adjacent calendar gaps', () => {
  // Only non-adjacent dates (every other day) -> 0 calendar-adjacent pairs!
  const gapMap = new Map<string, DailyLog>();
  const dates = ['2026-12-01', '2026-12-03', '2026-12-05', '2026-12-07', '2026-12-09', '2026-12-11', '2026-12-13'];
  for (const d of dates) {
    gapMap.set(d, {
      date: d,
      physical: 4,
      mental: 5,
      spiritual: 4,
      completedHabitIds: ['habit-phys-sleep'],
      contextTags: [],
      unstickWins: 0,
      updatedAt: 1000,
    });
  }
  const lagRes = computeNextDayLagSignals(gapMap, STARTER_HABITS);
  assert.equal(lagRes.adjacentPairCount, 0);
  assert.equal(lagRes.habitLags.length, 0);
  assert.equal(lagRes.pillarLags.length, 0);
});

test('45-day seeded dataset produces verified Grounding same-day lift, Sleep Window next-day Mental lag, and One-Lever Brief', () => {
  const anchorDate = '2026-12-23';
  const dataset = generateDemoDataset(anchorDate, STARTER_HABITS);

  assert.equal(dataset.gapDates.length, 5);
  assert.equal(dataset.dailyLogs.length, 40);
  assert.ok(dataset.dailyLogs.every((l) => l.isDemo === true));

  const logsByDate = new Map(dataset.dailyLogs.map((l) => [l.date, l]));

  // 1. Same-Day Grounding lift on Spiritual & Mental
  const spiritROI = computeHabitROI(dataset.dailyLogs, STARTER_HABITS, 'spiritual');
  const groundingSpir = spiritROI.ready.find((r) => r.habitId === 'habit-spir-stillness');
  assert.ok(groundingSpir, 'Expected Stillness / Grounding ROI on spiritual');
  assert.ok(groundingSpir.delta >= 0.8, `Expected Spiritual delta >= 0.8, got ${groundingSpir.delta}`);
  assert.equal(groundingSpir.signalTier, 'clear_signal');

  const mentalROI = computeHabitROI(dataset.dailyLogs, STARTER_HABITS, 'mental');
  const groundingMent = mentalROI.ready.find((r) => r.habitId === 'habit-spir-stillness');
  assert.ok(groundingMent, 'Expected Stillness / Grounding ROI on mental');
  assert.ok(groundingMent.delta >= 0.5, `Expected Mental delta >= 0.5, got ${groundingMent.delta}`);

  // 2. Next-Day Sleep Lag -> Mental(t+1)
  const lag = computeNextDayLagSignals(logsByDate, STARTER_HABITS);
  const sleepMentalLag = lag.habitLags.find(
    (f) => f.habitId === 'habit-phys-sleep' && f.targetPillar === 'mental'
  );
  assert.ok(sleepMentalLag, 'Expected Sleep Window (Day t) -> Mental (Day t+1) lag finding');
  assert.ok(
    sleepMentalLag.delta >= 0.9,
    `Expected next-day Sleep->Mental delta >= 0.9, got ${sleepMentalLag.delta}`
  );
  assert.equal(sleepMentalLag.signalTier, 'clear_signal');

  // 3. Weekly One-Lever Brief unlocks cleanly on 45-day dataset
  const brief = computeWeeklyBrief(logsByDate, STARTER_HABITS, anchorDate);
  assert.equal(brief.unlocked, true);
  assert.ok(brief.oneLever !== null, 'Expected strictly one One-Lever suggestion');
  assert.ok(brief.oneLever.delta >= 0.3);

  // 4. Sparse (< 7 logged days) locks honestly
  const sparseMap = new Map(dataset.dailyLogs.slice(0, 4).map((l) => [l.date, l]));
  const sparseBrief = computeWeeklyBrief(sparseMap, STARTER_HABITS, anchorDate);
  assert.equal(sparseBrief.unlocked, false);
  assert.ok(sparseBrief.lockedReason?.includes('Keep logging lightly'));
});

test('Pass 5 quantiles, welchTwoSampleTest p-value, OLS regression, correlation matrix, and Retrospective Slicer', async () => {
  const mod = await import('./analytics');
  const { mineJournalAndContextSignals } = await import('./textMiner');

  // 1. Exact linear-interpolation quantiles
  const q = mod.quantiles([1, 2, 3, 4, 5]);
  assert.deepEqual(q, { min: 1, q1: 2, median: 3, q3: 4, max: 5, iqr: 2 });
  assert.equal(mod.quantiles([]), null);

  // 2. Accurate two-tailed Student-t p-value (known reference: t=2.228, df=10 -> p ~ 0.05)
  const pRef = mod.studentTTwoTailedPValue(2.228, 10);
  assert.ok(Math.abs(pRef - 0.05) < 0.002, `Expected p ~ 0.05 for t=2.228, df=10; got ${pRef}`);

  const wt = mod.welchTwoSampleTest([5, 4, 5, 5, 4, 5], [2, 2, 3, 2, 3, 2]);
  assert.equal(wt.status, 'ok');
  if (wt.status === 'ok') {
    assert.ok(wt.pValueApprox < 0.01);
    assert.equal(wt.signalTier, 'clear_signal');
  }

  // 3. Ordinary Least Squares regression
  const olsShort = mod.ordinaryLeastSquares([
    { x: 1, y: 2, date: '2026-12-01' },
    { x: 2, y: 4, date: '2026-12-02' },
  ]);
  assert.equal(olsShort.status, 'insufficient_n');

  const olsExact = mod.ordinaryLeastSquares([
    { x: 1, y: 3, date: '2026-12-01' },
    { x: 2, y: 5, date: '2026-12-02' },
    { x: 3, y: 7, date: '2026-12-03' },
    { x: 4, y: 9, date: '2026-12-04' },
    { x: 5, y: 11, date: '2026-12-05' },
    { x: 6, y: 13, date: '2026-12-06' },
  ]);
  assert.equal(olsExact.status, 'ok');
  if (olsExact.status === 'ok') {
    assert.equal(olsExact.slope, 2);
    assert.equal(olsExact.intercept, 1);
    assert.equal(olsExact.r, 1);
    assert.equal(olsExact.rSquared, 1);
  }

  // 4. Correlation matrix (Lag 0 and Lag +1) + Retrospective Slicer on 45-day demo data
  const dataset = generateDemoDataset('2026-12-23', STARTER_HABITS);
  const journalsByDate = new Map(dataset.journalEntries.map((j) => [j.date, j]));
  const mined = mineJournalAndContextSignals(dataset.dailyLogs, journalsByDate);
  const topSignals = [...mined.energizers.slice(0, 2), ...mined.drainers.slice(0, 2)];

  const matLag1 = mod.buildCorrelationMatrix(
    dataset.dailyLogs,
    STARTER_HABITS,
    topSignals,
    journalsByDate,
    1
  );
  const sleepRow = matLag1.find((r) => r.id === 'habit-phys-sleep');
  assert.ok(sleepRow);
  assert.equal(sleepRow.cells.mental.result.status, 'ok');
  if (sleepRow.cells.mental.result.status === 'ok') {
    assert.ok(sleepRow.cells.mental.result.delta >= 0.9);
  }

  // Retrospective Slice: Sleep Window -> Next Day (+1) Mental
  const sliceLag1 = mod.runRetrospectiveSlice(
    dataset.dailyLogs,
    dataset.journalEntries,
    STARTER_HABITS,
    {
      sliceType: 'habit',
      habitId: 'habit-phys-sleep',
      outcome: 'mental',
      lagDays: 1,
    }
  );
  assert.equal(sliceLag1.stats.status, 'ok');
  if (sliceLag1.stats.status === 'ok') {
    assert.ok(sliceLag1.stats.delta >= 0.9);
    assert.equal(sliceLag1.stats.signalTier, 'clear_signal');
  }
  assert.ok(sliceLag1.quantilesA !== null && sliceLag1.quantilesB !== null);

  // Retrospective Slice: Calendar Weekdays vs Weekends + 3-Day Forward Mean
  const sliceCal = mod.runRetrospectiveSlice(
    dataset.dailyLogs,
    dataset.journalEntries,
    STARTER_HABITS,
    {
      sliceType: 'calendar',
      outcome: 'overall',
      lagDays: 3,
    }
  );
  assert.ok(sliceCal.pointsA.length > 0 && sliceCal.pointsB.length > 0);
});
