import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Contrast,
  Database,
  Download,
  Eye,
  FlaskConical,
  Lock,
  Moon,
  PhoneOff,
  Plus,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sun,
  Sunset,
  Trash2,
  X,
} from 'lucide-react';
import {
  createCustomReminder,
  MAX_CUSTOM_REMINDERS,
  type NotificationSettings,
  type NotificationTone,
  type ReminderKind,
  type ReminderRule,
} from '../db/notificationSettings';
import {
  COMPANION_SPECIES_OPTIONS,
  getCompanionBondTier,
  isValidCampName,
  isValidCompanionName,
  type UserProfile,
} from '../db/profileStore';
import { runSelfDiagnostics, type DiagnosticsReport } from '../engine/diagnostics';
import {
  getToneSamplePreview,
  parseHHMMToMinutes,
  type BrowserNotificationPermission,
} from '../engine/notificationScheduler';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { CompanionSpecies } from '../types/models';
import { buildWellnessAlarmsIcs } from '../utils/icsExport';
import { triggerFileDownload } from '../utils/export';
import { CompanionSpeciesIcon } from './CompanionSpeciesIcon';
import type { CurtainMode } from './WellnessCurtain';

interface SettingsDrawerProps {
  isOpen: boolean;
  todayKey: string;
  profile: UserProfile;
  settings: NotificationSettings;
  permissionState: BrowserNotificationPermission;
  bwPreview: boolean;
  devMode: boolean;
  hasDemoData: boolean;
  sandboxEnabled: boolean;
  focusSection?: 'sleep' | null;
  onClearFocusSection?: () => void;
  onClose: () => void;
  onUpdateProfile: (next: UserProfile) => void;
  onUpdateSettings: (next: NotificationSettings) => void;
  onToggleBwPreview: (enabled: boolean) => void;
  onSetDevMode: (enabled: boolean) => void;
  onLoadDemoData: () => Promise<{
    logsAdded: number;
    journalsAdded: number;
    goalsAdded: number;
    experimentsAdded: number;
  }>;
  onClearDemoData: () => Promise<{
    logsRemoved: number;
    journalsRemoved: number;
    goalsRemoved: number;
    experimentsRemoved: number;
  }>;
  onRequestPermission: () => Promise<void>;
  onTestCheckIn: () => void;
  onPreviewCurtain: (mode: CurtainMode) => void;
  onPreviewInstallGate: () => void;
  onReplayTour: () => void;
  onToggleSandbox: (enabled: boolean) => void;
}

const WEEKDAY_LABELS: ReadonlyArray<{ idx: number; short: string; name: string }> = [
  { idx: 0, short: 'S', name: 'Sunday' },
  { idx: 1, short: 'M', name: 'Monday' },
  { idx: 2, short: 'T', name: 'Tuesday' },
  { idx: 3, short: 'W', name: 'Wednesday' },
  { idx: 4, short: 'T', name: 'Thursday' },
  { idx: 5, short: 'F', name: 'Friday' },
  { idx: 6, short: 'S', name: 'Saturday' },
];

const TONE_OPTIONS: ReadonlyArray<{ id: NotificationTone; label: string }> = [
  { id: 'cozy', label: 'Cozy' },
  { id: 'direct', label: 'Direct' },
  { id: 'coach', label: 'Coach' },
];

const LEAD_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0, label: 'Off' },
  { value: 15, label: '15m' },
  { value: 30, label: '30m' },
  { value: 45, label: '45m' },
];

const DRIFT_OPTIONS: ReadonlyArray<{ value: number | null; label: string }> = [
  { value: null, label: 'Off' },
  { value: 15, label: '15m' },
  { value: 30, label: '30m' },
  { value: 45, label: '45m' },
];

function formatMinutesHHMM(totalMins: number): string {
  const safe = ((totalMins % 1440) + 1440) % 1440;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getRuleIcon(kind: ReminderKind) {
  if (kind === 'morning_checkin') return Sun;
  if (kind === 'evening_checkin') return Sunset;
  if (kind === 'phone_off') return PhoneOff;
  if (kind === 'sleep_winddown') return Moon;
  return Clock;
}

function permissionBadgeLabel(state: BrowserNotificationPermission): string {
  if (state === 'granted') return 'OS Alerts: Allowed';
  if (state === 'default') return 'OS Alerts: Not Enabled';
  return 'OS Alerts: Blocked / Preview Sandbox';
}

function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
  testId,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      data-testid={testId}
      onClick={() => onChange(!checked)}
      className={`inline-flex items-center gap-1.5 min-h-[32px] rounded-full border-2 px-2 py-0.5 font-mono text-[10px] font-bold transition-colors shrink-0 ${
        checked
          ? 'border-[#EFECE4] bg-[#EFECE4] text-[#131715]'
          : 'border-[#47544C] bg-[#111513] text-[#9AA49C]'
      }`}
    >
      <span
        className={`h-2.5 w-2.5 rounded-full transition-colors ${
          checked ? 'bg-[#131715]' : 'bg-[#647269]'
        }`}
      />
      <span>{checked ? 'ON' : 'OFF'}</span>
    </button>
  );
}

export function SettingsDrawer({
  isOpen,
  todayKey,
  profile,
  settings,
  permissionState,
  bwPreview,
  devMode,
  hasDemoData,
  sandboxEnabled,
  focusSection,
  onClearFocusSection,
  onClose,
  onUpdateProfile,
  onUpdateSettings,
  onToggleBwPreview,
  onSetDevMode,
  onLoadDemoData,
  onClearDemoData,
  onRequestPermission,
  onTestCheckIn,
  onPreviewCurtain,
  onPreviewInstallGate,
  onReplayTour,
  onToggleSandbox,
}: SettingsDrawerProps) {
  const { isStandalone, isInstallable, install } = usePWAInstall();
  const [campNameInput, setCampNameInput] = useState(profile.campName);
  const [campSavedNotice, setCampSavedNotice] = useState(false);
  const [companionNameInput, setCompanionNameInput] = useState(profile.companion.name);
  const [companionSavedNotice, setCompanionSavedNotice] = useState(false);
  const [addingCustom, setAddingCustom] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newTime, setNewTime] = useState('14:30');
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [requestingPerm, setRequestingPerm] = useState(false);
  const [qaOpen, setQaOpen] = useState(false);
  const [diagReport, setDiagReport] = useState<DiagnosticsReport | null>(null);
  const [diagDetailsOpen, setDiagDetailsOpen] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);
  const [devToast, setDevToast] = useState<string | null>(null);
  const [highlightSleep, setHighlightSleep] = useState(false);
  const sleepAnchorRef = useRef<HTMLDivElement | null>(null);
  const versionTapsRef = useRef<number[]>([]);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCampNameInput(profile.campName);
      setCampSavedNotice(false);
      setCompanionNameInput(profile.companion.name);
      setCompanionSavedNotice(false);
    }
  }, [isOpen, profile.campName, profile.companion.name]);

  useEffect(() => {
    if (!isOpen || focusSection !== 'sleep') return;
    setHighlightSleep(true);
    const scrollTimer = window.setTimeout(() => {
      sleepAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      onClearFocusSection?.();
    }, 80);
    const clearRingTimer = window.setTimeout(() => setHighlightSleep(false), 2600);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearRingTimer);
    };
  }, [isOpen, focusSection, onClearFocusSection]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  if (!isOpen) return null;

  const handleVersionTap = () => {
    if (devMode) return;
    const now = Date.now();
    const recent = versionTapsRef.current.filter((ts) => now - ts <= 3000);
    recent.push(now);
    versionTapsRef.current = recent;

    if (recent.length >= 7) {
      versionTapsRef.current = [];
      onSetDevMode(true);
      setQaOpen(true);
      setDevToast('Developer tools unlocked');
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setDevToast(null);
      }, 3000);
    }
  };

  const handleVaultLoadDemo = async () => {
    setDemoBusy(true);
    setDemoNotice(null);
    try {
      const res = await onLoadDemoData();
      setDemoNotice(
        `Loaded ${res.logsAdded} demo days, ${res.journalsAdded} journals, ${res.goalsAdded} goals, and ${res.experimentsAdded} trial (real data untouched).`
      );
    } catch (err) {
      setDemoNotice(err instanceof Error ? err.message : 'Unable to load demo dataset.');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleVaultClearDemo = async () => {
    setDemoBusy(true);
    setDemoNotice(null);
    try {
      const res = await onClearDemoData();
      setDemoNotice(
        `Cleared ${res.logsRemoved} demo days, ${res.journalsRemoved} journals, ${res.goalsRemoved} goals, and ${res.experimentsRemoved} trial.`
      );
    } catch (err) {
      setDemoNotice(err instanceof Error ? err.message : 'Unable to clear demo data.');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleLockDevTools = () => {
    if (sandboxEnabled) {
      onToggleSandbox(false);
    }
    setQaOpen(false);
    setDemoNotice(null);
    onSetDevMode(false);
  };

  const customCount = settings.reminders.filter((r) => r.kind === 'custom').length;
  const canAddCustom = customCount < MAX_CUSTOM_REMINDERS;
  const companionBond = getCompanionBondTier(profile.companion.bondPoints);

  const handleSaveCampName = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidCampName(campNameInput)) return;
    onUpdateProfile({
      ...profile,
      campName: campNameInput.trim(),
    });
    setCampSavedNotice(true);
    window.setTimeout(() => setCampSavedNotice(false), 2000);
  };

  const handleSelectCompanionSpecies = (species: CompanionSpecies) => {
    onUpdateProfile({
      ...profile,
      companion: {
        ...profile.companion,
        species,
      },
    });
  };

  const handleSaveCompanionName = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidCompanionName(companionNameInput)) return;
    onUpdateProfile({
      ...profile,
      companion: {
        ...profile.companion,
        name: companionNameInput.trim(),
      },
    });
    setCompanionSavedNotice(true);
    window.setTimeout(() => setCompanionSavedNotice(false), 2000);
  };

  const updateReminder = (id: string, patch: Partial<ReminderRule>) => {
    onUpdateSettings({
      ...settings,
      reminders: settings.reminders.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const toggleDay = (rule: ReminderRule, dayIdx: number) => {
    const exists = rule.days.includes(dayIdx);
    const nextDays = exists
      ? rule.days.filter((d) => d !== dayIdx)
      : [...rule.days, dayIdx].sort((a, b) => a - b);
    updateReminder(rule.id, { days: nextDays });
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newLabel.trim();
    if (!clean || !canAddCustom) return;
    const rule = createCustomReminder(clean, newTime);
    onUpdateSettings({
      ...settings,
      reminders: [...settings.reminders, rule],
    });
    setNewLabel('');
    setNewTime('14:30');
    setAddingCustom(false);
  };

  const handleDeleteCustom = (id: string) => {
    onUpdateSettings({
      ...settings,
      reminders: settings.reminders.filter((r) => r.id !== id),
    });
  };

  const handleEnableOsAlerts = async () => {
    setRequestingPerm(true);
    try {
      await onRequestPermission();
    } finally {
      setRequestingPerm(false);
    }
  };

  const handleExportIcs = () => {
    const { icsContent, eventCount } = buildWellnessAlarmsIcs(settings, todayKey);
    if (eventCount === 0) {
      setExportNotice('Enable at least one reminder with active weekdays before exporting.');
      return;
    }
    triggerFileDownload(
      `terracast-wellness-alarms-${todayKey}.ics`,
      icsContent,
      'text/calendar;charset=utf-8'
    );
    setExportNotice(
      `Exported ${eventCount} recurring calendar ${eventCount === 1 ? 'alarm' : 'alarms'} (.ics). Import once into Google or Samsung Calendar.`
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Notification and Wellness Settings"
      data-testid="settings-drawer"
      className="fixed inset-0 z-40 flex justify-center bg-black/75"
    >
      <div className="relative flex h-[100dvh] w-full max-w-[480px] flex-col bg-[#131715] text-[#EFECE4] sm:border-x sm:border-[#2A342E]">
        {/* Sticky Drawer Header with iOS safe-area inset */}
        <div className="shrink-0 pt-[env(safe-area-inset-top)] border-b border-[#26302A] bg-[#131715]">
          <div className="flex items-center justify-between gap-2 h-14 px-4">
            <div className="flex items-center gap-2 min-w-0">
              <Bell className="w-4 h-4 text-[#EFECE4] shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold tracking-tight text-[#EFECE4] truncate">
                Settings &amp; Wellness Alerts
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              data-testid="close-settings-drawer-btn"
              className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-[#2F3B34] bg-[#1B211E] text-[#CBD3C9] hover:border-[#EFECE4] hover:text-[#EFECE4] shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable Settings Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-4">
          {/* 0. Camp Profile & App Install */}
          <section
            aria-label="Camp profile and app install"
            data-testid="settings-camp-profile-section"
            className="rounded-2xl border border-[#2C3630] bg-[#1B211E] p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A8B0A6]">
                Camp Profile &amp; App Install
              </h3>
              <span
                data-testid="settings-pwa-status-pill"
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                  isStandalone
                    ? 'border-[#EFECE4] bg-[#EFECE4] text-[#131715]'
                    : 'border-dashed border-[#5B6860] bg-[#131715] text-[#CBD3C9]'
                }`}
              >
                {isStandalone ? (
                  <>
                    <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                    <span>Installed App (Standalone)</span>
                  </>
                ) : (
                  <>
                    <Smartphone className="w-3 h-3" aria-hidden="true" />
                    <span>Browser Preview</span>
                  </>
                )}
              </span>
            </div>

            {/* Inline Camp Name Editor */}
            <form onSubmit={handleSaveCampName} className="space-y-1.5">
              <label
                htmlFor="settings-camp-name"
                className="block text-xs font-medium text-[#EFECE4]"
              >
                Camp Name
              </label>
              <div className="flex gap-2">
                <input
                  id="settings-camp-name"
                  type="text"
                  maxLength={32}
                  value={campNameInput}
                  onChange={(e) => setCampNameInput(e.target.value)}
                  placeholder="Enter your camp name..."
                  data-testid="settings-camp-name-input"
                  className="min-w-0 flex-1 min-h-[38px] rounded-xl border border-[#35423A] bg-[#131715] px-3 text-xs text-[#EFECE4] placeholder:text-[#717D74] focus:border-[#EFECE4] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!isValidCampName(campNameInput) || campNameInput.trim() === profile.campName}
                  data-testid="settings-camp-name-save-btn"
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#EFECE4] bg-[#EFECE4] px-3 text-xs font-semibold text-[#131715] hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                >
                  {campSavedNotice ? (
                    <>
                      <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <span>Save</span>
                  )}
                </button>
              </div>
            </form>

            {/* Named Terrarium Companion Editor & Permanent Bond Tier */}
            <div className="space-y-2.5 pt-3 border-t border-[#26302A]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#EFECE4]">Terrarium Companion</span>
                <span
                  data-testid="settings-companion-bond-badge"
                  className="inline-flex items-center gap-1 rounded-md border border-[#EFECE4] bg-[#EFECE4] px-2 py-0.5 font-mono text-[10px] font-bold text-[#131715]"
                >
                  <span>{companionBond.label}</span>
                  <span className="tabular-nums">· {profile.companion.bondPoints} pts</span>
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="Companion species"
                className="grid grid-cols-2 gap-1.5"
              >
                {COMPANION_SPECIES_OPTIONS.map((opt) => {
                  const active = profile.companion.species === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`settings-companion-species-${opt.id}`}
                      onClick={() => handleSelectCompanionSpecies(opt.id)}
                      className={`flex items-center gap-2 rounded-xl border-2 px-2.5 py-1.5 text-left transition-colors ${
                        active
                          ? 'border-[#EFECE4] bg-[#EFECE4] text-[#131715]'
                          : 'border-[#313D36] bg-[#131715] text-[#CBD3C9] hover:border-[#6A786F]'
                      }`}
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                          active
                            ? 'border-[#131715]/25 bg-[#131715]'
                            : 'border-[#2E3A33] bg-[#1B211E]'
                        }`}
                      >
                        <CompanionSpeciesIcon species={opt.id} className="w-4 h-4" />
                      </span>
                      <span className="text-xs font-semibold truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleSaveCompanionName} className="flex gap-2">
                <input
                  type="text"
                  maxLength={20}
                  value={companionNameInput}
                  onChange={(e) => setCompanionNameInput(e.target.value)}
                  placeholder="Companion name (e.g., Pip)"
                  aria-label="Companion name"
                  data-testid="settings-companion-name-input"
                  className="min-w-0 flex-1 min-h-[38px] rounded-xl border border-[#35423A] bg-[#131715] px-3 text-xs text-[#EFECE4] placeholder:text-[#717D74] focus:border-[#EFECE4] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={
                    !isValidCompanionName(companionNameInput) ||
                    companionNameInput.trim() === profile.companion.name
                  }
                  data-testid="settings-companion-name-save-btn"
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#EFECE4] bg-[#EFECE4] px-3 text-xs font-semibold text-[#131715] hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                >
                  {companionSavedNotice ? (
                    <>
                      <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <span>Save</span>
                  )}
                </button>
              </form>

              <p className="text-[11px] text-[#9AA49C]">
                Permanent bond ({companionBond.label})—never resets. Checking in, journaling,
                completing habits, or tapping {profile.companion.name} gently deepens it.
              </p>
            </div>

            {/* Install App CTA (when browser provides native prompt) */}
            {!isStandalone && isInstallable && (
              <button
                type="button"
                onClick={() => void install()}
                data-testid="settings-install-app-btn"
                className="w-full flex min-h-[42px] items-center justify-center gap-2 rounded-xl border-2 border-[#EFECE4] bg-[#EFECE4] px-3.5 text-xs font-semibold text-[#131715] hover:bg-white"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Install Terracast App</span>
              </button>
            )}

            {/* Replay Personalization Tour */}
            <div className="grid grid-cols-1 gap-2 pt-2 border-t border-[#26302A]">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onReplayTour();
                }}
                data-testid="replay-tour-btn"
                className="flex min-h-[40px] w-full items-center justify-between rounded-xl border border-[#35423A] bg-[#131715] px-3.5 text-xs font-medium text-[#EFECE4] hover:border-[#EFECE4]"
              >
                <span className="inline-flex items-center gap-2">
                  <RotateCcw className="w-3.5 h-3.5 text-[#CBD3C9]" aria-hidden="true" />
                  <span>Replay Personalization Tour</span>
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#9AA49C]">
                  <Compass className="w-3 h-3" aria-hidden="true" />
                  <span>Safe</span>
                </span>
              </button>
            </div>
          </section>

          {/* 0.5 Display Preferences */}
          <section
            aria-label="Display preferences"
            data-testid="settings-display-section"
            className="rounded-2xl border border-[#2C3630] bg-[#1B211E] p-4 space-y-3"
          >
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A8B0A6]">
              Display
            </h3>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#344139] bg-[#131715] text-[#EFECE4]">
                  <Contrast className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#EFECE4]">Minimalist B&amp;W Mode</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#A8B0A6]">
                    Crisp grayscale palette across the terrarium, habits, and analytics.
                  </p>
                </div>
              </div>
              <ToggleSwitch
                checked={bwPreview}
                onChange={onToggleBwPreview}
                ariaLabel="Toggle Minimalist B&W Mode"
                testId="bw-preview-toggle"
              />
            </div>
          </section>

          {/* 1. Status & Permission Card */}
          <section
            aria-label="Notification status and permissions"
            className="rounded-2xl border border-[#2C3630] bg-[#1B211E] p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#EFECE4]">Wellness Notifications</p>
                <p className="mt-0.5 text-xs text-[#A8B0A6]">
                  100% local on-device reminders—zero server tracking.
                </p>
              </div>
              <ToggleSwitch
                checked={settings.masterEnabled}
                onChange={(masterEnabled) => onUpdateSettings({ ...settings, masterEnabled })}
                ariaLabel="Toggle wellness notifications master switch"
                testId="master-notifications-toggle"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#26302A]">
              <span
                data-testid="os-permission-badge"
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-medium ${
                  permissionState === 'granted'
                    ? 'border-[#EFECE4] bg-[#EFECE4] text-[#131715]'
                    : 'border-dashed border-[#5B6860] bg-[#131715] text-[#CBD3C9]'
                }`}
              >
                {permissionBadgeLabel(permissionState)}
              </span>

              {permissionState !== 'granted' && (
                <button
                  type="button"
                  disabled={requestingPerm}
                  onClick={() => void handleEnableOsAlerts()}
                  data-testid="enable-os-notifications-btn"
                  className="min-h-[34px] rounded-lg border border-[#EFECE4] bg-[#EFECE4] px-3 text-xs font-semibold text-[#131715] hover:bg-white disabled:opacity-50"
                >
                  Enable OS Notifications
                </button>
              )}
            </div>

            {permissionState !== 'granted' && (
              <p className="text-[11px] leading-relaxed text-[#A8B0A6]">
                {permissionState === 'sandboxed' || permissionState === 'denied'
                  ? 'Browser OS alerts are currently blocked or inside a preview sandbox. In-app banners and exact-time .ics calendar alarms still work seamlessly.'
                  : 'Allow browser alerts for system notifications, or rely on calm in-app banners and .ics calendar alarms below.'}
              </p>
            )}
          </section>

          {/* 2. Schedule Cards (4 Core + up to 3 Custom) */}
          <section aria-label="Reminder schedules" className="space-y-3">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A8B0A6]">
                Reminder Schedules
              </h3>
              <span className="font-mono text-[11px] tabular-nums text-[#8F9A91]">
                {settings.reminders.filter((r) => r.enabled).length}/{settings.reminders.length}{' '}
                active
              </span>
            </div>

            {settings.reminders.map((rule) => {
              const Icon = getRuleIcon(rule.kind);
              const isCustom = rule.kind === 'custom';
              const isSleepOrPhone = rule.kind === 'sleep_winddown' || rule.kind === 'phone_off';
              const isSleepAnchor = rule.kind === 'phone_off' || rule.kind === 'sleep_winddown';
              const prepTimeStr =
                rule.kind === 'sleep_winddown' && rule.leadMinutes && rule.leadMinutes > 0
                  ? formatMinutesHHMM(parseHHMMToMinutes(rule.time) - rule.leadMinutes)
                  : null;

              return (
                <div
                  key={rule.id}
                  ref={
                    rule.kind === 'sleep_winddown'
                      ? sleepAnchorRef
                      : isSleepAnchor && !settings.reminders.some((r) => r.kind === 'sleep_winddown')
                        ? sleepAnchorRef
                        : undefined
                  }
                  data-testid={`reminder-card-${rule.id}`}
                  className={`rounded-2xl p-3.5 space-y-3 transition-colors ${
                    highlightSleep && isSleepOrPhone
                      ? 'border-2 border-[#EFECE4] bg-[#212924]'
                      : rule.enabled
                        ? 'border border-[#39473E] bg-[#1B211E]'
                        : 'border border-[#252E28] bg-[#161B18] opacity-85'
                  }`}
                >
                  {/* Top Row: Icon + Label + Time + Toggle */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#344139] bg-[#131715] text-[#EFECE4]">
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#EFECE4] truncate">
                          {rule.label}
                        </p>
                        {prepTimeStr && (
                          <p className="font-mono text-[10px] tabular-nums text-[#A8B0A6]">
                            Prep {prepTimeStr} · Anchor {rule.time}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isCustom && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCustom(rule.id)}
                          aria-label={`Delete ${rule.label}`}
                          data-testid={`delete-custom-${rule.id}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#2F3B34] bg-[#131715] text-[#9AA49C] hover:border-[#EFECE4] hover:text-[#EFECE4]"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                      <ToggleSwitch
                        checked={rule.enabled}
                        onChange={(enabled) => updateReminder(rule.id, { enabled })}
                        ariaLabel={`Toggle ${rule.label}`}
                        testId={`toggle-reminder-${rule.id}`}
                      />
                    </div>
                  </div>

                  {/* Time Picker + Weekday Selector */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5">
                      <span className="sr-only">Time for {rule.label}</span>
                      <input
                        type="time"
                        value={rule.time}
                        onChange={(e) => updateReminder(rule.id, { time: e.target.value })}
                        data-testid={`time-reminder-${rule.id}`}
                        className="min-h-[34px] rounded-lg border border-[#35423A] bg-[#131715] px-2 font-mono text-xs tabular-nums text-[#EFECE4]"
                      />
                    </label>

                    <div
                      role="group"
                      aria-label={`Active days for ${rule.label}`}
                      className="flex items-center gap-1"
                    >
                      {WEEKDAY_LABELS.map((wd) => {
                        const active = rule.days.includes(wd.idx);
                        return (
                          <button
                            key={wd.idx}
                            type="button"
                            onClick={() => toggleDay(rule, wd.idx)}
                            aria-label={`${wd.name} for ${rule.label}`}
                            aria-pressed={active}
                            data-testid={`day-${rule.id}-${wd.idx}`}
                            className={`flex h-7 w-7 items-center justify-center rounded-md font-mono text-[11px] transition-colors ${
                              active
                                ? 'border-2 border-[#EFECE4] bg-[#EFECE4] font-bold text-[#131715]'
                                : 'border border-[#313D36] bg-[#131715] text-[#8D9890] hover:border-[#6A786F]'
                            }`}
                          >
                            {wd.short}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Sleep Wind-Down Two-Stage Prep Lead Time */}
                  {rule.kind === 'sleep_winddown' && (
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#26302A]">
                      <span className="text-[11px] text-[#A8B0A6]">Prep wind-down ping</span>
                      <div className="inline-flex gap-1">
                        {LEAD_OPTIONS.map((opt) => {
                          const active = (rule.leadMinutes ?? 30) === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => updateReminder(rule.id, { leadMinutes: opt.value })}
                              aria-pressed={active}
                              className={`min-h-[26px] rounded-md border px-2 font-mono text-[10px] ${
                                active
                                  ? 'border-[#EFECE4] bg-[#EFECE4] font-bold text-[#131715]'
                                  : 'border-[#313D36] bg-[#131715] text-[#9AA49C]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Phone-Off Continuous Session-Drift Timer */}
                  {rule.kind === 'phone_off' && (
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#26302A]">
                      <span className="text-[11px] text-[#A8B0A6]">In-app session drift</span>
                      <div className="inline-flex gap-1">
                        {DRIFT_OPTIONS.map((opt) => {
                          const active = (rule.sessionDriftMinutes ?? null) === opt.value;
                          return (
                            <button
                              key={String(opt.value)}
                              type="button"
                              onClick={() =>
                                updateReminder(rule.id, { sessionDriftMinutes: opt.value })
                              }
                              aria-pressed={active}
                              className={`min-h-[26px] rounded-md border px-2 font-mono text-[10px] ${
                                active
                                  ? 'border-[#EFECE4] bg-[#EFECE4] font-bold text-[#131715]'
                                  : 'border-[#313D36] bg-[#131715] text-[#9AA49C]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Custom Nudge Copy */}
                  <input
                    type="text"
                    value={rule.customMessage}
                    onChange={(e) => updateReminder(rule.id, { customMessage: e.target.value })}
                    placeholder="Custom nudge text (leave blank for tone default)"
                    aria-label={`Custom nudge message for ${rule.label}`}
                    data-testid={`msg-reminder-${rule.id}`}
                    className="w-full min-h-[34px] rounded-lg border border-[#2C3730] bg-[#131715] px-2.5 text-xs text-[#EFECE4] placeholder:text-[#717D74]"
                  />
                </div>
              );
            })}

            {/* Add Custom Reminder (up to 3) */}
            {canAddCustom && !addingCustom && (
              <button
                type="button"
                onClick={() => setAddingCustom(true)}
                data-testid="add-custom-reminder-btn"
                className="w-full flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#47564D] bg-[#161B18] text-xs font-medium text-[#CBD3C9] hover:border-[#EFECE4] hover:text-[#EFECE4]"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  Add Custom Reminder ({customCount}/{MAX_CUSTOM_REMINDERS})
                </span>
              </button>
            )}

            {addingCustom && (
              <form
                onSubmit={handleAddCustom}
                data-testid="add-custom-reminder-form"
                className="rounded-2xl border border-[#3B4B42] bg-[#1B211E] p-3.5 space-y-2.5"
              >
                <p className="text-xs font-semibold text-[#EFECE4]">New Custom Wellness Reminder</p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="e.g. Afternoon Water & Stretch"
                    data-testid="custom-reminder-label-input"
                    className="flex-1 min-h-[36px] rounded-lg border border-[#35423A] bg-[#131715] px-2.5 text-xs text-[#EFECE4] placeholder:text-[#717D74]"
                  />
                  <input
                    type="time"
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    aria-label="Custom reminder time"
                    className="min-h-[36px] rounded-lg border border-[#35423A] bg-[#131715] px-2 font-mono text-xs text-[#EFECE4]"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAddingCustom(false)}
                    className="min-h-[34px] rounded-lg border border-[#313D36] px-3 text-xs text-[#A8B0A6]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    data-testid="save-custom-reminder-btn"
                    className="min-h-[34px] rounded-lg border border-[#EFECE4] bg-[#EFECE4] px-3 text-xs font-semibold text-[#131715]"
                  >
                    Save Reminder
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* 3. Refinement Controls (Tone, Quiet Hours, Smart Rules) */}
          <section
            aria-label="Notification refinement controls"
            className="rounded-2xl border border-[#2C3630] bg-[#1B211E] p-4 space-y-4"
          >
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A8B0A6]">
              Refinements
            </h3>

            {/* Tone Segmented Picker + Live Preview */}
            <div className="space-y-2">
              <span className="block text-xs font-medium text-[#EFECE4]">Nudge Tone</span>
              <div
                role="group"
                aria-label="Select nudge tone"
                className="grid grid-cols-3 gap-1 rounded-xl border border-[#2D3831] bg-[#131715] p-1"
              >
                {TONE_OPTIONS.map((opt) => {
                  const active = settings.tone === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, tone: opt.id })}
                      aria-pressed={active}
                      data-testid={`tone-${opt.id}`}
                      className={`min-h-[32px] rounded-lg text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#EFECE4] font-semibold text-[#131715]'
                          : 'text-[#A8B0A6] hover:text-[#EFECE4]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p
                data-testid="tone-sample-preview"
                className="rounded-lg border border-[#26302A] bg-[#131715] px-3 py-2 text-[11px] leading-relaxed text-[#CBD3C9]"
              >
                {getToneSamplePreview(settings.tone)}
              </p>
            </div>

            {/* Quiet Hours */}
            <div className="space-y-2 pt-3 border-t border-[#26302A]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-[#EFECE4]">Quiet Hours (DND)</p>
                  <p className="text-[11px] text-[#9AA49C]">
                    Sleep Wind-Down stays exempt so bedtime pings still reach you.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.quietHours.enabled}
                  onChange={(enabled) =>
                    onUpdateSettings({
                      ...settings,
                      quietHours: { ...settings.quietHours, enabled },
                    })
                  }
                  ariaLabel="Toggle quiet hours"
                  testId="quiet-hours-toggle"
                />
              </div>

              {settings.quietHours.enabled && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="space-y-1">
                    <span className="block font-mono text-[10px] text-[#9AA49C]">Start</span>
                    <input
                      type="time"
                      value={settings.quietHours.start}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          quietHours: { ...settings.quietHours, start: e.target.value },
                        })
                      }
                      data-testid="quiet-hours-start"
                      className="w-full min-h-[34px] rounded-lg border border-[#35423A] bg-[#131715] px-2 font-mono text-xs text-[#EFECE4]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block font-mono text-[10px] text-[#9AA49C]">End</span>
                    <input
                      type="time"
                      value={settings.quietHours.end}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          quietHours: { ...settings.quietHours, end: e.target.value },
                        })
                      }
                      data-testid="quiet-hours-end"
                      className="w-full min-h-[34px] rounded-lg border border-[#35423A] bg-[#131715] px-2 font-mono text-xs text-[#EFECE4]"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Smart Rules */}
            <div className="space-y-3 pt-3 border-t border-[#26302A]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-[#EFECE4]">
                  Skip check-in nudges if I already logged today
                </span>
                <ToggleSwitch
                  checked={settings.smartSkipCheckInIfLogged}
                  onChange={(smartSkipCheckInIfLogged) =>
                    onUpdateSettings({ ...settings, smartSkipCheckInIfLogged })
                  }
                  ariaLabel="Skip check-in nudges if already logged today"
                  testId="smart-skip-toggle"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-[#EFECE4]">Haptic / Vibration pulse</span>
                <ToggleSwitch
                  checked={settings.vibrate}
                  onChange={(vibrate) => onUpdateSettings({ ...settings, vibrate })}
                  ariaLabel="Toggle haptic vibration pulse"
                  testId="vibrate-toggle"
                />
              </div>
            </div>
          </section>

          {/* 4. Test & Exact-Time Reliability (.ics Export) */}
          <section
            aria-label="Test flows and exact-time calendar alarms"
            className="rounded-2xl border border-[#2C3630] bg-[#1B211E] p-4 space-y-3"
          >
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A8B0A6]">
              Preview &amp; Exact-Time Backup
            </h3>

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={onTestCheckIn}
                data-testid="test-checkin-btn"
                className="flex min-h-[40px] w-full items-center justify-between rounded-xl border border-[#35423A] bg-[#131715] px-3.5 text-xs font-medium text-[#EFECE4] hover:border-[#EFECE4]"
              >
                <span>Test Check-In</span>
                <span className="font-mono text-[10px] text-[#9AA49C]">Banner + OS</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onPreviewCurtain('phone_off')}
                  data-testid="preview-phoneoff-curtain-btn"
                  className="min-h-[40px] rounded-xl border border-[#35423A] bg-[#131715] px-2.5 text-xs font-medium text-[#EFECE4] hover:border-[#EFECE4]"
                >
                  Preview Phone-Off Curtain
                </button>

                <button
                  type="button"
                  onClick={() => onPreviewCurtain('sleep_winddown')}
                  data-testid="preview-sleep-curtain-btn"
                  className="min-h-[40px] rounded-xl border border-[#35423A] bg-[#131715] px-2.5 text-xs font-medium text-[#EFECE4] hover:border-[#EFECE4]"
                >
                  Preview Sleep Curtain
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-[#26302A] space-y-2">
              <button
                type="button"
                onClick={handleExportIcs}
                data-testid="export-ics-btn"
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[#EFECE4] bg-[#EFECE4] px-4 text-xs font-semibold text-[#131715] hover:bg-white transition-colors"
              >
                <CalendarClock className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Export Exact Calendar Alarms (.ics)</span>
              </button>

              <p className="text-[11px] leading-relaxed text-[#A8B0A6]">
                Browser PWAs sleep when fully closed—import this once into Google/Samsung Calendar
                for guaranteed exact-minute alarms.
              </p>

              {exportNotice && (
                <p
                  role="status"
                  data-testid="ics-export-notice"
                  className="rounded-lg border border-[#35423A] bg-[#131715] px-3 py-2 text-xs text-[#EFECE4]"
                >
                  {exportNotice}
                </p>
              )}
            </div>
          </section>

          {/* 5. Hidden Developer Vault (strictly gated behind 7-tap unlock) */}
          {devMode && (
            <section
              aria-label="Developer Vault"
              data-testid="developer-vault-section"
              className="rounded-2xl border border-[#3B4940] bg-[#1B211E] overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setQaOpen((prev) => !prev)}
                aria-expanded={qaOpen}
                data-testid="qa-accordion-toggle"
                className="w-full flex min-h-[48px] items-center justify-between gap-2 px-4 py-3 text-left hover:bg-[#202723] transition-colors"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <FlaskConical className="w-4 h-4 text-[#EFECE4] shrink-0" aria-hidden="true" />
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#EFECE4] truncate">
                    Developer Vault
                  </span>
                </span>
                {qaOpen ? (
                  <ChevronUp className="w-4 h-4 text-[#A8B0A6] shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#A8B0A6] shrink-0" aria-hidden="true" />
                )}
              </button>

              {qaOpen && (
                <div className="border-t border-[#26302A] p-4 space-y-4">
                  {/* 1. Run Logic Self-Check (10/10 Diagnostics) */}
                  <div className="space-y-2">
                    <p className="text-[11px] leading-relaxed text-[#A8B0A6]">
                      100% isolated in-memory verification—never writes to or modifies saved data.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const report = runSelfDiagnostics();
                        setDiagReport(report);
                      }}
                      data-testid="run-logic-self-check-btn"
                      className="w-full flex min-h-[42px] items-center justify-center gap-2 rounded-xl border-2 border-[#EFECE4] bg-[#EFECE4] px-3.5 text-xs font-semibold text-[#131715] hover:bg-white transition-colors"
                    >
                      <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Run Logic Self-Check (10/10 Diagnostics)</span>
                    </button>

                    {diagReport && (
                      <div
                        data-testid="diag-summary-card"
                        className="rounded-xl border border-[#35423A] bg-[#131715] p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            data-testid="diag-pass-count"
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${
                              diagReport.allPassed
                                ? 'border-[#EFECE4] bg-[#EFECE4] text-[#131715]'
                                : 'border-dashed border-[#EFECE4] bg-[#1B211E] text-[#EFECE4]'
                            }`}
                          >
                            {diagReport.allPassed ? (
                              <Check className="w-3 h-3" strokeWidth={3} aria-hidden="true" />
                            ) : (
                              <X className="w-3 h-3" strokeWidth={3} aria-hidden="true" />
                            )}
                            <span>
                              {diagReport.passedCount}/{diagReport.totalCount} Passed
                            </span>
                          </span>

                          <button
                            type="button"
                            onClick={() => setDiagDetailsOpen((v) => !v)}
                            data-testid="diag-details-toggle"
                            className="font-mono text-[11px] text-[#CBD3C9] underline underline-offset-2 hover:text-[#EFECE4]"
                          >
                            {diagDetailsOpen ? 'Hide Details' : 'View Details'}
                          </button>
                        </div>

                        {diagDetailsOpen && (
                          <ul className="space-y-1.5 pt-2 border-t border-[#26302A]">
                            {diagReport.checks.map((c) => (
                              <li
                                key={c.id}
                                data-testid={`diag-check-${c.id}`}
                                className="rounded-lg border border-[#28322C] bg-[#171C19] px-2.5 py-2 space-y-0.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold text-[#EFECE4]">
                                    {c.name}
                                  </span>
                                  <span className="font-mono text-[10px] font-bold text-[#EFECE4] shrink-0">
                                    {c.passed ? '[PASS]' : '[FAIL]'}
                                  </span>
                                </div>
                                <p className="text-[10px] leading-snug text-[#A8B0A6]">
                                  {c.summary}
                                </p>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 2. Terrarium Time-Lapse Sandbox Toggle */}
                  <div className="pt-3 border-t border-[#26302A] space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#EFECE4]">
                          Terrarium Time-Lapse Sandbox
                        </p>
                        <p className="text-[11px] text-[#A8B0A6]">
                          Preview Tiers, Evergreen, Ruins, Seasons &amp; Weather live on Today.
                        </p>
                      </div>
                      <ToggleSwitch
                        checked={sandboxEnabled}
                        onChange={(next) => {
                          onToggleSandbox(next);
                          if (next) {
                            onClose();
                          }
                        }}
                        ariaLabel="Toggle Terrarium Time-Lapse Sandbox"
                        testId="toggle-visual-sandbox"
                      />
                    </div>

                    {!sandboxEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          onToggleSandbox(true);
                          onClose();
                        }}
                        data-testid="launch-visual-sandbox-btn"
                        className="w-full flex min-h-[38px] items-center justify-center gap-2 rounded-xl border border-[#35423A] bg-[#131715] px-3 text-xs font-medium text-[#EFECE4] hover:border-[#EFECE4]"
                      >
                        <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Open Visual Sandbox on Today Tab</span>
                      </button>
                    )}
                  </div>

                  {/* 3. Load / Clear 45-Day Demo Data */}
                  <div className="pt-3 border-t border-[#26302A] space-y-2">
                    <button
                      type="button"
                      disabled={demoBusy}
                      onClick={() => void handleVaultLoadDemo()}
                      data-testid="vault-load-demo-btn"
                      className="flex min-h-[40px] w-full items-center justify-between rounded-xl border border-[#35423A] bg-[#131715] px-3.5 text-xs font-medium text-[#EFECE4] hover:border-[#EFECE4] disabled:opacity-50"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Database className="w-3.5 h-3.5 text-[#CBD3C9]" aria-hidden="true" />
                        <span>Load 45-Day Demo Data</span>
                      </span>
                      <span className="font-mono text-[10px] text-[#9AA49C]">Non-destructive</span>
                    </button>

                    {hasDemoData && (
                      <button
                        type="button"
                        disabled={demoBusy}
                        onClick={() => void handleVaultClearDemo()}
                        data-testid="vault-clear-demo-btn"
                        className="flex min-h-[40px] w-full items-center justify-between rounded-xl border border-dashed border-[#6A786F] bg-[#131715] px-3.5 text-xs font-medium text-[#EFECE4] hover:border-[#EFECE4] disabled:opacity-50"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Trash2 className="w-3.5 h-3.5 text-[#CBD3C9]" aria-hidden="true" />
                          <span>Clear Demo Data</span>
                        </span>
                        <span className="font-mono text-[10px] text-[#9AA49C]">
                          Keeps real entries
                        </span>
                      </button>
                    )}

                    {demoNotice && (
                      <p
                        role="status"
                        data-testid="vault-demo-notice"
                        className="rounded-lg border border-[#35423A] bg-[#131715] px-3 py-2 text-[11px] leading-snug text-[#CBD3C9]"
                      >
                        {demoNotice}
                      </p>
                    )}
                  </div>

                  {/* 4. Preview Forced Install Gate */}
                  <div className="pt-3 border-t border-[#26302A]">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onPreviewInstallGate();
                      }}
                      data-testid="preview-install-gate-btn"
                      className="flex min-h-[40px] w-full items-center justify-between rounded-xl border border-[#35423A] bg-[#131715] px-3.5 text-xs font-medium text-[#EFECE4] hover:border-[#EFECE4]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Smartphone className="w-3.5 h-3.5 text-[#CBD3C9]" aria-hidden="true" />
                        <span>Preview Forced Install Gate</span>
                      </span>
                      <span className="font-mono text-[10px] text-[#9AA49C]">Standalone Lock</span>
                    </button>
                  </div>

                  {/* 5. Lock & Hide Dev Tools */}
                  <div className="pt-3 border-t border-[#26302A]">
                    <button
                      type="button"
                      onClick={handleLockDevTools}
                      data-testid="lock-dev-tools-btn"
                      className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#5B6860] bg-[#131715] px-3.5 text-xs font-semibold text-[#CBD3C9] hover:border-[#EFECE4] hover:text-[#EFECE4] transition-colors"
                    >
                      <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Lock &amp; Hide Dev Tools</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Minimalist Version Footer (7 taps within 3 seconds unlocks Developer Vault) */}
          <footer className="pt-2 pb-1 flex flex-col items-center justify-center">
            <button
              type="button"
              onClick={handleVersionTap}
              data-testid="settings-version-footer"
              className="min-h-[44px] px-4 font-mono text-[11px] tracking-wide text-[#7E8A80] hover:text-[#A8B0A6] select-none transition-colors"
            >
              Terracast v1.0.0
            </button>
          </footer>
        </div>

        {/* Subtle Developer Unlock Toast */}
        {devToast && (
          <div
            role="status"
            aria-live="polite"
            data-testid="dev-unlock-toast"
            className="pointer-events-none absolute inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-50 flex justify-center"
          >
            <span className="rounded-xl border-2 border-[#EFECE4] bg-[#131715] px-4 py-2 font-mono text-xs font-semibold text-[#EFECE4] shadow-lg">
              {devToast}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
