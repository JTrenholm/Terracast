import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultNotificationSettings,
  createCustomReminder,
  sanitizeNotificationSettings,
} from '../db/notificationSettings';
import {
  createSnoozedNudge,
  evaluateDueReminders,
  getReminderCopy,
  isWithinQuietHours,
  pruneFiredNudgesMap,
} from './notificationScheduler';
import { buildWellnessAlarmsIcs } from '../utils/icsExport';

function localDateAt(y: number, m: number, d: number, hh: number, mm: number): Date {
  return new Date(y, m - 1, d, hh, mm, 0, 0);
}

test('isWithinQuietHours handles midnight-spanning and daytime ranges accurately', () => {
  const midnightQH = { enabled: true, start: '23:15', end: '06:45' };
  assert.equal(isWithinQuietHours(23 * 60 + 15, midnightQH), true);
  assert.equal(isWithinQuietHours(23 * 60 + 50, midnightQH), true);
  assert.equal(isWithinQuietHours(2 * 60 + 0, midnightQH), true);
  assert.equal(isWithinQuietHours(6 * 60 + 44, midnightQH), true);
  assert.equal(isWithinQuietHours(6 * 60 + 45, midnightQH), false);
  assert.equal(isWithinQuietHours(22 * 60 + 30, midnightQH), false);

  const daytimeQH = { enabled: true, start: '13:00', end: '15:00' };
  assert.equal(isWithinQuietHours(14 * 60, daytimeQH), true);
  assert.equal(isWithinQuietHours(15 * 60, daytimeQH), false);

  assert.equal(isWithinQuietHours(14 * 60, { ...daytimeQH, enabled: false }), false);
});

test('evaluateDueReminders respects Sleep Wind-Down Exemption when Quiet Hours starts earlier', () => {
  const settings = createDefaultNotificationSettings();
  settings.masterEnabled = true;
  // Quiet Hours starts at 21:45, BEFORE Sleep Wind-Down (22:30, prep 22:00)
  settings.quietHours = { enabled: true, start: '21:45', end: '06:45' };

  // At 22:00: Sleep Wind-Down Prep MUST still fire (exempt), while Phone-Off / Check-Ins are blocked
  const resPrep = evaluateDueReminders({
    settings,
    now: localDateAt(2026, 12, 23, 22, 0),
    todayKey: '2026-12-23',
    todayHasVitalsLogged: false,
    firedMap: {},
    snoozes: [],
  });

  assert.equal(resPrep.dueEvents.length, 1);
  assert.equal(resPrep.dueEvents[0].kind, 'sleep_winddown');
  assert.equal(resPrep.dueEvents[0].stage, 'prep');
  assert.equal(resPrep.dueEvents[0].nudgeType, 'sleep');

  // At 22:30: Sleep Wind-Down Main MUST fire
  const firedMap: Record<string, number> = {};
  for (const k of resPrep.newlyMarkedKeys) firedMap[k] = Date.now();

  const resMain = evaluateDueReminders({
    settings,
    now: localDateAt(2026, 12, 23, 22, 30),
    todayKey: '2026-12-23',
    todayHasVitalsLogged: false,
    firedMap,
    snoozes: [],
  });

  assert.equal(resMain.dueEvents.length, 1);
  assert.equal(resMain.dueEvents[0].kind, 'sleep_winddown');
  assert.equal(resMain.dueEvents[0].stage, 'main');
});

test('evaluateDueReminders suppresses check-ins when smartSkipCheckInIfLogged is ON and deduplicates repeats', () => {
  const settings = createDefaultNotificationSettings();
  settings.masterEnabled = true;
  settings.smartSkipCheckInIfLogged = true;

  // Morning check-in at 08:02 when user ALREADY logged today's vitals -> suppressed cleanly
  const skipped = evaluateDueReminders({
    settings,
    now: localDateAt(2026, 12, 23, 8, 2),
    todayKey: '2026-12-23',
    todayHasVitalsLogged: true,
    firedMap: {},
    snoozes: [],
  });
  assert.equal(skipped.dueEvents.length, 0);
  assert.ok(skipped.newlyMarkedKeys.includes('2026-12-23:core-morning-checkin:main'));

  // When vitals are NOT logged yet -> fires once, then deduplicates on repeat tick
  const first = evaluateDueReminders({
    settings,
    now: localDateAt(2026, 12, 23, 8, 2),
    todayKey: '2026-12-23',
    todayHasVitalsLogged: false,
    firedMap: {},
    snoozes: [],
  });
  assert.equal(first.dueEvents.length, 1);
  assert.equal(first.dueEvents[0].kind, 'morning_checkin');

  const firedMap: Record<string, number> = {
    [first.newlyMarkedKeys[0]]: Date.now(),
  };
  const second = evaluateDueReminders({
    settings,
    now: localDateAt(2026, 12, 23, 8, 5),
    todayKey: '2026-12-23',
    todayHasVitalsLogged: false,
    firedMap,
    snoozes: [],
  });
  assert.equal(second.dueEvents.length, 0);
});

test('evaluateDueReminders triggers Phone-Off session drift and due snoozes, and prunes fired keys > 7d', () => {
  const settings = createDefaultNotificationSettings();
  settings.masterEnabled = true;
  const phoneRule = settings.reminders.find((r) => r.kind === 'phone_off')!;
  phoneRule.sessionDriftMinutes = 15;

  const snoozeBase = createSnoozedNudge(
    {
      reminderId: 'core-phone-off',
      kind: 'phone_off',
      nudgeType: 'phoneoff',
      title: 'Get Off Phone Cutoff',
      body: 'Step away now.',
    },
    15,
    localDateAt(2026, 12, 23, 14, 0).getTime()
  );

  const res = evaluateDueReminders({
    settings,
    now: localDateAt(2026, 12, 23, 14, 16),
    todayKey: '2026-12-23',
    todayHasVitalsLogged: true,
    firedMap: {},
    snoozes: [snoozeBase],
    sessionOpenMinutes: 16,
  });

  assert.equal(res.consumedSnoozeIds.length, 1);
  assert.ok(res.dueEvents.some((e) => e.stage === 'snooze'));
  assert.ok(res.dueEvents.some((e) => e.stage === 'drift'));

  const pruned = pruneFiredNudgesMap(
    {
      '2026-12-10:core-morning-checkin:main': 100,
      '2026-12-20:core-morning-checkin:main': 200,
      '2026-12-23:core-morning-checkin:main': 300,
    },
    '2026-12-23'
  );
  assert.equal(pruned['2026-12-10:core-morning-checkin:main'], undefined);
  assert.equal(pruned['2026-12-20:core-morning-checkin:main'], 200);
  assert.equal(pruned['2026-12-23:core-morning-checkin:main'], 300);
});

test('getReminderCopy honors customMessage and tone variants; sanitizeNotificationSettings caps custom reminders at 3', () => {
  const settings = createDefaultNotificationSettings();
  const phoneRule = settings.reminders.find((r) => r.kind === 'phone_off')!;

  assert.match(getReminderCopy(phoneRule, 'cozy', 'main').body, /Camp lanterns/i);
  assert.match(getReminderCopy(phoneRule, 'direct', 'main').body, /Phone-off cutoff/i);

  phoneRule.customMessage = 'Put phone in kitchen charger now.';
  assert.equal(getReminderCopy(phoneRule, 'coach', 'main').body, 'Put phone in kitchen charger now.');

  const withTooMany = {
    ...settings,
    reminders: [
      ...settings.reminders,
      createCustomReminder('A', '10:00'),
      createCustomReminder('B', '12:00'),
      createCustomReminder('C', '14:00'),
      createCustomReminder('D', '16:00'),
    ],
  };
  const sanitized = sanitizeNotificationSettings(withTooMany);
  assert.equal(sanitized.reminders.filter((r) => r.kind === 'custom').length, 3);
});

test('buildWellnessAlarmsIcs generates valid RFC-5545 VCALENDAR with RRULE, BYDAY, and dual Sleep VALARMs', () => {
  const settings = createDefaultNotificationSettings();
  // Disable evening check-in and restrict phone_off to weekdays only
  const evening = settings.reminders.find((r) => r.kind === 'evening_checkin')!;
  evening.enabled = false;
  const phone = settings.reminders.find((r) => r.kind === 'phone_off')!;
  phone.days = [1, 2, 3, 4, 5];

  const { icsContent, eventCount } = buildWellnessAlarmsIcs(settings, '2026-12-23');
  assert.equal(eventCount, 3);
  assert.ok(icsContent.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(icsContent.includes('VERSION:2.0\r\n'));
  assert.ok(icsContent.includes('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR\r\n'));
  assert.ok(icsContent.includes('SUMMARY:Terracast · Sleep Wind-Down\r\n'));
  assert.ok(icsContent.includes('TRIGGER:PT0M\r\n'));
  assert.ok(icsContent.includes('TRIGGER:-PT30M\r\n'), 'Sleep Wind-Down should emit prep VALARM');
  assert.ok(!icsContent.includes('Evening Check-In'), 'Disabled reminders must not be exported');
  assert.ok(icsContent.endsWith('END:VCALENDAR\r\n'));
});
