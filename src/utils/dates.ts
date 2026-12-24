/**
 * Timezone-safe local calendar date utilities.
 * Never uses Date.prototype.toISOString() for local date keys.
 */

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

/**
 * Returns local calendar date key `YYYY-MM-DD` using local Date getters.
 */
export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Parses a `YYYY-MM-DD` key into a local-noon Date to remain immune to DST transitions.
 */
export function parseLocalDateKey(dateKey: string): Date {
  const match = DATE_KEY_PATTERN.exec(dateKey);
  if (!match) {
    throw new Error(`Invalid date key format: "${dateKey}". Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

/**
 * Shifts a local `YYYY-MM-DD` key by `deltaDays` using noon-local Date math.
 */
export function addCalendarDays(dateKey: string, deltaDays: number): string {
  const base = parseLocalDateKey(dateKey);
  base.setDate(base.getDate() + deltaDays);
  return getLocalDateKey(base);
}

/**
 * Returns `n` consecutive calendar date keys ending on `endDateKey` (oldest -> newest).
 */
export function getLastNCalendarDays(endDateKey: string, n: number): string[] {
  if (n <= 0) return [];
  const days: string[] = [];
  for (let offset = n - 1; offset >= 0; offset -= 1) {
    days.push(addCalendarDays(endDateKey, -offset));
  }
  return days;
}

/**
 * Compares two `YYYY-MM-DD` keys lexicographically (-1 if a < b, 0 if equal, 1 if a > b).
 */
export function compareDateKeys(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * Formats a date key into a friendly header label, e.g., "Today · Dec 22" or "Sun, Dec 20".
 */
export function formatHeaderDate(dateKey: string, todayKey: string = getLocalDateKey()): string {
  const d = parseLocalDateKey(dateKey);
  const monthDay = `${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`;

  if (dateKey === todayKey) {
    return `Today · ${monthDay}`;
  }
  if (dateKey === addCalendarDays(todayKey, -1)) {
    return `Yesterday · ${monthDay}`;
  }
  const weekday = WEEKDAY_SHORT[d.getDay()];
  const currentYear = parseLocalDateKey(todayKey).getFullYear();
  if (d.getFullYear() !== currentYear) {
    return `${weekday}, ${monthDay}, ${d.getFullYear()}`;
  }
  return `${weekday}, ${monthDay}`;
}

const MONTH_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTH_KEY_PATTERN = /^(\d{4})-(\d{2})$/;

/**
 * Returns local `YYYY-MM` month key from a Date or `YYYY-MM-DD` date key.
 */
export function getLocalMonthKey(dateOrKey: Date | string = new Date()): string {
  if (typeof dateOrKey === 'string') {
    const match = DATE_KEY_PATTERN.exec(dateOrKey);
    if (match) {
      return `${match[1]}-${match[2]}`;
    }
    if (MONTH_KEY_PATTERN.test(dateOrKey)) {
      return dateOrKey;
    }
    throw new Error(`Invalid date or month key: "${dateOrKey}".`);
  }
  const year = dateOrKey.getFullYear();
  const month = dateOrKey.getMonth() + 1;
  return `${year}-${pad2(month)}`;
}

/**
 * Shifts a `YYYY-MM` month key by `deltaMonths` using safe mid-month local Date math.
 */
export function addCalendarMonths(monthKey: string, deltaMonths: number): string {
  const match = MONTH_KEY_PATTERN.exec(monthKey);
  if (!match) {
    throw new Error(`Invalid month key format: "${monthKey}". Expected YYYY-MM.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const d = new Date(year, month - 1 + deltaMonths, 15, 12, 0, 0, 0);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

/**
 * Formats a `YYYY-MM` month key like "December 2026".
 */
export function formatMonthTitle(monthKey: string): string {
  const match = MONTH_KEY_PATTERN.exec(monthKey);
  if (!match) return monthKey;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const monthName = MONTH_LONG[monthIndex] ?? match[2];
  return `${monthName} ${year}`;
}

/**
 * Compact label for timeline cards.
 */
export function formatTimelineDate(dateKey: string, todayKey: string = getLocalDateKey()): string {
  const d = parseLocalDateKey(dateKey);
  const monthDay = `${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`;
  if (dateKey === todayKey) return `Today, ${monthDay}`;
  if (dateKey === addCalendarDays(todayKey, -1)) return `Yesterday, ${monthDay}`;
  return `${WEEKDAY_SHORT[d.getDay()]}, ${monthDay}`;
}

/**
 * Formats a local YYYY-MM-DD key into an exact readable date like "Dec 23, 2026".
 */
export function formatReadableDate(dateKey: string): string {
  try {
    const d = parseLocalDateKey(dateKey);
    return `${MONTH_SHORT[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
  } catch {
    return dateKey;
  }
}

