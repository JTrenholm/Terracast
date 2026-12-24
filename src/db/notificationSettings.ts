export type NotificationTone = 'cozy' | 'direct' | 'coach';

export type ReminderKind =
  | 'morning_checkin'
  | 'evening_checkin'
  | 'phone_off'
  | 'sleep_winddown'
  | 'custom';

export interface QuietHoursConfig {
  enabled: boolean;
  start: string; // "HH:MM" 24h local
  end: string; // "HH:MM" 24h local
}

export interface ReminderRule {
  id: string;
  kind: ReminderKind;
  label: string;
  enabled: boolean;
  time: string; // "HH:MM" 24h local
  days: number[]; // 0=Sun..6=Sat
  customMessage: string;
  leadMinutes?: number; // Sleep Wind-Down two-stage prep lead time (0 | 15 | 30 | 45)
  sessionDriftMinutes?: number | null; // Phone-Off continuous open-session drift timer (null | 15 | 30 | 45)
}

export interface NotificationSettings {
  masterEnabled: boolean;
  tone: NotificationTone;
  vibrate: boolean;
  quietHours: QuietHoursConfig;
  smartSkipCheckInIfLogged: boolean;
  reminders: ReminderRule[];
}

export const NOTIFICATION_SETTINGS_KEY = 'terracast_notification_settings_v1';
export const MAX_CUSTOM_REMINDERS = 3;

const ALL_DAYS: number[] = [0, 1, 2, 3, 4, 5, 6];
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidTimeHHMM(value: string): boolean {
  return TIME_RE.test(value);
}

export function isCoreReminderKind(kind: ReminderKind): boolean {
  return kind !== 'custom';
}

export function createDefaultNotificationSettings(): NotificationSettings {
  return {
    masterEnabled: false,
    tone: 'cozy',
    vibrate: true,
    quietHours: {
      enabled: true,
      start: '23:15',
      end: '06:45',
    },
    smartSkipCheckInIfLogged: true,
    reminders: [
      {
        id: 'core-morning-checkin',
        kind: 'morning_checkin',
        label: 'Morning Check-In',
        enabled: true,
        time: '08:00',
        days: [...ALL_DAYS],
        customMessage: '',
      },
      {
        id: 'core-evening-checkin',
        kind: 'evening_checkin',
        label: 'Evening Check-In',
        enabled: true,
        time: '20:45',
        days: [...ALL_DAYS],
        customMessage: '',
      },
      {
        id: 'core-phone-off',
        kind: 'phone_off',
        label: 'Get Off Phone Cutoff',
        enabled: true,
        time: '21:30',
        days: [...ALL_DAYS],
        customMessage: '',
        sessionDriftMinutes: null,
      },
      {
        id: 'core-sleep-winddown',
        kind: 'sleep_winddown',
        label: 'Sleep Wind-Down',
        enabled: true,
        time: '22:30',
        days: [...ALL_DAYS],
        customMessage: '',
        leadMinutes: 30,
      },
    ],
  };
}

export function createCustomReminder(label: string, time = '14:00'): ReminderRule {
  return {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'custom',
    label: label.trim() || 'Afternoon Pause',
    enabled: true,
    time: isValidTimeHHMM(time) ? time : '14:00',
    days: [...ALL_DAYS],
    customMessage: '',
  };
}

function sanitizeDays(raw: unknown, fallback: number[]): number[] {
  if (!Array.isArray(raw)) return [...fallback];
  const valid = Array.from(
    new Set(
      raw
        .map((n) => (typeof n === 'number' ? Math.floor(n) : NaN))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
    )
  ).sort((a, b) => a - b);
  return valid;
}

function sanitizeTone(raw: unknown): NotificationTone {
  if (raw === 'cozy' || raw === 'direct' || raw === 'coach') return raw;
  return 'cozy';
}

export function sanitizeNotificationSettings(raw: unknown): NotificationSettings {
  const defaults = createDefaultNotificationSettings();
  if (!raw || typeof raw !== 'object') return defaults;

  const obj = raw as Partial<NotificationSettings>;
  const rawQH = obj.quietHours as Partial<QuietHoursConfig> | undefined;

  const quietHours: QuietHoursConfig = {
    enabled: typeof rawQH?.enabled === 'boolean' ? rawQH.enabled : defaults.quietHours.enabled,
    start:
      typeof rawQH?.start === 'string' && isValidTimeHHMM(rawQH.start)
        ? rawQH.start
        : defaults.quietHours.start,
    end:
      typeof rawQH?.end === 'string' && isValidTimeHHMM(rawQH.end)
        ? rawQH.end
        : defaults.quietHours.end,
  };

  const incoming = Array.isArray(obj.reminders) ? obj.reminders : [];
  const coreByKind = new Map<ReminderKind, ReminderRule>();
  const customRules: ReminderRule[] = [];

  for (const item of incoming) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<ReminderRule>;
    const kind = r.kind;
    if (
      kind !== 'morning_checkin' &&
      kind !== 'evening_checkin' &&
      kind !== 'phone_off' &&
      kind !== 'sleep_winddown' &&
      kind !== 'custom'
    ) {
      continue;
    }

    const baseDefault = defaults.reminders.find((d) => d.kind === kind);
    const sanitized: ReminderRule = {
      id: typeof r.id === 'string' && r.id.trim() ? r.id : baseDefault?.id ?? `custom-${customRules.length}`,
      kind,
      label:
        typeof r.label === 'string' && r.label.trim()
          ? r.label.trim()
          : baseDefault?.label ?? 'Wellness Reminder',
      enabled: typeof r.enabled === 'boolean' ? r.enabled : baseDefault?.enabled ?? true,
      time:
        typeof r.time === 'string' && isValidTimeHHMM(r.time)
          ? r.time
          : baseDefault?.time ?? '14:00',
      days: sanitizeDays(r.days, baseDefault?.days ?? ALL_DAYS),
      customMessage: typeof r.customMessage === 'string' ? r.customMessage : '',
    };

    if (kind === 'sleep_winddown') {
      const lm = typeof r.leadMinutes === 'number' ? Math.floor(r.leadMinutes) : 30;
      sanitized.leadMinutes = [0, 15, 30, 45].includes(lm) ? lm : 30;
    }

    if (kind === 'phone_off') {
      const dm = r.sessionDriftMinutes;
      sanitized.sessionDriftMinutes =
        dm === 15 || dm === 30 || dm === 45 ? dm : null;
    }

    if (kind === 'custom') {
      if (customRules.length < MAX_CUSTOM_REMINDERS) {
        customRules.push(sanitized);
      }
    } else if (!coreByKind.has(kind)) {
      coreByKind.set(kind, sanitized);
    }
  }

  // Always preserve all 4 core slots in deterministic order + up to 3 custom reminders
  const mergedReminders: ReminderRule[] = [
    ...defaults.reminders.map((def) => coreByKind.get(def.kind) ?? def),
    ...customRules,
  ];

  return {
    masterEnabled: typeof obj.masterEnabled === 'boolean' ? obj.masterEnabled : defaults.masterEnabled,
    tone: sanitizeTone(obj.tone),
    vibrate: typeof obj.vibrate === 'boolean' ? obj.vibrate : defaults.vibrate,
    quietHours,
    smartSkipCheckInIfLogged:
      typeof obj.smartSkipCheckInIfLogged === 'boolean'
        ? obj.smartSkipCheckInIfLogged
        : defaults.smartSkipCheckInIfLogged,
    reminders: mergedReminders,
  };
}

export function loadNotificationSettings(): NotificationSettings {
  if (typeof window === 'undefined') return createDefaultNotificationSettings();
  try {
    const stored = window.localStorage.getItem(NOTIFICATION_SETTINGS_KEY);
    if (!stored) return createDefaultNotificationSettings();
    return sanitizeNotificationSettings(JSON.parse(stored));
  } catch {
    return createDefaultNotificationSettings();
  }
}

export function saveNotificationSettings(settings: NotificationSettings): NotificationSettings {
  const clean = sanitizeNotificationSettings(settings);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(NOTIFICATION_SETTINGS_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
  return clean;
}
