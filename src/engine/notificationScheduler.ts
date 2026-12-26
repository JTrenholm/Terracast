import type {
  NotificationSettings,
  NotificationTone,
  QuietHoursConfig,
  ReminderKind,
  ReminderRule,
} from '../db/notificationSettings';
import { addCalendarDays, compareDateKeys } from '../utils/dates';
import { getActiveSwRegistration } from '../utils/swRegister';

export type NudgeRouteType = 'checkin' | 'phoneoff' | 'sleep';
export type NudgeStage = 'main' | 'prep' | 'drift' | 'snooze';

export interface FiredNudgeEvent {
  key: string;
  reminderId: string;
  kind: ReminderKind;
  stage: NudgeStage;
  nudgeType: NudgeRouteType;
  title: string;
  body: string;
  firedAt: number;
}

export interface SnoozedNudge {
  id: string;
  reminderId: string;
  kind: ReminderKind;
  nudgeType: NudgeRouteType;
  title: string;
  body: string;
  fireAt: number; // epoch ms
}

export type BrowserNotificationPermission =
  | 'granted'
  | 'denied'
  | 'default'
  | 'unsupported'
  | 'sandboxed';

export const FIRED_NUDGES_STORAGE_KEY = 'terracast_fired_nudges_v1';
export const SNOOZED_NUDGES_STORAGE_KEY = 'terracast_snoozed_nudges_v1';

const CATCHUP_WINDOW_MINUTES = 15;

export function parseHHMMToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return Math.max(0, Math.min(23 * 60 + 59, Math.floor(h) * 60 + Math.floor(m)));
}

/**
 * Correctly evaluates local minutes since midnight against Quiet Hours,
 * including midnight-spanning windows such as 23:15 -> 06:45 (start > end).
 */
export function isWithinQuietHours(
  currentMinutes: number,
  quietHours: QuietHoursConfig
): boolean {
  if (!quietHours.enabled) return false;
  const start = parseHHMMToMinutes(quietHours.start);
  const end = parseHHMMToMinutes(quietHours.end);
  if (start === end) return false;
  if (start < end) {
    return currentMinutes >= start && currentMinutes < end;
  }
  // Spans midnight (e.g. 23:15..06:45)
  return currentMinutes >= start || currentMinutes < end;
}

export function kindToNudgeRoute(kind: ReminderKind): NudgeRouteType {
  if (kind === 'phone_off') return 'phoneoff';
  if (kind === 'sleep_winddown') return 'sleep';
  return 'checkin';
}

export function getToneSamplePreview(tone: NotificationTone): string {
  if (tone === 'cozy') {
    return '“Camp lanterns are dimming. Set the phone aside and let your eyes rest.”';
  }
  if (tone === 'direct') {
    return '“Phone-off cutoff reached. Close screens now.”';
  }
  return '“Tomorrow’s Mental score starts in the next 30 minutes. Lock in your sleep window.”';
}

export function getReminderCopy(
  rule: ReminderRule,
  tone: NotificationTone,
  stage: 'main' | 'prep' | 'drift'
): { title: string; body: string } {
  const custom = rule.customMessage.trim();

  if (stage === 'drift') {
    const driftMins = rule.sessionDriftMinutes ?? 30;
    const body =
      custom ||
      (tone === 'cozy'
        ? `You've been looking at the screen for ${driftMins} minutes. Step away and let your eyes soften.`
        : tone === 'direct'
          ? `${driftMins}m screen session reached. Put the phone down.`
          : `You've been in-app for ${driftMins}m—protect your Mental clarity with a 2-minute reset away from screens.`);
    return { title: 'Screen Drift Check', body };
  }

  if (rule.kind === 'sleep_winddown' && stage === 'prep') {
    const lead = rule.leadMinutes ?? 30;
    const body =
      custom ||
      (tone === 'cozy'
        ? `The cabin hearth is banking down in ${lead} minutes. Start wrapping up your night.`
        : tone === 'direct'
          ? `Bedtime in ${lead} minutes. Begin sleep wind-down now.`
          : `Tomorrow's Mental score starts in the next ${lead} minutes. Wrap up and lock in your sleep window.`);
    return { title: `${rule.label} · Prep`, body };
  }

  if (custom) {
    return { title: rule.label, body: custom };
  }

  if (rule.kind === 'morning_checkin') {
    const body =
      tone === 'cozy'
        ? 'Morning light is reaching the terrarium. Take 10 seconds to tune your pillars.'
        : tone === 'direct'
          ? 'Morning check-in. Log P/M/S in 10 seconds.'
          : 'A 10-second morning check-in anchors your habits and keeps your rolling signal sharp.';
    return { title: rule.label, body };
  }

  if (rule.kind === 'evening_checkin') {
    const body =
      tone === 'cozy'
        ? 'Evening lanterns are lit. Close the loop on today’s habits and one honest line.'
        : tone === 'direct'
          ? 'Evening check-in. Score today’s pillars and finish habits.'
          : 'Capture today’s vitals before bed so tomorrow’s lag insights stay accurate.';
    return { title: rule.label, body };
  }

  if (rule.kind === 'phone_off') {
    const body =
      tone === 'cozy'
        ? 'Camp lanterns are dimming. Set the phone aside and let your eyes rest.'
        : tone === 'direct'
          ? 'Phone-off cutoff reached. Close screens now.'
          : 'Stepping off screens now protects your sleep latency and tomorrow’s focus.';
    return { title: rule.label, body };
  }

  if (rule.kind === 'sleep_winddown') {
    const body =
      tone === 'cozy'
        ? 'The cabin hearth is banked for the night. Plug your phone in across the room.'
        : tone === 'direct'
          ? 'Sleep anchor reached. Lights out and phone down.'
          : 'Locking in your Sleep Window is one of your strongest next-day Mental levers.';
    return { title: rule.label, body };
  }

  // Custom wellness reminder
  const body =
    tone === 'cozy'
      ? `A quiet moment for "${rule.label}". Step gently back into your rhythm.`
      : tone === 'direct'
        ? `Reminder: ${rule.label}.`
        : `Small reps compound—take 2 minutes for "${rule.label}" right now.`;
  return { title: rule.label, body };
}

export function pruneFiredNudgesMap(
  map: Record<string, number>,
  todayKey: string
): Record<string, number> {
  const cutoffDate = addCalendarDays(todayKey, -7);
  const next: Record<string, number> = {};
  for (const [key, ts] of Object.entries(map)) {
    const datePrefix = key.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(datePrefix)) {
      if (compareDateKeys(datePrefix, cutoffDate) >= 0) {
        next[key] = ts;
      }
    }
  }
  return next;
}

export function loadFiredNudgesMap(todayKey: string): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(FIRED_NUDGES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    if (!parsed || typeof parsed !== 'object') return {};
    return pruneFiredNudgesMap(parsed, todayKey);
  } catch {
    return {};
  }
}

export function saveFiredNudgesMap(map: Record<string, number>, todayKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    const pruned = pruneFiredNudgesMap(map, todayKey);
    window.localStorage.setItem(FIRED_NUDGES_STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    // Ignore storage restrictions
  }
}

export function loadSnoozedNudges(): SnoozedNudge[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SNOOZED_NUDGES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SnoozedNudge[]) : [];
  } catch {
    return [];
  }
}

export function saveSnoozedNudges(list: SnoozedNudge[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SNOOZED_NUDGES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage restrictions
  }
}

export function createSnoozedNudge(
  event: Pick<FiredNudgeEvent, 'reminderId' | 'kind' | 'nudgeType' | 'title' | 'body'>,
  minutes: 15 | 30,
  nowMs = Date.now()
): SnoozedNudge {
  return {
    id: `snooze-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    reminderId: event.reminderId,
    kind: event.kind,
    nudgeType: event.nudgeType,
    title: event.title,
    body: event.body,
    fireAt: nowMs + minutes * 60_000,
  };
}

export interface EvaluateRemindersInput {
  settings: NotificationSettings;
  now: Date;
  todayKey: string;
  todayHasVitalsLogged: boolean;
  todayHasAmLogged?: boolean;
  todayHasPmLogged?: boolean;
  firedMap: Record<string, number>;
  snoozes: readonly SnoozedNudge[];
  sessionOpenMinutes?: number;
}

export interface EvaluateRemindersOutput {
  dueEvents: FiredNudgeEvent[];
  newlyMarkedKeys: string[];
  consumedSnoozeIds: string[];
}

/**
 * Pure, deterministic scheduler evaluation:
 * - Respects local day-of-week & local minutes since midnight
 * - Applies midnight-spanning Quiet Hours with explicit Sleep Wind-Down Exemption
 * - Applies Smart Suppression for check-in nudges when vitals are already logged today
 * - Prevents duplicate spam via YYYY-MM-DD:<reminderId>:<stage> keys
 * - Handles two-stage Sleep Wind-Down (prep + bedtime), Phone-Off session drift, and Snoozes
 */
export function evaluateDueReminders(
  input: EvaluateRemindersInput
): EvaluateRemindersOutput {
  const {
    settings,
    now,
    todayKey,
    todayHasVitalsLogged,
    todayHasAmLogged,
    todayHasPmLogged,
    firedMap,
    snoozes,
    sessionOpenMinutes = 0,
  } = input;

  const amLogged = todayHasAmLogged ?? todayHasVitalsLogged;
  const pmLogged = todayHasPmLogged ?? todayHasVitalsLogged;

  const dueEvents: FiredNudgeEvent[] = [];
  const newlyMarkedKeys: string[] = [];
  const consumedSnoozeIds: string[] = [];

  if (!settings.masterEnabled) {
    return { dueEvents, newlyMarkedKeys, consumedSnoozeIds };
  }

  const nowMs = now.getTime();
  const currentDow = now.getDay();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const inQuiet = isWithinQuietHours(currentMinutes, settings.quietHours);

  // 1. Evaluate due snoozed nudges
  for (const s of snoozes) {
    if (nowMs >= s.fireAt) {
      consumedSnoozeIds.push(s.id);
      if (inQuiet && s.kind !== 'sleep_winddown') {
        continue;
      }
      dueEvents.push({
        key: `${todayKey}:${s.reminderId}:snooze:${s.id}`,
        reminderId: s.reminderId,
        kind: s.kind,
        stage: 'snooze',
        nudgeType: s.nudgeType,
        title: `${s.title} (Snoozed)`,
        body: s.body,
        firedAt: nowMs,
      });
    }
  }

  // 2. Evaluate scheduled wellness reminders
  for (const rule of settings.reminders) {
    if (!rule.enabled) continue;
    if (!rule.days.includes(currentDow)) continue;

    // Sleep Exemption Rule: sleep_winddown always respects its own bedtime even if Quiet Hours starts slightly earlier
    const blockedByQuiet = inQuiet && rule.kind !== 'sleep_winddown';
    if (blockedByQuiet) continue;

    const targetMinutes = parseHHMMToMinutes(rule.time);
    const isCheckIn = rule.kind === 'morning_checkin' || rule.kind === 'evening_checkin';

    // Two-stage Sleep Wind-Down prep ping (e.g., 22:00 when bedtime is 22:30 and leadMinutes=30)
    if (rule.kind === 'sleep_winddown' && rule.leadMinutes && rule.leadMinutes > 0) {
      const prepMinutes = targetMinutes - rule.leadMinutes;
      if (prepMinutes >= 0) {
        const prepKey = `${todayKey}:${rule.id}:prep`;
        const prepWindowEnd = Math.min(targetMinutes - 1, prepMinutes + CATCHUP_WINDOW_MINUTES);
        if (
          currentMinutes >= prepMinutes &&
          currentMinutes <= prepWindowEnd &&
          !firedMap[prepKey]
        ) {
          const copy = getReminderCopy(rule, settings.tone, 'prep');
          newlyMarkedKeys.push(prepKey);
          dueEvents.push({
            key: prepKey,
            reminderId: rule.id,
            kind: rule.kind,
            stage: 'prep',
            nudgeType: 'sleep',
            title: copy.title,
            body: copy.body,
            firedAt: nowMs,
          });
        }
      }
    }

    // Main scheduled trigger within a clean 15-minute catch-up window
    const mainKey = `${todayKey}:${rule.id}:main`;
    if (
      currentMinutes >= targetMinutes &&
      currentMinutes <= targetMinutes + CATCHUP_WINDOW_MINUTES &&
      !firedMap[mainKey]
    ) {
      newlyMarkedKeys.push(mainKey);

      // Slot-Aware Smart Suppression:
      // - morning_checkin skips only if AM check-in is already logged today
      // - evening_checkin skips only if PM check-in is already logged today (so logging AM never mutes evening)
      if (isCheckIn && settings.smartSkipCheckInIfLogged) {
        if (rule.kind === 'morning_checkin' && amLogged) {
          continue;
        }
        if (rule.kind === 'evening_checkin' && pmLogged) {
          continue;
        }
      }

      const copy = getReminderCopy(rule, settings.tone, 'main');
      dueEvents.push({
        key: mainKey,
        reminderId: rule.id,
        kind: rule.kind,
        stage: 'main',
        nudgeType: kindToNudgeRoute(rule.kind),
        title: copy.title,
        body: copy.body,
        firedAt: nowMs,
      });
    }

    // Optional continuous session-drift guard on Phone-Off rule
    if (
      rule.kind === 'phone_off' &&
      rule.sessionDriftMinutes &&
      rule.sessionDriftMinutes > 0 &&
      sessionOpenMinutes >= rule.sessionDriftMinutes
    ) {
      const bucket = Math.floor(sessionOpenMinutes / rule.sessionDriftMinutes);
      const driftKey = `${todayKey}:${rule.id}:drift-${bucket}`;
      if (!firedMap[driftKey]) {
        newlyMarkedKeys.push(driftKey);
        const copy = getReminderCopy(rule, settings.tone, 'drift');
        dueEvents.push({
          key: driftKey,
          reminderId: rule.id,
          kind: rule.kind,
          stage: 'drift',
          nudgeType: 'phoneoff',
          title: copy.title,
          body: copy.body,
          firedAt: nowMs,
        });
      }
    }
  }

  return { dueEvents, newlyMarkedKeys, consumedSnoozeIds };
}

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getNotificationPermissionState(): BrowserNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  const perm = Notification.permission;
  if (perm === 'granted') return 'granted';
  if (perm === 'denied') return isRunningInIframe() ? 'sandboxed' : 'denied';
  return isRunningInIframe() ? 'sandboxed' : 'default';
}

export async function requestOsNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') return 'granted';
    if (result === 'denied') return isRunningInIframe() ? 'sandboxed' : 'denied';
    return isRunningInIframe() ? 'sandboxed' : 'default';
  } catch {
    return isRunningInIframe() ? 'sandboxed' : 'denied';
  }
}

/**
 * 3-Tier Iframe-Safe Delivery:
 * 1. Service Worker registration.showNotification (if granted + SW active)
 * 2. Fallback window.Notification (if granted)
 * 3. Always emits the sleek In-App Wellness Banner callback so preview iframes & browsers never miss nudges
 */
export async function deliverWellnessNudge(
  event: FiredNudgeEvent,
  settings: NotificationSettings,
  onInAppBanner: (event: FiredNudgeEvent) => void
): Promise<void> {
  // Tier 3 (Always deliver clean in-app banner)
  onInAppBanner(event);

  if (settings.vibrate && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([70]);
    } catch {
      // Ignore browser haptic blocks
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const tag = `terracast-${event.reminderId}-${event.stage}`;
  try {
    const swReg =
      getActiveSwRegistration() ??
      ('serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined);

    if (swReg && typeof swReg.showNotification === 'function') {
      const options: NotificationOptions & { vibrate?: number[] } = {
        body: event.body,
        tag,
        icon: './pwa-192x192.png',
        badge: './icon.svg',
        data: { nudgeType: event.nudgeType },
      };
      if (settings.vibrate) {
        options.vibrate = [100, 50, 100];
      }
      await swReg.showNotification(event.title, options);
      return;
    }

    // Tier 2 fallback
    new Notification(event.title, {
      body: event.body,
      tag,
      icon: './pwa-192x192.png',
    });
  } catch {
    // Gracefully swallow iframe/sandbox Notification constructor errors
  }
}

export function buildTestNudgeEvent(
  settings: NotificationSettings,
  kind: 'morning_checkin' | 'phone_off' | 'sleep_winddown'
): FiredNudgeEvent {
  const rule =
    settings.reminders.find((r) => r.kind === kind) ??
    settings.reminders[0];
  const copy = getReminderCopy(rule, settings.tone, 'main');
  const nowMs = Date.now();
  return {
    key: `test:${kind}:${nowMs}`,
    reminderId: rule.id,
    kind: rule.kind,
    stage: 'main',
    nudgeType: kindToNudgeRoute(kind),
    title: copy.title,
    body: copy.body,
    firedAt: nowMs,
  };
}
