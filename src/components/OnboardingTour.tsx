import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Contrast,
  Flame,
  Lock,
  Pencil,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { NotificationSettings, NotificationTone } from '../db/notificationSettings';
import {
  COMPANION_SPECIES_OPTIONS,
  isValidCampName,
  isValidCompanionName,
  normalizeContextChip,
  STARTER_CONTEXT_CHIPS,
  validateCompassOnboardingStep,
  validateHabitsPersonalization,
  validateJournalOnboardingStep,
  type CustomChipsPrefs,
  type OnboardingHabitDraft,
  type UserProfile,
} from '../db/profileStore';
import { isValidPillarScore } from '../engine/vitality';
import type {
  CompanionSpecies,
  DailyLog,
  Habit,
  JournalEntry,
  MonthlyGoal,
  Pillar,
  TabId,
} from '../types/models';
import { CompanionSpeciesIcon } from './CompanionSpeciesIcon';
import { PILLAR_INFO, PillarBadge } from './PillarBadge';

interface OnboardingTourProps {
  isOpen: boolean;
  replayMode?: boolean;
  todayKey: string;
  currentMonthKey: string;
  profile: UserProfile;
  bwPreview: boolean;
  todayLog: DailyLog;
  todayJournal: JournalEntry;
  habits: Habit[];
  monthlyGoals: MonthlyGoal[];
  customChipsPrefs: CustomChipsPrefs;
  notificationSettings: NotificationSettings;
  onSwitchTab: (tab: TabId) => void;
  onUpdateProfile: (profile: UserProfile) => void;
  onSetBwPreview: (enabled: boolean) => void;
  onSetPillarScore: (pillar: Pillar, score: number | null) => Promise<void>;
  onSavePersonalizedHabits: (habits: Habit[]) => Promise<void>;
  onUpdateCustomChipsPrefs: (prefs: CustomChipsPrefs) => void;
  onSaveDay1Intention: (intention: string) => Promise<void>;
  onSaveGoal: (goal: MonthlyGoal) => Promise<void>;
  onUpdateNotificationSettings: (next: NotificationSettings) => void;
  onCompleteOnboarding: (finalProfile: UserProfile) => void;
  onExitReplay?: () => void;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface TourStepMeta {
  stepNumber: 1 | 2 | 3 | 4 | 5 | 6;
  tab: TabId;
  tourTarget: string;
  secondaryTourTarget?: string;
  title: string;
  explanation: string;
}

const TOUR_STEPS: readonly TourStepMeta[] = [
  {
    stepNumber: 1,
    tab: 'today',
    tourTarget: 'terrarium-card',
    title: 'Name Your Camp & Display Vibe',
    explanation:
      'Checking in permanently grows your living pixel terrarium; your Physical, Mental, and Spiritual pulse shapes the weather and residents with zero streak punishment.',
  },
  {
    stepNumber: 2,
    tab: 'today',
    tourTarget: 'vitality-checkin',
    title: 'Feel the Sky Shift',
    explanation:
      'Your 15-second daily floor—tapping 1–5 vitals drives a gentle 7-day rolling average, and skipped days never count as zero.',
  },
  {
    stepNumber: 3,
    tab: 'today',
    tourTarget: 'habits-card',
    title: 'Make Your Daily Habits 100% Yours',
    explanation:
      'Keep your daily list tight (3–7 habits) so it stays realistic on low-energy days. Personalize at least 1 habit for each pillar so nothing feels generic.',
  },
  {
    stepNumber: 4,
    tab: 'journal',
    tourTarget: 'journal-editor',
    title: 'Personalize Context Chips & Anchor Note',
    explanation:
      'Quick Pulse (Win / Leak / Lever) and Context Chips feed the offline negation-aware text engine so you can uncover what actually energizes or drains you.',
  },
  {
    stepNumber: 5,
    tab: 'compass',
    tourTarget: 'compass-goals',
    title: 'Create Your First Monthly 1% Goal & Sparks',
    explanation:
      'Monthly goals track flexible reps instead of brittle streaks, and their Spark Pool powers the "Stuck / Off?" paralysis-breaker cards.',
  },
  {
    stepNumber: 6,
    tab: 'lab',
    tourTarget: 'lab-header',
    secondaryTourTarget: 'header-bell',
    title: 'Set Evening Cutoffs & Meet the Lab',
    explanation:
      'Terracast protects your evenings with calm Phone-Off and Sleep Wind-Down curtains, while the sleek Data Lab stays quietly in Standby until you want charts or N-of-1 trials.',
  },
];

const STARTER_HABIT_LABELS = new Set([
  'Sleep Window',
  'Move / Train',
  'Deep Focus Block',
  'Low Mindless Drift',
  'Stillness / Grounding',
  'Gratitude / Values Check',
]);

const PILLARS: Pillar[] = ['physical', 'mental', 'spiritual'];
const TONE_OPTIONS: ReadonlyArray<{ id: NotificationTone; label: string }> = [
  { id: 'cozy', label: 'Cozy' },
  { id: 'direct', label: 'Direct' },
  { id: 'coach', label: 'Coach' },
];

function measureTourElement(attr: string): SpotlightRect | null {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector(`[data-tour="${attr}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  return {
    top: r.top,
    left: r.left,
    width: r.width,
    height: r.height,
  };
}

export function OnboardingTour({
  isOpen,
  replayMode = false,
  currentMonthKey,
  profile,
  bwPreview,
  todayLog,
  todayJournal,
  habits,
  monthlyGoals,
  customChipsPrefs,
  notificationSettings,
  onSwitchTab,
  onUpdateProfile,
  onSetBwPreview,
  onSetPillarScore,
  onSavePersonalizedHabits,
  onUpdateCustomChipsPrefs,
  onSaveDay1Intention,
  onSaveGoal,
  onUpdateNotificationSettings,
  onCompleteOnboarding,
  onExitReplay,
}: OnboardingTourProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [spotlightRect, setSpotlightRect] = useState<SpotlightRect | null>(null);
  const [secondaryRect, setSecondaryRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 390,
    h: typeof window !== 'undefined' ? window.innerHeight : 844,
  }));
  const [savingStep, setSavingStep] = useState(false);

  // Step 1 state
  const [campNameDraft, setCampNameDraft] = useState(profile.campName);
  const [companionNameDraft, setCompanionNameDraft] = useState(profile.companion.name);
  const [companionSpeciesDraft, setCompanionSpeciesDraft] = useState<CompanionSpecies>(
    profile.companion.species
  );
  const [preferredGrayscale, setPreferredGrayscale] = useState(
    profile.preferredGrayscale || bwPreview
  );

  // Step 3 state (Habits personalization)
  const [habitDrafts, setHabitDrafts] = useState<OnboardingHabitDraft[]>([]);
  const [newHabitLabel, setNewHabitLabel] = useState('');
  const [newHabitPillar, setNewHabitPillar] = useState<Pillar>('physical');

  // Step 4 state (Context chips & Day 1 intention)
  const [newChipInput, setNewChipInput] = useState('');
  const [intentionDraft, setIntentionDraft] = useState('');

  // Step 5 state (First Monthly Goal & Sparks)
  const [goalIdDraft, setGoalIdDraft] = useState<string | null>(null);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalPillar, setGoalPillar] = useState<Pillar>('physical');
  const [goalTargetReps, setGoalTargetReps] = useState(12);
  const [sparkInputs, setSparkInputs] = useState<string[]>(['', '']);

  // Step 6 state (Check-in, Phone-Off, Sleep Wind-Down, Tone)
  const [morningTime, setMorningTime] = useState('08:00');
  const [phoneOffTime, setPhoneOffTime] = useState('21:30');
  const [sleepTime, setSleepTime] = useState('22:30');
  const [toneDraft, setToneDraft] = useState<NotificationTone>(notificationSettings.tone);

  // Hydrate drafts cleanly whenever the tour opens
  useEffect(() => {
    if (!isOpen) return;
    setStepIdx(0);
    setCampNameDraft(profile.campName);
    setCompanionNameDraft(profile.companion.name);
    setCompanionSpeciesDraft(profile.companion.species);
    setPreferredGrayscale(profile.preferredGrayscale || bwPreview);

    const activeOrAll = habits.length > 0 ? habits : [];
    setHabitDrafts(
      activeOrAll.map((h) => ({
        id: h.id,
        label: h.label,
        pillar: h.pillar,
        active: h.active,
        customized: replayMode ? true : !STARTER_HABIT_LABELS.has(h.label.trim()),
      }))
    );

    const existingIntention =
      todayJournal.win.trim() || todayJournal.freeText.trim() || todayJournal.lever.trim();
    setIntentionDraft(existingIntention);

    const existingMonthGoal = monthlyGoals.find((g) => g.month === currentMonthKey && g.active);
    if (existingMonthGoal) {
      setGoalIdDraft(existingMonthGoal.id);
      setGoalTitle(existingMonthGoal.title);
      setGoalPillar(existingMonthGoal.pillar);
      setGoalTargetReps(existingMonthGoal.targetReps);
      const paddedSparks =
        existingMonthGoal.sparkActions.length >= 2
          ? [...existingMonthGoal.sparkActions]
          : [
              existingMonthGoal.sparkActions[0] ?? '',
              existingMonthGoal.sparkActions[1] ?? '',
            ];
      setSparkInputs(paddedSparks);
    } else {
      setGoalIdDraft(null);
      setGoalTitle('');
      setGoalPillar('physical');
      setGoalTargetReps(12);
      setSparkInputs(['', '']);
    }

    const morningRule = notificationSettings.reminders.find((r) => r.kind === 'morning_checkin');
    const phoneOffRule = notificationSettings.reminders.find((r) => r.kind === 'phone_off');
    const sleepRule = notificationSettings.reminders.find((r) => r.kind === 'sleep_winddown');
    setMorningTime(morningRule?.time ?? '08:00');
    setPhoneOffTime(phoneOffRule?.time ?? '21:30');
    setSleepTime(sleepRule?.time ?? '22:30');
    setToneDraft(notificationSettings.tone);
  }, [isOpen]);

  const currentStep = TOUR_STEPS[stepIdx];

  // Auto-switch tabs when step changes
  useEffect(() => {
    if (!isOpen) return;
    onSwitchTab(currentStep.tab);
  }, [isOpen, currentStep.tab, onSwitchTab]);

  // Scroll spotlight target into view and continuously measure its live bounding box
  const updateRects = useCallback(() => {
    if (!isOpen) return;
    const nextW = window.innerWidth;
    const nextH = window.innerHeight;
    setViewport((prev) => (prev.w === nextW && prev.h === nextH ? prev : { w: nextW, h: nextH }));

    const nextPrimary = measureTourElement(currentStep.tourTarget);
    setSpotlightRect((prev) => {
      if (prev === null && nextPrimary === null) return prev;
      if (
        prev &&
        nextPrimary &&
        Math.abs(prev.top - nextPrimary.top) < 0.5 &&
        Math.abs(prev.left - nextPrimary.left) < 0.5 &&
        Math.abs(prev.width - nextPrimary.width) < 0.5 &&
        Math.abs(prev.height - nextPrimary.height) < 0.5
      ) {
        return prev;
      }
      return nextPrimary;
    });

    const nextSecondary = currentStep.secondaryTourTarget
      ? measureTourElement(currentStep.secondaryTourTarget)
      : null;
    setSecondaryRect((prev) => {
      if (prev === null && nextSecondary === null) return prev;
      if (
        prev &&
        nextSecondary &&
        Math.abs(prev.top - nextSecondary.top) < 0.5 &&
        Math.abs(prev.left - nextSecondary.left) < 0.5 &&
        Math.abs(prev.width - nextSecondary.width) < 0.5 &&
        Math.abs(prev.height - nextSecondary.height) < 0.5
      ) {
        return prev;
      }
      return nextSecondary;
    });
  }, [isOpen, currentStep.tourTarget, currentStep.secondaryTourTarget]);

  useLayoutEffect(() => {
    if (!isOpen) return;

    let scheduledRaf = 0;
    const scheduleMeasure = () => {
      if (scheduledRaf) return;
      scheduledRaf = window.requestAnimationFrame(() => {
        scheduledRaf = 0;
        updateRects();
      });
    };

    const scrollAndMeasure = () => {
      const target = document.querySelector(`[data-tour="${currentStep.tourTarget}"]`);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      updateRects();
    };

    const raf1 = window.requestAnimationFrame(() => {
      scrollAndMeasure();
    });
    const t1 = window.setTimeout(updateRects, 180);
    const t2 = window.setTimeout(updateRects, 420);

    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('scroll', scheduleMeasure, true);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => scheduleMeasure());
      const target = document.querySelector(`[data-tour="${currentStep.tourTarget}"]`);
      if (target) observer.observe(target);
    }

    return () => {
      window.cancelAnimationFrame(raf1);
      if (scheduledRaf) window.cancelAnimationFrame(scheduledRaf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure, true);
      observer?.disconnect();
    };
  }, [isOpen, stepIdx, currentStep.tourTarget, updateRects]);

  // Live step validation
  const step1Valid = isValidCampName(campNameDraft) && isValidCompanionName(companionNameDraft);
  const step2Valid =
    isValidPillarScore(todayLog.physical) &&
    isValidPillarScore(todayLog.mental) &&
    isValidPillarScore(todayLog.spiritual);
  const step3Validation = useMemo(() => validateHabitsPersonalization(habitDrafts), [habitDrafts]);
  const step4Validation = useMemo(
    () =>
      validateJournalOnboardingStep({
        customChipsCount: customChipsPrefs.customChips.length,
        intentionText: intentionDraft,
      }),
    [customChipsPrefs.customChips.length, intentionDraft]
  );
  const step5Validation = useMemo(
    () =>
      validateCompassOnboardingStep({
        title: goalTitle,
        targetReps: goalTargetReps,
        sparks: sparkInputs,
      }),
    [goalTitle, goalTargetReps, sparkInputs]
  );
  const step6Valid = Boolean(morningTime && phoneOffTime && sleepTime);

  const canProceed =
    (stepIdx === 0 && step1Valid) ||
    (stepIdx === 1 && step2Valid) ||
    (stepIdx === 2 && step3Validation.valid) ||
    (stepIdx === 3 && step4Validation.valid) ||
    (stepIdx === 4 && step5Validation.valid) ||
    (stepIdx === 5 && step6Valid);

  const lockReason = useMemo(() => {
    if (stepIdx === 0 && !step1Valid) {
      if (!isValidCampName(campNameDraft)) {
        return campNameDraft.trim().toLowerCase() === 'terracast'
          ? 'Pick a personal camp name instead of the default "Terracast".'
          : 'Enter a Camp Name (at least 2 characters) to continue.';
      }
      return 'Give your terrarium companion a short name to continue.';
    }
    if (stepIdx === 1 && !step2Valid) {
      return 'Log all 3 pillars (Physical, Mental, Spiritual) to feel the sky respond.';
    }
    if (stepIdx === 2 && !step3Validation.valid) {
      return step3Validation.message;
    }
    if (stepIdx === 3 && !step4Validation.valid) {
      return step4Validation.message;
    }
    if (stepIdx === 4 && !step5Validation.valid) {
      return step5Validation.message;
    }
    return null;
  }, [
    stepIdx,
    step1Valid,
    campNameDraft,
    step2Valid,
    step3Validation,
    step4Validation,
    step5Validation,
  ]);

  if (!isOpen) return null;

  // Step 3 helpers
  const updateHabitDraft = (id: string, patch: Partial<OnboardingHabitDraft>) => {
    setHabitDrafts((prev) => prev.map((h) => (h.id === id ? { ...h, ...patch } : h)));
  };

  const handleAddDraftHabit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newHabitLabel.trim();
    if (!clean) return;
    const created: OnboardingHabitDraft = {
      id: `habit-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: clean,
      pillar: newHabitPillar,
      active: true,
      customized: true,
      isNew: true,
    };
    setHabitDrafts((prev) => [...prev, created]);
    setNewHabitLabel('');
  };

  // Step 4 helpers
  const handleToggleStarterChip = (chip: string) => {
    const isHidden = customChipsPrefs.hiddenStarterChips.includes(chip);
    const nextHidden = isHidden
      ? customChipsPrefs.hiddenStarterChips.filter((c) => c !== chip)
      : [...customChipsPrefs.hiddenStarterChips, chip];
    onUpdateCustomChipsPrefs({
      ...customChipsPrefs,
      hiddenStarterChips: nextHidden,
    });
  };

  const handleAddCustomChip = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeContextChip(newChipInput);
    if (!clean) return;
    if (!customChipsPrefs.customChips.includes(clean)) {
      onUpdateCustomChipsPrefs({
        ...customChipsPrefs,
        customChips: [...customChipsPrefs.customChips, clean],
      });
    }
    setNewChipInput('');
  };

  const handleRemoveCustomChip = (chip: string) => {
    onUpdateCustomChipsPrefs({
      ...customChipsPrefs,
      customChips: customChipsPrefs.customChips.filter((c) => c !== chip),
    });
  };

  // Step 5 helpers
  const handleUpdateSpark = (idx: number, val: string) => {
    setSparkInputs((prev) => prev.map((s, i) => (i === idx ? val : s)));
  };

  // Persist current step and advance
  const handleNextOrFinish = async () => {
    if (!canProceed || savingStep) return;
    setSavingStep(true);
    try {
      if (stepIdx === 0) {
        onUpdateProfile({
          ...profile,
          campName: campNameDraft.trim(),
          preferredGrayscale,
          companion: {
            ...profile.companion,
            name: companionNameDraft.trim() || 'Pip',
            species: companionSpeciesDraft,
          },
        });
        onSetBwPreview(preferredGrayscale);
        setStepIdx(1);
        return;
      }

      if (stepIdx === 1) {
        setStepIdx(2);
        return;
      }

      if (stepIdx === 2) {
        const now = Date.now();
        const existingCreatedMap = new Map(habits.map((h) => [h.id, h.createdAt]));
        const nextHabits: Habit[] = habitDrafts
          .filter((d) => d.label.trim().length > 0)
          .map((d, idx) => ({
            id: d.id,
            label: d.label.trim(),
            pillar: d.pillar,
            active: d.active,
            createdAt: existingCreatedMap.get(d.id) ?? now + idx,
          }));
        await onSavePersonalizedHabits(nextHabits);
        setStepIdx(3);
        return;
      }

      if (stepIdx === 3) {
        await onSaveDay1Intention(intentionDraft.trim());
        setStepIdx(4);
        return;
      }

      if (stepIdx === 4) {
        const cleanSparks = sparkInputs.map((s) => s.trim()).filter((s) => s.length >= 2);
        const existingGoal = goalIdDraft
          ? monthlyGoals.find((g) => g.id === goalIdDraft) ?? null
          : null;
        const goalToSave: MonthlyGoal = existingGoal
          ? {
              ...existingGoal,
              title: goalTitle.trim(),
              pillar: goalPillar,
              targetReps: Math.max(1, Math.min(31, goalTargetReps)),
              completedDates: existingGoal.completedDates ?? [],
              sparkActions: cleanSparks,
              active: true,
            }
          : {
              id: `goal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              month: currentMonthKey,
              title: goalTitle.trim(),
              pillar: goalPillar,
              targetReps: Math.max(1, Math.min(31, goalTargetReps)),
              currentReps: 0,
              completedDates: [],
              sparkActions: cleanSparks,
              active: true,
              createdAt: Date.now(),
            };
        setGoalIdDraft(goalToSave.id);
        await onSaveGoal(goalToSave);
        setStepIdx(5);
        return;
      }

      // Step 6: Save NotificationSettings + finalize onboarding
      const nextReminders = notificationSettings.reminders.map((r) => {
        if (r.kind === 'morning_checkin') return { ...r, time: morningTime, enabled: true };
        if (r.kind === 'phone_off') return { ...r, time: phoneOffTime, enabled: true };
        if (r.kind === 'sleep_winddown') return { ...r, time: sleepTime, enabled: true };
        return r;
      });
      onUpdateNotificationSettings({
        ...notificationSettings,
        masterEnabled: true,
        tone: toneDraft,
        reminders: nextReminders,
      });

      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate([20, 40, 20]);
        } catch {
          // Ignore unsupported haptic restriction
        }
      }

      onCompleteOnboarding({
        campName: campNameDraft.trim() || profile.campName,
        preferredGrayscale,
        onboardingComplete: true,
        companion: {
          ...profile.companion,
          name: companionNameDraft.trim() || profile.companion.name || 'Pip',
          species: companionSpeciesDraft,
        },
      });
    } finally {
      setSavingStep(false);
    }
  };

  // Compute safe padded cutout rectangle for the spotlight overlay
  const pad = 6;
  const cut = spotlightRect
    ? {
        top: Math.max(4, spotlightRect.top - pad),
        left: Math.max(4, spotlightRect.left - pad),
        width: Math.min(viewport.w - 8, spotlightRect.width + pad * 2),
        height: Math.min(viewport.h - 8, spotlightRect.height + pad * 2),
      }
    : null;

  const cutBottom = cut ? Math.min(viewport.h, cut.top + cut.height) : 0;
  const cutRight = cut ? Math.min(viewport.w, cut.left + cut.width) : 0;

  // Dock setup card at top only if spotlight is strictly in the lower half of the viewport
  const dockAtTop =
    cut !== null && cut.top > viewport.h * 0.45 && cutBottom > viewport.h * 0.68;

  // Reserve space for the permanently pinned bottom nav (64px) so BottomNav stays visibly grounded
  const bottomNavReserve = 66;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Terracast setup step ${currentStep.stepNumber} of 6: ${currentStep.title}`}
      data-testid="onboarding-tour"
      data-tour-step={currentStep.stepNumber}
      className="fixed inset-0 z-40 pointer-events-none"
    >
      {/* 1. Real Cutout Dimmed Backdrop (4-piece scrim keeps spotlighted element clickable!) */}
      {cut ? (
        <>
          <div
            aria-hidden="true"
            className="fixed left-0 right-0 top-0 bg-[#080A09]/78 pointer-events-auto"
            style={{ height: `${Math.max(0, cut.top)}px` }}
          />
          <div
            aria-hidden="true"
            className="fixed left-0 right-0 bg-[#080A09]/78 pointer-events-auto"
            style={{
              top: `${cutBottom}px`,
              bottom: `${bottomNavReserve}px`,
            }}
          />
          <div
            aria-hidden="true"
            className="fixed left-0 bg-[#080A09]/78 pointer-events-auto"
            style={{
              top: `${cut.top}px`,
              width: `${Math.max(0, cut.left)}px`,
              height: `${Math.max(0, cutBottom - cut.top)}px`,
            }}
          />
          <div
            aria-hidden="true"
            className="fixed right-0 bg-[#080A09]/78 pointer-events-auto"
            style={{
              top: `${cut.top}px`,
              left: `${cutRight}px`,
              height: `${Math.max(0, cutBottom - cut.top)}px`,
            }}
          />

          {/* Crisp 2px High-Contrast Spotlight Highlight Ring */}
          <div
            aria-hidden="true"
            data-testid="spotlight-ring"
            className="fixed rounded-2xl border-2 border-[#EFECE4] pointer-events-none transition-all duration-200"
            style={{
              top: `${cut.top}px`,
              left: `${cut.left}px`,
              width: `${cut.width}px`,
              height: `${cut.height}px`,
              boxShadow: '0 0 0 2px rgba(19, 23, 21, 0.9), 0 0 0 4px rgba(239, 236, 228, 0.3)',
            }}
          />
        </>
      ) : (
        <div
          aria-hidden="true"
          className="fixed inset-x-0 top-0 bg-[#080A09]/78 pointer-events-auto"
          style={{ bottom: `${bottomNavReserve}px` }}
        />
      )}

      {/* Optional secondary spotlight ring (e.g. header bell on Step 6) */}
      {secondaryRect && (
        <div
          aria-hidden="true"
          data-testid="spotlight-secondary-ring"
          className="fixed rounded-xl border-2 border-dashed border-[#EFECE4] pointer-events-none transition-all duration-200"
          style={{
            top: `${Math.max(2, secondaryRect.top - 4)}px`,
            left: `${Math.max(2, secondaryRect.left - 4)}px`,
            width: `${secondaryRect.width + 8}px`,
            height: `${secondaryRect.height + 8}px`,
          }}
        />
      )}

      {/* 2. Docked Scrollable Guided Setup Card */}
      <div
        className={`fixed inset-x-0 flex justify-center px-3 pointer-events-none ${
          dockAtTop ? 'top-16' : ''
        }`}
        style={dockAtTop ? undefined : { bottom: `${bottomNavReserve + 8}px` }}
      >
        <div
          data-testid="tour-setup-card"
          className="pointer-events-auto flex max-h-[58dvh] w-full max-w-[464px] flex-col overflow-hidden rounded-2xl border-2 border-[#EFECE4] bg-[#141916] text-[#EFECE4] shadow-2xl"
        >
          {/* Card Header + Monochrome Progress Stepper */}
          <div className="shrink-0 border-b border-[#2A352E] bg-[#181E1B] px-4 py-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span
                data-testid="tour-step-badge"
                className="inline-flex items-center gap-1.5 rounded-md border border-[#EFECE4] bg-[#EFECE4] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide text-[#131715]"
              >
                Step {currentStep.stepNumber} of 6
              </span>

              <div className="flex items-center gap-2">
                {canProceed ? (
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-[#EFECE4]">
                    <Check className="w-3 h-3" strokeWidth={3} aria-hidden="true" />
                    <span>Ready</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#A8B0A6]">
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    <span>Personalize to unlock</span>
                  </span>
                )}

                {replayMode && onExitReplay && (
                  <button
                    type="button"
                    onClick={onExitReplay}
                    data-testid="exit-tour-replay-btn"
                    aria-label="Exit replay tour"
                    className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-[#3B4A41] bg-[#131715] px-2 text-[11px] font-medium text-[#CBD3C9] hover:border-[#EFECE4] hover:text-[#EFECE4]"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                    <span>Exit</span>
                  </button>
                )}
              </div>
            </div>

            {/* 6-segment monochrome progress bar */}
            <div className="grid grid-cols-6 gap-1" aria-hidden="true">
              {TOUR_STEPS.map((s, idx) => (
                <span
                  key={s.stepNumber}
                  className={`h-1.5 rounded-full transition-colors ${
                    idx <= stepIdx ? 'bg-[#EFECE4]' : 'bg-[#2C3630]'
                  }`}
                />
              ))}
            </div>

            <div>
              <h2 className="text-sm font-bold tracking-tight text-[#EFECE4]">
                {currentStep.title}
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-[#B8C0B6]">
                {currentStep.explanation}
              </p>
            </div>
          </div>

          {/* Interactive Personalization Body */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3 space-y-3">
            {/* STEP 1: Camp Name + Terrarium Companion + Display Vibe */}
            {stepIdx === 0 && (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="tour-camp-name"
                    className="block text-xs font-semibold text-[#EFECE4] mb-1.5"
                  >
                    Name Your Camp / Terrarium
                  </label>
                  <input
                    id="tour-camp-name"
                    type="text"
                    maxLength={32}
                    value={campNameDraft}
                    onChange={(e) => setCampNameDraft(e.target.value)}
                    placeholder="e.g., Pine Hollow, Cedar Camp, or Mossy Cove"
                    data-testid="tour-camp-name-input"
                    className="w-full min-h-[42px] rounded-xl border-2 border-[#3C4B42] bg-[#101412] px-3 text-sm text-[#EFECE4] placeholder:text-[#737E75] focus:border-[#EFECE4] focus:outline-none"
                  />
                </div>

                {/* Companion Species + Name Picker */}
                <div className="space-y-2 pt-1 border-t border-[#26302A]">
                  <span className="block text-xs font-semibold text-[#EFECE4]">
                    Choose Your Camp Companion
                  </span>
                  <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Companion species">
                    {COMPANION_SPECIES_OPTIONS.map((opt) => {
                      const active = companionSpeciesDraft === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          data-testid={`tour-companion-species-${opt.id}`}
                          onClick={() => {
                            setCompanionSpeciesDraft(opt.id);
                            onUpdateProfile({
                              ...profile,
                              companion: {
                                ...profile.companion,
                                name: companionNameDraft.trim() || profile.companion.name,
                                species: opt.id,
                              },
                            });
                          }}
                          className={`flex items-center gap-2 rounded-xl border-2 px-2.5 py-2 text-left transition-colors ${
                            active
                              ? 'border-[#EFECE4] bg-[#EFECE4] text-[#131715]'
                              : 'border-[#313D36] bg-[#101412] text-[#CBD3C9] hover:border-[#6A786F]'
                          }`}
                        >
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                              active
                                ? 'border-[#131715]/25 bg-[#131715]'
                                : 'border-[#2E3A33] bg-[#171C19]'
                            }`}
                          >
                            <CompanionSpeciesIcon species={opt.id} className="w-5 h-5" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-xs font-bold leading-tight truncate">
                              {opt.label}
                            </span>
                            <span
                              className={`block text-[10px] leading-tight truncate ${
                                active ? 'text-[#28312C]' : 'text-[#8C978E]'
                              }`}
                            >
                              {opt.tagline}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    <label
                      htmlFor="tour-companion-name"
                      className="block text-[11px] font-medium text-[#CBD3C9] mb-1"
                    >
                      Companion Name
                    </label>
                    <input
                      id="tour-companion-name"
                      type="text"
                      maxLength={20}
                      value={companionNameDraft}
                      onChange={(e) => setCompanionNameDraft(e.target.value)}
                      placeholder="e.g., Pip, Milo, Bramble"
                      data-testid="tour-companion-name-input"
                      className="w-full min-h-[38px] rounded-xl border border-[#3C4B42] bg-[#101412] px-3 text-xs text-[#EFECE4] placeholder:text-[#737E75] focus:border-[#EFECE4] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1.5 pt-1 border-t border-[#26302A]">
                  <span className="block text-xs font-semibold text-[#EFECE4]">
                    Display Preference
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      aria-pressed={!preferredGrayscale}
                      data-testid="tour-vibe-color"
                      onClick={() => {
                        setPreferredGrayscale(false);
                        onSetBwPreview(false);
                      }}
                      className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border-2 px-3 text-xs font-semibold transition-colors ${
                        !preferredGrayscale
                          ? 'border-[#EFECE4] bg-[#EFECE4] text-[#131715]'
                          : 'border-[#313D36] bg-[#101412] text-[#CBD3C9] hover:border-[#6A786F]'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Cozy Color</span>
                    </button>

                    <button
                      type="button"
                      aria-pressed={preferredGrayscale}
                      data-testid="tour-vibe-bw"
                      onClick={() => {
                        setPreferredGrayscale(true);
                        onSetBwPreview(true);
                      }}
                      className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border-2 px-3 text-xs font-semibold transition-colors ${
                        preferredGrayscale
                          ? 'border-[#EFECE4] bg-[#EFECE4] text-[#131715]'
                          : 'border-[#313D36] bg-[#101412] text-[#CBD3C9] hover:border-[#6A786F]'
                      }`}
                    >
                      <Contrast className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>B&amp;W Phone</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: Log Starting Pulse for All 3 Pillars */}
            {stepIdx === 1 && (
              <div className="space-y-2.5">
                <p className="text-[11px] text-[#A8B0A6]">
                  Tap directly on the spotlighted card above or pick your starting 1–5 pulse below:
                </p>
                {PILLARS.map((pillar) => {
                  const score = todayLog[pillar];
                  const logged = isValidPillarScore(score);
                  return (
                    <div
                      key={pillar}
                      className="rounded-xl border border-[#2F3B34] bg-[#101412] p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <PillarBadge pillar={pillar} compact />
                          <span className="text-xs font-semibold text-[#EFECE4]">
                            {PILLAR_INFO[pillar].label}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#CBD3C9]">
                          {logged ? (
                            <>
                              <Check className="w-3 h-3 text-[#EFECE4]" strokeWidth={3} />
                              <span>{score}/5</span>
                            </>
                          ) : (
                            <span>Unlogged</span>
                          )}
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {[1, 2, 3, 4, 5].map((val) => {
                          const active = score === val;
                          return (
                            <button
                              key={val}
                              type="button"
                              aria-pressed={active}
                              data-testid={`tour-vital-${pillar}-${val}`}
                              onClick={() => void onSetPillarScore(pillar, val)}
                              className={`min-h-[34px] rounded-lg font-mono text-xs font-bold transition-colors ${
                                active
                                  ? 'border-2 border-[#EFECE4] bg-[#EFECE4] text-[#131715]'
                                  : 'border border-[#313D36] bg-[#181E1B] text-[#CBD3C9] hover:border-[#EFECE4]'
                              }`}
                            >
                              {val}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* STEP 3: Personalize Daily Habits */}
            {stepIdx === 2 && (
              <div className="space-y-3">
                {/* Live pillar personalization status badges */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2C3630] bg-[#101412] px-3 py-2">
                  <div className="flex items-center gap-2">
                    {PILLARS.map((p) => {
                      const done = !step3Validation.missingPillars.includes(p);
                      return (
                        <span
                          key={p}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${
                            done
                              ? 'border-[#EFECE4] bg-[#EFECE4] text-[#131715]'
                              : 'border-dashed border-[#4B5850] text-[#A8B0A6]'
                          }`}
                        >
                          {done && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                          <span>{PILLAR_INFO[p].letter}</span>
                        </span>
                      );
                    })}
                  </div>
                  <span className="font-mono text-[10px] tabular-nums text-[#CBD3C9]">
                    {step3Validation.customizedCount}/3+ edited · {step3Validation.activeCount}{' '}
                    active
                  </span>
                </div>

                {/* Editable Habit Rows */}
                <div className="space-y-2">
                  {habitDrafts
                    .filter((h) => h.active)
                    .map((habit) => (
                      <div
                        key={habit.id}
                        className={`flex items-center gap-2 rounded-xl border p-2 ${
                          habit.customized
                            ? 'border-2 border-[#EFECE4] bg-[#1A211D]'
                            : 'border-[#2E3A33] bg-[#101412]'
                        }`}
                      >
                        <PillarBadge pillar={habit.pillar} compact />
                        <input
                          type="text"
                          value={habit.label}
                          maxLength={42}
                          aria-label={`Customize ${habit.pillar} habit`}
                          data-testid={`tour-habit-input-${habit.id}`}
                          onChange={(e) =>
                            updateHabitDraft(habit.id, {
                              label: e.target.value,
                              customized: true,
                            })
                          }
                          className="min-w-0 flex-1 bg-transparent text-xs font-medium text-[#EFECE4] focus:outline-none"
                        />
                        {habit.customized ? (
                          <span
                            aria-label="Personalized"
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#EFECE4] text-[#131715]"
                          >
                            <Check className="w-3.5 h-3.5" strokeWidth={3} />
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => updateHabitDraft(habit.id, { customized: true })}
                            aria-label={`Confirm ${habit.label}`}
                            data-testid={`tour-habit-confirm-${habit.id}`}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-[#3B4B42] px-2 text-[10px] font-medium text-[#CBD3C9] hover:border-[#EFECE4] hover:text-[#EFECE4] shrink-0"
                          >
                            <Pencil className="w-2.5 h-2.5" aria-hidden="true" />
                            <span>Keep</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => updateHabitDraft(habit.id, { active: false })}
                          aria-label={`Remove ${habit.label}`}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#2F3B34] text-[#8E988E] hover:border-[#EFECE4] hover:text-[#EFECE4]"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                </div>

                {/* Add New Custom Habit */}
                {step3Validation.activeCount < 7 && (
                  <form onSubmit={handleAddDraftHabit} className="flex gap-1.5 pt-1">
                    <select
                      aria-label="New habit pillar"
                      value={newHabitPillar}
                      onChange={(e) => setNewHabitPillar(e.target.value as Pillar)}
                      className="min-h-[36px] rounded-lg border border-[#35433B] bg-[#101412] px-2 font-mono text-xs text-[#EFECE4]"
                    >
                      <option value="physical">P</option>
                      <option value="mental">M</option>
                      <option value="spiritual">S</option>
                    </select>
                    <input
                      type="text"
                      value={newHabitLabel}
                      onChange={(e) => setNewHabitLabel(e.target.value)}
                      maxLength={42}
                      placeholder="Add your own habit..."
                      data-testid="tour-add-habit-input"
                      className="min-w-0 flex-1 min-h-[36px] rounded-lg border border-[#35433B] bg-[#101412] px-2.5 text-xs text-[#EFECE4] placeholder:text-[#737E75]"
                    />
                    <button
                      type="submit"
                      data-testid="tour-add-habit-btn"
                      className="min-h-[36px] rounded-lg border border-[#EFECE4] bg-[#EFECE4] px-2.5 text-xs font-semibold text-[#131715]"
                    >
                      Add
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* STEP 4: Custom Context Chips + Day 1 Intention */}
            {stepIdx === 3 && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#EFECE4]">
                      Toggle Starter Chips (tap to hide unused)
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {STARTER_CONTEXT_CHIPS.map((chip) => {
                      const kept = !customChipsPrefs.hiddenStarterChips.includes(chip);
                      return (
                        <button
                          key={chip}
                          type="button"
                          aria-pressed={kept}
                          data-testid={`tour-starter-chip-${chip}`}
                          onClick={() => handleToggleStarterChip(chip)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            kept
                              ? 'border border-[#EFECE4] bg-[#1F2722] text-[#EFECE4]'
                              : 'border border-dashed border-[#344038] bg-[#101412] text-[#727D75] line-through'
                          }`}
                        >
                          {kept && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                          <span>{chip}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Create at least 2 custom chips */}
                <div className="space-y-1.5 pt-1 border-t border-[#26302A]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#EFECE4]">
                      Your Custom Context Chips (min 2)
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-[#CBD3C9]">
                      {customChipsPrefs.customChips.length}/2+
                    </span>
                  </div>

                  {customChipsPrefs.customChips.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {customChipsPrefs.customChips.map((chip) => (
                        <span
                          key={chip}
                          className="inline-flex items-center gap-1 rounded-lg border-2 border-[#EFECE4] bg-[#EFECE4] px-2.5 py-1 text-[11px] font-bold text-[#131715]"
                        >
                          <span>{chip}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveCustomChip(chip)}
                            aria-label={`Remove custom chip ${chip}`}
                            className="ml-0.5 rounded hover:bg-[#131715]/15"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <form onSubmit={handleAddCustomChip} className="flex gap-1.5">
                    <input
                      type="text"
                      value={newChipInput}
                      onChange={(e) => setNewChipInput(e.target.value)}
                      maxLength={24}
                      placeholder="e.g., morning-sun, deep-read"
                      data-testid="tour-custom-chip-input"
                      className="min-w-0 flex-1 min-h-[38px] rounded-xl border border-[#35433B] bg-[#101412] px-3 text-xs text-[#EFECE4] placeholder:text-[#737E75]"
                    />
                    <button
                      type="submit"
                      data-testid="tour-add-custom-chip-btn"
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#EFECE4] bg-[#EFECE4] px-3 text-xs font-semibold text-[#131715]"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add</span>
                    </button>
                  </form>
                </div>

                {/* Day 1 Intention */}
                <div className="space-y-1.5 pt-1 border-t border-[#26302A]">
                  <label
                    htmlFor="tour-day1-intention"
                    className="block text-xs font-semibold text-[#EFECE4]"
                  >
                    Day 1 Intention (saved to today&apos;s journal)
                  </label>
                  <input
                    id="tour-day1-intention"
                    type="text"
                    value={intentionDraft}
                    onChange={(e) => setIntentionDraft(e.target.value)}
                    placeholder="e.g., Protect morning clarity before checking messages"
                    data-testid="tour-intention-input"
                    className="w-full min-h-[40px] rounded-xl border border-[#35433B] bg-[#101412] px-3 text-xs text-[#EFECE4] placeholder:text-[#737E75] focus:border-[#EFECE4] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* STEP 5: First Monthly 1% Goal + Spark Pool */}
            {stepIdx === 4 && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="tour-goal-title"
                    className="block text-xs font-semibold text-[#EFECE4]"
                  >
                    First Monthly 1% Goal
                  </label>
                  <input
                    id="tour-goal-title"
                    type="text"
                    maxLength={54}
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    placeholder="e.g., Strength Sessions or Daily Reading"
                    data-testid="tour-goal-title-input"
                    className="w-full min-h-[40px] rounded-xl border border-[#35433B] bg-[#101412] px-3 text-xs text-[#EFECE4] placeholder:text-[#737E75] focus:border-[#EFECE4] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-[#A8B0A6]">Pillar</span>
                    <div className="grid grid-cols-3 gap-1">
                      {PILLARS.map((p) => {
                        const active = goalPillar === p;
                        return (
                          <button
                            key={p}
                            type="button"
                            aria-pressed={active}
                            data-testid={`tour-goal-pillar-${p}`}
                            onClick={() => setGoalPillar(p)}
                            className={`min-h-[36px] rounded-lg font-mono text-xs font-bold transition-colors ${
                              active
                                ? 'border-2 border-[#EFECE4] bg-[#EFECE4] text-[#131715]'
                                : 'border border-[#313D36] bg-[#101412] text-[#CBD3C9]'
                            }`}
                          >
                            {PILLAR_INFO[p].letter}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="space-y-1">
                    <span className="block text-[11px] font-medium text-[#A8B0A6]">
                      Monthly Target Reps
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={goalTargetReps}
                      onChange={(e) =>
                        setGoalTargetReps(Math.max(1, Math.min(31, Number(e.target.value) || 1)))
                      }
                      data-testid="tour-goal-reps-input"
                      className="w-full min-h-[36px] rounded-lg border border-[#35433B] bg-[#101412] px-2.5 font-mono text-xs tabular-nums text-[#EFECE4]"
                    />
                  </label>
                </div>

                {/* At least 2 custom 2-minute Sparks */}
                <div className="space-y-1.5 pt-1 border-t border-[#26302A]">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#EFECE4]">
                      <Flame className="w-3.5 h-3.5 text-[#EFECE4]" aria-hidden="true" />
                      <span>2-Minute Spark Actions (min 2)</span>
                    </span>
                    {sparkInputs.length < 4 && (
                      <button
                        type="button"
                        onClick={() => setSparkInputs((prev) => [...prev, ''])}
                        className="font-mono text-[10px] text-[#CBD3C9] underline underline-offset-2 hover:text-[#EFECE4]"
                      >
                        + Add Spark
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {sparkInputs.map((spark, idx) => (
                      <input
                        key={idx}
                        type="text"
                        maxLength={80}
                        value={spark}
                        onChange={(e) => handleUpdateSpark(idx, e.target.value)}
                        placeholder={
                          idx === 0
                            ? 'Spark 1: e.g., Put on shoes and step outside'
                            : 'Spark 2: e.g., Open book and read 1 page'
                        }
                        aria-label={`Spark action ${idx + 1}`}
                        data-testid={`tour-spark-input-${idx}`}
                        className="w-full min-h-[38px] rounded-xl border border-[#35433B] bg-[#101412] px-3 text-xs text-[#EFECE4] placeholder:text-[#737E75] focus:border-[#EFECE4] focus:outline-none"
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 6: Cutoffs + Tone + Data Lab Intro */}
            {stepIdx === 5 && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1">
                    <span className="block font-mono text-[10px] text-[#A8B0A6]">Check-In</span>
                    <input
                      type="time"
                      value={morningTime}
                      onChange={(e) => setMorningTime(e.target.value)}
                      data-testid="tour-time-checkin"
                      className="w-full min-h-[36px] rounded-lg border border-[#35433B] bg-[#101412] px-2 font-mono text-xs text-[#EFECE4]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block font-mono text-[10px] text-[#A8B0A6]">Phone Off</span>
                    <input
                      type="time"
                      value={phoneOffTime}
                      onChange={(e) => setPhoneOffTime(e.target.value)}
                      data-testid="tour-time-phoneoff"
                      className="w-full min-h-[36px] rounded-lg border border-[#35433B] bg-[#101412] px-2 font-mono text-xs text-[#EFECE4]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block font-mono text-[10px] text-[#A8B0A6]">Sleep Anchor</span>
                    <input
                      type="time"
                      value={sleepTime}
                      onChange={(e) => setSleepTime(e.target.value)}
                      data-testid="tour-time-sleep"
                      className="w-full min-h-[36px] rounded-lg border border-[#35433B] bg-[#101412] px-2 font-mono text-xs text-[#EFECE4]"
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-[#EFECE4]">Nudge Tone</span>
                  <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[#2D3831] bg-[#101412] p-1">
                    {TONE_OPTIONS.map((opt) => {
                      const active = toneDraft === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          data-testid={`tour-tone-${opt.id}`}
                          onClick={() => setToneDraft(opt.id)}
                          className={`min-h-[34px] rounded-lg text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-[#EFECE4] text-[#131715]'
                              : 'text-[#A8B0A6] hover:text-[#EFECE4]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-start gap-2 rounded-xl border border-[#2E3A33] bg-[#101412] px-3 py-2.5 text-[11px] leading-relaxed text-[#CBD3C9]">
                  <Compass className="w-4 h-4 text-[#EFECE4] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Tap the top-right <strong>Bell</strong> anytime for{' '}
                    <code className="font-mono text-[#EFECE4]">.ics</code> calendar alarms, or
                    activate the <strong>Data Lab</strong> above whenever you want deep charts or
                    experiments.
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Sticky Footer: Lock Hint + Back / Next (or Finish) */}
          <div className="shrink-0 border-t border-[#2A352E] bg-[#181E1B] px-4 py-3 space-y-2">
            {lockReason && (
              <p
                role="status"
                data-testid="tour-lock-reason"
                className="text-[11px] font-medium text-[#CBD3C9]"
              >
                {lockReason}
              </p>
            )}

            <div className="flex items-center gap-2">
              {stepIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                  data-testid="tour-back-btn"
                  className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[#3B4A41] bg-[#131715] px-3.5 text-xs font-semibold text-[#EFECE4] hover:border-[#EFECE4]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Back</span>
                </button>
              )}

              <button
                type="button"
                disabled={!canProceed || savingStep}
                onClick={() => void handleNextOrFinish()}
                data-testid={stepIdx === 5 ? 'tour-finish-btn' : 'tour-next-btn'}
                className={`flex-1 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 px-4 text-xs font-bold transition-all ${
                  canProceed
                    ? 'border-[#EFECE4] bg-[#EFECE4] text-[#131715] hover:bg-white active:scale-[0.99]'
                    : 'border-[#313D36] bg-[#111513] text-[#7A867D] cursor-not-allowed'
                }`}
              >
                {stepIdx === 5 ? (
                  <>
                    <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Finish Setup &amp; Enter My Camp</span>
                  </>
                ) : (
                  <>
                    <span>Next Step</span>
                    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
