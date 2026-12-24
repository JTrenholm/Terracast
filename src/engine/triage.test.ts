import test from 'node:test';
import assert from 'node:assert/strict';
import type { DailyLog, Habit, MonthlyGoal } from '../types/models';
import { analyzeLast72Hours, dealHelperHand } from './triage';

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

const SAMPLE_HABITS: Habit[] = [
  { id: 'h1', label: 'Sleep', pillar: 'physical', active: true, createdAt: 1 },
  { id: 'h2', label: 'Focus', pillar: 'mental', active: true, createdAt: 2 },
];

test('analyzeLast72Hours enforces sparse data guard when fewer than 2 days logged', () => {
  const logs = new Map<string, DailyLog>();
  logs.set('2026-12-22', makeLog('2026-12-22', { physical: 1, mental: 1, spiritual: 1 }));
  // Old log outside 3-day calendar window should be ignored
  logs.set('2026-12-18', makeLog('2026-12-18', { physical: 2, mental: 2 }));

  const diag = analyzeLast72Hours(logs, SAMPLE_HABITS, '2026-12-22');
  assert.equal(diag.hasEnoughData, false);
  assert.equal(diag.kind, 'insufficient_data');
  assert.equal(diag.loggedDays, 1);
  assert.match(diag.headline, /Not enough recent check-ins/i);
});

test('analyzeLast72Hours diagnoses Battery Drain first when Physical <= 2.5', () => {
  const logs = new Map<string, DailyLog>();
  logs.set('2026-12-20', makeLog('2026-12-20', { physical: 2, mental: 2, spiritual: 4 }));
  logs.set('2026-12-21', makeLog('2026-12-21', { physical: 2, mental: 2, spiritual: 3 }));
  logs.set('2026-12-22', makeLog('2026-12-22', { physical: 3, mental: 3, spiritual: 4 }));

  const diag = analyzeLast72Hours(logs, SAMPLE_HABITS, '2026-12-22');
  assert.equal(diag.hasEnoughData, true);
  assert.equal(diag.kind, 'battery_drain');
  assert.equal(diag.physicalAvg, 2.3);
  assert.ok(diag.evidence.includes('72h P: 2.3/5'));
  assert.ok(diag.evidence.includes('Logged: 3/3 days'));
});

test('analyzeLast72Hours diagnoses Cognitive Friction on 2+ friction tags even if scores are mid', () => {
  const logs = new Map<string, DailyLog>();
  logs.set(
    '2026-12-21',
    makeLog('2026-12-21', { physical: 4, mental: 3, contextTags: ['rushed'] })
  );
  logs.set(
    '2026-12-22',
    makeLog('2026-12-22', { physical: 4, mental: 3, contextTags: ['scrolling', 'late-night'] })
  );

  const diag = analyzeLast72Hours(logs, SAMPLE_HABITS, '2026-12-22');
  assert.equal(diag.kind, 'cognitive_friction');
  assert.equal(diag.frictionTagCount, 3);
});

test('analyzeLast72Hours diagnoses Pure Starting Inertia when all logged pillars >= 3.5', () => {
  const logs = new Map<string, DailyLog>();
  logs.set('2026-12-21', makeLog('2026-12-21', { physical: 4, mental: 4, spiritual: 4 }));
  logs.set('2026-12-22', makeLog('2026-12-22', { physical: 4, mental: 3, spiritual: 5 }));

  const diag = analyzeLast72Hours(logs, SAMPLE_HABITS, '2026-12-22');
  assert.equal(diag.kind, 'starting_inertia');
  assert.equal(diag.physicalAvg, 4.0);
  assert.equal(diag.mentalAvg, 3.5);
  assert.equal(diag.spiritualAvg, 4.5);
});

test('dealHelperHand pulls Spark from lowest-ratio current-month goal and rotates on Re-deal', () => {
  const diag = analyzeLast72Hours(new Map(), SAMPLE_HABITS, '2026-12-22');
  const goals: MonthlyGoal[] = [
    {
      id: 'g-high',
      month: '2026-12',
      title: 'Strength Sessions',
      pillar: 'physical',
      targetReps: 10,
      currentReps: 8, // 80%
      sparkActions: ['Do 5 pushups'],
      active: true,
      createdAt: 1,
    },
    {
      id: 'g-low',
      month: '2026-12',
      title: 'Guitar Practice',
      pillar: 'spiritual',
      targetReps: 12,
      currentReps: 2, // 16.7% -> lowest!
      sparkActions: ['Pick up the guitar for 3 minutes', 'Tune strings and play 1 chord'],
      active: true,
      createdAt: 2,
    },
    {
      id: 'g-other-month',
      month: '2026-11',
      title: 'Old November Goal',
      pillar: 'mental',
      targetReps: 10,
      currentReps: 0,
      sparkActions: ['Should not be dealt in Dec'],
      active: true,
      createdAt: 3,
    },
  ];

  const [spark0, steady0, reset0] = dealHelperHand('cant_start', diag, goals, '2026-12-22', 0);
  assert.equal(spark0.kind, 'spark');
  assert.equal(spark0.sourceGoalId, 'g-low');
  assert.equal(spark0.action, 'Pick up the guitar for 3 minutes');
  assert.equal(spark0.recommended, true);
  assert.equal(steady0.timerSeconds, 600);
  assert.equal(reset0.timerSeconds, 300);

  // Re-deal offset 1 rotates to next candidate
  const [spark1] = dealHelperHand('cant_start', diag, goals, '2026-12-22', 1);
  assert.equal(spark1.sourceGoalId, 'g-high');
  assert.equal(spark1.action, 'Do 5 pushups');

  // Re-deal offset 2 returns to lowest goal's second spark
  const [spark2] = dealHelperHand('cant_start', diag, goals, '2026-12-22', 2);
  assert.equal(spark2.sourceGoalId, 'g-low');
  assert.equal(spark2.action, 'Tune strings and play 1 chord');
});

test('dealHelperHand falls back cleanly when no goals have sparks', () => {
  const diag = analyzeLast72Hours(new Map(), SAMPLE_HABITS, '2026-12-22');
  const [spark, steady, reset] = dealHelperHand('drained', diag, [], '2026-12-22', 0);
  assert.equal(spark.sourceGoalId, undefined);
  assert.equal(reset.recommended, true);
  assert.equal(steady.timerSeconds, 600);
  assert.equal(reset.timerSeconds, 300);
});
