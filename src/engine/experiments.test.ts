import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeExperiment,
  extendExperimentSchedule,
  generateExperimentSchedule,
} from './experiments';
import { generateDemoDataset } from './seeder';
import { parseLocalDateKey } from '../utils/dates';
import type { Habit } from '../types/models';

const STARTER_HABITS: Habit[] = [
  { id: 'habit-phys-sleep', label: 'Sleep Window', pillar: 'physical', active: true, createdAt: 1000 },
  { id: 'habit-phys-move', label: 'Move / Train', pillar: 'physical', active: true, createdAt: 1001 },
  { id: 'habit-ment-focus', label: 'Deep Focus Block', pillar: 'mental', active: true, createdAt: 1002 },
  { id: 'habit-ment-drift', label: 'Low Mindless Drift', pillar: 'mental', active: true, createdAt: 1003 },
  { id: 'habit-spir-stillness', label: 'Stillness / Grounding', pillar: 'spiritual', active: true, createdAt: 1004 },
  { id: 'habit-spir-gratitude', label: 'Gratitude / Values Check', pillar: 'spiritual', active: true, createdAt: 1005 },
];

test('generateExperimentSchedule balances baseline, weekday/weekend switchback, and two-factor templates', () => {
  // 1. Baseline vs Intervention
  const bi = generateExperimentSchedule('2026-12-01', 10, 'baseline_intervention', 42);
  const biVals = Object.values(bi);
  assert.equal(biVals.length, 10);
  assert.deepEqual(biVals.slice(0, 5), ['A', 'A', 'A', 'A', 'A']);
  assert.deepEqual(biVals.slice(5), ['B', 'B', 'B', 'B', 'B']);

  // 2. Weekday/weekend balanced A/B switchback over 14 days (10 weekdays, 4 weekends)
  const sw = generateExperimentSchedule('2026-12-01', 14, 'ab_switchback', 1234);
  let wdA = 0;
  let wdB = 0;
  let weA = 0;
  let weB = 0;
  for (const [date, block] of Object.entries(sw)) {
    const dow = parseLocalDateKey(date).getDay();
    const isWeekend = dow === 0 || dow === 6;
    if (isWeekend) {
      if (block === 'A') weA += 1;
      else weB += 1;
    } else {
      if (block === 'A') wdA += 1;
      else wdB += 1;
    }
  }
  assert.equal(wdA, 5, 'Weekdays must be balanced 5 A');
  assert.equal(wdB, 5, 'Weekdays must be balanced 5 B');
  assert.equal(weA, 2, 'Weekends must be balanced 2 A');
  assert.equal(weB, 2, 'Weekends must be balanced 2 B');

  // 3. 2-Factor balanced over 16 days (4 each of none, A, B, AB)
  const tf = generateExperimentSchedule('2026-12-01', 16, 'two_factor', 99);
  const counts: Record<string, number> = { none: 0, A: 0, B: 0, AB: 0 };
  for (const v of Object.values(tf)) counts[v] += 1;
  assert.deepEqual(counts, { none: 4, A: 4, B: 4, AB: 4 });
});

test('analyzeExperiment evaluates completed demo trial in ITT and Per-Protocol modes and extends +7 days cleanly', () => {
  const anchorDate = '2026-12-23';
  const dataset = generateDemoDataset(anchorDate, STARTER_HABITS);
  assert.equal(dataset.experiments.length, 1);
  const demoTrial = dataset.experiments[0];
  assert.equal(demoTrial.isDemo, true);

  const logsByDate = new Map(dataset.dailyLogs.map((l) => [l.date, l]));

  const itt = analyzeExperiment(demoTrial, logsByDate, 'itt', anchorDate);
  assert.equal(itt.totalDays, 14);
  assert.equal(itt.primaryTest.status, 'ok');
  if (itt.primaryTest.status === 'ok') {
    assert.ok(itt.primaryTest.delta > 0.3, `Expected positive Mental lift in demo trial, got ${itt.primaryTest.delta}`);
  }

  const pp = analyzeExperiment(demoTrial, logsByDate, 'per_protocol', anchorDate);
  assert.equal(pp.primaryTest.status, 'ok');
  assert.ok(pp.adherenceRate > 0.7 && pp.adherenceRate < 1.0);

  const extended = extendExperimentSchedule(demoTrial, 7, 777);
  assert.equal(extended.durationDays, 21);
  assert.equal(Object.keys(extended.schedule).length, 21);
});
