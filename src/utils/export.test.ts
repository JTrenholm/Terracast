import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildJsonBackup,
  buildTidyCsv,
  escapeCsvCell,
  parseAndValidateJsonBackup,
} from './export';
import type { DailyLog, Habit, JournalEntry } from '../types/models';

const HABITS: Habit[] = [
  { id: 'h-sleep', label: 'Sleep Window', pillar: 'physical', active: true, createdAt: 100 },
  { id: 'h-move', label: 'Move / Train', pillar: 'physical', active: true, createdAt: 101 },
];

test('escapeCsvCell handles RFC-4180 quotes, commas, newlines, and nulls cleanly', () => {
  assert.equal(escapeCsvCell(null), '');
  assert.equal(escapeCsvCell(Number.NaN), '');
  assert.equal(escapeCsvCell('simple'), 'simple');
  assert.equal(escapeCsvCell('a, b'), '"a, b"');
  assert.equal(escapeCsvCell('said "hi"'), '"said ""hi"""');
  assert.equal(escapeCsvCell('line1\nline2'), '"line1\nline2"');
});

test('buildTidyCsv sorts chronologically, uses tidy habit slugs, and emits zero NaN on sparse logs', () => {
  const logs: DailyLog[] = [
    {
      date: '2026-12-03',
      physical: 4,
      mental: null,
      spiritual: 5,
      completedHabitIds: ['h-sleep'],
      contextTags: ['Rested', 'Outdoors'],
      unstickWins: 1,
      updatedAt: 200,
    },
    {
      date: '2026-12-01',
      physical: null,
      mental: null,
      spiritual: null,
      completedHabitIds: [],
      contextTags: [],
      unstickWins: 0,
      updatedAt: 100,
    },
  ];
  const journals: JournalEntry[] = [
    {
      date: '2026-12-03',
      win: 'Quiet morning walk',
      leak: '',
      lever: '',
      freeText: 'Felt steady.',
      updatedAt: 201,
    },
  ];

  const csv = buildTidyCsv(logs, HABITS, journals);
  assert.ok(!csv.includes('NaN'), 'CSV must never contain NaN');
  const lines = csv.split('\r\n');
  assert.equal(
    lines[0],
    'date,physical,mental,spiritual,overall,unstick_wins,habit_sleep_window,habit_move_train,context_tags,journal_word_count,has_journal,am_physical,am_mental,am_spiritual,pm_physical,pm_mental,pm_spiritual,shift_physical,shift_mental,shift_spiritual'
  );
  // Chronological order: 2026-12-01 first, 2026-12-03 second
  assert.ok(lines[1].startsWith('2026-12-01,,,,,0,0,0,,0,0,,,,,,,,,'));
  assert.equal(lines[2], '2026-12-03,4,,5,4.50,1,1,0,Rested; Outdoors,5,1,,,,,,,,,');
});

test('buildJsonBackup and parseAndValidateJsonBackup round-trip validly and reject corrupt input', () => {
  const raw = buildJsonBackup({
    dailyLogs: [
      {
        date: '2026-12-10',
        physical: 4,
        mental: 4,
        spiritual: 5,
        completedHabitIds: ['h-sleep'],
        contextTags: [],
        unstickWins: 0,
        updatedAt: 500,
      },
    ],
    habits: HABITS,
    journalEntries: [],
    monthlyGoals: [],
    experiments: [],
  });

  const parsed = parseAndValidateJsonBackup(raw);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.summary.dailyLogs, 1);
    assert.equal(parsed.summary.habits, 2);
  }

  const badJson = parseAndValidateJsonBackup('{not valid json');
  assert.equal(badJson.ok, false);

  const missingStores = parseAndValidateJsonBackup(JSON.stringify({ app: 'Terracast' }));
  assert.equal(missingStores.ok, false);
});
