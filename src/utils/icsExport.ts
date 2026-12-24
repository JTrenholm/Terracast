import type { NotificationSettings, ReminderRule } from '../db/notificationSettings';
import { addCalendarDays, parseLocalDateKey } from './dates';
import { getReminderCopy } from '../engine/notificationScheduler';

const ICS_DAY_CODES: readonly string[] = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function formatIcsLocalDateTime(dateKey: string, totalMinutes: number): string {
  const dayOverflow = Math.floor(totalMinutes / 1440);
  const minsInDay = ((totalMinutes % 1440) + 1440) % 1440;
  const targetDateKey = dayOverflow === 0 ? dateKey : addCalendarDays(dateKey, dayOverflow);
  const d = parseLocalDateKey(targetDateKey);
  const hh = Math.floor(minsInDay / 60);
  const mm = minsInDay % 60;
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}T${pad2(hh)}${pad2(mm)}00`;
}

function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 8 * 60;
  return Math.max(0, Math.min(23 * 60 + 59, h * 60 + m));
}

function findNextMatchingDateKey(anchorDateKey: string, days: readonly number[]): string {
  const daySet = new Set(days);
  for (let offset = 0; offset < 7; offset += 1) {
    const candidate = addCalendarDays(anchorDateKey, offset);
    const dow = parseLocalDateKey(candidate).getDay();
    if (daySet.has(dow)) {
      return candidate;
    }
  }
  return anchorDateKey;
}

function formatByDayRule(days: readonly number[]): string {
  const sorted = Array.from(new Set(days))
    .filter((d) => d >= 0 && d <= 6)
    .sort((a, b) => a - b);
  return sorted.map((d) => ICS_DAY_CODES[d]).join(',');
}

function buildEventLines(
  rule: ReminderRule,
  settings: NotificationSettings,
  anchorDateKey: string,
  dtStamp: string
): string[] {
  const startDateKey = findNextMatchingDateKey(anchorDateKey, rule.days);
  const startMinutes = parseTimeToMinutes(rule.time);
  const endMinutes = startMinutes + 10;
  const byDay = formatByDayRule(rule.days);
  const copy = getReminderCopy(rule, settings.tone, 'main');
  const uid = `terracast-${rule.id.replace(/[^a-zA-Z0-9_-]/g, '')}@terracast.local`;

  const lines: string[] = [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${formatIcsLocalDateTime(startDateKey, startMinutes)}`,
    `DTEND:${formatIcsLocalDateTime(startDateKey, endMinutes)}`,
    `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`,
    `SUMMARY:${escapeIcsText(`Terracast · ${rule.label}`)}`,
    `DESCRIPTION:${escapeIcsText(copy.body)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:PT0M',
    `DESCRIPTION:${escapeIcsText(`${rule.label} — ${copy.body}`)}`,
    'END:VALARM',
  ];

  // For Sleep Wind-Down with a prep lead time, attach a second early VALARM
  if (rule.kind === 'sleep_winddown' && rule.leadMinutes && rule.leadMinutes > 0) {
    const prepCopy = getReminderCopy(rule, settings.tone, 'prep');
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `TRIGGER:-PT${Math.floor(rule.leadMinutes)}M`,
      `DESCRIPTION:${escapeIcsText(`${prepCopy.title} — ${prepCopy.body}`)}`,
      'END:VALARM'
    );
  }

  lines.push('END:VEVENT');
  return lines;
}

/**
 * Generates a valid RFC-5545 `.ics` calendar file containing recurring VEVENTs and VALARMs
 * matching the user's currently enabled wellness reminders (zero backend, guaranteed OS alarm reliability).
 */
export function buildWellnessAlarmsIcs(
  settings: NotificationSettings,
  anchorDateKey: string
): { icsContent: string; eventCount: number } {
  const anchor = parseLocalDateKey(anchorDateKey);
  const dtStamp = `${anchor.getFullYear()}${pad2(anchor.getMonth() + 1)}${pad2(anchor.getDate())}T000000Z`;

  const enabledRules = settings.reminders.filter((r) => r.enabled && r.days.length > 0);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Terracast//Wellness Alarms//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Terracast Wellness Reminders',
  ];

  for (const rule of enabledRules) {
    lines.push(...buildEventLines(rule, settings, anchorDateKey, dtStamp));
  }

  lines.push('END:VCALENDAR');

  return {
    icsContent: `${lines.join('\r\n')}\r\n`,
    eventCount: enabledRules.length,
  };
}
