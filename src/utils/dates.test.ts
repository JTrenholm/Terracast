import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCalendarDays,
  addCalendarMonths,
  compareDateKeys,
  formatMonthTitle,
  getLastNCalendarDays,
  getLocalDateKey,
  getLocalMonthKey,
} from './dates';

test('getLocalDateKey formats local date components without UTC shift', () => {
  // Construct a local Date late at night (23:45 local) where UTC might be next day
  const lateNight = new Date(2026, 11, 22, 23, 45, 0);
  assert.equal(getLocalDateKey(lateNight), '2026-12-22');

  const earlyMorning = new Date(2026, 0, 5, 0, 15, 0);
  assert.equal(getLocalDateKey(earlyMorning), '2026-01-05');
});

test('addCalendarDays handles month, year, leap-year, and DST boundaries cleanly', () => {
  assert.equal(addCalendarDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addCalendarDays('2026-01-01', -1), '2025-12-31');
  // Leap year Feb 29
  assert.equal(addCalendarDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addCalendarDays('2024-02-29', 1), '2024-03-01');
  // US DST spring-forward (March 8, 2026) and fall-back (Nov 1, 2026)
  assert.equal(addCalendarDays('2026-03-07', 2), '2026-03-09');
  assert.equal(addCalendarDays('2026-10-31', 2), '2026-11-02');
  assert.equal(addCalendarDays('2026-11-02', -2), '2026-10-31');
});

test('getLastNCalendarDays returns consecutive chronological days ending on endDateKey', () => {
  assert.deepEqual(getLastNCalendarDays('2026-03-03', 4), [
    '2026-02-28',
    '2026-03-01',
    '2026-03-02',
    '2026-03-03',
  ]);
  assert.deepEqual(getLastNCalendarDays('2026-03-03', 0), []);
});

test('compareDateKeys orders YYYY-MM-DD keys properly', () => {
  assert.equal(compareDateKeys('2026-12-21', '2026-12-22'), -1);
  assert.equal(compareDateKeys('2026-12-22', '2026-12-22'), 0);
  assert.equal(compareDateKeys('2026-12-23', '2026-12-22'), 1);
});

test('local month helpers derive, shift across years, and format months cleanly', () => {
  assert.equal(getLocalMonthKey('2026-12-22'), '2026-12');
  assert.equal(getLocalMonthKey(new Date(2026, 0, 31, 23, 50, 0)), '2026-01');
  assert.equal(addCalendarMonths('2026-12', 1), '2027-01');
  assert.equal(addCalendarMonths('2026-01', -1), '2025-12');
  assert.equal(formatMonthTitle('2026-12'), 'December 2026');
  assert.equal(formatMonthTitle('2027-01'), 'January 2027');
});
