import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, WifiOff } from 'lucide-react';
import {
  clearDemoRecords,
  createEmptyDailyLog,
  createEmptyJournalEntry,
  ensureStarterHabits,
  type FullStoreSnapshot,
  getAllDailyLogs,
  getAllExperiments,
  getAllJournalEntries,
  getAllMonthlyGoals,
  importAllStores,
  insertDemoDatasetSurgical,
  markGoalDateCompleted,
  saveDailyLog,
  saveExperiment,
  saveHabit,
  saveJournalEntry,
  saveMonthlyGoal,
  toggleGoalDate,
} from './db/store';
import {
  loadNotificationSettings,
  saveNotificationSettings,
  type NotificationSettings,
} from './db/notificationSettings';
import {
  evaluateKeepsakeUnlock,
  loadKeepsakes,
  saveKeepsakes,
  type KeepsakeRecord,
} from './db/keepsakes';
import {
  loadCustomChipsPrefs,
  loadUserProfile,
  saveCustomChipsPrefs,
  saveUserProfile,
  type CustomChipsPrefs,
  type UserProfile,
} from './db/profileStore';
import {
  buildTestNudgeEvent,
  createSnoozedNudge,
  deliverWellnessNudge,
  evaluateDueReminders,
  getNotificationPermissionState,
  loadFiredNudgesMap,
  loadSnoozedNudges,
  requestOsNotificationPermission,
  saveFiredNudgesMap,
  saveSnoozedNudges,
  type BrowserNotificationPermission,
  type FiredNudgeEvent,
  type NudgeRouteType,
} from './engine/notificationScheduler';
import {
  buildSandboxTerrariumState,
  createDefaultSandboxConfig,
} from './engine/diagnostics';
import { generateDemoDataset } from './engine/seeder';
import {
  applySlotScoreToDailyLog,
  applyTrackerValueToDailyLog,
  computeCityGrowth,
  computeDecayAndRestoration,
  computeRollingVitality,
  computeTerrariumEvolution,
  deriveSeason,
  deriveWeatherState,
  doesTrackerMeetTarget,
  hasAmPillarLogged,
  hasAnyPillarLogged,
  hasJournalContent,
  hasPmPillarLogged,
  isToughDayLog,
} from './engine/vitality';
import type {
  CheckInPulseSignal,
  CheckInSlot,
  DailyLog,
  Experiment,
  Habit,
  HabitTrackerConfig,
  JournalEntry,
  MonthlyGoal,
  Pillar,
  TabId,
  TerrariumSandboxConfig,
} from './types/models';
import { getLocalDateKey, getLocalMonthKey } from './utils/dates';
import { shouldEnforceInstallGate } from './utils/pwaInstall';
import { BottomNav } from './components/BottomNav';
import { CompassTab } from './components/CompassTab';
import { DateNavigator } from './components/DateNavigator';
import { HelperSheet } from './components/HelperSheet';
import { InstallGate } from './components/InstallGate';
import { JournalTab } from './components/JournalTab';
import { KeepsakeAlbumDrawer } from './components/KeepsakeAlbumDrawer';
import { LabTab } from './components/LabTab';
import { OnboardingTour } from './components/OnboardingTour';
import { SettingsDrawer } from './components/SettingsDrawer';
import { TodayTab } from './components/TodayTab';
import { WellnessBanner } from './components/WellnessBanner';
import { WellnessCurtain, type CurtainMode } from './components/WellnessCurtain';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';

export default function App() {
  const [todayKey] = useState<string>(() => getLocalDateKey());
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateKey());
  const [activeTab, setActiveTab] = useState<TabId>('today');

  const [logsByDate, setLogsByDate] = useState<Map<string, DailyLog>>(() => new Map());
  const [journalsByDate, setJournalsByDate] = useState<Map<string, JournalEntry>>(() => new Map());
  const [habits, setHabits] = useState<Habit[]>([]);
  const [monthlyGoals, setMonthlyGoals] = useState<MonthlyGoal[]>([]);
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [helperOpen, setHelperOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsFocusSection, setSettingsFocusSection] = useState<'sleep' | null>(null);

  // Pass 7: User profile, custom context chips, install gate preview, and replay tour
  const [profile, setProfile] = useState<UserProfile>(() => loadUserProfile());
  const [customChipsPrefs, setCustomChipsPrefs] = useState<CustomChipsPrefs>(() =>
    loadCustomChipsPrefs()
  );
  const [previewInstallGate, setPreviewInstallGate] = useState(false);
  const [replayTourOpen, setReplayTourOpen] = useState(false);

  // Pass 8: Tactile check-in pulse & non-destructive visual sandbox (in-memory only)
  const [checkInPulse, setCheckInPulse] = useState<CheckInPulseSignal | null>(null);
  const [sandboxConfig, setSandboxConfig] = useState<TerrariumSandboxConfig>(() =>
    createDefaultSandboxConfig()
  );

  const [bwPreview, setBwPreview] = useState<boolean>(() => loadUserProfile().preferredGrayscale);
  const [devMode, setDevMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('terracast_dev_mode_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);

  // Pass 6: Notification settings, live banner, and Wind-Down Curtain
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(() =>
    loadNotificationSettings()
  );
  const [permissionState, setPermissionState] = useState<BrowserNotificationPermission>(() =>
    getNotificationPermissionState()
  );
  const [activeBanner, setActiveBanner] = useState<FiredNudgeEvent | null>(null);
  const [curtainMode, setCurtainMode] = useState<CurtainMode | null>(null);

  // Pass 9A: Daily Keepsake Postcards & Camp Keepsake Album
  const [keepsakes, setKeepsakes] = useState<KeepsakeRecord[]>(() => loadKeepsakes());
  const [keepsakeAlbumOpen, setKeepsakeAlbumOpen] = useState(false);
  const [highlightedKeepsakeId, setHighlightedKeepsakeId] = useState<string | null>(null);

  const logsByDateRef = useRef<Map<string, DailyLog>>(logsByDate);
  logsByDateRef.current = logsByDate;

  const journalsByDateRef = useRef<Map<string, JournalEntry>>(journalsByDate);
  journalsByDateRef.current = journalsByDate;

  const habitsRef = useRef<Habit[]>(habits);
  habitsRef.current = habits;

  const goalsRef = useRef<MonthlyGoal[]>(monthlyGoals);
  goalsRef.current = monthlyGoals;

  const experimentsRef = useRef<Experiment[]>(experiments);
  experimentsRef.current = experiments;

  const notifSettingsRef = useRef<NotificationSettings>(notificationSettings);
  notifSettingsRef.current = notificationSettings;

  const profileRef = useRef<UserProfile>(profile);
  profileRef.current = profile;

  const keepsakesRef = useRef<KeepsakeRecord[]>(keepsakes);
  keepsakesRef.current = keepsakes;

  const lastTapBondAtRef = useRef<number>(0);
  const journalBondedDatesRef = useRef<Set<string>>(new Set());

  const sessionStartRef = useRef<number>(Date.now());
  const mainRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);

  const isOnline = useOnlineStatus();
  const { isStandalone, isDevFrame } = usePWAInstall();
  const enforceInstallGate = shouldEnforceInstallGate(isStandalone, isDevFrame);
  const isLabMode = activeTab === 'lab';

  // On standalone startup, politely request persistent local storage
  useEffect(() => {
    if (!isStandalone) return;
    try {
      void navigator.storage?.persist?.().catch(() => undefined);
    } catch {
      // Silently ignore unsupported StorageManager APIs
    }
  }, [isStandalone]);

  // Initial local IndexedDB hydration + starter habit seeding
  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      try {
        const [seededHabits, logs, journals, goals, exps] = await Promise.all([
          ensureStarterHabits(),
          getAllDailyLogs(),
          getAllJournalEntries(),
          getAllMonthlyGoals(),
          getAllExperiments(),
        ]);

        if (cancelled) return;
        const nextLogsMap = new Map(logs.map((l) => [l.date, l]));
        habitsRef.current = seededHabits;
        logsByDateRef.current = nextLogsMap;
        goalsRef.current = goals;
        experimentsRef.current = exps;
        setHabits(seededHabits);
        setLogsByDate(nextLogsMap);
        setJournalsByDate(new Map(journals.map((j) => [j.date, j])));
        setMonthlyGoals(goals);
        setExperiments(exps);
      } catch (err) {
        if (!cancelled) {
          setDbError(err instanceof Error ? err.message : 'Unable to open local storage.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  // Update theme-color meta tag smoothly for Cozy vs Lab mode
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isLabMode ? '#0E1014' : '#131715');
    }
  }, [isLabMode]);

  const allLogs = useMemo(() => Array.from(logsByDate.values()), [logsByDate]);
  const allJournals = useMemo(() => Array.from(journalsByDate.values()), [journalsByDate]);
  const hasDemoData = useMemo(
    () =>
      allLogs.some((l) => l.isDemo === true) ||
      allJournals.some((j) => j.isDemo === true) ||
      monthlyGoals.some((g) => g.isDemo === true) ||
      experiments.some((e) => e.isDemo === true),
    [allLogs, allJournals, monthlyGoals, experiments]
  );

  const selectedLog = useMemo(
    () => logsByDate.get(selectedDate) ?? createEmptyDailyLog(selectedDate),
    [logsByDate, selectedDate]
  );

  const selectedJournal = useMemo(
    () => journalsByDate.get(selectedDate) ?? createEmptyJournalEntry(selectedDate),
    [journalsByDate, selectedDate]
  );

  const rollingVitality = useMemo(
    () => computeRollingVitality(logsByDate, selectedDate),
    [logsByDate, selectedDate]
  );

  const cityGrowth = useMemo(
    () => computeCityGrowth(allLogs, allJournals, monthlyGoals),
    [allLogs, allJournals, monthlyGoals]
  );

  const currentSeason = useMemo(() => deriveSeason(selectedDate), [selectedDate]);

  const decayState = useMemo(
    () => computeDecayAndRestoration(logsByDate, journalsByDate, selectedDate),
    [logsByDate, journalsByDate, selectedDate]
  );

  const weatherState = useMemo(
    () =>
      deriveWeatherState(
        rollingVitality,
        selectedLog,
        cityGrowth.tier,
        decayState,
        currentSeason,
        cityGrowth.evergreenRank,
        profile.companion
      ),
    [
      rollingVitality,
      selectedLog,
      cityGrowth.tier,
      cityGrowth.evergreenRank,
      decayState,
      currentSeason,
      profile.companion,
    ]
  );

  const isToughDaySelected = useMemo(() => isToughDayLog(selectedLog), [selectedLog]);

  const terrariumEvolution = useMemo(
    () =>
      computeTerrariumEvolution(
        allLogs,
        habits,
        logsByDate,
        selectedDate,
        weatherState,
        undefined,
        journalsByDate
      ),
    [allLogs, habits, logsByDate, selectedDate, weatherState, journalsByDate]
  );

  const sandboxOverride = useMemo(
    () => (sandboxConfig.enabled ? buildSandboxTerrariumState(sandboxConfig, selectedDate) : null),
    [sandboxConfig, selectedDate]
  );

  const displayGrowth = sandboxOverride ? sandboxOverride.growth : cityGrowth;
  const displayWeather = sandboxOverride ? sandboxOverride.weather : weatherState;
  const displayEvolution = sandboxOverride ? sandboxOverride.evolution : terrariumEvolution;
  const displayIsToughDay = sandboxOverride ? false : isToughDaySelected;

  const unviewedTodayKeepsake = useMemo(
    () => keepsakes.find((k) => k.date === todayKey && !k.viewed) ?? null,
    [keepsakes, todayKey]
  );

  const activeExperimentForDate = useMemo(
    () =>
      experiments.find(
        (exp) => exp.status === 'active' && Boolean(exp.schedule[selectedDate])
      ) ?? null,
    [experiments, selectedDate]
  );

  const handleChangeDate = useCallback(
    (nextDate: string) => {
      if (nextDate > todayKey) return;
      setSelectedDate(nextDate);
    },
    [todayKey]
  );

  const updateLogForDate = useCallback(
    async (dateKey: string, updater: (prev: DailyLog) => DailyLog) => {
      const existing =
        logsByDateRef.current.get(dateKey) ?? createEmptyDailyLog(dateKey);
      const nextRaw = updater(existing);
      const { isDemo: _discardDemo, ...cleanLog } = nextRaw;
      const updated: DailyLog = {
        ...cleanLog,
        date: dateKey,
        updatedAt: Date.now(),
      };
      const nextMap = new Map(logsByDateRef.current);
      nextMap.set(dateKey, updated);
      logsByDateRef.current = nextMap;
      setLogsByDate(nextMap);
      await saveDailyLog(updated);
    },
    []
  );

  const updateCurrentLog = useCallback(
    async (updater: (prev: DailyLog) => DailyLog) => {
      await updateLogForDate(selectedDate, updater);
    },
    [selectedDate, updateLogForDate]
  );

  const emitCheckInPulse = useCallback((pillar: Pillar, slot?: CheckInSlot) => {
    setCheckInPulse((prev) => ({ pillar, slot, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const awardBondPoints = useCallback((delta: number) => {
    if (delta <= 0) return;
    const current = profileRef.current;
    const nextProfile: UserProfile = {
      ...current,
      companion: {
        ...current.companion,
        bondPoints: current.companion.bondPoints + delta,
      },
    };
    const saved = saveUserProfile(nextProfile);
    profileRef.current = saved;
    setProfile(saved);
  }, []);

  const maybeUnlockKeepsakeForDate = useCallback(
    (
      dateKey: string,
      triggerHint: 'checkin' | 'habit' | 'journal' | 'unstick',
      priorDecay?: ReturnType<typeof computeDecayAndRestoration>
    ) => {
      // Only award today's quiet keepsake (max 1 per local calendar day)
      if (dateKey !== todayKey) return;
      if (keepsakesRef.current.some((k) => k.date === dateKey)) return;

      const latestLogsMap = logsByDateRef.current;
      const latestJournalsMap = journalsByDateRef.current;
      const latestLog = latestLogsMap.get(dateKey) ?? createEmptyDailyLog(dateKey);
      const latestJournal = latestJournalsMap.get(dateKey) ?? null;

      const freshVitality = computeRollingVitality(latestLogsMap, dateKey);
      const freshGrowth = computeCityGrowth(
        Array.from(latestLogsMap.values()),
        Array.from(latestJournalsMap.values()),
        goalsRef.current
      );
      const freshDecay = computeDecayAndRestoration(latestLogsMap, latestJournalsMap, dateKey);
      const effectiveDecay =
        priorDecay && priorDecay.daysAway >= 3 && !freshDecay.isRestoring
          ? { ...freshDecay, isRestoring: true, daysAway: priorDecay.daysAway }
          : freshDecay;
      const freshWeather = deriveWeatherState(
        freshVitality,
        latestLog,
        freshGrowth.tier,
        effectiveDecay,
        deriveSeason(dateKey),
        freshGrowth.evergreenRank,
        profileRef.current.companion
      );

      const unlocked = evaluateKeepsakeUnlock({
        dateKey,
        existingKeepsakes: keepsakesRef.current,
        log: latestLog,
        journal: latestJournal,
        weather: freshWeather,
        decay: effectiveDecay,
        companion: profileRef.current.companion,
        triggerHint,
      });

      if (unlocked) {
        const nextList = saveKeepsakes([unlocked, ...keepsakesRef.current]);
        keepsakesRef.current = nextList;
        setKeepsakes(nextList);
      }
    },
    [todayKey]
  );

  const handleCompanionTap = useCallback(() => {
    const now = Date.now();
    if (now - lastTapBondAtRef.current >= 20_000) {
      lastTapBondAtRef.current = now;
      awardBondPoints(1);
    }
  }, [awardBondPoints]);

  const markAllKeepsakesViewed = useCallback(() => {
    const current = keepsakesRef.current;
    if (!current.some((k) => !k.viewed)) return;
    const updated = saveKeepsakes(current.map((k) => (k.viewed ? k : { ...k, viewed: true })));
    keepsakesRef.current = updated;
    setKeepsakes(updated);
  }, []);

  const handleOpenKeepsakes = useCallback(() => {
    setHighlightedKeepsakeId(null);
    markAllKeepsakesViewed();
    setKeepsakeAlbumOpen(true);
  }, [markAllKeepsakesViewed]);

  const handleViewTodayKeepsake = useCallback(
    (keepsake: KeepsakeRecord) => {
      setHighlightedKeepsakeId(keepsake.id);
      markAllKeepsakesViewed();
      setKeepsakeAlbumOpen(true);
    },
    [markAllKeepsakesViewed]
  );

  const handleSetPillarScore = useCallback(
    async (pillar: Pillar, score: number | null, slot: CheckInSlot) => {
      const priorDecay = computeDecayAndRestoration(
        logsByDateRef.current,
        journalsByDateRef.current,
        selectedDate
      );
      const existing = logsByDateRef.current.get(selectedDate);
      const prevSlotScore = existing?.[slot]?.[pillar] ?? null;
      const prevTopScore = existing?.[pillar] ?? null;
      if (score !== null) {
        emitCheckInPulse(pillar, slot);
      }
      await updateCurrentLog((prev) => applySlotScoreToDailyLog(prev, slot, pillar, score));
      if (score !== null) {
        if (prevSlotScore === null && prevTopScore === null) {
          awardBondPoints(2);
        } else if (prevSlotScore === null) {
          awardBondPoints(1);
        }
        maybeUnlockKeepsakeForDate(selectedDate, 'checkin', priorDecay);
      }
    },
    [awardBondPoints, emitCheckInPulse, maybeUnlockKeepsakeForDate, selectedDate, updateCurrentLog]
  );

  const handleToggleHabit = useCallback(
    async (habitId: string) => {
      const priorDecay = computeDecayAndRestoration(
        logsByDateRef.current,
        journalsByDateRef.current,
        selectedDate
      );
      const existingLog = logsByDateRef.current.get(selectedDate);
      const willComplete = !existingLog?.completedHabitIds.includes(habitId);
      if (willComplete) {
        const habit = habitsRef.current.find((h) => h.id === habitId);
        if (habit) emitCheckInPulse(habit.pillar);
      }
      await updateCurrentLog((prev) => {
        const exists = prev.completedHabitIds.includes(habitId);
        const completedHabitIds = exists
          ? prev.completedHabitIds.filter((id) => id !== habitId)
          : [...prev.completedHabitIds, habitId];
        return { ...prev, completedHabitIds };
      });
      if (willComplete) {
        awardBondPoints(1);
        maybeUnlockKeepsakeForDate(selectedDate, 'habit', priorDecay);
      }
    },
    [awardBondPoints, emitCheckInPulse, maybeUnlockKeepsakeForDate, selectedDate, updateCurrentLog]
  );

  const handleSetTrackerValue = useCallback(
    async (habitId: string, value: number | string | null) => {
      const habit = habitsRef.current.find((h) => h.id === habitId);
      if (!habit) return;
      const priorDecay = computeDecayAndRestoration(
        logsByDateRef.current,
        journalsByDateRef.current,
        selectedDate
      );
      const existingLog = logsByDateRef.current.get(selectedDate);
      const wasCompleted = existingLog?.completedHabitIds.includes(habitId) ?? false;
      const willMeetTarget = doesTrackerMeetTarget(habit, value);
      if (willMeetTarget && !wasCompleted) {
        emitCheckInPulse(habit.pillar);
      }
      await updateCurrentLog((prev) => applyTrackerValueToDailyLog(prev, habit, value));
      if (willMeetTarget && !wasCompleted) {
        awardBondPoints(1);
        maybeUnlockKeepsakeForDate(selectedDate, 'habit', priorDecay);
      }
    },
    [awardBondPoints, emitCheckInPulse, maybeUnlockKeepsakeForDate, selectedDate, updateCurrentLog]
  );

  // Pass 6: Notification settings, deep-link routing, scheduler tick, and Wind-Down Curtain handlers
  const routeNudgeType = useCallback(
    (nudgeType: NudgeRouteType) => {
      setSettingsOpen(false);
      setActiveBanner(null);
      if (nudgeType === 'phoneoff') {
        setCurtainMode('phone_off');
      } else if (nudgeType === 'sleep') {
        setCurtainMode('sleep_winddown');
      } else {
        setCurtainMode(null);
        setSelectedDate(todayKey);
        setActiveTab('today');
      }
    },
    [todayKey]
  );

  const runSchedulerTick = useCallback(() => {
    const settings = notifSettingsRef.current;
    if (!settings.masterEnabled) return;

    const now = new Date();
    const currentTodayKey = getLocalDateKey(now);
    const todayLog = logsByDateRef.current.get(currentTodayKey);
    const todayHasVitalsLogged = todayLog ? hasAnyPillarLogged(todayLog) : false;
    const todayHasAmLogged = hasAmPillarLogged(todayLog);
    const todayHasPmLogged = hasPmPillarLogged(todayLog);

    const firedMap = loadFiredNudgesMap(currentTodayKey);
    const snoozes = loadSnoozedNudges();
    const sessionOpenMinutes = Math.floor((Date.now() - sessionStartRef.current) / 60_000);

    const { dueEvents, newlyMarkedKeys, consumedSnoozeIds } = evaluateDueReminders({
      settings,
      now,
      todayKey: currentTodayKey,
      todayHasVitalsLogged,
      todayHasAmLogged,
      todayHasPmLogged,
      firedMap,
      snoozes,
      sessionOpenMinutes,
    });

    if (newlyMarkedKeys.length > 0) {
      const nextFired = { ...firedMap };
      const ts = now.getTime();
      for (const key of newlyMarkedKeys) {
        nextFired[key] = ts;
      }
      saveFiredNudgesMap(nextFired, currentTodayKey);
    }

    if (consumedSnoozeIds.length > 0) {
      const consumedSet = new Set(consumedSnoozeIds);
      saveSnoozedNudges(snoozes.filter((s) => !consumedSet.has(s.id)));
    }

    for (const ev of dueEvents) {
      void deliverWellnessNudge(ev, settings, (bannerEvent) => setActiveBanner(bannerEvent));
    }
  }, []);

  // Inspect ?nudge= deep-link on initial load and listen for SW notificationclick messages
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nudgeParam = params.get('nudge');
    if (nudgeParam === 'checkin' || nudgeParam === 'phoneoff' || nudgeParam === 'sleep') {
      routeNudgeType(nudgeParam);
      params.delete('nudge');
      const nextSearch = params.toString();
      const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', cleanUrl);
    }

    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; nudgeType?: NudgeRouteType } | undefined;
      if (!data) return;
      if (data.type === 'TERRACAST_NUDGE_CLICK' && data.nudgeType) {
        routeNudgeType(data.nudgeType);
      } else if (data.type === 'TERRACAST_PERIODIC_WELLNESS_CHECK') {
        runSchedulerTick();
      }
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
      return () => {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      };
    }
    return undefined;
  }, [routeNudgeType, runSchedulerTick]);

  // Lightweight 30s local scheduler tick + visibility re-check
  useEffect(() => {
    if (loading) return;
    runSchedulerTick();
    const interval = window.setInterval(runSchedulerTick, 30_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        setPermissionState(getNotificationPermissionState());
        runSchedulerTick();
      } else {
        sessionStartRef.current = Date.now();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [loading, runSchedulerTick]);

  const handleUpdateNotificationSettings = useCallback((next: NotificationSettings) => {
    const saved = saveNotificationSettings(next);
    notifSettingsRef.current = saved;
    setNotificationSettings(saved);
  }, []);

  const handleRequestNotificationPermission = useCallback(async () => {
    const nextPerm = await requestOsNotificationPermission();
    setPermissionState(nextPerm);
  }, []);

  const handleTestCheckInNudge = useCallback(() => {
    const testEvent = buildTestNudgeEvent(notifSettingsRef.current, 'morning_checkin');
    setSettingsOpen(false);
    void deliverWellnessNudge(testEvent, notifSettingsRef.current, (ev) => setActiveBanner(ev));
  }, []);

  const handlePreviewCurtain = useCallback((mode: CurtainMode) => {
    setSettingsOpen(false);
    setActiveBanner(null);
    setCurtainMode(mode);
  }, []);

  const handleSnoozeBanner = useCallback((event: FiredNudgeEvent, minutes: 15) => {
    const current = loadSnoozedNudges();
    saveSnoozedNudges([...current, createSnoozedNudge(event, minutes)]);
    setActiveBanner(null);
  }, []);

  const handleSnoozeCurtain = useCallback(
    (minutes: 15) => {
      if (!curtainMode) return;
      const ev = buildTestNudgeEvent(notifSettingsRef.current, curtainMode);
      const current = loadSnoozedNudges();
      saveSnoozedNudges([...current, createSnoozedNudge(ev, minutes)]);
      setCurtainMode(null);
    },
    [curtainMode]
  );

  const todayLogRecord = useMemo(
    () => logsByDate.get(todayKey) ?? createEmptyDailyLog(todayKey),
    [logsByDate, todayKey]
  );

  const sleepHabit = useMemo(
    () =>
      habits.find((h) => h.active && h.id === 'habit-phys-sleep') ??
      habits.find((h) => h.active && /sleep/i.test(h.label)) ??
      null,
    [habits]
  );

  const handleToggleTodaySleepHabit = useCallback(
    async (habitId: string) => {
      await updateLogForDate(todayKey, (prev) => {
        const exists = prev.completedHabitIds.includes(habitId);
        const completedHabitIds = exists
          ? prev.completedHabitIds.filter((id) => id !== habitId)
          : [...prev.completedHabitIds, habitId];
        return { ...prev, completedHabitIds };
      });
    },
    [todayKey, updateLogForDate]
  );

  const handleAddEarlyWindDownTag = useCallback(async () => {
    await updateLogForDate(todayKey, (prev) => {
      if (prev.contextTags.includes('early-wind-down')) return prev;
      return {
        ...prev,
        contextTags: [...prev.contextTags, 'early-wind-down'],
      };
    });
  }, [todayKey, updateLogForDate]);

  const handleToggleContextTag = useCallback(
    async (tag: string) => {
      await updateCurrentLog((prev) => {
        const exists = prev.contextTags.includes(tag);
        const contextTags = exists
          ? prev.contextTags.filter((t) => t !== tag)
          : [...prev.contextTags, tag];
        return { ...prev, contextTags };
      });
    },
    [updateCurrentLog]
  );

  const handleRecordUnstickWin = useCallback(async () => {
    const priorDecay = computeDecayAndRestoration(
      logsByDateRef.current,
      journalsByDateRef.current,
      selectedDate
    );
    await updateCurrentLog((prev) => ({
      ...prev,
      unstickWins: (Number.isFinite(prev.unstickWins) ? prev.unstickWins : 0) + 1,
    }));
    awardBondPoints(2);
    maybeUnlockKeepsakeForDate(selectedDate, 'unstick', priorDecay);
  }, [awardBondPoints, maybeUnlockKeepsakeForDate, selectedDate, updateCurrentLog]);

  const handleAddHabit = useCallback(
    async (label: string, pillar: Pillar, config?: HabitTrackerConfig) => {
      const inputType = config?.inputType && config.inputType !== 'check' ? config.inputType : undefined;
      const unit = inputType === 'number' && config?.unit?.trim() ? config.unit.trim() : undefined;
      const targetValue =
        inputType && config?.targetValue !== undefined && config.targetValue !== ''
          ? config.targetValue
          : undefined;
      const targetDirection =
        inputType && targetValue !== undefined ? config?.targetDirection : undefined;

      const newHabit: Habit = {
        id: `habit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        label,
        pillar,
        active: true,
        createdAt: Date.now(),
        ...(inputType ? { inputType } : {}),
        ...(unit ? { unit } : {}),
        ...(targetValue !== undefined ? { targetValue } : {}),
        ...(targetDirection ? { targetDirection } : {}),
      };
      const nextHabits = [...habitsRef.current, newHabit];
      habitsRef.current = nextHabits;
      setHabits(nextHabits);
      await saveHabit(newHabit);
    },
    []
  );

  const handleRenameHabit = useCallback(async (id: string, label: string) => {
    const existing = habitsRef.current.find((h) => h.id === id);
    if (!existing) return;
    const updated: Habit = { ...existing, label };
    const nextHabits = habitsRef.current.map((h) => (h.id === id ? updated : h));
    habitsRef.current = nextHabits;
    setHabits(nextHabits);
    await saveHabit(updated);
  }, []);

  const handleUpdateHabit = useCallback(async (updated: Habit) => {
    const nextHabits = habitsRef.current.map((h) => (h.id === updated.id ? updated : h));
    habitsRef.current = nextHabits;
    setHabits(nextHabits);
    await saveHabit(updated);
  }, []);

  const handleToggleArchiveHabit = useCallback(async (id: string, active: boolean) => {
    const existing = habitsRef.current.find((h) => h.id === id);
    if (!existing) return;
    const updated: Habit = { ...existing, active };
    const nextHabits = habitsRef.current.map((h) => (h.id === id ? updated : h));
    habitsRef.current = nextHabits;
    setHabits(nextHabits);
    await saveHabit(updated);
  }, []);

  const handleSavePersonalizedHabits = useCallback(async (nextHabits: Habit[]) => {
    habitsRef.current = nextHabits;
    setHabits(nextHabits);
    await Promise.all(nextHabits.map((habit) => saveHabit(habit)));
  }, []);

  const handleUpdateProfile = useCallback((next: UserProfile) => {
    const saved = saveUserProfile(next);
    profileRef.current = saved;
    setProfile(saved);
  }, []);

  const handleToggleBwPreview = useCallback((enabled: boolean) => {
    setBwPreview(enabled);
    const saved = saveUserProfile({
      ...profileRef.current,
      preferredGrayscale: enabled,
    });
    profileRef.current = saved;
    setProfile(saved);
  }, []);

  const handleSetDevMode = useCallback((enabled: boolean) => {
    setDevMode(enabled);
    try {
      window.localStorage.setItem('terracast_dev_mode_v1', String(enabled));
    } catch {
      // Ignore storage quota / private-mode restrictions
    }
    if (!enabled) {
      setSandboxConfig((prev) => (prev.enabled ? { ...prev, enabled: false } : prev));
    }
  }, []);

  const handleUpdateCustomChipsPrefs = useCallback((next: CustomChipsPrefs) => {
    const saved = saveCustomChipsPrefs(next);
    setCustomChipsPrefs(saved);
  }, []);

  const handleSaveJournal = useCallback(
    async (entry: JournalEntry) => {
      const priorDecay = computeDecayAndRestoration(
        logsByDateRef.current,
        journalsByDateRef.current,
        entry.date
      );
      const { isDemo: _discardDemo, ...cleanEntry } = entry;
      const saved = await saveJournalEntry(cleanEntry);
      const nextJournalsMap = new Map(journalsByDateRef.current);
      nextJournalsMap.set(saved.date, saved);
      journalsByDateRef.current = nextJournalsMap;
      setJournalsByDate(nextJournalsMap);

      if (hasJournalContent(saved)) {
        if (!journalBondedDatesRef.current.has(saved.date)) {
          journalBondedDatesRef.current.add(saved.date);
          awardBondPoints(2);
        }
        maybeUnlockKeepsakeForDate(saved.date, 'journal', priorDecay);
      }
    },
    [awardBondPoints, maybeUnlockKeepsakeForDate]
  );

  const handleSaveGoal = useCallback(async (goal: MonthlyGoal) => {
    const { isDemo: _discardDemo, ...cleanGoal } = goal;
    const exists = goalsRef.current.some((g) => g.id === cleanGoal.id);
    const nextGoals = exists
      ? goalsRef.current.map((g) => (g.id === cleanGoal.id ? cleanGoal : g))
      : [...goalsRef.current, cleanGoal];
    goalsRef.current = nextGoals;
    setMonthlyGoals(nextGoals);
    await saveMonthlyGoal(cleanGoal);
  }, []);

  const handleToggleGoalDate = useCallback(async (goalId: string, dateKey: string) => {
    const existing = goalsRef.current.find((g) => g.id === goalId);
    if (!existing) return;
    const updated = toggleGoalDate(existing, dateKey);
    const nextGoals = goalsRef.current.map((g) => (g.id === goalId ? updated : g));
    goalsRef.current = nextGoals;
    setMonthlyGoals(nextGoals);
    await saveMonthlyGoal(updated);
  }, []);

  const handleCheckOffGoalToday = useCallback(
    async (goalId: string) => {
      const existing = goalsRef.current.find((g) => g.id === goalId);
      if (!existing) return;
      const updated = markGoalDateCompleted(existing, todayKey);
      const nextGoals = goalsRef.current.map((g) => (g.id === goalId ? updated : g));
      goalsRef.current = nextGoals;
      setMonthlyGoals(nextGoals);
      await saveMonthlyGoal(updated);
    },
    [todayKey]
  );

  const handleSaveExperiment = useCallback(async (experiment: Experiment) => {
    const exists = experimentsRef.current.some((e) => e.id === experiment.id);
    const nextExps = exists
      ? experimentsRef.current.map((e) => (e.id === experiment.id ? experiment : e))
      : [experiment, ...experimentsRef.current];
    experimentsRef.current = nextExps;
    setExperiments(nextExps);
    await saveExperiment(experiment);
  }, []);

  const handleToggleExperimentAdherence = useCallback(
    async (experimentId: string, date: string) => {
      const existing = experimentsRef.current.find((e) => e.id === experimentId);
      if (!existing) return;
      const nextAdherence = {
        ...existing.adherence,
        [date]: !(existing.adherence[date] === true),
      };
      const updated: Experiment = { ...existing, adherence: nextAdherence };
      await handleSaveExperiment(updated);
    },
    [handleSaveExperiment]
  );

  const handleOpenSleepSettings = useCallback(() => {
    setPermissionState(getNotificationPermissionState());
    setSettingsFocusSection('sleep');
    setSettingsOpen(true);
  }, []);

  const handleAddPlaybookSpark = useCallback(
    async (sparkLabel: string, pillar: Pillar): Promise<string> => {
      const currentMonth = getLocalMonthKey(todayKey);
      const monthGoals = goalsRef.current.filter((g) => g.active && g.month === currentMonth);
      const matchingGoal =
        monthGoals.find((g) => g.pillar === pillar) ?? monthGoals[0] ?? null;

      if (matchingGoal) {
        const cleanSpark = sparkLabel.trim();
        const exists = matchingGoal.sparkActions.some(
          (s: string) => s.trim().toLowerCase() === cleanSpark.toLowerCase()
        );
        if (!exists && cleanSpark) {
          await handleSaveGoal({
            ...matchingGoal,
            sparkActions: [...matchingGoal.sparkActions, cleanSpark],
          });
        }
        setActiveTab('compass');
        return exists
          ? `Opened Compass — "${cleanSpark}" is already queued on "${matchingGoal.title}".`
          : `Added 2-min Spark "${cleanSpark}" to "${matchingGoal.title}" in Compass.`;
      }

      setActiveTab('compass');
      return 'Opened Compass — create a monthly goal to attach your 2-min Spark.';
    },
    [handleSaveGoal, todayKey]
  );

  const handlePromoteExperimentToHabit = useCallback(
    async (experiment: Experiment) => {
      const normalizedTitle = experiment.title.trim().toLowerCase();
      const alreadyExists = habitsRef.current.some(
        (h) => h.active && h.label.trim().toLowerCase() === normalizedTitle
      );
      if (!alreadyExists) {
        await handleAddHabit(experiment.title.trim(), experiment.targetPillar);
      }
      await handleSaveExperiment({ ...experiment, status: 'completed' });
    },
    [handleAddHabit, handleSaveExperiment]
  );

  const refreshFromDb = useCallback(async () => {
    const [freshHabits, logs, journals, goals, exps] = await Promise.all([
      ensureStarterHabits(),
      getAllDailyLogs(),
      getAllJournalEntries(),
      getAllMonthlyGoals(),
      getAllExperiments(),
    ]);
    const nextLogsMap = new Map(logs.map((l) => [l.date, l]));
    habitsRef.current = freshHabits;
    logsByDateRef.current = nextLogsMap;
    goalsRef.current = goals;
    experimentsRef.current = exps;
    setHabits(freshHabits);
    setLogsByDate(nextLogsMap);
    setJournalsByDate(new Map(journals.map((j) => [j.date, j])));
    setMonthlyGoals(goals);
    setExperiments(exps);
  }, []);

  const handleLoadDemoData = useCallback(async () => {
    const dataset = generateDemoDataset(todayKey, habitsRef.current);
    const result = await insertDemoDatasetSurgical({
      dailyLogs: dataset.dailyLogs,
      journalEntries: dataset.journalEntries,
      monthlyGoals: dataset.monthlyGoals,
      experiments: dataset.experiments,
    });
    await refreshFromDb();
    return result;
  }, [todayKey, refreshFromDb]);

  const handleClearDemoData = useCallback(async () => {
    const result = await clearDemoRecords();
    await refreshFromDb();
    return result;
  }, [refreshFromDb]);

  const handleImportBackup = useCallback(
    async (snapshot: FullStoreSnapshot) => {
      await importAllStores(snapshot);
      await refreshFromDb();
    },
    [refreshFromDb]
  );

  const handleSaveDay1Intention = useCallback(
    async (intention: string) => {
      const existing =
        journalsByDateRef.current.get(todayKey) ?? createEmptyJournalEntry(todayKey);
      await handleSaveJournal({
        ...existing,
        date: todayKey,
        win: intention,
      });
    },
    [todayKey, handleSaveJournal]
  );

  const handleSetTodayPillarScore = useCallback(
    async (pillar: Pillar, score: number | null) => {
      const slot: CheckInSlot = new Date().getHours() < 14 ? 'am' : 'pm';
      const prevScore = logsByDateRef.current.get(todayKey)?.[pillar] ?? null;
      await updateLogForDate(todayKey, (prev) =>
        applySlotScoreToDailyLog(prev, slot, pillar, score)
      );
      if (score !== null && prevScore === null) {
        awardBondPoints(2);
      }
    },
    [awardBondPoints, todayKey, updateLogForDate]
  );

  const handleCompleteOnboarding = useCallback(
    (finalProfile: UserProfile) => {
      const saved = saveUserProfile({ ...finalProfile, onboardingComplete: true });
      profileRef.current = saved;
      setProfile(saved);
      setReplayTourOpen(false);
      setSelectedDate(todayKey);
      setActiveTab('today');
    },
    [todayKey]
  );

  const todayJournalRecord = useMemo(
    () => journalsByDate.get(todayKey) ?? createEmptyJournalEntry(todayKey),
    [journalsByDate, todayKey]
  );

  const showOnboardingTour =
    !loading && !enforceInstallGate && !previewInstallGate && (!profile.onboardingComplete || replayTourOpen);

  // Enforce forced standalone PWA Install Gate on deployed non-standalone browser tabs
  if (enforceInstallGate) {
    return (
      <div className={bwPreview ? 'grayscale' : ''}>
        <InstallGate />
      </div>
    );
  }

  return (
    <div
      data-mode={isLabMode ? 'lab' : 'cozy'}
      data-bw-preview={bwPreview ? 'on' : 'off'}
      className={`h-[100dvh] w-full overflow-hidden transition-colors duration-200 ${
        bwPreview ? 'grayscale' : ''
      } ${
        isLabMode ? 'bg-[#0C0E12] text-[#F1F5F9]' : 'bg-[#0E1110] text-[#EFECE4]'
      }`}
    >
      {/* Strict viewport flex column: full-bleed on mobile, max-w-[480px] centered with subtle frame on desktop */}
      <div
        className={`h-[100dvh] flex flex-col overflow-hidden max-w-[480px] mx-auto w-full transition-colors duration-200 sm:border-x ${
          isLabMode
            ? 'bg-[#0C0E12] sm:border-white/[0.07]'
            : 'bg-[#0E1110] sm:border-white/[0.06]'
        }`}
      >
        {/* Top App Bar (permanently pinned shrink-0 with iOS safe-area top inset) */}
        <header
          className={`shrink-0 z-30 pt-[env(safe-area-inset-top)] border-b transition-colors duration-200 ${
            isLabMode
              ? 'bg-[#0C0E12] border-white/[0.07]'
              : 'bg-[#0E1110] border-white/[0.06]'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5 h-14 px-4">
            <span
              data-testid="header-camp-name"
              className={`text-base font-semibold tracking-tight truncate max-w-[165px] shrink-0 ${
                isLabMode ? 'text-[#F1F5F9]' : 'text-[#EFECE4]'
              }`}
            >
              {profile.campName || 'Terracast'}
            </span>

            <div className="flex items-center gap-1.5 min-w-0">
              {(activeTab === 'today' || activeTab === 'journal') && (
                <DateNavigator
                  selectedDate={selectedDate}
                  todayKey={todayKey}
                  onChangeDate={handleChangeDate}
                />
              )}
              {activeTab === 'lab' && (
                <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap mr-1">
                  Insights
                </span>
              )}

              {/* Wellness Reminders & Settings Bell */}
              <button
                type="button"
                onClick={() => {
                  setPermissionState(getNotificationPermissionState());
                  setSettingsOpen(true);
                }}
                title="Settings & Wellness Alerts"
                aria-label="Settings and Wellness Alerts"
                data-testid="open-settings-bell-btn"
                data-tour="header-bell"
                className={`relative flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full transition-colors shrink-0 touch-manipulation ${
                  settingsOpen
                    ? 'bg-[#EFECE4] text-[#111412]'
                    : isLabMode
                      ? 'bg-[#141820] text-slate-300 hover:bg-[#1E2430] hover:text-[#F1F5F9]'
                      : 'bg-[#1E2421] text-neutral-300 hover:bg-[#27302C] hover:text-[#EFECE4]'
                }`}
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
                {notificationSettings.masterEnabled && (
                  <span
                    aria-hidden="true"
                    data-testid="bell-active-dot"
                    className={`absolute top-1.5 right-1.5 h-2 w-2 rounded-full border ${
                      settingsOpen
                        ? 'bg-[#111412] border-[#EFECE4]'
                        : 'bg-[#EFECE4] border-[#0E1110]'
                    }`}
                  />
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Non-intrusive Offline notice (only when offline) */}
        {!isOnline && (
          <div
            role="status"
            className={`shrink-0 flex items-center justify-center gap-2 px-4 py-1.5 text-xs border-b ${
              isLabMode
                ? 'bg-[#161920] border-[#252A34] text-[#94A3B8]'
                : 'bg-[#1B211E] border-[#28322C] text-[#A8B0A6]'
            }`}
          >
            <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Offline · All changes stay saved on this device</span>
          </div>
        )}

        {/* Dismissible In-App Wellness Banner (mounted below header, never blocking BottomNav) */}
        <WellnessBanner
          event={activeBanner}
          isLabMode={isLabMode}
          onOpen={(ev) => routeNudgeType(ev.nudgeType)}
          onSnooze={handleSnoozeBanner}
          onDismiss={() => setActiveBanner(null)}
        />

        {/* Main Scrollable Content */}
        <main
          ref={mainRef}
          data-testid="main-scroll-area"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-5 pb-8"
        >
          {dbError ? (
            <div
              role="alert"
              className="rounded-2xl border border-[#EFECE4]/50 bg-[#1B211E] p-4 text-sm text-[#EFECE4]"
            >
              <p className="font-semibold">Local storage unavailable</p>
              <p className="mt-1 text-xs text-[#A8B0A6]">{dbError}</p>
            </div>
          ) : loading ? (
            <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading Terracast">
              <div className="aspect-[160/104] w-full rounded-2xl bg-[#1B211E]" />
              <div className="h-48 w-full rounded-2xl bg-[#1B211E]" />
              <div className="h-44 w-full rounded-2xl bg-[#1B211E]" />
            </div>
          ) : (
            <>
              {activeTab === 'today' && (
                <TodayTab
                  campName={profile.campName}
                  companion={profile.companion}
                  isToughDay={displayIsToughDay}
                  log={selectedLog}
                  selectedDate={selectedDate}
                  todayKey={todayKey}
                  habits={habits}
                  vitality={rollingVitality}
                  growth={displayGrowth}
                  weather={displayWeather}
                  evolution={displayEvolution}
                  checkInPulse={checkInPulse}
                  keepsakeCount={keepsakes.length}
                  unviewedTodayKeepsake={unviewedTodayKeepsake}
                  sandbox={sandboxConfig}
                  activeExperiment={activeExperimentForDate}
                  onSetPillarScore={handleSetPillarScore}
                  onToggleHabit={handleToggleHabit}
                  onSetTrackerValue={handleSetTrackerValue}
                  onAddHabit={handleAddHabit}
                  onRenameHabit={handleRenameHabit}
                  onUpdateHabit={handleUpdateHabit}
                  onToggleArchiveHabit={handleToggleArchiveHabit}
                  onToggleExperimentAdherence={handleToggleExperimentAdherence}
                  onUpdateSandbox={setSandboxConfig}
                  onCompanionTap={handleCompanionTap}
                  onOpenKeepsakes={handleOpenKeepsakes}
                  onViewTodayKeepsake={handleViewTodayKeepsake}
                  onOpenHelper={() => setHelperOpen(true)}
                />
              )}

              {activeTab === 'journal' && (
                <JournalTab
                  selectedDate={selectedDate}
                  todayKey={todayKey}
                  currentLog={selectedLog}
                  currentJournal={selectedJournal}
                  allLogs={allLogs}
                  allJournals={allJournals}
                  customChipsPrefs={customChipsPrefs}
                  onUpdateCustomChipsPrefs={handleUpdateCustomChipsPrefs}
                  onSaveJournal={handleSaveJournal}
                  onToggleContextTag={handleToggleContextTag}
                  onSelectDate={handleChangeDate}
                />
              )}

              {activeTab === 'compass' && (
                <CompassTab
                  currentMonthKey={getLocalMonthKey(selectedDate)}
                  todayKey={todayKey}
                  goals={monthlyGoals}
                  onSaveGoal={handleSaveGoal}
                  onToggleGoalDate={handleToggleGoalDate}
                />
              )}

              {activeTab === 'lab' && (
                <LabTab
                  todayKey={todayKey}
                  devMode={devMode}
                  allLogs={allLogs}
                  allJournals={allJournals}
                  habits={habits}
                  monthlyGoals={monthlyGoals}
                  experiments={experiments}
                  logsByDate={logsByDate}
                  journalsByDate={journalsByDate}
                  vitality={rollingVitality}
                  growth={cityGrowth}
                  onLoadDemoData={handleLoadDemoData}
                  onClearDemoData={handleClearDemoData}
                  onImportBackup={handleImportBackup}
                  onSaveExperiment={handleSaveExperiment}
                  onToggleExperimentAdherence={handleToggleExperimentAdherence}
                  onPromoteExperimentToHabit={handlePromoteExperimentToHabit}
                  onOpenSleepSettings={handleOpenSleepSettings}
                  onAddPlaybookSpark={handleAddPlaybookSpark}
                />
              )}
            </>
          )}
        </main>

        {/* Stuck / Off? Helper Bottom Sheet */}
        <HelperSheet
          isOpen={helperOpen}
          anchorDate={selectedDate}
          todayKey={todayKey}
          logsByDate={logsByDate}
          habits={habits}
          goals={monthlyGoals}
          onClose={() => setHelperOpen(false)}
          onRecordUnstickWin={handleRecordUnstickWin}
          onCheckOffGoalToday={handleCheckOffGoalToday}
        />

        {/* Pass 9A: Camp Keepsake Album Drawer */}
        <KeepsakeAlbumDrawer
          isOpen={keepsakeAlbumOpen}
          companion={profile.companion}
          keepsakes={keepsakes}
          highlightedKeepsakeId={highlightedKeepsakeId}
          onClose={() => {
            setKeepsakeAlbumOpen(false);
            setHighlightedKeepsakeId(null);
          }}
        />

        {/* Pass 6, 7 & 8: Notification, Wellness, Camp Profile & QA Sandbox Settings Drawer */}
        <SettingsDrawer
          isOpen={settingsOpen}
          todayKey={todayKey}
          profile={profile}
          settings={notificationSettings}
          permissionState={permissionState}
          bwPreview={bwPreview}
          devMode={devMode}
          hasDemoData={hasDemoData}
          sandboxEnabled={sandboxConfig.enabled}
          focusSection={settingsFocusSection}
          onClearFocusSection={() => setSettingsFocusSection(null)}
          onClose={() => {
            setSettingsOpen(false);
            setSettingsFocusSection(null);
          }}
          onUpdateProfile={handleUpdateProfile}
          onUpdateSettings={handleUpdateNotificationSettings}
          onToggleBwPreview={handleToggleBwPreview}
          onSetDevMode={handleSetDevMode}
          onLoadDemoData={handleLoadDemoData}
          onClearDemoData={handleClearDemoData}
          onRequestPermission={handleRequestNotificationPermission}
          onTestCheckIn={handleTestCheckInNudge}
          onPreviewCurtain={handlePreviewCurtain}
          onPreviewInstallGate={() => setPreviewInstallGate(true)}
          onReplayTour={() => {
            setSelectedDate(todayKey);
            setActiveTab('today');
            setReplayTourOpen(true);
          }}
          onToggleSandbox={(enabled) => {
            setSandboxConfig((prev) => ({ ...prev, enabled }));
            if (enabled) {
              setActiveTab('today');
            }
          }}
        />

        {/* Pass 7: Preview Forced Standalone Install Gate (dev/iframe inspectable) */}
        {previewInstallGate && (
          <InstallGate previewMode onExitPreview={() => setPreviewInstallGate(false)} />
        )}

        {/* Dedicated Full-Screen 6-Step Setup Wizard */}
        <OnboardingTour
          isOpen={showOnboardingTour}
          replayMode={replayTourOpen && profile.onboardingComplete}
          todayKey={todayKey}
          currentMonthKey={getLocalMonthKey(todayKey)}
          profile={profile}
          bwPreview={bwPreview}
          todayLog={todayLogRecord}
          todayJournal={todayJournalRecord}
          habits={habits}
          monthlyGoals={monthlyGoals}
          customChipsPrefs={customChipsPrefs}
          notificationSettings={notificationSettings}
          growth={displayGrowth}
          weather={displayWeather}
          evolution={displayEvolution}
          checkInPulse={checkInPulse}
          isToughDay={displayIsToughDay}
          onSwitchTab={setActiveTab}
          onUpdateProfile={handleUpdateProfile}
          onSetBwPreview={setBwPreview}
          onSetPillarScore={handleSetTodayPillarScore}
          onSavePersonalizedHabits={handleSavePersonalizedHabits}
          onUpdateCustomChipsPrefs={handleUpdateCustomChipsPrefs}
          onSaveDay1Intention={handleSaveDay1Intention}
          onSaveGoal={handleSaveGoal}
          onUpdateNotificationSettings={handleUpdateNotificationSettings}
          onCompleteOnboarding={handleCompleteOnboarding}
          onExitReplay={() => setReplayTourOpen(false)}
        />

        {/* Pass 6: Ultra-Low-Stimulus Phone-Off & Sleep Wind-Down Curtain */}
        <WellnessCurtain
          mode={curtainMode}
          vibrateEnabled={notificationSettings.vibrate}
          sleepHabitId={sleepHabit?.id ?? null}
          sleepHabitCompletedToday={
            sleepHabit ? todayLogRecord.completedHabitIds.includes(sleepHabit.id) : false
          }
          todayHasVitalsLogged={hasAnyPillarLogged(todayLogRecord)}
          hasEarlyWindDownTagToday={todayLogRecord.contextTags.includes('early-wind-down')}
          onToggleSleepHabit={handleToggleTodaySleepHabit}
          onAddEarlyWindDownTag={handleAddEarlyWindDownTag}
          onQuickCheckIn={() => {
            setCurtainMode(null);
            setSelectedDate(todayKey);
            setActiveTab('today');
          }}
          onSnooze={handleSnoozeCurtain}
          onClose={() => setCurtainMode(null)}
        />

        {/* Permanently Pinned Bottom Navigation Bar (shrink-0, never conditionally hidden) */}
        <BottomNav activeTab={activeTab} onSelectTab={setActiveTab} />
      </div>
    </div>
  );
}
