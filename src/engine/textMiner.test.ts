import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractTokensFromText,
  formatSignalLabel,
  mineJournalAndContextSignals,
} from './textMiner';
import { generateDemoDataset } from './seeder';
import type { DailyLog, Habit, JournalEntry } from '../types/models';

const STARTER_HABITS: Habit[] = [
  { id: 'habit-phys-sleep', label: 'Sleep Window', pillar: 'physical', active: true, createdAt: 1000 },
  { id: 'habit-phys-move', label: 'Move / Train', pillar: 'physical', active: true, createdAt: 1001 },
  { id: 'habit-ment-focus', label: 'Deep Focus Block', pillar: 'mental', active: true, createdAt: 1002 },
  { id: 'habit-ment-drift', label: 'Low Mindless Drift', pillar: 'mental', active: true, createdAt: 1003 },
  { id: 'habit-spir-stillness', label: 'Stillness / Grounding', pillar: 'spiritual', active: true, createdAt: 1004 },
  { id: 'habit-spir-gratitude', label: 'Gratitude / Values Check', pillar: 'spiritual', active: true, createdAt: 1005 },
];

test('extractTokensFromText expands contractions, scopes negation per clause, and resets on conjunctions', () => {
  const r1 = extractTokensFromText("Didn’t sleep well and felt rushed, but had a great morning walk outside.");
  assert.ok(r1.tokens.has('not_sleep'), 'Should capture not_sleep from contraction');
  assert.ok(!r1.tokens.has('sleep'), 'Must NOT emit bare positive sleep when negated');
  assert.ok(r1.tokens.has('morning_walk'), 'Clause after "but" must reset negation scope');
  assert.ok(r1.tokens.has('outside'));

  const r2 = extractTokensFromText('Skipped workout, too tired from late night.');
  assert.ok(r2.tokens.has('not_workout'));
  assert.ok(!r2.tokens.has('workout'));
  assert.ok(r2.tokens.has('tired'));
  assert.ok(r2.tokens.has('late_night'));
  assert.ok(!r2.tokens.has('late'), 'Curated phrase "late night" should replace raw unigram "late"');

  const r3 = extractTokensFromText('Not stressed today, grounded and grateful.');
  assert.ok(r3.tokens.has('not_stress'));
  assert.ok(!r3.tokens.has('stress'));
  assert.ok(r3.tokens.has('grounding'));
  assert.ok(r3.tokens.has('gratitude'));
});

test('mineJournalAndContextSignals deduplicates repeated words per day (anti-skew rule)', () => {
  const logs: DailyLog[] = [
    { date: '2026-12-01', physical: 2, mental: 2, spiritual: 2, completedHabitIds: [], contextTags: [], unstickWins: 0, updatedAt: 1 },
    { date: '2026-12-02', physical: 5, mental: 5, spiritual: 5, completedHabitIds: [], contextTags: [], unstickWins: 0, updatedAt: 2 },
    { date: '2026-12-03', physical: 5, mental: 5, spiritual: 5, completedHabitIds: [], contextTags: [], unstickWins: 0, updatedAt: 3 },
    { date: '2026-12-04', physical: 5, mental: 5, spiritual: 5, completedHabitIds: [], contextTags: [], unstickWins: 0, updatedAt: 4 },
  ];
  const journals = new Map<string, JournalEntry>([
    [
      '2026-12-01',
      {
        date: '2026-12-01',
        win: '',
        leak: 'rushed rushed rushed rushed rushed rushed',
        lever: '',
        freeText: '',
        updatedAt: 1,
      },
    ],
  ]);

  // "rushed" repeated 6 times on ONE day must count as 1 day (< 3 required), so it must NOT emit a signal!
  const res = mineJournalAndContextSignals(logs, journals);
  assert.equal(res.drainers.find((s) => s.token === 'rush'), undefined);
});

test('mineJournalAndContextSignals separates No / Poor Sleep (Drainer) from Grounding & Sleep (Energizers) on 45-day seeded data', () => {
  const dataset = generateDemoDataset('2026-12-23', STARTER_HABITS);
  const journalsByDate = new Map(dataset.journalEntries.map((j) => [j.date, j]));

  const mined = mineJournalAndContextSignals(dataset.dailyLogs, journalsByDate);

  const poorSleepDrainer = mined.drainers.find((s) => s.token === 'not_sleep');
  assert.ok(poorSleepDrainer, 'Expected "not_sleep" (No / Poor Sleep) in Drainers');
  assert.equal(poorSleepDrainer.label, formatSignalLabel('not_sleep'));
  assert.ok(poorSleepDrainer.delta <= -0.3);
  assert.ok(poorSleepDrainer.matchingDates.length >= 3);
  assert.ok(poorSleepDrainer.evidence.length === poorSleepDrainer.matchingDates.length);

  const energizerTokens = new Set(mined.energizers.map((e) => e.token));
  assert.ok(
    energizerTokens.has('grounding') || energizerTokens.has('sleep') || energizerTokens.has('outside'),
    `Expected grounding/sleep/outside in Energizers, got: ${Array.from(energizerTokens).join(', ')}`
  );
  assert.ok(!energizerTokens.has('not_sleep'), 'No / Poor Sleep must NEVER appear in Energizers');

  // Pass 5 Bug Fix 2 verification:
  // 1. Poor Sleep matches ~35-48% of demo days, NEVER ~90%!
  const poorSleepRatio = poorSleepDrainer.nPresent / dataset.dailyLogs.length;
  assert.ok(
    poorSleepRatio >= 0.28 && poorSleepRatio <= 0.52,
    `Expected not_sleep ratio ~35-45%, got ${(poorSleepRatio * 100).toFixed(1)}%`
  );
  // 2. Well Rested MUST NEVER appear in Drainers (and should land in Energizers!)
  assert.equal(
    mined.drainers.find((d) => d.token === 'well_rested'),
    undefined,
    'Well Rested must NEVER appear in Drainers'
  );
  assert.ok(
    mined.energizers.find((e) => e.token === 'well_rested'),
    'Well Rested should land in Energizers'
  );
});

test('Pass 5 bigram negation emits not_well_rested without bare well_rested and prevents negation leak from earlier clauses', () => {
  const r1 = extractTokensFromText('Not well rested today after bad sleep.');
  assert.ok(r1.tokens.has('not_well_rested'), 'Should emit not_well_rested');
  assert.ok(!r1.tokens.has('well_rested'), 'Must NOT also emit bare well_rested');

  // Negation from "no coffee" or "didn't scroll" must NEVER leak onto "sleep" later in entry
  const r2 = extractTokensFromText("No coffee after noon and didn't scroll before bed, solid sleep!");
  assert.ok(r2.tokens.has('not_caffeine'));
  assert.ok(r2.tokens.has('not_scroll'));
  assert.ok(r2.tokens.has('sleep'), 'Positive solid sleep after comma must stay positive');
  assert.ok(!r2.tokens.has('not_sleep'), 'Earlier negation must NOT leak onto sleep');
});
